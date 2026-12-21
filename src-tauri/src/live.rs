use tauri::utils::config::BackgroundThrottlingPolicy;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};

use crate::{AppState, LivePayload};

pub const LIVE_LABEL: &str = "live";
const LIVE_TITLE: &str = "Oninon Rust Live Wallpaper";

fn destroy_live_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(LIVE_LABEL) {
        let _ = window.destroy();
    }
}

/// Create the borderless live layer on the primary display, behind the desktop icons.
pub async fn start(app: &AppHandle, payload: LivePayload) -> Result<(), String> {
    destroy_live_window(app);
    {
        let state = app.state::<AppState>();
        let mut inner = state
            .0
            .lock()
            .map_err(|_| "The app state is locked.".to_string())?;
        inner.live_payload = Some(payload.clone());
        inner.live_active = false;
    }

    let monitor = app
        .primary_monitor()
        .map_err(|error| error.to_string())?
        .ok_or_else(|| "No display was found.".to_string())?;
    let size = monitor.size();
    let position = monitor.position();
    let scale = monitor.scale_factor();
    #[cfg(windows)]
    let rect = (position.x, position.y, size.width as i32, size.height as i32);

    let url = WebviewUrl::App(std::path::PathBuf::from("index.html?live=1"));
    #[allow(unused_mut)]
    let mut builder = WebviewWindowBuilder::new(app, LIVE_LABEL, url)
        .title(LIVE_TITLE)
        .decorations(false)
        .resizable(false)
        .skip_taskbar(true)
        .shadow(false)
        .visible(false)
        .focused(false)
        .background_throttling(BackgroundThrottlingPolicy::Disabled)
        .inner_size(size.width as f64 / scale, size.height as f64 / scale);
    #[cfg(windows)]
    {
        // WebView2 throttles windows that sit behind the desktop icons. Keep the live layer
        // painting at full speed, the same way the Electron build turns Chromium throttling off.
        // Custom browser arguments need their own WebView2 data folder.
        builder = builder
            .data_directory(crate::wallpaper::data_dir(app).join("live-webview"))
            .additional_browser_args(
                "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,CalculateNativeWinOcclusion --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling",
            );
    }
    let window = builder.build().map_err(|error| error.to_string())?;

    let prepared = (|| -> Result<(), String> {
        window
            .set_position(PhysicalPosition::new(position.x, position.y))
            .map_err(|error| error.to_string())?;
        window
            .set_size(PhysicalSize::new(size.width, size.height))
            .map_err(|error| error.to_string())?;
        let _ = window.set_ignore_cursor_events(true);
        #[cfg(target_os = "macos")]
        {
            crate::macos_live::make_desktop_window(&window)?;
            let _ = window.show();
        }
        #[cfg(windows)]
        {
            crate::windows_live::attach(&window, rect)?;
            crate::windows_live::start_watchdog(app.clone(), rect);
        }
        Ok(())
    })();

    if let Err(error) = prepared {
        let _ = window.destroy();
        return Err(error);
    }

    let state = app.state::<AppState>();
    let mut inner = state
        .0
        .lock()
        .map_err(|_| "The app state is locked.".to_string())?;
    inner.live_active = true;
    inner.live_payload = Some(payload);
    Ok(())
}

/// Stop the live layer and tell the UI that the desktop no longer shows it.
pub fn stop(app: &AppHandle) {
    destroy_live_window(app);
    #[cfg(windows)]
    crate::windows_live::refresh_desktop_wallpaper();

    let state = app.state::<AppState>();
    let mut snapshot = None;
    if let Ok(mut inner) = state.0.lock() {
        let was_active = inner.live_active;
        inner.live_active = false;
        inner.live_payload = None;
        if was_active && inner.wallpaper.live {
            inner.wallpaper.live = false;
            inner.wallpaper.mode = "still".to_string();
            snapshot = Some(inner.wallpaper.clone());
        }
    }
    if let Some(snapshot) = snapshot {
        let _ = app.emit("wallpaper:state-changed", snapshot);
    }
}
