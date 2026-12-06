#!/usr/bin/env node
/* Difficulty simulator: a bot plays Easy / Normal / Difficult with the published tuning (www/tuning.json)
   and reports how long it survives, how often it hits the score cap (a "win"), and how much Power Blast helps.

   The rules here are a line-for-line port of the engine in www/index.html (findClear, gravity, revealAround,
   resolve, drop, pushRow, usePower). Before simulating, the script loads the real page in jsdom and checks the
   port against the real functions on random boards, so the two can't silently drift.

   Usage: node tests/sim/difficulty.js [games per mode=40] [max drops per game=2500] [--cfg '{"perDisc":10}'] [--noblast]
            [--gray N]          gray discs need N breaks in EVERY mode (default: 2 everywhere, as in the game since Dec 6)
            [--chainmoves N]    +1 drop in the current round for every Nth chain (a pop at chain level 2+); 0 = off. Default: chainMoves from tuning
            [--bot preview|old|expert] expert: preview search + Ramon's strategy tips in the board score. preview (default): beam search over the current disc + the preview queue the mode shows
                                (Easy 3, Normal 1, Difficult 0). old: the original 1-ply bot with 2-ply on Easy/Normal.
            [--json file]       also write the summary rows as JSON
   Env: SIM_MODES=easy,normal (subset of modes), SIM_BEAM (default 5), SIM_BLEND (default 0.7, weight of the deepest ply).
   Note: Easy with the preview bot often survives the whole drop cap, so a 100-game Easy run can take ~10 minutes.  */
'use strict';
const fs = require('fs'), path = require('path');
const WWW = path.join(__dirname, '..', '..', 'www');
const args = process.argv.slice(2);
const NOBLAST = args.includes('--noblast'); if (NOBLAST) args.splice(args.indexOf('--noblast'), 1);
// --pickblast: each Power Blast level is one single-disc pop the player aims; using k of them drops the meter
// to the start of level N-k (as in the game since Dec 6, blastPick 1)
const PICK = args.includes('--pickblast'); if (PICK) args.splice(args.indexOf('--pickblast'), 1);
function flag(name, dflt) { const i = args.indexOf(name); if (i < 0) return dflt; const v = args[i + 1]; args.splice(i, 2); return v; }
const GRAY_ALL = +flag('--gray', 0), CHAIN_MOVES_ARG = flag('--chainmoves', null), BOT = flag('--bot', 'preview'), JSON_OUT = flag('--json', process.env.SIM_JSON || '');
const cfgIdx = args.indexOf('--cfg');
const override = cfgIdx >= 0 ? JSON.parse(args.splice(cfgIdx, 2)[1]) : {};
const GAMES = +args[0] || 40, MAX_DROPS = +args[1] || 2500;
const CFG = Object.assign(JSON.parse(fs.readFileSync(path.join(WWW, 'tuning.json'), 'utf8')).cfg, override);
const MODES = { easy: { pre: 3, power: 1, gray: 2 }, normal: { pre: 1, power: 1, gray: 2 }, hard: { pre: 0, power: 0, gray: 2, nochain: 1 } };
if (GRAY_ALL) for (const m in MODES) MODES[m].gray = GRAY_ALL;
const CHAIN_MOVES = CHAIN_MOVES_ARG !== null ? +CHAIN_MOVES_ARG : +(CFG.chainMoves || 0);
const N = 7;

