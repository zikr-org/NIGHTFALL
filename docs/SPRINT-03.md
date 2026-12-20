# Sprint 03 — Security Gate, Circuit Puzzle and First Stalker

## Status
**Implemented, CI-verified and merged into `main` — 20 December 2026.**

## Goal
Extend the hospital exploration loop with a locked security exit, a readable power-routing puzzle, and the first scripted enemy reveal and pursuit.

## Implemented
- [x] Security gate blocks the route to the service passage.
- [x] Utility key is required to activate the circuit panel and open the gate.
- [x] Three reusable panel switches: blue, red and green.
- [x] Circuit sequence is BLUE → RED → GREEN.
- [x] Incorrect sequence resets the panel with feedback.
- [x] Correct sequence restores power and updates the objective.
- [x] Security gate raises after the player uses it with key + restored power.
- [x] Gate collision is removed only after the door leaf clears player height.
- [x] First Stalker silhouette with emissive eyes appears beyond the gate.
- [x] Stalker follows the player through the passage using the existing collision resolver.
- [x] Threat warnings update as the Stalker approaches.
- [x] Reusable world interactions continue to use E / the touch interact button.

## Validation
- [x] GitHub Actions dependency install: `npm ci`.
- [x] GitHub Actions TypeScript check: `npm run typecheck`.
- [x] GitHub Actions production build: `npm run build`.

Verified run: https://github.com/zikr-org/NIGHTFALL/actions/runs/50623207445
- [ ] Manual browser playtest: collect key, solve sequence and raise the gate.
- [ ] Manual browser playtest: confirm Stalker pathing through the gate and service passage.
- [ ] Device QA: check lighting and interaction prompt at mobile viewport sizes.

## Acceptance criteria
1. The security gate blocks the end of the hospital corridor.
2. The player cannot activate the circuit panel without the utility key.
3. The valid switch order is BLUE → RED → GREEN.
4. Any wrong switch resets the puzzle and communicates the failure.
5. Completing the sequence reports that power is restored.
6. The gate opens only after the power is restored and the utility key is held.
7. The door collider is removed only after the door visually clears the player's height.
8. Opening the gate reveals the Stalker and starts its pursuit.
9. Stalker movement respects the level's box colliders and is faster than normal walking but slower than sprinting.
10. Typecheck and production build pass.

## Controls
- WASD: move
- Shift: sprint
- Mouse: look
- E: collect / interact
- F: flashlight
- Touch: interact and flashlight buttons

## Explicitly out of scope
- Enemy attacks, player health, death and restart flow.
- Hiding spots and stealth awareness.
- Combat and defensive items.
- Multi-room AI navigation and multiple enemy archetypes.
- Save/checkpoint system and multiplayer.
- Final environment, enemy, weapon and character assets.

## Notes and limitations
- The gate, panel and Stalker are primitive graybox meshes.
- The Stalker is a first chase prototype only; it has no attack or damage event.
- The puzzle sequence is intentionally explicit in the HUD for this milestone.
- Human playtesting is still required for visual quality, aiming feel, mobile controls and AI pathing. CI passing does not prove those runtime behaviours.
