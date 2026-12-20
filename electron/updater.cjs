'use strict';

/**
 * Background auto-update for the packaged desktop app.
 *
 * On a normal start the app opens at once and asks GitHub for the latest release in the
 * background. If that release is newer, Oninon downloads and unpacks it quietly and waits.
 * The update installs when the user presses Restart or quits the app. A hidden login start
 * (`--background-update`) checks, downloads and installs without opening a window.
 */

const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const { spawn, execFile } = require('child_process');
const { Readable, Transform } = require('stream');
const { pipeline } = require('stream/promises');

// New repository name first; the old name still redirects on GitHub and is kept as a fallback.
const REPOS = ['mixaxachatbot/Oninon', 'mixaxachatbot/backround-maker'];
const NOT_FOUND_MESSAGE = "Can't reach the update server. Check your internet connection, then press Retry.";
const CHECK_TIMEOUT_MS = 15000;
// A release that is still being worked on says so in its notes. Oninon waits until the
// notes switch to the released text before it downloads or installs that version.
const WORKING_RELEASE_PATTERN = /Until I release|stay tuned|Not released yet/i;
const READY_MARKER_PATTERN = /oninon-release-status:\s*released/i;
const WORKING_MARKER_PATTERN = /oninon-release-status:\s*working/i;
// Released notes always end with "Get [vX.Y.Z](...) or auto update in Oninon."
const RELEASED_TEXT_PATTERN = /auto update in Oninon|Get\s*\[?v?\d+\.\d+/i;
// Default per-user install folder of the Windows setup (nsis, oneClick: false).
const WINDOWS_INSTALLED_EXE = '%LOCALAPPDATA%\\Programs\\oninon\\oninon.exe';

/** Parse "v1.2.3" or "1.2" into [major, minor, patch]. Invalid values return null. */
function parseVersion(value) {
  const match = String(value || '')
    .trim()
    .replace(/^v/i, '')
    .match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
  if (!match) return null;
  return [Number(match[1] || 0), Number(match[2] || 0), Number(match[3] || 0)];
}

/** Compare two versions. Returns 1 when a is newer, -1 when b is newer, 0 when equal. */
function compareVersions(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return 0;
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) return left[index] > right[index] ? 1 : -1;
  }
  return 0;
}

/**
 * True only when the release is fully published. A release whose notes still say
 * "Until I release ... (soon) stay tuned" is still being built and must not update the app.
 */
function isReleaseReady(release) {
  if (!release) return false;
  if (release.ready === false) return false;
  // The release-page fallback reads the page text itself and sets `ready`.
  if (release.ready === true) return true;
  const body = typeof release.body === 'string' ? release.body : '';
  if (WORKING_MARKER_PATTERN.test(body)) return false;
  if (READY_MARKER_PATTERN.test(body)) return true;
  if (WORKING_RELEASE_PATTERN.test(body)) return false;
  // Only notes with the released text count. A release with missing or unknown notes
  // is still being prepared, so the app waits until it is published.
  return RELEASED_TEXT_PATTERN.test(body);
}

/** Pick the update file for this computer from a GitHub release asset list. */
function selectAsset(assets, options = {}) {
  const list = Array.isArray(assets) ? assets.filter((asset) => asset && typeof asset.name === 'string') : [];
  const { platform, arch, chromeOS = false } = options;
  const arm = arch === 'arm64' || arch === 'aarch64';
  const find = (pattern) => list.find((asset) => pattern.test(asset.name)) || null;

  if (platform === 'win32') {
    // Windows ships and updates as a portable .rar archive. Older releases only had the
    // NSIS .exe setup, so keep the .exe as a fallback.
    return (
      find(arm ? /-win-arm64\.rar$/i : /-win-x64\.rar$/i) ||
      find(arm ? /-win-arm64\.exe$/i : /-win-x64\.exe$/i)
    );
  }
  if (platform === 'darwin') {
    return find(arm ? /-mac-arm64\.zip$/i : /-mac-x64\.zip$/i);
  }
  if (platform === 'linux') {
    const debArch = arm ? 'arm64' : 'amd64';
    const chromebookDeb = new RegExp(`-chromebook-${debArch}\\.deb$`, 'i');
    const linuxDeb = new RegExp(`-linux-${debArch}\\.deb$`, 'i');
    if (chromeOS) {
      const deb = find(chromebookDeb) || find(linuxDeb);
      if (deb) return deb;
    }
    const appImage = find(arm ? /-linux-arm64\.AppImage$/i : /-linux-x86_64\.AppImage$/i);
    if (appImage) return appImage;
    return find(chromebookDeb) || find(linuxDeb);
  }
  return null;
}

