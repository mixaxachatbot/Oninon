import type { CommunityItem, Scene } from '../types';
import { sanitizeScene } from './scene';

const PROD_ORIGIN = 'https://backround-maker-u9pzqx.freebuff.site';
const HOSTED_ORIGINS = new Set([PROD_ORIGIN, 'https://backround-maker-u9pzqx-preview.freebuff.site']);

export interface SessionUser {
  sub: string;
  email?: string;
  name?: string;
  picture?: string;
}

export interface ErrorReportPayload {
  message: string;
  details: string;
  page: string;
  version: string;
  platform: string;
  logs: Array<{ message: string; source: string; time: number }>;
}

function currentOrigin(): string {
  return typeof window === 'undefined' ? '' : window.location.origin;
}

function desktopClient(): boolean {
  return typeof window !== 'undefined' && Boolean((window as unknown as { oninon?: unknown }).oninon);
}

/** Sign in with Freebuff works on the hosted web app (production and preview). */
export const authAvailable =
  typeof window !== 'undefined' && !desktopClient() && HOSTED_ORIGINS.has(currentOrigin());

/** The hosted worker API. Other hosts (dev server, desktop app) call the live site. */
export const apiOrigin =
  typeof window !== 'undefined' && HOSTED_ORIGINS.has(currentOrigin()) ? currentOrigin() : PROD_ORIGIN;

export function signInUrl(returnTo = '/#settings'): string {
  return `${apiOrigin}/auth/freebuff/signin?returnTo=${encodeURIComponent(returnTo)}`;
}

export function signOutUrl(): string {
  return `${apiOrigin}/auth/freebuff/signout`;
}

async function errorText(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: unknown };
    if (data && typeof data.error === 'string' && data.error.trim()) return data.error;
  } catch {
    // Not JSON.
  }
  return `The server answered ${response.status}.`;
}

async function readJson<T>(response: Response): Promise<T> {
  if (!response.ok) throw new Error(await errorText(response));
  return (await response.json()) as T;
}

export async function fetchSession(): Promise<SessionUser | null> {
  if (!authAvailable) return null;
  try {
    const response = await fetch(`${apiOrigin}/auth/freebuff/session`, {
      credentials: 'include',
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { user?: SessionUser | null };
    if (!data || !data.user || typeof data.user.sub !== 'string') return null;
    return data.user;
  } catch {
    return null;
  }
}

interface RawCommunityItem {
  id?: unknown;
  name?: unknown;
  tagline?: unknown;
  category?: unknown;
  author?: unknown;
  authorPicture?: unknown;
  likes?: unknown;
  createdAt?: unknown;
  scene?: unknown;
}

export async function fetchCommunity(signal?: AbortSignal): Promise<CommunityItem[]> {
  const response = await fetch(`${apiOrigin}/api/community`, { signal, cache: 'no-store' });
  const data = await readJson<{ items?: RawCommunityItem[] }>(response);
  const items: CommunityItem[] = [];
  for (const raw of Array.isArray(data.items) ? data.items : []) {
    if (!raw || typeof raw.id !== 'string') continue;
    const scene = sanitizeScene(raw.scene);
    if (!scene) continue;
    const picture =
      typeof raw.authorPicture === 'string' && raw.authorPicture.startsWith('https://')
        ? raw.authorPicture
        : null;
    items.push({
      id: raw.id,
      name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : scene.name,
      tagline: typeof raw.tagline === 'string' ? raw.tagline : '',
      category: typeof raw.category === 'string' ? raw.category : scene.category,
      author: typeof raw.author === 'string' && raw.author.trim() ? raw.author : 'Oninon user',
      authorPicture: picture,
      likes: typeof raw.likes === 'number' && Number.isFinite(raw.likes) ? raw.likes : 0,
      createdAt: typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : 0,
      scene,
    });
  }
  return items;
}

export async function shareCommunityScene(
  scene: Scene,
  user: SessionUser,
): Promise<CommunityItem> {
  const body = {
    name: scene.name.trim() || 'Untitled scene',
    tagline: scene.tagline ?? '',
    category: scene.category,
    scene: { ...scene, image: null },
    author: user.name ?? '',
  };
  const response = await fetch(`${apiOrigin}/api/community`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await readJson<{ item?: RawCommunityItem }>(response);
  const raw = data.item;
  const clean = sanitizeScene(raw && raw.scene);
  if (!raw || typeof raw.id !== 'string' || !clean) {
    throw new Error('The server did not send the shared scene back.');
  }
  return {
    id: raw.id,
    name: clean.name,
    tagline: raw.tagline && typeof raw.tagline === 'string' ? raw.tagline : '',
    category: clean.category,
    author: typeof raw.author === 'string' ? raw.author : 'Oninon user',
    authorPicture: typeof raw.authorPicture === 'string' ? raw.authorPicture : null,
    likes: 0,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
    scene: clean,
  };
}

export async function likeCommunityScene(id: string): Promise<void> {
  const response = await fetch(`${apiOrigin}/api/community/like`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id }),
  });
  await readJson<{ ok?: boolean }>(response);
}

export async function submitErrorReport(payload: ErrorReportPayload): Promise<{ ok: boolean; id?: string }> {
  const response = await fetch(`${apiOrigin}/api/errors`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return readJson<{ ok: boolean; id?: string }>(response);
}
