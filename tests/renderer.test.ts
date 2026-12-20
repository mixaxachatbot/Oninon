import { describe, expect, it } from 'vitest';
import { PRESETS } from '../src/data/presets';
import { clampBackingSize, renderScene, type SceneImageMap } from '../src/lib/renderer';
import { createBlankScene, createSceneFromAsset, sanitizeScene } from '../src/lib/scene';
import type { Asset, Scene } from '../src/types';

interface FakeContext {
  ctx: CanvasRenderingContext2D;
  stats: { gradients: number; fills: number; strokes: number; drawnImages: number };
}

const COLOR = /^(#[0-9a-fA-F]{3,8}|rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?:\.\d+)?\s*(?:,\s*(?:0|1|0?\.\d+)\s*)?\))$/;

function assertNumbers(label: string, values: unknown[]): void {
  for (const value of values) {
    if (typeof value === 'number') {
      expect(Number.isFinite(value), `${label} received ${value}`).toBe(true);
    }
  }
}

function createFakeContext(): FakeContext {
  const stats = { gradients: 0, fills: 0, strokes: 0, drawnImages: 0 };
  const makeGradient = (label: string) => {
    stats.gradients += 1;
    return {
      addColorStop(offset: number, color: string) {
        expect(Number.isFinite(offset), `${label} stop offset`).toBe(true);
        expect(offset).toBeGreaterThanOrEqual(0);
        expect(offset).toBeLessThanOrEqual(1);
        expect(color, `${label} stop color`).toMatch(COLOR);
      },
    };
  };
  const target: Record<string, unknown> = {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    lineJoin: 'miter',
    lineCap: 'butt',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    filter: 'none',
    shadowBlur: 0,
    shadowColor: 'rgba(0,0,0,0)',
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'high',
    createLinearGradient(...args: number[]) {
      assertNumbers('createLinearGradient', args);
      return makeGradient('linear');
    },
    createRadialGradient(...args: number[]) {
      assertNumbers('createRadialGradient', args);
      return makeGradient('radial');
    },
    fillRect(...args: unknown[]) {
      assertNumbers('fillRect', args);
    },
    strokeRect(...args: unknown[]) {
      assertNumbers('strokeRect', args);
    },
    clearRect(...args: unknown[]) {
      assertNumbers('clearRect', args);
    },
    moveTo(...args: unknown[]) {
      assertNumbers('moveTo', args);
    },
    lineTo(...args: unknown[]) {
      assertNumbers('lineTo', args);
    },
    arc(...args: unknown[]) {
      assertNumbers('arc', args);
    },
    drawImage(_image: unknown, ...args: unknown[]) {
      assertNumbers('drawImage', args);
      stats.drawnImages += 1;
    },
    createPattern() {
      return {};
    },
    measureText() {
      return { width: 0 };
    },
  };
  for (const name of [
    'save',
    'restore',
    'beginPath',
    'closePath',
    'fill',
    'stroke',
    'setTransform',
    'translate',
    'scale',
    'rotate',
  ]) {
    target[name] = (...args: unknown[]) => {
      assertNumbers(name, args);
      if (name === 'fill') stats.fills += 1;
      if (name === 'stroke') stats.strokes += 1;
    };
  }
  return { ctx: target as unknown as CanvasRenderingContext2D, stats };
}

function fakeImage(width = 1600, height = 1000): HTMLImageElement {
  return { naturalWidth: width, naturalHeight: height } as HTMLImageElement;
}

describe('scene renderer', () => {
  it('renders every preset at several sizes and times without invalid values', () => {
    const { ctx } = createFakeContext();
    for (const preset of PRESETS) {
      for (const [width, height] of [
        [480, 270],
        [1280, 720],
        [1920, 1080],
        [2560, 1440],
      ] as const) {
        for (const time of [0, 2.5, 17.75]) {
          expect(() => renderScene(ctx, preset, width, height, time)).not.toThrow();
        }
      }
    }
  }, 30000);

  it('draws all four motion layers when they are enabled', () => {
    const { ctx, stats } = createFakeContext();
    const scene: Scene = {
      ...PRESETS[0],
      effects: {
        waves: { enabled: true, opacity: 0.8, intensity: 0.8 },
        orbs: { enabled: true, opacity: 0.5, count: 6, size: 1 },
        particles: { enabled: true, opacity: 0.8, count: 120, size: 0.7 },
        grid: { enabled: true, opacity: 0.8, horizon: 0.6, glow: 0.8 },
      },
    };
    renderScene(ctx, scene, 1280, 720, 5);
    expect(stats.gradients).toBeGreaterThan(20);
    expect(stats.fills).toBeGreaterThan(100);
    expect(stats.strokes).toBeGreaterThan(20);
  });

  it('renders a blank gradient scene with ambient light only', () => {
    const { ctx, stats } = createFakeContext();
    renderScene(ctx, createBlankScene(), 1280, 720, 3);
    expect(stats.fills).toBeGreaterThan(0);
    expect(stats.strokes).toBe(0);
    expect(stats.drawnImages).toBe(0);
  });

  it('respects disabled layers', () => {
    const { ctx, stats } = createFakeContext();
    const blank = createBlankScene();
    renderScene(ctx, blank, 800, 450, 1);
    const baselineFills = stats.fills;
    const baselineGradients = stats.gradients;

    const wavesOnly: Scene = {
      ...blank,
      effects: { ...blank.effects, waves: { enabled: true, opacity: 0.8, intensity: 0.7 } },
    };
    renderScene(ctx, wavesOnly, 800, 450, 1);
    const wavesStrokes = stats.strokes;
    expect(stats.fills).toBeGreaterThan(baselineFills);
    expect(stats.gradients).toBeGreaterThan(baselineGradients);
    expect(wavesStrokes).toBeGreaterThan(0);

    const second = createFakeContext();
    renderScene(second.ctx, wavesOnly, 800, 450, 1);
    expect(second.stats.strokes).toBe(wavesStrokes);
  });

  it('handles images with cover, contain, dim and blur', () => {
    const asset: Asset = {
      id: 'asset-1',
      name: 'Test image',
      mime: 'image/png',
      size: 1,
      width: 1600,
      height: 1000,
      createdAt: 0,
      dataUrl: 'data:image/png;base64,AAAA',
    };
    for (const fit of ['cover', 'contain'] as const) {
      for (const blur of [0, 12]) {
        const scene = createSceneFromAsset(asset);
        scene.image = { assetId: 'asset-1', fit, dim: 0.4, blur };
        const { ctx, stats } = createFakeContext();
        const images: SceneImageMap = { 'asset-1': fakeImage() };
        expect(() => renderScene(ctx, scene, 1280, 720, 4, images)).not.toThrow();
        expect(stats.drawnImages).toBe(1);
      }
    }
  });

  it('falls back to the gradient when the image is missing or broken', () => {
    const scene = createSceneFromAsset({
      id: 'asset-2',
      name: 'Missing',
      mime: 'image/png',
      size: 1,
      width: 1,
      height: 1,
      createdAt: 0,
      dataUrl: 'data:image/png;base64,AAAA',
    });
    const first = createFakeContext();
    renderScene(first.ctx, scene, 800, 450, 2, {});
    expect(first.stats.drawnImages).toBe(0);
    expect(first.stats.fills).toBeGreaterThan(0);

    const second = createFakeContext();
    renderScene(second.ctx, scene, 800, 450, 2, { 'asset-2': fakeImage(0, 0) });
    expect(second.stats.drawnImages).toBe(0);
  });

  it('survives extreme but valid slider values', () => {
    const wild = sanitizeScene({
      ...PRESETS[1],
      id: 'wild',
      colors: ['#000000', '#ffffff', '#ff00ff'],
      angle: 0,
      speed: 2.5,
      vignette: 1,
      grain: 0.3,
      effects: {
        waves: { enabled: true, opacity: 0.05, intensity: 0.1 },
        orbs: { enabled: true, opacity: 0.05, count: 2, size: 0.4 },
        particles: { enabled: true, opacity: 0.05, count: 20, size: 0.3 },
        grid: { enabled: true, opacity: 0.05, horizon: 0.35, glow: 0 },
      },
    })!;
    const { ctx } = createFakeContext();
    expect(() => renderScene(ctx, wild, 1920, 1080, 10000)).not.toThrow();

    const other = sanitizeScene({
      ...PRESETS[1],
      id: 'wild2',
      angle: 360,
      speed: 0.1,
      vignette: 1,
      effects: {
        waves: { enabled: true, opacity: 1, intensity: 1 },
        orbs: { enabled: true, opacity: 1, count: 12, size: 1.8 },
        particles: { enabled: true, opacity: 1, count: 280, size: 2 },
        grid: { enabled: true, opacity: 1, horizon: 0.85, glow: 1 },
      },
    })!;
    expect(() => renderScene(ctx, other, 2560, 1440, 7.5)).not.toThrow();
  });

  it('treats non-finite time and speed values safely', () => {
    const { ctx } = createFakeContext();
    const scene = { ...PRESETS[0], speed: Number.NaN };
    expect(() => renderScene(ctx, scene, 800, 450, Number.POSITIVE_INFINITY)).not.toThrow();
  });

  it('clamps oversized backing stores to the 4K pixel budget', () => {
    expect(clampBackingSize(1920, 1080)).toEqual([1920, 1080]);
    expect(clampBackingSize(3840, 2160)).toEqual([3840, 2160]);
    const [width, height] = clampBackingSize(7680, 4320);
    expect(width * height).toBeLessThanOrEqual(3840 * 2160);
    expect(width / height).toBeCloseTo(16 / 9, 2);
  });
});
