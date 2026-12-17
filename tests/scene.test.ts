import { describe, expect, it } from 'vitest';
import { PRESETS } from '../src/data/presets';
import { PALETTES } from '../src/data/palettes';
import {
  DEFAULT_COLORS,
  QUALITY_SIZES,
  cloneScene,
  createBlankScene,
  createSceneFromAsset,
  createSceneFromPreset,
  effectCount,
  sanitizeScene,
  sanitizeSceneList,
  startTimeForScene,
} from '../src/lib/scene';
import type { Asset, Scene } from '../src/types';

const HEX = /^#[0-9a-f]{6}$/i;

function validAsset(overrides: Partial<Asset> = {}): Asset {
  return {
    id: 'asset-1',
    name: 'Mountain sunset.png',
    mime: 'image/png',
    size: 1200,
    width: 1600,
    height: 1000,
    createdAt: 100,
    dataUrl: 'data:image/png;base64,AAAA',
    ...overrides,
  };
}

describe('built-in presets', () => {
  it('ships a varied set of valid animated scenes', () => {
    expect(PRESETS.length).toBeGreaterThanOrEqual(9);
    expect(new Set(PRESETS.map((preset) => preset.id)).size).toBe(PRESETS.length);
    expect(new Set(PRESETS.map((preset) => preset.name)).size).toBe(PRESETS.length);
    for (const category of ['Abstract', 'Nature', 'Retro', 'Space', 'Minimal']) {
      expect(PRESETS.some((preset) => preset.category === category)).toBe(true);
    }
  });

  it('keeps every preset inside the ranges the Studio can show', () => {
    for (const preset of PRESETS) {
      expect(preset.presetId).toBe(preset.id);
      expect(preset.image).toBeNull();
      expect(preset.tagline && preset.tagline.length).toBeTruthy();
      expect(preset.tagline!.length).toBeLessThanOrEqual(80);
      for (const color of preset.colors) expect(color).toMatch(HEX);
      expect(preset.angle).toBeGreaterThanOrEqual(0);
      expect(preset.angle).toBeLessThanOrEqual(360);
      expect(preset.speed).toBeGreaterThanOrEqual(0.1);
      expect(preset.speed).toBeLessThanOrEqual(2.5);
      expect(preset.vignette).toBeGreaterThanOrEqual(0);
      expect(preset.vignette).toBeLessThanOrEqual(1);
      expect(preset.grain).toBeGreaterThanOrEqual(0);
      expect(preset.grain).toBeLessThanOrEqual(0.3);
      expect(preset.seed).toBeGreaterThan(0);

      const { waves, orbs, particles, grid } = preset.effects;
      expect(waves.opacity).toBeGreaterThanOrEqual(0.05);
      expect(waves.opacity).toBeLessThanOrEqual(1);
      expect(waves.intensity).toBeGreaterThanOrEqual(0.1);
      expect(waves.intensity).toBeLessThanOrEqual(1);
      expect(orbs.count).toBeGreaterThanOrEqual(2);
      expect(orbs.count).toBeLessThanOrEqual(12);
      expect(Number.isInteger(orbs.count)).toBe(true);
      expect(orbs.size).toBeGreaterThanOrEqual(0.4);
      expect(orbs.size).toBeLessThanOrEqual(1.6);
      expect(orbs.opacity).toBeGreaterThanOrEqual(0.05);
      expect(particles.count).toBeGreaterThanOrEqual(20);
      expect(particles.count).toBeLessThanOrEqual(280);
      expect(particles.size).toBeGreaterThanOrEqual(0.3);
      expect(particles.size).toBeLessThanOrEqual(2);
      expect(grid.horizon).toBeGreaterThanOrEqual(0.35);
      expect(grid.horizon).toBeLessThanOrEqual(0.8);
      expect(grid.glow).toBeGreaterThanOrEqual(0);
      expect(grid.glow).toBeLessThanOrEqual(1);
    }
  });

  it('uses every motion layer in at least one preset', () => {
    const enabled = (key: keyof Scene['effects']) =>
      PRESETS.some((preset) => preset.effects[key].enabled);
    expect(enabled('waves')).toBe(true);
    expect(enabled('orbs')).toBe(true);
    expect(enabled('particles')).toBe(true);
    expect(enabled('grid')).toBe(true);
    for (const preset of PRESETS) expect(effectCount(preset)).toBeGreaterThan(0);
  });

  it('round-trips every preset through the sanitizer', () => {
    for (const preset of PRESETS) {
      const clean = sanitizeScene(JSON.parse(JSON.stringify(preset)));
      expect(clean).toEqual(preset);
    }
  });

  it('has matching palette definitions', () => {
    expect(new Set(PALETTES.map((palette) => palette.id)).size).toBe(PALETTES.length);
    for (const palette of PALETTES) {
      expect(palette.colors).toHaveLength(3);
      for (const color of palette.colors) expect(color).toMatch(HEX);
    }
  });
});

