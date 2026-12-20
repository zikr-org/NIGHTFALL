# Sprint 01 — Foundation

## Goal
Create a reproducible web project that boots PlayCanvas and renders a controllable graybox hospital scene.

## Tasks
- [x] Define repository structure and project conventions.
- [x] Add Vite + TypeScript + PlayCanvas starter.
- [x] Add initial graybox scene and third-person camera scaffold.
- [ ] Install dependencies and run typecheck/build in a Node environment.
- [ ] Validate PlayCanvas API compatibility against the installed package version.
- [ ] Add browser smoke test.
- [ ] Add adaptive-quality telemetry and quality presets.
- [ ] Add first GLB import pipeline and asset manifest.
- [ ] Add CI workflow.

## Acceptance criteria
- `npm install` completes without dependency errors.
- `npm run typecheck` passes.
- `npm run build` passes.
- `npm run dev` displays the graybox scene.
- WASD moves the player; mouse pointer-lock rotates the camera.
- No uncaught errors on startup.

## Known prototype limitations
- The current player is a primitive placeholder, not a final rigged character.
- Collision, camera obstruction, mobile touch controls and enemy AI are not implemented yet.
- This is a code scaffold, not a tested playable release.
