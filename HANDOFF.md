# Ultimate Falling Sevens: session handoff

Last updated: Dec 6, 2026. Read this first in a new session, then build guide section 8.

## Where things are

| What | Where |
|---|---|
| Code (master copy) | this repo, `www/index.html` (single-file game) |
| Web version (PWA) | https://ramonaaronperez.github.io/ultimate-falling-sevens/ |
| Tuning admin (owner only) | `www/tune.html` → `.../tune.html`, also https://claude.ai/artifact/RnyxWoCMHMEoCK9ZdZ9zdi |
| Published tuning | `www/tuning.json` (game falls back to `DEF` in index.html; the sync-tuning Action keeps them equal automatically) |
| Claude-hosted mirror | https://claude.ai/artifact/CnPj3Vg5opbUiYSHmw9JEg (republish index.html + tuning.json after each change) |
| Build guide | https://docs.google.com/document/d/1Z82Lt8SIzUxD5Yk6c3lN_hJW_uG5hnA5gilICvMyo-M (Status = section 8) |
| Tracker | https://claude.ai/artifact/WV2ZyMcHmBMPfNpgewrkDP (Tasks tab) |
| Ramon's source files | `E:\Ultimate Falling Sevens` on his PC (Break sizes.xlsx, Disc Break Shape.png) |

## How to work

1. Clone the repo, edit `www/`.
2. `npm ci && npm test` (DEF sync check, 67 game checks, admin tool check, ~500-drop fuzz). `npm run sim` = difficulty simulator (expert bot, 50 games per mode; `--set chainMoves=5` to try tuning; see README "Difficulty sims"). Or Actions → Difficulty sims → Run workflow. Needs Node 24 for the Capacitor CLI; tests run on Node 22+.
3. For layout changes, screenshot with Playwright at 320/390/430/768/1366 px wide (serve `www/` with `python3 -m http.server`).
4. Push to `main`: GitHub Actions builds the APK (Actions → Build Android APK → Artifacts) and publishes Pages. Start a run by hand with `gh api -X POST repos/ramonaaronperez/ultimate-falling-sevens/actions/workflows/<file>.yml/dispatches -f ref=main`.
5. Bump `VERSION` in `www/sw.js` when `index.html` changes, so installed web copies update (tuning.json is network-first and needs no bump; the sync Action bumps it when it rewrites DEF).
6. Update guide section 8 and the tracker before ending.

Blocked from Claude sessions: repo secrets and Pages settings APIs, GraphQL (`gh workflow run`), github.io and Google/Maven download servers (no local Android builds; use Actions).

## Game state (what's built)

