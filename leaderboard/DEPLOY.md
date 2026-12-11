# Deploy: world leaderboard + free web trial

Built Dec 11, 2026 on top of `main` @ `26b948b`. Nothing here has been pushed or deployed.

## What changed

| Where | What |
|---|---|
| `leaderboard/` (new) | Cloudflare Worker + D1: `GET /v1/scores`, `POST /v1/runs`, `POST /v1/scores`. Signed single-use run token per game (HMAC-SHA256), score/round/time bounds, per-IP rate limits (IP stored only as a keyed hash), CORS limited to the game's origins, `hidden` flag for moderation, `SEASON_START` for resets, daily cron cleanup. 46 tests: `node --no-warnings test/worker.test.mjs` (plain Node 22, no install). |
| `www/index.html` | Free web trial: on `ramonaaronperez.github.io` each game stops after round 3 with a "Free trial complete" screen and a Microsoft Store button (Steam/Play buttons appear when you fill their links). World top 10 per mode on the High Scores tab (everyone can read it). Full editions post scores, with initials, through an offline-safe queue. Settings live in one block: `STORE`, `TRIAL`, `LB`. |
| `www/sw.js` | `ufs-v14` so installed web copies update. |
| `www/privacy.html` | New "World leaderboard" section; the old text said nothing leaves the device. |

## How the Store app stays unlimited

The Microsoft Store app opens the same GitHub Pages site, so the game decides which build it is:

- **Microsoft Store app**: Microsoft Edge sends `Referer: app-info://platform/microsoft-store` on the first navigation of a PWA installed from the Store ([Microsoft docs](https://learn.microsoft.com/microsoft-edge/progressive-web-apps-chromium/how-to/microsoft-store)). The game remembers that (`localStorage ufs_ed`), but only honors it inside an installed-app window (`display-mode: standalone`). A normal browser tab, even on the same PC, stays on the trial. `?src=msstore` in the start URL works the same way, as a fallback.
- **Android (Capacitor)**: `window.Capacitor` is present, so no trial. This build bundles `www/`, so this matters.
- **Everything else** on the Pages host is the trial. `localhost`, the Claude-hosted mirror and the jsdom tests are not on the host list, so they stay unlimited (add `?trial=1` to see the trial anywhere).

**No new Store package is needed.** Check it once after deploying: open the installed Store app and confirm the mode line has no "Free trial" note and the round counter has no "/3". If it does show the trial, repackage in PWABuilder with the Windows start URL set to `https://ramonaaronperez.github.io/ultimate-falling-sevens/?src=msstore` and submit that package.

This is a deterrent, not DRM: anyone who edits localStorage in devtools, or uses a browser-installed copy with a faked flag, can get around it.

## 1. Cloudflare (once, from a PC with Node 20+)

```bash
cd leaderboard
npm install
npx wrangler login
npx wrangler d1 create ufs-leaderboard          # copy the database_id into wrangler.jsonc
npx wrangler d1 migrations apply ufs-leaderboard --remote
npx wrangler secret put RUN_TOKEN_SECRET        # paste a long random string, e.g. from: openssl rand -hex 32
npx wrangler deploy                             # prints https://ufs-leaderboard.<your-subdomain>.workers.dev
curl https://ufs-leaderboard.<your-subdomain>.workers.dev/       # {"ok":true,...}
```

Keep `RUN_TOKEN_SECRET` in your password manager. Changing it invalidates games in progress (their scores just won't post).

## 2. Game (GitHub)

1. In `www/index.html`, set `LB={api:'https://ufs-leaderboard.<your-subdomain>.workers.dev',top:10};` (no trailing slash).
2. When Steam or Google Play pages exist, fill `STORE.steam` / `STORE.play`. Empty links hide their buttons.
3. Commit everything (the patch file applies with `git am` on `main`) and push to `main`. The Pages workflow deploys the web version. The Android workflow rebuilds the APK with the same code.

Open PR #1 (`chore/cleanup-sims`) also edits `www/index.html`, so whichever merges second may need a small conflict fix.

## Day-to-day

| Task | Command (in `leaderboard/`) |
|---|---|
| Hide a bad entry | `npx wrangler d1 execute ufs-leaderboard --remote --command "UPDATE scores SET hidden=1 WHERE initials='XXX' AND score=123"` |
| See the top of a board | `npx wrangler d1 execute ufs-leaderboard --remote --command "SELECT id,initials,score,rounds,edition,datetime(created_at/1000,'unixepoch') FROM scores WHERE mode='easy' ORDER BY score DESC LIMIT 20"` |
| Reset the boards | set `SEASON_START` in `wrangler.jsonc` to the current time in ms, then `npx wrangler deploy` |
| Logs | `npx wrangler tail` |
| Local run | `npx wrangler d1 migrations apply ufs-leaderboard --local && npx wrangler dev` (add `http://localhost:8000` to `ALLOWED_ORIGINS`), then serve `www/` on port 8000 and run `localStorage.ufs_lb_api='http://localhost:8787'` in the browser console |

Free-plan limits are far above what this needs (100k Worker requests a day; D1 5M row reads a day). Edge caching of the board (30 s) only works on a custom domain; on `workers.dev` every read hits D1, which is fine at this size.

## Store listings and privacy

- `www/privacy.html` now describes the leaderboard. Deploy it with the rest.
- **Google Play Data safety** (before a Play release): answer that the app collects data, type *App activity → Other user-generated content* (initials and scores), shared publicly in-app, not used for ads, processed for app functionality. The earlier "Collects data: No" answer in `store/RELEASE.md` no longer holds.
- `store/LISTING.md` "no accounts, no tracking" stays true. If you want, add a feature line: "World leaderboard with your initials".
