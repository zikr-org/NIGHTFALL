# Sprint 23 — Creature Runtime Safety and Ground Contact

**Target:** `release/integration-stabilization-2026-12-21`

## Goal

Harden the existing creature prototypes without changing story progression, save data, encounter identity or production deployment.

## Implemented

### Animation-aware floor contact

- Measure the model's lowest world-space point after it is mounted into the scene.
- Apply the initial correction before animation begins.
- Re-measure the posed skinned geometry about every 0.18 seconds after animation is active.
- Ignore penetrations up to 12 mm to avoid numerical jitter.
- Cap one upward correction at 8 cm.
- Refuse to hide a severe rig error larger than 25 cm; fix the source GLB/rig instead.
- Keep the primitive fallback unchanged when a GLB fails to load.

### Blocked-hunt escape window

- Track actual movement speed while a roaming creature is in the generic hunt state.
- Treat near-zero progress as blocked movement only while the creature is actively trying to close distance.
- After 1.35 seconds of blocked progress, return the creature to its authored-zone retreat state and emit a readable warning cue.
- Reset the watchdog on state changes and when the Patient's gaze rule intentionally freezes it.
- Warden's charge and recovery remain bounded by their existing dedicated timers; Nurse investigation retains its five-second hard timeout.

## Regression guards

`scripts/verify-content.mjs` checks:
- load-time model grounding is wired.
- posed geometry is checked on a throttled cadence.
- the penetration dead-zone, severe-rig guard and bounded correction remain in place.
- hunt stall tracking and the bounded retreat deadline remain present.

## Validation requested

- `npm ci`
- `npm run typecheck`
- `npm run build`
- `npm run verify:content`
- Visual pass for Crawler and other creature floor contact during idle/walk/chase/scare.
- Confirm a lateral route around a wall remains usable and blocked creatures retreat only after the grace period.
- Repeat Warden charge, Nurse investigation, Crawler recoil and Patient gaze tests.
- Test Reduced Motion, slow asset loading, missing GLB fallback, desktop and physical phone.

## Honest limits

- This does not add final photorealistic characters or recorded actor voices.
- This is not navmesh/pathfinding and does not guarantee obstacle avoidance through complex room geometry.
- Automated source checks do not replace runtime visual QA.
- No production branch or production deployment is changed by this sprint.
