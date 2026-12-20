use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use base64::Engine;
use serde_json::Value;
use tauri::{AppHandle, Manager};

use crate::now_ms;

pub struct StillResult {
    pub ok: bool,
    pub method: String,
    pub message: String,
}

/* ---------------------------------------------------------------- */
/* Shared helpers                                                   */
/* ---------------------------------------------------------------- */

pub fn first_line(value: &str) -> String {
    let joined = value
        .lines()
        .map(|line| line.trim())
        .filter(|line| !line.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    let limit = 320;
    if joined.chars().count() > limit {
        let mut text: String = joined.chars().take(limit - 1).collect();
        text.push('…');
        text
    } else {
        joined
    }
}

pub fn data_dir(app: &AppHandle) -> PathBuf {
    app.path()
        .app_data_dir()
        .unwrap_or_else(|_| std::env::temp_dir().join("com.oninon.rust"))
}

pub fn wallpapers_dir(app: &AppHandle) -> PathBuf {
    data_dir(app).join("wallpapers")
}

pub fn pictures_dir(app: &AppHandle) -> PathBuf {
    app.path()
        .picture_dir()
        .or_else(|_| app.path().home_dir())
        .unwrap_or_else(|_| PathBuf::from("."))
}

pub fn decode_png_data_url(data_url: &str) -> Result<Vec<u8>, String> {
    const PREFIX: &str = "data:image/png;base64,";
    const MAX_PNG_BYTES: usize = 64 * 1024 * 1024;
    if !data_url.starts_with(PREFIX) {
        return Err("The wallpaper must be a PNG image.".to_string());
    }
    let max_length = (MAX_PNG_BYTES * 4) / 3 + 64;
    if data_url.len() > max_length {
        return Err("The wallpaper image is too large.".to_string());
    }
    let base64 = &data_url[PREFIX.len()..];
    if base64.is_empty()
        || !base64
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'+' || byte == b'/' || byte == b'=')
    {
        return Err("The wallpaper image data is corrupted.".to_string());
    }
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(base64)
        .map_err(|_| "The wallpaper image data is corrupted.".to_string())?;
    if bytes.len() > MAX_PNG_BYTES {
        return Err("The wallpaper image is too large.".to_string());
    }
    if bytes.len() < 24 || &bytes[0..4] != b"\x89PNG" {
        return Err("The wallpaper image is not valid PNG data.".to_string());
    }
    Ok(bytes)
}

pub fn export_file_name(input: &str, extension: &str) -> String {
    let trimmed = if input.trim().is_empty() { "wallpaper.png" } else { input.trim() };
    let base = trimmed.rsplit(['/', '\\']).next().unwrap_or("wallpaper.png");
    let mut cleaned = String::new();
    let mut last_space = false;
    for ch in base.chars() {
        let invalid = matches!(ch, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*')
            || ch.is_control();
        if invalid || ch.is_whitespace() {
            if !last_space {
                cleaned.push(' ');
                last_space = true;
            }
        } else {
            cleaned.push(ch);
            last_space = false;
        }
    }
    let mut cleaned = cleaned.trim().to_string();
    let lower = cleaned.to_lowercase();
    for known in [".png", ".jpg", ".jpeg", ".webp"] {
        if lower.ends_with(known) {
            cleaned.truncate(cleaned.len() - known.len());
            break;
        }
    }
    let cleaned = cleaned.trim_end_matches(['.', ' ']).trim();
    let cleaned: String = cleaned.chars().take(60).collect();
    let cleaned = cleaned.trim();
    if cleaned.is_empty() {
        format!("wallpaper.{extension}")
    } else {
        format!("{cleaned}.{extension}")
    }
}

/// Decode an exported image: PNG, JPEG or WebP, as a data URL. Returns the bytes and the
/// canonical file extension for the image type that was decoded.
pub fn decode_export_data_url(data_url: &str) -> Result<(Vec<u8>, &'static str), String> {
    const PREFIXES: [(&str, &str); 3] = [
        ("data:image/png;base64,", "png"),
        ("data:image/jpeg;base64,", "jpg"),
        ("data:image/webp;base64,", "webp"),
    ];
    let Some((prefix, extension)) = PREFIXES.iter().find(|(prefix, _)| data_url.starts_with(prefix))
    else {
        return Err("The wallpaper must be a PNG image.".to_string());
    };
    const MAX_BYTES: usize = 64 * 1024 * 1024;
    let max_length = (MAX_BYTES * 4) / 3 + 64;
    if data_url.len() > max_length {
        return Err("The wallpaper image is too large.".to_string());
    }
    let base64 = &data_url[prefix.len()..];
    if base64.is_empty()
        || !base64
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'+' || byte == b'/' || byte == b'=')
    {
        return Err("The wallpaper image data is corrupted.".to_string());
    }
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(base64)
        .map_err(|_| "The wallpaper image data is corrupted.".to_string())?;
    if bytes.len() > MAX_BYTES {
        return Err("The wallpaper image is too large.".to_string());
    }
    let valid = match *extension {
        "png" => bytes.len() >= 24 && &bytes[0..4] == b"\x89PNG",
        "jpg" => bytes.len() >= 4 && bytes[0] == 0xff && bytes[1] == 0xd8 && bytes[2] == 0xff,
        _ => bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP",
    };
    if !valid {
        return Err("The image data is not valid.".to_string());
    }
    Ok((bytes, extension))
}

