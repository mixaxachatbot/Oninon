use std::sync::mpsc;
use std::time::Duration;

use objc2::msg_send;
use objc2::runtime::AnyObject;
use tauri::WebviewWindow;

// kCGDesktopWindowLevel - 1, the same level Electron uses for `type: 'desktop'`.
// kCGDesktopWindowLevel is kCGMinimumWindowLevel + 20, so this is INT32_MIN + 20.
// A lower level sits behind the desktop picture and the live wallpaper stays hidden.
const DESKTOP_WINDOW_LEVEL: isize = -2_147_483_628;
// NSWindowCollectionBehaviorCanJoinAllSpaces | Stationary | IgnoresCycle.
const COLLECTION_BEHAVIOR: usize = (1 << 0) | (1 << 4) | (1 << 6);
// NSScreenSaverWindowLevel: above normal windows and full-screen apps.
const OVERLAY_WINDOW_LEVEL: isize = 1000;
// CanJoinAllSpaces | Stationary | FullScreenAuxiliary.
const OVERLAY_COLLECTION_BEHAVIOR: usize = (1 << 0) | (1 << 4) | (1 << 8);

/// Put the live window at the desktop level, below the icons, on every Space.
///
/// AppKit may only be used on the main thread. `wallpaper_apply` is an async command, so it
/// runs on a worker thread; calling `ns_window` or `NSWindow` from there makes macOS stop
/// the whole app. Send the work to the main thread and wait for it to finish.
pub fn make_desktop_window(window: &WebviewWindow) -> Result<(), String> {
    apply_window_level(
        window,
        DESKTOP_WINDOW_LEVEL,
        COLLECTION_BEHAVIOR,
        false,
        "The desktop layer could not start on this Mac.",
    )
}

/// Put the Fake OLED overlay above every window, on every Space and over full-screen apps.
pub fn make_overlay_window(window: &WebviewWindow) -> Result<(), String> {
    apply_window_level(
        window,
        OVERLAY_WINDOW_LEVEL,
        OVERLAY_COLLECTION_BEHAVIOR,
        true,
        "The screen overlay could not start on this Mac.",
    )
}

fn apply_window_level(
    window: &WebviewWindow,
    level: isize,
    behavior: usize,
    ignore_mouse: bool,
    panic_message: &'static str,
) -> Result<(), String> {
    if objc2::MainThreadMarker::new().is_some() {
        return configure_window(window, level, behavior, ignore_mouse);
    }
    let window_for_main = window.clone();
    let (sender, receiver) = mpsc::sync_channel(1);
    window
        .run_on_main_thread(move || {
            let outcome = match std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                configure_window(&window_for_main, level, behavior, ignore_mouse)
            })) {
                Ok(result) => result,
                Err(_) => Err(panic_message.to_string()),
            };
            let _ = sender.send(outcome);
        })
        .map_err(|error| error.to_string())?;
    receiver
        .recv_timeout(Duration::from_secs(8))
        .map_err(|_| "The desktop window did not answer in time.".to_string())?
}

fn configure_window(
    window: &WebviewWindow,
    level: isize,
    behavior: usize,
    ignore_mouse: bool,
) -> Result<(), String> {
    let pointer = window.ns_window().map_err(|error| error.to_string())?;
    let ns_window = pointer as *mut AnyObject;
    if ns_window.is_null() {
        return Err("The window is not ready yet.".to_string());
    }
    unsafe {
        let _: () = msg_send![ns_window, setLevel: level];
        let _: () = msg_send![ns_window, setCollectionBehavior: behavior];
        if ignore_mouse {
            let _: () = msg_send![ns_window, setIgnoresMouseEvents: true];
        }
        let _: () = msg_send![ns_window, orderFrontRegardless];
    }
    Ok(())
}
