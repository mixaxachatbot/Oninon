/**
 * Fake OLED: gives an LCD a deeper, more OLED-like picture.
 *
 * 1. Oninon wallpapers and previews get a contrast, colour and black-level tune (CSS filter).
 * 2. In the desktop app a click-through dark overlay with a soft vignette covers the whole
 *    screen, so every app gets deeper blacks.
 */

export type MonitorType = 'ips' | 'laptop' | 'va' | 'tn' | 'miniled' | 'oled' | 'unknown';
export type OledStrength = 'subtle' | 'balanced' | 'deep';

export interface MonitorTypeInfo {
  id: MonitorType;
  label: string;
  note: string;
  hint: string;
}

export const MONITOR_TYPES: MonitorTypeInfo[] = [
  {
    id: 'ips',
    label: 'IPS / LCD',
    note: 'Most monitors and iMacs. Good colours, grey blacks and a little glow in dark scenes.',
    hint: 'Look for "IPS", "In-Plane Switching" or "Retina" on the box or in the display name.',
  },
  {
    id: 'laptop',
    label: 'Laptop screen',
    note: 'Built-in MacBook or laptop panel. Usually IPS with a glossy finish.',
    hint: 'A MacBook panel is listed as "Built-in Retina Display" in System Settings → Displays.',
  },
  {
    id: 'va',
    label: 'VA / curved LCD',
    note: 'Curved monitors and many TVs. Deep native blacks, softer motion.',
    hint: 'Look for "VA" or "Vertical Alignment". Many curved gaming monitors are VA.',
  },
  {
    id: 'tn',
    label: 'TN / esports LCD',
    note: 'Fast gaming panels. Blacks look the most grey and colours fade from the side.',
    hint: 'Look for "TN" or "Twisted Nematic". Often 144 Hz or more and cheaper.',
  },
  {
    id: 'miniled',
    label: 'Mini-LED',
    note: 'LCD with local dimming zones. Close to OLED contrast with some bloom around bright objects.',
    hint: 'Look for "Mini-LED", "Local Dimming" or "Liquid Retina XDR" (MacBook Pro 14 and 16 inch).',
  },
  {
    id: 'oled',
    label: 'OLED',
    note: 'True per-pixel light. It already has perfect blacks, so Oninon uses a light touch.',
    hint: 'Look for "OLED", "QD-OLED" or "W-OLED" in the display name.',
  },
  {
    id: 'unknown',
    label: 'Not sure',
    note: 'Uses a balanced LCD profile that suits almost every screen.',
    hint: 'Open "How to check" below to find your panel type and model.',
  },
];

export const STRENGTHS: { id: OledStrength; label: string; note: string }[] = [
  { id: 'subtle', label: 'Subtle', note: 'Light dimming, keeps bright rooms comfortable.' },
  { id: 'balanced', label: 'Balanced', note: 'The default. Deeper blacks with little loss of brightness.' },
  { id: 'deep', label: 'Deep', note: 'Dark-room look. Strongest black crush and vignette.' },
];

export interface FakeOledProfile {
  type: MonitorType;
  name: string;
  width: number;
  height: number;
  /** Diagonal screen size in inches. */
  diagonal: number;
}

export interface FakeOledSettings {
  enabled: boolean;
  strength: OledStrength;
  profile: FakeOledProfile;
}

export interface OledTuning {
  dim: number;
  vignette: number;
  contrast: number;
  saturation: number;
  brightness: number;
  ppi: number;
  pixelPitchMm: number;
}

export const RESOLUTION_PRESETS: { label: string; width: number; height: number }[] = [
  { label: '1920 × 1080', width: 1920, height: 1080 },
  { label: '2560 × 1440', width: 2560, height: 1440 },
  { label: '2560 × 1600', width: 2560, height: 1600 },
  { label: '2880 × 1800', width: 2880, height: 1800 },
  { label: '3440 × 1440', width: 3440, height: 1440 },
  { label: '3840 × 2160', width: 3840, height: 2160 },
];

const BASE: Record<MonitorType, { dim: number; vignette: number; contrast: number; saturation: number; brightness: number }> = {
  ips: { dim: 0.14, vignette: 0.32, contrast: 1.12, saturation: 1.18, brightness: 0.95 },
  laptop: { dim: 0.15, vignette: 0.34, contrast: 1.12, saturation: 1.18, brightness: 0.94 },
  va: { dim: 0.08, vignette: 0.22, contrast: 1.08, saturation: 1.12, brightness: 0.97 },
  tn: { dim: 0.18, vignette: 0.4, contrast: 1.16, saturation: 1.22, brightness: 0.93 },
  miniled: { dim: 0.09, vignette: 0.24, contrast: 1.1, saturation: 1.14, brightness: 0.96 },
  oled: { dim: 0.04, vignette: 0.1, contrast: 1.04, saturation: 1.06, brightness: 0.99 },
  unknown: { dim: 0.14, vignette: 0.32, contrast: 1.12, saturation: 1.18, brightness: 0.95 },
};

export const DEFAULT_PROFILE: FakeOledProfile = {
  type: 'ips',
  name: '',
  width: 1920,
  height: 1080,
  diagonal: 24,
};

export const DEFAULT_SETTINGS: FakeOledSettings = {
  enabled: false,
  strength: 'balanced',
  profile: DEFAULT_PROFILE,
};

