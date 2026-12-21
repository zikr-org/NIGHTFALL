# Shipping NIGHTFALL as an installed app

The game is not a website that happens to run on a phone. It is an app that lives on the
phone, launches from the home screen with its own icon, and plays with no network.

Today the repo builds one artifact, a Vite web bundle deployed to Vercel. That is the
right artifact; it was only ever missing a shell to live in.

## What was added

**An Android shell (Capacitor 8).** `capacitor.config.ts` points at `dist/`, and
`android/` is a real Gradle project that packages the whole game — engine, models,
textures, Arabic font — into the app. Nothing is fetched at launch. `npm run android:apk`
produces an installable APK, `npm run android:bundle` produces the `.aab` Google Play
requires.

**Why Capacitor and not the alternatives**

| Option | One line |
| --- | --- |
| Capacitor (chosen) | Keeps the existing Vite build untouched, ships the assets inside the app so the phone never downloads a 30 MB creature over the network, and produces what Play and the App Store accept. |
| PWA to the home screen | Already works and stays (see below), but it has no store presence, and iOS may evict a PWA's cached files when storage gets tight — which is exactly where the models live. |
| Tauri / a bespoke native wrapper | A second toolchain (Rust) and a second build system for no benefit over Capacitor here, and weaker Android maturity. |

**PWA hardening, kept for the browser and for a store-free install today.** PNG icons at
192/512 plus a maskable one and an `apple-touch-icon`, `lang`/`dir` in the manifest, iOS
home-screen meta tags, and the service worker moved to cache v3 with the wall and floor
textures precached. Creature models are deliberately *not* precached: at 30 MB each that
would turn first launch into a long download on the wrong connection.

**In the shell, the service worker is switched off** (`src/main.ts`). The assets are
already on the device, so a second cache of them buys nothing, and the iOS `capacitor://`
scheme cannot register one anyway.

**Native details that matter to the game**

- Locked to `sensorLandscape`.
- Immersive: status and navigation bars are hidden, and the notch is usable space.
- The HUD pads itself with `env(safe-area-inset-*)`, so no control sits under a cutout or
  the home indicator.
- Launch theme is `#080a0d` with the crescent mark: no white flash before a horror game.
- Release signing reads `android/keystore.properties` (git-ignored, example committed) and
  stays optional, so a debug build never needs a key.

## Measured, on this branch

| Thing | Size |
| --- | --- |
| `dist/` total | 5.6 MB |
| JS entrypoint | 2.31 MB (603 KB gzipped) |
| Current six creature models | 3.1 MB together |
| Debug APK | 5.9 MB |
| Release AAB | 4.6 MB |

So the whole game today is a 6 MB install. That is the number that matters for a phone.

## Building it

Needs Node 22 (same as CI), JDK 21, and the Android SDK with platform 36 and
build-tools 36 — or Android Studio, which brings all three.

```
npm ci
npm run android:apk      # build + sync + assembleDebug
npm run android:bundle   # build + sync + bundleRelease (.aab for Play)
```

`android/local.properties` must point at the SDK (`sdk.dir=...`); it is git-ignored.

CI runs `.github/workflows/mobile.yml` on every push and pull request: it builds, syncs
into the shell, and fails if the packaged app is missing `index.html`, the Arabic font or
any of the six creatures. A blank app on a phone is a build error, not a surprise.

## What only Muhammad can supply

1. **A Google Play developer account** — US$25 one-time registration fee, plus identity
   verification. A *personal* account created after 13 Nov 2023 must also run a closed
   test with **at least 12 testers opted in continuously for 14 days** before production
   access is granted. That is two weeks of calendar, so it is worth starting early.
2. **The release keystore.** Either he supplies one, or we generate it and keep it in the
   vault. It must never be lost: without it, an update cannot be published under the same
   listing.
3. **The application ID.** Currently `com.zikr.nightfall`. It can be changed freely until
   the first upload; after that it is permanent, because it identifies the listing.
4. **iOS, if he wants it.** The App Store needs the Apple Developer Program at US$99 a
   year and a Mac with Xcode to build. The `ios/` platform is not scaffolded: Capacitor's
   iOS project cannot be built on Linux.

## Store limits, checked today

- Google Play: base module **500 MB** compressed download; app bundles only, so a legacy
  100 MB APK cap does not apply; above **200 MB** the install shows a mobile-data warning.
- New apps must target **API 36** from 31 Aug 2026. This shell targets 36 already.
- App Store: **4 GB** maximum uncompressed app size.

Sources: Play Console Help on app size limits, Play target API requirements, Apple's
maximum build file sizes.

## The asset budget

Six creatures at the 30 MB he is downloading is 180 MB. That is inside Play's 500 MB base
module and far inside Apple's 4 GB, so the app does not break — but it is 30 times the
current build, it crosses the 200 MB mobile-data warning, and it lands on the phone's
storage all at once.

The fix is not a smaller app, it is smaller models: meshopt or Draco compression plus
1K textures usually takes a 30 MB scanned creature to a few megabytes with no visible
difference on a phone screen. That work belongs with the visual overhaul task, which owns
the creature budget; this document only records where the ceiling is.

## Verifying a real package, not just the dev server

The debug handle that poses the player (`window.__nightfall`: teleport, force a render
tier, step the simulation) is stripped from production builds, which meant a packaged app
could only be inspected where it spawned. A harness build closes that gap:

```
npm run android:apk:harness     # build --mode harness, sync, assembleDebug
```

`--mode harness` keeps the harness inside an otherwise production bundle, so the APK
carries the real built game and can still be posed anywhere. It is a debug tool and never
a release artifact: the build prints a warning, and `verify:content` fails if
`__nightfall` ever appears in a production `dist`, so the stripped bundle is enforced in
CI rather than remembered.
