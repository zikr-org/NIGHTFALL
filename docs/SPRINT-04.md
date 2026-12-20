# Sprint 04 — Stealth, Hiding and Player Survival

## Status
**Implemented, CI-verified and merged into `main` — 20 December 2026.**

## Goal
Add a first stealth-survival loop after the security gate: the Stalker reacts to sight and sound, the player can hide in cover, and enemy contact can damage the player.

## Implemented
- [x] Added a wardrobe concealment point in the left middle ward.
- [x] Added an under-bed concealment point in the left rear ward.
- [x] E / touch interaction enters the selected hiding spot.
- [x] Q / on-screen button exits the hiding spot.
- [x] Player visual entity is hidden while concealed; the player transform remains available to the camera and enemy search logic.
- [x] Flashlight is switched off and suppressed while hidden.
- [x] Interaction prompts and world interactions are paused while concealed.
- [x] Stalker uses four active awareness states after the gate opens: patrol, investigate, chase and search.
- [x] Stalker visual detection is blocked by the existing axis-aligned level colliders.
- [x] Flashlight increases the Stalker's visual detection range.
- [x] Sprinting can be heard nearby and causes an investigate response if the Stalker has not seen the player.
- [x] Losing the player transitions the Stalker into a timed search around the last known position.
- [x] Stalker contact causes 18 health damage.
- [x] Player health is displayed as a HUD bar and numeric value.
- [x] A brief invulnerability window prevents one contact from draining health continuously.
- [x] Zero health displays a game-over overlay with a restart action.

## Validation
- [x] GitHub Actions dependency install: `npm ci`.
- [x] GitHub Actions TypeScript check: `npm run typecheck`.
- [x] GitHub Actions production build: `npm run build`.

Verified run: https://github.com/zikr-org/NIGHTFALL/actions/runs/50636182346
- [ ] Manual browser playtest: enter and exit both hiding spots.
- [ ] Manual browser playtest: verify line-of-sight breaks and sound investigation.
- [ ] Manual browser playtest: verify damage cooldown, death screen and restart.
- [ ] Device QA: confirm touch interaction and exit-hiding controls.

## Acceptance criteria
1. The Stalker remains dormant until the security gate opens.
2. After the gate opens, the Stalker patrols until it detects or hears the player.
3. Visual detection uses the scene colliders as line-of-sight blockers.
4. The flashlight extends the visual detection distance.
5. Sprinting within hearing range triggers investigation if the Stalker has not visually acquired the player.
6. The player can enter the wardrobe or under-bed spot and exit with Q / touch button.
7. Hidden players are not visually acquired or attacked; flashlight is off while hidden.
8. After losing the player, the Stalker searches the last known position before returning to patrol.
9. Stalker contact applies 18 damage, with a short damage recovery window.
10. Health reaching zero pauses gameplay and presents a restart option.
11. Typecheck and production build pass in CI.

## Controls
- WASD: move
- Shift: sprint (audible to the Stalker nearby)
- Mouse: look
- E: collect / interact / hide
- F: flashlight
- Q: exit hiding
- Touch: interact, flashlight and exit-hiding buttons

## Explicitly out of scope
- Hiding animations, contextual body-fit collision or per-cover enemy search animation.
- Full navmesh/pathfinding, multiple enemy archetypes or difficulty director.
- Enemy attack animations, combat, defensive items or healing items.
- Player movement/look joystick for touch devices.
- Save/checkpoint system, final art, final audio and multiplayer.

## Known prototype limitations
- Concealment currently toggles the player entity's visibility and disables the flashlight; it is not yet an animated hide action.
- Stalker navigation uses the current axis-aligned collision resolver and direct movement toward its target, not a navmesh.
- Visual awareness uses geometric line-of-sight; sound awareness is a radius check while sprinting.
- The flashlight-on detection bonus is distance-based and is not a light-cone visibility simulation.
- Manual playtesting is required. A green CI build does not prove that the enemy route, camera or cover feel is tuned correctly.
