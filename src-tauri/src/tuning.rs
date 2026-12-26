use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, SystemTime};

use serde_json::{json, Value};
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};

/// Fake OLED overlay window label. The window loads `index.html?oled=1&dim=..&vignette=..`.
pub const OLED_LABEL: &str = "oled";

fn hidden_command(program: &str, args: &[&str]) -> std::io::Result<std::process::Output> {
    let mut command = Command::new(program);
    command.args(args);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000);
    }
    command.output()
}

#[cfg(windows)]
fn spawn_hidden(program: &str, args: &[&str]) -> std::io::Result<std::process::Child> {
    let mut command = Command::new(program);
    command.args(args);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000);
    }
    command.spawn()
}

fn output_error(output: &std::process::Output) -> String {
    let raw = format!(
        "{}\n{}",
        String::from_utf8_lossy(&output.stderr),
        String::from_utf8_lossy(&output.stdout)
    );
    crate::wallpaper::first_line(&raw)
}

/* ---------------------------------------------------------------- */
/* Add-ons (taskbar, Dock, look and speed tweaks)                   */
/* ---------------------------------------------------------------- */

#[tauri::command]
pub fn addon_run(id: String, enable: bool) -> Value {
    match run_addon_inner(&id, enable) {
        Ok(message) => json!({ "ok": true, "message": message }),
        Err(message) => json!({ "ok": false, "message": message }),
    }
}

#[cfg(target_os = "macos")]
fn run_addon_inner(id: &str, enable: bool) -> Result<String, String> {
    let truth = if enable { "true" } else { "false" };
    let (domain, key, kind, value, refresh, message): (&str, &str, &str, &str, Option<&str>, &str) =
        match id {
            "mac-dock-autohide" => (
                "com.apple.dock",
                "autohide",
                "-bool",
                truth,
                Some("Dock"),
                if enable {
                    "The Dock now hides until you move the pointer to the screen edge."
                } else {
                    "The Dock is always visible again."
                },
            ),
            "mac-menubar-autohide" => (
                "NSGlobalDomain",
                "_HIHideMenuBar",
                "-bool",
                truth,
                Some("SystemUIServer"),
                if enable {
                    "The menu bar now hides until you move the pointer to the top edge."
                } else {
                    "The menu bar is always visible again."
                },
            ),
            "mac-always-show-scrollbars" => (
                "NSGlobalDomain",
                "AppleShowScrollBars",
                "-string",
                if enable { "Always" } else { "Automatic" },
                None,
                if enable {
                    "Scroll bars are always visible in apps."
                } else {
                    "Scroll bars show only while scrolling."
                },
            ),
            "mac-faster-windows" => (
                "NSGlobalDomain",
                "NSAutomaticWindowAnimationsEnabled",
                "-bool",
                if enable { "false" } else { "true" },
                None,
                if enable {
                    "Window open and close animations are off."
                } else {
                    "Window animations are on again."
                },
            ),
            _ => return Err("This add-on is not for macOS.".to_string()),
        };
    let output = hidden_command("defaults", &["write", domain, key, kind, value])
        .map_err(|error| format!("macOS could not save the setting. {error}"))?;
    if !output.status.success() {
        let detail = output_error(&output);
        return Err(if detail.is_empty() {
            "macOS could not save the setting.".to_string()
        } else {
            format!("macOS could not save the setting. {detail}")
        });
    }
    if let Some(process) = refresh {
        let _ = hidden_command("killall", &[process]);
    }
    Ok(message.to_string())
}

#[cfg(windows)]
const ADVANCED_KEY: &str = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced";
#[cfg(windows)]
const SEARCH_KEY: &str = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Search";
const PERSONALIZE_KEY: &str = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize";

#[cfg(windows)]
fn reg_set(key: &str, name: &str, value: &str) -> Result<(), String> {
    let output = hidden_command(
        "reg",
        &["add", key, "/v", name, "/t", "REG_DWORD", "/d", value, "/f"],
    )
    .map_err(|error| format!("Windows could not save the setting. {error}"))?;
    if output.status.success() {
        Ok(())
    } else {
        let detail = output_error(&output);
        Err(if detail.is_empty() {
            "Windows could not save the setting.".to_string()
        } else {
            format!("Windows could not save the setting. {detail}")
        })
    }
}

#[cfg(windows)]
fn restart_explorer() {
    let _ = hidden_command("taskkill", &["/f", "/im", "explorer.exe"]);
    std::thread::sleep(Duration::from_millis(700));
    let _ = spawn_hidden("explorer.exe", &[]);
}

