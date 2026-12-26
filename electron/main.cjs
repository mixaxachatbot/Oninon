'use strict';

const { app, BrowserWindow, Menu, dialog, ipcMain, screen, session, shell } = require('electron');
const fs = require('fs');
const fsp = fs.promises;
const http = require('http');
const crypto = require('crypto');
const path = require('path');
const os = require('os');
const { execFileSync, execFile, spawn } = require('child_process');
const { pathToFileURL } = require('url');
const { applyStillWallpaper, detectChromeOS, firstLine } = require('./native/still.cjs');
const {
  isOninonWallpaper: isOninonWallpaperPath,
  parseRegHistory,
  parseRegWallpaper,
  pickWallpaper,
} = require('./native/windowsWallpaper.cjs');
const { createLiveController } = require('./live.cjs');
const { announceFirstLaunch } = require('./firstLaunch.cjs');
const { createUpdateController, isLoginLaunch, registerAutoStart } = require('./updater.cjs');

const APP_ID = 'com.oninon.app';
const PNG_PREFIX = 'data:image/png;base64,';
const MAX_PNG_BYTES = 64 * 1024 * 1024;
const MAX_PNG_DATA_URL_LENGTH = Math.ceil((MAX_PNG_BYTES * 4) / 3) + 64;
const KEEP_WALLPAPER_FILES = 4;

// A live wallpaper window sits under the desktop icons, so Chromium's occlusion detection
// keeps marking it hidden and stops painting frames on Windows. Turn that off and keep
// timers and the renderer at full speed while the wallpaper is on screen.
if (app.commandLine && typeof app.commandLine.appendSwitch === 'function') {
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
  app.commandLine.appendSwitch('disable-renderer-backgrounding');
  app.commandLine.appendSwitch('disable-background-timer-throttling');
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  bootstrap();
}

