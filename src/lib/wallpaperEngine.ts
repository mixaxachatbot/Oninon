import { apiOrigin } from './api';

export interface WallpaperEngineLink {
  title: string;
  imageUrl: string;
  workshopId?: string;
}

/** True for Steam Workshop links and direct links to a wallpaper picture. */
export function isWallpaperEngineLink(value: string): boolean {
  const text = String(value || '').trim();
  if (!/^https?:\/\//i.test(text)) return false;
  return /steamcommunity\.com|steampowered\.com|steamuserimages|\.(png|jpe?g|webp|avif|bmp|gif)(\?|$)/i.test(
    text,
  );
}

/**
 * Ask the hosted worker for the title and preview picture of a Wallpaper Engine item.
 * Steam Workshop items work through the public Steam Web API. A direct picture link
 * also works. Steam `.pkg` and scene files cannot be converted, so Oninon imports
 * the wallpaper picture (the preview picture for Workshop items).
 */
export async function resolveWallpaperEngineLink(rawUrl: string): Promise<WallpaperEngineLink> {
  const value = String(rawUrl || '').trim();
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('Enter a Wallpaper Engine Workshop link, or a direct link to the picture.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Enter a link that starts with http:// or https://.');
  }
  let response: Response;
  try {
    response = await fetch(
      `${apiOrigin}/api/wallpaper-engine?url=${encodeURIComponent(parsed.toString())}`,
    );
  } catch {
    throw new Error('Could not reach the importer. Check your internet connection, then try again.');
  }
  let data: { ok?: unknown; title?: unknown; imageUrl?: unknown; workshopId?: unknown; error?: unknown } = {};
  try {
    data = (await response.json()) as typeof data;
  } catch {
    // Not JSON.
  }
  if (!response.ok || data.ok !== true || typeof data.imageUrl !== 'string') {
    throw new Error(
      typeof data.error === 'string' && data.error.trim()
        ? data.error
        : `The importer could not read that link (${response.status}).`,
    );
  }
  return {
    title: typeof data.title === 'string' && data.title.trim() ? data.title.trim() : 'Wallpaper Engine import',
    imageUrl: data.imageUrl,
    workshopId: typeof data.workshopId === 'string' ? data.workshopId : undefined,
  };
}