/** What kind of installer a release file is. */
function assetKind(name) {
  const value = String(name || '').toLowerCase();
  if (value.endsWith('.rar')) return 'rar';
  if (value.endsWith('.exe')) return 'nsis';
  if (value.endsWith('.zip')) return 'mac-zip';
  if (value.endsWith('.appimage')) return 'appimage';
  if (value.endsWith('.deb')) return 'deb';
  return null;
}

function friendlyError(error) {
  const text = error && error.message ? String(error.message) : String(error || '');
  if (/answered (403|429)/i.test(text)) return 'The update server is busy right now. Oninon tries again by itself in a few seconds.';
  if (/timeout|timed out|abort/i.test(text)) return 'The update check took too long. Check your internet connection, then press Retry.';
  if (/fetch failed|network|ENOTFOUND|ECONN|EAI_AGAIN|socket/i.test(text)) return NOT_FOUND_MESSAGE;
  if (text && text.length <= 180) return text;
  return NOT_FOUND_MESSAGE;
}

async function runCommand(command, args) {
  await new Promise((resolve, reject) => {
    execFile(command, args, { maxBuffer: 1024 * 1024 }, (error, _stdout, stderr) => {
      if (error) {
        reject(new Error(`${command} failed${stderr ? `: ${String(stderr).trim().slice(0, 180)}` : ''}`));
        return;
      }
      resolve();
    });
  });
}

