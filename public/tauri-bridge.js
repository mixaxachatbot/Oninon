/*
 * Bridge for the Rust (Tauri) test build. The web UI looks for window.oninon; in the
 * Electron app the preload script creates it, and in the Rust build this small script does.
 * It does nothing in a normal browser or in Electron.
 */
(function () {
  'use strict';
  var tauri = window.__TAURI__;
  if (!tauri || !tauri.core || typeof tauri.core.invoke !== 'function' || window.oninon) return;

  var invoke = tauri.core.invoke;
  var eventApi = tauri.event;

  function listen(name, callback) {
    var disposed = false;
    var unlisten = null;
    if (eventApi && typeof eventApi.listen === 'function') {
      eventApi
        .listen(name, function (event) {
          if (!disposed) callback(event.payload);
        })
        .then(function (off) {
          if (disposed) {
            try {
              off();
            } catch (error) {
              /* window is closing */
            }
          } else {
            unlisten = off;
          }
        })
        .catch(function () {});
    }
    return function () {
      disposed = true;
      if (unlisten) {
        try {
          unlisten();
        } catch (error) {
          /* window is closing */
        }
        unlisten = null;
      }
    };
  }

  var noUpdate = function () {
    return invoke('updates_get_state');
  };

  window.oninon = {
    getAppInfo: function () {
      return invoke('app_info');
    },
    applyWallpaper: function (payload) {
      return invoke('wallpaper_apply', { payload: payload });
    },
    stopLive: function () {
      return invoke('wallpaper_stop_live');
    },
    getState: function () {
      return invoke('wallpaper_get_state');
    },
    exportImage: function (payload) {
      return invoke('export_image', { payload: payload });
    },
    getLivePayload: function () {
      return invoke('live_get_payload');
    },
    signIn: function () {
      return invoke('auth_sign_in');
    },
    signOut: function () {
      return invoke('auth_sign_out');
    },
    getAuthToken: function () {
      return invoke('auth_get_token');
    },
    getUpdateState: noUpdate,
    retryUpdate: noUpdate,
    restartUpdate: noUpdate,
    onUpdateState: function () {
      return function () {};
    },
    onStateChange: function (callback) {
      return listen('wallpaper:state-changed', callback);
    },
    runAddon: function (id, enable) {
      return invoke('addon_run', { id: id, enable: enable });
    },
    optimizerInfo: function () {
      return invoke('optimizer_info');
    },
    optimizerClean: function (target) {
      return invoke('optimizer_clean', { target: target });
    },
    setFakeOled: function (payload) {
      return invoke('fake_oled_set', { payload: payload });
    },
    getFakeOled: function () {
      return invoke('fake_oled_get');
    },
  };
})();
