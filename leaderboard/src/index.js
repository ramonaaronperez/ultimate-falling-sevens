/**
 * Ultimate Falling Sevens: global leaderboard API (Cloudflare Worker + D1).
 *
 *   GET  /v1/scores?mode=easy&limit=10   top scores for a mode (public, cached ~30 s)
 *   POST /v1/runs    {mode}               signed run token for a new game
 *   POST /v1/scores  {mode, initials, score, rounds, token, edition?, v?}
 *
 * Anti-cheat is a deterrent, not proof: anyone can read the client code. What it does:
 *   - a signed, single-use run token per game (HMAC-SHA256), so a score needs a real game start
 *     and enough elapsed time for the rounds claimed, and can only be posted once
 *   - bounds on score, rounds and points per round
 *   - per-IP rate limits (IPs are stored only as keyed hashes)
 *   - browser CORS limited to the game's own origins
 * Bad entries can be hidden with:  UPDATE scores SET hidden=1 WHERE id=...
 */

const MODES = new Set(['easy', 'normal', 'hard']);
const EDITIONS = new Set(['msstore', 'android', 'steam', 'web']);
const INITIALS_RE = /^[A-Z0-9]{1,3}$/;
const BLOCKED_INITIALS = new Set(['ASS', 'FUK', 'FUC', 'FCK', 'CUM', 'COK', 'DIK', 'DIC', 'FAG', 'NIG', 'NGR', 'KKK', 'SEX', 'TIT', 'XXX', 'JIZ', 'CNT', 'KYS', 'WTF', 'SHT', 'PUS', 'VAG', 'NAZ', 'SS']);
const MAX_BODY = 2048;
const TOKEN_VERSION = 'v1';

export default {
  async fetch(request, env, ctx) {
    try {
      return await route(request, env, ctx);
    } catch (err) {
      console.error('unhandled', err && err.stack || err);
      return json({ error: 'server_error' }, 500, request, env);
    }
  },
  async scheduled(event, env) {
    // keep the rate-limit table small
    await env.DB.prepare('DELETE FROM runs_issued WHERE created_at < ?').bind(Date.now() - 2 * 86400000).run();
  },
};

async function route(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';

  if (request.method === 'OPTIONS') return preflight(request, env);

  if (path === '/' && request.method === 'GET') return json({ ok: true, service: 'ufs-leaderboard' }, 200, request, env);

  if (path === '/v1/scores' && request.method === 'GET') return getScores(request, env, ctx, url);

  if (request.method === 'POST' && (path === '/v1/runs' || path === '/v1/scores')) {
    const origin = request.headers.get('Origin');
    if (!origin || !allowedOrigin(origin, env)) return json({ error: 'origin_not_allowed' }, 403, request, env);
    if (!env.RUN_TOKEN_SECRET) return json({ error: 'not_configured' }, 503, request, env);
    const body = await readJson(request);
    if (!body) return json({ error: 'bad_json' }, 400, request, env);
    return path === '/v1/runs' ? newRun(request, env, body) : postScore(request, env, ctx, body);
  }

  return json({ error: 'not_found' }, 404, request, env);
}

/* ---------------- handlers ---------------- */

async function getScores(request, env, ctx, url) {
  const mode = url.searchParams.get('mode') || 'easy';
  if (!MODES.has(mode)) return json({ error: 'bad_mode' }, 400, request, env);
  const limit = clampInt(url.searchParams.get('limit'), 1, 50, 10);

  // cache the public board briefly at the edge (key ignores Origin; CORS headers are added per request)
  const cacheKey = new Request(`${url.origin}/v1/scores?mode=${mode}&limit=${limit}`, { method: 'GET' });
  const cache = caches.default;
  let data;
  const hit = await cache.match(cacheKey);
  if (hit) {
    data = await hit.json();
  } else {
    const season = num(env.SEASON_START, 0);
    const { results } = await env.DB.prepare(
      'SELECT initials AS n, score AS s, rounds AS r, created_at AS d FROM scores ' +
      'WHERE mode = ? AND hidden = 0 AND created_at >= ? ORDER BY score DESC, created_at ASC LIMIT ?'
    ).bind(mode, season, limit).all();
    data = { mode, season, scores: results || [] };
    ctx.waitUntil(cache.put(cacheKey, new Response(JSON.stringify(data), {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=30' },
    })));
  }
  return json(data, 200, request, env, { 'Cache-Control': 'public, max-age=30' });
}

