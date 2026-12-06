# Ultimate Falling Sevens: app project

One codebase, three ways to ship:

| Target | How | Status |
|---|---|---|
| Your Android phone (sideload) | GitHub Actions builds an APK, you install it | Ready |
| Web / installable app (PWA) | GitHub Pages hosts `www/`, then "Install app" in Chrome | Ready |
| Microsoft Store | PWABuilder.com packages the GitHub Pages URL | Ready to submit ([store/RELEASE.md](store/RELEASE.md)) |
| Google Play | Capacitor AAB from Actions → Build Android release | Ready once the upload-key secrets exist ([store/RELEASE.md](store/RELEASE.md)) |
| Apple App Store | Same Capacitor project, iOS platform | Later |

## What's in here

```
www/                   the game (index.html) + manifest, offline service worker, icons
android/               Capacitor Android project (generated, with custom icons, portrait lock, signing)
capacitor.config.json  app id com.ramonperez.fallingsevens, name "Falling Sevens"
.github/workflows/     android-apk.yml (builds the APK), web-pages.yml (publishes www/)
```

**Edit the game only in `www/index.html`.** Every push to `main` rebuilds the APK and republishes the web version.
When you change `www/index.html`, also bump `VERSION` in `www/sw.js` (ufs-v1 → ufs-v2) so installed web copies update.

## 1. Put the project on GitHub (one time)

1. On github.com: **New repository** → name `ultimate-falling-sevens` → **Public** (free GitHub Pages needs public) → Create.
2. On the new repo page: **uploading an existing file** → drag in everything from this zip (the folders and files, not the zip itself) → **Commit changes**.
   - Hidden folders: make sure `.github` and `.gitignore` came along. If your file browser hides them, upload `.github/workflows/*.yml` with **Add file → Create new file** and type the path `.github/workflows/android-apk.yml`.

## 2. Add the signing key (one time, recommended)

Keeps the same key on every build, so new APKs install **over** the old one and keep your scores and saved games.

1. Open `sideload.keystore.b64.txt` (sent separately, **do not commit it**) and copy all of the text.
2. Repo → **Settings → Secrets and variables → Actions → New repository secret**.
3. Name: `SIDELOAD_KEYSTORE_B64`, Secret: paste → **Add secret**.
4. Keep `sideload.keystore` and the .txt somewhere safe (password: `fallingsevens`). This key is for sideloading only; Google Play gets its own upload key later.

## 3. Build and install the APK on your phone

1. Repo → **Actions** → **Build Android APK** → **Run workflow** (or just push a change). Takes about 5–8 minutes.
2. Open the finished run → **Artifacts** → download `FallingSevens-apk-N` (a zip with the .apk inside). Do this on the phone in Chrome while signed in to GitHub, or on your PC and copy the .apk to the phone.
3. On the phone, open the .apk from Files / Downloads. Android asks to allow **Install unknown apps** for that app (Files or Chrome) → allow → **Install**.
   - Developer options / USB debugging are **not** required.
   - Play Protect may warn about an unknown developer: **More details → Install anyway**.
4. Updates: download the new APK and install it the same way. With the secret from step 2 it upgrades in place.

## 4. Web version and "Install app" (no store, works on any phone or PC)

1. Repo → **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Actions → **Publish web version (GitHub Pages)** → Run workflow.
3. It goes live at `https://<your-github-username>.github.io/ultimate-falling-sevens/`.
4. Open that in Chrome (Android) or Edge (Windows) → menu → **Install app**. It runs full-screen and offline.

## 5. Microsoft Store (next)

1. Register free as an individual developer in Partner Center (storedeveloper.microsoft.com).
2. Go to pwabuilder.com → enter the GitHub Pages URL → **Package for stores → Windows** → upload the package in Partner Center.

## Building locally instead (optional)

Needs Node 24+, JDK 21 and Android Studio (for the Android SDK).

```
npm ci
npx cap sync android
cd android && ./gradlew assembleDebug      # Windows: gradlew.bat assembleDebug
# APK: android/app/build/outputs/apk/debug/app-debug.apk
```
Or `npx cap open android` and use **Build → Build APK(s)** in Android Studio. Phone connected with USB debugging on: `npx cap run android`.

## Notes

- **Saving:** scores, tuning and games save on the device. The cross-device sync from the Claude-hosted version doesn't exist outside Claude; true sync would need a backend (e.g. Firebase).
- **App id** `com.ramonperez.fallingsevens` is permanent once on Google Play; change it in `capacitor.config.json` and `android/app/build.gradle` before the first store upload if you want something else.
- **Store name:** keep "Drop7" out of titles and listings (another company's trademark).
