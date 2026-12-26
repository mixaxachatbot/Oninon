/**
 * Add-ons: small desktop tweaks for Windows, Linux and macOS.
 *
 * The desktop apps apply these with `bridge.runAddon` (registry, defaults, gsettings...).
 * Everyone, including the website, can download the same tweak as a script and run it.
 */

export type AddonPlatform = 'win32' | 'darwin' | 'linux';
export type AddonGroup = 'Taskbar & Dock' | 'Look' | 'Speed';

export interface AddonDef {
  id: string;
  title: string;
  blurb: string;
  detail: string;
  platform: AddonPlatform;
  group: AddonGroup;
  onLabel: string;
  offLabel: string;
  /** Short note about requirements or what happens when it is applied. */
  note?: string;
  scriptName: string;
  script: (enable: boolean) => string;
}

export const ADDON_PLATFORMS: { id: AddonPlatform; label: string }[] = [
  { id: 'win32', label: 'Windows' },
  { id: 'linux', label: 'Linux' },
  { id: 'darwin', label: 'macOS' },
];

export function platformName(platform: string): string {
  if (platform === 'win32') return 'Windows';
  if (platform === 'darwin') return 'macOS';
  if (platform === 'linux') return 'Linux';
  return platform || 'Desktop';
}

const WIN_ADVANCED = 'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced';
const WIN_PERSONALIZE = 'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize';
const WIN_SEARCH = 'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Search';
const WIN_METRICS = 'HKEY_CURRENT_USER\\Control Panel\\Desktop\\WindowMetrics';

function regFile(body: string): string {
  return `Windows Registry Editor Version 5.00\r\n\r\n${body.replace(/\n/g, '\r\n')}\r\n`;
}

function dword(value: boolean): string {
  return `dword:${value ? '00000001' : '00000000'}`;
}

function shScript(lines: string[]): string {
  return `#!/bin/sh\n# Oninon add-on. Run it in a terminal: sh ${'<this file>'}\n${lines.join('\n')}\n`;
}

function macScript(lines: string[]): string {
  return `#!/bin/zsh\n# Oninon add-on. Double-click this file in Finder to run it.\n${lines.join('\n')}\n`;
}

