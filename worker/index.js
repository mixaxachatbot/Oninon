/**
 * Oninon hosted worker.
 *
 * Serves the static web app plus:
 *   /signin              Oninon sign-in page (Google, GitHub and Freebuff buttons)
 *   /auth/freebuff/*     Session routes handled by @freebuff/auth
 *   /auth/desktop/*      Browser sign-in handoff for the desktop app (loopback callback)
 *   /api/community       Shared community wallpapers (D1)
 *   /api/community/like  Like a shared wallpaper
 *   /api/import-image    Fetch a picture from a URL for the wallpaper importer
 *   /api/wallpaper-engine Find the title and preview picture of a Wallpaper Engine item
 *   /api/errors          Error reports from the app (D1)
 *   /api/admin/accounts  Admin only: accounts, last place, device and software (D1)
 *   /api/admin/accounts/ban  Admin only: ban or unban an account (D1)
 *
 * The desktop app and other static hosts call these API routes cross-origin. Reads and
 * error reports are open; sharing a scene requires a signed-in Freebuff account.
 */
import { createFreebuffAuth, isSameOriginRequest } from '@freebuff/auth';

const STYLES = new Set([
  'gradient',
  'dunes',
  'peaks',
  'ribbons',
  'bloom',
  'ocean',
  'aurora',
  'eclipse',
  'topography',
  'spheres',
  'swirl',
  'hills',
  'silk',
  'aura',
]);
const CATEGORIES = new Set(['Abstract', 'Nature', 'Retro', 'Space', 'Minimal', 'Custom']);

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type, authorization',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
  'access-control-expose-headers': 'x-image-name',
};

/** Signed-in accounts that can post wallpapers to the main page. */
const ADMIN_EMAILS = new Set(['miguelbazarny@gmail.com']);

/** Public Oninon pages shown on the sign-in page. */
const GITHUB_URL = 'https://github.com/mixaxachatbot/backround-maker';
const TIKTOK_URL = 'https://www.tiktok.com/@oninon_app';

function isAdmin(user) {
  return Boolean(
    user && typeof user.email === 'string' && ADMIN_EMAILS.has(user.email.trim().toLowerCase()),
  );
}

/** Decode a percent-encoded header value. Cloudflare encodes city and region headers. */
function safeDecode(value) {
  if (!value) return '';
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Read the browser, system and device type from the User-Agent header. */
function describeClient(request) {
  const ua = cleanText(request.headers.get('user-agent') || '', 400);
  let browser = 'Unknown browser';
  if (/Oninon|Tauri/i.test(ua)) {
    browser = 'Oninon desktop app';
  } else {
    const browsers = [
      [/Edg(?:A|iOS)?\/([\d.]+)/, 'Microsoft Edge'],
      [/OPR\/([\d.]+)/, 'Opera'],
      [/SamsungBrowser\/([\d.]+)/, 'Samsung Internet'],
      [/Firefox\/([\d.]+)/, 'Firefox'],
      [/FxiOS\/([\d.]+)/, 'Firefox'],
      [/CriOS\/([\d.]+)/, 'Chrome'],
      [/Chrome\/([\d.]+)/, 'Chrome'],
      [/Version\/([\d.]+).*Safari/, 'Safari'],
    ];
    for (const [pattern, name] of browsers) {
      const match = ua.match(pattern);
      if (match) {
        browser = `${name} ${match[1].split('.')[0]}`;
        break;
      }
    }
  }
  let os = 'Unknown system';
  let match;
  if ((match = ua.match(/Windows NT ([\d.]+)/))) {
    const versions = {
      '10.0': 'Windows 10 or 11',
      '6.3': 'Windows 8.1',
      '6.2': 'Windows 8',
      '6.1': 'Windows 7',
    };
    os = versions[match[1]] || `Windows NT ${match[1]}`;
  } else if ((match = ua.match(/Android ([\d.]+)/))) {
    os = `Android ${match[1].split('.')[0]}`;
  } else if ((match = ua.match(/(?:iPhone OS|CPU OS) ([\d_]+)/))) {
    os = `iOS ${match[1].replace(/_/g, '.').split('.').slice(0, 2).join('.')}`;
  } else if ((match = ua.match(/Mac OS X ([\d_.]+)/))) {
    const version = match[1].replace(/_/g, '.');
    os = version.startsWith('10.15') ? 'macOS 10.15' : `macOS ${version.split('.').slice(0, 2).join('.')}`;
  } else if (/CrOS/.test(ua)) {
    os = 'ChromeOS';
  } else if (/Linux/.test(ua)) {
    os = 'Linux';
  }
  let device = 'Computer';
  if (/iPad|Tablet|PlayBook|Silk|Android(?!.*Mobile)/i.test(ua)) device = 'Tablet';
  else if (/Mobi|iPhone|iPod|Android/i.test(ua)) device = 'Phone';
  return { browser: cleanText(browser, 60), os: cleanText(os, 60), device, userAgent: ua };
}

/** Read the country, city, time zone and IP from the Cloudflare request data. */
function describePlace(request) {
  const cf = request.cf && typeof request.cf === 'object' ? request.cf : {};
  const header = (name) => request.headers.get(name) || '';
  const pick = (...values) => {
    for (const value of values) {
      const text = safeDecode(cleanText(typeof value === 'string' ? value : '', 120)).trim();
      if (text) return text;
    }
    return '';
  };
  const ip =
    cleanText(header('cf-connecting-ip'), 60) ||
    cleanText(header('x-forwarded-for').split(',')[0], 60) ||
    cleanText(header('x-real-ip'), 60);
  return {
    country: pick(cf.country, header('cf-ipcountry')).toUpperCase().slice(0, 4),
    city: pick(cf.city, header('cf-ipcity')).slice(0, 80),
    region: pick(cf.region, header('cf-region')).slice(0, 80),
    timezone: pick(cf.timezone, header('cf-timezone')).slice(0, 60),
    ip,
  };
}

/** Save or update an account with its last place and device. Never fails the request. */
async function touchAccount(env, user, request, signIn) {
  if (!env.DB || !user || !user.sub || typeof user.sub !== 'string') return;
  try {
    await ensureSchema(env);
    const client = describeClient(request);
    const place = describePlace(request);
    const now = Date.now();
    await env.DB.prepare(
      `INSERT INTO accounts
       (sub, name, email, picture, first_seen, last_seen, sign_ins, country, city, region, timezone, ip, browser, os, device, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(sub) DO UPDATE SET
         name = excluded.name,
         email = excluded.email,
         picture = excluded.picture,
         last_seen = excluded.last_seen,
         sign_ins = accounts.sign_ins + excluded.sign_ins,
         country = CASE WHEN excluded.country != '' THEN excluded.country ELSE accounts.country END,
         city = CASE WHEN excluded.city != '' THEN excluded.city ELSE accounts.city END,
         region = CASE WHEN excluded.region != '' THEN excluded.region ELSE accounts.region END,
         timezone = CASE WHEN excluded.timezone != '' THEN excluded.timezone ELSE accounts.timezone END,
         ip = CASE WHEN excluded.ip != '' THEN excluded.ip ELSE accounts.ip END,
         browser = CASE WHEN excluded.browser != '' THEN excluded.browser ELSE accounts.browser END,
         os = CASE WHEN excluded.os != '' THEN excluded.os ELSE accounts.os END,
         device = excluded.device,
         user_agent = CASE WHEN excluded.user_agent != '' THEN excluded.user_agent ELSE accounts.user_agent END`,
    )
      .bind(
        user.sub,
        cleanText(user.name, 60),
        cleanText(user.email, 120),
        user.picture || null,
        now,
        now,
        signIn ? 1 : 0,
        place.country,
        place.city,
        place.region,
        place.timezone,
        place.ip,
        client.browser,
        client.os,
        client.device,
        client.userAgent,
      )
      .run();
  } catch {
    // Account tracking must never break sign-in or the app.
  }
}

async function isAccountBanned(env, sub) {
  if (!env.DB || !sub) return false;
  try {
    await ensureSchema(env);
    const row = await env.DB.prepare('SELECT banned FROM accounts WHERE sub = ?').bind(sub).first();
    return Boolean(row && Number(row.banned) === 1);
  } catch {
    return false;
  }
}

function rowToAccount(row) {
  return {
    sub: row.sub,
    name: row.name || '',
    email: row.email || '',
    picture: row.picture || null,
    firstSeen: Number(row.first_seen) || 0,
    lastSeen: Number(row.last_seen) || 0,
    signIns: Number(row.sign_ins) || 0,
    country: row.country || '',
    city: row.city || '',
    region: row.region || '',
    timezone: row.timezone || '',
    ip: row.ip || '',
    browser: row.browser || '',
    os: row.os || '',
    device: row.device || '',
    userAgent: row.user_agent || '',
    banned: Number(row.banned) === 1,
    bannedAt: row.banned_at ? Number(row.banned_at) : null,
    bannedBy: row.banned_by || null,
    admin: isAdmin({ sub: row.sub, email: row.email }),
  };
}

/** Only signed-in admins pass this gate. */
async function requireAdmin(request, env, auth) {
  const user = await getAnyUser(request, env, auth);
  if (!user) return { user: null, response: json({ error: 'Sign in to use the admin tools.' }, 401) };
  if (!isAdmin(user)) return { user: null, response: json({ error: 'Only an admin can use this.' }, 403) };
  return { user, response: null };
}

const MAX_IMPORT_BYTES = 25 * 1024 * 1024;
const IMPORT_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/avif',
  'image/bmp',
  'image/gif',
]);

