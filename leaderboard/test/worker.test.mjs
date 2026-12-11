// node --no-warnings test/worker.test.mjs
import worker, { signToken, verifyToken } from '../src/index.js';
import { makeD1, installCaches, ctx } from './shim.mjs';
import { fileURLToPath } from 'node:url';

const mig = fileURLToPath(new URL('../migrations/0001_init.sql', import.meta.url));
const cacheStore = installCaches();
const env = {
  DB: makeD1(mig), RUN_TOKEN_SECRET: 'test-secret-123',
  ALLOWED_ORIGINS: 'https://ramonaaronperez.github.io,https://localhost', SEASON_START: '0', MAX_SCORE: '999999999',
  MAX_POINTS_PER_ROUND: '250000000', MIN_MS_PER_ROUND: '3000', TOKEN_MAX_AGE_DAYS: '60', SUBMITS_PER_10_MIN: '6', RUNS_PER_HOUR: '40',
};
const ORIGIN = 'https://ramonaaronperez.github.io';
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL', m, x ?? ''); } };
const call = (path, { method = 'GET', body, origin = ORIGIN, ip = '1.2.3.4', type = 'application/json' } = {}) => {
  const h = { 'CF-Connecting-IP': ip }; if (origin) h.Origin = origin; if (body !== undefined) h['Content-Type'] = type;
  return worker.fetch(new Request('https://lb.example.workers.dev' + path, { method, headers: h, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) }), env, ctx);
};
// token minted in the past so the elapsed-time check passes
const oldTok = async (mode, agoMs, nonce) => signToken(env.RUN_TOKEN_SECRET, mode, Date.now() - agoMs, nonce || [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''));

// health + CORS
let r = await call('/'); ok(r.status === 200, 'health');
ok(r.headers.get('Access-Control-Allow-Origin') === ORIGIN, 'CORS header for allowed origin');
r = await call('/', { origin: 'https://evil.example' }); ok(!r.headers.get('Access-Control-Allow-Origin'), 'no CORS header for other origin');
r = await call('/v1/scores', { method: 'OPTIONS' }); ok(r.status === 204 && r.headers.get('Access-Control-Allow-Methods'), 'preflight ok');
r = await call('/v1/scores', { method: 'OPTIONS', origin: 'https://evil.example' }); ok(r.status === 403, 'preflight refused for other origin');

// runs
r = await call('/v1/runs', { method: 'POST', body: { mode: 'easy' } }); let j = await r.json();
ok(r.status === 200 && typeof j.token === 'string', 'run token issued', j);
ok((await verifyToken(env.RUN_TOKEN_SECRET, j.token))?.mode === 'easy', 'token verifies');
ok(!(await verifyToken('other-secret', j.token)), 'token fails with another secret');
ok(!(await verifyToken(env.RUN_TOKEN_SECRET, j.token.replace('.easy.', '.hard.'))), 'tampered token fails');
r = await call('/v1/runs', { method: 'POST', body: { mode: 'expert' } }); ok(r.status === 400, 'bad mode refused');
r = await call('/v1/runs', { method: 'POST', body: { mode: 'easy' }, origin: null }); ok(r.status === 403, 'POST without Origin refused');
r = await call('/v1/runs', { method: 'POST', body: { mode: 'easy' }, origin: 'https://evil.example' }); ok(r.status === 403, 'POST from other origin refused');
r = await call('/v1/runs', { method: 'POST', body: 'not json' }); ok(r.status === 400, 'bad json refused');
r = await call('/v1/runs', { method: 'POST', body: { mode: 'easy' }, type: 'text/plain' }); ok(r.status === 400, 'non-JSON content type refused');
r = await call('/v1/runs', { method: 'POST', body: JSON.stringify({ mode: 'easy', pad: 'x'.repeat(3000) }) }); ok(r.status === 400, 'oversized body refused');

// fresh token: too fast for 3 rounds
r = await call('/v1/scores', { method: 'POST', body: { mode: 'easy', initials: 'RAP', score: 1000, rounds: 3, token: j.token } });
ok(r.status === 422 && (await r.json()).error === 'too_fast', 'too fast refused');

