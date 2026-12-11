# Store release runbook

Everything in the repo is ready; the steps below need your accounts, keys and clicks.
Listing text and graphics: [LISTING.md](LISTING.md). Privacy policy: `www/privacy.html` → https://ramonaaronperez.github.io/ultimate-falling-sevens/privacy.html (live after this branch merges).

## Why the Play build is Capacitor, not a TWA

The Android app is the Capacitor project already on your phone, so the AAB bundles the whole game and plays offline with no website dependency. A TWA would need `/.well-known/assetlinks.json` at the **domain root** (`ramonaaronperez.github.io/.well-known/`), which a project Pages site under `/ultimate-falling-sevens/` can't serve without a separate `ramonaaronperez.github.io` repo or a custom domain. So: no assetlinks needed. Microsoft Store uses the PWA (PWABuilder), which is the right fit there.

---

## 1. Microsoft Store (free, do this first)

1. **Account**: https://storedeveloper.microsoft.com → Individual developer (free; ID verification).
1b. **Paid app only**: Settings (gear) → Account settings → *Payout and tax profile assignment* → Edit → create a tax profile (US residents: W-9) and a payout profile (bank transfer). Both must show *Complete* (validation up to 48 h) before a paid submission can go through. Microsoft keeps 12% on games.
2. **Reserve the name**: Partner Center → Apps and games → New product → *MSIX or PWA app* → `Ultimate Falling Sevens`.
3. **Copy identity**: the product → Product management → *Product identity*. Note `Package/Identity/Name`, `Package/Identity/Publisher` (CN=…) and `Package/Properties/PublisherDisplayName`.
4. **Package**: https://www.pwabuilder.com → enter the Pages URL → *Package for stores* → **Windows** → paste the three identity values, version `1.0.0` → download the zip (`.msixbundle` + `.classic.appxbundle`).
5. **Submission**: Pricing = $0.99 base tier (needs the payout + tax profiles from step 1b to be *Complete*); Properties = Games / Puzzle & trivia, privacy policy URL; Age ratings = IARC questionnaire (no violence, no user interaction, no data sharing, no purchases); Packages = upload both bundles; Store listing = paste from LISTING.md + `screenshots/desktop/*` + `graphics/ms-store-logo-300.png`. Submit. Certification usually takes 1–3 business days.
6. **Updates**: the Windows app loads the live site, so game updates ship with each Pages deploy. Re-package only when the manifest/icons change (bump the version in PWABuilder).

## 2. Google Play

### 2a. Account ($25 one-time)
https://play.google.com/console/signup → Personal account → pay, verify ID, verify an Android device. New personal accounts must run a **closed test with at least 12 testers opted in for 14 consecutive days** before production access.

### 2b. Upload key (once, on your PC; keep it out of the repo)
```bash
keytool -genkeypair -v -keystore upload.keystore -alias upload -keyalg RSA -keysize 2048 -validity 10000
# PowerShell:  [Convert]::ToBase64String([IO.File]::ReadAllBytes("upload.keystore")) | Set-Clipboard
# bash:        base64 -w0 upload.keystore
```
Repo → Settings → Secrets and variables → Actions → add:

| Secret | Value |
|---|---|
| `UPLOAD_KEYSTORE_B64` | base64 of upload.keystore |
| `UPLOAD_STORE_PASSWORD` | keystore password |
| `UPLOAD_KEY_ALIAS` | `upload` |
| `UPLOAD_KEY_PASSWORD` | key password (same as store password if you pressed Enter) |

Back up `upload.keystore` + passwords in your password manager. Google holds the real app signing key (Play App Signing), so a lost upload key can be reset through support, but it's a slow process.

### 2c. Build the AAB
Actions → **Build Android release (Google Play AAB)** → Run workflow (version name `1.0.0`), or push tag `v1.0.0`. Download the artifact `FallingSevens-1.0.0-<code>.aab`. The run summary prints the upload certificate SHA-256. If the artifact name ends in `NOT-FOR-UPLOAD`, the secrets weren't found.
`versionCode` = 100 + run number, so every run can be uploaded after the previous one.

### 2d. Play Console setup
Create app → name `Ultimate Falling Sevens`, Game, Free. Then **App content**:

| Section | Answer |
|---|---|
| Privacy policy | the URL above |
| Ads | No ads |
| App access | All functionality available without special access |
| Content rating | IARC: Puzzle game; no violence, sexuality, language, drugs, gambling, user interaction or location sharing → expect Everyone / PEGI 3 |
| Target audience | Recommend 13+ for launch (choosing under-13 brings Families policy review; widen later if you want) |
| Data safety | Collects data: **Yes**, App activity → *Other user-generated content* (leaderboard initials and scores), shared publicly in the game, required for the world leaderboard, not used for ads, encrypted in transit. Everything else stays on the device. (Was "No" before the world leaderboard, Dec 11.) |
| Government / financial / health apps | No |

**Main store listing**: paste from LISTING.md; icon `graphics/play-icon-512.png`, feature graphic `graphics/play-feature-graphic-1024x500.png`, phone screenshots `screenshots/phone/*`.

### 2e. Closed test → production
1. Testing → Closed testing → create track → upload the AAB → add testers (an email list or a Google Group of 12+ people) → roll out → share the opt-in link.
2. Keep 12+ opted in for 14 days; push an update or two in that window (Google looks at engagement).
3. Dashboard → *Apply for production* → answer the questionnaire → after approval, promote the release to Production.

**Your phone**: the Play build is signed by Google, the sideload APK by your sideload key, same app id. Android won't install one over the other: uninstall the sideload APK first (local scores and saved games on that phone are lost), or join the closed test from a different device.

## 3. Apple (later)
$99/yr Apple Developer Program; needs a Mac or a cloud macOS build (Capacitor `ios` platform). Not started.