/** Only public http(s) links. Local and private network hosts are refused. */
function parseImportUrl(value) {
  let parsed;
  try {
    parsed = new URL(String(value || '').trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return null;
  if (host.startsWith('[') || host.includes(':')) return null;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    const parts = host.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127 || a >= 224) return null;
    if (a === 169 && b === 254) return null;
    if (a === 192 && b === 168) return null;
    if (a === 172 && b >= 16 && b <= 31) return null;
  }
  return parsed;
}

function nameFromUrl(parsed) {
  const last = parsed.pathname.split('/').filter(Boolean).pop() || 'wallpaper';
  try {
    return decodeURIComponent(last).slice(0, 120);
  } catch {
    return last.slice(0, 120);
  }
}

function decodeEntities(text) {
  return String(text || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

/** Proxy a public image so the app can import it even when the host blocks cross-origin reads. */
async function importImage(rawUrl) {
  const parsed = parseImportUrl(rawUrl);
  if (!parsed) {
    return json({ error: 'Enter a link that starts with http:// or https://.' }, 400);
  }
  let response;
  try {
    response = await fetch(parsed.toString(), {
      redirect: 'follow',
      headers: { accept: 'image/*,*/*;q=0.5', 'user-agent': 'Oninon' },
    });
  } catch {
    return json({ error: 'That link could not be reached. Check the link and try again.' }, 502);
  }
  if (!response.ok) {
    return json({ error: `The site answered ${response.status}. Check the link and try again.` }, 502);
  }
  const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!IMPORT_IMAGE_TYPES.has(type)) {
    return json(
      { error: 'That link is not a supported image. Use a direct link to a PNG, JPG, WebP, AVIF, BMP or GIF file.' },
      415,
    );
  }
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > MAX_IMPORT_BYTES) return json({ error: 'That image is larger than 25 MB.' }, 413);
  let buffer;
  try {
    buffer = await response.arrayBuffer();
  } catch {
    return json({ error: 'The image could not be read from that link.' }, 502);
  }
  if (buffer.byteLength === 0) return json({ error: 'That link returned an empty file.' }, 400);
  if (buffer.byteLength > MAX_IMPORT_BYTES) return json({ error: 'That image is larger than 25 MB.' }, 413);
  return new Response(buffer, {
    headers: {
      'content-type': type,
      'cache-control': 'no-store',
      'x-image-name': encodeURIComponent(nameFromUrl(parsed)),
      ...CORS_HEADERS,
    },
  });
}

function workshopId(value) {
  const text = String(value || '');
  const match = text.match(/[?&]id=(\d{4,20})/) || text.trim().match(/^(\d{6,20})$/);
  return match ? match[1] : null;
}

