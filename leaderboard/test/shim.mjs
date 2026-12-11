// Minimal local stand-ins for D1 and caches.default so the Worker runs under plain Node 22 (node:sqlite).
// For tests and local E2E only; production uses the real bindings.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

export function makeD1(migrationPath) {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(migrationPath, 'utf8'));
  const stmt = (sql) => ({
    _sql: sql, _args: [],
    bind(...a) { return Object.assign(stmt(sql), { _args: a }); },
    async first() { return db.prepare(this._sql).get(...this._args) ?? null; },
    async all() { return { results: db.prepare(this._sql).all(...this._args) }; },
    async run() { const r = db.prepare(this._sql).run(...this._args); return { success: true, meta: r }; },
  });
  return { prepare: stmt, _raw: db };
}

export function installCaches() {
  const store = new Map();
  globalThis.caches = { default: {
    async match(req) { const v = store.get(req.url); return v ? new Response(v) : undefined; },
    async put(req, res) { store.set(req.url, await res.text()); },
    async delete(req) { return store.delete(req.url); },
  } };
  return store;
}

export const ctx = { waitUntil(p) { return p; } };
