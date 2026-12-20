# NIGHTFALL

Web-first 3D survival horror vertical slice built with PlayCanvas and TypeScript.

## Current status
- Sprint 01 foundation and hospital graybox: complete.
- Sprint 02 flashlight, battery, pickups and inventory: complete.
- Sprint 03 security gate, circuit puzzle and first Stalker chase: complete.
- Sprint 04 stealth, hiding, Stalker awareness states and player health: implemented on `sprint-04-stealth-survival`; awaiting CI and browser QA.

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
- Shift: sprint (the Stalker can hear sustained running nearby)
- Mouse: rotate camera
- E: collect or interact with a highlighted object
- F: toggle the flashlight after collecting it
- Q: leave a hiding spot
- Q: leave a hiding spot
- Touch UI: interact, flashlight and exit-hiding buttons

## Current hospital gameplay
1. Find and collect the flashlight.
2. Search the nurses' station for the utility key.
3. Activate the circuit switches BLUE → RED → GREEN.
4. Open the security gate.
5. Avoid the Stalker using line-of-sight breaks and sound discipline.
6. Hide in the wardrobe or under the bed; the flashlight is suppressed while hidden.
7. Take damage if the Stalker catches you; at zero health the run ends and can be restarted.

The player, pickups, hiding props, gate and enemy are graybox placeholders. The Stalker uses a lightweight patrol / investigate / chase / search state model with simplified pathing. Hiding does not yet have animations or contextual cover occlusion; attacks are contact-range damage. Final art, audio, saves, combat, multiplayer and full mobile movement/look controls are not implemented.

See:
- `docs/GDD.md`
- `docs/ARCHITECTURE.md`
- `docs/SPRINT-01.md`
- `docs/SPRINT-02.md`
- `docs/SPRINT-03.md`
- `docs/SPRINT-04.md`