/** Find the title and preview picture of a Wallpaper Engine item (Steam Workshop) or a picture link. */
async function resolveWallpaperEngine(rawUrl) {
  const parsed = parseImportUrl(rawUrl);
  if (!parsed) {
    return json(
      { error: 'Enter a Wallpaper Engine Workshop link, or a direct link to the wallpaper picture.' },
      400,
    );
  }
  const id = workshopId(rawUrl);
  if (id && /(^|\.)steamcommunity\.com$/i.test(parsed.hostname)) {
    try {
      const response = await fetch(
        'https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/',
        {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ itemcount: '1', 'publishedfileids[0]': id }).toString(),
        },
      );
      if (response.ok) {
        const data = await response.json();
        const list = data && data.response && data.response.publishedfiledetails;
        const detail = Array.isArray(list) ? list[0] : null;
        if (
          detail &&
          Number(detail.result) === 1 &&
          typeof detail.preview_url === 'string' &&
          /^https:\/\//.test(detail.preview_url)
        ) {
          return json({
            ok: true,
            title: cleanText(detail.title, 80) || `Workshop item ${id}`,
            imageUrl: detail.preview_url,
            workshopId: id,
          });
        }
      }
    } catch {
      // Fall back to reading the page below.
    }
  }
  let response;
  try {
    response = await fetch(parsed.toString(), {
      redirect: 'follow',
      headers: { accept: 'text/html,image/*;q=0.9', 'user-agent': 'Oninon' },
    });
  } catch {
    return json({ error: 'That link could not be reached. Check the link and try again.' }, 502);
  }
  if (!response.ok) {
    return json({ error: `The site answered ${response.status}. Check the link and try again.` }, 502);
  }
  const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (type.startsWith('image/')) {
    return json({
      ok: true,
      title: cleanText(nameFromUrl(parsed).replace(/\.[a-z0-9]{1,8}$/i, ''), 80) || 'Imported picture',
      imageUrl: parsed.toString(),
    });
  }
  const html = (await response.text()).slice(0, 500000);
  const imageMeta =
    html.match(/<meta[^>]+(?:property|name)=["']og:image["'][^>]*content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']og:image["']/i);
  if (!imageMeta) {
    return json(
      { error: 'No preview picture was found on that page. Use a Steam Workshop link, or a direct link to the picture.' },
      404,
    );
  }
  let imageUrl;
  try {
    imageUrl = new URL(decodeEntities(imageMeta[1]), parsed).toString();
  } catch {
    return json({ error: 'The preview picture link is not valid.' }, 400);
  }
  if (!/^https?:\/\//.test(imageUrl)) {
    return json({ error: 'The preview picture link is not valid.' }, 400);
  }
  const titleMeta =
    html.match(/<meta[^>]+(?:property|name)=["']og:title["'][^>]*content=["']([^"']+)["']/i) ||
    html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const title = titleMeta ? cleanText(decodeEntities(titleMeta[1]), 80) : '';
  return json({ ok: true, title: title || 'Wallpaper Engine import', imageUrl });
}

const SEED_ITEMS = [
  {
    id: 'seed-violet-ridges',
    author: 'Oninon team',
    name: 'Purple Hills',
    tagline: 'Purple hills at night. It does not move.',
    category: 'Nature',
    likes: 12,
    scene: {
      colors: ['#1c1030', '#7d3f6e', '#ffb88c'],
      style: 'hills',
      animated: false,
      angle: 130,
      speed: 0.5,
      vignette: 0.34,
      grain: 0.028,
      seed: 412,
      effects: { orbs: { enabled: true, opacity: 0.18, count: 2, size: 0.9 } },
    },
  },
  {
    id: 'seed-honey-fold',
    author: 'Oninon team',
    name: 'Orange Folds',
    tagline: 'Orange folded cloth. It does not move.',
    category: 'Abstract',
    likes: 9,
    scene: {
      colors: ['#2a1206', '#e0702a', '#fff0b8'],
      style: 'silk',
      animated: false,
      angle: 125,
      speed: 0.5,
      vignette: 0.32,
      grain: 0.03,
      seed: 163,
      effects: { orbs: { enabled: true, opacity: 0.18, count: 2, size: 0.95 } },
    },
  },
  {
    id: 'seed-midnight-aura',
    author: 'Oninon team',
    name: 'Silver Moon Glow',
    tagline: 'Silver light in a dark night sky. It does not move.',
    category: 'Space',
    likes: 7,
    scene: {
      colors: ['#050b1a', '#22375e', '#d7e4ff'],
      style: 'aura',
      animated: false,
      angle: 140,
      speed: 0.5,
      vignette: 0.38,
      grain: 0.024,
      seed: 233,
      effects: { orbs: { enabled: true, opacity: 0.16, count: 3, size: 1.0 } },
    },
  },
  {
    id: 'seed-northern-flow',
    author: 'Oninon team',
    name: 'Green Sky Lights',
    tagline: 'Green light moves in the night sky.',
    category: 'Nature',
    likes: 15,
    scene: {
      colors: ['#03140f', '#0a4633', '#86dd68'],
      style: 'aurora',
      animated: true,
      angle: 155,
      speed: 0.75,
      vignette: 0.52,
      grain: 0.06,
      seed: 53,
      effects: {
        particles: { enabled: true, opacity: 0.8, count: 120, size: 0.75 },
        orbs: { enabled: true, opacity: 0.2, count: 3, size: 0.8 },
      },
    },
  },
];

let state = { key: '', handler: null, auth: null };
let schemaReady = false;

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...CORS_HEADERS,
      ...extra,
    },
  });
}

function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

function num(value, min, max, fallback) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
}

function validColor(value) {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
}

function cleanEffects(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const part = (value) => (value && typeof value === 'object' ? value : {});
  const waves = part(src.waves);
  const orbs = part(src.orbs);
  const particles = part(src.particles);
  const grid = part(src.grid);
  return {
    waves: {
      enabled: Boolean(waves.enabled),
      opacity: num(waves.opacity, 0, 1, 0.7),
      intensity: num(waves.intensity, 0, 1, 0.6),
    },
    orbs: {
      enabled: Boolean(orbs.enabled),
      opacity: num(orbs.opacity, 0, 1, 0.45),
      count: Math.round(num(orbs.count, 1, 12, 5)),
      size: num(orbs.size, 0.3, 1.8, 1),
    },
    particles: {
      enabled: Boolean(particles.enabled),
      opacity: num(particles.opacity, 0, 1, 0.7),
      count: Math.round(num(particles.count, 10, 280, 90)),
      size: num(particles.size, 0.2, 2, 0.6),
    },
    grid: {
      enabled: Boolean(grid.enabled),
      opacity: num(grid.opacity, 0, 1, 0.75),
      horizon: num(grid.horizon, 0.2, 0.85, 0.6),
      glow: num(grid.glow, 0, 1, 0.7),
    },
  };
}

/** Keep only the safe, local parts of a shared scene. Uploaded images stay on the user's device. */
function cleanScene(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const colors =
    Array.isArray(raw.colors) && raw.colors.length === 3 && raw.colors.every(validColor)
      ? raw.colors.map((color) => color.toLowerCase())
      : null;
  if (!colors) return null;
  const name = cleanText(raw.name, 80) || 'Community scene';
  const now = Date.now();
  const style = STYLES.has(raw.style) ? raw.style : 'gradient';
  const category = CATEGORIES.has(raw.category) ? raw.category : 'Custom';
  const scene = {
    id: 'community-scene',
    name,
    category,
    colors,
    style,
    animated: typeof raw.animated === 'boolean' ? raw.animated : true,
    angle: num(raw.angle, 0, 360, 140),
    image: null,
    effects: cleanEffects(raw.effects),
    speed: num(raw.speed, 0.1, 2.5, 1),
    vignette: num(raw.vignette, 0, 1, 0.4),
    grain: num(raw.grain, 0, 0.3, 0.05),
    seed: Math.round(num(raw.seed, 1, 2147483647, 1)),
    createdAt: num(raw.createdAt, 0, 8.64e15, now),
    updatedAt: num(raw.updatedAt, 0, 8.64e15, now),
  };
  const tagline = cleanText(raw.tagline, 140);
  if (tagline) scene.tagline = tagline;
  return scene;
}

