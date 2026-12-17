import type { Scene } from '../types';
import { clampBackingSize, renderScene, type SceneImageMap } from './renderer';
import { startTimeForScene } from './scene';

const imageCache = new Map<string, Promise<HTMLImageElement>>();

export function loadSceneImage(src: string): Promise<HTMLImageElement> {
  const cached = imageCache.get(src);
  if (cached) return cached;
  const pending = new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('The image could not be decoded.'));
    image.src = src;
  });
  imageCache.set(src, pending);
  pending.catch(() => imageCache.delete(src));
  return pending;
}

export async function resolveSceneImages(
  scene: Scene,
  assetUrls: Record<string, string>,
): Promise<SceneImageMap> {
  const assetId = scene.image?.assetId;
  if (!assetId) return {};
  const src = assetUrls[assetId];
  if (!src) return {};
  try {
    return { [assetId]: await loadSceneImage(src) };
  } catch {
    return {};
  }
}

/** Render a still frame (PNG data URL) at the requested size. */
export async function renderSceneToDataURL(
  scene: Scene,
  assetUrls: Record<string, string>,
  width: number,
  height: number,
  timeSeconds?: number,
): Promise<string> {
  const images = await resolveSceneImages(scene, assetUrls);
  const [w, h] = clampBackingSize(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas rendering is not available on this system.');
  renderScene(ctx, scene, w, h, timeSeconds ?? startTimeForScene(scene), images);
  return canvas.toDataURL('image/png');
}

/** Render an uploaded image on its own, cropped to fill the requested size. */
export async function renderImageToDataURL(
  dataUrl: string,
  width: number,
  height: number,
): Promise<string> {
  const image = await loadSceneImage(dataUrl);
  const [w, h] = clampBackingSize(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas rendering is not available on this system.');
  ctx.fillStyle = '#05060a';
  ctx.fillRect(0, 0, w, h);
  const imageAspect = image.naturalWidth / image.naturalHeight;
  const targetAspect = w / h;
  let dw: number;
  let dh: number;
  if (imageAspect > targetAspect) {
    dh = h;
    dw = h * imageAspect;
  } else {
    dw = w;
    dh = w / imageAspect;
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, (w - dw) / 2, (h - dh) / 2, dw, dh);
  return canvas.toDataURL('image/png');
}
