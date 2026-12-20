import type { ExportFormat, Scene } from '../types';
import { clampBackingSize, renderScene, type SceneImageMap } from './renderer';
import { startTimeForScene } from './scene';

const imageCache = new Map<string, Promise<HTMLImageElement>>();

export interface RenderedExport {
  dataUrl: string;
  /** The format that was really encoded. WebP falls back to PNG in old browsers. */
  format: ExportFormat;
  extension: 'png' | 'jpg' | 'webp';
}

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

function dataUrlDetails(dataUrl: string): Pick<RenderedExport, 'format' | 'extension'> {
  if (dataUrl.startsWith('data:image/jpeg')) return { format: 'jpeg', extension: 'jpg' };
  if (dataUrl.startsWith('data:image/webp')) return { format: 'webp', extension: 'webp' };
  return { format: 'png', extension: 'png' };
}

function encodeCanvas(canvas: HTMLCanvasElement, format: ExportFormat, quality: number): RenderedExport {
  const safeQuality = Math.min(1, Math.max(0.1, quality));
  let dataUrl: string;
  if (format === 'jpeg') {
    dataUrl = canvas.toDataURL('image/jpeg', safeQuality);
  } else if (format === 'webp') {
    dataUrl = canvas.toDataURL('image/webp', safeQuality);
  } else {
    dataUrl = canvas.toDataURL('image/png');
  }
  if (!dataUrl.startsWith('data:image/')) {
    dataUrl = canvas.toDataURL('image/png');
  }
  return { dataUrl, ...dataUrlDetails(dataUrl) };
}

/** Render a still frame and encode it as PNG, JPEG or WebP. */
export async function renderSceneToExport(
  scene: Scene,
  assetUrls: Record<string, string>,
  width: number,
  height: number,
  timeSeconds: number | undefined,
  format: ExportFormat = 'png',
  quality = 0.92,
): Promise<RenderedExport> {
  const images = await resolveSceneImages(scene, assetUrls);
  const [w, h] = clampBackingSize(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas rendering is not available on this system.');
  renderScene(ctx, scene, w, h, timeSeconds ?? startTimeForScene(scene), images);
  return encodeCanvas(canvas, format, quality);
}

/** Render a still frame as a PNG data URL at the requested size. */
export async function renderSceneToDataURL(
  scene: Scene,
  assetUrls: Record<string, string>,
  width: number,
  height: number,
  timeSeconds?: number,
): Promise<string> {
  const rendered = await renderSceneToExport(
    scene,
    assetUrls,
    width,
    height,
    timeSeconds,
    'png',
    1,
  );
  return rendered.dataUrl;
}

/** Render an uploaded image on its own, cropped to fill the requested size. */
export async function renderImageToExport(
  dataUrl: string,
  width: number,
  height: number,
  format: ExportFormat = 'png',
  quality = 0.92,
): Promise<RenderedExport> {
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
  return encodeCanvas(canvas, format, quality);
}

export async function renderImageToDataURL(
  dataUrl: string,
  width: number,
  height: number,
): Promise<string> {
  const rendered = await renderImageToExport(dataUrl, width, height, 'png', 1);
  return rendered.dataUrl;
}