// ---------- seeded RNG so runs are repeatable ----------
function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---------- engine port (state object instead of globals) ----------
function newState(mode, rand, seed) {
  const s = { mode, rand, grid: [], queue: [], score: 0, meter: 0, level: 1, drops: CFG.dropsPerRound, won: false, dead: false, chains: 0,
    stats: { bonusDrops: 0, blasts: 0, blastTier: [0, 0, 0, 0, 0, 0, 0, 0], maxChain: 0, pops: 0, rounds: 0, fullClears: 0, boardClears: 0 } };
  const rnd = () => 1 + Math.floor(rand() * 7);
  s.rnd = rnd;
  let tries = 0;
  do {
    s.grid = Array.from({ length: N }, () => Array(N).fill(null));
    for (let i = 0; i < 10; i++) { const cc = Math.floor(rand() * N); for (let rr = N - 1; rr >= 2; rr--) if (!s.grid[rr][cc]) { s.grid[rr][cc] = { kind: 'n', v: rnd() }; break; } }
  } while (findClear(s.grid).length && ++tries < 200);
  s.queue = [rnd(), rnd(), rnd(), rnd()];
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
function hitGray(s, d) {
  if (d.kind === 'b') { if (MODES[s.mode].gray >= 2) { d.kind = 'c'; return 'crack'; } d.kind = 'n'; d.v = s.rnd(); return 'snap'; }
  if (d.kind === 'c') { d.kind = 'n'; d.v = s.rnd(); return 'snap'; }
  return '';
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
  const cnt = {}; m.forEach(p => { const v = s.grid[p[0]][p[1]].v; cnt[v] = (cnt[v] || 0) + 1; });
  let t = 0; for (const n in cnt) t += n * cnt[n] * CFG.perDisc;
  return Math.round(t * CFG.chainMult[Math.min(chain, 10) - 1]);
}
const isEmpty = g => g.every(row => row.every(x => !x));
function resolve(s, startChain, skipBonus) {
  let chain = startChain || 1;
  for (;;) {
    const m = findClear(s.grid); if (!m.length) break;
    const pts = stepPts(s, m, chain);
    if (MODES[s.mode].power && (CFG.chargeAll || chain >= 2)) s.meter = Math.min(CFG.thresholds[6], s.meter + pts);
    gain(s, pts); s.stats.pops += m.length; if (chain > s.stats.maxChain) s.stats.maxChain = chain;
    if (CHAIN_MOVES && !MODES[s.mode].nochain && chain >= 2 && ++s.chains % CHAIN_MOVES === 0) { s.drops++; s.stats.bonusDrops++; }
    m.forEach(p => { s.grid[p[0]][p[1]] = null; });
    revealAround(s, m); gravity(s.grid);
    if (s.won) break;
    chain++;
  }
  if (isEmpty(s.grid) && !s.won && !skipBonus) { gain(s, CFG.boardClear); s.stats.boardClears++; }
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
    s.level++; s.stats.rounds++; s.drops = CFG.dropsPerRound;
    resolve(s, next);
    if (s.won) return true;
  }
  if (s.grid[0].every(x => x)) s.dead = true;
  return true;
}
function area(r, c, t) {
  const w = CFG.blastW[t - 1], h = CFG.blastH[t - 1];
  return { w, h, r0: Math.max(0, Math.min(N - h, r - Math.floor((h - 1) / 2))), c0: Math.max(0, Math.min(N - w, c - Math.floor((w - 1) / 2))) };
}
function usePower(s, r, c) {
  const t = tierOf(s.meter); if (!t) return false;
  const a = area(r, c, t), cells = [];
  for (let i = a.r0; i < a.r0 + a.h; i++) for (let j = a.c0; j < a.c0 + a.w; j++) if (s.grid[i][j]) cells.push([i, j]);
  if (!cells.length) return false;
  s.meter = 0; s.stats.blasts++; s.stats.blastTier[t]++;
  const full = CFG.blastW[t - 1] >= N && CFG.blastH[t - 1] >= N;
  if (full) { gain(s, CFG.fullClear); s.stats.fullClears++; } else gain(s, cells.length * CFG.powerDisc);
  cells.forEach(p => { s.grid[p[0]][p[1]] = null; });
  revealAround(s, cells); gravity(s.grid);
  resolve(s, 1, full);
  return true;
}

