import type { LoggedError } from './errorLog';

/**
 * Oninon Helper: a built-in error assistant that works offline.
 * It reads the question and the recent error log, finds the closest known problem
 * and gives short, numbered steps.
 */

export interface HelperContext {
  page?: string;
  platform?: string;
  isDesktop?: boolean;
  recentErrors?: LoggedError[];
}

export interface HelperReply {
  title: string;
  body: string[];
  followUps: string[];
}

interface Topic {
  id: string;
  keywords: string[];
  title: string;
  steps: string[];
  followUps: string[];
  logHint?: RegExp;
}

export const HELPER_QUESTIONS = [
  'Live wallpaper will not start',
  'Wallpaper did not change',
  'Update is stuck',
  "Can't sign in",
  'Wallpaper looks slow',
  'Music will not play',
];

const TOPICS: Topic[] = [
  {
    id: 'preview',
    keywords: ['preview', 'black', 'blank', 'render', 'renders', 'white screen', 'canvas', 'invisible', 'nothing shows', 'not visible', 'frozen', 'stuck image'],
    title: 'The preview or scene looks wrong',
    steps: [
      'Check the Studio effects: if every layer is off and the image layer is empty, the scene shows a plain or dark background. Turn one layer on.',
      'If you added an image, switch between Cover and Contain and check that the file is not fully transparent (some PNGs are).',
      'Press the Reset button in the Studio to return to the last saved version, then try again.',
      'Reload the page or app. Community scenes are checked on load; a broken shared scene is skipped.',
      'If only the live desktop is black, open Errors and ask Oninon Helper about the live wallpaper.',
    ],
    followUps: ['Live wallpaper will not start', 'Wallpaper looks slow'],
    logHint: /canvas|render|context|image|draw|scene/i,
  },
  {
    id: 'live',
    keywords: ['live', 'animated desktop', 'not showing', 'black screen', 'transparent', 'behind icons', 'explorer', 'live desktop', 'windows desktop'],
    title: 'Live desktop will not show',
    steps: [
      'Keep Oninon open. The live desktop is drawn by the app, so it stops when the app closes.',
      'Press "Put it on your desktop" in the Studio and choose "Live desktop" again. If it fails, Oninon sets a still image instead and shows the reason.',
      'On Windows, restart Explorer (Task Manager → Windows Explorer → Restart) and apply again. Oninon re-attaches to the desktop every 5 seconds after a restart.',
      'On Linux, live windows only work on desktops that allow desktop-level windows. Try the still mode or a different desktop session.',
      'On ChromeOS, live desktop is not possible. Use still mode and pick the saved PNG in Settings → Wallpaper → Custom.',
    ],
    followUps: ['Wallpaper did not change', 'Wallpaper looks slow'],
    logHint: /live|winit|desktop|workerw|window/i,
  },
  {
    id: 'still',
    keywords: ['still', 'did not change', 'not change', 'wallpaper not set', 'gsettings', 'feh', 'nitrogen', 'plasma', 'xfce', 'sway', 'hyprland', 'set wallpaper'],
    title: 'Still wallpaper did not change',
    steps: [
      'Open the Errors tab and look at the last logged error. It usually names the command that failed (for example gsettings, feh or osascript).',
      'On Linux, install one backend for your desktop: gsettings (GNOME), plasma-apply-wallpaperimage (KDE), xfconf-query (Xfce), or feh on minimal window managers.',
      'On macOS, allow Oninon to control System Events in System Settings → Privacy & Security → Automation, then apply again.',
      'On Windows, check that the scene is not fully black or hidden behind another window, then apply again.',
      'In the browser version, Oninon downloads a PNG. Open it from Downloads to set it yourself.',
    ],
    followUps: ['Live wallpaper will not start', 'Wallpaper looks slow'],
    logHint: /gsettings|feh|nitrogen|osascript|xfconf|plasma|sway|hypr|wallpaper/i,
  },
  {
    id: 'chromeos',
    keywords: ['chromebook', 'chromeos', 'chrome os', 'linux files', 'pictures/oninon', 'custom wallpaper'],
    title: 'Set a wallpaper on a Chromebook',
    steps: [
      'ChromeOS does not let apps change the desktop wallpaper directly. Oninon saves a PNG instead.',
      'In the browser version, press Set still wallpaper. The PNG goes to Downloads.',
      'In the Linux app, the PNG goes to Pictures → oninon inside Linux files.',
      'Open Settings → Wallpaper → Custom in ChromeOS and pick that PNG.',
      'Live wallpapers only play inside the Oninon window on a Chromebook.',
    ],
    followUps: ['Wallpaper did not change', 'Wallpaper looks slow'],
    logHint: /chromeos|pictures|png/i,
  },
  {
    id: 'macos',
    keywords: ['mac', 'macos', 'automation', 'system events', 'permission denied', 'osascript', 'not allowed'],
    title: 'Allow Oninon to change the wallpaper on macOS',
    steps: [
      'Open System Settings → Privacy & Security → Automation.',
      'Find Oninon and switch on System Events.',
      'Apply the wallpaper again from the Studio.',
      'For a live desktop, keep Oninon in the dock. The live window stays on the desktop layer.',
    ],
    followUps: ['Wallpaper did not change', 'Update is stuck'],
    logHint: /not authorized|automation|osascript|system events/i,
  },
  {
    id: 'upload',
    keywords: ['upload', 'image', 'picture', 'photo', 'file too large', '25 mb', 'png', 'jpg', 'webp', 'gif', 'unsupported'],
    title: 'An image will not upload',
    steps: [
      'Use PNG, JPG, WebP, AVIF, BMP or GIF files up to 25 MB each.',
      'If the file is larger, make it smaller or take a screenshot of it and upload the screenshot.',
      'If the library is full, delete an upload you no longer need and try again.',
      'If the image opens but looks cropped, use Cover to fill the frame or Contain to show the whole picture in the Studio.',
    ],
    followUps: ['A saved scene is gone', 'Wallpaper looks slow'],
    logHint: /upload|decode|image|quota|file/i,
  },
  {
    id: 'storage',
    keywords: ['save', 'saved scene', 'gone', 'deleted', 'library', 'quota', 'full', 'indexeddb', 'storage', 'did not save', 'lost'],
    title: 'A saved scene or upload is missing',
    steps: [
      'Your scenes and uploads are stored in this browser or app profile only. Clearing site data or using another browser hides them.',
      'In the browser version, do not use private mode or clear site data for this site.',
      'If the toast said "Local storage is full", delete uploads you do not need in Library and save again.',
      'A shared Community scene never includes your uploaded images, so it opens with its colours and effects only.',
    ],
    followUps: ['An image will not upload', 'Export or download failed'],
    logHint: /quota|indexeddb|storage|idb/i,
  },
  {
    id: 'export',
    keywords: ['export', 'download', 'save png', 'save jpg', 'save webp', 'save dialog', 'export failed', 'saved to'],
    title: 'Export or download failed',
    steps: [
      'In the desktop app, press Export in the Studio (or the download button on a scene card), pick PNG, JPG or WebP, then choose a folder you can write to, such as Pictures or Downloads.',
      'In the browser, the image goes to your Downloads folder. Check that downloads are allowed for the site.',
      'A 4K export is large (often more than 10 MB). If it fails, try QHD or Full HD in Settings → Wallpaper defaults or in the Studio, or pick JPG or WebP for a smaller file.',
      'Make sure there is free disk space, then try again.',
    ],
    followUps: ['A saved scene is gone', 'Wallpaper looks slow'],
    logHint: /export|save dialog|write|ENOSPC|permission/i,
  },
  {
    id: 'update',
    keywords: ['update', 'updating', 'update failed', 'retry', 'version', 'new version', 'download update', 'github', 'stuck updating'],
    title: 'Update check or install failed',
    steps: [
      'Oninon checks and downloads updates in the background. You can keep using the app.',
      'When the update is ready, press Restart in the sidebar. The update also installs when you quit Oninon.',
      'If the update failed, press Retry in the sidebar, or connect to the internet and open Oninon again.',
      'Oninon needs about 100 MB of free disk space for an update file.',
      'If the sidebar says there is no update file for this computer yet, wait a few minutes: the release may still be uploading its files.',
      'If the download keeps failing, install the newest file once from the GitHub release page.',
    ],
    followUps: ["Can't sign in", 'Error report'],
    logHint: /update|release|install|ditto|dpkg|nsis|fetch failed/i,
  },
  {
    id: 'signin',
    keywords: ['sign in', 'signin', 'login', 'log in', 'google', 'github', 'account', 'sign out', 'signout', 'auth', '401'],
    title: 'Sign in with Google or GitHub',
    steps: [
      'Open Settings → Account and press "Sign in". In the desktop app this opens the sign-in page in your browser; on the hosted web app it opens in the same tab.',
      'Choose Continue with GitHub, Continue with Google or Continue with Freebuff on the Oninon sign-in page.',
      'After you sign in, return to Oninon. The desktop app waits for the browser hand-off and then shows your name in Settings.',
      'If Google or GitHub says it is not set up on this server yet, the site owner must add GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET or GITHUB_CLIENT_ID/GITHUB_CLIENT_SECRET in Sites → Secrets with the /auth/google/callback or /auth/github/callback address. Continue with Freebuff works without them.',
      'The GitHub Pages copy stays read-only; use the hosted web app or the desktop app to sign in.',
      'If the button does nothing, allow cookies for the site and reload.',
    ],
    followUps: ['Sharing a scene failed', 'Error report'],
    logHint: /auth|401|session|sign in/i,
  },
  {
    id: 'community',
    keywords: ['community', 'share', 'sharing', 'publish', 'like', 'server', 'not ready', 'upload scene', '503'],
    title: 'Sharing a scene failed',
    steps: [
      'Sign in first: open Settings → Account, press Sign in and choose Google or GitHub.',
      'Open the scene in the Studio and press Share. Uploaded images are not shared; your colours, style and effects are.',
      'You can share up to 10 scenes per hour. If you hit that limit, try again later.',
      'If Community says the server is not ready, wait a minute and press Refresh.',
    ],
    followUps: ["Can't sign in", 'Error report'],
    logHint: /community|503|share|like/i,
  },
  {
    id: 'music',
    keywords: ['music', 'sound', 'audio', 'volume', 'quiet', 'no sound', 'song', 'background music'],
    title: 'Background music is not playing',
    steps: [
      'Open Settings → Background music and switch it on. It is off by default.',
      'Turn the volume slider above zero.',
      'Click anywhere in the window once after loading the app; browsers only start audio after a click or key press.',
      'Music plays in the main window, not in the live wallpaper window. Check that your system volume is up.',
    ],
    followUps: ['Wallpaper looks slow', 'Error report'],
    logHint: /audio|audiocontext|music/i,
  },
  {
    id: 'slow',
    keywords: ['slow', 'lag', 'laggy', 'fps', 'choppy', 'stutter', '60fps', '60 fps', 'smoothness', 'dropping frames'],
    title: 'Wallpaper looks slow or choppy',
    steps: [
      'The live desktop and Studio preview aim for 60 frames per second. Close other heavy tabs and apps to give the renderer more CPU and GPU time.',
      'Scenes with all four motion layers on (waves, orbs, particles, grid) are the heaviest. Turn off particles in the Studio to make a scene lighter.',
      'On a 4K display, try a smaller live window or use still mode for the desktop.',
      'In the gallery, cards only animate while they are on screen. That is normal and saves power.',
      'If the whole app is slow, check the FPS note in Settings and send an error report with the scene name.',
    ],
    followUps: ['Live wallpaper will not start', 'Error report'],
    logHint: /frame|canvas|perf|slow/i,
  },
  {
    id: 'optimizer',
    keywords: ['optimizer', 'pc optimizer', 'clean', 'cleanup', 'clean up', 'cache', 'temp', 'junk', 'speed', 'performance', 'slow pc', 'fake oled', 'oled', 'monitor', 'ppi', 'transparent taskbar', 'transparent dock', 'addon', 'add-on', 'addons', 'add-ons', 'taskbar'],
    title: 'PC Optimizer, Fake OLED and Add-ons',
    steps: [
      'Open Optimizer in the sidebar. Performance mode stops the aurora and shimmer motion and pauses music; press it again to turn it off.',
      'Clean-up: Clear cache removes saved gallery thumbnails, Clean temp files removes files in your user temp folder older than one day, and Clean app files removes old Oninon wallpaper copies and the app cache. Files in use are skipped.',
      'Fake OLED: pick the monitor type, open How to check your monitor if you are not sure, type the name, resolution and size in inches, then choose Subtle, Balanced or Deep and press Turn on Fake OLED. The desktop app adds a click-through dark overlay over the whole screen as well.',
      'Add-ons: open Add-ons in the sidebar. In the desktop app press Apply or Turn off; on the website download the script and run it. Windows taskbar add-ons restart Explorer, which closes open File Explorer windows.',
      'If a Fake OLED overlay stays on screen, open Oninon again and press Turn off Fake OLED, or quit Oninon completely.',
    ],
    followUps: ['Wallpaper looks slow', 'Error report'],
    logHint: /addon|oled|optimizer|gsettings|defaults|reg\.exe|taskkill/i,
  },
  {
    id: 'intro',
    keywords: ['intro', 'introduction', 'tutorial', 'how to use', 'start', 'guide', 'what is this', 'help', 'new'],
    title: 'What everything in Oninon is for',
    steps: [
      'Explore: 41 ready scenes. Pick one and press Set as wallpaper, or open it in the Studio.',
      'Community: scenes shared by other people. Open one in the Studio, download it as PNG or give it a like.',
      'Studio: change style, colours, effects, speed, and image layer. Save it, apply it, export a PNG, JPG or WebP or share it.',
      'Library: your saved scenes and uploaded images.',
      'Optimizer: performance mode, clean-up, and Fake OLED for any monitor.',
      'Add-ons: transparent taskbar, auto-hide Dock, dark mode and other tweaks for Windows, Linux and macOS.',
      'Errors: send an error report and ask Oninon Helper for help.',
      'Settings: account, wallpaper defaults, background music (off by default), 60 FPS info and the introduction.',
    ],
    followUps: ['Wallpaper did not change', 'Live wallpaper will not start'],
  },
];