pub fn write_wallpaper_file(app: &AppHandle, png_data_url: &str) -> Result<PathBuf, String> {
    let buffer = decode_png_data_url(png_data_url)?;
    let directory = wallpapers_dir(app);
    fs::create_dir_all(&directory)
        .map_err(|error| format!("Oninon could not save the wallpaper file. {error}"))?;
    let mut stamp = now_ms();
    let mut target = directory.join(format!("wallpaper-{stamp}.png"));
    while target.exists() {
        stamp += 1;
        target = directory.join(format!("wallpaper-{stamp}.png"));
    }
    fs::write(&target, buffer)
        .map_err(|error| format!("Oninon could not save the wallpaper file. {error}"))?;
    prune_wallpaper_files(&directory);
    Ok(target)
}

fn prune_wallpaper_files(directory: &Path) {
    let Ok(entries) = fs::read_dir(directory) else {
        return;
    };
    let mut files: Vec<(u64, PathBuf)> = Vec::new();
    for entry in entries.flatten() {
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if let Some(rest) = name.strip_prefix("wallpaper-") {
            if let Some(number) = rest.strip_suffix(".png") {
                if let Ok(stamp) = number.parse::<u64>() {
                    files.push((stamp, entry.path()));
                }
            }
        }
    }
    files.sort_by(|a, b| b.0.cmp(&a.0));
    for (_, path) in files.into_iter().skip(4) {
        let _ = fs::remove_file(path);
    }
}

pub fn sanitize_live_scene(raw: Option<&Value>) -> Option<Value> {
    let scene = raw?;
    let object = scene.as_object()?;
    let id_ok = object.get("id").and_then(Value::as_str).is_some();
    let name_ok = object.get("name").and_then(Value::as_str).is_some();
    let colors_ok = object
        .get("colors")
        .and_then(Value::as_array)
        .map(|colors| colors.len() == 3 && colors.iter().all(Value::is_string))
        .unwrap_or(false);
    let effects_ok = object.get("effects").map(Value::is_object).unwrap_or(false);
    let image_ok = match object.get("image") {
        Some(Value::Null) => true,
        Some(Value::Object(image)) => image.get("assetId").and_then(Value::as_str).is_some(),
        _ => false,
    };
    if id_ok && name_ok && colors_ok && effects_ok && image_ok {
        Some(scene.clone())
    } else {
        None
    }
}

pub fn sanitize_live_assets(raw: Option<&Value>) -> HashMap<String, String> {
    let mut assets = HashMap::new();
    let Some(map) = raw.and_then(Value::as_object) else {
        return assets;
    };
    for (key, value) in map.iter().take(8) {
        if key.is_empty() || key.len() > 200 {
            continue;
        }
        let Some(text) = value.as_str() else {
            continue;
        };
        if text.len() > 45 * 1024 * 1024 {
            continue;
        }
        if !is_image_data_url(text) {
            continue;
        }
        assets.insert(key.clone(), text.to_string());
    }
    assets
}

fn is_image_data_url(text: &str) -> bool {
    let head: String = text.chars().take(32).collect::<String>().to_lowercase();
    [
        "data:image/png;base64,",
        "data:image/jpeg;base64,",
        "data:image/jpg;base64,",
        "data:image/webp;base64,",
        "data:image/avif;base64,",
        "data:image/bmp;base64,",
        "data:image/gif;base64,",
    ]
    .iter()
    .any(|prefix| head.starts_with(prefix))
}

