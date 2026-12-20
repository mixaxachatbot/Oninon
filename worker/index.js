/**
 * Oninon hosted worker.
 *
 * Serves the static web app plus:
 *   /signin              Oninon sign-in page (Google or GitHub), then a redirect to the account provider
 *   /auth/freebuff/*     Session routes handled by @freebuff/auth
 *   /api/community       Shared community wallpapers (D1)
 *   /api/community/like  Like a shared wallpaper
 *   /api/errors          Error reports from the app (D1)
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
  'access-control-allow-headers': 'content-type',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
};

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
  if (!env.DB) {
    return json({ error: 'The community server is not ready yet. Try again in a minute.' }, 503);
  }

  try {
    if (path === '/api/community' && request.method === 'GET') {
      await ensureSchema(env);
      const result = await env.DB.prepare(
        `SELECT id, author_name, author_picture, name, tagline, category, scene_json, likes, created_at
         FROM community ORDER BY created_at DESC LIMIT 60`,
      ).all();
      const items = (result.results || []).map(rowToItem).filter(Boolean);
      return json({ items });
    }

    if (path === '/api/community' && request.method === 'POST') {
      if (!isTrustedWrite(request, env)) return json({ error: 'This request is not allowed.' }, 403);
      const user = auth ? await auth.getUser(request).catch(() => null) : null;
      if (!user) return json({ error: 'Sign in to share a scene.' }, 401);
      await ensureSchema(env);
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

      const hourAgo = Date.now() - 3600_000;
      const recent = await env.DB.prepare(
        'SELECT COUNT(*) AS n FROM community WHERE owner = ? AND created_at > ?',
      )
        .bind(user.sub, hourAgo)
        .first();
      if (recent && Number(recent.n) >= 10) {
        return json({ error: 'You shared 10 scenes in the last hour. Try again later.' }, 429);
      }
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
         (id, owner, author_name, author_picture, name, tagline, category, scene_json, likes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      )
        .bind(id, user.sub, authorName, picture, scene.name, scene.tagline || '', scene.category, sceneJson, createdAt)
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
      const user = auth ? await auth.getUser(request).catch(() => null) : null;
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

/** Oninon-branded sign-in page. The buttons continue to the account provider redirect. */
function signInPage(returnTo) {
  const safe = typeof returnTo === 'string' && /^\/(?!\/)[^\s]*$/.test(returnTo) ? returnTo : '/#settings';
  const continueUrl = `/auth/freebuff/signin?returnTo=${encodeURIComponent(safe)}`;
  const googleMark =
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 12h9M12 3a9 9 0 0 1 8 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M12 21a9 9 0 0 1-8-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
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
.note{margin:18px 0 0;color:#71717a;font-size:11.5px;line-height:1.55}
.back{display:inline-block;margin-top:18px;color:#a1a1aa;font-size:12.5px;text-decoration:none}
.back:hover{color:#f4f4f5}
</style>
</head>
<body>
<main class="card">
  <div class="brand"><span class="mark" aria-hidden="true">O</span><span>Oninon</span></div>
  <h1>Sign in</h1>
  <p class="sub">Sign in to Oninon to share scenes in the Community.</p>
  <a class="provider primary" href="${continueUrl}">${googleMark}Continue with Google</a>
  <a class="provider secondary" href="${continueUrl}">${githubMark}Continue with GitHub</a>
  <p class="note">You will go to a secure sign-in page for the provider you choose. Oninon never sees your password.</p>
  <a class="back" href="/#settings">← Back to Oninon</a>
</main>
</body>
</html>`;
}

async function handleRequest(request, env, auth) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (path.startsWith('/api/')) return handleApi(request, env, auth);
  if ((path === '/signin' || path === '/login') && (request.method === 'GET' || request.method === 'HEAD')) {
    return new Response(request.method === 'HEAD' ? null : signInPage(url.searchParams.get('returnTo')), {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'x-frame-options': 'DENY',
        'referrer-policy': 'same-origin',
      },
    });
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
