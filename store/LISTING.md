# Store listing copy

Paste-ready text for Google Play and the Microsoft Store. Keep "Drop7" (and other trademarked game names) out of every field, including keywords.

## Shared

| Field | Value |
|---|---|
| App name | Ultimate Falling Sevens (23 chars; Play max 30) |
| Category | Games → Puzzle (Play); Games → Puzzle & trivia (Microsoft) |
| Price | Microsoft Store: $0.99 one-time (base tier, all markets). Google Play: $0.99 one-time (decided Dec 10; needs the Play payments profile before setting the price). No ads, no in-app purchases either way. |
| Privacy policy URL | https://ramonaaronperez.github.io/ultimate-falling-sevens/privacy.html |
| Website | https://ramonaaronperez.github.io/ultimate-falling-sevens/ |
| Support | https://github.com/ramonaaronperez/ultimate-falling-sevens/issues + your contact email |

## Short description (Play, max 80 chars)

```
Drop numbered discs, pop them in chains, crack gray rows, unleash Power Blasts.
```
(79 chars. Shorter alternative: `Drop discs. Match the number to the line. Chain the pops. 7×7 puzzle.`)

## Full description (Play max 4,000; Microsoft max 10,000)

```
Ultimate Falling Sevens is a fast, thinky number puzzle on a 7×7 board.

Drop a numbered disc into any column. A disc pops when its number equals the length of the row or column it sits in. Discs above it fall, new lines form, and the pops chain, with each step of the chain multiplying your score.

Every few drops a new row of gray discs rises from the bottom. Pop next to them to crack them open and reveal the numbers hidden inside. Let the board fill to the top and the game is over.

POWER BLAST
Every point charges your Power Blast meter. Each level is one blast in stock: pick the exact discs you want gone and clear a path for your next big chain.

THREE WAYS TO PLAY
• Easy: see the next three discs. If you're good enough, you might play forever.
• Normal: see the next disc. You'll lose eventually.
• Difficult: no preview, no Power Blast. You might lose immediately.

MADE YOUR WAY
• Pick the sound for every moment in the game from a set of synthesized effects, or turn any of them off.
• Pop, chain and blast animations, with reduced and off settings that follow your device's reduce-motion preference.
• Top 10 high scores per mode with your initials.
• Switch between Easy, Normal and Difficult anytime: each mode keeps its own saved game, so you pick up exactly where you left off.

NO STRINGS
• Plays fully offline.
• Pay once: no ads, no accounts, no tracking, no in-app purchases.
```

## Microsoft Store extras

**Product features** (one per line, max 20, 200 chars each):
```
Drop numbered discs onto a 7×7 board and pop them when the number matches the line length
Chain reactions multiply your score with every step
Gray rows rise from below; crack them open to reveal hidden numbers
Power Blast: charge the meter and pick exactly which discs to break
Three modes: Easy, Normal and Difficult
Switch modes anytime without losing your place: each mode saves separately
Pick your own sound for every moment in the game
Top 10 high scores per mode
Pay once: plays offline, no ads, no accounts, no tracking
```

**Search terms** (max 7): `number puzzle`, `falling numbers`, `sevens`, `chain reaction`, `7x7`, `brain game`, `offline puzzle`

**Short description** (Microsoft, optional, shown on some surfaces): same as the Play short description.

## Release notes for version 1.0

```
First release: three modes, Power Blast, custom sounds and animations, offline play.
```

## Graphics in this folder

| Asset | File | Store requirement |
|---|---|---|
| Play app icon | `graphics/play-icon-512.png` | 512×512 PNG |
| Play feature graphic | `graphics/play-feature-graphic-1024x500.png` | 1024×500, required |
| Play phone screenshots | `screenshots/phone/*.png` (6) | 2–8, 9:16, 1080×1920 |
| Microsoft Store logo | `graphics/ms-store-logo-300.png` | 1:1, 300×300 minimum (PWABuilder also generates the tile/app icons from the 512 icon) |
| Microsoft desktop screenshots | `screenshots/desktop/*.png` (6) | 1366×768 or larger, up to 10; 1920×1080 here |

Suggested order (both stores): 1 Easy mid-game, 2 Power Blast pick, 3 Normal, 4 High Scores, 5 Sounds, 6 How to play.
Play also accepts 7" and 10" tablet screenshots; optional, and the phone set is enough for launch.
Regenerate with `scripts/store-screenshots.js` after visual changes (see the header of that file).
