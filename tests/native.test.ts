import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const still = require('../electron/native/still.cjs');
const linux = require('../electron/native/linuxDesktop.cjs');
const windowsWallpaper = require('../electron/native/windowsWallpaper.cjs');

const hasFrom = (names: string[]) => (name: string) => names.includes(name);
const filePath = '/tmp/my wall.png';
const fileUri = pathToFileURL(filePath).href;

describe('Windows still wallpaper script', () => {
  it('uses SystemParametersInfoW with fill style and a safe literal path', () => {
    const script: string = still.buildWindowsScript("C:\\Users\\O'Brien\\Pictures\\wall.png");
    expect(script).toContain("$wallpaper = 'C:\\Users\\O''Brien\\Pictures\\wall.png'");
    expect(script).toContain("Set-ItemProperty -Path $desktopKey -Name 'WallpaperStyle' -Value '10'");
    expect(script).toContain("Set-ItemProperty -Path $desktopKey -Name 'TileWallpaper' -Value '0'");
    expect(script).toContain('public static class OninonNativeWallpaper');
    expect(script).toContain('SystemParametersInfo(20, 0, $wallpaper, 3)');
    expect(script).toContain('throw "SystemParametersInfo failed with Windows error $code."');
    expect(script).toContain("$ErrorActionPreference = 'Stop'");
    expect(script).toContain('\r\n');
    const open = script.indexOf("Add-Type -TypeDefinition @'");
    const close = script.lastIndexOf("\r\n'@");
    expect(open).toBeGreaterThan(0);
    expect(close).toBeGreaterThan(open);
    expect(script.slice(close + 2, close + 4)).toBe("'@");
  });

  it('does not expand $ inside single-quoted PowerShell paths', () => {
    const script: string = still.buildWindowsScript('C:\\wallpapers\\$env:TEMP\\`x`.png');
    expect(script).toContain("$wallpaper = 'C:\\wallpapers\\$env:TEMP\\`x`.png'");
    expect(script).not.toContain('$(SystemRoot)');
  });

  it('escapes single quotes by doubling them', () => {
    expect(still.escapePowerShellSingle("a'b''c")).toBe("a''b''''c");
    expect(still.escapePowerShellSingle('plain')).toBe('plain');
    expect(still.escapePowerShellSingle("'")).toBe("''");
  });
});

describe('macOS still wallpaper script', () => {
  it('sets every desktop picture through System Events', () => {
    const script: string = still.buildMacScript('/Users/me/Wallpapers/aurora 1.png');
    expect(script).toContain('tell application "System Events"');
    expect(script).toContain('  tell every desktop');
    expect(script).toContain('    set picture to "/Users/me/Wallpapers/aurora 1.png"');
    expect(script.split('\n')).toHaveLength(6);
  });

  it('escapes quotes, backslashes and newlines in AppleScript strings', () => {
    const tricky = '/tmp/my "wall"\\path\nsecond line\rthird.png';
    expect(still.escapeAppleScript(tricky)).toBe('/tmp/my \\"wall\\"\\\\path second line third.png');
    const script: string = still.buildMacScript(tricky);
    expect(script).toContain('set picture to "/tmp/my \\"wall\\"\\\\path second line third.png"');
    // The injected path must stay on a single AppleScript line.
    const pictureLine = script.split('\n').find((line: string) => line.includes('set picture to'));
    expect(pictureLine).toBeDefined();
    expect(pictureLine?.endsWith('.png"')).toBe(true);
  });

  it('explains the common macOS permission errors', () => {
    const denied: string = still.explainMacError(
      'execution error: Not authorized to send Apple events to System Events. (-1743)',
    );
    expect(denied).toContain('System Settings');
    expect(denied).toContain('Privacy & Security');
    expect(denied).toContain('Automation');
    expect(denied).toContain('System Events');
    expect(still.explainMacError('assistive access is not allowed')).toContain('Automation');
    expect(still.explainMacError('Application isn’t running. (-600)')).toContain('not responding');
    const generic: string = still.explainMacError('execution error: something odd happened\nsecond line');
    expect(generic).toContain('macOS could not set the wallpaper.');
    expect(generic).toContain('something odd happened second line');
    expect(still.explainMacError('')).toBe('macOS could not set the wallpaper.');
  });
});

describe('firstLine helper', () => {
  it('joins non-empty lines and truncates long output', () => {
    expect(still.firstLine('  one \n\n two \r\n three ')).toBe('one two three');
    expect(still.firstLine(undefined)).toBe('');
    expect(still.firstLine('x'.repeat(50), 10)).toHaveLength(10);
    expect(still.firstLine('x'.repeat(50), 10).endsWith('…')).toBe(true);
    expect(still.firstLine('short', 10)).toBe('short');
  });
});