function bootstrap() {
  let mainWindow = null;
  let live = null;
  let isQuitting = false;
  let wallpaperState = { live: false, mode: 'still', name: '' };
  let updates = null;
  let updateTimer = null;
  let originalWallpaper = '';
  let quitCleanupStarted = false;
  let desktopRestored = false;
  let quitInstallDone = false;
  let signInPending = null;
  let oledWindows = [];

  // The hosted Oninon worker handles sign-in (Sign in with Freebuff) and the community API.
  const AUTH_ORIGIN = 'https://oninon.freebuff.site';

  function originalWallpaperFile() {
    return path.join(app.getPath('userData'), 'original-wallpaper.json');
  }

  function isOninonWallpaper(filePath) {
    return isOninonWallpaperPath(filePath, wallpaperDirectory());
  }

  function readWindowsWallpaperPath() {
    try {
      const output = execFileSync('reg', ['query', 'HKCU\\Control Panel\\Desktop', '/v', 'WallPaper'], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 4000,
      });
      // Theme wallpapers are often stored as REG_EXPAND_SZ values like %APPDATA%\...
      return parseRegWallpaper(output);
    } catch {
      return '';
    }
  }

  function readWindowsWallpaperHistory() {
    try {
      const output = execFileSync(
        'reg',
        ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Wallpapers'],
        { encoding: 'utf8', windowsHide: true, timeout: 4000 },
      );
      return parseRegHistory(output);
    } catch {
      return [];
    }
  }

  // The wallpaper that should be on the desktop when Oninon is not showing a live layer.
  function pickWindowsWallpaper(current) {
    return pickWallpaper({
      current,
      saved: originalWallpaper,
      history: readWindowsWallpaperHistory(),
      fallback: windowsDefaultWallpaper(),
      wallpapersDir: wallpaperDirectory(),
      exists: fs.existsSync,
    });
  }

  // The Windows wallpaper that ships with the system, used when Oninon never saw the
  // user's own wallpaper (for example after an upgrade from a version that did not save it).
  function windowsDefaultWallpaper() {
    const systemRoot = process.env.SystemRoot || 'C:\\Windows';
    const preferred = [
      path.join(systemRoot, 'Web', 'Wallpaper', 'Windows', 'img0.jpg'),
      path.join(systemRoot, 'Web', 'Wallpaper', 'Windows', 'img0.png'),
      path.join(systemRoot, 'Web', 'Wallpaper', 'Windows', 'img1.jpg'),
    ];
    for (const candidate of preferred) {
      if (fs.existsSync(candidate)) return candidate;
    }
    try {
      const stack = [path.join(systemRoot, 'Web', 'Wallpaper')];
      while (stack.length > 0) {
        const directory = stack.pop();
        let entries = [];
        try {
          entries = fs.readdirSync(directory, { withFileTypes: true });
        } catch {
          continue;
        }
        for (const entry of entries) {
          const full = path.join(directory, entry.name);
          if (entry.isDirectory()) stack.push(full);
          else if (/\.(jpe?g|png)$/i.test(entry.name)) return full;
        }
      }
    } catch {
      // Fall through to no default.
    }
    return '';
  }

  function saveOriginalWallpaper(filePath) {
    try {
      fs.mkdirSync(path.dirname(originalWallpaperFile()), { recursive: true });
      fs.writeFileSync(originalWallpaperFile(), JSON.stringify({ path: filePath }));
    } catch {
      // Saving is best effort; restoring still works for this session.
    }
  }

  // Remember the desktop wallpaper the user had before Oninon. Old versions replaced it
  // with Oninon's still PNG, so quitting must put the user's own wallpaper back.
  function loadOriginalWallpaper() {
    if (process.platform !== 'win32') return '';
    let saved = '';
    try {
      const parsed = JSON.parse(fs.readFileSync(originalWallpaperFile(), 'utf8'));
      if (
        parsed &&
        typeof parsed.path === 'string' &&
        parsed.path &&
        fs.existsSync(parsed.path) &&
        !isOninonWallpaper(parsed.path)
      ) {
        saved = parsed.path;
      }
    } catch {
      // No saved wallpaper yet.
    }
    const current = readWindowsWallpaperPath();
    const currentUsable = Boolean(current) && fs.existsSync(current) && !isOninonWallpaper(current);
    if (saved) {
      // If the user picked a new wallpaper outside Oninon, remember that one instead.
      if (currentUsable && path.resolve(current) !== path.resolve(saved)) {
        saveOriginalWallpaper(current);
        return current;
      }
      return saved;
    }
    if (currentUsable) {
      saveOriginalWallpaper(current);
      return current;
    }
    // Oninon's still image is on the desktop and nothing was saved yet (upgrade from an
    // old version): recover the user's last real wallpaper from Windows' own history.
    const recovered = pickWindowsWallpaper(current);
    if (recovered) saveOriginalWallpaper(recovered);
    return recovered;
  }

  // Windows only: remove the live layer, put the user's own wallpaper back and leave a
  // wallpaper the user picked outside Oninon alone. The wallpaper is always re-applied so
  // Windows repaints the desktop and no stopped live frame stays on screen. If no original
  // was saved, recover it from Windows' wallpaper history, then use the Windows default.
  async function restoreOriginalWallpaper() {
    if (process.platform !== 'win32') return;
    if (live) await live.stop(false);
    // Let Windows remove the live window before the desktop is repainted.
    await new Promise((resolve) => setTimeout(resolve, 250));
    const target = pickWindowsWallpaper(readWindowsWallpaperPath());
    if (!target) return;
    await applyStillWallpaper(target);
  }

  // If a previous Oninon version left its still PNG on the desktop, put the real wallpaper
  // back as soon as the app starts instead of waiting for the next quit.
  function repairStuckWindowsWallpaper() {
    if (process.platform !== 'win32') return Promise.resolve();
    const current = readWindowsWallpaperPath();
    if (!current || !isOninonWallpaper(current)) return Promise.resolve();
    const target = pickWindowsWallpaper(current);
    if (!target) return Promise.resolve();
    return applyStillWallpaper(target).then(() => undefined).catch(() => undefined);
  }

  /* ---------------------------------------------------------------- */
  /* Account sign-in (desktop)                                         */
  /* ---------------------------------------------------------------- */

  function sessionTokenFile() {
    return path.join(app.getPath('userData'), 'account-session.json');
  }

  function isValidSessionToken(token) {
    return (
      typeof token === 'string' &&
      token.length > 20 &&
      token.length <= 8192 &&
      /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)
    );
  }

  function readSessionToken() {
    try {
      const parsed = JSON.parse(fs.readFileSync(sessionTokenFile(), 'utf8'));
      return parsed && typeof parsed.token === 'string' && isValidSessionToken(parsed.token)
        ? parsed.token
        : '';
    } catch {
      return '';
    }
  }

  function saveSessionToken(token) {
    fs.mkdirSync(path.dirname(sessionTokenFile()), { recursive: true });
    fs.writeFileSync(sessionTokenFile(), JSON.stringify({ token }), { mode: 0o600 });
  }

  function clearSessionToken() {
    try {
      fs.unlinkSync(sessionTokenFile());
    } catch {
      // Already signed out.
    }
  }

  const SIGNED_IN_PAGE =
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Oninon sign-in</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#070708;color:#f4f4f5;font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}main{max-width:420px;padding:32px;border:1px solid rgba(255,255,255,.12);border-radius:20px;background:#101012;text-align:center}p{color:#a1a1aa;line-height:1.55}</style></head><body><main><h1>You are signed in</h1><p>You can close this tab and go back to Oninon.</p></main></body></html>';

  // Open the hosted sign-in page in the default browser. After sign-in the worker
  // redirects to a short-lived local listener on 127.0.0.1 with the signed app token.
  function signInWithBrowser() {
    if (signInPending) return signInPending;
    signInPending = new Promise((resolve) => {
      let settled = false;
      let timer = null;
      const state = crypto.randomBytes(24).toString('hex');
      const finish = (result) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        signInPending = null;
        try {
          server.close();
        } catch {
          // The listener may already be closed.
        }
        resolve(result);
      };
      const reply = (response, status, html) => {
        response.writeHead(status, {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          connection: 'close',
        });
        response.end(html);
      };
      const server = http.createServer((request, response) => {
        let target = null;
        try {
          target = new URL(request.url || '/', 'http://127.0.0.1');
        } catch {
          target = null;
        }
        if (!target || target.pathname !== '/callback') {
          reply(response, 404, 'Not found.');
          return;
        }
        const gotState = target.searchParams.get('state') || '';
        const token = target.searchParams.get('token') || '';
        if (gotState !== state || !isValidSessionToken(token)) {
          reply(
            response,
            400,
            '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Oninon sign-in</title></head><body><p>Sign-in did not finish. Return to Oninon and try again.</p></body></html>',
          );
          finish({ ok: false, message: 'Sign-in did not finish. Try again.' });
          return;
        }
        try {
          saveSessionToken(token);
        } catch {
          reply(
            response,
            500,
            '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Oninon sign-in</title></head><body><p>Oninon could not save the sign-in. Return to Oninon and try again.</p></body></html>',
          );
          finish({ ok: false, message: 'Oninon could not save the sign-in.' });
          return;
        }
        reply(response, 200, SIGNED_IN_PAGE);
        finish({ ok: true, token });
      });
      server.on('error', () => {
        finish({ ok: false, message: 'Oninon could not start the sign-in listener.' });
      });
      server.listen(0, '127.0.0.1', () => {
        const address = server.address();
        const port = address && typeof address === 'object' ? address.port : 0;
        if (!port) {
          finish({ ok: false, message: 'Oninon could not start the sign-in listener.' });
          return;
        }
        const url = `${AUTH_ORIGIN}/auth/desktop/start?port=${port}&state=${state}`;
        try {
          Promise.resolve(shell.openExternal(url)).catch(() => {
            finish({ ok: false, message: 'Oninon could not open your browser for sign-in.' });
          });
        } catch {
          finish({ ok: false, message: 'Oninon could not open your browser for sign-in.' });
        }
      });
      timer = setTimeout(() => finish({ ok: false, message: 'Sign-in timed out. Try again.' }), 5 * 60 * 1000);
      if (typeof timer.unref === 'function') timer.unref();
    });
    return signInPending;
  }

  // Updates never block the app. Re-check after an error, after a release finishes
  // publishing, or every six hours in case a new version comes out while the app is open.
  function scheduleUpdateCheck(delay) {
    clearUpdateTimer();
    if (isQuitting) return;
    updateTimer = setTimeout(() => {
      updateTimer = null;
      if (!isQuitting && app.isPackaged && updates && mainWindow) void checkForUpdate();
    }, delay);
    if (typeof updateTimer.unref === 'function') updateTimer.unref();
  }

  function clearUpdateTimer() {
    if (updateTimer) {
      clearTimeout(updateTimer);
      updateTimer = null;
    }
  }

  // Check and download in the background. The window stays usable. The update installs
  // later, when the user presses Restart or quits Oninon.
  function checkForUpdate() {
    if (!updates) return Promise.resolve(null);
    clearUpdateTimer();
    return updates.check();
  }

  // Install a ready update now, then quit so the helper can swap the files and reopen.
  function installUpdateNow() {
    if (!updates) return Promise.resolve(null);
    return updates.install({ relaunch: true }).then((state) => {
      if (state && state.status === 'installing') {
        setTimeout(() => {
          isQuitting = true;
          // Go through before-quit so the desktop wallpaper is restored first.
          app.quit();
        }, 600);
      }
      return state;
    });
  }

  const devUrl = process.env.VITE_DEV_SERVER_URL || '';
  const allowedDevOrigin = devUrl ? new URL(devUrl).origin : null;
  const productionEntry = pathToFileURL(path.join(__dirname, '..', 'dist', 'index.html')).href;
  const productionPathname = new URL(productionEntry).pathname;
  const rendererEntry = allowedDevOrigin
    ? new URL('index.html', devUrl.endsWith('/') ? devUrl : `${devUrl}/`).href
    : productionEntry;
  const preloadPath = path.join(__dirname, 'preload.cjs');

  function getIconPath() {
    const candidate = app.isPackaged
      ? path.join(process.resourcesPath, 'icon.png')
      : path.join(__dirname, '..', 'build', 'icon.png');
    return fs.existsSync(candidate) ? candidate : undefined;
  }

  function isAllowedUrl(target) {
    try {
      const parsed = new URL(target);
      if (allowedDevOrigin) return parsed.origin === allowedDevOrigin;
      return parsed.protocol === 'file:' && parsed.pathname === productionPathname;
    } catch {
      return false;
    }
  }

  function isMainSender(event) {
    return Boolean(mainWindow && !mainWindow.isDestroyed() && event.sender === mainWindow.webContents);
  }

  function broadcastState() {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('wallpaper:state-changed', wallpaperState);
    }
  }

  function setupMenu() {
    if (process.platform !== 'darwin') {
      Menu.setApplicationMenu(null);
      return;
    }
    const template = [
      {
        label: app.name,
        submenu: [
          { role: 'about' },
          { type: 'separator' },
          { role: 'hide' },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit' },
        ],
      },
      {
        label: 'Edit',
        submenu: [
          { role: 'undo' },
          { role: 'redo' },
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'selectAll' },
        ],
      },
      {
        label: 'Window',
        submenu: [
          { role: 'minimize' },
          { role: 'zoom' },
          { type: 'separator' },
          { role: 'front' },
        ],
      },
    ];
    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
  }

  function createMainWindow() {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
      return mainWindow;
    }

    mainWindow = new BrowserWindow({
      width: 1480,
      height: 940,
      minWidth: 1040,
      minHeight: 700,
      title: 'Oninon',
      backgroundColor: '#0a0a0a',
      show: false,
      autoHideMenuBar: true,
      icon: getIconPath(),
      webPreferences: {
        preload: preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        backgroundThrottling: false,
      },
    });

    mainWindow.once('ready-to-show', () => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.show();
    });

    mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    mainWindow.webContents.on('will-navigate', (event, url) => {
      if (!isAllowedUrl(url)) event.preventDefault();
    });

    mainWindow.on('closed', () => {
      mainWindow = null;
      if (process.platform !== 'darwin') {
        // Windows and Linux have no always-available tray, so closing the editor stops a live
        // desktop and exits instead of leaving an invisible background process.
        const stopLive = live ? live.stop(false) : Promise.resolve(false);
        void stopLive.finally(() => {
          if (!isQuitting) app.quit();
        });
      }
    });

    mainWindow.loadURL(rendererEntry).catch((error) => {
      console.error('Failed to load the app window', error);
      dialog.showErrorBox(
        'Oninon could not start',
        firstLine(error && error.message ? error.message : 'The app interface could not be loaded.'),
      );
      app.quit();
    });

    return mainWindow;
  }

  /* ---------------------------------------------------------------- */
  /* Wallpaper files and payload validation                           */
  /* ---------------------------------------------------------------- */

  function decodePngDataUrl(dataUrl) {
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith(PNG_PREFIX)) {
      throw new Error('The wallpaper must be a PNG image.');
    }
    if (dataUrl.length > MAX_PNG_DATA_URL_LENGTH) {
      throw new Error('The wallpaper image is too large.');
    }
    const base64 = dataUrl.slice(PNG_PREFIX.length);
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
      throw new Error('The wallpaper image data is corrupted.');
    }
    const buffer = Buffer.from(base64, 'base64');
    if (
      buffer.length < 24 ||
      buffer[0] !== 0x89 ||
      buffer[1] !== 0x50 ||
      buffer[2] !== 0x4e ||
      buffer[3] !== 0x47
    ) {
      throw new Error('The wallpaper image is not valid PNG data.');
    }
    return buffer;
  }

  const EXPORT_FORMATS = {
    png: { ext: 'png', filter: { name: 'PNG image', extensions: ['png'] } },
    jpeg: { ext: 'jpg', filter: { name: 'JPEG image', extensions: ['jpg', 'jpeg'] } },
    webp: { ext: 'webp', filter: { name: 'WebP image', extensions: ['webp'] } },
  };

  function decodeExportDataUrl(dataUrl) {
    if (typeof dataUrl !== 'string') {
      throw new Error('The wallpaper must be a PNG image.');
    }
    const prefixes = [
      ['data:image/jpeg;base64,', 'jpeg'],
      ['data:image/webp;base64,', 'webp'],
      [PNG_PREFIX, 'png'],
    ];
    const match = prefixes.find(([prefix]) => dataUrl.startsWith(prefix));
    if (!match) {
      throw new Error('The wallpaper must be a PNG image.');
    }
    const [prefix, format] = match;
    if (dataUrl.length > MAX_PNG_DATA_URL_LENGTH) {
      throw new Error('The wallpaper image is too large.');
    }
    const base64 = dataUrl.slice(prefix.length);
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
      throw new Error('The wallpaper image data is corrupted.');
    }
    const buffer = Buffer.from(base64, 'base64');
    const valid =
      format === 'png'
        ? buffer.length >= 24 &&
          buffer[0] === 0x89 &&
          buffer[1] === 0x50 &&
          buffer[2] === 0x4e &&
          buffer[3] === 0x47
        : format === 'jpeg'
          ? buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
          : buffer.length >= 12 &&
            buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
            buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    if (!valid) {
      throw new Error(
        format === 'png' ? 'The wallpaper image is not valid PNG data.' : 'The image data is not valid.',
      );
    }
    return { buffer, format };
  }

  function wallpaperDirectory() {
    return path.join(app.getPath('userData'), 'wallpapers');
  }

  async function pruneWallpaperFiles(directory) {
    try {
      const entries = await fsp.readdir(directory, { withFileTypes: true });
      const files = entries
        .filter((entry) => entry.isFile() && /^wallpaper-\d+\.png$/.test(entry.name))
        .map((entry) => ({ name: entry.name, time: Number(entry.name.match(/\d+/)[0]) }))
        .sort((a, b) => b.time - a.time);
      for (const file of files.slice(KEEP_WALLPAPER_FILES)) {
        await fsp.unlink(path.join(directory, file.name)).catch(() => undefined);
      }
    } catch {
      // Cleanup is best effort.
    }
  }

  async function writeWallpaperFile(pngDataUrl) {
    const buffer = decodePngDataUrl(pngDataUrl);
    const directory = wallpaperDirectory();
    await fsp.mkdir(directory, { recursive: true });
    // A fresh file name every time avoids wallpaper caches on macOS and Linux.
    const filePath = path.join(directory, `wallpaper-${Date.now()}.png`);
    await fsp.writeFile(filePath, buffer);
    await pruneWallpaperFiles(directory);
    return filePath;
  }

  function picturesDirectory() {
    try {
      return app.getPath('pictures');
    } catch {
      // Some Linux systems have no XDG pictures directory; fall back to the home folder.
      return app.getPath('home');
    }
  }

  function runningOnChromeOS() {
    return process.platform === 'linux' && detectChromeOS();
  }

  // ChromeOS owns the desktop wallpaper. Save a visible PNG in Pictures/oninon instead,
  // which the user can pick in ChromeOS Settings → Wallpaper → Custom.
  async function saveChromeOsImage(pngDataUrl, name) {
    const buffer = decodePngDataUrl(pngDataUrl);
    const directory = path.join(picturesDirectory(), 'oninon');
    await fsp.mkdir(directory, { recursive: true });
    const base = exportFileName(`${name}.png`).replace(/\.png$/i, '');
    let target = path.join(directory, `${base}.png`);
    try {
      await fsp.access(target);
      target = path.join(directory, `${base}-${Date.now()}.png`);
    } catch {
      // No file with this name yet, so the plain name is free.
    }
    await fsp.writeFile(target, buffer);
    return target;
  }

  function exportFileName(input, extension = 'png') {
    let base = path
      .basename(typeof input === 'string' && input.trim() ? input.trim() : `wallpaper.${extension}`)
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    base = base
      .replace(/\.(png|jpe?g|webp)$/i, '')
      .replace(/[. ]+$/g, '')
      .slice(0, 60)
      .trim();
    return `${base || 'wallpaper'}.${extension}`;
  }

  function sanitizeLiveAssets(raw) {
    const assets = {};
    if (!raw || typeof raw !== 'object') return assets;
    for (const [key, value] of Object.entries(raw).slice(0, 8)) {
      if (typeof key !== 'string' || key.length > 200) continue;
      if (typeof value !== 'string' || value.length > 45 * 1024 * 1024) continue;
      if (!/^data:image\/(png|jpeg|webp|avif|bmp|gif);base64,/i.test(value)) continue;
      assets[key] = value;
    }
    return assets;
  }

  function sanitizeLiveScene(raw) {
    if (!raw || typeof raw !== 'object') return null;
    let scene;
    try {
      scene = JSON.parse(JSON.stringify(raw));
    } catch {
      return null;
    }
    const imageValid =
      scene.image === null ||
      (Boolean(scene.image) &&
        typeof scene.image === 'object' &&
        typeof scene.image.assetId === 'string');
    const valid =
      typeof scene.id === 'string' &&
      typeof scene.name === 'string' &&
      Array.isArray(scene.colors) &&
      scene.colors.length === 3 &&
      Boolean(scene.effects) &&
      typeof scene.effects === 'object' &&
      imageValid;
    return valid ? scene : null;
  }

  /* ---------------------------------------------------------------- */
  /* Add-ons, PC Optimizer and Fake OLED overlay                      */
  /* ---------------------------------------------------------------- */

  const WIN_ADVANCED =
    'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced';
  const WIN_PERSONALIZE =
    'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize';
