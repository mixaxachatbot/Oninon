import type { Asset } from '../types';
import { createId } from './scene';
import { apiOrigin } from './api';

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

function readAsDataUrl(file: Blob): Promise<string> {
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
  return blobToAsset(file, file.name, file.size);
}

const EXTENSION_BY_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
  'image/gif': 'gif',
};

export async function blobToAsset(
  blob: Blob,
  name: string,
  size: number,
  source?: Asset['source'],
): Promise<Asset> {
  const mime = blob.type.toLowerCase().split(';')[0].trim();
  let fileName = name.trim().slice(0, 120) || 'image';
  if (!/\.[a-z0-9]{1,8}$/i.test(fileName)) {
    const extension = EXTENSION_BY_MIME[mime];
    if (extension) fileName = `${fileName}.${extension}`;
  }
  const validation = validateUpload({ name: fileName, type: mime, size });
  if (!validation.ok) throw new Error(validation.error);
  const dataUrl = await readAsDataUrl(blob);
  const dimensions = await measureImage(dataUrl);
  const asset: Asset = {
    id: createId('asset'),
    name: fileName,
    mime: validation.mime,
    size,
    width: dimensions.width,
    height: dimensions.height,
    createdAt: Date.now(),
    dataUrl,
  };
  if (source) asset.source = source;
  return asset;
}

/**
 * Import a picture from a public link. The hosted worker fetches the file so links that
 * block cross-origin reads still work in the browser and the desktop app.
 */
export async function importImageFromUrl(
  rawUrl: string,
  options?: { name?: string; source?: Asset['source'] },
): Promise<Asset> {
  const value = String(rawUrl || '').trim();
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('Enter a link that starts with http:// or https://.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Enter a link that starts with http:// or https://.');
  }
  let response: Response;
  try {
    response = await fetch(`${apiOrigin}/api/import-image?url=${encodeURIComponent(parsed.toString())}`);
  } catch {
    throw new Error('Could not reach the importer. Check your internet connection, then try again.');
  }
  if (!response.ok) {
    let message = `The importer answered ${response.status}.`;
    try {
      const data = (await response.json()) as { error?: unknown };
      if (data && typeof data.error === 'string' && data.error.trim()) message = data.error;
    } catch {
      // Not JSON.
    }
    throw new Error(message);
  }
  const blob = await response.blob();
  let headerName = '';
  try {
    headerName = decodeURIComponent(response.headers.get('x-image-name') || '');
  } catch {
    headerName = '';
  }
  const fromUrl = parsed.pathname.split('/').filter(Boolean).pop() || '';
  let urlName = fromUrl;
  try {
    urlName = decodeURIComponent(fromUrl);
  } catch {
    // Keep the raw name.
  }
  const name = options?.name?.trim() || headerName || urlName || 'Imported picture';
  return blobToAsset(blob, name, blob.size, options?.source);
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
