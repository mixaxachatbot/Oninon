'use strict';

/**
 * Pure helper that builds an ordered list of wallpaper-setting strategies for a Linux desktop.
 * Nothing here executes commands. `hasCommand` is injected so tests can describe any machine.
 */

function desktopString(env) {
  return [
    env.XDG_CURRENT_DESKTOP,
    env.DESKTOP_SESSION,
    env.GDMSESSION,
    env.KDE_FULL_SESSION === 'true' ? 'kde' : '',
    env.SWAY_PID !== undefined || env.SWAYSOCK ? 'sway' : '',
    env.HYPRLAND_INSTANCE_SIGNATURE ? 'hyprland' : '',
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function detectDesktopFamily(env = {}) {
  const desktop = desktopString(env);
  if (/kde|plasma/.test(desktop)) return 'kde';
  if (/cinnamon/.test(desktop)) return 'cinnamon';
  if (/\bmate\b|mate-panel/.test(desktop)) return 'mate';
  if (/xfce|xfce4/.test(desktop)) return 'xfce';
  if (/lxqt/.test(desktop)) return 'lxqt';
  if (/lxde|lxde-qt/.test(desktop)) return 'lxde';
  if (/gnome|ubuntu|unity|budgie|pantheon|\bpop\b/.test(desktop)) return 'gnome';
  if (/hyprland/.test(desktop)) return 'hyprland';
  if (/sway/.test(desktop)) return 'sway';
  return 'unknown';
}

function gsettingsCommands(schema, commands, uri) {
  return commands.map(([key, value, optional]) => ({
    cmd: 'gsettings',
    args: ['set', schema, key, value === '$URI' ? uri : value],
    optional: Boolean(optional),
  }));
}

function buildKdeScript(fileUri) {
  const safe = String(fileUri)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/[\r\n]/g, '');
  return (
    'var ds = desktops(); ' +
    'for (var i = 0; i < ds.length; i++) { ' +
    'var d = ds[i]; ' +
    'd.wallpaperPlugin = "org.kde.image"; ' +
    'd.currentConfigGroup = ["Wallpaper", "org.kde.image", "General"]; ' +
    `d.writeConfig("Image", "${safe}"); ` +
    '}'
  );
}

/**
 * @param {object} options
 * @param {NodeJS.ProcessEnv} options.env
 * @param {(name: string) => boolean} options.hasCommand
 * @param {string} options.filePath
 * @param {string} options.fileUri
 */
function buildLinuxPlan({ env = {}, hasCommand, filePath, fileUri }) {
  const has = typeof hasCommand === 'function' ? hasCommand : () => false;
  const family = detectDesktopFamily(env);
  const candidates = [];
  const seen = new Set();

  const add = (candidate) => {
    if (!candidate || seen.has(candidate.id)) return;
    seen.add(candidate.id);
    candidates.push(candidate);
  };

  const addFeh = () => {
    if (has('feh')) {
      add({
        id: 'feh',
        label: 'feh',
        commands: [{ cmd: 'feh', args: ['--bg-fill', filePath] }],
      });
    }
  };

  const addNitrogen = () => {
    if (has('nitrogen')) {
      add({
        id: 'nitrogen',
        label: 'nitrogen',
        commands: [{ cmd: 'nitrogen', args: ['--set-zoom-fill', '--save', filePath] }],
      });
    }
  };

  const addXfce = () => {
    if (has('xfconf-query')) {
      add({ id: 'xfce4-desktop', label: 'Xfce', custom: 'xfce', filePath });
    }
  };

  const addGnome = () => {
    if (!has('gsettings')) return;
    add({
      id: 'gnome-gsettings',
      label: 'GNOME',
      commands: gsettingsCommands('org.gnome.desktop.background', [
        ['picture-uri', '$URI'],
        ['picture-uri-dark', '$URI', true],
        ['picture-options', 'zoom', true],
      ], fileUri).concat(
        gsettingsCommands('org.gnome.desktop.screensaver', [['picture-uri', '$URI', true]], fileUri),
      ),
    });
  };

  const addCinnamon = () => {
    if (!has('gsettings')) return;
    add({
      id: 'cinnamon-gsettings',
      label: 'Cinnamon',
      commands: gsettingsCommands('org.cinnamon.desktop.background', [
        ['picture-uri', '$URI'],
        ['picture-options', 'zoom', true],
      ], fileUri),
    });
  };

  const addMate = () => {
    if (!has('gsettings')) return;
    add({
      id: 'mate-gsettings',
      label: 'MATE',
      commands: gsettingsCommands('org.mate.background', [
        ['picture-filename', filePath],
        ['picture-options', 'zoom', true],
      ], fileUri),
    });
  };

  const addKde = () => {
    if (has('plasma-apply-wallpaperimage')) {
      add({
        id: 'kde-plasma-apply',
        label: 'KDE Plasma',
        commands: [{ cmd: 'plasma-apply-wallpaperimage', args: [filePath] }],
      });
    }
    const qdbus = ['qdbus6', 'qdbus-qt6', 'qdbus', 'qdbus-qt5'].find(has);
    if (qdbus) {
      add({
        id: 'kde-qdbus',
        label: 'KDE Plasma (qdbus)',
        commands: [
          {
            cmd: qdbus,
            args: [
              'org.kde.plasmashell',
              '/PlasmaShell',
              'org.kde.PlasmaShell.evaluateScript',
              buildKdeScript(fileUri),
            ],
          },
        ],
      });
    }
  };

  const addSway = () => {
    if (has('swaymsg')) {
      add({
        id: 'sway',
        label: 'Sway',
        commands: [{ cmd: 'swaymsg', args: ['output', '*', 'bg', filePath, 'fill'] }],
      });
    }
  };

  const addHyprland = () => {
    // hyprpaper is normally a running daemon, not a CLI in PATH. Talk to it over hyprctl IPC.
    if (has('hyprctl')) {
      add({
        id: 'hyprpaper',
        label: 'Hyprland (hyprpaper)',
        commands: [{ cmd: 'hyprctl', args: ['hyprpaper', 'wallpaper', `,${filePath}`] }],
      });
    }
    if (has('swww')) {
      add({
        id: 'swww',
        label: 'Hyprland (swww)',
        commands: [{ cmd: 'swww', args: ['img', filePath] }],
      });
    }
  };

  switch (family) {
    case 'kde':
      addKde();
      addFeh();
      addNitrogen();
      break;
    case 'gnome':
      addGnome();
      addFeh();
      addNitrogen();
      break;
    case 'cinnamon':
      addCinnamon();
      addFeh();
      addNitrogen();
      break;
    case 'mate':
      addMate();
      addFeh();
      addNitrogen();
      break;
    case 'xfce':
      addXfce();
      addFeh();
      addNitrogen();
      break;
    case 'lxqt':
      if (has('pcmanfm-qt')) {
        add({
          id: 'lxqt-pcmanfm',
          label: 'LXQt',
          commands: [
            {
              cmd: 'pcmanfm-qt',
              args: [`--set-wallpaper=${filePath}`, '--wallpaper-mode=fit'],
            },
          ],
        });
      }
      addFeh();
      addNitrogen();
      break;
    case 'lxde':
      if (has('pcmanfm')) {
        add({
          id: 'lxde-pcmanfm',
          label: 'LXDE',
          commands: [
            {
              cmd: 'pcmanfm',
              args: [`--set-wallpaper=${filePath}`, '--wallpaper-mode=crop'],
            },
          ],
        });
      }
      addFeh();
      addNitrogen();
      break;
    case 'sway':
      addSway();
      addFeh();
      break;
    case 'hyprland':
      addHyprland();
      addFeh();
      break;
    default:
      // Unknown desktop (i3, Openbox, bspwm, dwm, ...): X11 helpers first, then settings backends.
      addFeh();
      addNitrogen();
      addXfce();
      addGnome();
      addCinnamon();
      addKde();
      break;
  }

  return { family, candidates };
}

module.exports = {
  buildLinuxPlan,
  buildKdeScript,
  detectDesktopFamily,
  desktopString,
};
