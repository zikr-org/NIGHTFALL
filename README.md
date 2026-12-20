# NIGHTFALL

Web-first 3D survival horror vertical slice built with PlayCanvas and TypeScript.

## Current status
- Sprint 01 foundation and hospital graybox: complete and merged.
- Sprint 02 core exploration loop: implemented, CI-verified and merged into `main`.
- Manual visual and device playtesting remains open.

## Requirements
- Node.js 20.19+ or 22.12+
- npm 10+

## Run
```bash
npm install
npm run dev
```

## Validate
```bash
npm run typecheck
npm run build
```

## Controls
- WASD: move
- Shift: sprint
- Mouse: rotate camera
- E: pick up the highlighted item
- F: toggle the flashlight after collecting it
- Touch UI: interact and flashlight buttons

## Sprint 02 gameplay loop
1. Find and collect the flashlight in the main corridor.
2. Toggle the beam with F.
3. Search the nurses' station for the utility key.
4. Collect the battery in the ward to restore flashlight charge.

The player, pickups and environment are still graybox placeholders. Enemy AI, locked doors, puzzles, combat, final character assets, and multiplayer are not implemented yet.

See:
- `docs/GDD.md`
- `docs/ARCHITECTURE.md`
- `docs/SPRINT-01.md`
- `docs/SPRINT-02.md`