describe('Linux desktop detection', () => {
  it('maps desktop environment variables to a family', () => {
    expect(linux.detectDesktopFamily({ XDG_CURRENT_DESKTOP: 'ubuntu:GNOME' })).toBe('gnome');
    expect(linux.detectDesktopFamily({ DESKTOP_SESSION: 'plasma' })).toBe('kde');
    expect(linux.detectDesktopFamily({ KDE_FULL_SESSION: 'true' })).toBe('kde');
    expect(linux.detectDesktopFamily({ XDG_CURRENT_DESKTOP: 'X-Cinnamon' })).toBe('cinnamon');
    expect(linux.detectDesktopFamily({ XDG_CURRENT_DESKTOP: 'MATE' })).toBe('mate');
    expect(linux.detectDesktopFamily({ DESKTOP_SESSION: 'mate-panel' })).toBe('mate');
    expect(linux.detectDesktopFamily({ XDG_CURRENT_DESKTOP: 'XFCE' })).toBe('xfce');
    expect(linux.detectDesktopFamily({ XDG_CURRENT_DESKTOP: 'LXQt' })).toBe('lxqt');
    expect(linux.detectDesktopFamily({ XDG_CURRENT_DESKTOP: 'LXDE' })).toBe('lxde');
    expect(linux.detectDesktopFamily({ DESKTOP_SESSION: 'i3' })).toBe('unknown');
    expect(linux.detectDesktopFamily({})).toBe('unknown');
  });

  it('recognises Sway and Hyprland sessions', () => {
    expect(linux.detectDesktopFamily({ XDG_CURRENT_DESKTOP: 'sway' })).toBe('sway');
    expect(linux.detectDesktopFamily({ SWAYSOCK: '/run/user/1000/sway-ipc.sock' })).toBe('sway');
    expect(linux.detectDesktopFamily({ HYPRLAND_INSTANCE_SIGNATURE: 'abc123' })).toBe('hyprland');
  });

  it('builds a lowercase combined desktop string', () => {
    expect(linux.desktopString({ XDG_CURRENT_DESKTOP: 'KDE', DESKTOP_SESSION: 'plasma' })).toBe(
      'kde plasma',
    );
    expect(linux.desktopString({ XDG_CURRENT_DESKTOP: 'GNOME', KDE_FULL_SESSION: 'false' })).toBe(
      'gnome',
    );
    expect(linux.desktopString({})).toBe('');
  });
});

describe('ChromeOS Linux container', () => {
  it('detects Crostini from its marker files, environment and hostname', () => {
    expect(
      still.detectChromeOS({}, (file: string) => file === '/dev/.cros_milestone', 'penguin'),
    ).toBe(true);
    expect(
      still.detectChromeOS({}, (file: string) => file === '/opt/google/cros-containers', 'linux'),
    ).toBe(true);
    expect(still.detectChromeOS({ CHROMEOS_RELEASE_NAME: 'Chrome OS' }, () => false, 'crostini')).toBe(
      true,
    );
    expect(still.detectChromeOS({}, () => false, 'penguin')).toBe(true);
    expect(still.detectChromeOS({}, () => false, 'my-laptop')).toBe(false);
  });
});

