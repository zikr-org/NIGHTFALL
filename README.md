# NIGHTFALL

Web-first 3D survival horror vertical slice built with PlayCanvas and TypeScript.

## Current status
- Sprint 01 foundation and hospital graybox: complete.
- Sprint 02 flashlight, battery, pickups and inventory: complete.
- Sprint 03 security gate, circuit puzzle and first Stalker chase: implemented, CI-verified and merged into `main`.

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
- E: collect or use a highlighted object
- F: toggle the flashlight after collecting it
- Touch UI: interact and flashlight buttons

## Current hospital gameplay
1. Find and collect the flashlight.
2. Search the nurses' station for the utility key.
3. Approach the security gate and circuit panel.
4. Activate the switches in BLUE → RED → GREEN order.
5. Use the gate control to raise the security door.
6. Escape the first Stalker by sprinting down the service passage.

The player, pickups, gate and enemy are still graybox placeholders. The Stalker chase is a non-lethal prototype; manual browser and device QA remains open. Enemy attacks, player damage, hiding, combat, save points, final art and multiplayer are not implemented yet.

See:
- `docs/GDD.md`
- `docs/ARCHITECTURE.md`
- `docs/SPRINT-01.md`
- `docs/SPRINT-02.md`
- `docs/SPRINT-03.md`