// ---------- bot ----------
const clone = s => {
  const c = Object.assign({}, s); c.grid = s.grid.map(r => r.map(d => d && { kind: d.kind, v: d.v }));
  // preview bot: anything the player can't see yet (a gray disc's revealed number, discs past the preview)
  // becomes a 0 placeholder that never pops. Searching with made-up random values lets the search pick lines
  // that only work because of a lucky reveal, which made deeper lookahead play WORSE. This also keeps the
  // search from advancing the real game's RNG. (The old bot keeps its original behaviour so its numbers reproduce.)
  if (BOT !== 'old') c.rnd = () => 0;
  c.queue = s.queue.slice(); c.stats = Object.assign({}, s.stats, { blastTier: s.stats.blastTier.slice() }); return c;
};
function heights(g) { const h = []; for (let c = 0; c < N; c++) { let k = 0; for (let r = 0; r < N; r++) if (g[r][c]) { k = N - r; break; } h.push(k); } return h; }
// Board quality: fewer discs, lower max column, fewer grays, and room before the next gray row rises.
function evalState(s) {
  if (s.dead) return -1e12;
  if (s.won) return 1e12;
  let filled = 0, grays = 0, numbered = 0;
  for (const row of s.grid) for (const d of row) if (d) { filled++; if (d.kind !== 'n') grays++; else numbered++; }
  const h = heights(s.grid), maxH = Math.max(...h);
  const danger = maxH >= 6 ? 400 : maxH >= 5 ? 120 : 0;
  const bump = h.reduce((a, x, i) => a + (i ? Math.abs(x - h[i - 1]) : 0), 0);
  return -filled * 10 - grays * 6 - maxH * 15 - danger - bump * 2 - (s.drops === 1 ? maxH * 10 : 0) + Math.log10(1 + s.score) * 2;
}
// Expert eval: evalState plus Ramon's strategy tips (Dec 6):
//  1. keep the left/right edge columns low ("broken") so row runs stay short and 5/6/7 pop early
//  2. keep a fully open column (or at least a safe spot for a 1)
//  3. don't drop below the current height unless it pops (a buried small number can only pop sideways)
//  4. 5/6/7 in a stack are fine (they pop as the column grows); small numbers that get covered get stuck
//  5. don't leave 1s lying around
// Weights can be overridden with SIM_W='{"stuck":12,...}' for tuning the bot itself.
// Defaults from a weight search (200 games Normal + Difficult): penalising 1s and low edges helped; the "stuck"
// and open-column terms made the bot worse in this form, so they are off (kept for experiments).
const W = Object.assign({ stuck: 0, stuckSmall: 0, one: 12, open: 0, edge: 4, cover: 0 }, JSON.parse(process.env.SIM_W || '{}'));
function evalExpert(s) {
  const base = evalState(s); if (s.dead || s.won) return base;
  const g = s.grid, h = heights(g);
  let pen = 0;
  for (let c = 0; c < N; c++) for (let r = N - h[c]; r < N; r++) {
    const d = g[r][c]; if (!d || d.kind !== 'n') continue;
    if (d.v === 1) pen += W.one;
    if (d.v < h[c]) {                      // column already taller than the number: it can only pop sideways now
      pen += W.stuck + (d.v <= 3 ? W.stuckSmall : 0);
      const above = h[c] - (N - r);        // discs stacked on top of it
      if (d.v <= 3) pen += above * W.cover;
    }
  }
  const minH = Math.min(...h);
  const bonus = (minH === 0 ? W.open : 0) + (h[0] < h[1] ? W.edge : 0) + (h[6] < h[5] ? W.edge : 0);
  return base - pen + bonus;
}
// Expectimax ply for the expert bot: the next unseen disc is 1..7 with equal odds; for each value take the best
// column, then average. This is how a player thinks "will this spot still be OK whatever comes next?"
const EXP = +(process.env.SIM_EXP ?? 1);
function expValue(s, ev) {
  if (s.dead || s.won) return ev(s);
  let tot = 0;
  for (let v = 1; v <= 7; v++) {
    let b = -1e12;
    for (let c = 0; c < N; c++) { const u = clone(s); u.queue[0] = v; if (drop(u, c)) b = Math.max(b, ev(u)); }
    tot += b;
  }
  return tot / 7;
}
const EVAL = () => BOT === 'expert' ? evalExpert : evalState;
function bestDrop(s, lookahead) {
  let best = null, bestV = -Infinity;
  for (let c = 0; c < N; c++) {
    const t = clone(s); if (!drop(t, c)) continue;
    let v = evalState(t);
    if (lookahead && !t.dead && !t.won) {   // 2-ply on the next disc (known in Easy / Normal)
      let b2 = -Infinity;
      for (let c2 = 0; c2 < N; c2++) { const u = clone(t); if (drop(u, c2)) b2 = Math.max(b2, evalState(u)); }
      if (b2 > -Infinity) v = 0.4 * v + 0.6 * b2;
    }
    if (v > bestV) { bestV = v; best = c; }
  }
  return { col: best, v: bestV };
}
// Preview bot: beam search over the discs the player can see. Ply 1 places the current disc, plies 2..k+1 place
// the k preview discs (Easy 3, Normal 1, Difficult 0). Each ply keeps the BEAM best boards; a line's value is
// the best board reachable at the end, blended with the immediate board so near-term safety still counts.
const BEAM = +(process.env.SIM_BEAM || 5), BLEND = +(process.env.SIM_BLEND || 0.7);
function bestDropPreview(s, preview) {
  const evalState = EVAL();
  let best = null, bestV = -Infinity;
  for (let c = 0; c < N; c++) {
    const t = clone(s); if (!drop(t, c)) continue;
    const v0 = evalState(t);
    let frontier = [t], deep = v0;
    for (let ply = 0; ply < preview && frontier.length; ply++) {
      const next = [];
      for (const f of frontier) {
        if (f.dead || f.won) { next.push(f); continue; }
        for (let c2 = 0; c2 < N; c2++) { const u = clone(f); if (drop(u, c2)) { u._v = evalState(u); next.push(u); } }
      }
      if (!next.length) break;
      next.sort((a, b) => (b._v ?? evalState(b)) - (a._v ?? evalState(a)));
      frontier = next.slice(0, BEAM);
      deep = frontier[0]._v ?? evalState(frontier[0]);
    }
    if (BOT === 'expert' && EXP) deep = preview ? expValue(frontier[0], evalState) : expValue(t, evalState);
    const v = (preview || (BOT === 'expert' && EXP)) ? (1 - BLEND) * v0 + BLEND * deep : v0;
    if (v > bestV) { bestV = v; best = c; }
  }
  return { col: best, v: bestV };
}
function usePick(s, cells) {   // pick-blast: pop the chosen single discs at once
  const t = tierOf(s.meter); if (!t || !cells.length || cells.length > t) return false;
  const left = t - cells.length; s.meter = left > 0 ? CFG.thresholds[left - 1] : 0; s.stats.blasts += cells.length; s.stats.blastTier[t]++;
  gain(s, cells.length * CFG.powerDisc);
  cells.forEach(p => { s.grid[p[0]][p[1]] = null; });
  revealAround(s, cells); gravity(s.grid);
  resolve(s, 1);
  return true;
}
// Greedy targeting: add one disc at a time, each time the one that leaves the best board; stop when another pick
// no longer helps or the level's count is reached.
function bestPick(s) {
  const evalState = EVAL(), t = tierOf(s.meter); let picks = [], bestV = -Infinity;
  for (let k = 0; k < t; k++) {
    let add = null, v1 = bestV;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      if (!s.grid[r][c] || picks.some(p => p[0] === r && p[1] === c)) continue;
      const u = clone(s); if (!usePick(u, picks.concat([[r, c]]))) continue;
      const v = evalState(u); if (v > v1) { v1 = v; add = [r, c]; }
    }
    if (!add) break; picks.push(add); bestV = v1;
  }
  return { at: picks.length ? picks : null, v: bestV };
}
function bestBlast(s) {
  if (PICK) return bestPick(s);
  const evalState = EVAL();
  let best = null, bestV = -Infinity;
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const t = clone(s); if (!usePower(t, r, c)) continue;
    const v = evalState(t); if (v > bestV) { bestV = v; best = [r, c]; }
  }
  return { at: best, v: bestV };
}
// Policy: blast when it beats the best drop by a margin, or always when the board is in danger.
function playGame(mode, seed) {
  const s = newState(mode, mulberry(seed), seed);
  let n = 0;
  while (!s.dead && !s.won && n < MAX_DROPS) {
    const look = MODES[mode].pre > 0;
    if (!NOBLAST && MODES[mode].power && tierOf(s.meter) > 0) {
      const d = BOT === 'expert' ? bestDropPreview(s, 0) : bestDrop(s, false), b = bestBlast(s);
      const maxH = Math.max(...heights(s.grid));
      if (b.at && (b.v > d.v + 60 || maxH >= 5)) { if (PICK) usePick(s, b.at); else usePower(s, b.at[0], b.at[1]); continue; }
    }
    const d = BOT === 'old' ? bestDrop(s, look) : bestDropPreview(s, MODES[mode].pre);
    if (d.col === null) { s.dead = true; break; }
    drop(s, d.col); n++;
  }
  return { mode, drops: n, rounds: s.level - 1, score: s.score, won: s.won, dead: s.dead, capped: !s.dead && !s.won, ...s.stats };
}

