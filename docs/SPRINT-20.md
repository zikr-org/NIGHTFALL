# Sprint 20 — Specialized Creature Behavior

**Status:** four creature-specific prototype rules are now represented in code (Nurse, Crawler, Patient, Presence audio). Warden remains on the shared loop. Automated checks are being rerun on this revision; manual balancing is still open.

## Delivered prototypes

### THE NURSE
- Running within 12 m or an active flashlight within 5 m can trigger investigation beyond direct sight.
- The Nurse stores the last-known player position on the creature floor plane and approaches it.
- Line-of-sight reacquisition inside notice radius escalates into notice/hunt.
- A hard five-second timeout returns the Nurse to her authored zone even if collision blocks the route.
- Hiding suppresses perception and moves active encounters into retreat.

### THE CRAWLER
- Uses the player's camera-forward 25-degree outer flashlight cone at up to 22 m, including AABB occlusion.
- A directly illuminated Crawler recoils away from the player, then returns to the bounded shared loop.
- No crawl-space route or crouch-only passage has been added.

### THE PATIENT
- Freezes while within 24 m and the player's 32-degree camera view cone with clear AABB sight.
- Cancels a notice wind-up when the player looks back; advances only when outside the player's view.
- Cannot trigger its scare while directly watched. This is camera-cone approximation, not eye tracking.

### THE WARDEN
- On clear sight, the Warden gives a dedicated 1.5-second wind-up cue.
- It charges the player's last-known floor-plane position instead of homing onto the moving player.
- The charge has a bounded timer and remains inside its 9 m zone leash.
- Completing or timing out the charge enters a 1.35-second recovery window.
- The complete environmental boss route and final balance remain unfinished.

### THE PRESENCE
- Periodic step transients are suppressed; its spatial drone and rising tonal cue carry the character identity.
- Its final gameplay role is still pending; it continues to share the bounded encounter loop.

## Remaining within Sprint 20

- Warden's full environmental boss route, player-triggered environmental counterplay and final balance (telegraphed charge/recovery prototype now exists).
- Final role decision for the Presence.
- Manual balance of Crawler recoil and Patient deception, including clear escape windows.
- Route, distraction and voice pacing for the Nurse.
- Distinct encounter and escape tests for all five roaming creatures.

## Honest boundaries

- This is a simple distance-gated sound/light stimulus, not physical acoustic propagation or flashlight cone/occlusion simulation.
- The Nurse still shares the existing notice/hunt/scare/retreat encounter and animation pipeline.
- Her final distraction options, voice timing, room route, difficulty and counterplay are not balanced yet.
- Crawler, Patient, Warden and Presence still use the generic shared creature loop.
- No navmesh, crowd avoidance or production-grade per-creature damage state exists.

## Next creature-specific passes

1. Crawler: low-profile route constraints and light/height counterplay, with a testable narrow service route.
2. Patient: readable deceptive-stillness trigger and safe reaction window.
3. Warden: multi-stage environmental encounter with explicit recovery windows; do not turn it into a damage sponge.
4. Presence: decide whether it remains an atmospheric entity or becomes a gameplay threat, then implement only the approved role.

## Verification

- Candidate commit: e28885e064f2784fed3576b7faa2a03bfa740f72.
- GitHub Actions run #293 / run ID 50795720343: success for npm ci, TypeScript typecheck, production build and verify:content.
- Vercel preview deployment dpl_GctuFaJA9xtoNckoNuzcCDTA8Gob: READY.
- Preview URL: https://nightfall-d38ozirqo-zikr1.vercel.app.

## Acceptance still required

- [x] Nurse sound/light stimulus and last-known investigation are in code.
- [x] Hidden-player detection/retreat behavior is retained.
- [x] Static content guards cover the new Nurse state.
- [x] TypeScript/build/content CI passed on e28885e.
- [x] Vercel preview reached READY.
- [ ] Manual test of the Nurse stimulus thresholds and investigation timeout.
- [ ] Confirm no wall damage, forced spawn attack or blocked route.
- [ ] Complete and separately test each remaining creature's unique behavior.
