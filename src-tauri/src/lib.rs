mod auth;
mod live;
mod tuning;
mod wallpaper;

#[cfg(target_os = "macos")]
mod macos_live;
#[cfg(windows)]
mod windows_live;

use std::collections::HashMap;
#[cfg(windows)]
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager, RunEvent, WindowEvent};
use tauri_plugin_dialog::DialogExt;

/// Shared Rust state. The wallpaper state is mirrored to the web UI through events.
pub struct AppState(pub Mutex<Inner>);

pub struct Inner {
    pub wallpaper: WallpaperState,
    pub live_payload: Option<LivePayload>,
    pub live_active: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WallpaperState {
    pub live: bool,
    pub mode: String,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub applied_at: Option<u64>,
}

impl WallpaperState {
    fn idle() -> Self {
        Self {
            live: false,
            mode: "still".to_string(),
            name: String::new(),
            path: None,
            applied_at: None,
        }
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LivePayload {
    pub scene: Value,
    pub assets: HashMap<String, String>,
    pub name: String,
}

#[cfg(windows)]
static EXIT_CLEANUP_STARTED: AtomicBool = AtomicBool::new(false);

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

fn app_version() -> String {
    env!("ONINON_VERSION").to_string()
}

fn platform_name() -> &'static str {
    if cfg!(target_os = "macos") {
        "darwin"
    } else if cfg!(windows) {
        "win32"
    } else {
        "linux"
    }
}

fn arch_name() -> &'static str {
    match std::env::consts::ARCH {
        "aarch64" => "arm64",
        "x86_64" => "x64",
        other => other,
    }
}

fn emit_wallpaper_state(app: &AppHandle, state: &WallpaperState) {
    let _ = app.emit("wallpaper:state-changed", state.clone());
}

/* ---------------------------------------------------------------- */
/* IPC commands                                                     */
/* ---------------------------------------------------------------- */

#[tauri::command]
fn app_info() -> Value {
    json!({
        "version": format!("{}-rust", app_version()),
        "platform": platform_name(),
        "arch": arch_name(),
        "isDesktop": true
    })
}

/// The Rust test build does not install updates yet. It reports "current" so the UI stays quiet.
#[tauri::command]
fn updates_get_state() -> Value {
    json!({
        "status": "current",
        "currentVersion": format!("{}-rust", app_version()),
        "latestVersion": Value::Null,
        "progress": 1,
        "message": ""
    })
}

#[tauri::command]
fn wallpaper_get_state(app: AppHandle) -> WallpaperState {
    app.state::<AppState>()
        .0
        .lock()
        .map(|inner| inner.wallpaper.clone())
        .unwrap_or_else(|_| WallpaperState::idle())
}

#[tauri::command]
fn live_get_payload(app: AppHandle) -> Option<LivePayload> {
    app.state::<AppState>()
        .0
        .lock()
        .ok()
        .and_then(|inner| inner.live_payload.clone())
}

#[tauri::command]
fn auth_get_token(app: AppHandle) -> Option<String> {
    let dir = app.path().app_data_dir().ok()?;
    auth::read_session_token(&dir)
}

#[tauri::command]
fn auth_sign_out(app: AppHandle) -> Value {
    if let Ok(dir) = app.path().app_data_dir() {
        auth::clear_session_token(&dir);
    }
    json!({ "ok": true })
}

#[tauri::command]
async fn auth_sign_in(app: AppHandle) -> Value {
    let dir = match app.path().app_data_dir() {
        Ok(dir) => dir,
        Err(_) => return json!({ "ok": false, "message": "Oninon could not find its data folder." }),
    };
    match tauri::async_runtime::spawn_blocking(move || auth::sign_in_with_browser(dir)).await {
        Ok(result) => result.to_value(),
        Err(_) => json!({ "ok": false, "message": "Sign-in could not start. Try again." }),
    }
}

#[tauri::command]
async fn export_image(app: AppHandle, payload: Value) -> Value {
    let data_url = payload.get("pngDataUrl").and_then(Value::as_str).unwrap_or("");
    let (buffer, extension) = match wallpaper::decode_export_data_url(data_url) {
        Ok(image) => image,
        Err(message) => return json!({ "ok": false, "message": message }),
    };
    let suggested = wallpaper::export_file_name(
        payload.get("suggestedName").and_then(Value::as_str).unwrap_or("wallpaper.png"),
        extension,
    );
    let pictures = wallpaper::pictures_dir(&app);
    let (filter_name, filter_extensions): (&str, &[&str]) = match extension {
        "jpg" => ("JPEG image", &["jpg", "jpeg"]),
        "webp" => ("WebP image", &["webp"]),
        _ => ("PNG image", &["png"]),
    };
    let chosen = app
        .dialog()
        .file()
        .set_title("Export wallpaper")
        .set_directory(&pictures)
        .set_file_name(&suggested)
        .add_filter(filter_name, filter_extensions)
        .blocking_save_file();
    let Some(file_path) = chosen else {
        return json!({ "ok": false, "canceled": true });
    };
    let mut target = match file_path {
        tauri_plugin_dialog::FilePath::Path(path) => path,
        tauri_plugin_dialog::FilePath::Url(url) => match url.to_file_path() {
            Ok(path) => path,
            Err(_) => return json!({ "ok": false, "message": "The image could not be saved." }),
        },
    };
    let lower = target.to_string_lossy().to_lowercase();
    let has_extension = match extension {
        "jpg" => lower.ends_with(".jpg") || lower.ends_with(".jpeg"),
        "webp" => lower.ends_with(".webp"),
        _ => lower.ends_with(".png"),
    };
    if !has_extension {
        let mut name = target.file_name().map(|name| name.to_os_string()).unwrap_or_default();
        name.push(format!(".{extension}"));
        target.set_file_name(name);
    }
    match std::fs::write(&target, &buffer) {
        Ok(_) => json!({ "ok": true, "path": target.to_string_lossy() }),
        Err(error) => json!({
            "ok": false,
            "message": format!("The image could not be saved. {error}")
        }),
    }
}

#[tauri::command]
async fn wallpaper_apply(app: AppHandle, payload: Value) -> Value {
    if !payload.is_object() {
        return json!({ "ok": false, "message": "The wallpaper request is empty." });
    }
    let mode = match payload.get("mode").and_then(Value::as_str) {
        Some("live") => "live",
        Some("still") => "still",
        _ => return json!({ "ok": false, "message": "Unknown wallpaper mode." }),
    };
    let raw_name = payload.get("name").and_then(Value::as_str).unwrap_or("").trim();
    let name: String = if raw_name.is_empty() {
        "Untitled wallpaper".to_string()
    } else {
        raw_name.chars().take(80).collect()
    };
    let png = payload.get("pngDataUrl").and_then(Value::as_str).unwrap_or("");
    let file_path = match wallpaper::write_wallpaper_file(&app, png) {
        Ok(path) => path,
        Err(message) => return json!({ "ok": false, "message": message }),
    };
    let path_string = file_path.to_string_lossy().to_string();

    if mode == "still" {
        #[cfg(windows)]
        wallpaper::remember_original_wallpaper(&app);
        let applied = wallpaper::apply_still(&file_path);
        if !applied.ok {
            return json!({ "ok": false, "message": applied.message });
        }
        live::stop(&app);
        let new_state = WallpaperState {
            live: false,
            mode: "still".to_string(),
            name,
            path: Some(path_string.clone()),
            applied_at: Some(now_ms()),
        };
        if let Ok(mut inner) = app.state::<AppState>().0.lock() {
            inner.wallpaper = new_state.clone();
        }
        emit_wallpaper_state(&app, &new_state);
        return json!({
            "ok": true,
            "mode": "still",
            "method": applied.method,
            "path": path_string,
            "message": "Still wallpaper is on your desktop."
        });
    }

    // Live mode: start the desktop layer first and leave the desktop wallpaper untouched.
    let Some(scene) = wallpaper::sanitize_live_scene(payload.get("scene")) else {
        return json!({ "ok": false, "message": "The live scene data is missing or invalid." });
    };
    let assets = wallpaper::sanitize_live_assets(payload.get("assets"));
    live::stop(&app);
    let live_payload = LivePayload {
        scene,
        assets,
        name: name.clone(),
    };

    match live::start(&app, live_payload).await {
        Ok(()) => {
            if let Some(main) = app.get_webview_window("main") {
                let _ = main.set_focus();
            }
            let new_state = WallpaperState {
                live: true,
                mode: "live".to_string(),
                name,
                path: Some(path_string.clone()),
                applied_at: Some(now_ms()),
            };
            if let Ok(mut inner) = app.state::<AppState>().0.lock() {
                inner.wallpaper = new_state.clone();
            }
            emit_wallpaper_state(&app, &new_state);
            json!({
                "ok": true,
                "mode": "live",
                "method": "live-desktop",
                "path": path_string,
                "message": "Live desktop is playing. Keep Oninon open while it runs."
            })
        }
        Err(reason) => {
            live::stop(&app);
            let reason_line = wallpaper::first_line(&reason);
            #[cfg(windows)]
            wallpaper::remember_original_wallpaper(&app);
            let applied = wallpaper::apply_still(&file_path);
            if applied.ok {
                let new_state = WallpaperState {
                    live: false,
                    mode: "still".to_string(),
                    name,
                    path: Some(path_string.clone()),
                    applied_at: Some(now_ms()),
                };
                if let Ok(mut inner) = app.state::<AppState>().0.lock() {
                    inner.wallpaper = new_state.clone();
                }
                emit_wallpaper_state(&app, &new_state);
                let suffix = if reason_line.is_empty() {
                    String::new()
                } else {
                    format!(" ({reason_line})")
                };
                json!({
                    "ok": true,
                    "mode": "still",
                    "fallback": true,
                    "method": applied.method,
                    "path": path_string,
                    "message": format!("Live desktop is not available on this system, so a still wallpaper was set instead.{suffix}")
                })
            } else {
                let live_reason = if reason_line.is_empty() {
                    "unknown error".to_string()
                } else {
                    reason_line
                };
                json!({
                    "ok": false,
                    "message": format!(
                        "The wallpaper could not be set. {} Live mode also failed: {live_reason}",
                        wallpaper::first_line(&applied.message)
                    )
                })
            }
        }
    }
}

#[tauri::command]
fn wallpaper_stop_live(app: AppHandle) -> Value {
    live::stop(&app);
    let snapshot = app
        .state::<AppState>()
        .0
        .lock()
        .map(|inner| inner.wallpaper.clone())
        .unwrap_or_else(|_| WallpaperState::idle());
    json!({ "ok": true, "state": snapshot })
}

/* ---------------------------------------------------------------- */
/* App entry                                                        */
/* ---------------------------------------------------------------- */

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            app.manage(AppState(Mutex::new(Inner {
                wallpaper: WallpaperState::idle(),
                live_payload: None,
                live_active: false,
            })));
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            if let WindowEvent::CloseRequested { api, .. } = event {
                #[cfg(target_os = "macos")]
                {
                    // On macOS a live wallpaper keeps running in the background. Hide the editor
                    // instead of closing it so the dock icon opens it again.
                    let live_active = window
                        .app_handle()
                        .state::<AppState>()
                        .0
                        .lock()
                        .map(|inner| inner.live_active)
                        .unwrap_or(false);
                    if live_active {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                }
                #[cfg(not(target_os = "macos"))]
                {
                    let _ = api;
                    live::stop(window.app_handle());
                    tuning::stop_fake_oled(window.app_handle());
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            updates_get_state,
            wallpaper_get_state,
            live_get_payload,
            auth_get_token,
            auth_sign_in,
            auth_sign_out,
            export_image,
            wallpaper_apply,
            wallpaper_stop_live,
            tuning::addon_run,
            tuning::optimizer_info,
            tuning::optimizer_clean,
            tuning::fake_oled_set,
            tuning::fake_oled_get
        ])
        .build(tauri::generate_context!())
        .expect("Oninon Rust could not start")
        .run(|app_handle, event| match event {
            RunEvent::ExitRequested { api, .. } => {
                #[cfg(windows)]
                {
                    if !EXIT_CLEANUP_STARTED.swap(true, Ordering::SeqCst) {
                        live::stop(app_handle);
                        if wallpaper::has_saved_original(app_handle) {
                            api.prevent_exit();
                            let handle = app_handle.clone();
                            std::thread::spawn(move || {
                                std::thread::sleep(std::time::Duration::from_millis(250));
                                wallpaper::restore_original_wallpaper(&handle);
                                std::thread::sleep(std::time::Duration::from_millis(250));
                                handle.exit(0);
                            });
                        }
                    }
                }
                #[cfg(not(windows))]
                {
                    let _ = api;
                    live::stop(app_handle);
                }
                tuning::stop_fake_oled(app_handle);
            }
            #[cfg(target_os = "macos")]
            RunEvent::Reopen { .. } => {
                if let Some(main) = app_handle.get_webview_window("main") {
                    let _ = main.show();
                    let _ = main.set_focus();
                }
            }
            _ => {}
        });
}
