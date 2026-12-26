import type { CommunityItem, Scene } from '../types';
import { sanitizeScene } from './scene';

const PROD_ORIGIN = 'https://oninon.freebuff.site';
const HOSTED_ORIGINS = new Set([
  PROD_ORIGIN,
  'https://backround-maker-u9pzqx.freebuff.site',
  'https://backround-maker-u9pzqx-preview.freebuff.site',
]);

/** Public Oninon pages shown on the sign-in page and in Settings → Help & about. */
export const GITHUB_URL = 'https://github.com/mixaxachatbot/backround-maker';
export const TIKTOK_URL = 'https://www.tiktok.com/@oninon_app';

/** Signed-in accounts that can post wallpapers to the main page. */
export const ADMIN_EMAILS = ['miguelbazarny@gmail.com'];

export function isAdmin(user: SessionUser | null | undefined): boolean {
  const email = user?.email?.trim().toLowerCase();
  return Boolean(email && ADMIN_EMAILS.includes(email));
}

export interface SessionUser {
  sub: string;
  email?: string;
  name?: string;
  picture?: string;
}

export interface AdminAccount {
  sub: string;
  name: string;
  email: string;
  picture: string | null;
  firstSeen: number;
  lastSeen: number;
  signIns: number;
  country: string;
  city: string;
  region: string;
  timezone: string;
  ip: string;
  browser: string;
  os: string;
  device: string;
  userAgent: string;
  banned: boolean;
  bannedAt: number | null;
  bannedBy: string | null;
  admin: boolean;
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

interface DesktopAuthBridge {
  getAuthToken?: () => Promise<string | null>;
}

function desktopAuthBridge(): DesktopAuthBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as unknown as { oninon?: DesktopAuthBridge }).oninon;
  return bridge && typeof bridge.getAuthToken === 'function' ? bridge : null;
}

function desktopClient(): boolean {
  return typeof window !== 'undefined' && Boolean((window as unknown as { oninon?: unknown }).oninon);
}

/** The desktop app sends the account token from the main process as a bearer header. */
async function authHeaders(): Promise<Record<string, string>> {
  const bridge = desktopAuthBridge();
  if (!bridge || !bridge.getAuthToken) return {};
  try {
    const token = await bridge.getAuthToken();
    return token ? { authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

/** Account sign-in works in the desktop app and on the hosted web app (production and preview). */
export const authAvailable =
  typeof window !== 'undefined' && (desktopClient() || HOSTED_ORIGINS.has(currentOrigin()));

/** The hosted worker API. Other hosts (dev server, desktop app) call the live site. */
export const apiOrigin =
  typeof window !== 'undefined' && HOSTED_ORIGINS.has(currentOrigin()) ? currentOrigin() : PROD_ORIGIN;

export function signInUrl(returnTo = '/#settings'): string {
  return `${apiOrigin}/signin?returnTo=${encodeURIComponent(returnTo)}`;
}

export function signOutUrl(): string {
  return `${apiOrigin}/auth/signout`;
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
    const headers = await authHeaders();
    const response = await fetch(`${apiOrigin}/auth/session`, {
      credentials: desktopClient() ? 'omit' : 'include',
      headers,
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
  featured?: unknown;
  createdAt?: unknown;
  scene?: unknown;
}

export async function fetchCommunity(signal?: AbortSignal): Promise<CommunityItem[]> {
  const response = await fetch(`${apiOrigin}/api/community`, { signal, cache: 'no-store' });
  return parseCommunity(response);
}

/** Wallpapers that an admin posted to the main page. */
export async function fetchFeaturedCommunity(signal?: AbortSignal): Promise<CommunityItem[]> {
  const response = await fetch(`${apiOrigin}/api/community?featured=1`, { signal, cache: 'no-store' });
  return parseCommunity(response);
}

async function parseCommunity(response: Response): Promise<CommunityItem[]> {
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
      featured: raw.featured === true,
      createdAt: typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : 0,
      scene,
    });
  }
  return items;
}

export async function shareCommunityScene(
  scene: Scene,
  user: SessionUser,
  options?: { featured?: boolean },
): Promise<CommunityItem> {
  const body = {
    name: scene.name.trim() || 'Untitled scene',
    tagline: scene.tagline ?? '',
    category: scene.category,
    scene: { ...scene, image: null },
    author: user.name ?? '',
    featured: options?.featured === true,
  };
  const response = await fetch(`${apiOrigin}/api/community`, {
    method: 'POST',
    credentials: desktopClient() ? 'omit' : 'include',
    headers: { 'content-type': 'application/json', ...(await authHeaders()) },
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
    featured: raw.featured === true,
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

/** Admin only: every account that signed in, with its last place and device. */
export async function fetchAdminAccounts(): Promise<AdminAccount[]> {
  const response = await fetch(`${apiOrigin}/api/admin/accounts`, {
    credentials: desktopClient() ? 'omit' : 'include',
    headers: await authHeaders(),
    cache: 'no-store',
  });
  const data = await readJson<{ accounts?: unknown }>(response);
  if (!Array.isArray(data.accounts)) return [];
  return (data.accounts as AdminAccount[]).filter(
    (account) => Boolean(account) && typeof account.sub === 'string',
  );
}

/** Admin only: ban or unban an account. */
export async function setAccountBanned(sub: string, banned: boolean): Promise<void> {
  const response = await fetch(`${apiOrigin}/api/admin/accounts/ban`, {
    method: 'POST',
    credentials: desktopClient() ? 'omit' : 'include',
    headers: { 'content-type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify({ sub, banned }),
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