describe('scene creation', () => {
  it('creates a clean blank scene with no motion layers', () => {
    const blank = createBlankScene();
    expect(blank.name).toBe('Untitled scene');
    expect(blank.category).toBe('Custom');
    expect(blank.colors).toEqual([...DEFAULT_COLORS]);
    expect(blank.image).toBeNull();
    expect(effectCount(blank)).toBe(0);
    expect(blank.id.startsWith('scene-')).toBe(true);
    expect(blank.updatedAt).toBeGreaterThan(0);
  });

  it('copies presets without sharing nested state', () => {
    const source = PRESETS[0];
    const draft = createSceneFromPreset(source);
    expect(draft.id).not.toBe(source.id);
    expect(draft.presetId).toBe(source.id);
    expect(draft.name).toBe(source.name);
    expect(draft.effects).toEqual(source.effects);
    expect(draft.effects).not.toBe(source.effects);
    expect(draft.effects.waves).not.toBe(source.effects.waves);
    expect(draft.colors).not.toBe(source.colors);
    expect(draft.image).toBeNull();

    draft.effects.waves.enabled = !source.effects.waves.enabled;
    draft.colors[0] = '#000000';
    expect(source.effects.waves.enabled).not.toBe(draft.effects.waves.enabled);
    expect(source.colors[0]).not.toBe('#000000');
  });

  it('clones scenes deeply', () => {
    const original = cloneScene({
      ...PRESETS[1],
      image: { assetId: 'asset-1', fit: 'contain', dim: 0.2, blur: 4 },
    });
    const copy = cloneScene(original);
    expect(copy).toEqual(original);
    expect(copy).not.toBe(original);
    expect(copy.image).not.toBe(original.image);
    expect(copy.effects.grid).not.toBe(original.effects.grid);
    copy.image!.dim = 0.8;
    expect(original.image!.dim).toBe(0.2);
  });

  it('turns an uploaded image into a Studio scene', () => {
    const scene = createSceneFromAsset(validAsset());
    expect(scene.name).toBe('Mountain sunset');
    expect(scene.image).toEqual({ assetId: 'asset-1', fit: 'cover', dim: 0, blur: 0 });
    expect(scene.category).toBe('Custom');
    expect(scene.tagline).toBeUndefined();
    expect(effectCount(scene)).toBe(0);
    expect(scene.vignette).toBeLessThanOrEqual(0.3);
    expect(scene.grain).toBe(0);
    for (const color of scene.colors) expect(color).toMatch(HEX);
  });

  it('handles filenames without an extension', () => {
    const scene = createSceneFromAsset(validAsset({ name: 'holiday-photo' }));
    expect(scene.name).toBe('holiday-photo');
  });

  it('returns a stable, lively start time per seed', () => {
    const a = startTimeForScene(PRESETS[0]);
    const b = startTimeForScene(PRESETS[0]);
    expect(a).toBe(b);
    expect(a).toBeGreaterThanOrEqual(3.5);
    expect(a).toBeLessThan(10.5);
  });

  it('exposes the three export sizes', () => {
    expect(QUALITY_SIZES[1080]).toEqual([1920, 1080]);
    expect(QUALITY_SIZES[1440]).toEqual([2560, 1440]);
    expect(QUALITY_SIZES[2160]).toEqual([3840, 2160]);
  });
});

