/* Store screenshots: seeds a mid-game board + sample scores, then captures phone (1080x1920) and desktop (1920x1080) shots.
   Usage: (cd www && python3 -m http.server 8765) &  then  node scripts/store-screenshots.js store/screenshots/raw
   Needs playwright (npm i -g playwright && npx playwright install chromium) or set PLAYWRIGHT / CHROME paths.
   Sample initials/scores are made up for the listing. */
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const OUT = process.argv[2];
const URL = 'http://127.0.0.1:8765/';
const now = Date.now();
// grid[r][c], r=0 top. n=number, b=gray (unbroken), c=cracked gray
const n = v => ['n', v], b = ['b', 0], c = ['c', 0], _ = 0;
const gridA = [
  [_, _, _, _, _, _, _],
  [_, _, _, _, _, _, _],
  [_, _, _, n(3), _, _, _],
  [_, n(5), _, n(2), _, _, _],
  [n(4), n(1), _, n(6), n(7), _, n(2)],
  [n(6), c, n(3), b, n(5), n(1), n(4)],
  [b, n(2), b, c, b, n(6), b],
];
const gridB = [
  [_, _, _, _, _, _, _],
  [_, _, _, _, _, _, _],
  [_, _, _, _, _, _, _],
  [_, _, _, _, _, n(1), _],
  [_, n(3), _, n(5), _, n(4), _],
  [n(7), n(6), n(2), c, n(3), b, n(5)],
  [c, b, n(4), b, n(6), c, b],
];
const games = {
  easy: { v: 1, grid: gridA, queue: [4, 7, 2, 5], score: 1846300, level: 9, drops: 3, dropsMax: 5, chains: 0, meter: 760000, dead: false, won: false, rec: 0, t: now },
  normal: { v: 1, grid: gridB, queue: [6, 3, 1, 2], score: 412800, level: 5, drops: 2, dropsMax: 5, chains: 0, meter: 300000, dead: false, won: false, rec: 0, t: now },
};
const S = (s, r, n, m, dd) => ({ s, r, n, m, d: now - dd * 6e5 });
const scores = [S(18463000, 41, 'RAP', 'easy', 1), S(9120400, 27, 'JMK', 'easy', 2), S(4377500, 18, 'ACE', 'easy', 3), S(2250100, 12, 'LUZ', 'easy', 4),
  S(1203400, 14, 'RAP', 'normal', 1), S(640800, 9, 'TOM', 'normal', 2), S(388200, 7, 'BEE', 'normal', 3),
  S(205600, 8, 'RAP', 'hard', 1), S(98700, 5, 'ZED', 'hard', 2)];
async function page(browser, vw, vh, dpr, mode) {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: dpr, colorScheme: 'dark', isMobile: vw < 800, hasTouch: vw < 800 });
  await ctx.addInitScript(([g, s, m]) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear();
      localStorage.setItem('ufs_games', g); localStorage.setItem('ufs_scores', s); localStorage.setItem('ufs_mode', m);
      localStorage.setItem('ufs_sound', '0'); sessionStorage.setItem('seeded', '1');
    }
  }, [JSON.stringify(games), JSON.stringify(scores), mode]);
  const p = await ctx.newPage();
  await p.goto(URL); await p.waitForTimeout(1200);
  return p;
}
const tab = async (p, t) => { await p.click(`.tabs button[data-t="${t}"]`); await p.waitForTimeout(500); };
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  for (const [tag, vw, vh, dpr] of [['phone', 432, 768, 2.5], ['desktop', 1280, 720, 1.5]]) {
    let p = await page(browser, vw, vh, dpr, 'easy');
    await p.screenshot({ path: `${OUT}/${tag}-1-easy.png` });
    // Power Blast aim/pick
    const usep = await p.$('#usep');
    if (usep && await usep.isEnabled()) { await usep.click(); await p.waitForTimeout(500);
      const box = await (await p.$('#board')).boundingBox();
      await p.mouse.click(box.x + box.width * 3.5 / 7, box.y + box.height * 5.5 / 7); await p.waitForTimeout(400);
      await p.screenshot({ path: `${OUT}/${tag}-2-powerblast.png` });
      const cp = await p.$('#cancelp'); if (cp) await cp.click().catch(() => {}); }
    await tab(p, 'scores'); await p.screenshot({ path: `${OUT}/${tag}-4-scores.png` });
    await tab(p, 'sounds'); await p.screenshot({ path: `${OUT}/${tag}-5-sounds.png` });
    await tab(p, 'info'); await p.screenshot({ path: `${OUT}/${tag}-6-info.png` });
    await p.context().close();
    p = await page(browser, vw, vh, dpr, 'normal');
    await p.screenshot({ path: `${OUT}/${tag}-3-normal.png` });
    await p.context().close();
  }
  await browser.close();
})();
