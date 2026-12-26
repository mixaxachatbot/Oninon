export const CATEGORIES = ['All', 'Abstract', 'Nature', 'Retro', 'Space', 'Minimal'] as const;
export type Category = Exclude<(typeof CATEGORIES)[number], 'All'>;
export type SceneCategory = Category | 'Custom';

export const SCENE_STYLES = [
  'gradient',
  'dunes',
  'peaks',
  'ribbons',
  'bloom',
  'ocean',
  'aurora',
  'eclipse',
  'topography',
  'spheres',
  'swirl',
  'hills',
  'silk',
  'aura',
] as const;
export type SceneStyle = (typeof SCENE_STYLES)[number];

export const SCENE_STYLE_LABELS: Record<SceneStyle, string> = {
  gradient: 'Gradient (classic)',
  dunes: 'Dunes',
  peaks: 'Peaks and lake',
  ribbons: 'Silk ribbons',
  bloom: 'Colour bloom',
  ocean: 'Ocean horizon',
  aurora: 'Aurora sky',
  eclipse: 'Eclipse disc',
  topography: 'Contour map',
  spheres: 'Glass spheres',
  swirl: 'Swirl fan',
  hills: 'Rolling hills',
  silk: 'Satin folds',
  aura: 'Colour aura',
};

export type WallpaperMode = 'live' | 'still';
export type Quality = 1080 | 1440 | 2160;
export type ExportFormat = 'png' | 'jpeg' | 'webp';
export interface ExportOptions {
  format: ExportFormat;
  size: Quality;
  /** Compression quality for JPG and WebP, from 0.6 to 1. */
  quality: number;
}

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
  /** Backdrop painter. Defaults to 'gradient' for older saved scenes. */
  style: SceneStyle;
  /** false keeps the scene still: cards, previews and live desktop hold one frame. */
  animated: boolean;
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
  /** Where the picture came from when it was imported instead of uploaded. */
  source?: 'wallpaper-engine';
}

export type ThemeMode = 'dark' | 'light' | 'system';
export type AccentId = 'mono' | 'blue' | 'violet' | 'pink' | 'orange' | 'green' | 'teal';
export type ThemeTint = 'neutral' | 'warm' | 'cool';
export type MotionPref = 'full' | 'reduced';
export type MusicTrackId = 'calm-pad' | 'night-rain' | 'soft-piano' | 'warm-sunrise' | 'quiet-space';

export interface Settings {
  mode: WallpaperMode;
  quality: Quality;
  /** Background music is off by default. */
  musicEnabled: boolean;
  /** 0..1 */
  musicVolume: number;
  /** Which background music track plays. */
  musicTrack: MusicTrackId;
  theme: ThemeMode;
  accent: AccentId;
  tint: ThemeTint;
  motion: MotionPref;
  /** Play the start-up sound when the app opens. On by default. */
  startupSound: boolean;
}

export interface CommunityItem {
  id: string;
  name: string;
  tagline: string;
  category: string;
  author: string;
  authorPicture: string | null;
  likes: number;
  /** True when an admin posted this wallpaper to the main page. */
  featured?: boolean;
  createdAt: number;
  scene: Scene;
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

export type UpdateStatus =
  | 'checking'
  | 'current'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'installing'
  | 'error';

export interface UpdateState {
  status: UpdateStatus;
  currentVersion: string;
  latestVersion: string | null;
  progress: number;
  message: string;
}

export interface AddonResult {
  ok: boolean;
  message?: string;
}

export interface OptimizerInfoResult {
  cores: number;
  memoryMb: number;
  freeMemoryMb: number;
}

export interface OptimizerCleanResult {
  ok: boolean;
  freedBytes?: number;
  removed?: number;
  message?: string;
}

export interface FakeOledPayload {
  enabled: boolean;
  dim: number;
  vignette: number;
}

export interface FakeOledState {
  active: boolean;
  dim?: number;
  vignette?: number;
}

export interface FakeOledResult {
  ok: boolean;
  message?: string;
  state?: FakeOledState;
}

export interface DesktopBridge {
  getAppInfo: () => Promise<AppInfo>;
  applyWallpaper: (payload: ApplyWallpaperPayload) => Promise<ApplyResult>;
  stopLive: () => Promise<{ ok: boolean; state?: WallpaperState; message?: string }>;
  getState: () => Promise<WallpaperState>;
  exportImage: (payload: { pngDataUrl: string; suggestedName: string }) => Promise<ExportResult>;
  getLivePayload: () => Promise<LivePayload | null>;
  signIn: () => Promise<{ ok: boolean; token?: string; message?: string }>;
  signOut: () => Promise<{ ok: boolean; message?: string }>;
  getAuthToken: () => Promise<string | null>;
  onStateChange: (callback: (state: WallpaperState) => void) => () => void;
  getUpdateState: () => Promise<UpdateState>;
  retryUpdate: () => Promise<UpdateState | null>;
  restartUpdate: () => Promise<UpdateState | null>;
  onUpdateState: (callback: (state: UpdateState) => void) => () => void;
  runAddon: (id: string, enable: boolean) => Promise<AddonResult>;
  optimizerInfo: () => Promise<OptimizerInfoResult>;
  optimizerClean: (target: 'temp' | 'app') => Promise<OptimizerCleanResult>;
  setFakeOled: (payload: FakeOledPayload) => Promise<FakeOledResult>;
  getFakeOled: () => Promise<FakeOledState>;
}