// valid submissions
const sub = async (o) => call('/v1/scores', { method: 'POST', body: Object.assign({ mode: 'easy', initials: 'RAP', score: 5000, rounds: 3, edition: 'msstore', v: 'ufs-v14' }, o) });
let t1 = await oldTok('easy', 60000);
r = await sub({ token: t1, score: 120000 }); j = await r.json(); ok(r.status === 201 && j.rank === 1 && j.total === 1, 'first score accepted, rank 1', j);
r = await sub({ token: t1, score: 999 }); ok(r.status === 409, 'same token twice refused');
r = await sub({ token: await oldTok('easy', 60000), score: 50000, initials: 'ab' }); j = await r.json(); ok(r.status === 201 && j.rank === 2, 'lower-case initials normalized, rank 2', j);
r = await sub({ token: await oldTok('normal', 60000) }); ok(r.status === 401, 'token for another mode refused');
r = await sub({ token: await oldTok('easy', 61 * 86400000) }); ok(r.status === 401, 'expired token refused');
r = await sub({ token: await signToken(env.RUN_TOKEN_SECRET, 'easy', Date.now() + 3600000, 'a'.repeat(32)) }); ok(r.status === 401, 'future token refused');
r = await sub({ token: 'v1.easy.1.zz.sig' }); ok(r.status === 401, 'garbage token refused');
r = await sub({ token: await oldTok('easy', 60000), initials: 'A-B' }); ok(r.status === 400, 'bad initials refused');
r = await sub({ token: await oldTok('easy', 60000), initials: 'KKK' }); ok(r.status === 400, 'blocked initials refused');
r = await sub({ token: await oldTok('easy', 60000), score: 1e12 }); ok(r.status === 400, 'score above max refused');
r = await sub({ token: await oldTok('easy', 60000), score: 1.5 }); ok(r.status === 400, 'non-integer score refused');
r = await sub({ token: await oldTok('easy', 60000), score: '5000' }); ok(r.status === 400, 'string score refused');
r = await sub({ token: await oldTok('easy', 60000), score: 0 }); ok(r.status === 400, 'zero score refused');
r = await sub({ token: await oldTok('easy', 60000), score: 600000000, rounds: 2 }); ok(r.status === 422, 'implausible score per round refused');

// leaderboard read + cache invalidation
r = await call('/v1/scores?mode=easy'); j = await r.json();
ok(r.status === 200 && j.scores.length === 2 && j.scores[0].s === 120000 && j.scores[0].n === 'RAP' && j.scores[1].n === 'AB', 'top scores ordered', j);
ok(cacheStore.size >= 1, 'board cached');
r = await sub({ token: await oldTok('easy', 60000), score: 200000, initials: 'ZED' }); ok(r.status === 201, 'third score accepted');
j = await (await call('/v1/scores?mode=easy')).json(); ok(j.scores[0].n === 'ZED', 'cache dropped after a new score', j);
j = await (await call('/v1/scores?mode=easy&limit=1')).json(); ok(j.scores.length === 1, 'limit respected');
r = await call('/v1/scores?mode=bad'); ok(r.status === 400, 'bad mode on read refused');
r = await call('/v1/scores?mode=easy', { origin: null }); ok(r.status === 200, 'public read without Origin works');

// hidden entries + season
env.DB._raw.exec("UPDATE scores SET hidden=1 WHERE initials='ZED'"); cacheStore.clear();
j = await (await call('/v1/scores?mode=easy')).json(); ok(j.scores[0].n === 'RAP', 'hidden entry not shown');
env.SEASON_START = String(Date.now() + 1000); cacheStore.clear();
j = await (await call('/v1/scores?mode=easy')).json(); ok(j.scores.length === 0, 'season start hides older scores');
env.SEASON_START = '0'; cacheStore.clear();

// rate limit on submits (6 per 10 min per IP; 3 used above by 1.2.3.4)
let codes = [];
for (let i = 0; i < 5; i++) codes.push((await sub({ token: await oldTok('easy', 60000), score: 1000 + i })).status);
ok(codes.filter(c => c === 201).length === 3 && codes.at(-1) === 429, 'submit rate limit', codes);
r = await call('/v1/scores', { method: 'POST', ip: '5.6.7.8', body: { mode: 'easy', initials: 'NEW', score: 777, rounds: 1, token: await oldTok('easy', 60000) } });
ok(r.status === 201, 'other IP not limited');
ok(!env.DB._raw.prepare("SELECT COUNT(*) c FROM scores WHERE ip_hash LIKE '%1.2.3.4%'").get().c, 'raw IP not stored');

// rate limit on runs
codes = [];
for (let i = 0; i < 41; i++) codes.push((await call('/v1/runs', { method: 'POST', ip: '9.9.9.9', body: { mode: 'hard' } })).status);
ok(codes.filter(c => c === 200).length === 40 && codes.at(-1) === 429, 'run token rate limit');

// cron cleanup
env.DB._raw.exec(`INSERT INTO runs_issued VALUES ('old', ${Date.now() - 3 * 86400000})`);
await worker.scheduled({}, env); ok(env.DB._raw.prepare("SELECT COUNT(*) c FROM runs_issued WHERE ip_hash='old'").get().c === 0, 'cron prunes old run rows');

// not configured
const s = env.RUN_TOKEN_SECRET; env.RUN_TOKEN_SECRET = '';
r = await call('/v1/runs', { method: 'POST', body: { mode: 'easy' } }); ok(r.status === 503, 'missing secret gives 503'); env.RUN_TOKEN_SECRET = s;
r = await call('/nope'); ok(r.status === 404, '404');

console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