export const ADDONS: AddonDef[] = [
  /* ------------------------------ Windows ------------------------------ */
  {
    id: 'win-taskbar-transparent',
    title: 'Transparent taskbar',
    blurb: 'Makes the Windows 11 taskbar fully transparent so your wallpaper shows through.',
    detail:
      'Turns on the hidden UseOLEDTaskbarTransparency setting. Explorer restarts when the desktop app applies it.',
    platform: 'win32',
    group: 'Taskbar & Dock',
    onLabel: 'Turn on',
    offLabel: 'Turn off',
    note: 'Needs Windows 11 22H2 or newer. Saving also works in the downloaded .reg file.',
    scriptName: 'oninon-transparent-taskbar-windows.reg',
    script: (enable) => regFile(`[${WIN_ADVANCED}]\n"UseOLEDTaskbarTransparency"=${dword(enable)}`),
  },
  {
    id: 'win-taskbar-end-task',
    title: 'End task from the taskbar',
    blurb: 'Adds "End task" to the right-click menu of taskbar buttons.',
    detail: 'Lets you close a stuck app straight from the taskbar without Task Manager.',
    platform: 'win32',
    group: 'Taskbar & Dock',
    onLabel: 'Turn on',
    offLabel: 'Turn off',
    note: 'Needs Windows 11. Explorer restarts when the desktop app applies it.',
    scriptName: 'oninon-taskbar-end-task-windows.reg',
    script: (enable) => regFile(`[${WIN_ADVANCED}]\n"TaskbarEndTask"=${dword(enable)}`),
  },
  {
    id: 'win-transparency',
    title: 'Window transparency effects',
    blurb: 'Turns the Windows 11 transparency effects on or off.',
    detail: 'Controls the frosted look on Start, the taskbar, menus and the Action Center.',
    platform: 'win32',
    group: 'Look',
    onLabel: 'Turn on',
    offLabel: 'Turn off',
    scriptName: 'oninon-transparency-effects-windows.reg',
    script: (enable) => regFile(`[${WIN_PERSONALIZE}]\n"EnableTransparency"=${dword(enable)}`),
  },
  {
    id: 'win-dark-mode',
    title: 'Dark mode',
    blurb: 'Switches Windows apps and the taskbar to dark mode.',
    detail: 'Sets both the app theme and the system theme. Open apps again to see the change.',
    platform: 'win32',
    group: 'Look',
    onLabel: 'Turn on',
    offLabel: 'Turn off',
    scriptName: 'oninon-dark-mode-windows.reg',
    script: (enable) =>
      regFile(
        `[${WIN_PERSONALIZE}]\n"AppsUseLightTheme"=${dword(!enable)}\n"SystemUsesLightTheme"=${dword(!enable)}`,
      ),
  },
  {
    id: 'win-show-extensions',
    title: 'Show file extensions',
    blurb: 'Shows .png, .jpg, .exe and other endings in File Explorer.',
    detail: 'Makes it easier to see what a file really is before you open it.',
    platform: 'win32',
    group: 'Look',
    onLabel: 'Show',
    offLabel: 'Hide',
    scriptName: 'oninon-show-file-extensions-windows.reg',
    script: (enable) => regFile(`[${WIN_ADVANCED}]\n"HideFileExt"=${dword(!enable)}`),
  },
  {
    id: 'win-taskbar-left',
    title: 'Taskbar icons on the left',
    blurb: 'Moves the Windows 11 taskbar icons to the left edge, like a classic Windows layout.',
    detail: 'Turn it off to center the icons again, the Windows 11 default.',
    platform: 'win32',
    group: 'Taskbar & Dock',
    onLabel: 'Turn on',
    offLabel: 'Turn off',
    note: 'Needs Windows 11. Explorer restarts when the desktop app applies it.',
    scriptName: 'oninon-taskbar-left-windows.reg',
    script: (enable) => regFile(`[${WIN_ADVANCED}]\n"TaskbarAl"=${dword(!enable)}`),
  },
  {
    id: 'win-search-hide',
    title: 'Hide the search box',
    blurb: 'Hides the wide search box on the taskbar and keeps the search icon only.',
    detail: 'Frees taskbar space for your apps. Press the Windows key and type to search as usual.',
    platform: 'win32',
    group: 'Taskbar & Dock',
    onLabel: 'Turn on',
    offLabel: 'Turn off',
    note: 'Explorer restarts when the desktop app applies it.',
    scriptName: 'oninon-hide-search-box-windows.reg',
    script: (enable) => regFile(`[${WIN_SEARCH}]\n"SearchboxTaskbarMode"=dword:${enable ? '00000001' : '00000002'}`),
  },
  {
    id: 'win-animations',
    title: 'Faster window animations',
    blurb: 'Turns off the minimize and maximize animation on Windows.',
    detail: 'Windows open and close at once, which makes the desktop feel snappier.',
    platform: 'win32',
    group: 'Speed',
    onLabel: 'Turn on',
    offLabel: 'Turn off',
    scriptName: 'oninon-faster-windows-windows.reg',
    script: (enable) => regFile(`[${WIN_METRICS}]\n"MinAnimate"="${enable ? '0' : '1'}"`),
  },

  /* ------------------------------- Linux ------------------------------- */
  {
    id: 'linux-transparent-panel',
    title: 'Transparent panel or dock',
    blurb: 'Makes the desktop panel or dock see-through on Linux.',
    detail:
      'Works on Xfce (panel opacity) and on GNOME with the Dash to Dock extension (dock opacity).',
    platform: 'linux',
    group: 'Taskbar & Dock',
    onLabel: 'Turn on',
    offLabel: 'Turn off',
    note: 'Xfce or GNOME with Dash to Dock. Uses xfconf-query or gsettings.',
    scriptName: 'oninon-transparent-panel-linux.sh',
    script: (enable) =>
      shScript([
        'set -e',
        'if command -v xfconf-query >/dev/null 2>&1 && xfconf-query -c xfce4-panel -l >/dev/null 2>&1; then',
        `  xfconf-query -c xfce4-panel -p /panels/panel-1/background-style -t int -s ${enable ? '1' : '0'} 2>/dev/null || true`,
        `  xfconf-query -c xfce4-panel -p /panels/panel-1/background-opacity -t int -s ${enable ? '55' : '100'} 2>/dev/null || true`,
        'elif command -v gsettings >/dev/null 2>&1 && gsettings list-schemas 2>/dev/null | grep -q org.gnome.shell.extensions.dash-to-dock; then',
        `  gsettings set org.gnome.shell.extensions.dash-to-dock background-opacity ${enable ? '0.45' : '1.0'}`,
        'else',
        '  echo "No supported panel found. Works with Xfce or GNOME with Dash to Dock." >&2',
        '  exit 3',
        'fi',
      ]),
  },
  {
    id: 'linux-autohide-dock',
    title: 'Auto-hide the dock',
    blurb: 'Makes the GNOME dock slide away until the pointer touches the screen edge.',
    detail: 'Uses the Dash to Dock extension settings. Gives your wallpaper the full screen.',
    platform: 'linux',
    group: 'Taskbar & Dock',
    onLabel: 'Turn on',
    offLabel: 'Turn off',
    note: 'Needs GNOME with the Dash to Dock extension.',
    scriptName: 'oninon-autohide-dock-linux.sh',
    script: (enable) =>
      shScript([
        'set -e',
        'if ! (command -v gsettings >/dev/null 2>&1 && gsettings list-schemas 2>/dev/null | grep -q org.gnome.shell.extensions.dash-to-dock); then',
        '  echo "Dash to Dock is not installed." >&2',
        '  exit 3',
        'fi',
        `gsettings set org.gnome.shell.extensions.dash-to-dock autohide ${enable ? 'true' : 'false'}`,
        `gsettings set org.gnome.shell.extensions.dash-to-dock dock-fixed ${enable ? 'false' : 'true'}`,
      ]),
  },
  {
    id: 'linux-dark-style',
    title: 'Dark style',
    blurb: 'Switches GNOME apps and windows to the dark colour scheme.',
    detail: 'Uses the standard GNOME dark style preference. Every modern GNOME app follows it.',
    platform: 'linux',
    group: 'Look',
    onLabel: 'Turn on',
    offLabel: 'Turn off',
    scriptName: 'oninon-dark-style-linux.sh',
    script: (enable) =>
      shScript([
        'set -e',
        'if ! command -v gsettings >/dev/null 2>&1; then echo "gsettings is not available." >&2; exit 3; fi',
        `gsettings set org.gnome.desktop.interface color-scheme "${enable ? 'prefer-dark' : 'default'}"`,
      ]),
  },
  {
    id: 'linux-animations',
    title: 'Faster GNOME animations',
    blurb: 'Turns off the shell and window animations on GNOME for a quicker feel.',
    detail: 'Windows and the overview open at once. Useful on older laptops and virtual machines.',
    platform: 'linux',
    group: 'Speed',
    onLabel: 'Turn on',
    offLabel: 'Turn off',
    scriptName: 'oninon-faster-animations-linux.sh',
    script: (enable) =>
      shScript([
        'set -e',
        'if ! command -v gsettings >/dev/null 2>&1; then echo "gsettings is not available." >&2; exit 3; fi',
        `gsettings set org.gnome.desktop.interface enable-animations ${enable ? 'false' : 'true'}`,
      ]),
  },

  /* ------------------------------- macOS ------------------------------- */
  {
    id: 'mac-dock-autohide',
    title: 'Auto-hide the Dock',
    blurb: 'The Dock hides until you move the pointer to the bottom edge of the screen.',
    detail: 'The macOS match for a transparent taskbar: nothing covers your wallpaper while you work.',
    platform: 'darwin',
    group: 'Taskbar & Dock',
    onLabel: 'Turn on',
    offLabel: 'Turn off',
    scriptName: 'oninon-autohide-dock-macos.command',
    script: (enable) =>
      macScript([
        `defaults write com.apple.dock autohide -bool ${enable ? 'true' : 'false'}`,
        'killall Dock',
        `echo "${enable ? 'Done. The Dock now hides until you move the pointer to the bottom edge.' : 'Done. The Dock is always visible again.'}"`,
      ]),
  },
  {
    id: 'mac-menubar-autohide',
    title: 'Auto-hide the menu bar',
    blurb: 'The menu bar hides until you move the pointer to the top edge.',
    detail: 'Gives full-screen apps and wallpapers the whole display, edge to edge.',
    platform: 'darwin',
    group: 'Taskbar & Dock',
    onLabel: 'Turn on',
    offLabel: 'Turn off',
    scriptName: 'oninon-autohide-menubar-macos.command',
    script: (enable) =>
      macScript([
        `defaults write NSGlobalDomain _HIHideMenuBar -bool ${enable ? 'true' : 'false'}`,
        'killall SystemUIServer',
        `echo "${enable ? 'Done. The menu bar now hides until you move the pointer to the top edge.' : 'Done. The menu bar is always visible again.'}"`,
      ]),
  },
  {
    id: 'mac-always-show-scrollbars',
    title: 'Always show scroll bars',
    blurb: 'Keeps the scroll bars visible in Finder, browsers and other apps on macOS.',
    detail: 'You can always see where you are on a page and drag the bar with the mouse.',
    platform: 'darwin',
    group: 'Look',
    onLabel: 'Turn on',
    offLabel: 'Turn off',
    scriptName: 'oninon-always-show-scrollbars-macos.command',
    script: (enable) =>
      macScript([
        `defaults write NSGlobalDomain AppleShowScrollBars -string "${enable ? 'Always' : 'Automatic'}"`,
        `echo "${enable ? 'Done. Scroll bars stay visible in apps.' : 'Done. Scroll bars show only while you scroll.'}"`,
      ]),
  },
  {
    id: 'mac-faster-windows',
    title: 'Faster window animations',
    blurb: 'Turns off the macOS open and close window zoom animation.',
    detail: 'Windows and dialogs appear at once. Makes an older MacBook feel quicker.',
    platform: 'darwin',
    group: 'Speed',
    onLabel: 'Turn on',
    offLabel: 'Turn off',
    scriptName: 'oninon-faster-windows-macos.command',
    script: (enable) =>
      macScript([
        `defaults write NSGlobalDomain NSAutomaticWindowAnimationsEnabled -bool ${enable ? 'false' : 'true'}`,
        `echo "${enable ? 'Done. Window open and close animations are off.' : 'Done. Window animations are on again.'}"`,
      ]),
  },
];

/**
 * Windows accent colour (taskbar, Start and window borders).
 * `hex` is #rrggbb. Windows stores the DWM colour as ABGR with full alpha.
 */
export function accentColorRegFile(hex: string): string {
  const clean = hex.replace('#', '').toLowerCase();
  const r = clean.slice(0, 2);
  const g = clean.slice(2, 4);
  const b = clean.slice(4, 6);
  const abgr = `ff${b}${g}${r}`;
  return regFile(
    `[HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\DWM]\n"ColorPrevalence"=dword:00000001\n"AccentColor"=dword:${abgr}\n"ColorizationColor"=dword:c4${abgr.slice(2)}\n\n[${WIN_PERSONALIZE}]\n"ColorPrevalence"=dword:00000001`,
  );
}

export function addonsForPlatform(platform: string): AddonDef[] {
  return ADDONS.filter((addon) => addon.platform === platform);
}

/** The ids the Electron and Rust back ends accept. */
export function addonIds(): string[] {
  return ADDONS.map((addon) => addon.id);
}

/** Trigger a browser download for an add-on script. Works on the website and in both apps. */
export function downloadAddonScript(addon: AddonDef, enable: boolean): void {
  const text = addon.script(enable);
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = addon.scriptName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
