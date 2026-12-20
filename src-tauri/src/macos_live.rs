use objc2::msg_send;
use objc2::runtime::AnyObject;
use tauri::WebviewWindow;

// kCGDesktopWindowLevel - 1, the same level Electron uses for `type: 'desktop'`.
const DESKTOP_WINDOW_LEVEL: isize = -2_147_483_647;
// NSWindowCollectionBehaviorCanJoinAllSpaces | Stationary | IgnoresCycle.
const COLLECTION_BEHAVIOR: usize = (1 << 0) | (1 << 4) | (1 << 6);

/// Put the live window at the desktop level, below the icons, on every Space.
pub fn make_desktop_window(window: &WebviewWindow) -> Result<(), String> {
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
