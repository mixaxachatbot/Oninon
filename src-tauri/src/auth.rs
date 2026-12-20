use std::fs;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use uuid::Uuid;

const AUTH_ORIGIN: &str = "https://backround-maker-u9pzqx.freebuff.site";

const SIGNED_IN_PAGE: &str = "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><meta name=\"robots\" content=\"noindex\"><title>Oninon sign-in</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#070708;color:#f4f4f5;font-family:Inter,-apple-system,BlinkMacSystemFont,\"Segoe UI\",Roboto,sans-serif}main{max-width:420px;padding:32px;border:1px solid rgba(255,255,255,.12);border-radius:20px;background:#101012;text-align:center}p{color:#a1a1aa;line-height:1.55}</style></head><body><main><h1>You are signed in</h1><p>You can close this tab and go back to Oninon.</p></main></body></html>";

pub struct SignInResult {
    pub ok: bool,
    pub token: Option<String>,
    pub message: Option<String>,
}

impl SignInResult {
    pub fn to_value(&self) -> Value {
        let mut value = json!({ "ok": self.ok });
        if let Some(token) = &self.token {
            value["token"] = json!(token);
        }
        if let Some(message) = &self.message {
            value["message"] = json!(message);
        }
        value
    }

    fn fail(message: &str) -> Self {
        Self {
            ok: false,
            token: None,
            message: Some(message.to_string()),
        }
    }

    fn success(token: String) -> Self {
        Self {
            ok: true,
            token: Some(token),
            message: None,
        }
    }
}

fn is_token_char(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'-'
}

fn is_valid_token(token: &str) -> bool {
    if token.len() <= 20 || token.len() > 8192 {
        return false;
    }
    let mut parts = token.split('.');
    match (parts.next(), parts.next(), parts.next()) {
        (Some(left), Some(right), None) => {
            !left.is_empty()
                && !right.is_empty()
                && left.bytes().all(is_token_char)
                && right.bytes().all(is_token_char)
        }
        _ => false,
    }
}

fn session_file(dir: &Path) -> PathBuf {
    dir.join("account-session.json")
}

pub fn read_session_token(dir: &Path) -> Option<String> {
    let text = fs::read_to_string(session_file(dir)).ok()?;
    let parsed: Value = serde_json::from_str(&text).ok()?;
    let token = parsed.get("token")?.as_str()?;
    if is_valid_token(token) {
        Some(token.to_string())
    } else {
        None
    }
}

pub fn save_session_token(dir: &Path, token: &str) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(|error| error.to_string())?;
    let path = session_file(dir);
    fs::write(&path, json!({ "token": token }).to_string()).map_err(|error| error.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&path, fs::Permissions::from_mode(0o600));
    }
    Ok(())
}

pub fn clear_session_token(dir: &Path) {
    let _ = fs::remove_file(session_file(dir));
}

fn hex_value(byte: u8) -> Option<u8> {
    match byte {
        b'0'..=b'9' => Some(byte - b'0'),
        b'a'..=b'f' => Some(byte - b'a' + 10),
        b'A'..=b'F' => Some(byte - b'A' + 10),
        _ => None,
    }
}

