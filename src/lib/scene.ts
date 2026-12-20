import { PALETTES } from '../data/palettes';
import {
  SCENE_STYLES,
  type Asset,
  type GridEffect,
  type ImageLayer,
  type OrbsEffect,
  type ParticlesEffect,
  type Quality,
  type Scene,
  type SceneCategory,
  type SceneEffects,
  type SceneStyle,
  type WavesEffect,
} from '../types';
import { clamp } from './color';

export type ColorTriple = [string, string, string];

export const DEFAULT_COLORS: ColorTriple = ['#0c1224', '#243b8f', '#65d6ff'];

export const DEFAULT_EFFECTS: SceneEffects = {
  waves: { enabled: false, opacity: 0.7, intensity: 0.6 },
  orbs: { enabled: false, opacity: 0.45, count: 5, size: 1 },
  particles: { enabled: false, opacity: 0.7, count: 90, size: 0.6 },
  grid: { enabled: false, opacity: 0.75, horizon: 0.6, glow: 0.7 },
};

export const QUALITY_SIZES: Record<Quality, readonly [number, number]> = {
  1080: [1920, 1080],
  1440: [2560, 1440],
  2160: [3840, 2160],
};

export const QUALITY_LABELS: Record<Quality, string> = {
  1080: 'Full HD · 1920 × 1080',
  1440: 'QHD · 2560 × 1440',
  2160: '4K · 3840 × 2160',
};

export function cloneEffects(effects: SceneEffects): SceneEffects {
  return {
    waves: { ...effects.waves },
    orbs: { ...effects.orbs },
    particles: { ...effects.particles },
    grid: { ...effects.grid },
  };
}

export function cloneScene(scene: Scene): Scene {
  return {
    ...scene,
    colors: [scene.colors[0], scene.colors[1], scene.colors[2]],
    image: scene.image ? { ...scene.image } : null,
    effects: cloneEffects(scene.effects),
  };
}

