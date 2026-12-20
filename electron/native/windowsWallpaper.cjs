'use strict';

const path = require('path');

/** Expand %VARIABLES% in registry values such as REG_EXPAND_SZ wallpaper paths. */
function expandWindowsEnv(value, env = process.env) {
  return String(value || '').replace(/%([^%]+)%/g, (whole, name) => {
    const key = Object.keys(env).find((entry) => entry.toLowerCase() === name.toLowerCase());
    return key && env[key] ? env[key] : whole;
  });
}

/** Read the wallpaper path from `reg query HKCU\Control Panel\Desktop /v WallPaper`. */
function parseRegWallpaper(output, env = process.env) {
  const match = String(output || '').match(/WallPaper\s+REG_\w+\s+(.*)/);
  if (!match) return '';
  return expandWindowsEnv(match[1].replace(/[\r\n]+$/, '').trim(), env);
}

/**
 * Read the wallpaper history (BackgroundHistoryPath0..) from
 * `reg query HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\Wallpapers`.
 * The newest wallpaper comes first; Windows moves an old wallpaper down the list when
 * another program sets a new one, so the user's own wallpaper can often be recovered here.
 */
function parseRegHistory(output, env = process.env) {
  const entries = [];
  const pattern = /BackgroundHistoryPath(\d+)\s+REG_\w+\s+(.*)/g;
  const text = String(output || '');
  let match = pattern.exec(text);
  while (match) {
    const value = expandWindowsEnv(match[2].replace(/[\r\n]+$/, '').trim(), env);
    if (value) entries.push({ index: Number(match[1]), path: value });
    match = pattern.exec(text);
  }
  entries.sort((a, b) => a.index - b.index);
  return entries.map((entry) => entry.path);
}

// Use the Windows path rules for Windows paths so the helpers behave the same on every system.
function pathApiFor(...values) {
  const windows = values.some((value) => /^[A-Za-z]:[\\/]/.test(String(value)) || String(value).includes('\\'));
  return windows ? path.win32 : path;
}

/** True when the path is one of Oninon's own generated wallpaper images. */
function isOninonWallpaper(filePath, wallpapersDir) {
  if (!filePath || !wallpapersDir) return false;
  const api = pathApiFor(filePath, wallpapersDir);
  const normal = api.resolve(String(filePath));
  const directory = api.resolve(String(wallpapersDir));
  return normal === directory || normal.startsWith(directory + api.sep);
}

function uniquePaths(values) {
  const seen = new Set();
  const result = [];
  for (const value of values) {
    if (!value) continue;
    let key;
    try {
      key = pathApiFor(value).resolve(String(value));
    } catch {
      continue;
    }
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(String(value));
  }
  return result;
}

/**
 * Pick the wallpaper that belongs on the desktop when Oninon is not running.
 * The user's own current wallpaper wins. When Oninon's still image (or nothing usable)
 * is set, use the saved original, then Windows' own wallpaper history, then the
 * Windows default image.
 */
function pickWallpaper({
  current = '',
  saved = '',
  history = [],
  fallback = '',
  wallpapersDir = '',
  exists = () => false,
}) {
  const usable = (filePath) => {
    if (!filePath) return false;
    try {
      return Boolean(exists(filePath)) && !isOninonWallpaper(filePath, wallpapersDir);
    } catch {
      return false;
    }
  };
  if (usable(current)) return current;
  for (const candidate of uniquePaths([saved, ...history, fallback])) {
    if (usable(candidate)) return candidate;
  }
  return '';
}

module.exports = {
  expandWindowsEnv,
  isOninonWallpaper,
  parseRegHistory,
  parseRegWallpaper,
  pickWallpaper,
};