async function newRun(request, env, body) {
  const mode = body.mode;
  if (!MODES.has(mode)) return json({ error: 'bad_mode' }, 400, request, env);
  const now = Date.now();
  const ipHash = await hashIp(request, env);
  const recent = await env.DB.prepare('SELECT COUNT(*) AS c FROM runs_issued WHERE ip_hash = ? AND created_at > ?')
    .bind(ipHash, now - 3600000).first();
  if (recent && recent.c >= num(env.RUNS_PER_HOUR, 40)) return json({ error: 'rate_limited' }, 429, request, env, { 'Retry-After': '600' });
  await env.DB.prepare('INSERT INTO runs_issued (ip_hash, created_at) VALUES (?, ?)').bind(ipHash, now).run();
  const token = await signToken(env.RUN_TOKEN_SECRET, mode, now, randomHex(16));
  return json({ token, issuedAt: now }, 200, request, env);
}

async function postScore(request, env, ctx, body) {
  const now = Date.now();
  const mode = body.mode;
  const initials = typeof body.initials === 'string' ? body.initials.trim().toUpperCase() : '';
  const score = body.score;
  const rounds = body.rounds;
  const edition = EDITIONS.has(body.edition) ? body.edition : 'unknown';
  const ver = typeof body.v === 'string' ? body.v.slice(0, 20) : null;

  if (!MODES.has(mode)) return json({ error: 'bad_mode' }, 400, request, env);
  if (!INITIALS_RE.test(initials)) return json({ error: 'bad_initials' }, 400, request, env);
  if (BLOCKED_INITIALS.has(initials)) return json({ error: 'initials_not_allowed' }, 400, request, env);
  if (!Number.isSafeInteger(score) || score <= 0 || score > num(env.MAX_SCORE, 999999999)) return json({ error: 'bad_score' }, 400, request, env);
  if (!Number.isSafeInteger(rounds) || rounds < 1 || rounds > 100000) return json({ error: 'bad_rounds' }, 400, request, env);
  if (score > rounds * num(env.MAX_POINTS_PER_ROUND, 250000000)) return json({ error: 'implausible_score' }, 422, request, env);

  const tok = await verifyToken(env.RUN_TOKEN_SECRET, body.token);
  if (!tok) return json({ error: 'bad_token' }, 401, request, env);
  if (tok.mode !== mode) return json({ error: 'token_mode_mismatch' }, 401, request, env);
  if (tok.iat > now + 60000) return json({ error: 'bad_token' }, 401, request, env);
  if (now - tok.iat > num(env.TOKEN_MAX_AGE_DAYS, 60) * 86400000) return json({ error: 'token_expired' }, 401, request, env);
  if (now - tok.iat < rounds * num(env.MIN_MS_PER_ROUND, 3000)) return json({ error: 'too_fast' }, 422, request, env);

  const ipHash = await hashIp(request, env);
  const recent = await env.DB.prepare('SELECT COUNT(*) AS c FROM scores WHERE ip_hash = ? AND created_at > ?')
    .bind(ipHash, now - 600000).first();
  if (recent && recent.c >= num(env.SUBMITS_PER_10_MIN, 6)) return json({ error: 'rate_limited' }, 429, request, env, { 'Retry-After': '600' });

  try {
    await env.DB.prepare(
      'INSERT INTO scores (run_id, mode, initials, score, rounds, edition, client_ver, ip_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(tok.nonce, mode, initials, score, rounds, edition, ver, ipHash, now).run();
  } catch (err) {
    if (/UNIQUE/i.test(String(err && err.message))) return json({ error: 'already_submitted' }, 409, request, env);
    throw err;
  }

  const season = num(env.SEASON_START, 0);
  const better = await env.DB.prepare('SELECT COUNT(*) AS c FROM scores WHERE mode = ? AND hidden = 0 AND created_at >= ? AND score > ?')
    .bind(mode, season, score).first();
  const total = await env.DB.prepare('SELECT COUNT(*) AS c FROM scores WHERE mode = ? AND hidden = 0 AND created_at >= ?')
    .bind(mode, season).first();

  // drop the cached boards for this mode so the new score shows up right away (this data center)
  const origin = new URL(request.url).origin;
  ctx.waitUntil(Promise.all([10, 25, 50].map(l => caches.default.delete(new Request(`${origin}/v1/scores?mode=${mode}&limit=${l}`)))));

  return json({ ok: true, rank: (better ? better.c : 0) + 1, total: total ? total.c : 1 }, 201, request, env);
}

/* ---------------- tokens ---------------- */

async function hmac(secret, msg) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(msg)));
}

