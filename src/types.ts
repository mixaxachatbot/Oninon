export const CATEGORIES = ['All', 'Abstract', 'Nature', 'Retro', 'Space', 'Minimal'] as const;
export type Category = Exclude<(typeof CATEGORIES)[number], 'All'>;
export type SceneCategory = Category | 'Custom';

export type WallpaperMode = 'live' | 'still';
export type Quality = 1080 | 1440 | 2160;

export interface WavesEffect {
  enabled: boolean;
  opacity: number;
  intensity: number;
}

export interface OrbsEffect {
  enabled: boolean;
  opacity: number;
  count: number;
  size: number;
}

export interface ParticlesEffect {
  enabled: boolean;
  opacity: number;
  count: number;
  size: number;
}

export interface GridEffect {
  enabled: boolean;
  opacity: number;
  horizon: number;
  glow: number;
}

export interface SceneEffects {
  waves: WavesEffect;
  orbs: OrbsEffect;
  particles: ParticlesEffect;
  grid: GridEffect;
}

export interface ImageLayer {
  assetId: string;
  fit: 'cover' | 'contain';
  /** 0..1 dark overlay strength */
  dim: number;
  /** Soften in pixels at 1080p scale */
  blur: number;
}

export interface Scene {
  id: string;
  name: string;
  tagline?: string;
  category: SceneCategory;
  colors: [string, string, string];
  /** Gradient direction in degrees. 0 = left to right, 90 = top to bottom. */
  angle: number;
  image: ImageLayer | null;
  effects: SceneEffects;
  speed: number;
  vignette: number;
  grain: number;
  seed: number;
  createdAt: number;
  updatedAt: number;
  presetId?: string;
}

export interface Asset {
  id: string;
  name: string;
  mime: string;
  size: number;
  width: number;
  height: number;
  createdAt: number;
  dataUrl: string;
}

export interface Settings {
  mode: WallpaperMode;
  quality: Quality;
}

export interface WallpaperState {
  live: boolean;
  mode: WallpaperMode;
  name: string;
  path?: string;
  appliedAt?: number;
}

export interface ApplyResult {
  ok: boolean;
  mode?: WallpaperMode;
  fallback?: boolean;
  method?: string;
  message: string;
  path?: string;
  warning?: string;
}

export interface ExportResult {
  ok: boolean;
  canceled?: boolean;
  path?: string;
  message?: string;
}

export interface AppInfo {
  version: string;
  platform: string;
  arch: string;
  isDesktop: boolean;
}

export interface LivePayload {
  scene: Scene;
  assets: Record<string, string>;
  name: string;
}

export interface ApplyWallpaperPayload {
  mode: WallpaperMode;
  pngDataUrl: string;
  scene?: Scene;
  assets?: Record<string, string>;
  name: string;
}

export interface DesktopBridge {
  getAppInfo: () => Promise<AppInfo>;
  applyWallpaper: (payload: ApplyWallpaperPayload) => Promise<ApplyResult>;
  stopLive: () => Promise<{ ok: boolean; state?: WallpaperState; message?: string }>;
  getState: () => Promise<WallpaperState>;
  exportImage: (payload: { pngDataUrl: string; suggestedName: string }) => Promise<ExportResult>;
  getLivePayload: () => Promise<LivePayload | null>;
  onStateChange: (callback: (state: WallpaperState) => void) => () => void;
}