const GENERIC: HelperReply = {
  title: 'Tell me a little more',
  body: [
    'I did not find a known problem in your words yet. Try naming what you pressed and what happened, for example "Set still wallpaper says it failed on GNOME".',
    'You can also look at the Errors tab: the automatic list shows the newest error text and where it came from.',
    'Send the error report with the form on this page so the problem is saved. Adding what you were doing helps a lot.',
  ],
  followUps: HELPER_QUESTIONS.slice(0, 4),
};

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function answerErrorQuestion(question: string, context: HelperContext = {}): HelperReply {
  const text = normalize(question);
  if (!text) return GENERIC;
  const logs = context.recentErrors ?? [];
  const logText = logs
    .slice(0, 5)
    .map((entry) => `${entry.message} ${entry.stack ?? ''}`)
    .join(' ')
    .toLowerCase();

  let best: Topic | null = null;
  let bestScore = 0;
  for (const topic of TOPICS) {
    let score = 0;
    for (const keyword of topic.keywords) {
      if (text.includes(keyword)) score += keyword.includes(' ') ? 3 : 2;
    }
    if (topic.logHint && logText && topic.logHint.test(logText)) {
      score += logs.length > 0 ? 1.5 : 0;
    }
    if (topic.id === 'live' && context.isDesktop === false && /live/.test(text)) score += 0.5;
    if (score > bestScore) {
      bestScore = score;
      best = topic;
    }
  }
  // No clear keyword match: let the saved error log pick the topic.
  if (bestScore < 2 && logText) {
    for (const topic of TOPICS) {
      if (topic.logHint && topic.logHint.test(logText)) {
        best = topic;
        bestScore = 2;
        break;
      }
    }
  }

  const latest = logs[0];
  if (!best || bestScore < 2) {
    if (!latest) return GENERIC;
    return {
      ...GENERIC,
      body: [
        ...GENERIC.body,
        `Your newest saved error says: "${latest.message.slice(0, 140)}". Add it to the report above so it can be checked.`,
      ],
    };
  }

  const body = [...best.steps];
  if (best.logHint && latest && best.logHint.test(`${latest.message} ${latest.stack ?? ''}`)) {
    body.push(`Your newest saved error mentions: "${latest.message.slice(0, 140)}". That points to this fix.`);
  }
  if (context.platform) {
    body.push(`This computer reports: ${context.platform}${context.isDesktop === false ? ' (browser version)' : ''}.`);
  }
  return { title: best.title, body, followUps: best.followUps };
}
