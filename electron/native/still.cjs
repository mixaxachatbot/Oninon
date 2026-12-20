'use strict';

const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { buildLinuxPlan, detectDesktopFamily, desktopString } = require('./linuxDesktop.cjs');

function runCommand(file, args, options = {}) {
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      {
        timeout: options.timeout ?? 15000,
        windowsHide: true,
        maxBuffer: 1024 * 1024,
        env: options.env ?? process.env,
        encoding: 'utf8',
      },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr || stdout || error.message || '')
            .replace(/\u0000/g, '')
            .trim();
          const wrapped = new Error(detail || `${file} exited with an error.`);
          wrapped.code = error.code;
          wrapped.stdout = stdout;
          wrapped.stderr = stderr;
          reject(wrapped);
          return;
        }
        resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') });
      },
    );
  });
}

function firstLine(value, limit = 320) {
  const text = String(value || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' ');
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

function hasCommandOnPath(name, env = process.env) {
  const pathValue = env.PATH || env.Path || '';
  const extensions =
    process.platform === 'win32'
      ? (env.PATHEXT || '.EXE;.CMD;.BAT;.COM').split(';')
      : [''];
  for (const folder of pathValue.split(path.delimiter)) {
    if (!folder) continue;
    for (const extension of extensions) {
      const candidate = path.join(folder, `${name}${extension}`);
      try {
        fs.accessSync(candidate, fs.constants.X_OK);
        return true;
      } catch {
        // Keep looking.
      }
    }
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* Windows                                                             */
/* ------------------------------------------------------------------ */

function escapePowerShellSingle(value) {
  return String(value).replace(/'/g, "''");
}

function buildWindowsScript(filePath) {
  const wallpaper = escapePowerShellSingle(filePath);
  return [
    "$ErrorActionPreference = 'Stop'",
    `$wallpaper = '${wallpaper}'`,
    "$desktopKey = 'HKCU:\\Control Panel\\Desktop'",
    "Set-ItemProperty -Path $desktopKey -Name 'WallpaperStyle' -Value '10'",
    "Set-ItemProperty -Path $desktopKey -Name 'TileWallpaper' -Value '0'",
    "Add-Type -TypeDefinition @'",
    'using System;',
    'using System.Runtime.InteropServices;',
    'public static class OninonNativeWallpaper {',
    '  [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true, EntryPoint = "SystemParametersInfoW")]',
    '  public static extern int SystemParametersInfo(int uAction, int uParam, string lpvParam, int fuWinIni);',
    '}',
    "'@",
    '$ok = [OninonNativeWallpaper]::SystemParametersInfo(20, 0, $wallpaper, 3)',
    'if ($ok -eq 0) {',
    '  $code = [Runtime.InteropServices.Marshal]::GetLastWin32Error()',
    '  throw "SystemParametersInfo failed with Windows error $code."',
    '}',
    '',
  ].join('\r\n');
}

async function applyWindows(filePath) {
  const scriptPath = path.join(
    os.tmpdir(),
    `oninon-wallpaper-${process.pid}-${Date.now()}.ps1`,
  );
  const script = buildWindowsScript(filePath);
  // UTF-8 with BOM so Windows PowerShell 5.1 reads non-ASCII paths correctly.
  fs.writeFileSync(scriptPath, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(script, 'utf8')]));
  try {
    const powershell = process.env.SystemRoot
      ? path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
      : 'powershell.exe';
    await runCommand(
      powershell,
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
      { timeout: 25000 },
    );
    return { ok: true, method: 'windows-user32' };
  } catch (error) {
    const detail = firstLine(error.message).replace(/#< CLIXML/g, '').trim();
    return {
      ok: false,
      message: `Windows could not set the wallpaper.${detail ? ` ${detail}` : ''}`,
    };
  } finally {
    try {
      fs.unlinkSync(scriptPath);
    } catch {
      // The temp file may already be gone.
    }
  }
}

/* ------------------------------------------------------------------ */
/* macOS                                                               */
/* ------------------------------------------------------------------ */

function escapeAppleScript(value) {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/[\r\n]/g, ' ');
}

function buildMacScript(filePath) {
  const escaped = escapeAppleScript(filePath);
  return [
    'tell application "System Events"',
    '  tell every desktop',
    `    set picture to "${escaped}"`,
    '  end tell',
    'end tell',
    '',
  ].join('\n');
}

function explainMacError(raw) {
  const text = String(raw || '');
  const lower = text.toLowerCase();
  if (
    lower.includes('-1743') ||
    lower.includes('not authorized') ||
    lower.includes('not allowed') ||
    lower.includes('assistive access') ||
    lower.includes('automation')
  ) {
    return (
      'macOS blocked wallpaper access. Open System Settings → Privacy & Security → Automation ' +
      'and allow Oninon to control System Events, then try again.'
    );
  }
  if (lower.includes('-600') || lower.includes("isn't running")) {
    return 'System Events is not responding. Wait a moment and try again.';
  }
  const detail = firstLine(text);
  return `macOS could not set the wallpaper.${detail ? ` ${detail}` : ''}`;
}

async function applyMac(filePath) {
  try {
    await runCommand('osascript', ['-e', buildMacScript(filePath)], { timeout: 25000 });
    return { ok: true, method: 'macos-system-events' };
  } catch (error) {
    return { ok: false, message: explainMacError(error.message) };
  }
}

/**
 * True inside the ChromeOS "Linux development environment" (Crostini). ChromeOS does not
 * let Linux apps set the desktop wallpaper, so Oninon saves a PNG there instead.
 */
function detectChromeOS(env = process.env, existsSync = fs.existsSync, hostname = os.hostname()) {
  if (String(env.CHROMEOS_RELEASE_NAME || '').trim()) return true;
  try {
    if (existsSync('/dev/.cros_milestone') || existsSync('/opt/google/cros-containers')) return true;
  } catch {
    // Ignore filesystem errors and fall through to the hostname check.
  }
  return String(hostname || '').trim().toLowerCase() === 'penguin';
}

/* ------------------------------------------------------------------ */
/* Linux                                                               */
/* ------------------------------------------------------------------ */

async function applyXfce(filePath) {
  const list = await runCommand('xfconf-query', ['-c', 'xfce4-desktop', '-l'], { timeout: 12000 });
  const properties = list.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const imageProps = properties.filter((property) => property.endsWith('/last-image'));
  if (imageProps.length === 0) {
    throw new Error('Xfce has no desktop image properties yet.');
  }
  const styleProps = properties.filter((property) => property.endsWith('/image-style'));
  for (const property of imageProps) {
    await runCommand(
      'xfconf-query',
      ['-c', 'xfce4-desktop', '-p', property, '-s', filePath],
      { timeout: 12000 },
    );
  }
  for (const property of styleProps) {
    try {
      await runCommand(
        'xfconf-query',
        ['-c', 'xfce4-desktop', '-p', property, '-t', 'int', '-s', '5'],
        { timeout: 12000 },
      );
    } catch {
      // Image style is optional; the picture was already applied.
    }
  }
  return 'xfce4-desktop';
}

async function executeLinuxCandidate(candidate) {
  if (candidate.custom === 'xfce') {
    return applyXfce(candidate.filePath);
  }
  for (const step of candidate.commands) {
    try {
      await runCommand(step.cmd, step.args, { timeout: 15000 });
    } catch (error) {
      if (step.optional) continue;
      throw error;
    }
  }
  return candidate.id;
}

function describeLinuxFailure(env, errors) {
  const family = detectDesktopFamily(env);
  const desktop = desktopString(env) || 'unknown';
  if (!errors.length) {
    return (
      `No supported wallpaper tool was found for this Linux desktop (detected: ${desktop}). ` +
      'Oninon supports GNOME, KDE Plasma, Xfce, Cinnamon, MATE, LXQt, LXDE, Sway and Hyprland. ' +
      'For other window managers, install feh or nitrogen and try again.'
    );
  }
  const first = firstLine(errors[0]);
  return (
    `Linux could not set the wallpaper (desktop: ${desktop}, family: ${family}). ` +
    `${first ? `Details: ${first}` : ''}`
  );
}

async function applyLinux(filePath) {
  const env = process.env;
  const fileUri = pathToFileURL(filePath).href;
  const plan = buildLinuxPlan({
    env,
    hasCommand: (name) => hasCommandOnPath(name, env),
    filePath,
    fileUri,
  });
  if (plan.candidates.length === 0) {
    return { ok: false, message: describeLinuxFailure(env, []) };
  }
  const errors = [];
  for (const candidate of plan.candidates) {
    try {
      const method = await executeLinuxCandidate(candidate);
      return { ok: true, method };
    } catch (error) {
      errors.push(`${candidate.label}: ${firstLine(error.message)}`);
    }
  }
  return { ok: false, message: describeLinuxFailure(env, errors) };
}

/* ------------------------------------------------------------------ */
/* Public runtime                                                      */
/* ------------------------------------------------------------------ */

async function applyStillWallpaper(filePath) {
  if (typeof filePath !== 'string' || !filePath) {
    return { ok: false, message: 'The wallpaper file path is missing.' };
  }
  if (!fs.existsSync(filePath)) {
    return { ok: false, message: 'The wallpaper image could not be found on disk.' };
  }
  try {
    if (process.platform === 'win32') return await applyWindows(filePath);
    if (process.platform === 'darwin') return await applyMac(filePath);
    if (process.platform === 'linux') {
      if (detectChromeOS()) {
        return {
          ok: false,
          message:
            'ChromeOS controls its own wallpaper. Save the image as a PNG in Oninon and set it from Settings → Wallpaper.',
        };
      }
      return await applyLinux(filePath);
    }
    return { ok: false, message: `Setting a wallpaper is not supported on ${process.platform}.` };
  } catch (error) {
    return {
      ok: false,
      message: `The wallpaper could not be set. ${firstLine(error.message)}`.trim(),
    };
  }
}

module.exports = {
  applyStillWallpaper,
  buildLinuxPlan,
  buildKdeScript: require('./linuxDesktop.cjs').buildKdeScript,
  buildMacScript,
  buildWindowsScript,
  detectChromeOS,
  escapeAppleScript,
  escapePowerShellSingle,
  explainMacError,
  firstLine,
};
