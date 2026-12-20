import type { Scene } from '../types';
import { renderScene } from './renderer';
import { startTimeForScene } from './scene';

export const PREVIEW_WIDTH = 480;
export const PREVIEW_HEIGHT = 270;

/**
 * Paint one still frame of a scene into a small image for a card preview.
 * This module is loaded on demand because it holds the scene renderer.
 */
export function renderPreviewDataUrl(scene: Scene): string {
  const canvas = document.createElement('canvas');
  canvas.width = PREVIEW_WIDTH;
  canvas.height = PREVIEW_HEIGHT;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas rendering is not available on this system.');
  renderScene(ctx, scene, PREVIEW_WIDTH, PREVIEW_HEIGHT, startTimeForScene(scene), {});
  try {
    return canvas.toDataURL('image/webp', 0.82);
  } catch {
    return canvas.toDataURL('image/png');
  }
}