const WIN_SEARCH = 'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Search';
const WIN_METRICS = 'HKCU\\Control Panel\\Desktop\\WindowMetrics';

  function runTool(file, args, timeout = 15000) {
    return new Promise((resolve) => {
      execFile(file, args, { timeout, windowsHide: true }, (error, stdout, stderr) => {
        resolve({
          ok: !error,
          stdout: String(stdout || ''),
          stderr: String(stderr || ''),
          error,
        });
      });
    });
  }

  function toolError(result, fallback) {
    const detail = firstLine(
      result.stderr || result.stdout || (result.error && result.error.message) || '',
    );
    return detail ? `${fallback} ${detail}` : fallback;
  }

  async function restartExplorer() {
    await runTool('taskkill', ['/f', '/im', 'explorer.exe'], 8000);
    await new Promise((resolve) => setTimeout(resolve, 600));
    try {
      const child = spawn('explorer.exe', [], { detached: true, stdio: 'ignore', windowsHide: true });
      if (typeof child.unref === 'function') child.unref();
    } catch {
      // Explorer usually starts again by itself.
    }
  }

  async function regSet(key, name, value, type = 'REG_DWORD') {
    const result = await runTool('reg', ['add', key, '/v', name, '/t', type, '/d', value, '/f']);
    if (!result.ok) throw new Error(toolError(result, 'Windows could not save the setting.'));
  }

  async function applyWindowsAddon(id, enable) {
    const on = enable ? '1' : '0';
    switch (id) {
      case 'win-taskbar-transparent':
        await regSet(WIN_ADVANCED, 'UseOLEDTaskbarTransparency', on);
        await restartExplorer();
        return enable
          ? 'Transparent taskbar is on. Explorer restarted. Windows 11 22H2 or newer is needed for full transparency.'
          : 'The taskbar is back to its normal look. Explorer restarted.';
      case 'win-taskbar-end-task':
        await regSet(WIN_ADVANCED, 'TaskbarEndTask', on);
        await restartExplorer();
        return enable
          ? 'Right-click a taskbar button to see End task. Explorer restarted.'
          : 'End task is removed from the taskbar menu. Explorer restarted.';
      case 'win-transparency':
        await regSet(WIN_PERSONALIZE, 'EnableTransparency', on);
        await restartExplorer();
        return enable
          ? 'Windows transparency effects are on. Explorer restarted.'
          : 'Windows transparency effects are off. Explorer restarted.';
      case 'win-dark-mode':
        await regSet(WIN_PERSONALIZE, 'AppsUseLightTheme', enable ? '0' : '1');
        await regSet(WIN_PERSONALIZE, 'SystemUsesLightTheme', enable ? '0' : '1');
        return enable
          ? 'Dark mode is on. Open apps again to see it.'
          : 'Light mode is on. Open apps again to see it.';
      case 'win-show-extensions':
        await regSet(WIN_ADVANCED, 'HideFileExt', enable ? '0' : '1');
        return enable
          ? 'File extensions are shown in File Explorer.'
          : 'File extensions are hidden in File Explorer.';
      case 'win-taskbar-left':
        await regSet(WIN_ADVANCED, 'TaskbarAl', enable ? '0' : '1');
        await restartExplorer();
        return enable
          ? 'Taskbar icons are on the left. Explorer restarted.'
          : 'Taskbar icons are centered again. Explorer restarted.';
      case 'win-search-hide':
        await regSet(WIN_SEARCH, 'SearchboxTaskbarMode', enable ? '1' : '2');
        await restartExplorer();
        return enable
          ? 'The taskbar search box is now an icon. Explorer restarted.'
          : 'The taskbar search box is back. Explorer restarted.';
      case 'win-animations':
        await regSet(WIN_METRICS, 'MinAnimate', enable ? '0' : '1', 'REG_SZ');
        return enable
          ? 'Window minimize and maximize animations are off.'
          : 'Window animations are on again.';
      default:
        throw new Error('This add-on is not for Windows.');
    }
  }

  async function defaultsWrite(domain, key, value, type = '-bool') {
    const result = await runTool('defaults', ['write', domain, key, type, value]);
    if (!result.ok) throw new Error(toolError(result, 'macOS could not save the setting.'));
  }

  async function applyMacAddon(id, enable) {
    const truth = enable ? 'true' : 'false';
    switch (id) {
      case 'mac-dock-autohide':
        await defaultsWrite('com.apple.dock', 'autohide', truth);
        await runTool('killall', ['Dock']);
        return enable
          ? 'The Dock now hides until you move the pointer to the screen edge.'
          : 'The Dock is always visible again.';
      case 'mac-menubar-autohide':
        await defaultsWrite('NSGlobalDomain', '_HIHideMenuBar', truth);
        await runTool('killall', ['SystemUIServer']);
        return enable
          ? 'The menu bar now hides until you move the pointer to the top edge.'
          : 'The menu bar is always visible again.';
      case 'mac-always-show-scrollbars':
        await defaultsWrite(
          'NSGlobalDomain',
          'AppleShowScrollBars',
          enable ? 'Always' : 'Automatic',
          '-string',
        );
        return enable
          ? 'Scroll bars are always visible in apps.'
          : 'Scroll bars show only while scrolling.';
      case 'mac-faster-windows':
        await defaultsWrite(
          'NSGlobalDomain',
          'NSAutomaticWindowAnimationsEnabled',
          enable ? 'false' : 'true',
        );
        return enable
          ? 'Window open and close animations are off.'
          : 'Window animations are on again.';
      default:
        throw new Error('This add-on is not for macOS.');
    }
  }

  async function hasGsettingsSchema(schema) {
    const result = await runTool('gsettings', ['list-schemas']);
    return result.ok && result.stdout.split(/\s+/).includes(schema);
  }

  async function applyLinuxAddon(id, enable) {
    switch (id) {
      case 'linux-transparent-panel': {
        const xfce = await runTool('xfconf-query', ['-c', 'xfce4-panel', '-l']);
        if (xfce.ok) {
          await runTool('xfconf-query', [
            '-c',
            'xfce4-panel',
            '-p',
            '/panels/panel-1/background-style',
            '-t',
            'int',
            '-s',
            enable ? '1' : '0',
          ]);
          const opacity = await runTool('xfconf-query', [
            '-c',
            'xfce4-panel',
            '-p',
            '/panels/panel-1/background-opacity',
            '-t',
            'int',
            '-s',
            enable ? '55' : '100',
          ]);
          if (!opacity.ok) {
            await runTool('xfconf-query', [
              '-c',
              'xfce4-panel',
              '-p',
              '/panels/panel-1/background-opacity',
              '-n',
              '-t',
              'int',
              '-s',
              enable ? '55' : '100',
            ]);
          }
          return enable
            ? 'The Xfce panel now shows your wallpaper through it.'
            : 'The Xfce panel is solid again.';
        }
        if (await hasGsettingsSchema('org.gnome.shell.extensions.dash-to-dock')) {
          const result = await runTool('gsettings', [
            'set',
            'org.gnome.shell.extensions.dash-to-dock',
            'background-opacity',
            enable ? '0.45' : '1.0',
          ]);
          if (!result.ok) throw new Error(toolError(result, 'Linux could not change the dock opacity.'));
          return enable ? 'The dock is now see-through.' : 'The dock is solid again.';
        }
        throw new Error('No supported panel found. Works with Xfce or GNOME with Dash to Dock.');
      }
      case 'linux-autohide-dock': {
        if (!(await hasGsettingsSchema('org.gnome.shell.extensions.dash-to-dock'))) {
          throw new Error('Dash to Dock is not installed.');
        }
        const result = await runTool('sh', [
          '-c',
          `gsettings set org.gnome.shell.extensions.dash-to-dock autohide ${enable ? 'true' : 'false'} && gsettings set org.gnome.shell.extensions.dash-to-dock dock-fixed ${enable ? 'false' : 'true'}`,
        ]);
        if (!result.ok) throw new Error(toolError(result, 'Linux could not change the dock.'));
        return enable
          ? 'The dock now hides until the pointer touches the screen edge.'
          : 'The dock stays on screen again.';
      }
      case 'linux-dark-style': {
        const result = await runTool('gsettings', [
          'set',
          'org.gnome.desktop.interface',
          'color-scheme',
          enable ? 'prefer-dark' : 'default',
        ]);
        if (!result.ok) throw new Error(toolError(result, 'gsettings is not available.'));
        return enable ? 'GNOME apps now use the dark style.' : 'GNOME apps use the default style again.';
      }
      case 'linux-animations': {
        const result = await runTool('gsettings', [
          'set',
          'org.gnome.desktop.interface',
          'enable-animations',
          enable ? 'false' : 'true',
        ]);
        if (!result.ok) throw new Error(toolError(result, 'gsettings is not available.'));
        return enable ? 'GNOME animations are off.' : 'GNOME animations are on again.';
      }
      default:
        throw new Error('This add-on is not for Linux.');
    }
  }

  async function runAddon(payload) {
    const id = payload && typeof payload.id === 'string' ? payload.id : '';
    const enable = Boolean(payload && payload.enable);
    try {
      let message;
      if (process.platform === 'win32') message = await applyWindowsAddon(id, enable);
      else if (process.platform === 'darwin') message = await applyMacAddon(id, enable);
      else message = await applyLinuxAddon(id, enable);
      return { ok: true, message };
    } catch (error) {
      return {
        ok: false,
        message:
          firstLine(error && error.message ? error.message : String(error)) ||
          'The add-on could not be applied.',
      };
    }
  }

  function optimizerInfo() {
    return {
      cores: os.cpus().length,
      memoryMb: Math.round(os.totalmem() / (1024 * 1024)),
      freeMemoryMb: Math.round(os.freemem() / (1024 * 1024)),
    };
  }

  async function directorySize(directory) {
    let total = 0;
    let entries = [];
    try {
      entries = await fsp.readdir(directory, { withFileTypes: true });
    } catch {
      return 0;
    }
    for (const entry of entries) {
      const target = path.join(directory, entry.name);
      if (entry.isDirectory()) total += await directorySize(target);
      else if (entry.isFile()) {
        try {
          total += (await fsp.stat(target)).size;
        } catch {
          // The file went away while we counted.
        }
      }
    }
    return total;
  }

  async function cleanTempFiles() {
    const directory = app.getPath('temp') || os.tmpdir();
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    let freed = 0;
    let removed = 0;
    let entries = [];
    try {
      entries = await fsp.readdir(directory, { withFileTypes: true });
    } catch {
      return { freedBytes: 0, removed: 0 };
    }
    for (const entry of entries.slice(0, 4000)) {
      const target = path.join(directory, entry.name);
      try {
        const stat = await fsp.lstat(target);
        if (stat.mtimeMs >= cutoff) continue;
        if (entry.isDirectory()) {
          const size = await directorySize(target);
          await fsp.rm(target, { recursive: true, force: true });
          freed += size;
          removed += 1;
        } else if (entry.isFile()) {
          await fsp.unlink(target);
          freed += stat.size;
          removed += 1;
        }
      } catch {
        // Files in use or without access are skipped.
      }
    }
    return { freedBytes: freed, removed };
  }

  async function cleanAppFiles() {
    let freed = 0;
    let removed = 0;
    try {
      const cache = session.defaultSession;
      if (cache && typeof cache.clearCache === 'function') await cache.clearCache();
    } catch {
      // Cache clearing is best effort.
    }
    const directory = wallpaperDirectory();
    try {
      const entries = await fsp.readdir(directory, { withFileTypes: true });
      const files = entries
        .filter((entry) => entry.isFile() && /^wallpaper-\d+\.png$/.test(entry.name))
        .map((entry) => ({ name: entry.name, time: Number(entry.name.match(/\d+/)[0]) }))
        .sort((a, b) => b.time - a.time);
      for (const file of files.slice(1)) {
        const target = path.join(directory, file.name);
        try {
          const stat = await fsp.stat(target);
          await fsp.unlink(target);
          freed += stat.size;
          removed += 1;
        } catch {
          // Already gone.
        }
      }
    } catch {
      // No wallpaper folder yet.
    }
    return { freedBytes: freed, removed };
  }

  async function optimizerClean(payload) {
    const target = payload && payload.target;
    if (target !== 'temp' && target !== 'app') {
      return { ok: false, message: 'Unknown clean-up target.' };
    }
    const result = target === 'temp' ? await cleanTempFiles() : await cleanAppFiles();
    return { ok: true, ...result };
  }

  function clampNumber(value, min, max, fallback) {
    const number = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
    return Math.min(max, Math.max(min, number));
  }

  function oledOverlayUrl(dim, vignette) {
    const html =
      '<!doctype html><html><head><meta charset="utf-8"><style>' +
      'html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent;pointer-events:none}' +
      `.dim{position:fixed;inset:0;background:rgba(0,0,0,${dim})}` +
      `.vig{position:fixed;inset:0;background:radial-gradient(ellipse at center,rgba(0,0,0,0) 52%,rgba(0,0,0,${vignette}) 100%)}` +
      '</style></head><body><div class="dim"></div><div class="vig"></div></body></html>';
    return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
  }

  function stopFakeOled() {
    const windows = oledWindows;
    oledWindows = [];
    for (const win of windows) {
      try {
        if (!win.isDestroyed()) win.destroy();
      } catch {
        // Already closed.
      }
    }
  }

  function startFakeOled(dim, vignette) {
    stopFakeOled();
    const displays =
      typeof screen.getAllDisplays === 'function'
        ? screen.getAllDisplays()
        : [screen.getPrimaryDisplay()];
    for (const display of displays) {
      const bounds = display.bounds;
      const win = new BrowserWindow({
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        frame: false,
        transparent: true,
        backgroundColor: '#00000000',
        hasShadow: false,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        focusable: false,
        show: false,
        enableLargerThanScreen: true,
        roundedCorners: false,
        title: 'Oninon Fake OLED',
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          devTools: false,
        },
      });
      oledWindows.push(win);
      win.on('closed', () => {
        oledWindows = oledWindows.filter((entry) => entry !== win);
      });
      try {
        win.setAlwaysOnTop(true, 'screen-saver');
      } catch {
        // Older Electron versions ignore the level argument.
      }
      try {
        win.setVisibleOnAllWorkspaces(true, {
          visibleOnFullScreen: true,
          skipTransformProcessType: true,
        });
      } catch {
        // Follows the current Space if this is unavailable.
      }
      try {
        win.setIgnoreMouseEvents(true, { forward: true });
      } catch {
        // The overlay stays click-through through the HTML as well.
      }
      win.loadURL(oledOverlayUrl(dim, vignette)).catch(() => undefined);
      win.once('ready-to-show', () => {
        if (!win.isDestroyed()) win.showInactive();
      });
      Promise.resolve().then(() => {
        try {
          if (!win.isDestroyed() && !win.isVisible()) win.showInactive();
        } catch {
          // The window closed again at once.
        }
      });
    }
  }

  function setFakeOled(payload) {
    const enabled = Boolean(payload && payload.enabled);
    if (!enabled) {
      stopFakeOled();
      return { ok: true, state: { active: false } };
    }
    const dim = clampNumber(payload && payload.dim, 0, 0.5, 0.14);
    const vignette = clampNumber(payload && payload.vignette, 0, 0.6, 0.32);
    try {
      startFakeOled(dim, vignette);
      const active = oledWindows.some((win) => !win.isDestroyed());
      if (!active) {
        return { ok: false, message: 'No display was found.', state: { active: false } };
      }
      return { ok: true, state: { active, dim, vignette } };
    } catch (error) {
      stopFakeOled();
      return {
        ok: false,
        message:
          firstLine(error && error.message ? error.message : String(error)) ||
          'The Fake OLED overlay could not start.',
        state: { active: false },
      };
    }
  }

  /* ---------------------------------------------------------------- */
  /* IPC handlers                                                     */
  /* ---------------------------------------------------------------- */

  function registerIpc() {
    ipcMain.handle('app:info', () => ({
      version: app.getVersion(),
      platform: process.platform,
      arch: process.arch,
      isDesktop: true,
    }));

    ipcMain.handle('updates:get-state', (event) => {
      if (!isMainSender(event)) return null;
      return updates ? updates.getState() : null;
    });

    ipcMain.handle('updates:retry', (event) => {
      if (!isMainSender(event)) return { ok: false, message: 'This request is not allowed.' };
      return checkForUpdate();
    });

    ipcMain.handle('updates:install', (event) => {
      if (!isMainSender(event)) return { ok: false, message: 'This request is not allowed.' };
      return installUpdateNow();
    });

    ipcMain.handle('auth:get-token', (event) => (isMainSender(event) ? readSessionToken() : null));

    ipcMain.handle('auth:signin', (event) => {
      if (!isMainSender(event)) return { ok: false, message: 'This request is not allowed.' };
      return signInWithBrowser();
    });

    ipcMain.handle('auth:signout', (event) => {
      if (!isMainSender(event)) return { ok: false, message: 'This request is not allowed.' };
      clearSessionToken();
      return { ok: true };
    });

    ipcMain.handle('addons:run', (event, payload) => {
      if (!isMainSender(event)) return { ok: false, message: 'This request is not allowed.' };
      return runAddon(payload);
    });

    ipcMain.handle('optimizer:info', (event) =>
      isMainSender(event)
        ? optimizerInfo()
        : { cores: 0, memoryMb: 0, freeMemoryMb: 0 },
    );

    ipcMain.handle('optimizer:clean', (event, payload) => {
      if (!isMainSender(event)) return { ok: false, message: 'This request is not allowed.' };
      return optimizerClean(payload);
    });

    ipcMain.handle('oled:set', (event, payload) => {
      if (!isMainSender(event)) {
        return { ok: false, message: 'This request is not allowed.', state: { active: false } };
      }
      return setFakeOled(payload);
    });

    ipcMain.handle('oled:get', () => ({
      active: oledWindows.some((win) => !win.isDestroyed()),
    }));

    ipcMain.handle('wallpaper:get-state', () => wallpaperState);

    ipcMain.handle('live:get-payload', () => {
      // The payload is set before the live page loads, so answer right away instead of
      // waiting for `isActive`. The live window asks for it while the page is still loading.
      const payload = live ? live.getPayload() : null;
      if (!payload) return null;
      return { scene: payload.scene, assets: payload.assets, name: payload.name };
    });

    ipcMain.handle('wallpaper:apply', async (event, payload) => {
      if (!isMainSender(event)) {
        return { ok: false, message: 'This wallpaper request is not allowed.' };
      }
      try {
        if (!payload || typeof payload !== 'object') {
          return { ok: false, message: 'The wallpaper request is empty.' };
        }
        const mode = payload.mode === 'live' || payload.mode === 'still' ? payload.mode : null;
        if (!mode) return { ok: false, message: 'Unknown wallpaper mode.' };
        const name =
          (typeof payload.name === 'string' && payload.name.trim()
            ? payload.name.trim()
            : 'Untitled wallpaper'
          ).slice(0, 80);

        if (runningOnChromeOS()) {
          const imagePath = await saveChromeOsImage(payload.pngDataUrl, name);
          if (wallpaperState.live || (live && live.isActive())) {
            await live.stop(false);
          }
          wallpaperState = {
            live: false,
            mode: 'still',
            name,
            path: imagePath,
            appliedAt: Date.now(),
          };
          broadcastState();
          if (mode === 'live') {
            return {
              ok: true,
              mode: 'still',
              fallback: true,
              method: 'chromeos-png',
              path: imagePath,
              message:
                `ChromeOS cannot show live wallpapers on its desktop. Oninon saved a still PNG to ${imagePath}. ` +
                'Open Settings → Wallpaper → Custom in ChromeOS and choose that file.',
            };
          }
          return {
            ok: true,
            mode: 'still',
            fallback: false,
            method: 'chromeos-png',
            path: imagePath,
            message:
              `ChromeOS controls the desktop wallpaper. Oninon saved the PNG to ${imagePath}. ` +
              'Open Settings → Wallpaper → Custom in ChromeOS and choose that file.',
          };
        }

        const filePath = await writeWallpaperFile(payload.pngDataUrl);

        if (mode === 'still') {
          const still = await applyStillWallpaper(filePath);
          if (!still.ok) {
            return { ok: false, message: still.message || 'The wallpaper could not be set.' };
          }
          if (wallpaperState.live || (live && live.isActive())) {
            await live.stop(false);
          }
          wallpaperState = {
            live: false,
            mode: 'still',
            name,
            path: filePath,
            appliedAt: Date.now(),
          };
          broadcastState();
          return {
            ok: true,
            mode: 'still',
            method: still.method,
            path: filePath,
            message: 'Still wallpaper is on your desktop.',
          };
        }

        const scene = sanitizeLiveScene(payload.scene);
        if (!scene) return { ok: false, message: 'The live scene data is missing or invalid.' };
        const assets = sanitizeLiveAssets(payload.assets);

        // Start the live layer first and do not touch the desktop wallpaper. When the app
        // quits, the live layer is removed and the user's own wallpaper is right there,
        // instead of Oninon's last still frame. Set the still PNG only as a fallback.
        try {
          await live.start({ scene, assets, name });
          wallpaperState = {
            live: true,
            mode: 'live',
            name,
            path: filePath,
            appliedAt: Date.now(),
          };
          broadcastState();
          return {
            ok: true,
            mode: 'live',
            method: 'live-desktop',
            path: filePath,
            message: 'Live desktop is playing. Keep Oninon open while it runs.',
          };
        } catch (liveError) {
          const reason = firstLine(liveError && liveError.message ? liveError.message : String(liveError));
          const still = await applyStillWallpaper(filePath);
          if (still.ok) {
            wallpaperState = {
              live: false,
              mode: 'still',
              name,
              path: filePath,
              appliedAt: Date.now(),
            };
            broadcastState();
            return {
              ok: true,
              mode: 'still',
              fallback: true,
              method: still.method,
              path: filePath,
              message: `Live desktop is not available on this system, so a still wallpaper was set instead.${
                reason ? ` (${reason})` : ''
              }`,
            };
          }
          return {
            ok: false,
            message: `The wallpaper could not be set. ${firstLine(still.message)} Live mode also failed: ${
              reason || 'unknown error'
            }`,
          };
        }
      } catch (error) {
        return {
          ok: false,
          message: firstLine(error && error.message ? error.message : String(error)) ||
            'The wallpaper could not be set.',
        };
      }
    });

    ipcMain.handle('wallpaper:stop-live', async (event) => {
      if (!isMainSender(event)) {
        return { ok: false, message: 'This request is not allowed.' };
      }
      try {
        const wasActive = live ? await live.stop(false) : false;
        if (wallpaperState.live || wasActive) {
          wallpaperState = { ...wallpaperState, live: false, mode: 'still' };
          broadcastState();
        }
        return { ok: true, state: wallpaperState };
      } catch (error) {
        return {
          ok: false,
          message: firstLine(error && error.message ? error.message : String(error)),
          state: wallpaperState,
        };
      }
    });

    ipcMain.handle('export:image', async (event, payload) => {
      if (!isMainSender(event)) {
        return { ok: false, message: 'This request is not allowed.' };
      }
      try {
        const decoded = decodeExportDataUrl(payload && payload.pngDataUrl);
        const format = EXPORT_FORMATS[decoded.format];
        const suggestedName = exportFileName(payload && payload.suggestedName, format.ext);
        const pictures = picturesDirectory();
        const window = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
        const result = await dialog.showSaveDialog(window, {
          title: 'Export wallpaper',
          defaultPath: path.join(pictures, suggestedName),
          buttonLabel: 'Export',
          filters: [format.filter],
        });
        if (result.canceled || !result.filePath) return { ok: false, canceled: true };
        const hasExtension =
          format.ext === 'jpg'
            ? /\.(jpe?g)$/i.test(result.filePath)
            : result.filePath.toLowerCase().endsWith(`.${format.ext}`);
        const target = hasExtension ? result.filePath : `${result.filePath}.${format.ext}`;
        await fsp.writeFile(target, decoded.buffer);
        return { ok: true, path: target };
      } catch (error) {
        return {
          ok: false,
          message: firstLine(error && error.message ? error.message : String(error)) ||
            'The image could not be saved.',
        };
      }
    });
  }

  /* ---------------------------------------------------------------- */
  /* App lifecycle                                                    */
  /* ---------------------------------------------------------------- */

  app.on('second-instance', () => {
    if (!app.isReady()) return;
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    } else {
      createMainWindow();
    }
  });

  app.on('activate', () => {
    if (!app.isReady()) return;
    if (!mainWindow || mainWindow.isDestroyed()) createMainWindow();
    else {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.on('before-quit', (event) => {
    isQuitting = true;
    stopFakeOled();
    if (live) void live.stop(false);
    // A ready update installs now, on quit, without reopening. The window is already closing.
    const installPending = Boolean(
      !quitInstallDone && app.isPackaged && updates && updates.canInstallOnQuit(),
    );
    // Put the user's own wallpaper back instead of leaving Oninon's still fallback image.
    const restorePending = process.platform === 'win32' && !desktopRestored;
    if (!installPending && !restorePending) return;
    event.preventDefault();
    if (quitCleanupStarted) return;
    quitCleanupStarted = true;
    const installTask = installPending
      ? Promise.resolve(updates.installOnQuit()).catch(() => undefined)
      : Promise.resolve();
    const restoreTask = restorePending
      ? restoreOriginalWallpaper().catch(() => undefined)
      : Promise.resolve();
    void Promise.all([installTask, restoreTask]).finally(() => {
      quitInstallDone = true;
      desktopRestored = true;
      app.quit();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-attach-webview', (event) => event.preventDefault());
  });

  app
    .whenReady()
    .then(() => {
      announceFirstLaunch(app.getPath('userData'));
      originalWallpaper = loadOriginalWallpaper();
      void repairStuckWindowsWallpaper();
      app.setAppUserModelId(APP_ID);
      setupMenu();
      try {
        session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
          callback(false);
        });
      } catch {
        // Permission hardening is best effort.
      }

      const backgroundUpdate = isLoginLaunch(app, process.argv);
      updates = createUpdateController({
        enabled: app.isPackaged,
        currentVersion: app.getVersion(),
        platform: process.platform,
        arch: process.arch,
        chromeOS: runningOnChromeOS(),
        userDataPath: app.getPath('userData'),
        executablePath: process.execPath,
        appImagePath: process.env.APPIMAGE || '',
        getRelaunch: () => Boolean(mainWindow && !mainWindow.isDestroyed()),
        onStateChange: (state) => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            if (state.status === 'error') scheduleUpdateCheck(5 * 60 * 1000);
            else if (state.status === 'current' && state.pendingRelease) {
              // The newer version is still being published: check again soon, quietly.
              scheduleUpdateCheck(60 * 1000);
            } else if (state.status === 'current') {
              // Look for newer releases while the app stays open.
              scheduleUpdateCheck(6 * 60 * 60 * 1000);
            } else clearUpdateTimer();
            mainWindow.webContents.send('updates:state-changed', state);
          }
        },
      });

      live = createLiveController({
        BrowserWindow,
        screen,
        app,
        preloadPath,
        rendererUrl: rendererEntry,
        onLiveChange: (isLive) => {
          if (!isLive && wallpaperState.live) {
            wallpaperState = { ...wallpaperState, live: false, mode: 'still' };
            broadcastState();
          }
        },
      });

      registerIpc();

      if (backgroundUpdate && app.isPackaged) {
        // Hidden login start: update in the background, then exit without a window.
        // If the user opens Oninon now, the second-instance event creates the window.
        void updates
          .run()
          .catch(() => null)
          .then((state) => {
            // Keep a window open when the user opened Oninon during a plain check. When an
            // update is installing, exit so the helper can swap the files.
            if (mainWindow && !mainWindow.isDestroyed() && (!state || state.status !== 'installing')) {
              return;
            }
            clearUpdateTimer();
            isQuitting = true;
            void repairStuckWindowsWallpaper().finally(() => app.quit());
          });
        return;
      }

      // Open the window right away, then check and download updates in the background.
      createMainWindow();
      if (app.isPackaged) {
        registerAutoStart({
          app,
          platform: process.platform,
          execPath: process.execPath,
          appImagePath: process.env.APPIMAGE || '',
        });
        void checkForUpdate();
      }
    })
    .catch((error) => {
      console.error('Oninon failed to start', error);
      dialog.showErrorBox(
        'Oninon could not start',
        firstLine(error && error.message ? error.message : String(error)),
      );
      app.quit();
    });
}
