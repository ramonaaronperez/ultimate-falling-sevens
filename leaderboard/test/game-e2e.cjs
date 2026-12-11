// Browser-less end-to-end check of the web trial and the world leaderboard client (happy-dom).
// Needs: python3 -m http.server 8000 --directory www   and   MIN_MS_PER_ROUND=100 node --no-warnings leaderboard/test/dev-server.mjs 8787
// Then: node leaderboard/test/game-e2e.cjs   (restart the dev server between runs; it keeps scores in memory)
const { Window } = require('happy-dom') /* npm i -D happy-dom (test only) */;
const fs = require('fs');
const html = fs.readFileSync(require('path').join(__dirname, '../../www/index.html'), 'utf8');
let pass = 0, fail = 0; const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL', m, x ?? ''); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errs = [];
function load(url, { store = false, capacitor = false, ls = {}, share } = {}) {
  const w = new Window({ url, width: 390, height: 844, settings: { enableJavaScriptEvaluation: true, suppressInsecureJavaScriptEnvironmentWarning: true, disableCSSFileLoading: true, disableJavaScriptFileLoading: true, disableIframePageLoading: true } });
  if (share) for (const [k, v] of Object.entries(share)) w.localStorage.setItem(k, v);
  for (const [k, v] of Object.entries(Object.assign({ ufs_lb_api: 'http://localhost:8787', ufs_sound: '0' }, ls))) w.localStorage.setItem(k, v);
  if (store) {
    const mm = w.matchMedia.bind(w);
    w.matchMedia = q => /display-mode:\s*standalone/.test(q) ? { matches: true, media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} } : mm(q);
    Object.defineProperty(w.document, 'referrer', { get: () => 'app-info://platform/microsoft-store', configurable: true });
  }
  if (capacitor) w.Capacitor = { isNativePlatform: () => true };
  w.addEventListener('error', e => errs.push(String(e.error && e.error.stack || e.message)));
  w.document.write(html);
  return w;
}
const $ = (w, s) => w.document.querySelector(s);
const txt = (w, s) => $(w, s).textContent;
const key = (w, k) => w.document.body.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true }));
const LS = w => Object.fromEntries(Array.from({ length: w.localStorage.length }, (_, i) => [w.localStorage.key(i), w.localStorage.getItem(w.localStorage.key(i))]));
async function play(w, pred, max = 90) {
  for (let i = 0; i < max; i++) {
    if (pred()) return true;
    if (i % 2) key(w, 'ArrowRight'); else key(w, 'ArrowLeft'); if (i % 7 === 0) for (let k = 0; k < 3; k++) key(w, 'ArrowRight');
    key(w, ' '); await sleep(1100);
  }
  return pred();
}
const FAST = JSON.stringify({ dropsPerRound: 2 });
(async () => {
  // 1. web trial
  let w = load('http://localhost:8000/?trial=1', { ls: { ufs_cfg_dev: FAST } }); await sleep(800);
  ok(txt(w, '#modedesc').includes('Free trial: 3 rounds'), 'trial note in mode line', txt(w, '#modedesc'));
  ok(txt(w, '#level') === '1/3', 'HUD shows 1/3', txt(w, '#level'));
  ok(await play(w, () => $(w, '#over').classList.contains('on')), 'game ended');
  ok(txt(w, '#overt') === 'Free trial complete', 'trial over screen', txt(w, '#overt') + ' / round ' + txt(w, '#level'));
  const links = [...w.document.querySelectorAll('#buylinks a')];
  ok(!$(w, '#buybox').hidden && links.length === 1 && links[0].href === 'https://apps.microsoft.com/detail/9N7R72K2NTKQ', 'one Microsoft Store button', links.map(a => a.href));
  ok(JSON.parse(LS(w).ufs_lb_q || '[]').length === 0, 'trial game posts nothing');
  const saved = LS(w);
  w.close();
  w = load('http://localhost:8000/?trial=1', { share: saved }); await sleep(800);
  ok(txt(w, '#overt') === 'Free trial complete' && !$(w, '#buybox').hidden && $(w, '#over').classList.contains('on'), 'trial screen survives reload');
  $(w, '#again').click(); await sleep(300);
  ok(txt(w, '#level') === '1/3' && !$(w, '#over').classList.contains('on') && $(w, '#buybox').hidden, 'Play again starts a new trial game');
  $(w, '.tabs button[data-t=scores]').click(); await sleep(1200);
  ok(!$(w, '#world').hidden && txt(w, '#gnote').includes('Get the full game'), 'world board visible to trial players, with buy link', txt(w, '#gnote'));
  ok(/No scores yet/.test(txt(w, '#ghs')), 'empty world board', txt(w, '#ghs'));
  w.close();
  // an existing long web game (e.g. round 12) finishes its current round, then the trial screen shows
  w = load('http://localhost:8000/?trial=1', { ls: { ufs_cfg_dev: FAST, ufs_games: JSON.stringify({ easy: { v: 1, grid: Array.from({ length: 7 }, () => Array(7).fill(0)), queue: [1, 2, 3, 4], score: 5000, level: 12, drops: 1, dropsMax: 2, meter: 0, dead: false, won: false } }) } }); await sleep(800);
  ok(txt(w, '#level') === '12', 'old long game shows its round', txt(w, '#level'));
  ok(await play(w, () => $(w, '#over').classList.contains('on'), 6) && txt(w, '#overt') === 'Free trial complete', 'old long game stops at the end of its round', txt(w, '#overt'));
  w.close();

  // 2. Microsoft Store app
  w = load('http://localhost:8000/?trial=1', { store: true, ls: { ufs_cfg_dev: FAST } }); await sleep(1500);
  ok(!txt(w, '#modedesc').includes('Free trial') && txt(w, '#level') === '1', 'no trial in the Store app');
  ok(LS(w).ufs_ed === 'msstore', 'Store launch remembered');
  const tok = (JSON.parse(LS(w).ufs_games).easy || {}).tok;
  ok(/^v1\.easy\./.test(tok || ''), 'run token saved with the game', tok);
  ok(await play(w, () => +txt(w, '#level') >= 4 || $(w, '#over').classList.contains('on')) && +txt(w, '#level') >= 4, 'Store app plays past round 3', txt(w, '#level') + ' ' + txt(w, '#overt'));
  // end the game: gray board except one top cell, then drop a 1 there
  const st = LS(w); const g = JSON.parse(st.ufs_games);
  Object.assign(g.easy, { grid: Array.from({ length: 7 }, (_, r) => Array.from({ length: 7 }, (_, c) => (r === 0 && c === 3) ? 0 : ['b', 0])), queue: [1, 1, 1, 1], score: 123456, level: 5, drops: 2, dead: false });
  st.ufs_games = JSON.stringify(g); w.close();
  w = load('http://localhost:8000/', { store: true, share: st }); await sleep(1200);
  key(w, ' '); await sleep(1500);
  ok(txt(w, '#overt') === 'Board full' && !$(w, '#initbox').hidden, 'game over asks for initials', txt(w, '#overt'));
  ok(JSON.parse(LS(w).ufs_lb_q).length === 1, 'score waits for initials');
  $(w, '#initials').value = 'rap'; $(w, '#initsave').click(); await sleep(1500);
  ok(/World rank #1 of 1/.test(txt(w, '#msg')), 'posted, rank shown', txt(w, '#msg'));
  ok(JSON.parse(LS(w).ufs_lb_q).length === 0, 'queue emptied');
  $(w, '.tabs button[data-t=scores]').click(); await sleep(1200);
  ok(/1\. RAP/.test(txt(w, '#ghs')) && /123,4\d\d/.test(txt(w, '#ghs')), 'world board lists the score', txt(w, '#ghs').slice(0, 100));
  ok(txt(w, '#gnote').startsWith('Top 10 players'), 'full-edition note');
  const st2 = LS(w); w.close();
  // second game, initials known, not a local top 10 -> posts without asking
  // (local board already has one score; make it a top-10 miss by filling 10 bigger local scores)
  const big = Array.from({ length: 10 }, (_, i) => ({ s: 9e8 - i, r: 9, d: Date.now() + i, m: 'easy', n: 'BIG' }));
  st2.ufs_scores = JSON.stringify(big);
  const g2 = JSON.parse(st2.ufs_games); g2.easy = { v: 1, grid: Array.from({ length: 7 }, (_, r) => Array.from({ length: 7 }, (_, c) => (r === 0 && c === 3) ? 0 : ['b', 0])), queue: [1, 1, 1, 1], score: 5000, level: 2, drops: 2, dropsMax: 2, meter: 0, dead: false, won: false };
  st2.ufs_games = JSON.stringify(g2);
  w = load('http://localhost:8000/', { store: true, share: st2 }); await sleep(1500);
  key(w, ' '); await sleep(2000);
  ok($(w, '#initbox').hidden && /World rank #2 of 2/.test(txt(w, '#msg')), 'reuses saved initials and posts', txt(w, '#msg'));
  w.close();
  // same machine, normal browser tab: trial
  w = load('http://localhost:8000/?trial=1', { share: { ufs_ed: 'msstore' } }); await sleep(600);
  ok(txt(w, '#modedesc').includes('Free trial'), 'browser tab on the Store machine still gets the trial');
  w.close();

  // 3. Android app
  w = load('http://localhost:8000/?trial=1', { capacitor: true }); await sleep(600);
  ok(!txt(w, '#modedesc').includes('Free trial') && txt(w, '#level') === '1', 'Android app has no trial'); w.close();
  // 4. production host without ?trial: trial on; localhost dev without ?trial: off
  w = load('https://ramonaaronperez.github.io/ultimate-falling-sevens/', { ls: { ufs_lb_api: '' } }); await sleep(400);
  ok(txt(w, '#modedesc').includes('Free trial'), 'trial on the GitHub Pages host'); w.close();
  w = load('http://localhost:8000/'); await sleep(400);
  ok(!txt(w, '#modedesc').includes('Free trial'), 'no trial on localhost without ?trial=1'); w.close();
  // 5. offline world board
  w = load('http://localhost:8000/', { ls: { ufs_lb_api: 'http://localhost:9' } }); await sleep(400);
  $(w, '.tabs button[data-t=scores]').click(); await sleep(2500);
  ok(/Couldn.t load/.test(txt(w, '#ghs')), 'offline message on the world board', txt(w, '#ghs')); w.close();

  ok(errs.length === 0, 'no page errors', errs.slice(0, 3));
  console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
