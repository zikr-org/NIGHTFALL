# Sprint 14 — Offline Shell and PWA

## Delivered
- Added a web app manifest and original SVG application icon.
- Added a versioned service worker that precaches the app shell and the hashed production JavaScript/CSS entrypoints during installation.
- Runtime-caches same-origin assets, uses network-first navigation fallback, and removes obsolete NIGHTFALL caches.
- Registers the service worker only in production builds.
- Bumped the cache namespace to v2 so existing v1 clients replace their incomplete shell cache.

## Limitations
- A first visit still requires network access to obtain the app and initial game bundle.
- Offline reload is intended to work after the service worker finishes installing and precaching the built entrypoints; airplane-mode verification remains part of the release checklist.
- This does not add cloud saves, multiplayer, or offline account sync.
