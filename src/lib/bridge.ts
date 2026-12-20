import type {
  AppInfo,
  ApplyResult,
  ApplyWallpaperPayload,
  DesktopBridge,
  ExportResult,
  LivePayload,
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
  };
}

const webBridge = createWebBridge();

export const bridge: DesktopBridge = window.oninon ?? webBridge;

export const isDesktopApp = Boolean(window.oninon);

export function isLiveWindow(): boolean {
  return new URLSearchParams(window.location.search).has('live');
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