// ---------- cross-check against the real page ----------
async function crossCheck() {
  const { JSDOM } = require('jsdom');
  let html = fs.readFileSync(path.join(WWW, 'index.html'), 'utf8');
  const hook = 'window.__ufs={findClear:findClear,gravity:gravity,set:function(g){grid=g},get:function(){return grid}};\n})();\n</script>';
  const i = html.lastIndexOf('})();\n</script>'); if (i < 0) throw new Error('page end not found');
  html = html.slice(0, i) + hook + html.slice(i + '})();\n</script>'.length);
  const dom = new JSDOM(html, { url: 'http://localhost/', runScripts: 'dangerously', pretendToBeVisual: true });
  await new Promise(r => setTimeout(r, 200));
  const U = dom.window.__ufs, rand = mulberry(7);
  let bad = 0;
  for (let k = 0; k < 2000; k++) {
    const g = Array.from({ length: N }, () => Array.from({ length: N }, () => { const x = rand(); return x < .45 ? null : x < .55 ? { kind: 'b', v: 0 } : { kind: 'n', v: 1 + Math.floor(rand() * 7) }; }));
    const mine = JSON.stringify(findClear(g));
    U.set(dom.window.JSON.parse(JSON.stringify(g)));
    if (JSON.stringify(U.findClear()) !== mine) bad++;
    gravity(g); U.gravity();
    if (JSON.stringify(U.get().map(r => r.map(d => d && d.kind + d.v))) !== JSON.stringify(g.map(r => r.map(d => d && d.kind + d.v)))) bad++;
  }
  dom.window.close();
  return bad;
}