export async function signToken(secret, mode, iat, nonce) {
  const payload = `${TOKEN_VERSION}.${mode}.${iat}.${nonce}`;
  return `${payload}.${b64url(await hmac(secret, payload))}`;
}

export async function verifyToken(secret, token) {
  if (typeof token !== 'string' || token.length > 200) return null;
  const parts = token.split('.');
  if (parts.length !== 5 || parts[0] !== TOKEN_VERSION) return null;
  const [, mode, iatStr, nonce, sig] = parts;
  if (!MODES.has(mode) || !/^\d{1,16}$/.test(iatStr) || !/^[0-9a-f]{32}$/.test(nonce)) return null;
  const want = b64url(await hmac(secret, parts.slice(0, 4).join('.')));
  if (!timingSafeEqual(want, sig)) return null;
  return { mode, iat: Number(iatStr), nonce };
}

/* ---------------- helpers ---------------- */

async function hashIp(request, env) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  return b64url(await hmac(env.RUN_TOKEN_SECRET || 'no-secret', `ip:${ip}`)).slice(0, 32);
}

function allowedOrigin(origin, env) {
  return String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean).includes(origin);
}

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin');
  const h = { 'Vary': 'Origin' };
  if (origin && allowedOrigin(origin, env)) {
    h['Access-Control-Allow-Origin'] = origin;
    h['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    h['Access-Control-Allow-Headers'] = 'Content-Type';
    h['Access-Control-Max-Age'] = '86400';
  }
  return h;
}

function preflight(request, env) {
  const origin = request.headers.get('Origin');
  if (!origin || !allowedOrigin(origin, env)) return new Response(null, { status: 403, headers: { 'Vary': 'Origin' } });
  return new Response(null, { status: 204, headers: corsHeaders(request, env) });
}

function json(data, status, request, env, extra) {
  return new Response(JSON.stringify(data), {
    status,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff' },
      status >= 400 ? { 'Cache-Control': 'no-store' } : {}, corsHeaders(request, env), extra || {}),
  });
}

async function readJson(request) {
  const type = request.headers.get('Content-Type') || '';
  if (!type.includes('application/json')) return null;
  const text = await request.text();
  if (text.length > MAX_BODY) return null;
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch { return null; }
}

function num(v, d) { const n = Number(v); return Number.isFinite(n) ? n : d; }
function clampInt(v, lo, hi, d) { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; }
function randomHex(bytes) { return [...crypto.getRandomValues(new Uint8Array(bytes))].map(b => b.toString(16).padStart(2, '0')).join(''); }
function b64url(bytes) { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
