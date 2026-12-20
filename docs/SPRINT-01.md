# Sprint 01 — Foundation and Hospital Graybox

## Status
**Complete — 20 December 2026.**

Sprint 01 delivered the reproducible PlayCanvas + TypeScript foundation and the first navigable hospital blockout.

## Delivered
- [x] Public GitHub repository with `main` and `develop` workflow.
- [x] Vite + TypeScript + PlayCanvas project.
- [x] Third-person camera and camera-relative WASD movement.
- [x] Sprint movement with Shift.
- [x] Axis-separated collision resolution and wall sliding.
- [x] Camera obstruction handling against level geometry.
- [x] Expanded hospital graybox with corridor, wards, beds, nurse station, signage and fixtures.
- [x] Node 22 GitHub Actions workflow.
- [x] Dependency installation, TypeScript typecheck and production build.

## Verified CI run
- `npm ci`: passed
- `npm run typecheck`: passed
- `npm run build`: passed

Run: https://github.com/zikr-org/NIGHTFALL/actions/runs/50618009019

## Acceptance status
The code foundation, compile checks and production build passed. A human visual/runtime playtest remains a separate device QA task; the CI result alone does not claim that the scene has been manually inspected in a browser.

## Deferred from the original starter checklist
- Adaptive-quality telemetry and performance presets.
- Production GLB import pipeline and asset manifest.
- Final character rig and animation.
- Full mobile movement/look controls.

These were moved out of the foundation gate so Sprint 01 can close on its reproducible project/build acceptance criteria without claiming unverified work.
