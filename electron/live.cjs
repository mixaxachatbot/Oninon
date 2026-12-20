'use strict';

/**
 * Owns the live wallpaper BrowserWindow(s). On macOS and Linux Electron's `type: 'desktop'`
 * window sits below icons at the desktop layer. On Windows we attach to the WorkerW layer.
 */

function createLiveController({
  BrowserWindow,
  screen,
  app,
  preloadPath,
  rendererUrl,
  onLiveChange,
}) {
  let liveWindow = null;
  let payload = null;
  let active = false;
  let watchdog = null;

  const liveUrl = (() => {
    const url = new URL(rendererUrl);
    url.searchParams.set('live', '1');
    return url.toString();
  })();

  function stopWatchdog() {
    if (watchdog) {
      clearInterval(watchdog);
      watchdog = null;
    }
  }

  function notifyInactive() {
    if (typeof onLiveChange === 'function') {
      try {
        onLiveChange(false);
      } catch (error) {
        console.error('Live wallpaper state callback failed', error);
      }
    }
  }

  function destroyWindow(win) {
    if (!win) return;
    try {
      if (process.platform === 'win32' && !win.isDestroyed()) {
        // eslint-disable-next-line global-require
        require('./native/windowsLive.cjs').detachFromDesktop(win);
      }
    } catch {
      // Ignore detach errors while tearing down.
    }
    try {
      if (!win.isDestroyed()) win.destroy();
    } catch {
      // The window may already be destroyed.
    }
    try {
      if (process.platform === 'win32') {
        // Repaint the desktop right away so no stopped live frame stays on screen.
        // eslint-disable-next-line global-require
        require('./native/windowsLive.cjs').refreshDesktopWallpaper();
      }
    } catch {
      // Refreshing is best effort.
    }
  }

  /** Stop the live layer. Returns true when a window was actually running. */
  async function stop(notify = true) {
    stopWatchdog();
    const win = liveWindow;
    const wasActive = active || Boolean(win);
    liveWindow = null;
    active = false;
    payload = null;
    destroyWindow(win);
    if (wasActive && notify) notifyInactive();
    return wasActive;
  }

  function physicalRectFor(display) {
    const width = Math.max(1, Math.round(display.size.width * display.scaleFactor));
    const height = Math.max(1, Math.round(display.size.height * display.scaleFactor));
    return { x: 0, y: 0, width, height };
  }

  async function start(nextPayload) {
    await stop(false);
    payload = nextPayload;

    const display = screen.getPrimaryDisplay();
    const bounds = display.bounds;
    const options = {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      minWidth: bounds.width,
      minHeight: bounds.height,
      frame: false,
      show: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      closable: false,
      skipTaskbar: true,
      hasShadow: false,
      roundedCorners: false,
      backgroundColor: '#000000',
      enableLargerThanScreen: true,
      thickFrame: false,
      title: 'Oninon Live Wallpaper',
      focusable: process.platform !== 'linux',
      webPreferences: {
        preload: preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
        devTools: false,
        partition: 'persist:oninon-live',
      },
    };
    if (process.platform === 'darwin' || process.platform === 'linux') {
      options.type = 'desktop';
    }

    const win = new BrowserWindow(options);
    liveWindow = win;
    try {
      win.setMenu(null);
    } catch {
      // Not every platform supports setMenu on frameless windows.
    }
    try {
      win.setIgnoreMouseEvents(true);
    } catch {
      // Optional; desktop-level windows already ignore input on macOS.
    }
    try {
      if (typeof win.webContents.setBackgroundThrottling === 'function') {
        win.webContents.setBackgroundThrottling(false);
      }
    } catch {
      // Throttling is already off through webPreferences.
    }
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event, url) => {
      if (url !== liveUrl) event.preventDefault();
    });
    win.on('closed', () => {
      if (liveWindow !== win) return;
      liveWindow = null;
      stopWatchdog();
      const wasActive = active;
      active = false;
      payload = null;
      if (wasActive) notifyInactive();
    });

    try {
      await win.loadURL(liveUrl);
      if (win.isDestroyed()) throw new Error('The live wallpaper window closed while loading.');

      if (process.platform === 'darwin') {
        try {
          win.setVisibleOnAllWorkspaces(true, {
            visibleOnFullScreen: false,
            skipTransformProcessType: true,
          });
        } catch {
          // Follows the current Space if this is unavailable.
        }
      }

      if (process.platform === 'win32') {
        // Attach while the window is still hidden, then show it inside the desktop layer.
        // Showing first and re-parenting after causes a flash and can leave the window
        // behind the icons or unpainted on Windows 11. Explorer can still be creating the
        // wallpaper layer right after login, so try a few times before giving up.
        // eslint-disable-next-line global-require
        const windowsLive = require('./native/windowsLive.cjs');
        let attachError = null;
        for (let attempt = 0; attempt < 6; attempt += 1) {
          try {
            windowsLive.attachToDesktop(win, physicalRectFor(display));
            attachError = null;
            break;
          } catch (error) {
            attachError = error;
            await new Promise((resolve) => setTimeout(resolve, 300));
            if (win.isDestroyed()) break;
          }
        }
        if (attachError) throw attachError;
        win.showInactive();

        // Explorer can rebuild WorkerW after a crash or restart. Re-attach only when the
        // layer is really gone; re-parenting on every tick causes flicker.
        watchdog = setInterval(() => {
          if (!liveWindow || liveWindow !== win || win.isDestroyed()) return;
          if (!windowsLive.needsReattach(win)) return;
          try {
            windowsLive.attachToDesktop(win, physicalRectFor(display));
            win.showInactive();
          } catch {
            // Try again on the next tick.
          }
        }, 3000);
        if (typeof watchdog.unref === 'function') watchdog.unref();
      } else {
        win.showInactive();
        if (!win.isVisible()) win.show();
      }

      active = true;
      return true;
    } catch (error) {
      // Roll back quietly; the caller decides whether to fall back to a still wallpaper.
      stopWatchdog();
      if (liveWindow === win) liveWindow = null;
      active = false;
      payload = null;
      destroyWindow(win);
      throw error;
    }
  }

  return {
    start,
    stop,
    isActive: () => active,
    getPayload: () => payload,
    getWindow: () => liveWindow,
    liveUrl: () => liveUrl,
    appName: () => app.getName(),
  };
}

module.exports = { createLiveController };
