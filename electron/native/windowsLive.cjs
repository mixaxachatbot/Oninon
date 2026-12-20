'use strict';

/**
 * Windows live wallpaper support.
 *
 * Explorer paints the desktop in a "WorkerW" window that lives behind the desktop icons.
 * Asking Progman to spawn that layer and then parenting our borderless BrowserWindow into it
 * turns the renderer into a true wallpaper: behind icons, above the wallpaper bitmap, and not
 * listed in Alt+Tab or the taskbar.
 *
 * Windows 10 and Windows 11 up to 23H2 use a top-level WorkerW sibling behind the icon host.
 * Windows 11 24H2 and later ("raised desktop") keeps a child WorkerW directly under Progman,
 * and Progman carries WS_EX_NOREDIRECTIONBITMAP. Both layouts are handled here.
 *
 * Win32 calls use koffi (prebuilt Node-API binaries, no compiler needed).
 */

let koffi = null;
let api = null;
let cachedHost = 0n;

const WM_SPAWN_WORKERW = 0x052c;
const GWL_STYLE = -16;
const GWL_EXSTYLE = -20;
const WS_CHILD = 0x40000000n;
const WS_POPUP = 0x80000000n;
const WS_EX_LAYERED = 0x00080000n;
const WS_EX_NOREDIRECTIONBITMAP = 0x00200000n;
const SW_SHOW = 5;
const SWP_NOACTIVATE = 0x0010;
const SWP_FRAMECHANGED = 0x0020;
const SWP_SHOWWINDOW = 0x0040;
const LWA_ALPHA = 0x2;
const SPI_SETDESKWALLPAPER = 0x0014;
const SPIF_UPDATEINIFILE = 0x01;
const SPIF_SENDCHANGE = 0x02;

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
    GetParent: define('GetParent', 'uint64', ['uint64']),
    SetLayeredWindowAttributes: define('SetLayeredWindowAttributes', 'bool', [
      'uint64',
      'uint',
      'uint8',
      'uint',
    ]),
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
    IsWindowVisible: define('IsWindowVisible', 'bool', ['uint64']),
    GetWindowLongPtrW: define('GetWindowLongPtrW', 'int64', ['uint64', 'int']),
    SetWindowLongPtrW: define('SetWindowLongPtrW', 'int64', ['uint64', 'int', 'int64']),
    EnumWindows: define('EnumWindows', 'bool', ['void*', 'int64']),
    GetClassNameW: define('GetClassNameW', 'int', ['uint64', 'void*', 'int']),
    SystemParametersInfoW: define('SystemParametersInfoW', 'bool', ['uint', 'uint', 'uint64', 'uint']),
  };
  return api;
}

function classNameOf(a, hwnd) {
  try {
    const buffer = Buffer.alloc(256);
    const length = a.GetClassNameW(hwnd, buffer, 128);
    if (length <= 0) return '';
    return buffer.toString('utf16le', 0, length * 2).replace(/\u0000+$/, '');
  } catch {
    return '';
  }
}

