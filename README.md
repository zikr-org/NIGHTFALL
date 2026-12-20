# NIGHTFALL

Web-first 3D survival horror vertical slice built with PlayCanvas and TypeScript.

## Current status
- Sprint 01 foundation and hospital graybox: complete.
- Sprint 02 flashlight, battery, pickups and inventory: complete.
- Sprint 03 security gate, circuit puzzle and first Stalker chase: complete.
- Sprint 04 stealth, hiding, Stalker awareness states and player health: complete.
- Sprint 05 defensive flash burst, medical pickup and telegraphed Stalker attacks: complete, CI-verified and merged into `main`.
- Sprint 06 inventory, objective checklist and local checkpoints: complete, CI-verified and merged into `main`.
- Sprint 07 procedural audio, threat cues, ambient light flicker and horror atmosphere: complete, CI-verified and merged into `main`.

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
- R: use one defensive flash burst when the Stalker is within range and visible
- I: open or close the inventory
- SOUND button: enable or mute procedural audio after a user gesture
- Q: leave a hiding spot
- Touch UI: interact, flashlight, flash burst, inventory and exit-hiding buttons

## Current hospital gameplay
1. Find and collect the flashlight.
2. Search the nurses' station for the utility key.
3. Activate the circuit switches BLUE → RED → GREEN.
4. Pick up the flash burst before opening the security gate.
5. Open the security gate and avoid the Stalker using line-of-sight breaks, sound discipline and a timed defensive flash.
6. Find the medical kit in the service passage to restore up to 40 health.
7. Hide in the wardrobe or under the bed; the flashlight is suppressed while hidden.
8. Avoid the Stalker's telegraphed close-range strike; at zero health the run ends and can be restarted.
9. Use the green checkpoint markers to save; a failed run resumes at the last saved marker.
10. Activate the emergency exit in the service passage to complete the hospital escape.

The flash burst has two charges and only affects a nearby Stalker with a clear line of sight. The medical kit restores up to 40 health, capped at 100. The Stalker's 18-damage attack now has a 0.55-second wind-up and a recovery cooldown; moving out of range before impact avoids the hit. All props remain graybox placeholders. The Stalker still uses simplified direct steering and AABB collision rather than a navigation mesh. Final art, recorded voice acting, multiplayer and full mobile movement/look controls are not implemented. Sprint 07 uses original procedural Web Audio cues and a practical light flicker instead of external sound assets. Checkpoints are stored in browser localStorage on this device.

Sprint 05 validation: [GitHub Actions run 57](https://github.com/zikr-org/NIGHTFALL/actions/runs/50636879747). The PR is [#5](https://github.com/zikr-org/NIGHTFALL/pull/5).

Sprint 06 validation: [GitHub Actions run 72](https://github.com/zikr-org/NIGHTFALL/actions/runs/50643358322). The PR is [#7](https://github.com/zikr-org/NIGHTFALL/pull/7).

Sprint 07 validation: [GitHub Actions run 83](https://github.com/zikr-org/NIGHTFALL/actions/runs/50653991006). The PR is [#8](https://github.com/zikr-org/NIGHTFALL/pull/8).

See:
- docs/GDD.md
- docs/ARCHITECTURE.md
- docs/SPRINT-01.md through docs/SPRINT-07.md
