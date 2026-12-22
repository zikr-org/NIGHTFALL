# NIGHTFALL

Web-first 3D survival horror vertical slice built with PlayCanvas and TypeScript.

## Current status
- Sprints 01–07: implemented and merged into `main`.
- Sprints 08–15: implemented and merged into `develop`; automated CI passed. Promotion to `main` is pending the manual release checklist.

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
npm run verify:content
```
`verify:content` reads `dist/`, so it fails on a clean checkout until `npm run build` has run once. Run the three in that order and it is green; run the last one on its own after a fresh clone and it will complain about missing build output.

## Controls
- WASD: move
- Shift: sprint (the Stalker can hear sustained running nearby)
- Mouse: rotate camera
- E: collect or interact with a highlighted object
- F: toggle the flashlight after collecting it
- R: use one defensive flash burst when the Stalker is within range and visible
- I: open or close the inventory
- SOUND button: enable or mute procedural audio after a user gesture
- Q: leave a hiding spot
- Touch UI: interact, flashlight, flash burst, inventory and exit-hiding buttons

## Current hospital and undercroft gameplay
1. Find and collect the flashlight.
2. Search the nurses' station for the utility key.
3. Activate the circuit switches BLUE → RED → GREEN.
4. Pick up the flash burst before opening the security gate.
5. Open the security gate and avoid the Stalker using line-of-sight breaks, sound discipline and a timed defensive flash.
6. Find the medical kit in the service passage to restore up to 40 health.
7. Hide in the wardrobe or under the bed; the flashlight is suppressed while hidden.
8. Avoid the Stalker's telegraphed close-range strike; at zero health the run ends and can be restarted.
9. Use the green checkpoint markers to save; a failed run resumes at the last saved marker.
10. Pass through the service passage into the undercroft.
11. Find the substation fuse in the generator room.
12. Activate the generator console after the security gate is open and the fuse is collected, then activate the emergency exit.
13. Read recovered documents for environmental narrative.

The flash burst has two charges and only affects a nearby Stalker with a clear line of sight. The medical kit restores up to 40 health, capped at 100. The Stalker's 18-damage attack has a 0.55-second wind-up and a recovery cooldown. Most props remain graybox primitives; Sprint 08 adds lightweight in-engine set dressing, not final art or Blender-authored models. The Stalker still uses simplified steering and AABB collision rather than a navigation mesh or skeletal animation rig. Sprint 11 extends original procedural Web Audio cues, not recorded voice acting. Local checkpoints and accessibility settings use browser localStorage. Sprint 14 precaches the app shell and production JS/CSS bundle after a successful online first visit; it does not provide cloud saves or offline multiplayer. Sprint 13 reports FPS/frame time but does not adapt render resolution automatically.

Desktop/mobile browser playtesting, headphone validation and airplane-mode reload remain release gates. Follow [docs/RELEASE-CHECKLIST.md](docs/RELEASE-CHECKLIST.md) before promoting `develop` to `main`.

See:
- docs/GDD.md
- docs/ARCHITECTURE.md
- docs/SPRINT-01.md through docs/SPRINT-15.md