async function withTimeout(doFetch, url, init, timeoutMs = CHECK_TIMEOUT_MS) {
  if (typeof AbortController !== 'function') return doFetch(url, init);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await doFetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** File names that the release workflow uploads for a version. */
function fallbackAssets(repo, version) {
  return [
    `oninon-${version}-win-x64.rar`,
    `oninon-${version}-win-x64.exe`,
    `oninon-${version}-mac-arm64.zip`,
    `oninon-${version}-mac-x64.zip`,
    `oninon-${version}-linux-x86_64.AppImage`,
    `oninon-${version}-linux-amd64.deb`,
    `oninon-${version}-chromebook-amd64.deb`,
    `oninon-${version}-chromebook-arm64.deb`,
  ].map((name) => ({
    name,
    size: 0,
    browser_download_url: `https://github.com/${repo}/releases/download/v${version}/${name}`,
  }));
}

/**
 * Find the newest release. Tries the GitHub API for both repository names, then reads
 * the public release page (which is not rate limited and follows the repository rename).
 */
async function fetchLatestRelease(fetchImpl) {
  const doFetch = typeof fetchImpl === 'function' ? fetchImpl : globalThis.fetch;
  if (typeof doFetch !== 'function') throw new Error('Updates are not available on this system.');
  let lastError = null;

  for (const repo of REPOS) {
    try {
      const response = await withTimeout(doFetch, `https://api.github.com/repos/${repo}/releases/latest`, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'Oninon-Updater',
        },
        redirect: 'follow',
      });
      if (!response || !response.ok) {
        throw new Error(`The update server answered ${response ? response.status : 'with no answer'}.`);
      }
      const data = await response.json();
      if (!data || typeof data.tag_name !== 'string') {
        throw new Error('The update server sent an unexpected answer.');
      }
      return data;
    } catch (error) {
      lastError = error;
    }
  }

  for (const repo of REPOS) {
    try {
      const response = await withTimeout(doFetch, `https://github.com/${repo}/releases/latest`, {
        headers: { 'User-Agent': 'Oninon-Updater' },
        redirect: 'follow',
      });
      if (!response || !response.ok) {
        throw new Error(`The update server answered ${response ? response.status : 'with no answer'}.`);
      }
      let tag = '';
      let html = '';
      const finalUrl = response && typeof response.url === 'string' ? response.url : '';
      const fromUrl = finalUrl.match(/\/releases\/tag\/(v?\d[^/?#]*)/i);
      if (fromUrl) tag = fromUrl[1];
      if (response && response.ok && typeof response.text === 'function') {
        try {
          html = String(await response.text());
        } catch {
          html = '';
        }
        if (!tag) {
          const fromHtml = html.match(/\/releases\/tag\/(v?\d[^"?#<]*)/);
          if (fromHtml) tag = fromHtml[1];
        }
      }
      const version = String(tag).trim().replace(/^v/i, '');
      if (!parseVersion(version)) {
        throw new Error('The update server sent an unexpected answer.');
      }
      const working = WORKING_MARKER_PATTERN.test(html) || WORKING_RELEASE_PATTERN.test(html);
      const released = READY_MARKER_PATTERN.test(html) || RELEASED_TEXT_PATTERN.test(html);
      return { tag_name: `v${version}`, assets: fallbackAssets(repo, version), ready: !working && released };
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError || new Error('fetch failed');
}

async function downloadFile(url, targetPath, options = {}) {
  const { onProgress, fetchImpl } = options;
  const doFetch = typeof fetchImpl === 'function' ? fetchImpl : globalThis.fetch;
  const response = await doFetch(url, {
    headers: { 'User-Agent': 'Oninon-Updater' },
    redirect: 'follow',
  });
  if (!response || !response.ok || !response.body) {
    throw new Error(`The update download failed (${response ? response.status : 'no answer'}).`);
  }
  await fsp.mkdir(path.dirname(targetPath), { recursive: true });
  const headerLength = Number(response.headers && response.headers.get ? response.headers.get('content-length') : 0) || 0;
  const tempPath = `${targetPath}.part`;
  let received = 0;
  let lastReport = 0;
  const progress = new Transform({
    transform(chunk, _encoding, callback) {
      received += chunk.length;
      const now = Date.now();
      if (typeof onProgress === 'function' && (now - lastReport >= 200 || (headerLength > 0 && received >= headerLength))) {
        lastReport = now;
        onProgress(received, headerLength);
      }
      callback(null, chunk);
    },
  });
  try {
    const stream = Readable.fromWeb(response.body);
    await pipeline(stream, progress, fs.createWriteStream(tempPath));
    await fsp.rename(tempPath, targetPath);
    if (typeof onProgress === 'function') onProgress(received, headerLength || received);
    return targetPath;
  } catch (error) {
    await fsp.unlink(tempPath).catch(() => undefined);
    throw error;
  }
}

async function findPackageExecutable(root) {
  const candidates = [];
  async function walk(directory, depth) {
    if (depth > 5) return;
    let entries = [];
    try {
      entries = await fsp.readdir(directory, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) await walk(full, depth + 1);
      else if (entry.isFile() && (entry.name === 'oninon' || entry.name === 'Oninon')) candidates.push(full);
    }
  }
  await walk(root, 0);
  candidates.sort(
    (a, b) => Number(b.includes(`${path.sep}opt${path.sep}`)) - Number(a.includes(`${path.sep}opt${path.sep}`)),
  );
  for (const candidate of candidates) {
    try {
      const stats = await fsp.stat(candidate);
      if ((stats.mode & 0o111) !== 0) return candidate;
    } catch {
      // Try the next candidate.
    }
  }
  return candidates[0] || null;
}

/**
 * Extract a Windows .rar update. Uses the tar.exe that ships with Windows 10 and 11
 * (which reads RAR archives), then UnRAR from WinRAR when the computer has it.
 */
async function extractWindowsRar(filePath, extractDir) {
  await fsp.rm(extractDir, { recursive: true, force: true });
  await fsp.mkdir(extractDir, { recursive: true });
  const systemRoot = process.env.SystemRoot || process.env.windir || 'C:\\Windows';
  const attempts = [
    [path.join(systemRoot, 'System32', 'tar.exe'), ['-xf', filePath, '-C', extractDir]],
    ['C:\\Program Files\\WinRAR\\UnRAR.exe', ['x', '-o+', '-idq', filePath, `${extractDir}\\`]],
    ['C:\\Program Files (x86)\\WinRAR\\UnRAR.exe', ['x', '-o+', '-idq', filePath, `${extractDir}\\`]],
  ];
  let lastError = null;
  for (const [command, args] of attempts) {
    try {
      await runCommand(command, args);
      return extractDir;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error('The update archive could not be opened on this computer.');
}

/** Find oninon.exe inside an extracted update folder. */
async function findOninonExe(root) {
  let entries = [];
  try {
    entries = await fsp.readdir(root, { withFileTypes: true });
  } catch {
    return null;
  }
  const direct = entries.find(
    (entry) => entry.isFile() && entry.name.toLowerCase() === 'oninon.exe',
  );
  if (direct) return path.join(root, direct.name);
  for (const entry of entries) {
    if (entry.isDirectory()) {
      const nested = await findOninonExe(path.join(root, entry.name));
      if (nested) return nested;
    }
  }
  return null;
}

/**
 * Unpack a downloaded update ahead of time, so installing later (on quit or on Restart)
 * is only a quick file swap. Installers that need no unpacking return null.
 */
async function prepareUpdate(options) {
  const { kind, filePath, extractImpl = extractWindowsRar } = options;

  if (kind === 'rar') {
    const extractDir = `${filePath}.extracted`;
    await extractImpl(filePath, extractDir);
    const extractedExe = await findOninonExe(extractDir);
    if (!extractedExe) throw new Error('The update file did not contain the Oninon app.');
    return { extractDir, extractedExe };
  }

  if (kind === 'mac-zip') {
    const extractDir = `${filePath}.extracted`;
    await fsp.rm(extractDir, { recursive: true, force: true });
    await fsp.mkdir(extractDir, { recursive: true });
    await runCommand('ditto', ['-x', '-k', filePath, extractDir]);
    const entries = await fsp.readdir(extractDir);
    const appEntry = entries.find((entry) => entry.endsWith('.app'));
    if (!appEntry) throw new Error('The update file did not contain the Oninon app.');
    return { extractDir, newApp: path.join(extractDir, appEntry) };
  }

  if (kind === 'deb') {
    const extractDir = `${filePath}.extracted`;
    await fsp.rm(extractDir, { recursive: true, force: true });
    await fsp.mkdir(extractDir, { recursive: true });
    await runCommand('dpkg-deb', ['-x', filePath, extractDir]);
    const executable = await findPackageExecutable(extractDir);
    if (!executable) throw new Error('The update package did not contain the Oninon app.');
    await fsp.chmod(executable, 0o755).catch(() => undefined);
    return { extractDir, executable };
  }

  // The NSIS setup and the AppImage are ready to install as downloaded.
  return null;
}

/**
 * Install a downloaded update for the current platform, without any user prompt.
 * The heavy work runs from a detached helper so it can finish after this process exits.
 */
async function installUpdate(options) {
  const {
    kind,
    filePath,
    relaunch,
    executablePath,
    appImagePath = '',
    spawnImpl = spawn,
    pid = process.pid,
    extractImpl = extractWindowsRar,
    prepared = null,
  } = options;

  if (kind === 'rar') {
    // Windows updates are portable .rar archives. Extract the new version, then wait for
    // this app to exit, copy the new files into the current app folder and open it again.
    const ready = prepared && prepared.extractDir ? prepared : await prepareUpdate({ kind, filePath, extractImpl });
    const extractDir = ready.extractDir;
    const extractedExe = ready.extractedExe || (await findOninonExe(extractDir));
    if (!extractedExe) throw new Error('The update file did not contain the Oninon app.');
    const appDir = path.dirname(executablePath || extractedExe);
    const targetExe = executablePath || extractedExe;
    const sameDir = path.resolve(appDir).toLowerCase() === path.resolve(extractDir).toLowerCase();
    const parts = ['ping -n 4 127.0.0.1 >nul'];
    if (!sameDir) {
      // Copy only newer or different files. Never delete anything in the app folder,
      // because the user may have extracted the archive into a normal folder.
      parts.push(
        `robocopy "${extractDir}" "${appDir}" /E /IS /NFL /NDL /NJH /NJS /NP /R:3 /W:1 >nul`,
      );
    }
    if (relaunch) parts.push(`start "" "${targetExe}"`);
    const child = spawnImpl('cmd.exe', ['/d', '/s', '/c', parts.join(' & ')], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    if (child && typeof child.unref === 'function') child.unref();
    return { ok: true };
  }

  if (kind === 'nsis') {
    // Silent setup (/S) installs for the current user without a window. Wait about
    // 3 seconds first so this app can exit and release its files. Relaunching is a
    // separate step: an old portable copy runs from a temp folder that is deleted
    // when it exits, so start the installed app when it exists and fall back to
    // the current executable path otherwise.
    let launch = '';
    if (relaunch) {
      launch = executablePath
        ? ` & if exist "${WINDOWS_INSTALLED_EXE}" (start "" "${WINDOWS_INSTALLED_EXE}") else (start "" "${executablePath}")`
        : ` & if exist "${WINDOWS_INSTALLED_EXE}" start "" "${WINDOWS_INSTALLED_EXE}"`;
    }
    const command = `ping -n 4 127.0.0.1 >nul & "${filePath}" /S${launch}`;
    const child = spawnImpl('cmd.exe', ['/d', '/s', '/c', command], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    if (child && typeof child.unref === 'function') child.unref();
    return { ok: true };
  }

  if (kind === 'mac-zip') {
    const ready = prepared && prepared.newApp ? prepared : await prepareUpdate({ kind, filePath });
    const newApp = ready.newApp;
    const targetApp = path.resolve(path.dirname(executablePath), '..', '..');
    const script = [
      `while kill -0 ${pid} 2>/dev/null; do sleep 0.2; done`,
      `rm -rf "${targetApp}"`,
      `cp -R "${newApp}" "${targetApp}"`,
      `xattr -dr com.apple.quarantine "${targetApp}" 2>/dev/null || true`,
      relaunch ? `open "${targetApp}"` : 'true',
    ].join('\n');
    const child = spawnImpl('/bin/sh', ['-c', script], { detached: true, stdio: 'ignore' });
    if (child && typeof child.unref === 'function') child.unref();
    return { ok: true };
  }

  if (kind === 'appimage') {
    let launchTarget = filePath;
    let replaced = false;
    if (appImagePath) {
      try {
        const nextPath = `${appImagePath}.update`;
        await fsp.copyFile(filePath, nextPath);
        await fsp.chmod(nextPath, 0o755);
        await fsp.rename(nextPath, appImagePath);
        launchTarget = appImagePath;
        replaced = true;
      } catch {
        // The installed file could not be replaced; run the downloaded copy instead.
      }
    }
    if (relaunch) {
      const args = replaced ? [] : ['--appimage-extract-and-run'];
      if (!replaced) await fsp.chmod(filePath, 0o755).catch(() => undefined);
      // Wait two seconds so the old process exits first and the single-instance lock is free.
      const child = spawnImpl('/bin/sh', ['-c', 'sleep 2; exec "$@"', 'sh', launchTarget, ...args], {
        detached: true,
        stdio: 'ignore',
        env: { ...process.env },
      });
      if (child && typeof child.unref === 'function') child.unref();
    }
    return { ok: true };
  }

  if (kind === 'deb') {
    const ready = prepared && prepared.executable ? prepared : await prepareUpdate({ kind, filePath });
    const executable = ready.executable;
    if (relaunch) {
      // Wait two seconds so the old process exits first and the single-instance lock is free.
      const child = spawnImpl('/bin/sh', ['-c', 'sleep 2; exec "$@"', 'sh', executable], {
        detached: true,
        stdio: 'ignore',
        env: { ...process.env },
      });
      if (child && typeof child.unref === 'function') child.unref();
    }
    return { ok: true };
  }

  throw new Error('This update file cannot be installed on this computer.');
}

function createUpdateController(options) {
  const {
    currentVersion = '0.0.0',
    platform = process.platform,
    arch = process.arch,
    chromeOS = false,
    userDataPath,
    executablePath = process.execPath,
    appImagePath = '',
    getRelaunch = () => true,
    fetchImpl,
    spawnImpl,
    installImpl,
    prepareImpl,
    onStateChange,
    enabled = true,
  } = options;

  let state = {
    status: enabled ? 'checking' : 'current',
    currentVersion,
    latestVersion: null,
    progress: enabled ? 0 : 1,
    pendingRelease: false,
    message: '',
  };
  let task = null;
  let installTask = null;
  // Set by check() once the download is unpacked and ready to install.
  let pendingInstall = null;

  function setState(patch) {
    state = { ...state, ...patch };
    if (typeof onStateChange === 'function') {
      try {
        onStateChange(state);
      } catch (error) {
        console.error('Update state listener failed', error);
      }
    }
    return state;
  }

  function getState() {
    return state;
  }

  async function runInternal(mode = 'install') {
    if (!enabled) return getState();
    if (state.status === 'installing' || state.status === 'ready') return getState();
    // While a newer version is still marked Working the app stays usable. Check again
    // quietly until the release is fully published.
    const quiet = state.status === 'current' && Boolean(state.pendingRelease);
    if (!quiet) {
      setState({
        status: 'checking',
        progress: 0,
        pendingRelease: false,
        message: 'Looking for a newer version of Oninon…',
      });
    }

    let release;
    try {
      release = await fetchLatestRelease(fetchImpl);
    } catch (error) {
      // A failed quiet re-check keeps the working app open; the next check tries again.
      if (quiet) return getState();
      return setState({ status: 'error', progress: 0, pendingRelease: false, message: friendlyError(error) });
    }

    const latestVersion = String(release.tag_name || '').trim().replace(/^v/i, '');
    if (!parseVersion(latestVersion)) {
      if (quiet) return getState();
      return setState({
        status: 'error',
        progress: 0,
        pendingRelease: false,
        message: 'The update server sent a version Oninon cannot read. Press Retry.',
      });
    }
    if (compareVersions(latestVersion, currentVersion) <= 0) {
      return setState({
        status: 'current',
        latestVersion,
        progress: 1,
        pendingRelease: false,
        message: `Oninon ${currentVersion} is up to date.`,
      });
    }
    if (!isReleaseReady(release)) {
      return setState({
        status: 'current',
        latestVersion,
        progress: 1,
        pendingRelease: true,
        message: `Oninon ${latestVersion} is not released yet. Oninon stays on ${currentVersion} and updates when the release is ready.`,
      });
    }

    const asset = selectAsset(release.assets, { platform, arch, chromeOS });
    if (!asset) {
      return setState({
        status: 'error',
        latestVersion,
        progress: 0,
        message: `Oninon ${latestVersion} is out, but there is no update file for this computer yet. Try again in a few minutes.`,
      });
    }

    const kind = assetKind(asset.name);
    const downloadUrl =
      asset.browser_download_url ||
      `https://github.com/${REPOS[0]}/releases/download/v${latestVersion}/${asset.name}`;
    const updatesDirectory = path.join(userDataPath || os.tmpdir(), 'updates');
    const filePath = path.join(updatesDirectory, asset.name);

    setState({
      status: 'available',
      latestVersion,
      progress: 0.02,
      pendingRelease: false,
      message: `Downloading Oninon ${latestVersion} in the background…`,
    });

    try {
      let cached = false;
      try {
        const stats = await fsp.stat(filePath);
        cached = stats.size > 0 && (!asset.size || stats.size === asset.size);
      } catch {
        cached = false;
      }

      if (!cached) {
        setState({ status: 'downloading', progress: 0.02, message: `Downloading Oninon ${latestVersion}…` });
        await downloadFile(downloadUrl, filePath, {
          fetchImpl,
          onProgress: (received, total) => {
            const expected = total || asset.size || 0;
            const fraction = expected > 0 ? received / expected : 0.5;
            setState({
              status: 'downloading',
              progress: Math.max(0.02, Math.min(0.92, fraction)),
              message: `Downloading Oninon ${latestVersion}… ${Math.round(fraction * 100)}%`,
            });
          },
        });
      }

      if (mode === 'prepare') {
        // The window stays open. Unpack the update now so Restart and quit only need a
        // quick file swap later.
        setState({
          status: 'downloading',
          progress: 0.92,
          message: `Getting Oninon ${latestVersion} ready…`,
        });
        let prepared = null;
        try {
          prepared = await (typeof prepareImpl === 'function' ? prepareImpl : prepareUpdate)({
            kind,
            filePath,
            version: latestVersion,
            platform,
            arch,
            executablePath,
            appImagePath,
            spawnImpl,
          });
        } catch (error) {
          const reason = error && error.message ? String(error.message).slice(0, 140) : 'unknown error';
          return setState({
            status: 'error',
            progress: 0,
            message: `Oninon ${latestVersion} downloaded, but it could not be prepared: ${reason}. Press Retry.`,
          });
        }
        pendingInstall = { kind, filePath, version: latestVersion, prepared };
        return setState({
          status: 'ready',
          latestVersion,
          progress: 1,
          pendingRelease: false,
          message: `Oninon ${latestVersion} is ready. Press Restart to install it now, or it installs when you quit.`,
        });
      }

      setState({ status: 'installing', progress: 0.95, message: `Installing Oninon ${latestVersion}…` });
      const installer = typeof installImpl === 'function' ? installImpl : installUpdate;
      try {
        await installer({
          kind,
          filePath,
          version: latestVersion,
          relaunch: Boolean(getRelaunch()),
          platform,
          arch,
          executablePath,
          appImagePath,
          spawnImpl,
        });
      } catch (error) {
        // The download worked, so do not call this an offline problem.
        const reason = error && error.message ? String(error.message).slice(0, 140) : 'unknown error';
        return setState({
          status: 'error',
          progress: 0,
          message: `Oninon ${latestVersion} downloaded, but it could not be installed: ${reason}. Press Retry.`,
        });
      }
      return setState({
        status: 'installing',
        progress: 1,
        message: `Oninon ${latestVersion} is installed. It opens again in a moment.`,
      });
    } catch (error) {
      return setState({ status: 'error', progress: 0, message: friendlyError(error) });
    }
  }

  async function installInternal(relaunch) {
    if (!pendingInstall) return getState();
    if (installTask) return installTask;
    const target = pendingInstall;
    setState({ status: 'installing', progress: 0.98, message: `Installing Oninon ${target.version}…` });
    installTask = (async () => {
      try {
        const installer = typeof installImpl === 'function' ? installImpl : installUpdate;
        await installer({
          kind: target.kind,
          filePath: target.filePath,
          version: target.version,
          relaunch: Boolean(relaunch),
          platform,
          arch,
          executablePath,
          appImagePath,
          spawnImpl,
          prepared: target.prepared || null,
        });
      } catch (error) {
        // The download worked, so do not call this an offline problem.
        const reason = error && error.message ? String(error.message).slice(0, 140) : 'unknown error';
        return setState({
          status: 'error',
          progress: 0,
          message: `Oninon ${target.version} downloaded, but it could not be installed: ${reason}. Press Retry.`,
        });
      }
      pendingInstall = null;
      return setState({
        status: 'installing',
        progress: 1,
        pendingRelease: false,
        message: relaunch
          ? `Oninon ${target.version} is installed. It opens again in a moment.`
          : `Oninon ${target.version} is installed. It opens with the new version next time.`,
      });
    })().finally(() => {
      installTask = null;
    });
    return installTask;
  }

  /** Check and download in the background and get the update ready. It never installs. */
  function check() {
    if (task) return task;
    task = runInternal('prepare').finally(() => {
      task = null;
    });
    return task;
  }

  /** Check, download and install. Used by the hidden login start. */
  function run() {
    if (task) return task;
    task = runInternal('install').finally(() => {
      task = null;
    });
    return task;
  }

  /** Install an update that check() made ready. */
  function install(opts = {}) {
    return installInternal(opts.relaunch !== false);
  }

  /** Install a ready update while the app quits. Returns null when none is waiting. */
  function installOnQuit() {
    if (state.status !== 'ready' || !pendingInstall) return Promise.resolve(null);
    return installInternal(false);
  }

  /** True when a downloaded update is ready and installOnQuit() would install it. */
  function canInstallOnQuit() {
    return state.status === 'ready' && Boolean(pendingInstall);
  }

  return { getState, run, check, install, installOnQuit, canInstallOnQuit, enabled };
}

/** Start Oninon hidden when the user logs in, so updates land before the app is opened. */
function registerAutoStart({ app, platform = process.platform, execPath, appImagePath = '', configHome }) {
  try {
    if (platform === 'linux') {
      const base = configHome || process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
      const directory = path.join(base, 'autostart');
      fs.mkdirSync(directory, { recursive: true });
      const command = appImagePath || execPath;
      const quoted = `"${String(command).replace(/(["\\$`])/g, '\\$1')}" --background-update`;
      const lines = [
        '[Desktop Entry]',
        'Type=Application',
        'Name=Oninon Update',
        'Comment=Updates Oninon in the background when you log in',
        `Exec=${quoted}`,
        'Terminal=false',
        'NoDisplay=true',
        'X-GNOME-Autostart-enabled=true',
        '',
      ];
      fs.writeFileSync(path.join(directory, 'oninon-update.desktop'), lines.join('\n'), 'utf8');
      return true;
    }
    if (!app || typeof app.setLoginItemSettings !== 'function') return false;
    if (platform === 'win32') {
      app.setLoginItemSettings({ openAtLogin: true, path: execPath, args: ['--background-update'] });
      return true;
    }
    if (platform === 'darwin') {
      app.setLoginItemSettings({ openAtLogin: true });
      return true;
    }
  } catch (error) {
    console.error('Could not register Oninon auto-start', error);
  }
  return false;
}

/** True when this launch is the hidden login update run. */
function isLoginLaunch(app, argv = process.argv) {
  if (Array.isArray(argv) && argv.includes('--background-update')) return true;
  try {
    if (app && typeof app.getLoginItemSettings === 'function') {
      const settings = app.getLoginItemSettings({ args: ['--background-update'] });
      return Boolean(settings && (settings.wasOpenedAtLogin || settings.wasOpenedAsHidden));
    }
  } catch {
    // Not a login launch.
  }
  return false;
}

module.exports = {
  assetKind,
  compareVersions,
  createUpdateController,
  downloadFile,
  fetchLatestRelease,
  friendlyError,
  installUpdate,
  isLoginLaunch,
  isReleaseReady,
  parseVersion,
  prepareUpdate,
  registerAutoStart,
  selectAsset,
};