async function ensureSchema(env) {
  const db = env.DB;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS community (
        id TEXT PRIMARY KEY,
        owner TEXT NOT NULL,
        author_name TEXT NOT NULL,
        author_picture TEXT,
        name TEXT NOT NULL,
        tagline TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'Custom',
        scene_json TEXT NOT NULL,
        likes INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      )`,
    )
    .run();
  try {
    await db.prepare('ALTER TABLE community ADD COLUMN featured INTEGER NOT NULL DEFAULT 0').run();
  } catch {
    // The column already exists.
  }
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS error_reports (
        id TEXT PRIMARY KEY,
        message TEXT NOT NULL,
        details TEXT NOT NULL DEFAULT '',
        page TEXT NOT NULL DEFAULT '',
        app_version TEXT NOT NULL DEFAULT '',
        platform TEXT NOT NULL DEFAULT '',
        logs_json TEXT NOT NULL DEFAULT '[]',
        user_sub TEXT,
        created_at INTEGER NOT NULL
      )`,
    )
    .run();
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS accounts (
        sub TEXT PRIMARY KEY,
        name TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        picture TEXT,
        first_seen INTEGER NOT NULL,
        last_seen INTEGER NOT NULL,
        sign_ins INTEGER NOT NULL DEFAULT 0,
        country TEXT NOT NULL DEFAULT '',
        city TEXT NOT NULL DEFAULT '',
        region TEXT NOT NULL DEFAULT '',
        timezone TEXT NOT NULL DEFAULT '',
        ip TEXT NOT NULL DEFAULT '',
        browser TEXT NOT NULL DEFAULT '',
        os TEXT NOT NULL DEFAULT '',
        device TEXT NOT NULL DEFAULT '',
        user_agent TEXT NOT NULL DEFAULT '',
        banned INTEGER NOT NULL DEFAULT 0,
        banned_at INTEGER,
        banned_by TEXT
      )`,
    )
    .run();
  if (!schemaReady) {
    const count = await db.prepare('SELECT COUNT(*) AS n FROM community').first();
    if (!count || Number(count.n) === 0) {
      const base = Date.now();
      let offset = 0;
      for (const item of SEED_ITEMS) {
        offset += 1;
        await db
          .prepare(
            `INSERT OR IGNORE INTO community
             (id, owner, author_name, author_picture, name, tagline, category, scene_json, likes, created_at)
             VALUES (?, 'system', ?, NULL, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            item.id,
            item.author,
            item.name,
            item.tagline,
            item.category,
            JSON.stringify({ ...item.scene, name: item.name, tagline: item.tagline, category: item.category }),
            item.likes,
            base - offset * 3600_000,
          )
          .run();
      }
    }
    // Keep the starter scenes on the current simple names.
    for (const item of SEED_ITEMS) {
      await db
        .prepare(
          `UPDATE community SET name = ?, tagline = ?, scene_json = ? WHERE id = ? AND owner = 'system'`,
        )
        .bind(
          item.name,
          item.tagline,
          JSON.stringify({ ...item.scene, name: item.name, tagline: item.tagline, category: item.category }),
          item.id,
        )
        .run();
    }
    schemaReady = true;
  }
}

function rowToItem(row) {
  if (!row) return null;
  let scene;
  try {
    scene = JSON.parse(row.scene_json);
  } catch {
    return null;
  }
  if (!scene || typeof scene !== 'object' || Array.isArray(scene)) return null;
  const item = {
    id: row.id,
    name: row.name,
    tagline: row.tagline || '',
    category: row.category || 'Custom',
    author: row.author_name || 'Oninon user',
    authorPicture: row.author_picture || null,
    likes: Number(row.likes) || 0,
    featured: Number(row.featured) === 1,
    createdAt: Number(row.created_at) || 0,
    scene: {
      ...scene,
      id: `community-${row.id}`,
      name: row.name,
      category: row.category || scene.category || 'Custom',
    },
  };
  if (row.tagline) item.scene.tagline = row.tagline;
  else delete item.scene.tagline;
  return item;
}

/** True for same-site browser posts, and for requests with no browser origin (desktop app, tests). */
function isTrustedWrite(request, env) {
  if (env.APP_ORIGIN && isSameOriginRequest(request, env.APP_ORIGIN)) return true;
  const origin = request.headers.get('Origin');
  return !origin || origin === 'null' || origin.startsWith('file:');
}

async function readJson(request, limit) {
  const raw = await request.text();
  if (raw.length > limit) throw Object.assign(new Error('That request is too large.'), { status: 413 });
  try {
    return JSON.parse(raw);
  } catch {
    throw Object.assign(new Error('The request is not valid JSON.'), { status: 400 });
  }
}

