'use strict';

/**
 * Windows live wallpaper support.
 *
 * Explorer paints the desktop in a "WorkerW" window that lives behind the desktop icons.
 * Asking Progman to spawn that layer and then parenting our borderless BrowserWindow into it
 * turns the renderer into a true wallpaper: behind icons, above the wallpaper bitmap, and not
 * listed in Alt+Tab or the taskbar.
 *
 * Win32 calls use koffi (prebuilt Node-API binaries, no compiler needed).
 */

let koffi = null;
let api = null;
let cachedHost = 0n;

function toBig(value) {
  if (value === null || value === undefined) return 0n;
  return typeof value === 'bigint' ? value : BigInt(value);
}

function loadApi() {
  if (api) return api;
  if (process.platform !== 'win32') {
    throw new Error('The Windows desktop layer is only available on Windows.');
  }
  // Loaded lazily so macOS and Linux never touch the native module.
  // eslint-disable-next-line global-require
  koffi = require('koffi');
  const user32 = koffi.load('user32.dll');
  const define = (name, result, args) => user32.func('__stdcall', name, result, args);
  api = {
    EnumWindowsProc: koffi.proto('__stdcall', 'EnumWindowsProc', 'bool', ['uint64', 'int64']),
    FindWindowW: define('FindWindowW', 'uint64', ['str16', 'str16']),
    FindWindowExW: define('FindWindowExW', 'uint64', ['uint64', 'uint64', 'str16', 'str16']),
    SendMessageTimeoutW: define('SendMessageTimeoutW', 'int64', [
      'uint64',
      'uint',
      'uint64',
      'int64',
      'uint',
      'uint',
      'uint64',
    ]),
    SetParent: define('SetParent', 'uint64', ['uint64', 'uint64']),
    SetWindowPos: define('SetWindowPos', 'bool', [
      'uint64',
      'uint64',
      'int',
      'int',
      'int',
      'int',
      'uint',
    ]),
    ShowWindow: define('ShowWindow', 'bool', ['uint64', 'int']),
    IsWindow: define('IsWindow', 'bool', ['uint64']),
    GetAncestor: define('GetAncestor', 'uint64', ['uint64', 'uint']),
    GetWindowLongPtrW: define('GetWindowLongPtrW', 'int64', ['uint64', 'int']),
    SetWindowLongPtrW: define('SetWindowLongPtrW', 'int64', ['uint64', 'int', 'int64']),
    EnumWindows: define('EnumWindows', 'bool', ['void*', 'int64']),
  };
  return api;
}

/** Find the desktop wallpaper host behind the icon layer. 0n means it was not found. */
function resolveWallpaperHost() {
  const a = loadApi();
  const progman = toBig(a.FindWindowW('Progman', null));
  if (progman === 0n) return 0n;

  // WM_SPAWN_WORKERW = 0x052C. This asks Progman to create the WorkerW layer.
  a.SendMessageTimeoutW(progman, 0x052c, 0n, 0n, 0x0002, 1000, 0n);

  let workerW = 0n;
  const callback = koffi.register((hwnd) => {
    const topLevel = toBig(hwnd);
    const defView = toBig(a.FindWindowExW(topLevel, 0n, 'SHELLDLL_DefView', null));
    if (defView !== 0n) {
      // The WorkerW we want is the sibling after the window that hosts SHELLDLL_DefView.
      workerW = toBig(a.FindWindowExW(0n, topLevel, 'WorkerW', null));
    }
    return true;
  }, koffi.pointer(a.EnumWindowsProc));

  try {
    a.EnumWindows(callback, 0n);
  } finally {
    koffi.unregister(callback);
  }

  if (workerW === 0n) {
    // Fallbacks for shell layouts where the icons live under Progman directly.
    workerW = toBig(a.FindWindowExW(progman, 0n, 'WorkerW', null));
  }
  if (workerW === 0n) {
    workerW = progman;
  }
  cachedHost = workerW;
  return workerW;
}

function getHost() {
  const a = loadApi();
  if (cachedHost !== 0n && a.IsWindow(cachedHost)) return cachedHost;
  cachedHost = 0n;
  return resolveWallpaperHost();
}

/** Read the native window handle from an Electron BrowserWindow as a BigInt. */
function windowHandle(win) {
  const buffer = win.getNativeWindowHandle();
  if (buffer.length >= 8) return buffer.readBigUInt64LE(0);
  return BigInt(buffer.readUInt32LE(0));
}

/**
 * Parent a BrowserWindow into the desktop wallpaper layer and size it in physical pixels.
 * @param {import('electron').BrowserWindow} win
 * @param {{x: number, y: number, width: number, height: number}} rect Physical pixels.
 */
function attachToDesktop(win, rect) {
  const a = loadApi();
  const host = getHost();
  if (host === 0n) {
    throw new Error('Could not find the Windows desktop wallpaper layer (WorkerW).');
  }
  const child = windowHandle(win);
  const GWL_STYLE = -16;
  const WS_CHILD = 0x40000000n;
  const WS_POPUP = 0x80000000n;
  const SW_SHOW = 5;
  const SWP_NOACTIVATE = 0x0010;
  const SWP_SHOWWINDOW = 0x0040;
  const GA_PARENT = 1;

  // WS_CHILD is required. Without it the window stays an owned popup and the wallpaper
  // image can repaint over it intermittently.
  const style = toBig(a.GetWindowLongPtrW(child, GWL_STYLE));
  a.SetWindowLongPtrW(child, GWL_STYLE, (style & ~WS_POPUP) | WS_CHILD);
  a.SetParent(child, host);
  a.ShowWindow(child, SW_SHOW);
  a.SetWindowPos(
    child,
    0n,
    Math.round(rect.x),
    Math.round(rect.y),
    Math.round(rect.width),
    Math.round(rect.height),
    SWP_NOACTIVATE | SWP_SHOWWINDOW,
  );

  const parent = toBig(a.GetAncestor(child, GA_PARENT));
  if (parent !== host) {
    throw new Error('The live wallpaper window could not be attached to the desktop.');
  }
}

function positionWindow(win, rect) {
  const a = loadApi();
  const child = windowHandle(win);
  const SWP_NOACTIVATE = 0x0010;
  const SWP_SHOWWINDOW = 0x0040;
  a.SetWindowPos(
    child,
    0n,
    Math.round(rect.x),
    Math.round(rect.y),
    Math.round(rect.width),
    Math.round(rect.height),
    SWP_NOACTIVATE | SWP_SHOWWINDOW,
  );
}

function detachFromDesktop(win) {
  try {
    const a = loadApi();
    const child = windowHandle(win);
    if (a.IsWindow(child)) a.SetParent(child, 0n);
  } catch {
    // The window may already be gone.
  }
}

function isAttachedToDesktop(win) {
  try {
    const a = loadApi();
    const child = windowHandle(win);
    if (!a.IsWindow(child) || cachedHost === 0n || !a.IsWindow(cachedHost)) return false;
    return toBig(a.GetAncestor(child, 1)) === cachedHost;
  } catch {
    return false;
  }
}

module.exports = {
  attachToDesktop,
  detachFromDesktop,
  isAttachedToDesktop,
  positionWindow,
  resolveWallpaperHost,
  windowHandle,
};
