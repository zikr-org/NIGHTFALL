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
- Sprint 08 hospital visual dressing: implemented on `sprint-08-15-implementation`.
- Sprint 09 undercroft chapter, generator fuse/power progression, new checkpoint and environmental notes: implemented on `sprint-08-15-implementation`.
- Sprint 10 extended Stalker patrol/search and procedural graybox motion: implemented on `sprint-08-15-implementation`.
- Sprint 11 sprint footsteps, threat-aware ambience and recoverable narrative documents: implemented on `sprint-08-15-implementation`.
- Sprint 12 persistent Reduced Motion and High Contrast options: implemented on `sprint-08-15-implementation`.
- Sprint 13 frame-rate/frame-time telemetry: implemented on `sprint-08-15-implementation`.
- Sprint 14 installable web-app metadata and versioned offline shell cache: implemented on `sprint-08-15-implementation`.
- Sprint 15 static content verification integrated into GitHub Actions: implemented on `sprint-08-15-implementation`; CI result pending.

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
10. Pass through the service passage into the undercroft.
11. Find the substation fuse in the generator room.
12. Install/route power at the generator console, then activate the emergency exit.
13. Read recovered documents for environmental narrative.

The flash burst has two charges and only affects a nearby Stalker with a clear line of sight. The medical kit restores up to 40 health, capped at 100. The Stalker's 18-damage attack now has a 0.55-second wind-up and a recovery cooldown; moving out of range before impact avoids the hit. Most props remain graybox primitives; Sprint 08 adds lightweight in-engine set dressing, not final art or Blender-authored models. The Stalker still uses simplified steering and AABB collision rather than a navigation mesh or skeletal animation rig. Sprint 11 extends original procedural Web Audio cues, not recorded voice acting. Local checkpoints and accessibility settings use browser localStorage. Sprint 14 caches the shell and same-origin assets after the first successful online visit; it does not provide cloud saves or offline multiplayer. Sprint 13 reports FPS/frame time but does not yet adapt render resolution automatically. Desktop/mobile browser playtesting and headphone validation remain required.

Sprint 05 validation: [GitHub Actions run 57](https://github.com/zikr-org/NIGHTFALL/actions/runs/50636879747). The PR is [#5](https://github.com/zikr-org/NIGHTFALL/pull/5).

Sprint 06 validation: [GitHub Actions run 72](https://github.com/zikr-org/NIGHTFALL/actions/runs/50643358322). The PR is [#7](https://github.com/zikr-org/NIGHTFALL/pull/7).

Sprint 07 validation: [GitHub Actions run 83](https://github.com/zikr-org/NIGHTFALL/actions/runs/50653991006). The PR is [#8](https://github.com/zikr-org/NIGHTFALL/pull/8).

See:
- docs/GDD.md
- docs/ARCHITECTURE.md
- docs/SPRINT-01.md through docs/SPRINT-15.md
