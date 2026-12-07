#!/usr/bin/env node
/* Difficulty simulator: a bot plays Easy / Normal / Difficult with the published tuning (www/tuning.json)
   and reports how many rounds it survives.

   The rules are a port of the engine in www/index.html (findClear, gravity, revealAround, resolve, drop, pushRow,
   usePower). Before simulating, the script loads the real page in jsdom and checks the port against the real
   functions on random boards, so the two can't silently drift. Games are seeded (1000, 1001, ...), so the same
   tuning and options always give the same numbers. Modes run in parallel (one worker thread each).

   Usage: npm run sim -- [games per mode=50] [max drops per game=1500] [options]
     --set chainMoves=5         override one tuning field for this run (repeatable; lists comma-separated,
                                e.g. --set thresholds=500000,1000000,2000000,4000000,8000000,16000000,32000000)
     --cfg '{"chainMoves":5}'   the same, as JSON (any fields of tuning.json "cfg")
     --modes easy,normal,hard   which modes to play (default: all three)
     --bot expert|preview       expert (default): preview search + expectimax over the next unseen disc + Ramon's
                                strategy tips. preview: beam search over the visible discs only (faster, weaker).
     --noblast                  the bot never uses Power Blast
     --json FILE                also write the results as JSON
     --md FILE                  also write the results as a Markdown table
   A game that reaches the drop cap counts as "alive at cap" (the bot could probably play forever).  */
'use strict';
const fs = require('fs'), path = require('path');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');

const WWW = path.join(__dirname, '..', '..', 'www');
const TUNING = JSON.parse(fs.readFileSync(path.join(WWW, 'tuning.json'), 'utf8')).cfg;
const N = 7;
const MODES = { easy: { pre: 3, power: 1, chain: 1 }, normal: { pre: 1, power: 1, chain: 1 }, hard: { pre: 0, power: 0, chain: 0 } };   // as MODES in index.html
const NAMES = { easy: 'Easy', normal: 'Normal', hard: 'Difficult' };

function parseArgs(argv) {
  const a = argv.slice(), o = { games: 50, maxDrops: 1500, cfg: {}, modes: Object.keys(MODES), bot: 'expert', noblast: false, json: '', md: '' };
  const take = name => { const i = a.indexOf(name); if (i < 0) return null; const v = a[i + 1]; if (v === undefined) throw new Error(name + ' needs a value'); a.splice(i, 2); return v; };
  const has = name => { const i = a.indexOf(name); if (i < 0) return false; a.splice(i, 1); return true; };
  o.noblast = has('--noblast');
  const cfg = take('--cfg'); if (cfg) o.cfg = JSON.parse(cfg);
  for (let kv; (kv = take('--set'));) {
    const [k, v] = kv.split('='); if (!k || v === undefined) throw new Error('--set needs key=value');
    o.cfg[k] = v.includes(',') ? v.split(',').map(Number) : Number(v);
  }
  const modes = take('--modes') || process.env.SIM_MODES; if (modes) o.modes = modes.split(',').map(s => s.trim()).filter(Boolean);
  o.bot = take('--bot') || o.bot; o.json = take('--json') || ''; o.md = take('--md') || '';
  const bad = a.find(x => x.startsWith('--')); if (bad) throw new Error('unknown option ' + bad);
  if (a[0]) o.games = +a[0]; if (a[1]) o.maxDrops = +a[1];
  if (!(o.games > 0) || !(o.maxDrops > 0)) throw new Error('games and max drops must be positive numbers');
  if (!['expert', 'preview'].includes(o.bot)) throw new Error('--bot must be expert or preview');
  for (const m of o.modes) if (!MODES[m]) throw new Error('unknown mode ' + m + ' (easy, normal, hard)');
  for (const [k, v] of Object.entries(o.cfg)) if (!(k in TUNING) || Array.isArray(TUNING[k]) !== Array.isArray(v) || (Array.isArray(v) ? v.length !== TUNING[k].length || v.some(x => !isFinite(x)) : !isFinite(v)))
    throw new Error(`bad tuning override ${k}=${JSON.stringify(v)} (fields: ${Object.keys(TUNING).join(', ')})`);
  return o;
}
let OPT;
try { OPT = isMainThread ? parseArgs(process.argv.slice(2)) : workerData.opt; } catch (e) { console.error('sim: ' + e.message + '\nUsage: npm run sim -- [games] [max drops] [--set key=value] [--cfg JSON] [--modes easy,normal,hard] [--bot expert|preview] [--noblast] [--json FILE] [--md FILE]'); process.exit(2); }
const CFG = Object.assign({}, TUNING, OPT.cfg);