describe('scene sanitizing', () => {
  it('rejects values that are not usable scenes', () => {
    expect(sanitizeScene(null)).toBeNull();
    expect(sanitizeScene('scene')).toBeNull();
    expect(sanitizeScene([])).toBeNull();
    expect(sanitizeScene({})).toBeNull();
    expect(sanitizeScene({ id: '', name: 'No id' })).toBeNull();
    expect(sanitizeScene({ id: 'only-id' })).toBeNull();
    expect(sanitizeScene({ id: 'x', name: '   ' })).toBeNull();
  });

  it('clamps wild values and replaces invalid colors', () => {
    const clean = sanitizeScene({
      id: 'scene-1',
      name: '  Wild scene  ',
      category: 'Not a category',
      colors: ['#ABCDEF', 'red', 42],
      angle: 900,
      speed: -5,
      vignette: 12,
      grain: 4,
      seed: -12,
      effects: {
        waves: { enabled: true, opacity: 5, intensity: -1 },
        orbs: { enabled: 'yes', opacity: -2, count: 99, size: 99 },
        particles: { enabled: true, opacity: 0.5, count: 1, size: -4 },
        grid: { enabled: true, opacity: 0.8, horizon: 0, glow: 3 },
      },
      image: { assetId: 'asset-9', fit: 'stretch', dim: 2, blur: 500 },
      tagline: 'x'.repeat(300),
      extra: 'ignored',
    });
    expect(clean).not.toBeNull();
    expect(clean!.name).toBe('Wild scene');
    expect(clean!.category).toBe('Custom');
    expect(clean!.colors).toEqual(['#abcdef', DEFAULT_COLORS[1], DEFAULT_COLORS[2]]);
    expect(clean!.angle).toBe(360);
    expect(clean!.speed).toBe(0.1);
    expect(clean!.vignette).toBe(1);
    expect(clean!.grain).toBe(0.3);
    expect(clean!.seed).toBe(1);
    expect(clean!.effects.waves).toEqual({ enabled: true, opacity: 1, intensity: 0 });
    expect(clean!.effects.orbs.enabled).toBe(false);
    expect(clean!.effects.orbs.count).toBe(12);
    expect(clean!.effects.orbs.size).toBe(1.8);
    expect(clean!.effects.particles.count).toBe(10);
    expect(clean!.effects.particles.size).toBe(0.2);
    expect(clean!.effects.grid.horizon).toBe(0.2);
    expect(clean!.effects.grid.glow).toBe(1);
    expect(clean!.image).toEqual({ assetId: 'asset-9', fit: 'cover', dim: 0.85, blur: 24 });
    expect(clean!.tagline).toHaveLength(140);
    expect('extra' in clean!).toBe(false);
  });

  it('drops an image layer without an asset id', () => {
    const clean = sanitizeScene({ id: 'scene-2', name: 'No image', image: { fit: 'cover' } });
    expect(clean!.image).toBeNull();
    const clean2 = sanitizeScene({ id: 'scene-3', name: 'Empty image', image: { assetId: '   ' } });
    expect(clean2!.image).toBeNull();
    const clean3 = sanitizeScene({ id: 'scene-4', name: 'Bad image', image: 'nope' });
    expect(clean3!.image).toBeNull();
  });

  it('fills missing effect groups with safe defaults', () => {
    const clean = sanitizeScene({ id: 'scene-5', name: 'Sparse' });
    expect(clean).not.toBeNull();
    expect(effectCount(clean!)).toBe(0);
    expect(clean!.effects.orbs.count).toBe(5);
    expect(clean!.effects.grid.horizon).toBe(0.6);
    expect(clean!.image).toBeNull();
  });

  it('sanitizes lists and removes duplicate ids', () => {
    const list = sanitizeSceneList([
      { id: 'a', name: 'First' },
      { id: 'a', name: 'Duplicate' },
      { id: '', name: 'Bad' },
      null,
      PRESETS[0],
    ]);
    expect(list.map((scene) => scene.id)).toEqual(['a', PRESETS[0].id]);
  });
});
