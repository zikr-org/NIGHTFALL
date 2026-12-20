# Sprint 02 — Core Exploration Loop

## Status
**Implemented and merged into `main` — 20 December 2026.**

## Goal
Turn the hospital graybox into a first playable exploration loop: find a flashlight, use it to inspect the hospital, collect a utility key, and replenish the flashlight with a battery pickup.

## Player-facing features
- [x] Flashlight pickup placed in the main corridor.
- [x] Flashlight beam follows the third-person camera direction.
- [x] F toggles the flashlight after it has been collected.
- [x] Flashlight battery drains while the beam is on.
- [x] Battery pickup restores charge, capped at 100%.
- [x] E interacts with the pickup under the center reticle.
- [x] Utility key pickup updates the objective and inventory HUD.
- [x] On-screen interaction and flashlight controls for touch devices.
- [x] Interaction prompt appears only when a pickup is targetable.

## Verified CI
- [x] GitHub Actions dependency install: `npm ci`.
- [x] TypeScript check: `npm run typecheck`.
- [x] Production build: `npm run build`.

Run: https://github.com/zikr-org/NIGHTFALL/actions/runs/50618696893

## Remaining QA
- [ ] Manual browser playtest: confirm pickup targeting from keyboard/mouse and touch.
- [ ] Visual tuning: verify flashlight cone, range and lighting performance on mobile and desktop.
- [ ] Full mobile movement and camera-look controls (not included in this sprint).

## Acceptance criteria
1. The game starts with the objective `FIND THE FLASHLIGHT`.
2. The flashlight can be collected with E (or the touch interaction button).
3. F or the touch flashlight button switches the beam on and off.
4. Battery charge decreases only while the flashlight is on.
5. The battery pickup increases charge without exceeding 100%.
6. The utility key can be collected and the HUD records it.
7. The center-screen prompt clears when no pickup is targeted or after collection.
8. Typecheck and production build pass in CI.

## Controls
- WASD: move
- Shift: sprint
- Mouse: rotate camera
- E: interact / collect
- F: toggle flashlight
- Touch UI: interact and flashlight buttons

## Explicitly out of scope
- Locked doors and multi-step puzzles (Sprint 03).
- Enemy AI, chase, hiding and combat.
- Player damage, fear director, save points and multiplayer.
- Final character, environment, prop and sound assets.

## Notes
The pickup meshes are graybox placeholders. The flashlight is a camera-mounted PlayCanvas spot light; it is not yet a hand-held rigged prop. The interaction system targets pickups along a center-camera ray and does not yet provide a general-purpose use/open/inspect interface.