/* ---------------------------------------------------------------- */
/* Still wallpaper (macOS and Windows)                              */
/* ---------------------------------------------------------------- */

pub fn apply_still(file_path: &Path) -> StillResult {
    if !file_path.exists() {
        return StillResult {
            ok: false,
            method: String::new(),
            message: "The wallpaper image could not be found on disk.".to_string(),
        };
    }
    #[cfg(target_os = "macos")]
    {
        return apply_mac(file_path);
    }
    #[cfg(windows)]
    {
        return apply_windows(file_path);
    }
    #[allow(unreachable_code)]
    StillResult {
        ok: false,
        method: String::new(),
        message: "Setting a wallpaper is not supported on this system.".to_string(),
    }
}

#[cfg(target_os = "macos")]
fn apply_mac(file_path: &Path) -> StillResult {
    let script = build_mac_script(&file_path.to_string_lossy());
    match Command::new("osascript").arg("-e").arg(&script).output() {
        Ok(output) if output.status.success() => StillResult {
            ok: true,
            method: "macos-system-events".to_string(),
            message: String::new(),
        },
        Ok(output) => {
            let raw = format!(
                "{}\n{}",
                String::from_utf8_lossy(&output.stderr),
                String::from_utf8_lossy(&output.stdout)
            );
            StillResult {
                ok: false,
                method: String::new(),
                message: explain_mac_error(&raw),
            }
        }
        Err(error) => StillResult {
            ok: false,
            method: String::new(),
            message: format!("macOS could not set the wallpaper. {error}"),
        },
    }
}

#[cfg(target_os = "macos")]
fn escape_apple_script(value: &str) -> String {
    value
        .replace('\\', "\\\\")
        .replace('"', "\\\"")
        .replace(['\r', '\n'], " ")
}

#[cfg(target_os = "macos")]
fn build_mac_script(file_path: &str) -> String {
    format!(
        "tell application \"System Events\"\n  tell every desktop\n    set picture to \"{}\"\n  end tell\nend tell\n",
        escape_apple_script(file_path)
    )
}

#[cfg(target_os = "macos")]
fn explain_mac_error(raw: &str) -> String {
    let lower = raw.to_lowercase();
    if lower.contains("-1743")
        || lower.contains("not authorized")
        || lower.contains("not allowed")
        || lower.contains("assistive access")
        || lower.contains("automation")
    {
        return "macOS blocked wallpaper access. Open System Settings → Privacy & Security → Automation and allow Oninon Rust to control System Events, then try again.".to_string();
    }
    if lower.contains("-600") || lower.contains("isn't running") {
        return "System Events is not responding. Wait a moment and try again.".to_string();
    }
    let detail = first_line(raw);
    if detail.is_empty() {
        "macOS could not set the wallpaper.".to_string()
    } else {
        format!("macOS could not set the wallpaper. {detail}")
    }
}

#[cfg(windows)]
fn escape_powershell_single(value: &str) -> String {
    value.replace('\'', "''")
}

#[cfg(windows)]
fn build_windows_script(file_path: &str) -> String {
    let wallpaper = escape_powershell_single(file_path);
    [
        "$ErrorActionPreference = 'Stop'".to_string(),
        format!("$wallpaper = '{wallpaper}'"),
        "$desktopKey = 'HKCU:\\Control Panel\\Desktop'".to_string(),
        "Set-ItemProperty -Path $desktopKey -Name 'WallpaperStyle' -Value '10'".to_string(),
        "Set-ItemProperty -Path $desktopKey -Name 'TileWallpaper' -Value '0'".to_string(),
        "Add-Type -TypeDefinition @'".to_string(),
        "using System;".to_string(),
        "using System.Runtime.InteropServices;".to_string(),
        "public static class OninonNativeWallpaper {".to_string(),
        "  [DllImport(\"user32.dll\", CharSet = CharSet.Unicode, SetLastError = true, EntryPoint = \"SystemParametersInfoW\")]".to_string(),
        "  public static extern int SystemParametersInfo(int uAction, int uParam, string lpvParam, int fuWinIni);".to_string(),
        "}".to_string(),
        "'@".to_string(),
        "$ok = [OninonNativeWallpaper]::SystemParametersInfo(20, 0, $wallpaper, 3)".to_string(),
        "if ($ok -eq 0) {".to_string(),
        "  $code = [Runtime.InteropServices.Marshal]::GetLastWin32Error()".to_string(),
        "  throw \"SystemParametersInfo failed with Windows error $code.\"".to_string(),
        "}".to_string(),
        String::new(),
    ]
    .join("\r\n")
}