#[cfg(windows)]
fn run_addon_inner(id: &str, enable: bool) -> Result<String, String> {
    let on = if enable { "1" } else { "0" };
    match id {
        "win-taskbar-transparent" => {
            reg_set(ADVANCED_KEY, "UseOLEDTaskbarTransparency", on)?;
            restart_explorer();
            Ok(if enable {
                "Transparent taskbar is on. Explorer restarted. Windows 11 22H2 or newer is needed for full transparency."
            } else {
                "The taskbar is back to its normal look. Explorer restarted."
            }
            .to_string())
        }
        "win-taskbar-end-task" => {
            reg_set(ADVANCED_KEY, "TaskbarEndTask", on)?;
            restart_explorer();
            Ok(if enable {
                "Right-click a taskbar button to see End task. Explorer restarted."
            } else {
                "End task is removed from the taskbar menu. Explorer restarted."
            }
            .to_string())
        }
        "win-transparency" => {
            reg_set(PERSONALIZE_KEY, "EnableTransparency", on)?;
            restart_explorer();
            Ok(if enable {
                "Windows transparency effects are on. Explorer restarted."
            } else {
                "Windows transparency effects are off. Explorer restarted."
            }
            .to_string())
        }
        "win-dark-mode" => {
            let app_theme = if enable { "0" } else { "1" };
            reg_set(PERSONALIZE_KEY, "AppsUseLightTheme", app_theme)?;
            reg_set(PERSONALIZE_KEY, "SystemUsesLightTheme", app_theme)?;
            Ok(if enable {
                "Dark mode is on. Open apps again to see it."
            } else {
                "Light mode is on. Open apps again to see it."
            }
            .to_string())
        }
        "win-show-extensions" => {
            reg_set(ADVANCED_KEY, "HideFileExt", if enable { "0" } else { "1" })?;
            Ok(if enable {
                "File extensions are shown in File Explorer."
            } else {
                "File extensions are hidden in File Explorer."
            }
            .to_string())
        }
        "win-taskbar-left" => {
            reg_set(ADVANCED_KEY, "TaskbarAl", if enable { "0" } else { "1" })?;
            restart_explorer();
            Ok(if enable {
                "Taskbar icons are on the left. Explorer restarted."
            } else {
                "Taskbar icons are centered again. Explorer restarted."
            }
            .to_string())
        }
        "win-search-hide" => {
            reg_set(SEARCH_KEY, "SearchboxTaskbarMode", if enable { "1" } else { "2" })?;
            restart_explorer();
            Ok(if enable {
                "The taskbar search box is now an icon. Explorer restarted."
            } else {
                "The taskbar search box is back. Explorer restarted."
            }
            .to_string())
        }
        _ => Err("This add-on is not for Windows.".to_string()),
    }
}

#[cfg(not(any(target_os = "macos", windows)))]
fn run_addon_inner(_id: &str, _enable: bool) -> Result<String, String> {
    Err("Add-ons are not available on this system.".to_string())
}

/* ---------------------------------------------------------------- */
/* PC Optimizer                                                     */
/* ---------------------------------------------------------------- */

#[cfg(target_os = "macos")]
fn total_memory_mb() -> u64 {
    hidden_command("sysctl", &["-n", "hw.memsize"])
        .ok()
        .filter(|output| output.status.success())
        .and_then(|output| {
            String::from_utf8_lossy(&output.stdout)
                .trim()
                .parse::<u64>()
                .ok()
        })
        .map(|bytes| bytes / (1024 * 1024))
        .unwrap_or(0)
}

#[cfg(not(target_os = "macos"))]
fn total_memory_mb() -> u64 {
    0
}

#[tauri::command]
pub fn optimizer_info() -> Value {
    let cores = std::thread::available_parallelism()
        .map(|count| count.get())
        .unwrap_or(0);
    json!({ "cores": cores, "memoryMb": total_memory_mb(), "freeMemoryMb": 0 })
}

fn path_size(path: &Path) -> u64 {
    let Ok(metadata) = fs::symlink_metadata(path) else {
        return 0;
    };
    if metadata.is_file() {
        return metadata.len();
    }
    if !metadata.is_dir() {
        return 0;
    }
    let mut total = 0;
    if let Ok(entries) = fs::read_dir(path) {
        for entry in entries.flatten() {
            total += path_size(&entry.path());
        }
    }
    total
}

fn older_than(path: &Path, cutoff: SystemTime) -> bool {
    fs::symlink_metadata(path)
        .and_then(|metadata| metadata.modified())
        .map(|modified| modified < cutoff)
        .unwrap_or(false)
}

fn clean_temp_files() -> (u64, u64) {
    let directory = std::env::temp_dir();
    let cutoff = SystemTime::now() - Duration::from_secs(24 * 60 * 60);
    let mut freed = 0u64;
    let mut removed = 0u64;
    let Ok(entries) = fs::read_dir(&directory) else {
        return (0, 0);
    };
    for entry in entries.flatten().take(4000) {
        let path = entry.path();
        if !older_than(&path, cutoff) {
            continue;
        }
        let Ok(metadata) = fs::symlink_metadata(&path) else {
            continue;
        };
        if metadata.is_dir() {
            let size = path_size(&path);
            if fs::remove_dir_all(&path).is_ok() {
                freed += size;
                removed += 1;
            }
        } else if metadata.is_file() && fs::remove_file(&path).is_ok() {
            freed += metadata.len();
            removed += 1;
        }
    }
    (freed, removed)
}