fn percent_decode(value: &str) -> String {
    let bytes = value.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'%' && index + 2 < bytes.len() {
            if let (Some(high), Some(low)) = (hex_value(bytes[index + 1]), hex_value(bytes[index + 2])) {
                out.push(high * 16 + low);
                index += 3;
                continue;
            }
        }
        out.push(if bytes[index] == b'+' { b' ' } else { bytes[index] });
        index += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

fn query_param(query: &str, key: &str) -> Option<String> {
    for pair in query.split('&') {
        let (name, value) = pair.split_once('=').unwrap_or((pair, ""));
        if name == key {
            return Some(percent_decode(value));
        }
    }
    None
}

fn respond(stream: &mut TcpStream, status: u16, body: &str) {
    let reason = match status {
        200 => "OK",
        400 => "Bad Request",
        404 => "Not Found",
        405 => "Method Not Allowed",
        500 => "Internal Server Error",
        _ => "Error",
    };
    let response = format!(
        "HTTP/1.1 {status} {reason}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.write_all(response.as_bytes());
    let _ = stream.flush();
}

#[cfg(target_os = "macos")]
fn open_browser(url: &str) -> Result<(), String> {
    Command::new("open")
        .arg(url)
        .spawn()
        .map(|_| ())
        .map_err(|error| error.to_string())
}

#[cfg(target_os = "macos")]
use std::process::Command;

#[cfg(windows)]
fn open_browser(url: &str) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    std::process::Command::new("rundll32")
        .args(["url.dll,FileProtocolHandler", url])
        .creation_flags(0x0800_0000)
        .spawn()
        .map(|_| ())
        .map_err(|error| error.to_string())
}

#[cfg(not(any(target_os = "macos", windows)))]
fn open_browser(_url: &str) -> Result<(), String> {
    Err("Opening a browser is not supported on this system.".to_string())
}

/// Open the hosted sign-in page in the default browser and listen on 127.0.0.1 for the
/// signed token hand-off. This is the same flow as the Electron desktop app.
pub fn sign_in_with_browser(dir: PathBuf) -> SignInResult {
    let listener = match TcpListener::bind(("127.0.0.1", 0)) {
        Ok(listener) => listener,
        Err(_) => return SignInResult::fail("Oninon could not start the sign-in listener."),
    };
    let port = match listener.local_addr() {
        Ok(address) => address.port(),
        Err(_) => return SignInResult::fail("Oninon could not start the sign-in listener."),
    };
    if listener.set_nonblocking(true).is_err() {
        return SignInResult::fail("Oninon could not start the sign-in listener.");
    }
    let state = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
    let url = format!("{AUTH_ORIGIN}/auth/desktop/start?port={port}&state={state}");
    if open_browser(&url).is_err() {
        return SignInResult::fail("Oninon could not open your browser for sign-in.");
    }
    let deadline = Instant::now() + Duration::from_secs(5 * 60);
    loop {
        if Instant::now() >= deadline {
            return SignInResult::fail("Sign-in timed out. Try again.");
        }
        match listener.accept() {
            Ok((mut stream, _)) => {
                let _ = stream.set_nonblocking(false);
                let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
                let mut buffer = [0u8; 8192];
                let read = stream.read(&mut buffer).unwrap_or(0);
                let request = String::from_utf8_lossy(&buffer[..read]);
                let first = request.lines().next().unwrap_or("");
                let mut parts = first.split_whitespace();
                let method = parts.next().unwrap_or("");
                let target = parts.next().unwrap_or("");
                if method != "GET" {
                    respond(&mut stream, 405, "Method not allowed.");
                    continue;
                }
                let (path, query) = match target.split_once('?') {
                    Some((path, query)) => (path, query),
                    None => (target, ""),
                };
                if path != "/callback" {
                    respond(&mut stream, 404, "Not found.");
                    continue;
                }
                let got_state = query_param(query, "state").unwrap_or_default();
                let token = query_param(query, "token").unwrap_or_default();
                if got_state != state || !is_valid_token(&token) {
                    respond(
                        &mut stream,
                        400,
                        "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><title>Oninon sign-in</title></head><body><p>Sign-in did not finish. Return to Oninon and try again.</p></body></html>",
                    );
                    return SignInResult::fail("Sign-in did not finish. Try again.");
                }
                if save_session_token(&dir, &token).is_err() {
                    respond(
                        &mut stream,
                        500,
                        "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><title>Oninon sign-in</title></head><body><p>Oninon could not save the sign-in. Return to Oninon and try again.</p></body></html>",
                    );
                    return SignInResult::fail("Oninon could not save the sign-in.");
                }
                respond(&mut stream, 200, SIGNED_IN_PAGE);
                return SignInResult::success(token);
            }
            Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                std::thread::sleep(Duration::from_millis(40));
            }
            Err(error)
                if matches!(
                    error.kind(),
                    std::io::ErrorKind::Interrupted | std::io::ErrorKind::ConnectionAborted
                ) =>
            {
                std::thread::sleep(Duration::from_millis(40));
            }
            Err(_) => return SignInResult::fail("Oninon could not start the sign-in listener."),
        }
    }
}
