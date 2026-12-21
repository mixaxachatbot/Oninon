'use strict';

const { contextBridge, ipcRenderer } = require('electron');

/**
 * The only bridge between the sandboxed renderer and Electron.
 * Each function maps to one validated IPC handler in the main process.
 */
contextBridge.exposeInMainWorld('oninon', {
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  applyWallpaper: (payload) => ipcRenderer.invoke('wallpaper:apply', payload),
  stopLive: () => ipcRenderer.invoke('wallpaper:stop-live'),
  getState: () => ipcRenderer.invoke('wallpaper:get-state'),
  exportImage: (payload) => ipcRenderer.invoke('export:image', payload),
  getLivePayload: () => ipcRenderer.invoke('live:get-payload'),
  signIn: () => ipcRenderer.invoke('auth:signin'),
  signOut: () => ipcRenderer.invoke('auth:signout'),
  getAuthToken: () => ipcRenderer.invoke('auth:get-token'),
  getUpdateState: () => ipcRenderer.invoke('updates:get-state'),
  retryUpdate: () => ipcRenderer.invoke('updates:retry'),
  restartUpdate: () => ipcRenderer.invoke('updates:install'),
  runAddon: (id, enable) => ipcRenderer.invoke('addons:run', { id, enable }),
  optimizerInfo: () => ipcRenderer.invoke('optimizer:info'),
  optimizerClean: (target) => ipcRenderer.invoke('optimizer:clean', { target }),
  setFakeOled: (payload) => ipcRenderer.invoke('oled:set', payload),
  getFakeOled: () => ipcRenderer.invoke('oled:get'),
  onUpdateState: (callback) => {
    if (typeof callback !== 'function') return () => undefined;
    const listener = (_event, state) => {
      try {
        callback(state);
      } catch (error) {
        console.error('Update state listener failed', error);
      }
    };
    ipcRenderer.on('updates:state-changed', listener);
    return () => {
      try {
        ipcRenderer.removeListener('updates:state-changed', listener);
      } catch {
        // The renderer may be shutting down.
      }
    };
  },
  onStateChange: (callback) => {
    if (typeof callback !== 'function') return () => undefined;
    const listener = (_event, state) => {
      try {
        callback(state);
      } catch (error) {
        console.error('Wallpaper state listener failed', error);
      }
    };
    ipcRenderer.on('wallpaper:state-changed', listener);
    return () => {
      try {
        ipcRenderer.removeListener('wallpaper:state-changed', listener);
      } catch {
        // The renderer may be shutting down.
      }
    };
  },
});
