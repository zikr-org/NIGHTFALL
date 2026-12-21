# Sprint 20 — Specialized Creature Behavior

**Status:** first specialized behavior prototype delivered for THE NURSE. This sprint is not complete.

## Delivered — THE NURSE

- MonsterDirector accepts current awareness state for hidden status, sustained running and flashlight activation.
- Running within 12 m or an active flashlight within 5 m can trigger investigation even without direct line of sight.
- The Nurse stores the last-known player position on the creature's floor plane and approaches it at a measured investigation pace.
- If she regains line of sight within her notice radius, she escalates into the existing notice/hunt/scare loop.
- If she reaches the remembered position without reacquiring the player, the investigation times out and returns to her authored zone.
- Hiding suppresses perception and moves an active encounter into retreat.
- verify:content checks the distinct Nurse stimulus, investigate state, last-known capture and ground-plane invariant.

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

## Acceptance still required

- [x] Nurse sound/light stimulus and last-known investigation are in code.
- [x] Hidden-player detection/retreat behavior is retained.
- [x] Static content guards cover the new Nurse state.
- [ ] TypeScript/build/content CI on the latest candidate head.
- [ ] Manual test of the Nurse stimulus thresholds and investigation timeout.
- [ ] Confirm no wall damage, forced spawn attack or blocked route.
- [ ] Complete and separately test each remaining creature's unique behavior.
