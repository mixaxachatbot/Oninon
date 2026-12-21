import type {
  AddonResult,
  AppInfo,
  ApplyResult,
  ApplyWallpaperPayload,
  DesktopBridge,
  ExportResult,
  FakeOledPayload,
  FakeOledResult,
  FakeOledState,
  LivePayload,
  OptimizerCleanResult,
  OptimizerInfoResult,
  UpdateState,
  WallpaperState,
} from '../types';

function detectBrowserPlatform(): string {
  if (typeof navigator === 'undefined') return 'web';
  const agent = `${navigator.platform} ${navigator.userAgent}`.toLowerCase();
  if (agent.includes('cros')) return 'chromeos';
  if (agent.includes('mac')) return 'darwin';
  if (agent.includes('win')) return 'win32';
  if (agent.includes('linux')) return 'linux';
  return 'web';
}

function detectDataUrlFormat(dataUrl: string): { extension: string; label: string } {
  const match = /^data:image\/([a-z0-9.+-]+)/i.exec(dataUrl);
  switch (match?.[1]?.toLowerCase()) {
    case 'jpeg':
    case 'jpg':
      return { extension: 'jpg', label: 'JPG' };
    case 'webp':
      return { extension: 'webp', label: 'WebP' };
    default:
      return { extension: 'png', label: 'PNG' };
  }
}

function downloadDataUrl(dataUrl: string, fileName: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

/**
 * Browser fallback. The full Studio works in a normal browser, but Windows/macOS/Linux
 * wallpaper APIs only exist in the Electron desktop shell.
 */
function createWebBridge(): DesktopBridge {
  let state: WallpaperState = { live: false, mode: 'still', name: '' };
  const platform = detectBrowserPlatform();
  // The browser build has no installer; the service worker serves the newest files on reload.
  const currentUpdate: UpdateState = {
    status: 'current',
    currentVersion: 'web',
    latestVersion: null,
    progress: 1,
    message: '',
  };

  const applyWallpaper = async (payload: ApplyWallpaperPayload): Promise<ApplyResult> => {
    const fileName = `${payload.name.trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '-') || 'wallpaper'}.png`;
    downloadDataUrl(payload.pngDataUrl, fileName);
    state = {
      live: false,
      mode: 'still',
      name: payload.name,
      appliedAt: Date.now(),
    };
    const wantedLive = payload.mode === 'live';
    const onChromeOS = platform === 'chromeos';
    const chromeOSHint = 'Open Settings → Wallpaper → Custom in ChromeOS and pick it from Downloads.';
    return {
      ok: true,
      mode: 'still',
      fallback: wantedLive,
      method: 'browser-download',
      message: wantedLive
        ? onChromeOS
          ? `ChromeOS cannot run live desktop wallpapers. Oninon downloaded a still PNG instead. ${chromeOSHint}`
          : 'Live desktop needs the desktop app. The wallpaper was downloaded as a PNG instead.'
        : onChromeOS
          ? `The wallpaper was downloaded as a PNG. ${chromeOSHint}`
          : 'The wallpaper was downloaded as a PNG. Use the desktop app to set it directly.',
    };
  };

  const stopLive = async (): Promise<{ ok: boolean; state: WallpaperState }> => {
    state = { ...state, live: false, mode: 'still' };
    return { ok: true, state };
  };

  return {
    getAppInfo: async (): Promise<AppInfo> => ({
      version: 'web',
      platform,
      arch: 'web',
      isDesktop: false,
    }),
    applyWallpaper,
    stopLive,
    getState: async () => state,
    exportImage: async ({ pngDataUrl, suggestedName }): Promise<ExportResult> => {
      const format = detectDataUrlFormat(pngDataUrl);
      const baseName = suggestedName.trim().replace(/\.(png|jpe?g|webp)$/i, '').trim() || 'wallpaper';
      downloadDataUrl(pngDataUrl, `${baseName}.${format.extension}`);
      return { ok: true, message: `${format.label} downloaded.` };
    },
    getLivePayload: async (): Promise<LivePayload | null> => null,
    signIn: async () => ({
      ok: false,
      message: 'Sign in on the hosted web app.',
    }),
    signOut: async () => ({ ok: true }),
    getAuthToken: async () => null,
    onStateChange: () => () => undefined,
    getUpdateState: async (): Promise<UpdateState> => currentUpdate,
    retryUpdate: async (): Promise<UpdateState> => currentUpdate,
    restartUpdate: async (): Promise<UpdateState> => currentUpdate,
    onUpdateState: () => () => undefined,
    runAddon: async (): Promise<AddonResult> => ({
      ok: false,
      message:
        'Add-ons run in the Oninon desktop app. Download the script here and run it, or open Oninon on your computer.',
    }),
    optimizerInfo: async (): Promise<OptimizerInfoResult> => {
      const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
      return {
        cores: typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 0,
        memoryMb: typeof memory === 'number' ? memory * 1024 : 0,
        freeMemoryMb: 0,
      };
    },
    optimizerClean: async (): Promise<OptimizerCleanResult> => ({
      ok: true,
      freedBytes: 0,
      removed: 0,
      message: 'Oninon cleared its preview cache. Disk clean-up runs in the desktop app.',
    }),
    setFakeOled: async (payload: FakeOledPayload): Promise<FakeOledResult> => ({
      ok: true,
      state: { active: payload.enabled, dim: payload.dim, vignette: payload.vignette },
      message: payload.enabled
        ? 'Fake OLED is on for Oninon previews. The desktop app also adds the whole-screen overlay.'
        : undefined,
    }),
    getFakeOled: async (): Promise<FakeOledState> => ({ active: false }),
  };
}

const webBridge = createWebBridge();

export const bridge: DesktopBridge = window.oninon ?? webBridge;

export const isDesktopApp = Boolean(window.oninon);

export function isLiveWindow(): boolean {
  return new URLSearchParams(window.location.search).has('live');
}

export function isOledWindow(): boolean {
  return new URLSearchParams(window.location.search).has('oled');
}

export function platformLabel(platform: string): string {
  switch (platform) {
    case 'win32':
      return 'Windows';
    case 'darwin':
      return 'macOS';
    case 'linux':
      return 'Linux';
    case 'chromeos':
      return 'Chromebook';
    case 'web':
      return 'Browser';
    default:
      return platform || 'Desktop';
  }
}