const STORAGE_KEY = 'oninon:fake-oled';

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function cleanCoordinate(value: number): number {
  return Math.round(clamp(value, 320, 15360));
}

function cleanDiagonal(value: number): number {
  return Math.round(clamp(value, 5, 120) * 10) / 10;
}

export function sanitizeProfile(raw: unknown): FakeOledProfile {
  const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const type = MONITOR_TYPES.some((entry) => entry.id === record.type)
    ? (record.type as MonitorType)
    : DEFAULT_PROFILE.type;
  const name = typeof record.name === 'string' ? record.name.slice(0, 60) : '';
  const width = typeof record.width === 'number' ? cleanCoordinate(record.width) : DEFAULT_PROFILE.width;
  const height =
    typeof record.height === 'number' ? cleanCoordinate(record.height) : DEFAULT_PROFILE.height;
  const diagonal =
    typeof record.diagonal === 'number' ? cleanDiagonal(record.diagonal) : DEFAULT_PROFILE.diagonal;
  return { type, name, width, height, diagonal };
}

export function sanitizeSettings(raw: unknown): FakeOledSettings {
  const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const strength = STRENGTHS.some((entry) => entry.id === record.strength)
    ? (record.strength as OledStrength)
    : DEFAULT_SETTINGS.strength;
  return {
    enabled: record.enabled === true,
    strength,
    profile: sanitizeProfile(record.profile),
  };
}

/** Pixels per inch for a screen with this resolution and diagonal size. */
export function computePpi(width: number, height: number, diagonal: number): number {
  if (!Number.isFinite(width) || !Number.isFinite(height) || !Number.isFinite(diagonal)) return 0;
  if (width <= 0 || height <= 0 || diagonal <= 0) return 0;
  const ppi = Math.hypot(width, height) / diagonal;
  return Number.isFinite(ppi) ? Math.round(ppi * 10) / 10 : 0;
}

export function pixelPitchMm(ppi: number): number {
  if (!Number.isFinite(ppi) || ppi <= 0) return 0;
  return Math.round((25.4 / ppi) * 1000) / 1000;
}

export function aspectLabel(width: number, height: number): string {
  if (width <= 0 || height <= 0) return '—';
  const divisors = [32, 27, 24, 21, 16, 15, 12, 10, 9, 8, 6, 5, 4, 3, 2];
  for (const divisor of divisors) {
    const w = width / divisor;
    const h = height / divisor;
    if (Number.isInteger(w) && Number.isInteger(h) && w <= 64 && h <= 64) return `${w}:${h}`;
  }
  const ratio = width / height;
  if (Math.abs(ratio - 21 / 9) < 0.08) return '21:9';
  if (Math.abs(ratio - 16 / 10) < 0.03) return '16:10';
  if (Math.abs(ratio - 16 / 9) < 0.03) return '16:9';
  return ratio.toFixed(2) + ':1';
}

/** Work out the dim, vignette and wallpaper colour tune for a monitor and strength. */
export function tuneFakeOled(profile: FakeOledProfile, strength: OledStrength): OledTuning {
  const base = BASE[profile.type] ?? BASE.unknown;
  const ppi = computePpi(profile.width, profile.height, profile.diagonal);
  // High-density screens look darker already, so dim them a little less.
  const ppiFactor = ppi >= 180 ? 0.82 : ppi >= 140 ? 0.92 : 1;
  const k = strength === 'subtle' ? 0.62 : strength === 'deep' ? 1.38 : 1;
  const dim = clamp(base.dim * ppiFactor * k, 0.02, 0.4);
  const vignette = clamp(base.vignette * k, 0.05, 0.55);
  const contrast = 1 + clamp((base.contrast - 1) * k, 0, 0.32);
  const saturation = 1 + clamp((base.saturation - 1) * k, 0, 0.4);
  const brightness = clamp(1 - (1 - base.brightness) * k * (ppi >= 180 ? 0.85 : 1), 0.86, 1);
  return {
    dim: Math.round(dim * 1000) / 1000,
    vignette: Math.round(vignette * 1000) / 1000,
    contrast: Math.round(contrast * 100) / 100,
    saturation: Math.round(saturation * 100) / 100,
    brightness: Math.round(brightness * 100) / 100,
    ppi,
    pixelPitchMm: pixelPitchMm(ppi),
  };
}

export function oledFilter(tuning: OledTuning): string {
  return `contrast(${tuning.contrast}) saturate(${tuning.saturation}) brightness(${tuning.brightness})`;
}

export function loadFakeOledSettings(): FakeOledSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveFakeOledSettings(settings: FakeOledSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // The setting still works for this session.
  }
}

/** Write the Fake OLED look onto the document: wallpaper filter, dim and vignette overlay. */
export function applyFakeOledToDocument(settings: FakeOledSettings = loadFakeOledSettings()): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (!settings.enabled) {
    delete root.dataset.oled;
    root.style.removeProperty('--oled-dim');
    root.style.removeProperty('--oled-vignette');
    root.style.removeProperty('--oled-filter');
    return;
  }
  const tuning = tuneFakeOled(settings.profile, settings.strength);
  root.dataset.oled = 'on';
  root.style.setProperty('--oled-dim', tuning.dim.toFixed(3));
  root.style.setProperty('--oled-vignette', tuning.vignette.toFixed(3));
  root.style.setProperty('--oled-filter', oledFilter(tuning));
}
