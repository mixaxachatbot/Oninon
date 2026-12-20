use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use tauri::{AppHandle, Manager, WebviewWindow};
use windows_sys::Win32::Foundation::{BOOL, HWND, LPARAM};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    EnumWindows, FindWindowExW, FindWindowW, GetClassNameW, GetParent, GetWindowLongW,
    IsWindow, IsWindowVisible, SendMessageTimeoutW, SetLayeredWindowAttributes, SetParent,
    SetWindowLongW, SetWindowPos, ShowWindow, SystemParametersInfoW, GWL_EXSTYLE, GWL_STYLE,
    LWA_ALPHA, SMTO_ABORTIFHUNG, SPI_SETDESKWALLPAPER, SPIF_SENDCHANGE, SPIF_UPDATEINIFILE,
    SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_SHOWWINDOW, SW_SHOW,
};

const WM_SPAWN_WORKER: u32 = 0x052C;
const WS_CHILD: u32 = 0x4000_0000;
const WS_POPUP: u32 = 0x8000_0000;
const WS_EX_LAYERED: u32 = 0x0008_0000;
const WS_EX_NOREDIRECTIONBITMAP: u32 = 0x0020_0000;

static RESOLVE_LOCK: Mutex<()> = Mutex::new(());
static CACHED_HOST: AtomicIsize = AtomicIsize::new(0);
static FOUND_WORKER: AtomicIsize = AtomicIsize::new(0);
static FOUND_ICON_HOST: AtomicIsize = AtomicIsize::new(0);
static RAISED_LAYOUT: AtomicBool = AtomicBool::new(false);

fn wide(value: &str) -> Vec<u16> {
    value.encode_utf16().chain(std::iter::once(0)).collect()
}

fn window_hwnd(window: &WebviewWindow) -> Result<HWND, String> {
    let raw = window.hwnd().map_err(|error| error.to_string())?;
    Ok(raw.0 as isize as HWND)
}

unsafe fn class_name_of(hwnd: HWND) -> String {
    let mut buffer = [0u16; 128];
    let length = GetClassNameW(hwnd, buffer.as_mut_ptr(), buffer.len() as i32);
    if length <= 0 {
        return String::new();
    }
    String::from_utf16_lossy(&buffer[..length as usize])
}

unsafe extern "system" fn enum_windows_proc(top: HWND, _lparam: LPARAM) -> BOOL {
    let def_view_class = wide("SHELLDLL_DefView");
    let def_view = FindWindowExW(
        top,
        std::ptr::null_mut(),
        def_view_class.as_ptr(),
        std::ptr::null(),
    );
    if def_view.is_null() {
        return 1;
    }
    FOUND_ICON_HOST.store(top as isize, Ordering::SeqCst);
    let worker_class = wide("WorkerW");
    // Classic layout: the wallpaper layer is the top-level WorkerW after the icon host.
    let sibling = FindWindowExW(
        std::ptr::null_mut(),
        top,
        worker_class.as_ptr(),
        std::ptr::null(),
    );
    if !sibling.is_null() {
        FOUND_WORKER.store(sibling as isize, Ordering::SeqCst);
        return 0;
    }
    if !RAISED_LAYOUT.load(Ordering::SeqCst) && class_name_of(top) == "WorkerW" {
        FOUND_WORKER.store(top as isize, Ordering::SeqCst);
        return 0;
    }
    let child = FindWindowExW(
        top,
        std::ptr::null_mut(),
        worker_class.as_ptr(),
        std::ptr::null(),
    );
    if !child.is_null() {
        FOUND_WORKER.store(child as isize, Ordering::SeqCst);
        return 0;
    }
    1
}

/// Find the desktop wallpaper host behind the icon layer. Null means it was not found.
fn resolve_wallpaper_host() -> HWND {
    let _guard = RESOLVE_LOCK.lock().unwrap_or_else(|error| error.into_inner());
    unsafe {
        let progman = FindWindowW(wide("Progman").as_ptr(), std::ptr::null());
        if progman.is_null() {
            CACHED_HOST.store(0, Ordering::SeqCst);
            return std::ptr::null_mut();
        }
        // Ask the shell to create the wallpaper WorkerW layer. Newer Windows 11 builds need
        // wParam=0xD, lParam=0x1; older builds answer the classic 0, 0 call. Send both.
        let _ = SendMessageTimeoutW(
            progman,
            WM_SPAWN_WORKER,
            0xD,
            0x1,
            SMTO_ABORTIFHUNG,
            1000,
            std::ptr::null_mut(),
        );
        let _ = SendMessageTimeoutW(
            progman,
            WM_SPAWN_WORKER,
            0xD,
            0,
            SMTO_ABORTIFHUNG,
            1000,
            std::ptr::null_mut(),
        );
        let _ = SendMessageTimeoutW(
            progman,
            WM_SPAWN_WORKER,
            0,
            0,
            SMTO_ABORTIFHUNG,
            1000,
            std::ptr::null_mut(),
        );

        let raised = (GetWindowLongW(progman, GWL_EXSTYLE) as u32 & WS_EX_NOREDIRECTIONBITMAP) != 0;
        let worker_class = wide("WorkerW");
        let mut worker_raw: isize = 0;

        if raised {
            // Windows 11 24H2+: the wallpaper WorkerW is a direct child of Progman.
            let child = FindWindowExW(
                progman,
                std::ptr::null_mut(),
                worker_class.as_ptr(),
                std::ptr::null(),
            );
            if !child.is_null() {
                worker_raw = child as isize;
            }
        }

        if worker_raw == 0 {
            FOUND_WORKER.store(0, Ordering::SeqCst);
            FOUND_ICON_HOST.store(0, Ordering::SeqCst);
            RAISED_LAYOUT.store(raised, Ordering::SeqCst);
            let _ = EnumWindows(Some(enum_windows_proc), 0);
            worker_raw = FOUND_WORKER.load(Ordering::SeqCst);
        }

        if worker_raw == 0 {
            let child = FindWindowExW(
                progman,
                std::ptr::null_mut(),
                worker_class.as_ptr(),
                std::ptr::null(),
            );
            if !child.is_null() {
                worker_raw = child as isize;
            }
        }
        if worker_raw == 0 {
            let icon_host_raw = FOUND_ICON_HOST.load(Ordering::SeqCst);
            if icon_host_raw != 0 {
                worker_raw = icon_host_raw;
            }
        }
        if worker_raw == 0 {
            worker_raw = progman as isize;
        }

        CACHED_HOST.store(worker_raw, Ordering::SeqCst);
        worker_raw as HWND
    }
}