- 7×7 board; a disc pops when its number = length of its unbroken row or column run (gray discs count).
- Rounds of 5 drops (tunable); round bonus, then a gray row rises. **Chains carry over a round end.**
- Gray discs: **2 breaks in every mode** since Dec 6 (S-10; Easy used 1). First shows the **gem crack image**, second reveals the number.
- **Extra move per chain** (Dec 6): +1 drop in the current round for every Nth chain step (pop at chain 2+), counted across the game (`CFG.chainMoves`, now 3; 0 = off; editable in tune.html). Never in Difficult. Saved per game as `chains`. The moves bar caps at 100% when drops exceed the round size.
- **No Full Number Blast** (area explosions and x100 bonus both removed). Pop score = disc number × discs popped × perDisc × chain multiplier.
- **Power Blast**: meter charges from every point (`chargeAll: 1`). **Pick style** (`blastPick: 1`, Dec 6): level N = N blasts; tap up to N discs, Blast! breaks them; each disc uses one level and the meter drops to the start of the level left. `blastPick: 0` switches back to area shapes by level (`CFG.blastW/blastH`, 1×1 ... 7×7 from Break sizes.xlsx) that use the whole meter. Cancel keeps the charge.
- Modes: Easy (3 next shown), Normal (1 next), Difficult (none, no Power Blast). Saved game per mode.
- Scores: top 10 per mode with 3-letter initials; leaderboards last reset Dec 6 05:55 UTC (`LEADERBOARD_RESET_AT`). Synced across devices only in the Claude-hosted copy (artifact db); elsewhere local.
- **Sounds tab**: 15 game moments, 6–8 synthesized choices each + None (Dec 6 sound pack added 3–4 per moment), volume. Picks in localStorage `ufs_sfx`. Defaults (4th field of each `LIB` entry) are Ramon's picks as of Dec 2: Wood tick, Marimba, Gravel crunch, Twig snap, Single bell, Short fanfare, Slide up, Full chord, Ding, Zap, Bonk, Gong, Rising sparkle, Chime cascade, Soft click. A test checks these.
- **Pop sound**: one disc = one pop; several at once = one chord in the chosen pop sound, rooted on the chain bell's note on chain 2+.
- **No board tap flash**: the mobile tap highlight is off (`-webkit-tap-highlight-color:transparent`); the column highlight stays.
- **Tuning (Dec 6)**: perDisc 100, chainMult 1,32,64…8192, roundBonus 30,000, chargeAll 1, blastPick 1, thresholds 250k, 500k, 1M, 2M, 4M, 8M, 16M, dropsPerRound 5, chainMoves 3, maxScore 999,999,999. The Info tab reads points per disc, drops per round and the final score from the live tuning.
- **Tuning auto-sync**: push to `www/tuning.json` → `.github/workflows/sync-tuning.yml` runs `scripts/sync-tuning.js` (DEF in index.html and tune.html + sw VERSION), commits, then dispatches the Pages and APK builds.
- **Difficulty (sim, expert bot, 50 games/mode, 1,500-drop cap, shipped rules Dec 7)**: Easy median 40 rounds (p10-p90 15-116), Normal 30 (9-73), Difficult 11 (8-16); no game reached the cap. Earlier option tables: project files `sims/`.
- **Animations (Dec 6, `FX` module)**: pop rings + shards, floating points ("+N", "Chain ×N", "+1 move"), chain board glow (light shake from ×3), Power Blast flash + shockwave + shake by level, board-clear sweep + confetti, gray crack dust, Power Blast pip pulse. Cosmetic only: runs alongside the existing pop/fall timings, adds no delay. Setting on the Sounds tab (localStorage `ufs_fx`): Auto (follows prefers-reduced-motion) / Full / Reduced (fades only) / Off.
- Header (title, tabs, mode row with Sound On/Off, score row) matches the game width at every screen size; labels auto-shrink.
- Android: Capacitor 9, `com.ramonperez.fallingsevens`, "Falling Sevens", portrait, signed with the sideload key (secret `SIDELOAD_KEYSTORE_B64`, password `fallingsevens`). Ramon has installed it on his phone.

## Next up (in order)

1. **S-10 decided and shipped Dec 6**: 2-break grays everywhere, half thresholds, +1 move per chain (Ramon chose every chain over every other chain). Easy may still run very long for a strong player; if so, try `chainMoves: 2` in tune.html (sim: Easy 46 / Normal 24). Next: playtest (S-06) and finalize (S-07).
2. Sounds follow-ups (optional): new variants for any moment Ramon still dislikes; sounds from audio files.
3. Backlog: better pop/chain animations + floating score text (U-04), Power Blast charge animation (U-05), remember last tab (U-07), pause/resume (G-07), stats page (X-01), daily seeded board (M-05), sync in-progress games across devices (M-04).
4. Store path (repo side done Dec 6: privacy page, full manifest/icons/screenshots, store/ listing + graphics, `android-release.yml` signed AAB; runbook in store/RELEASE.md): Microsoft Store via PWABuilder with the Pages URL (free individual account) → Google Play ($25, 12 testers × 14 days for a new personal account, needs a privacy policy and a separate upload key) → Apple ($99/yr, needs a Mac or cloud build). Keep "Drop7" out of names and listings.

## Starter prompt for a new session

> Read HANDOFF.md in ramonaaronperez/ultimate-falling-sevens and section 8 of the UFS build guide. Then let's settle the Easy Power Blast rate (S-10) using `npm run sim`.
