# Oninon

Oninon is a wallpaper studio for **Windows 11, macOS, Linux and Chromebook**, built in the spirit of Wallpaper Engine. It ships with 41 scenes painted in code: animated and still, from dunes and peaks to aurora and contour maps. Start from a scene or your own image, tune it in the Studio, then set it as a live animated desktop or a crisp still wallpaper.

The app itself is black and white, so the backgrounds are the only colour on screen.

<!-- current-version:start -->
**Current version:** `v1.0.4` · [See what is new in v1.0.4](https://github.com/mixaxachatbot/backround-maker/releases/tag/v1.0.4)
<!-- current-version:end -->

![Oninon — Explore](docs/screenshots/explore.webp)

![Oninon — Studio](docs/screenshots/studio.webp)

## Download the app

Installers are built by GitHub Actions on real Windows, macOS and Linux runners and attached to the latest [GitHub Release](https://github.com/mixaxachatbot/backround-maker/releases):

- **Windows 11:** `oninon-<version>-win-x64.exe` — NSIS installer.
- **macOS:** `oninon-<version>-mac-arm64.dmg` / `.zip` for Apple Silicon, and `oninon-<version>-mac-x64.dmg` / `.zip` for Intel Macs.
- **Linux:** `oninon-<version>-linux-x86_64.AppImage` (runs on most Linux distros) and `.deb` (amd64, for Ubuntu and Debian).
- **Chromebook:** use the [browser version](https://backround-maker-u9pzqx.freebuff.site) or its [GitHub Pages mirror](https://mixaxachatbot.github.io/backround-maker/) in Chrome (no install needed), or install `oninon-<version>-chromebook-amd64.deb` for Intel and AMD Chromebooks, and `oninon-<version>-chromebook-arm64.deb` for ARM Chromebooks, in the Linux terminal. See [Chromebook](#chromebook).

You can also open the repository's **Actions** tab, run **Build desktop apps** yourself, and download the installers from the run's artifacts.

The first time Oninon starts, it prints a short hello message in the terminal where it was launched and saves a marker file so the message is not repeated.

## Automatic updates

Oninon updates itself. You do not need to open the releases page again after the first install.

- **At login:** Oninon adds a hidden start-up entry. When the computer turns on or you log in, a hidden Oninon process checks GitHub for a newer release, downloads it and installs it in the background. No window opens and no question is asked.
- **At every normal start:** the app also checks for a newer release before it opens. If the app is not on the newest version, Oninon shows a single update screen with the version number and a progress bar. There is no Skip button. The app opens by itself after the new version is installed and the app restarts.
- **No internet:** the update screen shows a Retry button. Oninon stays locked until the check and the update succeed.
- **Per platform:**
  - **Windows:** downloads the `.exe` installer and runs it silently (`/S`), then opens the new version.
  - **macOS:** downloads the `.zip`, replaces the app in its folder, clears the quarantine flag and opens it.
  - **Linux:** replaces the running AppImage, or unpacks the `.deb` into your user data folder and runs it from there. No administrator password is needed.
  - **Chromebook (Linux app):** unpacks the `.deb` for your processor into your user data folder and runs it from there.
  - **Browser version:** has no installer. The service worker loads the newest files from the network when the page starts, so a normal reload gives the newest version.
- **New versions:** every push to `main` gets the next patch version: `v1.0.1`, then `v1.0.2`, then `v1.0.3`, and so on. There is always a newer release for installed apps to find.
- **README:** after every release, the workflow writes the new version number and the list of changes into this README and commits it to `main`. The version line at the top and the [Version history](#version-history) below change on every update.

> **One-time note:** releases before `v1.0.1` do not contain the updater. If you installed `v1.0.0` or older, install `v1.0.1` (or newer) once by hand from the [latest release](https://github.com/mixaxachatbot/backround-maker/releases). After that, every new release installs itself.

## Features

- **41 built-in scenes** — 26 animated and 15 still. Thirteen backdrop styles drawn in code: Dunes, Peaks and lake, Silk ribbons, Colour bloom, Ocean horizon, Aurora sky, Eclipse disc, Contour map, Glass spheres, Swirl fan, Rolling hills, Satin folds and Colour aura, plus the classic Gradient scenes (Paper Moon and the original set). The 15 still scenes use quiet, high-detail designs (soft rolling hills with water, sculpted satin folds, colour auras, contour maps and glass spheres) with tiny grain and gentle light, made to sit on a desktop all day. Filter by category, by Animated / Still, or search by name.
- **Scroll motion** — the hero drifts and fades as you scroll, cards rise into view, and a thin progress bar tracks your place on the page.
- **Studio editor**
  - Scene style picker (all 11 backdrop styles), gradient colors, 20 curated palettes and gradient angle.
  - Image layer with **Cover / Contain**, dim and soften controls.
  - Four mix-and-match motion layers: **Aurora waves**, **Glow orbs**, **Particles** and **Retro grid**, each with its own sliders.
  - Animated on/off switch for still scenes, global speed, vignette, film grain, play/pause preview and a live 16:9 stage.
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
| **Chromebook** | ChromeOS owns the wallpaper: Oninon saves a PNG in `Pictures/oninon` inside Linux files, or downloads a PNG in the browser version, then you pick it in **Settings → Wallpaper → Custom** | Not available on ChromeOS; the live scene plays only inside the Oninon editor window or browser tab |

Live desktop covers the **primary display** and runs while Oninon is open (you can minimize the window). On Windows and Linux, closing the editor stops the live wallpaper and exits; on macOS the live wallpaper continues while the app stays in the dock. If live mode cannot start, the app falls back to setting a still wallpaper and tells you why.

## Chromebook

You can use Oninon on a Chromebook in two ways. The browser version works on every Chromebook, including school Chromebooks that block Linux. The Linux app starts from the Launcher and saves wallpapers in `Pictures/oninon`.

ChromeOS cannot let apps change the desktop wallpaper. In both versions, Oninon gives you a PNG file, and you pick that file in ChromeOS **Settings → Wallpaper → Custom**.

### Option 1: Use Oninon in Chrome (no install)

1. Open Oninon in Chrome: [mixaxachatbot.github.io/backround-maker](https://mixaxachatbot.github.io/backround-maker/) or [backround-maker-u9pzqx.freebuff.site](https://backround-maker-u9pzqx.freebuff.site). Both links have the same app. If one link is blocked on your network, try the other one. Use a link directly. Do not download an HTML file; many managed Chromebooks block local HTML files.
2. Optional: to add Oninon to your launcher, open the Chrome menu (⋮) → **Cast, save and share** → **Create shortcut** (or **Install page as app**) and choose **Install**.
3. Pick a preset or open the Studio. Click **Set still wallpaper** or **Export**. Oninon downloads a PNG into **Downloads**.
4. Open **Settings → Wallpaper → Custom** in ChromeOS and pick the PNG from **Files → Downloads**.

The browser version keeps your scenes and uploads in Chrome's local storage on your Chromebook. It downloads a PNG instead of changing the wallpaper. Live desktop wallpapers are not available; the scene still plays inside the editor.

### Option 2: Install the Linux app (needs Linux)

ChromeOS 145 and newer no longer install `.deb` files from the Files app. Double-clicking a `.deb` shows a message like "Debian packages are not supported anymore". Use the Linux **Terminal** instead.

1. Turn on Linux: open **Settings → About ChromeOS → Developers → Linux development environment → Turn on**. Some school or work Chromebooks block this setting. If you cannot turn on Linux, use Option 1.
2. Download the package for your processor from the [latest release](https://github.com/mixaxachatbot/backround-maker/releases):
   - Intel or AMD Chromebook: `oninon-<version>-chromebook-amd64.deb`
   - ARM Chromebook: `oninon-<version>-chromebook-arm64.deb`
3. Open **Files** and move the `.deb` file into **Linux files**.
4. Open **Terminal** and install the file. Keep the `./` before the file name. For example:

   ```bash
   sudo apt update
   sudo apt install ./oninon-<version>-chromebook-amd64.deb
   ```

5. Start **Oninon** from the Launcher, in the Linux apps folder.

To use a wallpaper in the Linux app, choose **Set still wallpaper** or **Start live desktop** in Oninon. The app saves a PNG in the `oninon` folder of your Pictures folder in **Linux files** and shows the path. Open **Settings → Wallpaper → Custom** in ChromeOS and pick that PNG. Live wallpapers cannot run on the ChromeOS desktop; the live scene plays in the Oninon window, and **Export** saves a still PNG of the frame you want.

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
npm run dist:chromebook   # Chromebook: .deb (the architecture of the current machine)
npm run dist         # whatever the current OS supports
```

Artifacts are written to `release/`. The **Build desktop apps** GitHub Actions workflow runs these commands on GitHub's Windows, macOS, Linux and ARM64 Linux runners. A `prepare` job first picks the next free patch version above `package.json` (it keeps bumping while a release with that tag already exists) and passes those version files to every build job, so each push to `main` publishes a new tag (`v<version>`) with all installers attached. The bumped version is not pushed back to `main`. App icons are generated from the SVG mark by `npm run icons` into `build/icon.png`, `icon.ico`, `icon.icns` and `icon.svg`.

## Platform notes and permissions

- **macOS:** the first still wallpaper asks for permission to control **System Events**. Allow Oninon under **System Settings → Privacy & Security → Automation**. The app includes the `NSAppleEventsUsageDescription` message and automation entitlement for packaged builds. If access is denied, the error message points to that settings pane.
- **Windows 11:** still wallpapers are set with the "Fill" style through `SystemParametersInfoW`. Live wallpapers use `koffi` to call Win32 APIs and attach the renderer window to the `WorkerW` layer; `koffi` is unpacked from the app archive so its native module loads in packaged builds.
- **Chromebook:** Oninon detects the ChromeOS Linux environment from `/dev/.cros_milestone`, `/opt/google/cros-containers` or the hostname `penguin`. It does not try to call Linux wallpaper tools there. Instead, **Set still wallpaper** and **Start live desktop** save a PNG in `Pictures/oninon` (inside **Linux files**) and show the path to pick in ChromeOS **Settings → Wallpaper → Custom**. In the browser version, Oninon detects ChromeOS from the browser user agent and downloads a PNG with the same instructions. Chromebook `.deb` files accept both the old and the new package names (`libgtk-3-0t64 | libgtk-3-0`, `libatspi2.0-0t64 | libatspi2.0-0`, `libasound2t64 | libasound2`, `libcups2t64 | libcups2`), so they install on both the Debian 12 environment and the Debian 13 Baguette environment in ChromeOS 147 and newer.
- **Linux:** still wallpapers prefer the tools native to the detected desktop (for example `gsettings` on GNOME/Cinnamon/MATE, `plasma-apply-wallpaperimage` or `qdbus` on KDE Plasma, `xfconf-query` on Xfce, `swaymsg` on Sway, `hyprctl` / `swww` on Hyprland) and fall back to `feh` or `nitrogen`. Desktop detection uses `XDG_CURRENT_DESKTOP`, `DESKTOP_SESSION`, `GDMSESSION` and session variables. Live desktop placement on Linux depends on the desktop/compositor's handling of desktop-type windows; if the live window cannot open, a still wallpaper is set instead.
- The editor blocks new windows, webviews and navigation away from the local app, denies permission requests, and validates PNG data before writing anything to disk.
- Each applied wallpaper is saved as a fresh file under the app's `userData/wallpapers` folder (the newest 4 are kept) to avoid wallpaper caches.

## Project layout

```text
electron/
  main.cjs              Electron main process, IPC, file writes, lifecycle
  preload.cjs           Safe window.oninon bridge
  firstLaunch.cjs       One-time hello message on first launch
  updater.cjs           Forced background auto-update (check, download, silent install, login start)
  live.cjs              Live desktop window controller (macOS/Linux/Windows)
  native/
    still.cjs           Still wallpaper adapters + script builders
    linuxDesktop.cjs    Pure Linux desktop detection and command plans
    windowsLive.cjs     Win32 WorkerW attach / detach via koffi
src/
  data/                 Presets (41 scenes) and palettes
  lib/                  Renderer, backdrop styles, scene validation, PNG export, uploads, IndexedDB, bridge
  state/                Library + toast contexts
  components/           SceneCanvas, Sidebar, Controls, cards, dialogs, Logo
  pages/                Explore, Studio, Library
  styles.css            Complete black-and-white UI theme, scroll reveal and motion
tests/                  Vitest suites for presets, renderer, files, native scripts, live controller, main-process IPC and first launch
build/                  App icons and macOS entitlements
public/                 Web app manifest, service worker and PWA icons
scripts/make-icons.mjs  Icon generator (app icons and public/icons)
scripts/sync-readme.mjs Rewrites the version line and version history in README.md for each release
.github/workflows/      GitHub Actions build for Windows, macOS, Linux and Chromebook installers, README update, and publish of the web version to GitHub Pages
```

## Tests

```bash
npm test          # 92 tests: scenes, renderer, uploads, native scripts, live controller, main-process IPC, first-launch greeting and auto-update
npm run typecheck
npm run build
```

The renderer tests run every preset at multiple sizes and times against a strict fake canvas context that rejects non-finite or out-of-range drawing values. Native script tests verify PowerShell quoting, AppleScript escaping and macOS error messages, and the Linux command plan for every supported desktop family. The main-process suite loads `electron/main.cjs` with a mocked Electron runtime, a temporary user-data folder and a stub `gsettings` command to exercise PNG validation, still and live apply flows, live fallback, export, wallpaper-file pruning, window-close cleanup and the one-time greeting without needing a display server. The renderer suite paints all 41 scenes at four sizes and three times to check every style stays valid.

## Version history

Every release goes up by one patch number: `v1.0.1`, `v1.0.2`, `v1.0.3`, and so on. The release workflow writes the current version line above and the list below on every update.

<!-- changelog:start -->
- **v1.0.4** (2026-12-20)
  - Redesign the 15 still scenes with rolling hills, satin folds and colour aura backdrops
- **v1.0.3** (2026-12-20)
  - Rewrite README with version and changes after every release
- **v1.0.2** (2026-12-20)
  - Skip version files when publishing release installers
- **v1.0.1** (2026-12-20)
  - Add forced background auto-update with login start and blocking update screen
<!-- changelog:end -->

## Privacy

Everything stays on your machine. Uploaded images and saved scenes are stored locally in the `oninon` IndexedDB database inside the app's user-data folder. The only network request the app makes is to GitHub: it reads the latest release and downloads the update file when a newer version exists. There is no telemetry and no account.

## License

MIT — see [LICENSE](LICENSE).