async function handleApi(request, env, auth) {
  const url = new URL(request.url);
  const path = url.pathname;

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (path === '/api/health') {
    return json({ ok: true, db: Boolean(env.DB), auth: Boolean(auth) });
  }
  if (path === '/api/import-image' && request.method === 'GET') {
    return importImage(url.searchParams.get('url') || '');
  }
  if (path === '/api/wallpaper-engine' && request.method === 'GET') {
    return resolveWallpaperEngine(url.searchParams.get('url') || '');
  }
  if (!env.DB) {
    return json({ error: 'The community server is not ready yet. Try again in a minute.' }, 503);
  }

  try {
    if (path === '/api/community' && request.method === 'GET') {
      await ensureSchema(env);
      const featuredOnly = url.searchParams.get('featured') === '1';
      const result = await env.DB.prepare(
        `SELECT id, author_name, author_picture, name, tagline, category, scene_json, likes, created_at, featured
         FROM community ${featuredOnly ? 'WHERE featured = 1 ' : ''}ORDER BY created_at DESC LIMIT ${featuredOnly ? 12 : 60}`,
      ).all();
      const items = (result.results || []).map(rowToItem).filter(Boolean);
      return json({ items });
    }

    if (path === '/api/community' && request.method === 'POST') {
      if (!isTrustedWrite(request, env)) return json({ error: 'This request is not allowed.' }, 403);
      const user = await getAnyUser(request, env, auth);
      if (!user) return json({ error: 'Sign in to share a scene.' }, 401);
      await ensureSchema(env);
      if (await isAccountBanned(env, user.sub)) {
        return json({ error: 'Your account is banned. You cannot share wallpapers.' }, 403);
      }
      const body = await readJson(request, 32000);
      const scene = cleanScene(body && body.scene);
      if (!scene) return json({ error: 'The scene data is missing or invalid.' }, 400);
      const name = cleanText(body.name, 80) || scene.name;
      scene.name = name;
      const tagline = cleanText(body.tagline ?? scene.tagline, 140);
      if (tagline) scene.tagline = tagline;
      else delete scene.tagline;
      if (body.category && CATEGORIES.has(body.category)) scene.category = body.category;
      const sceneJson = JSON.stringify(scene);
      if (sceneJson.length > 20000) return json({ error: 'That scene is too large to share.' }, 413);

      const admin = isAdmin(user);
      if (!admin) {
        const hourAgo = Date.now() - 3600_000;
        const recent = await env.DB.prepare(
          'SELECT COUNT(*) AS n FROM community WHERE owner = ? AND created_at > ?',
        )
          .bind(user.sub, hourAgo)
          .first();
        if (recent && Number(recent.n) >= 10) {
          return json({ error: 'You shared 10 scenes in the last hour. Try again later.' }, 429);
        }
      }
      const featured = admin && body.featured === true ? 1 : 0;
      await env.DB.prepare('DELETE FROM community WHERE owner != ? AND id IN (SELECT id FROM community ORDER BY created_at DESC LIMIT -1 OFFSET 500)')
        .bind('system')
        .run()
        .catch(() => undefined);

      const id = crypto.randomUUID();
      const authorName = cleanText(user.name, 60) || 'Oninon user';
      const picture =
        typeof user.picture === 'string' && /^https:\/\//.test(user.picture) ? user.picture.slice(0, 400) : null;
      const createdAt = Date.now();
      await env.DB.prepare(
        `INSERT INTO community
         (id, owner, author_name, author_picture, name, tagline, category, scene_json, likes, created_at, featured)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      )
        .bind(
          id,
          user.sub,
          authorName,
          picture,
          scene.name,
          scene.tagline || '',
          scene.category,
          sceneJson,
          createdAt,
          featured,
        )
        .run();
      return json(
        {
          item: {
            id,
            name: scene.name,
            tagline: scene.tagline || '',
            category: scene.category,
            author: authorName,
            authorPicture: picture,
            likes: 0,
            featured: featured === 1,
            createdAt,
            scene: { ...scene, id: `community-${id}` },
          },
        },
        201,
      );
    }

    if (path === '/api/community/like' && request.method === 'POST') {
      if (!isTrustedWrite(request, env)) return json({ error: 'This request is not allowed.' }, 403);
      await ensureSchema(env);
      const body = await readJson(request, 2000);
      const id = cleanText(body && body.id, 80);
      if (!id) return json({ error: 'Missing scene id.' }, 400);
      const result = await env.DB.prepare('UPDATE community SET likes = likes + 1 WHERE id = ?').bind(id).run();
      if (!result.meta || Number(result.meta.changes) === 0) {
        return json({ error: 'That scene is no longer in the community.' }, 404);
      }
      return json({ ok: true });
    }

    if (path === '/api/errors' && request.method === 'POST') {
      if (!isTrustedWrite(request, env)) return json({ error: 'This request is not allowed.' }, 403);
      const body = await readJson(request, 24000);
      const message = cleanText(body && body.message, 2000);
      if (message.length < 3) return json({ error: 'Describe the error in a few words first.' }, 400);
      await ensureSchema(env);
      const logs = Array.isArray(body.logs)
        ? body.logs.slice(0, 15).map((entry) => ({
            message: cleanText(entry && entry.message, 500),
            source: cleanText(entry && entry.source, 30),
            time: typeof entry?.time === 'number' ? entry.time : 0,
          }))
        : [];
      const user = await getAnyUser(request, env, auth);
      const id = crypto.randomUUID();
      await env.DB.prepare(
        `INSERT INTO error_reports
         (id, message, details, page, app_version, platform, logs_json, user_sub, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(
          id,
          message,
          cleanText(body.details, 4000),
          cleanText(body.page, 40),
          cleanText(body.version, 40),
          cleanText(body.platform, 40),
          JSON.stringify(logs),
          user ? user.sub : null,
          Date.now(),
        )
        .run();
      return json({ ok: true, id }, 201);
    }

    if (path === '/api/admin/accounts' && request.method === 'GET') {
      const gate = await requireAdmin(request, env, auth);
      if (gate.response) return gate.response;
      await ensureSchema(env);
      const result = await env.DB.prepare(
        `SELECT sub, name, email, picture, first_seen, last_seen, sign_ins, country, city, region, timezone, ip, browser, os, device, user_agent, banned, banned_at, banned_by
         FROM accounts ORDER BY last_seen DESC LIMIT 200`,
      ).all();
      const accounts = (result.results || []).map(rowToAccount);
      return json({ accounts, total: accounts.length });
    }

    if (path === '/api/admin/accounts/ban' && request.method === 'POST') {
      if (!isTrustedWrite(request, env)) return json({ error: 'This request is not allowed.' }, 403);
      const gate = await requireAdmin(request, env, auth);
      if (gate.response) return gate.response;
      await ensureSchema(env);
      const body = await readJson(request, 2000);
      const sub = cleanText(body && body.sub, 200);
      const banned = Boolean(body && body.banned);
      if (!sub) return json({ error: 'Missing account id.' }, 400);
      if (sub === gate.user.sub) return json({ error: 'You cannot ban your own account.' }, 400);
      const target = await env.DB.prepare('SELECT email FROM accounts WHERE sub = ?').bind(sub).first();
      if (!target) return json({ error: 'That account was not found.' }, 404);
      if (isAdmin({ sub, email: target.email })) {
        return json({ error: 'Admin accounts cannot be banned.' }, 400);
      }
      await env.DB.prepare('UPDATE accounts SET banned = ?, banned_at = ?, banned_by = ? WHERE sub = ?')
        .bind(banned ? 1 : 0, banned ? Date.now() : null, banned ? gate.user.sub : null, sub)
        .run();
      return json({ ok: true, sub, banned });
    }

    return json({ error: 'Not found.' }, 404);
  } catch (error) {
    const status = Number(error && error.status) || 500;
    if (status >= 500) console.error('Oninon API error', error && error.message ? error.message : error);
    return json(
      { error: status >= 500 ? 'The server had a problem. Try again in a moment.' : String(error.message) },
      status,
    );
  }
}

/* ------------------------------------------------------------------ */
/* Sign-in: real Google and GitHub OAuth, signed session cookie         */
/* ------------------------------------------------------------------ */

const SESSION_COOKIE = 'oninon_session';
const OAUTH_COOKIE = 'oninon_oauth';
const SESSION_MAX_AGE = 30 * 24 * 3600;

function safeReturnTo(value) {
  return typeof value === 'string' && /^\/(?!\/)[^\s]*$/.test(value) ? value : '/#settings';
}

function getCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(';')) {
    const at = part.indexOf('=');
    if (at < 0) continue;
    if (part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return null;
}

function b64url(bytes) {
  let text = '';
  for (const byte of new Uint8Array(bytes)) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlFromBytes(bytes) {
  return b64url(bytes);
}

function b64urlFromText(text) {
  return b64url(new TextEncoder().encode(text));
}

function bytesFromB64url(value) {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
  const raw = atob(padded);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes;
}

function textFromB64url(value) {
  return new TextDecoder().decode(bytesFromB64url(value));
}

async function signingKey(env) {
  const material =
    env.SESSION_SECRET ||
    `${env.GOOGLE_CLIENT_SECRET || ''}|${env.GITHUB_CLIENT_SECRET || ''}|${env.APP_ORIGIN || ''}|oninon-session-key`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(material));
  return crypto.subtle.importKey('raw', digest, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function signValue(env, value) {
  const key = await signingKey(env);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return `${value}.${b64urlFromBytes(sig)}`;
}

async function verifyValue(env, signed) {
  if (typeof signed !== 'string') return null;
  const dot = signed.lastIndexOf('.');
  if (dot <= 0) return null;
  const value = signed.slice(0, dot);
  try {
    const key = await signingKey(env);
    const ok = await crypto.subtle.verify(
      'HMAC',
      key,
      bytesFromB64url(signed.slice(dot + 1)),
      new TextEncoder().encode(value),
    );
    return ok ? value : null;
  } catch {
    return null;
  }
}

function cleanPicture(value) {
  return typeof value === 'string' && /^https:\/\//.test(value) ? value.slice(0, 400) : undefined;
}

function normalizeUser(raw) {
  if (!raw || typeof raw.sub !== 'string' || !raw.sub) return null;
  const user = { sub: raw.sub };
  const name = cleanText(raw.name, 60);
  if (name) user.name = name;
  const email = cleanText(raw.email, 120);
  if (email) user.email = email;
  const picture = cleanPicture(raw.picture);
  if (picture) user.picture = picture;
  return user;
}

async function readSessionUser(request, env) {
  const raw = getCookie(request, SESSION_COOKIE);
  if (!raw) return null;
  const value = await verifyValue(env, raw);
  if (!value) return null;
  try {
    const payload = JSON.parse(textFromB64url(value));
    if (!payload || typeof payload.exp !== 'number' || payload.exp < Date.now()) return null;
    return normalizeUser(payload);
  } catch {
    return null;
  }
}

async function sessionCookie(env, user) {
  const payload = b64urlFromText(
    JSON.stringify({
      sub: user.sub,
      name: user.name || '',
      email: user.email || '',
      picture: user.picture || '',
      exp: Date.now() + SESSION_MAX_AGE * 1000,
    }),
  );
  const signed = await signValue(env, payload);
  return `${SESSION_COOKIE}=${signed}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_MAX_AGE}`;
}

function bearerToken(request) {
  const header = request.headers.get('Authorization') || '';
  const match = header.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : null;
}

/** Signed session token from the desktop app, sent as `Authorization: Bearer <token>`. */
async function readBearerUser(request, env) {
  const token = bearerToken(request);
  if (!token) return null;
  const value = await verifyValue(env, token);
  if (!value) return null;
  try {
    const payload = JSON.parse(textFromB64url(value));
    if (!payload || typeof payload.exp !== 'number' || payload.exp < Date.now()) return null;
    return normalizeUser(payload);
  } catch {
    return null;
  }
}

/** Signed in with the new OAuth session, the desktop token, or an older account session. */
async function getAnyUser(request, env, auth) {
  const fresh = await readSessionUser(request, env);
  if (fresh) return fresh;
  const desktop = await readBearerUser(request, env);
  if (desktop) return desktop;
  if (!auth) return null;
  const legacy = await auth.getUser(request).catch(() => null);
  return normalizeUser(legacy);
}

function withCookies(location, cookies, status = 303) {
  const headers = new Headers();
  headers.set('location', location);
  headers.set('cache-control', 'no-store');
  for (const cookie of cookies) headers.append('set-cookie', cookie);
  return new Response(null, { status, headers });
}

function providerReady(env, provider) {
  if (provider === 'google') return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
  if (provider === 'github') return Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET);
  return false;
}

async function startOAuth(request, env, provider) {
  const url = new URL(request.url);
  const returnTo = safeReturnTo(url.searchParams.get('returnTo'));
  if (!providerReady(env, provider)) {
    return withCookies(`/signin?returnTo=${encodeURIComponent(returnTo)}&error=${provider}_setup`, []);
  }
  const appOrigin = env.APP_ORIGIN || url.origin;
  const redirectUri = `${appOrigin}/auth/${provider}/callback`;
  const state = b64url(crypto.getRandomValues(new Uint8Array(24)));
  const sealed = await signValue(
    env,
    b64urlFromText(JSON.stringify({ s: state, r: returnTo, p: provider, exp: Date.now() + 600_000 })),
  );
  const oauthCookie = `${OAUTH_COOKIE}=${sealed}; Path=/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=600`;
  let target;
  if (provider === 'google') {
    const params = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account',
    });
    target = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  } else {
    const params = new URLSearchParams({
      client_id: env.GITHUB_CLIENT_ID,
      redirect_uri: redirectUri,
      scope: 'read:user user:email',
      state,
    });
    target = `https://github.com/login/oauth/authorize?${params.toString()}`;
  }
  return withCookies(target, [oauthCookie], 302);
}

async function fetchJson(url, init) {
  const response = await fetch(url, init);
  if (!response.ok) throw new Error(`Provider answered ${response.status}.`);
  return response.json();
}

async function finishOAuth(request, env, provider) {
  const url = new URL(request.url);
  const appOrigin = env.APP_ORIGIN || url.origin;
  const clearOauth = `${OAUTH_COOKIE}=; Path=/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
  const failed = (code) => withCookies(`/signin?returnTo=${encodeURIComponent('/#settings')}&error=${code}`, [clearOauth]);
  const state = url.searchParams.get('state') || '';
  const code = url.searchParams.get('code') || '';
  const raw = getCookie(request, OAUTH_COOKIE);
  if (!raw || !code || !state) return failed(url.searchParams.get('error') ? 'cancelled' : 'provider_failed');
  const verified = await verifyValue(env, raw);
  if (!verified) return failed('state');
  let saved;
  try {
    saved = JSON.parse(textFromB64url(verified));
  } catch {
    return failed('state');
  }
  if (!saved || saved.s !== state || saved.p !== provider || typeof saved.exp !== 'number' || Date.now() > saved.exp) {
    return failed('state');
  }
  if (!providerReady(env, provider)) return failed(`${provider}_setup`);
  const redirectUri = `${appOrigin}/auth/${provider}/callback`;
  let user = null;
  try {
    if (provider === 'google') {
      const token = await fetchJson('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        body: new URLSearchParams({
          code,
          client_id: env.GOOGLE_CLIENT_ID,
          client_secret: env.GOOGLE_CLIENT_SECRET,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }).toString(),
      });
      if (!token || typeof token.access_token !== 'string') throw new Error('No access token.');
      const info = await fetchJson('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { authorization: `Bearer ${token.access_token}` },
      });
      user = normalizeUser({
        sub: `google:${info.sub}`,
        name: info.name || info.email || 'Oninon user',
        email: info.email || '',
        picture: info.picture || '',
      });
    } else {
      const token = await fetchJson('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          client_id: env.GITHUB_CLIENT_ID,
          client_secret: env.GITHUB_CLIENT_SECRET,
          code,
          redirect_uri: redirectUri,
        }),
      });
      if (!token || typeof token.access_token !== 'string') throw new Error('No access token.');
      const authHeaders = {
        authorization: `Bearer ${token.access_token}`,
        accept: 'application/vnd.github+json',
        'user-agent': 'Oninon',
      };
      const profile = await fetchJson('https://api.github.com/user', { headers: authHeaders });
      let email = typeof profile.email === 'string' ? profile.email : '';
      if (!email) {
        const emails = await fetchJson('https://api.github.com/user/emails', { headers: authHeaders }).catch(() => []);
        const primary = Array.isArray(emails) ? emails.find((entry) => entry && entry.primary && entry.verified) : null;
        if (primary && typeof primary.email === 'string') email = primary.email;
      }
      user = normalizeUser({
        sub: `github:${profile.id}`,
        name: profile.name || profile.login || 'Oninon user',
        email,
        picture: profile.avatar_url || '',
      });
    }
  } catch (error) {
    // Log the real reason (for example a wrong secret or redirect address) for the site logs.
    console.error(`${provider} sign-in failed:`, error && error.message ? error.message : error);
    return failed('provider_failed');
  }
  if (!user) return failed('provider_failed');
  if (await isAccountBanned(env, user.sub)) return failed('banned');
  await touchAccount(env, user, request, true);
  const session = await sessionCookie(env, user);
  return withCookies(safeReturnTo(saved.r), [clearOauth, session]);
}

async function handleSignOut(request, env, auth) {
  const url = new URL(request.url);
  let returnTo = safeReturnTo(url.searchParams.get('returnTo'));
  if (request.method !== 'POST') return withCookies(returnTo, []);
  if (!isTrustedWrite(request, env)) return new Response('This request is not allowed.', { status: 403 });
  try {
    const text = await request.text();
    const wanted = new URLSearchParams(text).get('returnTo');
    if (wanted) returnTo = safeReturnTo(wanted);
  } catch {
    // Use the default return path.
  }
  const cleared = `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
  const legacy = auth ? await auth.getUser(request).catch(() => null) : null;
  if (legacy) {
    // Older account session: finish sign-out with a same-origin form POST.
    const escaped = returnTo.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Signing out…</title></head><body><form id="legacy-signout" method="post" action="/auth/freebuff/signout"><input type="hidden" name="returnTo" value="${escaped}"><button type="submit">Sign out</button></form><script>document.getElementById('legacy-signout').submit();</script></body></html>`;
    const headers = new Headers({
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'set-cookie': cleared,
    });
    return new Response(html, { headers });
  }
  return withCookies(returnTo, [cleared]);
}

/** Oninon-branded sign-in page with real Google and GitHub buttons. */
function signInPage(env, returnTo, error) {
  const safe = safeReturnTo(returnTo);
  const query = encodeURIComponent(safe);
  const freebuffUrl = `/auth/freebuff/signin?returnTo=${query}`;
  const googleUrl = `/auth/google/start?returnTo=${query}`;
  const githubUrl = `/auth/github/start?returnTo=${query}`;
  const siteLinks = `<div class="links"><a href="${GITHUB_URL}" target="_blank" rel="noreferrer">GitHub page</a><span aria-hidden="true">·</span><a href="${TIKTOK_URL}" target="_blank" rel="noreferrer">TikTok page</a></div>`;
  const googleReady = providerReady(env, 'google');
  const githubReady = providerReady(env, 'github');
  const errors = {
    freebuff_setup: 'Sign in with Freebuff is not ready on this server yet. Try again later.',
    google_setup:
      'Google sign-in is not set up on this server yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Sites → Secrets (callback path /auth/google/callback), or use Continue with Freebuff for now.',
    github_setup:
      'GitHub sign-in is not set up on this server yet. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in Sites → Secrets (callback path /auth/github/callback), or use Continue with Freebuff for now.',
    provider_failed: 'Sign-in did not finish. Please try again.',
    banned: 'This account is banned. It cannot sign in or share wallpapers.',
    cancelled: 'Sign-in was cancelled.',
    state: 'The sign-in page expired. Please try again.',
  };
  const missingProviders = [!googleReady ? 'Google' : '', !githubReady ? 'GitHub' : ''].filter(Boolean);
  const setupNote = missingProviders.length
    ? `<p class="note setup">${missingProviders.join(' and ')} sign-in is not set up on this server yet. Use Continue with Freebuff for now.</p>`
    : '';
  const alert = error && errors[error] ? `<p class="alert" role="alert">${errors[error]}</p>` : '';
  // Real Google G in one colour (black on the white button).
  const googleMark =
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>';
  const githubMark =
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor"><path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.89 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.56-1.11-4.56-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.6 9.6 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.69-4.57 4.94.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2Z"/></svg>';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Sign in · Oninon</title>
<style>
*{box-sizing:border-box}
html,body{height:100%;margin:0}
body{display:grid;place-items:center;padding:24px;background:#070708;color:#f4f4f5;font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}
.card{width:min(420px,100%);padding:34px 32px 28px;border:1px solid rgba(255,255,255,.12);border-radius:20px;background:#101012;box-shadow:0 30px 90px rgba(0,0,0,.6)}
.brand{display:flex;align-items:center;gap:12px;margin-bottom:26px;font-family:Georgia,"Times New Roman",serif;font-size:22px;letter-spacing:-.01em}
.mark{display:grid;place-items:center;width:38px;height:38px;border-radius:50%;border:1px solid rgba(255,255,255,.35);font-family:Georgia,serif;font-size:19px;font-style:italic}
h1{margin:0 0 8px;font-family:Georgia,"Times New Roman",serif;font-size:32px;font-weight:500;letter-spacing:-.02em;line-height:1.1}
.sub{margin:0 0 24px;color:#a1a1aa;font-size:14px;line-height:1.55}
.provider{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;height:48px;margin-bottom:12px;border-radius:12px;text-decoration:none;font-size:14px;font-weight:600;transition:background .18s,border-color .18s,color .18s}
.provider.primary{background:#f4f4f5;color:#09090b;border:1px solid #f4f4f5}
.provider.primary:hover{background:#fff}
.provider.secondary{background:transparent;color:#f4f4f5;border:1px solid rgba(255,255,255,.22)}
.provider.secondary:hover{border-color:rgba(255,255,255,.5);background:rgba(255,255,255,.05)}
.alert{margin:0 0 16px;padding:10px 12px;border:1px solid rgba(255,255,255,.18);border-radius:10px;background:rgba(255,255,255,.06);color:#e4e4e7;font-size:12.5px;line-height:1.5}
.note{margin:18px 0 0;color:#71717a;font-size:11.5px;line-height:1.55}
.note.setup{margin:2px 0 0;padding:9px 11px;border:1px solid rgba(255,255,255,.12);border-radius:10px;color:#a1a1aa;font-size:11.5px}
.links{display:flex;justify-content:center;gap:8px;margin:16px 0 0;color:#71717a;font-size:12px}
.links a{color:#a1a1aa;text-decoration:none}
.links a:hover{color:#f4f4f5}
.back{display:inline-block;margin-top:14px;color:#a1a1aa;font-size:12.5px;text-decoration:none}
.back:hover{color:#f4f4f5}
</style>
</head>
<body>
<main class="card">
  <div class="brand"><span class="mark" aria-hidden="true">O</span><span>Oninon</span></div>
  <h1>Sign in</h1>
  <p class="sub">Sign in to Oninon to share scenes in the Community.</p>
  ${alert}
  <a class="provider primary" href="${githubUrl}">${githubMark}Continue with GitHub</a>
  <a class="provider secondary" href="${googleUrl}">${googleMark}Continue with Google</a>
  <a class="provider secondary" href="${freebuffUrl}">Continue with Freebuff</a>
  ${setupNote}
  <p class="note">GitHub opens its own secure sign-in page. Oninon never sees your password.</p>
  ${siteLinks}
  <a class="back" href="/#settings">← Back to Oninon</a>
</main>
</body>
</html>`;
}

/* ------------------------------------------------------------------ */
/* Desktop app sign-in: browser sign-in, then a loopback handoff        */
/* ------------------------------------------------------------------ */

const DESKTOP_COOKIE = 'oninon_desktop';
const DESKTOP_COOKIE_MAX_AGE = 900;
const DESKTOP_SESSION_MAX_AGE = 90 * 24 * 3600;

function plainPage(title, message, status = 200) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#070708;color:#f4f4f5;font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}main{max-width:420px;padding:32px;border:1px solid rgba(255,255,255,.12);border-radius:20px;background:#101012;text-align:center}p{color:#a1a1aa;line-height:1.55}</style></head><body><main><h1>${title}</h1><p>${message}</p></main></body></html>`;
  return new Response(html, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/** The desktop app opens this in the browser with its loopback port and a random state. */
async function startDesktopAuth(request, env) {
  const url = new URL(request.url);
  const port = Number(url.searchParams.get('port'));
  const state = String(url.searchParams.get('state') || '');
  const validPort = Number.isInteger(port) && port >= 1024 && port <= 65535;
  const validState = /^[A-Za-z0-9_-]{8,200}$/.test(state);
  if (!validPort || !validState) {
    return plainPage('Sign-in link is not valid', 'Open Oninon and press Sign in again.', 400);
  }
  const sealed = await signValue(
    env,
    b64urlFromText(JSON.stringify({ p: port, s: state, exp: Date.now() + DESKTOP_COOKIE_MAX_AGE * 1000 })),
  );
  const cookie = `${DESKTOP_COOKIE}=${sealed}; Path=/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=${DESKTOP_COOKIE_MAX_AGE}`;
  const finish = encodeURIComponent('/auth/desktop/finish');
  // Show the Oninon sign-in page so Google, GitHub and Freebuff all work for the desktop app.
  return withCookies(`/signin?returnTo=${finish}`, [cookie], 302);
}

/** After Freebuff sign-in: create a signed app token and hand it to the loopback listener. */
async function finishDesktopAuth(request, env, auth) {
  const clear = `${DESKTOP_COOKIE}=; Path=/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
  const raw = getCookie(request, DESKTOP_COOKIE);
  const verified = raw ? await verifyValue(env, raw) : null;
  let saved = null;
  if (verified) {
    try {
      saved = JSON.parse(textFromB64url(verified));
    } catch {
      saved = null;
    }
  }
  if (
    !saved ||
    !Number.isInteger(saved.p) ||
    saved.p < 1024 ||
    saved.p > 65535 ||
    typeof saved.s !== 'string' ||
    !/^[A-Za-z0-9_-]{8,200}$/.test(saved.s) ||
    typeof saved.exp !== 'number' ||
    Date.now() > saved.exp
  ) {
    return withCookies('/signin?error=state', [clear], 303);
  }
  if (!auth) {
    return withCookies('/signin?error=freebuff_setup', [clear], 303);
  }
  const user = await getAnyUser(request, env, auth);
  if (!user) {
    return new Response(null, {
      status: 303,
      headers: { location: '/signin?error=provider_failed', 'cache-control': 'no-store', 'set-cookie': clear },
    });
  }
  if (await isAccountBanned(env, user.sub)) {
    return withCookies('/signin?error=banned', [clear], 303);
  }
  await touchAccount(env, user, request, true);
  const payload = b64urlFromText(
    JSON.stringify({
      sub: user.sub,
      name: user.name || '',
      email: user.email || '',
      picture: user.picture || '',
      exp: Date.now() + DESKTOP_SESSION_MAX_AGE * 1000,
    }),
  );
  const token = await signValue(env, payload);
  const target = `http://127.0.0.1:${saved.p}/callback?state=${encodeURIComponent(saved.s)}&token=${encodeURIComponent(token)}`;
  return withCookies(target, [clear], 302);
}

async function handleRequest(request, env, auth) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (path.startsWith('/api/')) return handleApi(request, env, auth);

  if (path === '/auth/desktop/start' && request.method === 'GET') {
    return startDesktopAuth(request, env);
  }
  if (path === '/auth/desktop/finish' && request.method === 'GET') {
    return finishDesktopAuth(request, env, auth);
  }
  if ((path === '/auth/google/start' || path === '/auth/github/start') && request.method === 'GET') {
    return startOAuth(request, env, path.includes('/google/') ? 'google' : 'github');
  }
  if ((path === '/auth/google/callback' || path === '/auth/github/callback') && request.method === 'GET') {
    return finishOAuth(request, env, path.includes('/google/') ? 'google' : 'github');
  }
  if (path === '/auth/session' && request.method === 'GET') {
    const user = await getAnyUser(request, env, auth);
    let banned = false;
    if (user) {
      banned = await isAccountBanned(env, user.sub);
      if (!banned) await touchAccount(env, user, request, false);
    }
    return new Response(JSON.stringify(banned ? { user: null, banned: true } : { user }), {
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'private, no-store',
        'access-control-allow-origin': '*',
      },
    });
  }
  if (path === '/auth/signout') {
    return handleSignOut(request, env, auth);
  }
  if ((path === '/signin' || path === '/login') && (request.method === 'GET' || request.method === 'HEAD')) {
    return new Response(
      request.method === 'HEAD' ? null : signInPage(env, url.searchParams.get('returnTo'), url.searchParams.get('error')),
      {
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'x-frame-options': 'DENY',
          'referrer-policy': 'same-origin',
        },
      },
    );
  }
  return env.ASSETS.fetch(request);
}

function getState(env) {
  const key = `${env.FREEBUFF_CLIENT_ID || ''}|${env.APP_ORIGIN || ''}|${env.FREEBUFF_ISSUER || ''}`;
  if (!state.handler || state.key !== key) {
    let auth = null;
    if (env.FREEBUFF_CLIENT_ID && env.APP_ORIGIN) {
      auth = createFreebuffAuth({
        clientId: env.FREEBUFF_CLIENT_ID,
        issuer: env.FREEBUFF_ISSUER,
        baseUrl: env.APP_ORIGIN,
      });
    }
    const inner = (request, requestEnv) => handleRequest(request, requestEnv, auth);
    state = { key, auth, handler: auth ? auth.wrap(inner) : inner };
  }
  return state;
}

export default {
  fetch(request, env) {
    const current = getState(env);
    return current.handler(request, env);
  },
};