fn clean_app_files(app: &AppHandle) -> (u64, u64) {
    let directory = crate::wallpaper::wallpapers_dir(app);
    let Ok(entries) = fs::read_dir(&directory) else {
        return (0, 0);
    };
    let mut files: Vec<(u64, u64, PathBuf)> = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let Some(rest) = name.strip_prefix("wallpaper-") else {
            continue;
        };
        let Some(number) = rest.strip_suffix(".png") else {
            continue;
        };
        let Ok(stamp) = number.parse::<u64>() else {
            continue;
        };
        let size = fs::metadata(&path).map(|metadata| metadata.len()).unwrap_or(0);
        files.push((stamp, size, path));
    }
    files.sort_by(|a, b| b.0.cmp(&a.0));
    let mut freed = 0u64;
    let mut removed = 0u64;
    for (_, size, path) in files.into_iter().skip(1) {
        if fs::remove_file(&path).is_ok() {
            freed += size;
            removed += 1;
        }
    }
    (freed, removed)
}

#[tauri::command]
pub fn optimizer_clean(app: AppHandle, target: String) -> Value {
    let (freed, removed) = match target.as_str() {
        "temp" => clean_temp_files(),
        "app" => clean_app_files(&app),
        _ => return json!({ "ok": false, "message": "Unknown clean-up target." }),
    };
    json!({ "ok": true, "freedBytes": freed, "removed": removed })
}

/* ---------------------------------------------------------------- */
/* Fake OLED screen overlay                                         */
/* ---------------------------------------------------------------- */

fn clamp_unit(value: f64, min: f64, max: f64) -> f64 {
    if value.is_finite() {
        value.clamp(min, max)
    } else {
        min
    }
}

pub fn stop_fake_oled(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(OLED_LABEL) {
        let _ = window.destroy();
    }
}

#[tauri::command]
pub fn fake_oled_get(app: AppHandle) -> Value {
    json!({ "active": app.get_webview_window(OLED_LABEL).is_some() })
}

#[tauri::command]
pub async fn fake_oled_set(app: AppHandle, payload: Value) -> Value {
    let enabled = payload
        .get("enabled")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    if !enabled {
        stop_fake_oled(&app);
        return json!({ "ok": true, "state": { "active": false } });
    }
    let dim = clamp_unit(
        payload.get("dim").and_then(Value::as_f64).unwrap_or(0.14),
        0.0,
        0.5,
    );
    let vignette = clamp_unit(
        payload
            .get("vignette")
            .and_then(Value::as_f64)
            .unwrap_or(0.32),
        0.0,
        0.6,
    );
    match start_fake_oled(&app, dim, vignette) {
        Ok(()) => {
            json!({ "ok": true, "state": { "active": true, "dim": dim, "vignette": vignette } })
        }
        Err(message) => {
            json!({ "ok": false, "message": message, "state": { "active": false } })
        }
    }
}

fn start_fake_oled(app: &AppHandle, dim: f64, vignette: f64) -> Result<(), String> {
    stop_fake_oled(app);
    let monitor = app
        .primary_monitor()
        .map_err(|error| error.to_string())?
        .ok_or_else(|| "No display was found.".to_string())?;
    let size = monitor.size();
    let position = monitor.position();
    let scale = monitor.scale_factor();
    let url = WebviewUrl::App(PathBuf::from(format!(
        "index.html?oled=1&dim={dim:.3}&vignette={vignette:.3}"
    )));
    let window = WebviewWindowBuilder::new(app, OLED_LABEL, url)
        .title("Oninon Fake OLED")
        .decorations(false)
        .resizable(false)
        .skip_taskbar(true)
        .shadow(false)
        .visible(false)
        .focused(false)
        .transparent(true)
        .always_on_top(true)
        .inner_size(size.width as f64 / scale, size.height as f64 / scale)
        .build()
        .map_err(|error| error.to_string())?;
    let prepared = (|| -> Result<(), String> {
        window
            .set_position(PhysicalPosition::new(position.x, position.y))
            .map_err(|error| error.to_string())?;
        window
            .set_size(PhysicalSize::new(size.width, size.height))
            .map_err(|error| error.to_string())?;
        let _ = window.set_ignore_cursor_events(true);
        #[cfg(target_os = "macos")]
        crate::macos_live::make_overlay_window(&window)?;
        window.show().map_err(|error| error.to_string())?;
        Ok(())
    })();
    if let Err(error) = prepared {
        let _ = window.destroy();
        return Err(error);
    }
    Ok(())
}
