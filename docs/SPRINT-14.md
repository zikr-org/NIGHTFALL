# Sprint 14 — Offline Shell and PWA

## Delivered
- Added a web app manifest and original SVG application icon.
- Added a versioned service worker that precaches the application shell, runtime-caches same-origin assets, uses network-first navigation fallback, and removes obsolete NIGHTFALL caches.
- Registers the service worker only in production builds.

## Limitations
- A first visit still requires network access to obtain the app and initial game bundle.
- This does not add cloud saves, multiplayer, or offline account sync.