#[cfg(windows)]
fn apply_windows(file_path: &Path) -> StillResult {
    use std::os::windows::process::CommandExt;
    let script = build_windows_script(&file_path.to_string_lossy());
    let mut script_path = std::env::temp_dir();
    script_path.push(format!(
        "oninon-rust-wallpaper-{}-{}.ps1",
        std::process::id(),
        now_ms()
    ));
    let mut bytes = vec![0xef, 0xbb, 0xbf];
    bytes.extend_from_slice(script.as_bytes());
    if let Err(error) = fs::write(&script_path, bytes) {
        return StillResult {
            ok: false,
            method: String::new(),
            message: format!("Windows could not set the wallpaper. {error}"),
        };
    }
    let powershell = match std::env::var_os("SystemRoot") {
        Some(root) => PathBuf::from(root)
            .join("System32")
            .join("WindowsPowerShell")
            .join("v1.0")
            .join("powershell.exe"),
        None => PathBuf::from("powershell.exe"),
    };
    let output = Command::new(powershell)
        .args([
            "-NoLogo",
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
        ])
        .arg(&script_path)
        .creation_flags(0x0800_0000)
        .output();
    let _ = fs::remove_file(&script_path);
    match output {
        Ok(output) if output.status.success() => StillResult {
            ok: true,
            method: "windows-user32".to_string(),
            message: String::new(),
        },
        Ok(output) => {
            let raw = format!(
                "{}\n{}",
                String::from_utf8_lossy(&output.stderr),
                String::from_utf8_lossy(&output.stdout)
            );
            let detail = first_line(&raw.replace("#< CLIXML", " "));
            let message = if detail.is_empty() {
                "Windows could not set the wallpaper.".to_string()
            } else {
                format!("Windows could not set the wallpaper. {detail}")
            };
            StillResult {
                ok: false,
                method: String::new(),
                message,
            }
        }
        Err(error) => StillResult {
            ok: false,
            method: String::new(),
            message: format!("Windows could not set the wallpaper. {error}"),
        },
    }
}

/* ---------------------------------------------------------------- */
/* Windows: remember and restore the user's own wallpaper on quit   */
/* ---------------------------------------------------------------- */

#[cfg(windows)]
fn reg_query(args: &[&str]) -> String {
    use std::os::windows::process::CommandExt;
    Command::new("reg")
        .args(args)
        .creation_flags(0x0800_0000)
        .output()
        .map(|output| String::from_utf8_lossy(&output.stdout).to_string())
        .unwrap_or_default()
}

#[cfg(windows)]
fn expand_windows_env(value: &str) -> String {
    let chars: Vec<char> = value.chars().collect();
    let mut out = String::new();
    let mut index = 0;
    while index < chars.len() {
        if chars[index] == '%' {
            if let Some(end) = chars[index + 1..].iter().position(|ch| *ch == '%') {
                let name: String = chars[index + 1..index + 1 + end].iter().collect();
                let found = std::env::vars().find(|(key, _)| key.eq_ignore_ascii_case(&name));
                if let Some((_, replacement)) = found {
                    out.push_str(&replacement);
                    index += end + 2;
                    continue;
                }
            }
        }
        out.push(chars[index]);
        index += 1;
    }
    out
}

#[cfg(windows)]
fn parse_reg_value(output: &str, name: &str) -> String {
    for line in output.lines() {
        let trimmed = line.trim_start();
        let Some(rest) = trimmed.strip_prefix(name) else {
            continue;
        };
        if !rest.starts_with(char::is_whitespace) {
            continue;
        }
        let rest = rest.trim_start();
        if !rest.to_uppercase().starts_with("REG_") {
            continue;
        }
        let after_type = rest.split_once(char::is_whitespace).map(|(_, r)| r).unwrap_or("");
        let value = after_type.trim();
        if !value.is_empty() {
            return expand_windows_env(value);
        }
    }
    String::new()
}

#[cfg(windows)]
fn read_windows_wallpaper_path() -> String {
    let output = reg_query(&["query", "HKCU\\Control Panel\\Desktop", "/v", "WallPaper"]);
    parse_reg_value(&output, "WallPaper")
}

