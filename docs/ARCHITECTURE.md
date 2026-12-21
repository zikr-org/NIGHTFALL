# NIGHTFALL — Architecture

## Current client architecture

- Vite + TypeScript bootstraps the web application. The HTML/CSS intro is available before main.ts dynamically imports Game.ts.
- vite.config.ts isolates PlayCanvas in a dedicated vendor chunk for independent caching; this does not remove the engine's transfer cost.
- PlayCanvas renders the third-person game and owns scene entities, camera, lights and input devices.
- Game.ts is the composition root. It constructs the level and wires player, camera, interaction, objective, save, audio, accessibility and enemy systems.
- GrayboxLevel.ts owns level geometry, pickups, colliders and spawn positions.
- PlayerController and MovementModel share keyboard/touch input and movement tuning.
- TouchControls owns a dynamic movement stick and independent camera-look pointer.
- StalkerAISystem owns the primary antagonist's perception, chase, search and attack timing.
- MonsterDirector owns five bounded roaming-creature prototypes; MonsterRoster is their data source.
- MonsterModelSystem loads generated GLBs, applies runtime materials and supplies primitive fallback entities.
- CharacterRigSystem remains the procedural player fallback/animation path.
- HospitalDressing and HospitalLighting add static environment detail; HospitalLook loads PBR texture maps.
- SoundscapeSystem and MonsterVoices generate sound with Web Audio. DhikrSystem schedules the survivor's placeholder voice and fear behavior.
- HudSystem mediates presentation of HUD status and alerts; ObjectiveSystem remains the authoritative seven-step progression display.

## Persistence and offline

- Checkpoints and accessibility preferences are saved in browser localStorage.
- There is no Supabase account system or cloud save.
- The web manifest and service worker provide an installable app shell, precache built JS/CSS and runtime caching for same-origin GET assets.
- Offline support must be tested after an online visit. Do not describe it as guaranteed cold-start offline delivery for every optional model.

## Build and validation

- npm ci
- npm run typecheck
- npm run build
- npm run verify:content

The content verifier checks source wiring, required documentation, built entrypoints and selected static assets. It does not replace browser playtesting or manual visual/audio validation.

## Performance boundaries

- The renderer uses WebGL2.
- PerformanceMonitorSystem reports FPS/frame time and sustained low-frame-rate warnings.
- The current project does not automatically adapt render resolution to measured FPS.
- The initial code-splitting pass dynamically imports the game module after the HTML intro, defers optional hospital/creature modules until after app startup, and isolates PlayCanvas as a vendor chunk.
- The latest CI #255 output measured initial JS 1.78 KB minified, Game module 94.78 KB, and PlayCanvas vendor 2,185.98 KB (564.82 KB gzip). This is improved cache separation, not a reduction of the total required engine payload.
- Vite still reports a >500 KB vendor chunk warning. Real-device performance and memory measurements are still required.
- PBR maps, six GLB models and an Arabic font require an explicit asset budget and mobile testing.

## Deferred online services

- Supabase: only when accounts, cloud saves or cross-device progression are approved.
- Cloudinary: only if remote/versioned media hosting is needed; bundled assets do not require it.
- Cloudflare: optional DNS/WAF/R2/Workers layer; do not duplicate Vercel CDN without a measured need.
- Multiplayer/server authority: not implemented. Any future co-op mode requires a server-authoritative design; never trust client-reported health, inventory, damage or progression.
- Vercel is the current web hosting target and is not a persistent game server.

## Security and configuration

- No API keys or service-role secrets belong in the client bundle.
- Keep optional integrations behind server-side adapters and environment configuration.
- Do not introduce a backend merely because a connector is available.