export function createId(prefix = 'scene'): string {
  const randomPart =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${randomPart}`;
}

function emptyEffects(): SceneEffects {
  return cloneEffects(DEFAULT_EFFECTS);
}

/** A clean gradient with no motion layers. Everything can be switched on in the Studio. */
export function createBlankScene(name = 'Untitled scene'): Scene {
  const now = Date.now();
  return {
    id: createId('scene'),
    name,
    category: 'Custom',
    colors: [...DEFAULT_COLORS],
    style: 'gradient',
    animated: true,
    angle: 140,
    image: null,
    effects: emptyEffects(),
    speed: 1,
    vignette: 0.3,
    grain: 0.05,
    seed: 1000 + Math.floor(Math.random() * 90000),
    createdAt: now,
    updatedAt: now,
  };
}

/** Copy a built-in preset into a new editable scene. The original stays untouched. */
export function createSceneFromPreset(preset: Scene): Scene {
  const now = Date.now();
  const draft = cloneScene(preset);
  draft.id = createId('scene');
  draft.presetId = preset.id;
  draft.createdAt = now;
  draft.updatedAt = now;
  draft.image = null;
  return draft;
}

function stripExtension(fileName: string): string {
  return fileName.replace(/\.[a-z0-9]{1,8}$/i, '').trim();
}

function hashString(value: string): number {
  let hash = 7;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }
  return hash;
}

/** Start a new scene from an uploaded image. The image is the backdrop; motion layers are off. */
export function createSceneFromAsset(asset: Asset): Scene {
  const scene = createBlankScene(stripExtension(asset.name) || 'My image');
  const palette = PALETTES[hashString(asset.name) % PALETTES.length];
  scene.colors = [palette.colors[0], palette.colors[1], palette.colors[2]];
  scene.tagline = undefined;
  scene.image = { assetId: asset.id, fit: 'cover', dim: 0, blur: 0 };
  scene.vignette = 0.25;
  scene.grain = 0;
  return scene;
}

/** Deterministic, lively starting frame for previews and still exports. */
export function startTimeForScene(scene: Scene): number {
  return 3.5 + (Math.abs(Math.trunc(scene.seed)) % 7) * 0.9;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function num(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? clamp(value, min, max) : fallback;
}

function int(value: unknown, min: number, max: number, fallback: number): number {
  return Math.round(num(value, min, max, fallback));
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

const VALID_CATEGORIES: ReadonlySet<string> = new Set([
  'Abstract',
  'Nature',
  'Retro',
  'Space',
  'Minimal',
  'Custom',
]);

const VALID_STYLES: ReadonlySet<string> = new Set(SCENE_STYLES);

/**
 * Validate and clamp scene data from disk so a corrupted record can never crash a renderer.
 * Returns null when the record is not a usable scene.
 */
export function sanitizeScene(raw: unknown): Scene | null {
  const data = asRecord(raw);
  if (!data) return null;
  const id = typeof data.id === 'string' ? data.id.trim() : '';
  const name = typeof data.name === 'string' ? data.name.trim().slice(0, 80) : '';
  if (!id || !name) return null;

  const rawColors = Array.isArray(data.colors) ? data.colors : [];
  const colors = [0, 1, 2].map((index) => {
    const entry = rawColors[index];
    return typeof entry === 'string' && /^#[0-9a-fA-F]{6}$/.test(entry)
      ? entry.toLowerCase()
      : DEFAULT_COLORS[index];
  }) as ColorTriple;

  const rawEffects = asRecord(data.effects) ?? {};
  const rawWaves = asRecord(rawEffects.waves) ?? {};
  const rawOrbs = asRecord(rawEffects.orbs) ?? {};
  const rawParticles = asRecord(rawEffects.particles) ?? {};
  const rawGrid = asRecord(rawEffects.grid) ?? {};

  const waves: WavesEffect = {
    enabled: bool(rawWaves.enabled, DEFAULT_EFFECTS.waves.enabled),
    opacity: num(rawWaves.opacity, 0, 1, DEFAULT_EFFECTS.waves.opacity),
    intensity: num(rawWaves.intensity, 0, 1, DEFAULT_EFFECTS.waves.intensity),
  };
  const orbs: OrbsEffect = {
    enabled: bool(rawOrbs.enabled, DEFAULT_EFFECTS.orbs.enabled),
    opacity: num(rawOrbs.opacity, 0, 1, DEFAULT_EFFECTS.orbs.opacity),
    count: int(rawOrbs.count, 1, 12, DEFAULT_EFFECTS.orbs.count),
    size: num(rawOrbs.size, 0.3, 1.8, DEFAULT_EFFECTS.orbs.size),
  };
  const particles: ParticlesEffect = {
    enabled: bool(rawParticles.enabled, DEFAULT_EFFECTS.particles.enabled),
    opacity: num(rawParticles.opacity, 0, 1, DEFAULT_EFFECTS.particles.opacity),
    count: int(rawParticles.count, 10, 280, DEFAULT_EFFECTS.particles.count),
    size: num(rawParticles.size, 0.2, 2, DEFAULT_EFFECTS.particles.size),
  };
  const grid: GridEffect = {
    enabled: bool(rawGrid.enabled, DEFAULT_EFFECTS.grid.enabled),
    opacity: num(rawGrid.opacity, 0, 1, DEFAULT_EFFECTS.grid.opacity),
    horizon: num(rawGrid.horizon, 0.2, 0.85, DEFAULT_EFFECTS.grid.horizon),
    glow: num(rawGrid.glow, 0, 1, DEFAULT_EFFECTS.grid.glow),
  };

  let image: ImageLayer | null = null;
  const rawImage = asRecord(data.image);
  if (rawImage && typeof rawImage.assetId === 'string' && rawImage.assetId.trim()) {
    image = {
      assetId: rawImage.assetId.trim(),
      fit: rawImage.fit === 'contain' ? 'contain' : 'cover',
      dim: num(rawImage.dim, 0, 0.85, 0),
      blur: num(rawImage.blur, 0, 24, 0),
    };
  }

  const now = Date.now();
  const createdAt = num(data.createdAt, 0, 8.64e15, now);
  const updatedAt = num(data.updatedAt, 0, 8.64e15, createdAt);
  const category = VALID_CATEGORIES.has(String(data.category))
    ? (data.category as SceneCategory)
    : 'Custom';
  const style: SceneStyle = VALID_STYLES.has(String(data.style))
    ? (data.style as SceneStyle)
    : 'gradient';

  const scene: Scene = {
    id,
    name,
    category,
    colors,
    style,
    animated: bool(data.animated, true),
    angle: num(data.angle, 0, 360, 140),
    image,
    effects: { waves, orbs, particles, grid },
    speed: num(data.speed, 0.1, 2.5, 1),
    vignette: num(data.vignette, 0, 1, 0.4),
    grain: num(data.grain, 0, 0.3, 0.05),
    seed: int(data.seed, 1, 2147483647, 1),
    createdAt,
    updatedAt,
  };
  if (typeof data.tagline === 'string' && data.tagline.trim()) {
    scene.tagline = data.tagline.trim().slice(0, 140);
  }
  if (typeof data.presetId === 'string' && data.presetId.trim()) {
    scene.presetId = data.presetId.trim();
  }
  return scene;
}

export function sanitizeSceneList(raw: unknown[]): Scene[] {
  const result: Scene[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    const scene = sanitizeScene(entry);
    if (scene && !seen.has(scene.id)) {
      seen.add(scene.id);
      result.push(scene);
    }
  }
  return result;
}

export function effectCount(scene: Scene): number {
  return Object.values(scene.effects).filter((effect) => effect.enabled).length;
}