(async () => {
  const bad = await crossCheck();
  console.log('cross-check vs real page (2000 random boards, findClear + gravity): ' + (bad ? bad + ' MISMATCHES' : 'identical'));
  if (bad) process.exit(1);
  console.log('tuning:', JSON.stringify(CFG));
  console.log(`bot: ${BOT}, gray breaks: ${GRAY_ALL ? GRAY_ALL + ' in every mode' : 'Easy ' + MODES.easy.gray + ' / Normal ' + MODES.normal.gray + ' / Difficult ' + MODES.hard.gray}, chain moves: ${CHAIN_MOVES ? '+1 per ' + CHAIN_MOVES + ' chain(s)' : 'off'}`);
  console.log(`games per mode: ${GAMES}, a game stops at ${MAX_DROPS} drops (= "plays forever")\n`);
  const rows = [];
  for (const mode of (process.env.SIM_MODES || 'easy,normal,hard').split(',')) {
    const res = []; for (let g = 0; g < GAMES; g++) res.push(playGame(mode, 1000 + g));
    const q = (a, p) => { const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
    const dr = res.map(r => r.rounds), wins = res.filter(r => r.won), lost = res.filter(r => r.dead), cap = res.filter(r => r.capped);
    rows.push({
      mode, lost: lost.length, wonByScoreCap: wins.length, stillAliveAtLimit: cap.length,
      roundsMedian: q(dr, .5), roundsP10: q(dr, .1), roundsP90: q(dr, .9),
      dropsMedian: q(res.map(r => r.drops), .5), dropsMean: Math.round(res.reduce((a, r) => a + r.drops, 0) / res.length),
      bonusDropsPerGame: +(res.reduce((a, r) => a + r.bonusDrops, 0) / res.length).toFixed(1),
      roundsToWinMedian: wins.length ? q(wins.map(r => r.rounds), .5) : '-',
      scoreMedian: q(res.map(r => r.score), .5),
      blastsPerGame: +(res.reduce((a, r) => a + r.blasts, 0) / res.length).toFixed(1),
      blastsPerRound: +(res.reduce((a, r) => a + r.blasts, 0) / Math.max(1, res.reduce((a, r) => a + r.rounds, 0))).toFixed(2),
      fullClears: res.reduce((a, r) => a + r.fullClears, 0),
      maxChain: Math.max(...res.map(r => r.maxChain)),
    });
  }
  console.table(rows);
  if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify({ bot: BOT, gray: GRAY_ALL || 'default', chainMoves: CHAIN_MOVES, noblast: NOBLAST, games: GAMES, maxDrops: MAX_DROPS, cfg: override, rows }, null, 1));
})();
