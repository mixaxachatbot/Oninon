# oninon

oninon is an animated wallpaper maker and live desktop studio for **Windows 11, macOS and Linux**, built in the spirit of Wallpaper Engine. Start from a preset or your own image, tune every layer in the Studio, then set it as a live animated desktop or a crisp still wallpaper.

![oninon — Explore](docs/screenshots/explore.webp)

![oninon — Studio](docs/screenshots/studio.webp)

## Download the app

Installers are built by GitHub Actions on real Windows, macOS and Linux runners and attached to the latest [GitHub Release](https://github.com/mixaxachatbot/backround-maker/releases):

- **Windows 11:** `oninon-<version>-win-x64.exe` — NSIS installer, plus a portable `.exe`.
- **macOS:** `oninon-<version>-mac-arm64.dmg` / `.zip` for Apple Silicon, and `oninon-<version>-mac-x64.dmg` / `.zip` for Intel Macs.
- **Linux:** `oninon-<version>-linux-x86_64.AppImage` (runs on most Linux distros) and `.deb` (amd64, for Ubuntu and Debian).

You can also open the repository's **Actions** tab, run **Build desktop apps** yourself, and download the installers from the run's artifacts.

The first time oninon starts, it prints a short hello message in the terminal where it was launched and saves a marker file so the message is not repeated.

## Features

- **9 animated presets** — Aurora Drift, Neon Horizon, Deep Space, Velvet Dunes, Emerald Canopy, Cotton Candy, Solar Bloom, Midnight Rain and Paper Moon, with category filters and search.
- **Studio editor**
  - Backdrop gradient colors, 7 curated palettes and gradient angle.
  - Image layer with **Cover / Contain**, dim and soften controls.
  - Four mix-and-match motion layers: **Aurora waves**, **Glow orbs**, **Particles** and **Retro grid**, each with its own sliders.
  - Global speed, vignette, film grain, play/pause preview and a live 16:9 stage.
- **Uploader and Library**
  - Drag and drop, or choose PNG, JPG, WebP, AVIF, BMP or GIF files (up to 25 MB each).
  - Uploaded images can be set directly as still wallpapers or opened in the Studio as a backdrop.
  - Saved scenes with live thumbnails: open them in the Studio to rename or change them, apply them straight from the Library, or delete with confirmation. Deleting an upload warns you when a saved scene uses it and shows that scene falling back to its gradient.
- **Live desktop** — a click-through, borderless animated wallpaper that sits on the desktop layer, with live editing preview using the exact same renderer.
- **Still wallpapers** — apply or export as PNG at Full HD (1920 × 1080), QHD (2560 × 1440) or 4K (3840 × 2160).
- **Local-first** — scenes, uploads and settings are stored in IndexedDB on your computer. No account, no server, no telemetry.

## Platform support

| | Still wallpaper | Live desktop |
| --- | --- | --- |
| **Windows 11** | PowerShell + `SystemParametersInfoW` (fill style) | Borderless window attached to Explorer's `WorkerW` desktop layer; re-attaches every 5 s if Explorer restarts |
| **macOS** | `osascript` + System Events (`every desktop`) | Desktop-level window (`type: 'desktop'`) |
| **Linux** | GNOME, KDE Plasma, Xfce, Cinnamon, MATE, LXQt, LXDE, Sway and Hyprland backends, with `feh` / `nitrogen` fallback | Desktop-level window (`type: 'desktop'`) |

Live desktop covers the **primary display** and runs while oninon is open (you can minimize the window). On Windows and Linux, closing the editor stops the live wallpaper and exits; on macOS the live wallpaper continues while the app stays in the dock. If live mode cannot start, the app falls back to setting a still wallpaper and tells you why.

## Run from source

Requires **Node.js 20 or newer** and npm.

```bash
npm install
npm run dev        # Vite dev server + Electron app with hot reload
```

Other useful commands:

```bash
npm start          # production build, then launch Electron
npm run dev:web    # browser-only preview on http://localhost:3000
npm run typecheck
npm test
npm run build      # TypeScript check + production web bundle
```

The first Electron launch downloads the Electron binary automatically if it is missing. If your npm setup blocks the download, run `node node_modules/electron/install.js` once.

In browser preview (`dev:web`), the app uses the real renderer and local IndexedDB but cannot change your wallpaper; Apply and Export download a PNG instead.

## Build installers

`electron-builder` is configured in `package.json` (app id `com.oninon.app`). Build each target on its own operating system for reliable results:

```bash
npm run dist:win     # Windows: NSIS installer + portable executable
npm run dist:mac     # macOS: DMG + ZIP (uses build/entitlements.mac.plist)
npm run dist:linux   # Linux: AppImage + .deb
npm run dist         # whatever the current OS supports
```

Artifacts are written to `release/`. The **Build desktop apps** GitHub Actions workflow runs these commands on GitHub's Windows, macOS and Linux runners. After the builds pass, the workflow creates or updates the GitHub Release for the version in `package.json` (tag `v<version>`) and attaches all installers to it. App icons are generated from the SVG mark by `npm run icons` into `build/icon.png`, `icon.ico`, `icon.icns` and `icon.svg`.

## Platform notes and permissions

- **macOS:** the first still wallpaper asks for permission to control **System Events**. Allow oninon under **System Settings → Privacy & Security → Automation**. The app includes the `NSAppleEventsUsageDescription` message and automation entitlement for packaged builds. If access is denied, the error message points to that settings pane.
- **Windows 11:** still wallpapers are set with the "Fill" style through `SystemParametersInfoW`. Live wallpapers use `koffi` to call Win32 APIs and attach the renderer window to the `WorkerW` layer; `koffi` is unpacked from the app archive so its native module loads in packaged builds.
- **Linux:** still wallpapers prefer the tools native to the detected desktop (for example `gsettings` on GNOME/Cinnamon/MATE, `plasma-apply-wallpaperimage` or `qdbus` on KDE Plasma, `xfconf-query` on Xfce, `swaymsg` on Sway, `hyprctl` / `swww` on Hyprland) and fall back to `feh` or `nitrogen`. Desktop detection uses `XDG_CURRENT_DESKTOP`, `DESKTOP_SESSION`, `GDMSESSION` and session variables. Live desktop placement on Linux depends on the desktop/compositor's handling of desktop-type windows; if the live window cannot open, a still wallpaper is set instead.
- The editor blocks new windows, webviews and navigation away from the local app, denies permission requests, and validates PNG data before writing anything to disk.
- Each applied wallpaper is saved as a fresh file under the app's `userData/wallpapers` folder (the newest 4 are kept) to avoid wallpaper caches.

## Project layout

```text
electron/
  main.cjs              Electron main process, IPC, file writes, lifecycle
  preload.cjs           Safe window.oninon bridge
  firstLaunch.cjs       One-time hello message on first launch
  live.cjs              Live desktop window controller (macOS/Linux/Windows)
  native/
    still.cjs           Still wallpaper adapters + script builders
    linuxDesktop.cjs    Pure Linux desktop detection and command plans
    windowsLive.cjs     Win32 WorkerW attach / detach via koffi
src/
  data/                 Presets and palettes
  lib/                  Renderer, scene validation, PNG export, uploads, IndexedDB, bridge
  state/                Library + toast contexts
  components/           SceneCanvas, Sidebar, Controls, cards, dialogs, Logo
  pages/                Explore, Studio, Library
  styles.css            Complete dark UI theme
tests/                  Vitest suites for presets, renderer, files, native scripts, live controller, main-process IPC and first launch
build/                  App icons and macOS entitlements
scripts/make-icons.mjs  Icon generator
.github/workflows/      GitHub Actions build for Windows, macOS and Linux installers
```

## Tests

```bash
npm test          # 74 tests: scenes, renderer, uploads, native scripts, live controller, main-process IPC and first-launch greeting
npm run typecheck
npm run build
```

The renderer tests run every preset at multiple sizes and times against a strict fake canvas context that rejects non-finite or out-of-range drawing values. Native script tests verify PowerShell quoting, AppleScript escaping and macOS error messages, and the Linux command plan for every supported desktop family. The main-process suite loads `electron/main.cjs` with a mocked Electron runtime, a temporary user-data folder and a stub `gsettings` command to exercise PNG validation, still and live apply flows, live fallback, export, wallpaper-file pruning, window-close cleanup and the one-time greeting without needing a display server.

## Privacy

Everything stays on your machine. Uploaded images and saved scenes are stored locally in the `oninon` IndexedDB database inside the app's user-data folder. The app makes no network requests.

## License

MIT — see [LICENSE](LICENSE).
