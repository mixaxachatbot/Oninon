import type { Asset } from '../types';
import { createId } from './scene';

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

const MIME_BY_EXTENSION: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  gif: 'image/gif',
};

const SUPPORTED_MIMES = new Set(Object.values(MIME_BY_EXTENSION));

export const SUPPORTED_FORMATS_LABEL = 'PNG, JPG, WebP, AVIF, BMP or GIF';

export interface UploadCandidate {
  name: string;
  type: string;
  size: number;
}

export type UploadValidation =
  | { ok: true; mime: string }
  | { ok: false; error: string };

export function validateUpload(input: UploadCandidate): UploadValidation {
  const name = typeof input.name === 'string' && input.name.trim() ? input.name.trim() : 'This file';
  const extension = name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '';
  let mime = typeof input.type === 'string' ? input.type.toLowerCase().trim() : '';
  if (!SUPPORTED_MIMES.has(mime)) {
    mime = MIME_BY_EXTENSION[extension] ?? '';
  }
  if (!mime) {
    return {
      ok: false,
      error: `"${name}" is not a supported image. Use ${SUPPORTED_FORMATS_LABEL}.`,
    };
  }
  if (!Number.isFinite(input.size) || input.size <= 0) {
    return { ok: false, error: `"${name}" is empty and cannot be used.` };
  }
  if (input.size > MAX_UPLOAD_BYTES) {
    return { ok: false, error: `"${name}" is larger than 25 MB. Choose a smaller image.` };
  }
  return { ok: true, mime };
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('The file could not be read.'));
    reader.onerror = () => reject(new Error('The file could not be read.'));
    reader.readAsDataURL(file);
  });
}

function measureImage(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () =>
      image.naturalWidth > 0 && image.naturalHeight > 0
        ? resolve({ width: image.naturalWidth, height: image.naturalHeight })
        : reject(new Error('The image has no readable size.'));
    image.onerror = () => reject(new Error('The file is not a valid image.'));
    image.src = src;
  });
}

export async function fileToAsset(file: File): Promise<Asset> {
  const validation = validateUpload({ name: file.name, type: file.type, size: file.size });
  if (!validation.ok) throw new Error(validation.error);
  const dataUrl = await readAsDataUrl(file);
  const dimensions = await measureImage(dataUrl);
  return {
    id: createId('asset'),
    name: file.name.trim().slice(0, 120) || 'image',
    mime: validation.mime,
    size: file.size,
    width: dimensions.width,
    height: dimensions.height,
    createdAt: Date.now(),
    dataUrl,
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatRelativeDate(timestamp: number): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return 'Just now';
  const date = new Date(timestamp);
  const now = new Date();
  const startOfDay = (value: Date) =>
    new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const dayDifference = Math.round((startOfDay(now) - startOfDay(date)) / 86400000);
  if (dayDifference <= 0) return 'Today';
  if (dayDifference === 1) return 'Yesterday';
  if (dayDifference < 7) return `${dayDifference} days ago`;
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
}

/** Make a scene name safe to use as a file name on Windows, macOS and Linux. */
export function sanitizeFileName(name: string, fallback = 'wallpaper'): string {
  const cleaned = String(name ?? '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '')
    .slice(0, 60)
    .trim();
  return cleaned || fallback;
}
