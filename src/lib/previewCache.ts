import type { Scene } from '../types';
import { clearPreviews, loadPreviews, storePreview } from './db';

// Bump this when the scene renderer changes, so old cached previews are not shown.
const PREVIEW_VERSION = 'v1';

/** A stable key for the look of a scene. Names and timestamps do not change the picture. */
export function previewKey(scene: Scene): string {
  return JSON.stringify([
    PREVIEW_VERSION,
    scene.style,
    scene.colors,
    scene.animated,
    scene.angle,
    scene.speed,
    scene.vignette,
    scene.grain,
    scene.seed,
    scene.image,
    scene.effects,
  ]);
}

/** Read all saved card previews. Cache errors never stop the page from loading. */
export async function readPreviewCache(): Promise<Record<string, string>> {
  try {
    return await loadPreviews();
  } catch {
    return {};
  }
}

/** Save one card preview for the next launch. This is best effort. */
export async function writePreviewCache(key: string, dataUrl: string): Promise<void> {
  try {
    await storePreview(key, dataUrl);
  } catch {
    // The preview stays in memory for this session.
  }
}

/** Delete all saved card previews (PC Optimizer). Returns how many were removed. */
export async function clearPreviewCache(): Promise<number> {
  try {
    return await clearPreviews();
  } catch {
    return 0;
  }
}
