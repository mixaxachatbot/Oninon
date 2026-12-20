import type { AccentId, MotionPref, Settings, ThemeMode, ThemeTint } from '../types';

export interface ThemeChoice {
  theme: ThemeMode;
  accent: AccentId;
  tint: ThemeTint;
  motion: MotionPref;
}

export const DEFAULT_THEME: ThemeChoice = {
  theme: 'dark',
  accent: 'mono',
  tint: 'neutral',
  motion: 'full',
};

const THEME_KEY = 'oninon:theme';

const THEMES: ThemeMode[] = ['dark', 'light', 'system'];
const ACCENTS: AccentId[] = ['mono', 'blue', 'violet', 'pink', 'orange', 'green', 'teal'];
const TINTS: ThemeTint[] = ['neutral', 'warm', 'cool'];
const MOTIONS: MotionPref[] = ['full', 'reduced'];

/** Read theme fields from stored settings or any partial object, with safe defaults. */
export function normalizeTheme(input: Partial<Settings> | Record<string, unknown> | null | undefined): ThemeChoice {
  const raw = (input ?? {}) as Record<string, unknown>;
  return {
    theme: THEMES.includes(raw.theme as ThemeMode) ? (raw.theme as ThemeMode) : DEFAULT_THEME.theme,
    accent: ACCENTS.includes(raw.accent as AccentId) ? (raw.accent as AccentId) : DEFAULT_THEME.accent,
    tint: TINTS.includes(raw.tint as ThemeTint) ? (raw.tint as ThemeTint) : DEFAULT_THEME.tint,
    motion: MOTIONS.includes(raw.motion as MotionPref) ? (raw.motion as MotionPref) : DEFAULT_THEME.motion,
  };
}

export function resolveTheme(mode: ThemeMode): 'dark' | 'light' {
  if (mode === 'light') return 'light';
  if (mode === 'dark') return 'dark';
  try {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

/** Write the choice onto <html> so the CSS tokens switch, and cache it for the next launch. */
export function applyTheme(choice: ThemeChoice): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const resolved = resolveTheme(choice.theme);
  root.dataset.theme = resolved;
  root.dataset.accent = choice.accent;
  root.dataset.tint = choice.tint;
  root.dataset.motion = choice.motion;
  root.style.colorScheme = resolved;
  try {
    localStorage.setItem(THEME_KEY, JSON.stringify(choice));
  } catch {
    // Private mode: the theme still applies for this session.
  }
}

export function readCachedTheme(): ThemeChoice {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    if (!raw) return DEFAULT_THEME;
    return normalizeTheme(JSON.parse(raw) as Record<string, unknown>);
  } catch {
    return DEFAULT_THEME;
  }
}

/** Apply the cached theme before React loads so the first paint already has the right colours. */
export function applyCachedTheme(): void {
  applyTheme(readCachedTheme());
}

/** Re-apply when the computer switches between light and dark while "Match system" is active. */
export function watchSystemTheme(choice: ThemeChoice): () => void {
  if (choice.theme !== 'system' || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => undefined;
  }
  const media = window.matchMedia('(prefers-color-scheme: light)');
  const onChange = () => applyTheme(choice);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}