#[cfg(windows)]
fn read_windows_wallpaper_history() -> Vec<String> {
    let output = reg_query(&[
        "query",
        "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Wallpapers",
    ]);
    let mut entries: Vec<(u32, String)> = Vec::new();
    for line in output.lines() {
        let trimmed = line.trim_start();
        let Some(rest) = trimmed.strip_prefix("BackgroundHistoryPath") else {
            continue;
        };
        let digits: String = rest.chars().take_while(|ch| ch.is_ascii_digit()).collect();
        if digits.is_empty() {
            continue;
        }
        let after_name = rest[digits.len()..].trim_start();
        if !after_name.to_uppercase().starts_with("REG_") {
            continue;
        }
        let after_type = after_name.split_once(char::is_whitespace).map(|(_, r)| r).unwrap_or("");
        let value = expand_windows_env(after_type.trim());
        if value.is_empty() {
            continue;
        }
        if let Ok(index) = digits.parse::<u32>() {
            entries.push((index, value));
        }
    }
    entries.sort_by_key(|(index, _)| *index);
    entries.into_iter().map(|(_, path)| path).collect()
}

#[cfg(windows)]
fn usable_wallpaper(candidate: &str, wallpapers_dir: &Path) -> bool {
    if candidate.trim().is_empty() || !Path::new(candidate).exists() {
        return false;
    }
    let normal_path = candidate.replace('/', "\\").to_lowercase();
    let normal_dir = wallpapers_dir
        .to_string_lossy()
        .replace('/', "\\")
        .trim_end_matches('\\')
        .to_lowercase();
    !normal_path.starts_with(&format!("{normal_dir}\\"))
}

#[cfg(windows)]
fn original_wallpaper_file(app: &AppHandle) -> PathBuf {
    data_dir(app).join("original-wallpaper.json")
}

#[cfg(windows)]
fn read_saved_original(app: &AppHandle) -> String {
    fs::read_to_string(original_wallpaper_file(app))
        .ok()
        .and_then(|text| serde_json::from_str::<Value>(&text).ok())
        .and_then(|value| value.get("path").and_then(Value::as_str).map(str::to_string))
        .unwrap_or_default()
}

#[cfg(windows)]
pub fn has_saved_original(app: &AppHandle) -> bool {
    let saved = read_saved_original(app);
    usable_wallpaper(&saved, &wallpapers_dir(app))
}

/// Save the wallpaper the user had before Oninon Rust changes the desktop.
#[cfg(windows)]
pub fn remember_original_wallpaper(app: &AppHandle) {
    if has_saved_original(app) {
        return;
    }
    let directory = wallpapers_dir(app);
    let current = read_windows_wallpaper_path();
    let mut chosen = String::new();
    if usable_wallpaper(&current, &directory) {
        chosen = current;
    }
    if chosen.is_empty() {
        for candidate in read_windows_wallpaper_history() {
            if usable_wallpaper(&candidate, &directory) {
                chosen = candidate;
                break;
            }
        }
    }
    if chosen.is_empty() {
        let root = std::env::var("SystemRoot").unwrap_or_else(|_| "C:\\Windows".to_string());
        for relative in [
            "Web\\Wallpaper\\Windows\\img0.jpg",
            "Web\\Wallpaper\\Windows\\img0.png",
            "Web\\Wallpaper\\Windows\\img1.jpg",
        ] {
            let candidate = Path::new(&root).join(relative).to_string_lossy().to_string();
            if usable_wallpaper(&candidate, &directory) {
                chosen = candidate;
                break;
            }
        }
    }
    if chosen.is_empty() {
        return;
    }
    let _ = fs::create_dir_all(data_dir(app));
    let body = serde_json::json!({ "path": chosen }).to_string();
    let _ = fs::write(original_wallpaper_file(app), body);
}

/// Put the user's wallpaper back on quit and forget the saved copy.
#[cfg(windows)]
pub fn restore_original_wallpaper(app: &AppHandle) {
    let saved = read_saved_original(app);
    if !usable_wallpaper(&saved, &wallpapers_dir(app)) {
        let _ = fs::remove_file(original_wallpaper_file(app));
        return;
    }
    let result = apply_still(Path::new(&saved));
    if result.ok {
        let _ = fs::remove_file(original_wallpaper_file(app));
    }
}
