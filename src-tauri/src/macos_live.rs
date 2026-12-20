use std::sync::mpsc;
use std::time::Duration;

use objc2::msg_send;
use objc2::runtime::AnyObject;
use tauri::WebviewWindow;

// kCGDesktopWindowLevel - 1, the same level Electron uses for `type: 'desktop'`.
const DESKTOP_WINDOW_LEVEL: isize = -2_147_483_647;
// NSWindowCollectionBehaviorCanJoinAllSpaces | Stationary | IgnoresCycle.
const COLLECTION_BEHAVIOR: usize = (1 << 0) | (1 << 4) | (1 << 6);

/// Put the live window at the desktop level, below the icons, on every Space.
///
/// AppKit may only be used on the main thread. `wallpaper_apply` is an async command, so it
/// runs on a worker thread; calling `ns_window` or `NSWindow` from there makes macOS stop
/// the whole app. Send the work to the main thread and wait for it to finish.
pub fn make_desktop_window(window: &WebviewWindow) -> Result<(), String> {
    if objc2::MainThreadMarker::new().is_some() {
        return configure_desktop_window(window);
    }
    let window_for_main = window.clone();
    let (sender, receiver) = mpsc::sync_channel(1);
    window
        .run_on_main_thread(move || {
            let outcome = match std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                configure_desktop_window(&window_for_main)
            })) {
                Ok(result) => result,
                Err(_) => Err("The desktop layer could not start on this Mac.".to_string()),
            };
            let _ = sender.send(outcome);
        })
        .map_err(|error| error.to_string())?;
    receiver
        .recv_timeout(Duration::from_secs(8))
        .map_err(|_| "The desktop layer did not answer in time.".to_string())?
}

fn configure_desktop_window(window: &WebviewWindow) -> Result<(), String> {
    let pointer = window.ns_window().map_err(|error| error.to_string())?;
    let ns_window = pointer as *mut AnyObject;
    if ns_window.is_null() {
        return Err("The live wallpaper window is not ready yet.".to_string());
    }
    unsafe {
        let _: () = msg_send![ns_window, setLevel: DESKTOP_WINDOW_LEVEL];
        let _: () = msg_send![ns_window, setCollectionBehavior: COLLECTION_BEHAVIOR];
        let _: () = msg_send![ns_window, orderFrontRegardless];
    }
    Ok(())
}