/** Find the desktop wallpaper host behind the icon layer. 0n means it was not found. */
function resolveWallpaperHost() {
  const a = loadApi();
  const progman = toBig(a.FindWindowW('Progman', null));
  if (progman === 0n) return 0n;

  // Ask the shell to create the wallpaper WorkerW layer. Newer Windows 11 builds need
  // wParam=0xD, lParam=0x1; older builds answer the classic 0,0 call. Send both.
  a.SendMessageTimeoutW(progman, WM_SPAWN_WORKERW, 0xdn, 0x1n, 0x0002, 1000, 0n);
  a.SendMessageTimeoutW(progman, WM_SPAWN_WORKERW, 0xdn, 0n, 0x0002, 1000, 0n);
  a.SendMessageTimeoutW(progman, WM_SPAWN_WORKERW, 0n, 0n, 0x0002, 1000, 0n);

  const raised =
    (toBig(a.GetWindowLongPtrW(progman, GWL_EXSTYLE)) & WS_EX_NOREDIRECTIONBITMAP) !== 0n;

  let workerW = 0n;
  let iconHost = 0n;

  if (raised) {
    // Windows 11 24H2+: the wallpaper WorkerW is a direct child of Progman, under the icons.
    workerW = toBig(a.FindWindowExW(progman, 0n, 'WorkerW', null));
  }

  if (workerW === 0n) {
    const callback = koffi.register((hwnd) => {
      const topLevel = toBig(hwnd);
      const defView = toBig(a.FindWindowExW(topLevel, 0n, 'SHELLDLL_DefView', null));
      if (defView === 0n) return true;
      iconHost = topLevel;
      // Classic layout: the wallpaper layer is the top-level WorkerW after the icon host.
      const sibling = toBig(a.FindWindowExW(0n, topLevel, 'WorkerW', null));
      if (sibling !== 0n) {
        workerW = sibling;
        return false;
      }
      // Raised layout where the icon host itself is the top-level WorkerW or Progman.
      if (classNameOf(a, topLevel) === 'WorkerW' && !raised) {
        workerW = topLevel;
        return false;
      }
      const child = toBig(a.FindWindowExW(topLevel, 0n, 'WorkerW', null));
      if (child !== 0n) {
        workerW = child;
        return false;
      }
      return true;
    }, koffi.pointer(a.EnumWindowsProc));

    try {
      a.EnumWindows(callback, 0n);
    } finally {
      koffi.unregister(callback);
    }
  }

  if (workerW === 0n) {
    // Fallbacks for shell layouts where the icons live under Progman directly.
    workerW = toBig(a.FindWindowExW(progman, 0n, 'WorkerW', null));
  }
  if (workerW === 0n && iconHost !== 0n) {
    workerW = iconHost;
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

  // WS_CHILD is required. Without it the window stays an owned popup and the wallpaper
  // image can repaint over it intermittently.
  const style = toBig(a.GetWindowLongPtrW(child, GWL_STYLE));
  a.SetWindowLongPtrW(child, GWL_STYLE, (style & ~WS_POPUP) | WS_CHILD);

  // A fully opaque layered window lets DWM composite Chromium's GPU surface behind the
  // desktop icons. Without it the wallpaper area can show black or stop updating.
  const exStyle = toBig(a.GetWindowLongPtrW(child, GWL_EXSTYLE));
  a.SetWindowLongPtrW(child, GWL_EXSTYLE, exStyle | WS_EX_LAYERED);
  a.SetLayeredWindowAttributes(child, 0, 255, LWA_ALPHA);

  a.SetParent(child, host);
  a.ShowWindow(child, SW_SHOW);
  a.SetWindowPos(
    child,
    0n,
    Math.round(rect.x),
    Math.round(rect.y),
    Math.round(rect.width),
    Math.round(rect.height),
    SWP_NOACTIVATE | SWP_FRAMECHANGED | SWP_SHOWWINDOW,
  );

  if (!a.IsWindow(host) || !a.IsWindow(child)) {
    throw new Error('The live wallpaper window could not be attached to the desktop.');
  }
}

function positionWindow(win, rect) {
  const a = loadApi();
  const child = windowHandle(win);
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

/**
 * True only when the window really needs to be attached again. Re-parenting on every tick
 * makes the GPU-composited surface flicker, and GetParent can return 0 on the Windows 11
 * raised desktop even while the window is correctly attached, so 0 is treated as attached.
 */
function needsReattach(win) {
  try {
    const a = loadApi();
    const child = windowHandle(win);
    if (!a.IsWindow(child)) return false;
    if (cachedHost === 0n || !a.IsWindow(cachedHost)) return true;
    const style = toBig(a.GetWindowLongPtrW(child, GWL_STYLE));
    if ((style & WS_CHILD) === 0n) return true;
    const parent = toBig(a.GetParent(child));
    if (parent !== 0n && parent !== cachedHost) return true;
    return !a.IsWindowVisible(child);
  } catch {
    return false;
  }
}

function isAttachedToDesktop(win) {
  return !needsReattach(win) && cachedHost !== 0n;
}

/** Ask Windows to reload and repaint the current desktop wallpaper (best effort). */
function refreshDesktopWallpaper() {
  try {
    const a = loadApi();
    a.SystemParametersInfoW(
      SPI_SETDESKWALLPAPER,
      0,
      0n,
      SPIF_UPDATEINIFILE | SPIF_SENDCHANGE,
    );
  } catch {
    // Refreshing is optional.
  }
}

module.exports = {
  attachToDesktop,
  detachFromDesktop,
  isAttachedToDesktop,
  needsReattach,
  positionWindow,
  refreshDesktopWallpaper,
  resolveWallpaperHost,
  windowHandle,
};