describe('Linux wallpaper plans', () => {
  it('prefers gsettings on GNOME with an encoded file URI', () => {
    const plan = linux.buildLinuxPlan({
      env: { XDG_CURRENT_DESKTOP: 'ubuntu:GNOME' },
      hasCommand: hasFrom(['gsettings', 'feh', 'nitrogen']),
      filePath,
      fileUri,
    });
    expect(plan.family).toBe('gnome');
    expect(plan.candidates.map((c: { id: string }) => c.id)).toEqual([
      'gnome-gsettings',
      'feh',
      'nitrogen',
    ]);
    const first = plan.candidates[0];
    expect(first.commands[0]).toEqual({
      cmd: 'gsettings',
      args: ['set', 'org.gnome.desktop.background', 'picture-uri', 'file:///tmp/my%20wall.png'],
      optional: false,
    });
    expect(first.commands[1].args).toEqual([
      'set',
      'org.gnome.desktop.background',
      'picture-uri-dark',
      'file:///tmp/my%20wall.png',
    ]);
    expect(first.commands[1].optional).toBe(true);
    expect(first.commands[2].args).toEqual(['set', 'org.gnome.desktop.background', 'picture-options', 'zoom']);
    expect(first.commands[3].args).toEqual([
      'set',
      'org.gnome.desktop.screensaver',
      'picture-uri',
      'file:///tmp/my%20wall.png',
    ]);
  });

  it('uses the Cinnamon and MATE schemas on those desktops', () => {
    const all = hasFrom(['gsettings', 'feh', 'nitrogen']);
    const cinnamon = linux.buildLinuxPlan({
      env: { XDG_CURRENT_DESKTOP: 'X-Cinnamon' },
      hasCommand: all,
      filePath,
      fileUri,
    });
    expect(cinnamon.family).toBe('cinnamon');
    expect(cinnamon.candidates[0].id).toBe('cinnamon-gsettings');
    expect(cinnamon.candidates[0].commands[0].args).toEqual([
      'set',
      'org.cinnamon.desktop.background',
      'picture-uri',
      fileUri,
    ]);
    expect(cinnamon.candidates[0].commands[0].args[3]).toContain('%20');

    const mate = linux.buildLinuxPlan({
      env: { XDG_CURRENT_DESKTOP: 'MATE' },
      hasCommand: all,
      filePath,
      fileUri,
    });
    expect(mate.family).toBe('mate');
    expect(mate.candidates[0].id).toBe('mate-gsettings');
    expect(mate.candidates[0].commands[0].args).toEqual([
      'set',
      'org.mate.background',
      'picture-filename',
      filePath,
    ]);
  });

  it('uses Plasma tools first on KDE and does not fall through to GNOME settings', () => {
    const plan = linux.buildLinuxPlan({
      env: { XDG_CURRENT_DESKTOP: 'KDE' },
      hasCommand: hasFrom(['plasma-apply-wallpaperimage', 'qdbus6', 'qdbus', 'gsettings', 'feh']),
      filePath,
      fileUri,
    });
    expect(plan.family).toBe('kde');
    expect(plan.candidates.map((c: { id: string }) => c.id)).toEqual([
      'kde-plasma-apply',
      'kde-qdbus',
      'feh',
    ]);
    expect(plan.candidates[0].commands[0]).toEqual({
      cmd: 'plasma-apply-wallpaperimage',
      args: [filePath],
    });
    expect(plan.candidates[1].commands[0].cmd).toBe('qdbus6');
    expect(plan.candidates[1].commands[0].args.slice(0, 3)).toEqual([
      'org.kde.plasmashell',
      '/PlasmaShell',
      'org.kde.PlasmaShell.evaluateScript',
    ]);
    expect(plan.candidates[1].commands[0].args[3]).toContain('d.wallpaperPlugin = "org.kde.image";');
    expect(plan.candidates.some((c: { id: string }) => c.id === 'gnome-gsettings')).toBe(false);

    const limited = linux.buildLinuxPlan({
      env: { DESKTOP_SESSION: 'plasma' },
      hasCommand: hasFrom(['gsettings', 'feh']),
      filePath,
      fileUri,
    });
    expect(limited.candidates.map((c: { id: string }) => c.id)).toEqual(['feh']);
  });

  it('uses older qdbus names when qdbus6 is not installed', () => {
    const plan = linux.buildLinuxPlan({
      env: { XDG_CURRENT_DESKTOP: 'KDE' },
      hasCommand: hasFrom(['qdbus-qt5']),
      filePath,
      fileUri,
    });
    expect(plan.candidates).toHaveLength(1);
    expect(plan.candidates[0].id).toBe('kde-qdbus');
    expect(plan.candidates[0].commands[0].cmd).toBe('qdbus-qt5');
  });

  it('builds a safely escaped Plasma script', () => {
    const script: string = linux.buildKdeScript('file:///tmp/a"b\\c\nd.png');
    expect(script).toContain('d.writeConfig("Image", "file:///tmp/a\\"b\\\\cd.png");');
    expect(script).not.toContain('\n');
    expect(script).toContain('d.currentConfigGroup = ["Wallpaper", "org.kde.image", "General"];');
  });

  it('uses xfconf-query on Xfce and falls back to feh or nitrogen', () => {
    const plan = linux.buildLinuxPlan({
      env: { XDG_CURRENT_DESKTOP: 'XFCE' },
      hasCommand: hasFrom(['xfconf-query', 'feh', 'nitrogen', 'gsettings']),
      filePath,
      fileUri,
    });
    expect(plan.family).toBe('xfce');
    expect(plan.candidates.map((c: { id: string }) => c.id)).toEqual([
      'xfce4-desktop',
      'feh',
      'nitrogen',
    ]);
    expect(plan.candidates[0]).toMatchObject({ custom: 'xfce', label: 'Xfce', filePath });
    expect(plan.candidates[1].commands[0]).toEqual({ cmd: 'feh', args: ['--bg-fill', filePath] });
    expect(plan.candidates[2].commands[0]).toEqual({
      cmd: 'nitrogen',
      args: ['--set-zoom-fill', '--save', filePath],
    });
  });

  it('supports LXQt and LXDE file managers', () => {
    const lxqt = linux.buildLinuxPlan({
      env: { XDG_CURRENT_DESKTOP: 'LXQt' },
      hasCommand: hasFrom(['pcmanfm-qt', 'feh']),
      filePath,
      fileUri,
    });
    expect(lxqt.family).toBe('lxqt');
    expect(lxqt.candidates.map((c: { id: string }) => c.id)).toEqual(['lxqt-pcmanfm', 'feh']);
    expect(lxqt.candidates[0].commands[0].args).toEqual([
      `--set-wallpaper=${filePath}`,
      '--wallpaper-mode=fit',
    ]);

    const lxde = linux.buildLinuxPlan({
      env: { XDG_CURRENT_DESKTOP: 'LXDE' },
      hasCommand: hasFrom(['pcmanfm', 'nitrogen']),
      filePath,
      fileUri,
    });
    expect(lxde.family).toBe('lxde');
    expect(lxde.candidates.map((c: { id: string }) => c.id)).toEqual(['lxde-pcmanfm', 'nitrogen']);
    expect(lxde.candidates[0].commands[0].args).toEqual([
      `--set-wallpaper=${filePath}`,
      '--wallpaper-mode=crop',
    ]);
  });

  it('uses swaymsg on Sway and hyprpaper or swww on Hyprland', () => {
    const sway = linux.buildLinuxPlan({
      env: { XDG_CURRENT_DESKTOP: 'sway' },
      hasCommand: hasFrom(['swaymsg', 'feh', 'gsettings']),
      filePath,
      fileUri,
    });
    expect(sway.family).toBe('sway');
    expect(sway.candidates.map((c: { id: string }) => c.id)).toEqual(['sway', 'feh']);
    expect(sway.candidates[0].commands[0]).toEqual({
      cmd: 'swaymsg',
      args: ['output', '*', 'bg', filePath, 'fill'],
    });

    const hypr = linux.buildLinuxPlan({
      env: { HYPRLAND_INSTANCE_SIGNATURE: 'sig-1' },
      hasCommand: hasFrom(['hyprctl', 'swww', 'feh']),
      filePath,
      fileUri,
    });
    expect(hypr.family).toBe('hyprland');
    expect(hypr.candidates.map((c: { id: string }) => c.id)).toEqual(['hyprpaper', 'swww', 'feh']);
    expect(hypr.candidates[0].commands[0]).toEqual({
      cmd: 'hyprctl',
      args: ['hyprpaper', 'wallpaper', `,${filePath}`],
    });
    expect(hypr.candidates[1].commands[0]).toEqual({ cmd: 'swww', args: ['img', filePath] });
  });

  it('falls back to X11 helpers first on an unknown desktop', () => {
    const plan = linux.buildLinuxPlan({
      env: { XDG_CURRENT_DESKTOP: 'i3' },
      hasCommand: hasFrom(['feh', 'nitrogen', 'gsettings', 'qdbus', 'xfconf-query']),
      filePath,
      fileUri,
    });
    expect(plan.family).toBe('unknown');
    expect(plan.candidates.map((c: { id: string }) => c.id)).toEqual([
      'feh',
      'nitrogen',
      'xfce4-desktop',
      'gnome-gsettings',
      'cinnamon-gsettings',
      'kde-qdbus',
    ]);
  });

  it('returns no candidates when no tools exist', () => {
    const plan = linux.buildLinuxPlan({
      env: { XDG_CURRENT_DESKTOP: 'GNOME' },
      hasCommand: () => false,
      filePath,
      fileUri,
    });
    expect(plan.candidates).toEqual([]);

    const missingHasCommand = linux.buildLinuxPlan({ env: {}, filePath, fileUri });
    expect(missingHasCommand.candidates).toEqual([]);
    expect(missingHasCommand.family).toBe('unknown');
  });
});

