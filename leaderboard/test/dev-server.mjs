// Run the Worker under plain Node 22 with an in-memory SQLite stand-in for D1 (local testing only).
// node --no-warnings test/dev-server.mjs [port]
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import worker from '../src/index.js';
import { makeD1, installCaches, ctx } from './shim.mjs';
installCaches();
const env = {
  DB: makeD1(fileURLToPath(new URL('../migrations/0001_init.sql', import.meta.url))), RUN_TOKEN_SECRET: 'local-dev-secret',
  ALLOWED_ORIGINS: 'http://localhost:8000,http://127.0.0.1:8000', SEASON_START: '0', MAX_SCORE: '999999999',
  MAX_POINTS_PER_ROUND: '250000000', MIN_MS_PER_ROUND: process.env.MIN_MS_PER_ROUND || '3000', TOKEN_MAX_AGE_DAYS: '60', SUBMITS_PER_10_MIN: '6', RUNS_PER_HOUR: '40',
};
const port = +process.argv[2] || 8787;
http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const headers = new Headers(); for (const [k, v] of Object.entries(req.headers)) headers.set(k, v); headers.set('CF-Connecting-IP', req.socket.remoteAddress);
  const r = await worker.fetch(new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body }), env, ctx);
  res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(port, () => console.log('leaderboard dev server on', port));
