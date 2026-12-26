# Oninon

Oninon is a wallpaper studio for **Windows 11, macOS, Linux and Chromebook**, built in the spirit of Wallpaper Engine. It ships with 41 scenes painted in code: animated and still, from dunes and peaks to aurora and contour maps. Colours are muted and natural, and every scene gets a paper-like texture, fine grain and a warm print tone so it looks painted, not plastic. Start from a scene or your own image, tune it in the Studio, then set it as a live animated desktop or a crisp still wallpaper.

The app itself is black and white, so the backgrounds are the only colour on screen. Beyond wallpapers, Oninon includes a built-in **PC Optimizer** (performance mode, clean-up and **Fake OLED** for any monitor) and an **Add-ons** page with tweaks for Windows, Linux and macOS such as a transparent taskbar, an auto-hide Dock and faster window animations.

<!-- current-version:start -->
**Current version:** `v1.3.0` · [See what is new in v1.3.0](https://github.com/mixaxachatbot/backround-maker/releases/tag/v1.3.0)
<!-- current-version:end -->

**Follow Oninon:** [GitHub page](https://github.com/mixaxachatbot/backround-maker) · [TikTok page](https://www.tiktok.com/@oninon_app)

![Oninon — Explore](docs/screenshots/explore.webp)

![Oninon — Studio](docs/screenshots/studio.webp)

## Download the app

Installers are built by GitHub Actions on real Windows, macOS and Linux runners and attached to the latest [GitHub Release](https://github.com/mixaxachatbot/backround-maker/releases):

**Which file is Rust?** Look at the file name:

- **Rust test builds** have `-rust` in the name. They are built with Rust (Tauri) and exist only for macOS and Windows today. The app is called **Oninon Rust** and shows `-rust` in the version at the bottom of the sidebar.
- **Not Rust (regular Oninon)** files have no `-rust` in the name. They are built with Electron, and also cover Linux and Chromebook.

- **Windows 11:** `oninon-<version>-win-x64.bat` — double-click it. It unpacks `oninon-<version>-win-x64.rar` (keep both files in the same folder) and starts `oninon.exe`. Releases also keep the `.exe` setup installer so older installed versions can still update. (Not Rust; Electron.)
- **macOS:** `oninon-<version>-mac-arm64.dmg` / `.zip` for Apple Silicon, and `oninon-<version>-mac-x64.dmg` / `.zip` for Intel Macs. (Not Rust; Electron.)
- **Windows 11 (Rust test build):** `oninon-<version>-win-x64-rust-setup.exe` (installer) or `oninon-<version>-win-x64-rust-portable.zip` (extract and run `oninon-rust.exe`).
- **macOS (Rust test build):** `oninon-<version>-mac-arm64-rust.dmg` / `.zip` for Apple Silicon, and `oninon-<version>-mac-x64-rust.dmg` / `.zip` for Intel Macs.
- **Linux:** `oninon-<version>-linux-x86_64.AppImage` (runs on most Linux distros) and `.deb` (amd64, for Ubuntu and Debian).
- **Chromebook:** use the [browser version](https://oninon.freebuff.site) or its [GitHub Pages mirror](https://mixaxachatbot.github.io/backround-maker/) in Chrome (no install needed), or install `oninon-<version>-chromebook-amd64.deb` for Intel and AMD Chromebooks, and `oninon-<version>-chromebook-arm64.deb` for ARM Chromebooks, in the Linux terminal. See [Chromebook](#chromebook).

The Rust test builds can set still and live wallpapers, export PNGs, keep scenes and uploads on your device, sign in, and use Community. They do not auto-update yet. Both Rust builds are unsigned test builds, so macOS and Windows may ask you to allow them the first time.

You can also open the repository's **Actions** tab, run **Build desktop apps** yourself, and download the installers from the run's artifacts.

The first time Oninon starts, it prints a short hello message in the terminal where it was launched and saves a marker file so the message is not repeated.

## Automatic updates

Oninon updates itself. You do not need to open the releases page again after the first install. The Rust test builds do not auto-update yet; these steps apply to the regular Electron (not Rust) builds.

- **At login:** Oninon adds a hidden start-up entry. When the computer turns on or you log in, a hidden Oninon process checks GitHub for a newer release, downloads it and installs it in the background. No window opens and no question is asked.
- **At every normal start:** Oninon opens at once and checks for a newer release in the background. If an update is found, Oninon downloads and unpacks it quietly while you keep using the app. When it is ready, a small note in the sidebar shows a **Restart** button. Without a click, the update installs when you quit Oninon, and the next launch opens the new version.
- **No internet or a busy server:** the sidebar shows a small note with a Retry button, and Oninon tries again by itself after 5 minutes. Oninon stays open and usable the whole time. The check tries the new repository name first, the old repository name second, then the public release page (which is not rate limited and follows the repository rename), so a rename or GitHub API limit never blocks the app. After a normal check Oninon looks again every 6 hours while it stays open.
- **Per platform:**
  - **Windows:** downloads the `.rar` archive, extracts it, replaces the app files and opens the new version. Older versions first update with the `.exe` installer.
  - **macOS:** downloads the `.zip`, replaces the app in its folder, clears the quarantine flag and opens it.
  - **Linux:** replaces the running AppImage, or unpacks the `.deb` into your user data folder and runs it from there. No administrator password is needed.
  - **Chromebook (Linux app):** unpacks the `.deb` for your processor into your user data folder and runs it from there.
  - **Browser version:** has no installer. The service worker loads the newest files from the network when the page starts, so a normal reload gives the newest version.
- **New versions:** every push to `main` gets the next patch version: `v1.0.1`, then `v1.0.2`, then `v1.0.3`, and so on. There is always a newer release for installed apps to find.
- **README:** after every release, the workflow writes the new version number and the list of changes into this README and commits it to `main`. The version line at the top and the [Version history](#version-history) below change on every update.

> **One-time note:** releases before `v1.0.1` do not contain the updater. If you installed `v1.0.0` or older, install `v1.0.1` (or newer) once by hand from the [latest release](https://github.com/mixaxachatbot/backround-maker/releases). After that, every new release installs itself.

## Features

- **41 built-in scenes** — 26 animated and 15 still. Thirteen backdrop styles drawn in code: Dunes, Peaks and lake, Silk ribbons, Colour bloom, Ocean horizon, Aurora sky, Eclipse disc, Contour map, Glass spheres, Swirl fan, Rolling hills, Satin folds and Colour aura, plus the classic Gradient scenes. Every scene has a short, plain name and a one-line description (for example *Purple Hills* or *Blue Glass Balls*). The 15 still scenes use quiet, high-detail designs (soft rolling hills with water, sculpted satin folds, colour auras, contour maps and glass spheres) with tiny grain and gentle light, made to sit on a desktop all day. Filter by category, by Animated / Still, or search by name.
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
- **60 FPS wallpapers** — the live desktop window and the Studio preview render at 60 frames per second. The frame timer allows for small 60 Hz jitter so no second frame is skipped, and the live window backing resolution is capped at 1920 px wide so 4K screens stay smooth. Gallery cards show a cached still preview at once and animate only while they are on screen.
- **Still wallpapers** — apply at Full HD (1920 × 1080), QHD (2560 × 1440) or 4K (3840 × 2160).
- **Downloader and export sheet** — every scene card has a one-click **Download PNG** button. **Export** in the Studio opens a sheet to pick **PNG**, **JPG** or **WebP**, the size (Full HD, QHD or 4K) and, for JPG and WebP, the image quality. Saved files keep the scene name and get the right extension.
- **Motion and polish** — animated hero text, a slow aurora glow, a pointer spotlight and lift on scene cards, pulsing live badges, a glare on primary buttons, page transitions, springy toasts and a small sparkle burst when a wallpaper or export finishes. **Reduce motion** in Settings turns them off.
- **PC Optimizer** — one page for clean-up and speed: **Performance mode** (stops the aurora, shimmer and card motion and pauses music), clear the preview cache, clean temporary files older than one day, and remove old Oninon wallpaper copies and the app cache. Every action shows how much space it freed.
- **Fake OLED** — pick your monitor type (IPS, laptop, VA, TN, Mini-LED, OLED or not sure), open **How to check** for Windows, macOS and Linux steps, then enter the monitor name, resolution and diagonal size. Oninon works out the pixel density and makes a profile with screen dim, edge vignette and a wallpaper contrast, colour and brightness tune. Turn it on to filter Oninon previews and wallpapers; the Electron and Rust desktop apps also add a click-through overlay over the whole screen so every app gets deeper blacks.
- **Add-ons** — small tweaks for every desktop, shown on one page in the app and on the hosted website: **transparent taskbar** (Windows 11, plus End task on the taskbar, transparency effects, dark mode, file extensions and faster window animations), **transparent panel or dock**, auto-hide dock, dark style and faster animations (Linux GNOME/Xfce), and auto-hide Dock, auto-hide menu bar, always-visible scroll bars and faster window animations (macOS). In the desktop app press Apply or Turn off; on the website download the `.reg`, `.sh` or `.command` script and run it. Every add-on can be undone.
- **Settings tab** — account card, default wallpaper mode and size, background music switch, track picker and volume, a 60 FPS note, app version, and a button to replay the introduction.
- **Theme customizer** — pick **Dark**, **Light** or **System** (follows the computer), an accent colour (mono, blue, violet, pink, orange, green or teal), a background tint (neutral, warm or cool) and a Reduce motion switch. The theme is saved with your settings and applied before the first paint.
- **Background music** — five soft tracks generated live with Web Audio (no audio files to download): *Calm Pad*, *Night Rain*, *Soft Piano*, *Warm Sunrise* and *Quiet Space*. Each has its own chords, filter, slow lead line and, for Night Rain, soft rain noise. Pick a track in Settings. It is **off by default** and starts only when you switch it on.
- **Introduction** — a short tour shows on first launch and explains Explore, Studio, Library, Community, Errors and Settings. Replay it any time from Settings.
- **Community wallpapers tab** — scenes shared by other users, with Animated/Still filters, like buttons, and *Open in Studio* to copy a scene and edit it. Share your own scene from the Studio with the **Share** button.
- **Errors tab and Oninon Helper** — send an error report (app version, platform, current page and the latest saved errors are attached for you), see the errors saved on this device, and ask Oninon Helper for steps. Oninon Helper is a built-in assistant: it runs on your device, works offline, reads your recent error log, and gives numbered fixes. It is not a cloud AI and sends nothing anywhere.
- **Local-first** — scenes, uploads and settings are stored in IndexedDB on your computer. No telemetry.

## Account and Community

- **Sign in** — in Settings → Account press *Sign in*. On the hosted web app this opens Oninon's sign-in page (`/signin`) with **Continue with GitHub** as the main button, then **Continue with Google** and **Continue with Freebuff**. GitHub and Google sign you in on their own secure page. Freebuff signs you in with Google, GitHub or Apple on its own secure page. Oninon never sees your password. The sign-in page also links to the Oninon GitHub page and TikTok page. On the web app Oninon stores your name, email and picture in a signed, HTTP-only cookie for 30 days. Signed-in users can also **Download PNG** straight from any Community card.
- **Sign in in the desktop app** — press *Sign in*. Oninon opens the Oninon sign-in page in your normal browser (the same GitHub, Google and Freebuff choices). After you sign in, the browser sends a signed app token back to a short-lived local listener on `127.0.0.1`, and Oninon saves it in its user-data folder (`account-session.json`, private to your user). The app sends it as `Authorization: Bearer <token>` to the hosted worker and keeps you signed in for 90 days. *Sign out* deletes the token. Sign-in also works on the hosted web app; the GitHub Pages copy stays read-only.
- **GitHub and TikTok pages** — Settings → Help & about links to the [Oninon GitHub page](https://github.com/mixaxachatbot/backround-maker) and the [Oninon TikTok page](https://www.tiktok.com/@oninon_app). The sign-in page shows the same two links.
- **Direct Google and GitHub login (site owner):** the Google and GitHub buttons always show on `/signin`. They finish sign-in through the worker when `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` and `GITHUB_CLIENT_ID`/`GITHUB_CLIENT_SECRET` are saved as site secrets, with redirect URLs `https://oninon.freebuff.site/auth/google/callback` and `.../auth/github/callback` (and the same on the preview origin). Without those secrets the button explains what is missing and points back to Continue with Freebuff. No secrets are needed for Sign in with Freebuff. To turn them on:
  1. **Google:** in Google Cloud Console create an OAuth client of type *Web application*. Add `https://oninon.freebuff.site/auth/google/callback` to *Authorized redirect URIs*. Copy the client ID and client secret.
  2. **GitHub:** in GitHub → Settings → Developer settings → OAuth Apps create a new OAuth App. Set *Authorization callback URL* to `https://oninon.freebuff.site/auth/github/callback`. Copy the client ID, then create a client secret.
  3. **Oninon:** open the site in Freebuff → Sites → Secrets (choose the production site) and add `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`. Deploy the site again. Press **Continue with Google** or **Continue with GitHub** on `/signin`.
  4. For the preview site, add the same four secrets to the preview site and add `https://backround-maker-u9pzqx-preview.freebuff.site/auth/google/callback` and `.../auth/github/callback` to the provider settings too.
- **Sharing** — open a scene in the Studio and press **Share** (signed in). Only the scene name, colours, style, effects and setup are shared. Uploaded pictures are never shared. Each user can share up to 10 scenes per hour.
- **Admin and the main page** — the account `miguelbazarny@gmail.com` is an admin. When this account signs in and presses **Share** in the Studio, it can tick **Main page**. That wallpaper then also shows in the **On the main page** section of the Explore page. Admins have no hourly share limit. The email list lives in `ADMIN_EMAILS` in `worker/index.js` and `src/lib/api.ts`.
- **Admin · Accounts** — when an admin signs in and opens Settings, a new **Admin · Accounts** card lists every account that signed in: name, email, country, region, city, time zone, IP address, device type, operating system, browser and the full user-agent text (under *Device details*), first and last seen time, and sign-in count. Location and IP come from the Cloudflare request headers of the last sign-in or app open. The admin can press **Ban** to block an account: a banned account cannot sign in (Google, GitHub or Freebuff), its session is dropped and it cannot share wallpapers. **Unban** lets it back in. Admins cannot ban themselves or another admin. The data lives in the `accounts` table in D1.
- **Import from a URL** — in Library, paste a public link to a PNG, JPG, WebP, AVIF, BMP or GIF picture and press **Import**. The hosted worker fetches the file (`/api/import-image`), so links that block cross-origin reads still work. Imports are limited to 25 MB.
- **From Wallpaper Engine tab** — Library has a **From Wallpaper Engine** tab. Paste a Steam Workshop link or a direct picture link. Oninon reads the title and preview picture (`/api/wallpaper-engine`) and saves the picture as a still image. Steam `.pkg` and scene files cannot be converted.
- **Likes** — each browser can like a scene once; the count is stored on the server.
- **Backend** — the hosted worker lives in `worker/index.js` and runs with a D1 database (`env.DB`) and Sign in with Freebuff (`@freebuff/auth`). It serves `/signin`, `/auth/freebuff/*`, `/auth/desktop/*` (desktop browser handoff), `/auth/google/*`, `/auth/github/*`, `/auth/session`, `/auth/signout`, `/api/community`, `/api/community/like`, `/api/import-image`, `/api/wallpaper-engine`, `/api/errors`, `/api/admin/accounts`, `/api/admin/accounts/ban` and `/api/health`, and creates its tables and four starter scenes on first use. Older account sessions stay valid.

## Platform support

| | Still wallpaper | Live desktop |
| --- | --- | --- |
| **Windows 11** | PowerShell + `SystemParametersInfoW` (fill style) | Borderless window attached to Explorer's `WorkerW` desktop layer, for both classic and Windows 11 24H2+ layouts; Chromium occlusion checks are off so frames keep painting; re-attaches only when Explorer rebuilds the layer |
| **macOS** | `osascript` + System Events (`every desktop`) | Desktop-level window (`type: 'desktop'` in Electron; Rust sets `kCGDesktopWindowLevel - 1` on the main thread, so the live layer sits between the desktop picture and the icons instead of behind the wallpaper) |
| **Linux** | GNOME, KDE Plasma, Xfce, Cinnamon, MATE, LXQt, LXDE, Sway and Hyprland backends, with `feh` / `nitrogen` fallback | Desktop-level window (`type: 'desktop'`) |
| **Chromebook** | ChromeOS owns the wallpaper: Oninon saves a PNG in `Pictures/oninon` inside Linux files, or downloads a PNG in the browser version, then you pick it in **Settings → Wallpaper → Custom** | Not available on ChromeOS; the live scene plays only inside the Oninon editor window or browser tab |

**macOS note:** Oninon Rust 1.2.3 and newer place the live window just above the desktop picture (`kCGDesktopWindowLevel - 1`). Earlier Rust builds placed it behind the wallpaper, so live scenes such as Pink Sunset Grid did not show on Mac.

Live desktop covers the **primary display** and runs while Oninon is open (you can minimize the window). On Windows and Linux, closing the editor stops the live wallpaper and exits; on macOS the live wallpaper continues while the app stays in the dock. If live mode cannot start, the app falls back to setting a still wallpaper and tells you why. Live mode does not change your desktop wallpaper: when you quit, the live layer closes and your own wallpaper is right there again. If you set a still wallpaper from Oninon, Oninon remembers the wallpaper you had before and puts it back when you quit on Windows. If the app finds Oninon's old still frame on the desktop at startup, it restores your wallpaper then.

## Chromebook

You can use Oninon on a Chromebook in two ways. The browser version works on every Chromebook, including school Chromebooks that block Linux. The Linux app starts from the Launcher and saves wallpapers in `Pictures/oninon`.

ChromeOS cannot let apps change the desktop wallpaper. In both versions, Oninon gives you a PNG file, and you pick that file in ChromeOS **Settings → Wallpaper → Custom**.

### Option 1: Use Oninon in Chrome (no install)

1. Open Oninon in Chrome: [mixaxachatbot.github.io/backround-maker](https://mixaxachatbot.github.io/backround-maker/) or [backround-maker-u9pzqx.freebuff.site](https://oninon.freebuff.site). Both links have the same app. If one link is blocked on your network, try the other one. Use a link directly. Do not download an HTML file; many managed Chromebooks block local HTML files.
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
npm run worker:build   # bundle worker/index.js to freebuff-sites-build/worker.js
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
npm run dist:rust:mac   # Rust test build: macOS .app bundle (run on macOS)
npm run dist:rust:win   # Rust test build: Windows NSIS installer (run on Windows)
```

Artifacts are written to `release/`. The **Build desktop apps** GitHub Actions workflow runs these commands on GitHub's Windows, macOS, Linux and ARM64 Linux runners. A `prepare` job first picks the next free patch version above `package.json` (it keeps bumping while a release with that tag already exists) and passes those version files to every build job, so each push to `main` publishes a new tag (`v<version>`) with all installers attached. The bumped version is not pushed back to `main`. App icons are generated from the SVG mark by `npm run icons` into `build/icon.png`, `icon.ico`, `icon.icns` and `icon.svg`.

The same workflow also builds the **Rust test builds** with Tauri: macOS arm64 and x64 `.app` bundles (packed as `.zip` and `.dmg`, signed ad hoc) and a Windows x64 NSIS installer plus a portable `.zip`. `node scripts/sync-rust-version.mjs` copies the release version into `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml` before the Rust build. Rust files carry `-rust` in the name and the app is called **Oninon Rust**.

## Platform notes and permissions

- **Rust test builds (macOS and Windows):** they are unsigned. On macOS, right-click the app and choose **Open** the first time (or use **System Settings → Privacy & Security → Open Anyway**). The first still wallpaper asks for permission to control **System Events**; allow **Oninon Rust** under **System Settings → Privacy & Security → Automation**. On Windows 11, if SmartScreen asks, choose **More info → Run anyway**. The Rust build sets still wallpapers with `osascript` on macOS and PowerShell + `SystemParametersInfoW` on Windows. Live desktop uses a desktop-level window on macOS, and attaches the window to the `WorkerW` desktop layer on Windows (the same Win32 calls as the Electron build). On Windows, the Rust build remembers the wallpaper you had before it sets a still one and puts it back when you quit. The Rust test build does not include the auto-updater, the hidden login start, or Linux and Chromebook build targets.
- **macOS:** the first still wallpaper asks for permission to control **System Events**. Allow Oninon under **System Settings → Privacy & Security → Automation**. The app includes the `NSAppleEventsUsageDescription` message and automation entitlement for packaged builds. If access is denied, the error message points to that settings pane.
- **Windows 11:** still wallpapers are set with the "Fill" style through `SystemParametersInfoW`. Live wallpapers use `koffi` to call Win32 APIs and attach the renderer window to the `WorkerW` layer: it handles the classic top-level WorkerW and the Windows 11 24H2+ child WorkerW under `Progman`, makes the window a fully opaque layered child so DWM composites it behind the icons, and turns off Chromium's native window occlusion check so the animation keeps painting while it sits under the desktop icons. Live mode leaves the desktop wallpaper untouched, so quitting removes the live layer and shows your own wallpaper again; still wallpapers put the original back on quit, and a stuck Oninon wallpaper is repaired at startup. `koffi` is unpacked from the app archive so its native module loads in packaged builds.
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
  lib/                  Renderer, backdrop styles, scene validation, PNG export, uploads, IndexedDB, bridge, music, API client, error log, helper
  state/                Library, toast and account contexts
  lib/theme.ts          Dark/light/system theme, accent colour, tint and reduce motion
  components/           SceneCanvas, Sidebar, Controls, cards, dialogs, Intro tour, Logo
  pages/                Explore, Community, Studio, Library, Errors, Settings
  styles.css            Complete black-and-white UI theme, scroll reveal and motion
tests/                  Vitest suites for presets, renderer, files, native scripts, live controller, main-process IPC, first launch and the error helper
build/                  App icons and macOS entitlements
public/                 Web app manifest, service worker and PWA icons
worker/
  index.js              Hosted worker: sign-in page, auth, community API, error reports, D1 schema
src-tauri/
  Cargo.toml, build.rs, tauri.conf.json, Info.plist, capabilities/, icons/
  src/main.rs, lib.rs  Rust (Tauri) test shell, IPC commands, app lifecycle, sign-in commands
  src/wallpaper.rs     PNG checks, still wallpaper (macOS/Windows), restore own wallpaper on quit
  src/live.rs          Live desktop window controller
  src/macos_live.rs    Desktop-level window on macOS
  src/windows_live.rs  WorkerW attach and re-attach on Windows
  src/auth.rs          Browser sign-in hand-off
public/
  tauri-bridge.js       window.oninon bridge for the Rust test build (inactive in Electron/browser)
scripts/make-icons.mjs  Icon generator (app icons and public/icons)
scripts/sync-rust-version.mjs Copies the release version into src-tauri/
scripts/sync-readme.mjs Rewrites the version line and version history in README.md for each release
scripts/build-worker.mjs Bundles worker/index.js with esbuild for the hosted site
.github/workflows/      GitHub Actions build for Windows, macOS, Linux and Chromebook installers, README update, and publish of the web version to GitHub Pages
```

## Tests

```bash
npm test          # 121 tests: scenes, renderer, uploads, native scripts, live controller, main-process IPC, first-launch greeting, auto-update and the error helper
npm run typecheck
npm run build
```

The renderer tests run every preset at multiple sizes and times against a strict fake canvas context that rejects non-finite or out-of-range drawing values. Native script tests verify PowerShell quoting, AppleScript escaping and macOS error messages, and the Linux command plan for every supported desktop family. The main-process suite loads `electron/main.cjs` with a mocked Electron runtime, a temporary user-data folder and a stub `gsettings` command to exercise PNG validation, still and live apply flows, live fallback, export, wallpaper-file pruning, window-close cleanup and the one-time greeting without needing a display server. The renderer suite paints all 41 scenes at four sizes and three times to check every style stays valid.

## Version history

The release workflow takes the version from `package.json` (next patch number on every push, for example `v1.1.2` or `v1.0.11`) and writes the current version line above and the list below on every update. Each release note has one changelog list and a short status message that always says **Working**. While the release files are still uploading it says: *Until I release vX.Y.Z (soon) stay tuned or when released update Oninon either by downloading or auto updating in the app itself.* When all files are attached it says: *Get vX.Y.Z or auto update in Oninon.*

A new release stays a draft on GitHub while the files are still uploading, so installed apps cannot see it. It is published only after every file is attached and the notes switch to the released text. Oninon only updates to a version whose release note is released (the app ignores a newer version that still says *Until I release ... stay tuned* or has no released text yet, and checks again quietly every 60 seconds until it changes). Updates never block the app: the window opens at once, the download and unpack run in the background, and the update installs on **Restart** or when Oninon quits. A hidden login start checks and installs without opening a window. On Windows the update file is the portable archive (`oninon-<version>-win-x64.rar`). Oninon downloads it, extracts it with `tar.exe`, waits for the app to exit, copies the new files into the app folder and starts `oninon.exe` again. Releases up to `v1.1.8` used the `.exe` setup installer (`/S` silent install), so the `.exe` stays in the release as a fallback for those versions.

<!-- changelog:start -->
- **v1.3.0** (2026-12-26) — **Working**. Get v1.3.0 or auto update in Oninon.
  - Set version to 1.3.0
- **v1.3.6** (2026-12-26) — **Working**. Get v1.3.6 or auto update in Oninon.
  - Release 1.3.6 with a separate .bat installer and Google sign-in logging
  - Fix Windows auto-update with a single setup installer that relaunches the installed app, wait until a release is full...
- **v1.2.4** (2026-12-26) — **Working**. Get v1.2.4 or auto update in Oninon.
  - Add URL importer, Wallpaper Engine tab, featured wallpapers, admin accounts and GitHub-first sign-in
- **v1.2.3** (2026-12-21) — **Working**. Get v1.2.3 or auto update in Oninon.
  - Run macOS release jobs on the Intel runner pool to avoid arm64 queue timeouts
  - Mention PC Optimizer, Fake OLED and Add-ons in the README intro
  - Document the macOS live wallpaper layer fix in README
  - Fix macOS live wallpaper layer, repair sign-in and add Add-ons, PC Optimizer and Fake OLED
- **v1.2.2** (2026-12-20) — **Working**. Get v1.2.2 or auto update in Oninon.
  - Fix macOS live wallpaper crash and add export formats, quick downloads and UI polish
- **v1.2.1** (2026-12-20) — **Working**. Get v1.2.1 or auto update in Oninon.
  - Add labeled Rust (Tauri) test builds for macOS and Windows
  - Make Oninon open at once with background updates and cached previews
- **v1.2.0** (2026-12-20) — **Working**. Get v1.2.0 or auto update in Oninon.
  - Pack the Windows .rar in RAR5 format because WinRAR 7 removed -ma4
  - Ship and auto-update Windows as a portable .rar archive and release 1.2.0
- **v1.1.8** (2026-12-20) — **Working**. Get v1.1.8 or auto update in Oninon.
  - Make sign-in work through Sign in with Freebuff on the hosted site and in the desktop app with a browser handoff token
- **v1.1.7** (2026-12-20) — **Working**. Get v1.1.7 or auto update in Oninon.
  - Keep the live desktop wallpaper animating, deliver its scene without a race, retry the Windows wallpaper layer, resto...
- **v1.1.6** (2026-12-20) — **Working**. Get v1.1.6 or auto update in Oninon.
  - Keep new releases as drafts until every file is attached and wait for released notes before updating, and release 1.1.6
- **v1.1.5** (2026-12-20) — **Working**. Get v1.1.5 or auto update in Oninon.
  - Fix Windows auto-update with a single setup installer that relaunches the installed app, wait until a release is full...
- **v1.1.2** (2026-12-20) — **Working**. Get v1.1.2 or auto update in Oninon.
  - Keep the desktop wallpaper untouched in live mode and restore it on every quit, repairing stuck Oninon wallpapers at ...
- **v1.1.1** (2026-12-20) — **Working**. Get v1.1.1 or auto update in Oninon.
  - Fix Windows live wallpaper, restore wallpaper on quit, add five music tracks, mute scenes with paper texture, use Wor...
- **v1.0.10** (2026-12-20) — **Working**. Get v1.0.10 or auto update in Oninon.
  - Use real Google and GitHub sign-in with a black-and-white Google logo, and report install failures clearly
- **v1.0.9** (2026-12-20) — **Working**. Get v1.0.9 or auto update in Oninon.
  - Add light and dark themes with a theme customizer, and make the updater retry and use fallbacks
- **v1.0.8** (2026-12-20)
  - Give sign-in an Oninon page with Google and GitHub buttons and remove Freebuff wording from the app
- **v1.0.7** (2026-12-20) — **Working**. Get v1.0.7 or auto update in Oninon.
  - Add status message and one changelog list to every release note
- **v1.0.6** (2026-12-20)
  - Give every background a simple, plain name and description
- **v1.0.5** (2026-12-20)
  - Add settings, community, sign-in, error helper, music and 60 FPS fix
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

Uploaded images and saved scenes are stored locally in the `oninon` IndexedDB database inside the app's user-data folder. On the desktop app, the app checks GitHub for releases, and the Community tab and error reports use the hosted Oninon worker at `backround-maker-u9pzqx.freebuff.site`. Nothing is uploaded unless you share a scene, send an error report, or sign in. Uploaded pictures are never shared with the Community. Error reports contain your message, details, app version, platform, page name and recent error text. Oninon Helper runs fully on your device and sends nothing. There is no telemetry.

## License

MIT — see [LICENSE](LICENSE).