describe('Windows wallpaper restore selection', () => {
  const regOutput =
    'HKEY_CURRENT_USER\\Control Panel\\Desktop\r\n    WallPaper    REG_EXPAND_SZ    %APPDATA%\\Microsoft\\Windows\\Themes\\TranscodedWallpaper\r\n\r\n';
  const historyOutput = [
    'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Wallpapers',
    '    BackgroundHistoryPath0    REG_SZ    C:\\Users\\me\\AppData\\Roaming\\oninon\\wallpapers\\wallpaper-1.png',
    '    BackgroundHistoryPath1    REG_SZ    C:\\Users\\me\\Pictures\\my wallpaper.jpg',
    '    BackgroundHistoryPath2    REG_SZ    %USERPROFILE%\\Pictures\\older.png',
    '',
  ].join('\r\n');

  it('reads the wallpaper path and expands environment variables', () => {
    expect(windowsWallpaper.parseRegWallpaper(regOutput, { APPDATA: 'C:\\Users\\me\\AppData\\Roaming' })).toBe(
      'C:\\Users\\me\\AppData\\Roaming\\Microsoft\\Windows\\Themes\\TranscodedWallpaper',
    );
    expect(windowsWallpaper.parseRegWallpaper('nothing here')).toBe('');
  });

  it('reads wallpaper history from newest to oldest and expands variables', () => {
    const history: string[] = windowsWallpaper.parseRegHistory(historyOutput, {
      USERPROFILE: 'C:\\Users\\me',
    });
    expect(history).toEqual([
      'C:\\Users\\me\\AppData\\Roaming\\oninon\\wallpapers\\wallpaper-1.png',
      'C:\\Users\\me\\Pictures\\my wallpaper.jpg',
      'C:\\Users\\me\\Pictures\\older.png',
    ]);
    expect(windowsWallpaper.parseRegHistory('')).toEqual([]);
  });

  it('leaves the user wallpaper alone when it is still the current one', () => {
    const picked: string = windowsWallpaper.pickWallpaper({
      current: 'C:\\Users\\me\\Pictures\\my wallpaper.jpg',
      saved: 'C:\\Users\\me\\Pictures\\old.jpg',
      fallback: 'C:\\Windows\\Web\\Wallpaper\\Windows\\img0.jpg',
      wallpapersDir: 'C:\\Users\\me\\AppData\\Roaming\\oninon\\wallpapers',
      exists: () => true,
    });
    expect(picked).toBe('C:\\Users\\me\\Pictures\\my wallpaper.jpg');
  });

  it('restores the saved original when Oninon still image is on the desktop', () => {
    const oninonImage = 'C:\\Users\\me\\AppData\\Roaming\\oninon\\wallpapers\\wallpaper-9.png';
    const picked: string = windowsWallpaper.pickWallpaper({
      current: oninonImage,
      saved: 'C:\\Users\\me\\Pictures\\saved.jpg',
      history: ['C:\\Users\\me\\Pictures\\history.jpg'],
      fallback: 'C:\\Windows\\Web\\Wallpaper\\Windows\\img0.jpg',
      wallpapersDir: 'C:\\Users\\me\\AppData\\Roaming\\oninon\\wallpapers',
      exists: () => true,
    });
    expect(picked).toBe('C:\\Users\\me\\Pictures\\saved.jpg');
  });

  it('recovers the user wallpaper from Windows history when nothing was saved', () => {
    const oninonImage = 'C:\\Users\\me\\AppData\\Roaming\\oninon\\wallpapers\\wallpaper-9.png';
    const picked: string = windowsWallpaper.pickWallpaper({
      current: oninonImage,
      saved: '',
      history: [oninonImage, 'C:\\Users\\me\\Pictures\\history.jpg'],
      fallback: 'C:\\Windows\\Web\\Wallpaper\\Windows\\img0.jpg',
      wallpapersDir: 'C:\\Users\\me\\AppData\\Roaming\\oninon\\wallpapers',
      exists: () => true,
    });
    expect(picked).toBe('C:\\Users\\me\\Pictures\\history.jpg');
  });

  it('uses the Windows default when no usable wallpaper is found', () => {
    const picked: string = windowsWallpaper.pickWallpaper({
      current: 'C:\\missing\\wall.png',
      saved: 'C:\\missing\\old.png',
      history: [],
      fallback: 'C:\\Windows\\Web\\Wallpaper\\Windows\\img0.jpg',
      wallpapersDir: 'C:\\Users\\me\\AppData\\Roaming\\oninon\\wallpapers',
      exists: (file: string) => file.endsWith('img0.jpg'),
    });
    expect(picked).toBe('C:\\Windows\\Web\\Wallpaper\\Windows\\img0.jpg');
    expect(
      windowsWallpaper.pickWallpaper({
        current: '',
        fallback: '',
        wallpapersDir: 'C:\\Users\\me\\AppData\\Roaming\\oninon\\wallpapers',
        exists: () => false,
      }),
    ).toBe('');
  });
});