// ---------- seeded RNG ----------
function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---------- engine port (state object instead of globals) ----------
function newState(mode, rand) {
  const s = { mode, grid: [], queue: [], score: 0, meter: 0, level: 1, drops: CFG.dropsPerRound, won: false, dead: false, chains: 0,
    stats: { bonusDrops: 0, blasts: 0 } };
  s.rnd = () => 1 + Math.floor(rand() * 7);
  let tries = 0;
  do {
    s.grid = Array.from({ length: N }, () => Array(N).fill(null));
    for (let i = 0; i < 10; i++) { const cc = Math.floor(rand() * N); for (let rr = N - 1; rr >= 2; rr--) if (!s.grid[rr][cc]) { s.grid[rr][cc] = { kind: 'n', v: s.rnd() }; break; } }
  } while (findClear(s.grid).length && ++tries < 200);
  s.queue = [s.rnd(), s.rnd(), s.rnd(), s.rnd()];
  return s;
}
function findClear(g) {
  const out = [];
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const d = g[r][c]; if (!d || d.kind !== 'n') continue;
    let h = 1, v = 1, k;
    for (k = c - 1; k >= 0 && g[r][k]; k--) h++;
    for (k = c + 1; k < N && g[r][k]; k++) h++;
    for (k = r - 1; k >= 0 && g[k][c]; k--) v++;
    for (k = r + 1; k < N && g[k][c]; k++) v++;
    if (d.v === h || d.v === v) out.push([r, c]);
  }
  return out;
}
function gravity(g) {
  for (let c = 0; c < N; c++) { const st = []; for (let r = N - 1; r >= 0; r--) if (g[r][c]) st.push(g[r][c]); for (let r = N - 1; r >= 0; r--) g[r][c] = st[N - 1 - r] || null; }
}
function hitGray(s, d) {   // two breaks: crack, then reveal a number
  if (d.kind === 'b') d.kind = 'c';
  else if (d.kind === 'c') { d.kind = 'n'; d.v = s.rnd(); }
}
function revealAround(s, cells) {
  cells.forEach(p => [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(o => {
    const r = p[0] + o[0], c = p[1] + o[1]; if (r < 0 || c < 0 || r >= N || c >= N) return;
    const d = s.grid[r][c]; if (d) hitGray(s, d);
  }));
}
const tierOf = m => { let t = 0; for (let i = 0; i < 7; i++) { if (m >= CFG.thresholds[i]) t = i + 1; else break; } return t; };
function gain(s, p) { if (!(p > 0)) return; if (s.score + p >= CFG.maxScore) { s.score = CFG.maxScore; s.won = true; } else s.score += p; }
function stepPts(s, m, chain) {
  let t = 0; m.forEach(p => { t += s.grid[p[0]][p[1]].v * CFG.perDisc; });
  return Math.round(t * CFG.chainMult[Math.min(chain, 10) - 1]);
}
const isEmpty = g => g.every(row => row.every(x => !x));
function resolve(s, startChain, skipBonus) {
  let chain = startChain || 1;
  for (;;) {
    const m = findClear(s.grid); if (!m.length) break;
    const pts = stepPts(s, m, chain);
    if (MODES[s.mode].power && (CFG.chargeAll || chain >= 2)) s.meter = Math.min(CFG.thresholds[6], s.meter + pts);
    gain(s, pts);
    if (MODES[s.mode].chain && CFG.chainMoves > 0 && chain >= 2 && ++s.chains % CFG.chainMoves === 0) { s.drops++; s.stats.bonusDrops++; }
    m.forEach(p => { s.grid[p[0]][p[1]] = null; });
    revealAround(s, m); gravity(s.grid);
    if (s.won) break;
    chain++;
  }
  if (isEmpty(s.grid) && !s.won && !skipBonus) gain(s, CFG.boardClear);
  return chain;
}
function pushRow(s) {
  for (let c = 0; c < N; c++) if (s.grid[0][c]) return false;
  for (let r = 0; r < N - 1; r++) s.grid[r] = s.grid[r + 1];
  s.grid[N - 1] = Array.from({ length: N }, () => ({ kind: 'b', v: 0 }));
  return true;
}
function drop(s, c) {   // returns false if the column is full
  let r = -1; for (let i = N - 1; i >= 0; i--) if (!s.grid[i][c]) { r = i; break; }
  if (r < 0) return false;
  s.grid[r][c] = { kind: 'n', v: s.queue.shift() }; s.queue.push(s.rnd()); s.drops--;
  const next = resolve(s, 1);
  if (s.won) return true;
  if (s.drops <= 0) {
    gain(s, CFG.roundBonus); if (s.won) return true;
    if (!pushRow(s)) { s.dead = true; return true; }
    s.level++; s.drops = CFG.dropsPerRound;
    resolve(s, next);   // pops from the rising row continue the chain
    if (s.won) return true;
  }
  if (s.grid[0].every(x => x)) s.dead = true;
  return true;
}
// Power Blast, area style (blastPick 0): the level's shape around (r, c); spends the whole meter
function area(r, c, t) {
  const w = CFG.blastW[t - 1], h = CFG.blastH[t - 1];
  return { w, h, r0: Math.max(0, Math.min(N - h, r - Math.floor((h - 1) / 2))), c0: Math.max(0, Math.min(N - w, c - Math.floor((w - 1) / 2))) };
}
function usePower(s, r, c) {
  const t = tierOf(s.meter); if (!t) return false;
  const a = area(r, c, t), cells = [];
  for (let i = a.r0; i < a.r0 + a.h; i++) for (let j = a.c0; j < a.c0 + a.w; j++) if (s.grid[i][j]) cells.push([i, j]);
  if (!cells.length) return false;
  s.meter = 0; s.stats.blasts++;
  const full = CFG.blastW[t - 1] >= N && CFG.blastH[t - 1] >= N;
  gain(s, full ? CFG.fullClear : cells.length * CFG.powerDisc);
  cells.forEach(p => { s.grid[p[0]][p[1]] = null; });
  revealAround(s, cells); gravity(s.grid);
  resolve(s, 1, full);
  return true;
}
// Power Blast, pick style (blastPick 1): each level breaks one chosen disc; the meter drops to the start of the level left
function usePick(s, cells) {
  const t = tierOf(s.meter); if (!t || !cells.length || cells.length > t) return false;
  const left = t - cells.length; s.meter = left > 0 ? CFG.thresholds[left - 1] : 0; s.stats.blasts += cells.length;
  gain(s, cells.length * CFG.powerDisc);
  cells.forEach(p => { s.grid[p[0]][p[1]] = null; });
  revealAround(s, cells); gravity(s.grid);
  resolve(s, 1);
  return true;
}

// ---------- bot ----------
// Anything the player can't see yet (a gray disc's revealed number, discs past the preview) becomes a 0 placeholder
// that never pops, so the search can't plan around lucky reveals and never advances the real game's RNG.
const clone = s => {
  const c = Object.assign({}, s); c.grid = s.grid.map(r => r.map(d => d && { kind: d.kind, v: d.v }));
  c.rnd = () => 0; c.queue = s.queue.slice(); c.stats = Object.assign({}, s.stats); return c;
};
function heights(g) { const h = []; for (let c = 0; c < N; c++) { let k = 0; for (let r = 0; r < N; r++) if (g[r][c]) { k = N - r; break; } h.push(k); } return h; }
// Board quality: fewer discs, lower max column, fewer grays, and room before the next gray row rises.
function evalBase(s) {
  if (s.dead) return -1e12;
  if (s.won) return 1e12;
  let filled = 0, grays = 0;
  for (const row of s.grid) for (const d of row) if (d) { filled++; if (d.kind !== 'n') grays++; }
  const h = heights(s.grid), maxH = Math.max(...h);
  const danger = maxH >= 6 ? 400 : maxH >= 5 ? 120 : 0;
  const bump = h.reduce((a, x, i) => a + (i ? Math.abs(x - h[i - 1]) : 0), 0);
  return -filled * 10 - grays * 6 - maxH * 15 - danger - bump * 2 - (s.drops === 1 ? maxH * 10 : 0) + Math.log10(1 + s.score) * 2;
}
// Expert: evalBase plus Ramon's tips (Dec 6) that helped in a weight search: clear 1s quickly, keep the edge columns low.
function evalExpert(s) {
  const base = evalBase(s); if (s.dead || s.won) return base;
  const h = heights(s.grid);
  let ones = 0; for (const row of s.grid) for (const d of row) if (d && d.kind === 'n' && d.v === 1) ones++;
  return base - ones * 12 + (h[0] < h[1] ? 4 : 0) + (h[6] < h[5] ? 4 : 0);
}
const EXPERT = OPT.bot === 'expert', evaluate = EXPERT ? evalExpert : evalBase;
// Expectimax ply (expert): the next unseen disc is 1..7 with equal odds; take the best column for each, then average.
function expValue(s) {
  if (s.dead || s.won) return evaluate(s);
  let tot = 0;
  for (let v = 1; v <= 7; v++) {
    let b = -1e12;
    for (let c = 0; c < N; c++) { const u = clone(s); u.queue[0] = v; if (drop(u, c)) b = Math.max(b, evaluate(u)); }
    tot += b;
  }
  return tot / 7;
}
// Beam search over the discs the player can see: ply 1 places the current disc, then one ply per preview disc
// (Easy 3, Normal 1, Difficult 0), keeping the BEAM best boards. A line's value blends the immediate board with the
// best board at the end, so near-term safety still counts.
const BEAM = 5, BLEND = 0.7;
function bestDrop(s, preview) {
  let best = null, bestV = -Infinity;
  for (let c = 0; c < N; c++) {
    const t = clone(s); if (!drop(t, c)) continue;
    const v0 = evaluate(t);
    let frontier = [t], deep = v0;
    for (let ply = 0; ply < preview && frontier.length; ply++) {
      const next = [];
      for (const f of frontier) {
        if (f.dead || f.won) { next.push(f); continue; }
        for (let c2 = 0; c2 < N; c2++) { const u = clone(f); if (drop(u, c2)) { u._v = evaluate(u); next.push(u); } }
      }
      if (!next.length) break;
      next.sort((a, b) => (b._v ?? evaluate(b)) - (a._v ?? evaluate(a)));
      frontier = next.slice(0, BEAM);
      deep = frontier[0]._v ?? evaluate(frontier[0]);
    }
    if (EXPERT) deep = expValue(preview ? frontier[0] : t);
    const v = (preview || EXPERT) ? (1 - BLEND) * v0 + BLEND * deep : v0;
    if (v > bestV) { bestV = v; best = c; }
  }
  return { col: best, v: bestV };
}
// Pick style: add one disc at a time (the one that leaves the best board) until another pick stops helping.
function bestPick(s) {
  const t = tierOf(s.meter); let picks = [], bestV = -Infinity;
  for (let k = 0; k < t; k++) {
    let add = null, v1 = bestV;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      if (!s.grid[r][c] || picks.some(p => p[0] === r && p[1] === c)) continue;
      const u = clone(s); if (!usePick(u, picks.concat([[r, c]]))) continue;
      const v = evaluate(u); if (v > v1) { v1 = v; add = [r, c]; }
    }
    if (!add) break; picks.push(add); bestV = v1;
  }
  return { at: picks.length ? picks : null, v: bestV };
}
function bestArea(s) {
  let best = null, bestV = -Infinity;
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const t = clone(s); if (!usePower(t, r, c)) continue;
    const v = evaluate(t); if (v > bestV) { bestV = v; best = [r, c]; }
  }
  return { at: best, v: bestV };
}
// Policy: blast when it beats the best plain drop by a margin, or whenever the board is in danger.
function playGame(mode, seed) {
  const s = newState(mode, mulberry(seed)), pick = !!CFG.blastPick;
  let n = 0;
  while (!s.dead && !s.won && n < OPT.maxDrops) {
    if (!OPT.noblast && MODES[mode].power && tierOf(s.meter) > 0) {
      const d = bestDrop(s, 0), b = pick ? bestPick(s) : bestArea(s);
      if (b.at && (b.v > d.v + 60 || Math.max(...heights(s.grid)) >= 5)) { if (pick) usePick(s, b.at); else usePower(s, b.at[0], b.at[1]); continue; }
    }
    const d = bestDrop(s, MODES[mode].pre);
    if (d.col === null) { s.dead = true; break; }
    drop(s, d.col); n++;
  }
  return { drops: n, rounds: s.level - 1, score: s.score, won: s.won, dead: s.dead, ...s.stats };
}
function summarize(mode, res) {
  const q = (a, p) => { const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
  const mean = f => res.reduce((a, r) => a + f(r), 0) / res.length, rounds = res.map(r => r.rounds);
  return {
    mode, games: res.length, lost: res.filter(r => r.dead).length, won: res.filter(r => r.won).length,
    aliveAtCap: res.filter(r => !r.dead && !r.won).length,
    roundsMedian: q(rounds, .5), roundsP10: q(rounds, .1), roundsP90: q(rounds, .9), roundsMin: Math.min(...rounds), roundsMax: Math.max(...rounds),
    dropsMedian: q(res.map(r => r.drops), .5), scoreMedian: q(res.map(r => r.score), .5),
    bonusDropsPerGame: +mean(r => r.bonusDrops).toFixed(1),
    blastsPerRound: +(mean(r => r.blasts) / Math.max(1e-9, mean(r => r.rounds))).toFixed(2),
  };
}

// ---------- cross-check against the real page ----------
async function crossCheck() {
  const { JSDOM } = require('jsdom');
  let html = fs.readFileSync(path.join(WWW, 'index.html'), 'utf8');
  const end = '})();\n</script>', i = html.lastIndexOf(end); if (i < 0) throw new Error('page end not found');
  html = html.slice(0, i) + 'window.__ufs={findClear:findClear,gravity:gravity,set:function(g){grid=g},get:function(){return grid}};\n' + html.slice(i);
  const dom = new JSDOM(html, { url: 'http://localhost/', runScripts: 'dangerously', pretendToBeVisual: true });
  await new Promise(r => setTimeout(r, 200));
  const U = dom.window.__ufs, rand = mulberry(7);
  let bad = 0;
  for (let k = 0; k < 2000; k++) {
    const g = Array.from({ length: N }, () => Array.from({ length: N }, () => { const x = rand(); return x < .45 ? null : x < .55 ? { kind: 'b', v: 0 } : { kind: 'n', v: 1 + Math.floor(rand() * 7) }; }));
    U.set(dom.window.JSON.parse(JSON.stringify(g)));
    if (JSON.stringify(U.findClear()) !== JSON.stringify(findClear(g))) bad++;
    gravity(g); U.gravity();
    if (JSON.stringify(U.get().map(r => r.map(d => d && d.kind + d.v))) !== JSON.stringify(g.map(r => r.map(d => d && d.kind + d.v)))) bad++;
  }
  dom.window.close();
  return bad;
}

function markdown(rows) {
  const k = v => v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? Math.round(v / 1e3) + 'k' : String(v);
  const head = '| Mode | Rounds, median | Spread (p10-p90) | Min-max | Alive at cap | Score, median | Blasts per round | Bonus drops per game |\n|---|---|---|---|---|---|---|---|\n';
  return head + rows.map(r => `| ${NAMES[r.mode]} | **${r.roundsMedian}** | ${r.roundsP10}-${r.roundsP90} | ${r.roundsMin}-${r.roundsMax} | ${r.aliveAtCap} of ${r.games} | ${k(r.scoreMedian)} | ${r.blastsPerRound} | ${r.bonusDropsPerGame} |`).join('\n') + '\n';
}

if (!isMainThread) {
  const res = []; for (let g = 0; g < OPT.games; g++) res.push(playGame(workerData.mode, 1000 + g));
  parentPort.postMessage(summarize(workerData.mode, res));
} else {
  (async () => {
    const bad = await crossCheck();
    console.log('cross-check vs real page (2000 random boards, findClear + gravity): ' + (bad ? bad + ' MISMATCHES' : 'identical'));
    if (bad) process.exit(1);
    const rules = `${CFG.dropsPerRound} drops per round, chain moves ${CFG.chainMoves > 0 ? '+1 per ' + CFG.chainMoves + ' chain step(s) (not Difficult)' : 'off'}, ` +
      `Power Blast ${CFG.blastPick ? 'pick-N' : 'area shapes'} at ${k2(CFG.thresholds[0])}-${k2(CFG.thresholds[6])}${OPT.noblast ? ' (bot never blasts)' : ''}`;
    console.log('rules: ' + rules);
    console.log(`bot: ${OPT.bot}, ${OPT.games} games per mode, cap ${OPT.maxDrops} drops${Object.keys(OPT.cfg).length ? ', overrides ' + JSON.stringify(OPT.cfg) : ''}\n`);
    const t0 = Date.now();
    const rows = await Promise.all(OPT.modes.map(mode => new Promise((ok, fail) => {
      const w = new Worker(__filename, { workerData: { mode, opt: OPT } });
      w.once('message', ok); w.once('error', fail);
    })));
    const md = markdown(rows);
    console.log(md);
    console.log(`done in ${Math.round((Date.now() - t0) / 1000)}s`);
    const meta = { date: new Date().toISOString(), bot: OPT.bot, games: OPT.games, maxDrops: OPT.maxDrops, noblast: OPT.noblast, overrides: OPT.cfg, rules };
    if (OPT.json) fs.writeFileSync(OPT.json, JSON.stringify(Object.assign(meta, { cfg: CFG, rows }), null, 1));
    if (OPT.md) fs.writeFileSync(OPT.md, `**Rules:** ${rules}  \n**Bot:** ${OPT.bot}, ${OPT.games} games per mode, cap ${OPT.maxDrops} drops` +
      (Object.keys(OPT.cfg).length ? `, overrides \`${JSON.stringify(OPT.cfg)}\`` : '') + '\n\n' + md);
  })().catch(e => { console.error(e.message || e); process.exit(1); });
}
function k2(v) { return v >= 1e6 ? v / 1e6 + 'M' : v >= 1e3 ? v / 1e3 + 'k' : String(v); }