fn get_host() -> HWND {
    let cached = CACHED_HOST.load(Ordering::SeqCst);
    if cached != 0 {
        let hwnd = cached as HWND;
        if unsafe { IsWindow(hwnd) } != 0 {
            return hwnd;
        }
    }
    CACHED_HOST.store(0, Ordering::SeqCst);
    resolve_wallpaper_host()
}

/// Parent the Tauri window into the desktop wallpaper layer and size it in physical pixels.
pub fn attach(window: &WebviewWindow, rect: (i32, i32, i32, i32)) -> Result<(), String> {
    let host = get_host();
    if host.is_null() {
        return Err("Could not find the Windows desktop wallpaper layer (WorkerW).".to_string());
    }
    let child = window_hwnd(window)?;
    if child.is_null() {
        return Err("The live wallpaper window is not ready yet.".to_string());
    }
    unsafe {
        // WS_CHILD is required. Without it the window stays an owned popup and the wallpaper
        // image can repaint over it intermittently.
        let style = GetWindowLongW(child, GWL_STYLE) as u32;
        SetWindowLongW(child, GWL_STYLE, ((style & !WS_POPUP) | WS_CHILD) as i32);

        // A fully opaque layered window lets DWM composite the WebView surface behind the
        // desktop icons. Without it the wallpaper area can show black or stop updating.
        let ex_style = GetWindowLongW(child, GWL_EXSTYLE) as u32;
        SetWindowLongW(child, GWL_EXSTYLE, (ex_style | WS_EX_LAYERED) as i32);
        SetLayeredWindowAttributes(child, 0, 255, LWA_ALPHA);

        SetParent(child, host);
        ShowWindow(child, SW_SHOW);
        SetWindowPos(
            child,
            std::ptr::null_mut(),
            rect.0,
            rect.1,
            rect.2,
            rect.3,
            SWP_NOACTIVATE | SWP_FRAMECHANGED | SWP_SHOWWINDOW,
        );

        if IsWindow(host) == 0 || IsWindow(child) == 0 {
            return Err("The live wallpaper window could not be attached to the desktop.".to_string());
        }
    }
    Ok(())
}

/// True only when the window really needs to be attached again.
fn needs_reattach(window: &WebviewWindow) -> bool {
    let Ok(child) = window_hwnd(window) else {
        return false;
    };
    unsafe {
        if IsWindow(child) == 0 {
            return false;
        }
        let cached = CACHED_HOST.load(Ordering::SeqCst);
        if cached == 0 || IsWindow(cached as HWND) == 0 {
            return true;
        }
        let style = GetWindowLongW(child, GWL_STYLE) as u32;
        if style & WS_CHILD == 0 {
            return true;
        }
        let parent = GetParent(child);
        if !parent.is_null() && parent != cached as HWND {
            return true;
        }
        IsWindowVisible(child) == 0
    }
}

/// Explorer can rebuild WorkerW after a restart. Re-attach only when the layer is gone.
pub fn start_watchdog(app: AppHandle, rect: (i32, i32, i32, i32)) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(3));
        let active = app
            .state::<crate::AppState>()
            .0
            .lock()
            .map(|inner| inner.live_active)
            .unwrap_or(false);
        if !active {
            break;
        }
        let Some(window) = app.get_webview_window(super::live::LIVE_LABEL) else {
            break;
        };
        if needs_reattach(&window) {
            let _ = attach(&window, rect);
        }
    });
}

/// Ask Windows to repaint the desktop so no stopped live frame stays on screen.
pub fn refresh_desktop_wallpaper() {
    unsafe {
        let _ = SystemParametersInfoW(
            SPI_SETDESKWALLPAPER,
            0,
            std::ptr::null_mut(),
            SPIF_UPDATEINIFILE | SPIF_SENDCHANGE,
        );
    }
}
