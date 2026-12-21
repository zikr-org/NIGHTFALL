# Controls and movement

The player controller, the follow camera and the touch layer. This document records the
tuning that decides how the character feels, the measurements behind it, and what was
deliberately left alone.

## Model

`src/game/systems/MovementModel.ts` is the whole feel model and has no PlayCanvas import,
so the numbers can be simulated in Node (`npx tsx scripts/movement-probe.ts`).

1. **Input shaping.** Radial deadzone 0.14 with a 1.2 response curve, so the touch stick
   is precise near the centre instead of jumping to a crawl the moment a thumb drifts.
2. **Sprint ramp.** The sprint blend takes 0.45 s to come in and 0.32 s to come out. A run
   is a decision: the speed arrives after the input, not with it.
3. **Acceleration and deceleration.** Velocity approaches its target exponentially, closing
   90% of the gap in 0.22 s when speeding up and shedding 90% in 0.18 s when released.
   Releasing the keys leaves the character coasting for a moment instead of stopping dead.
4. **Turn rate.** The facing follows the velocity direction at 9 rad/s walking and 5.9 rad/s
   at a full run. A hard direction change bleeds speed because the velocity vector has to
   rotate, which is what makes turning at speed cost something.

The controller keeps the *intended* velocity when collision blocks it and lets the resolver
discard the blocked part of the step. That is why clearing a corner resumes at full speed
instead of re-accelerating from a standstill.

## Measured, before and after

Fixed 60 Hz simulation of the shipped model plus the same script against the previous
controller (`scripts/movement-probe.ts`, and an in-game probe stepping the real application
at 60 Hz with rendering off).

| | before | after |
| --- | --- | --- |
| Time to 90% walk speed | 1 frame (0.017 s) | 0.217 s |
| Time to 99% walk speed | 0.017 s | 0.383 s |
| Distance in the first 0.5 s of walking | 1.65 m | 1.37 m |
| Stop distance after releasing at a walk | 0 m | 0.18 m |
| Stop distance after releasing at a sprint | 0 m | 0.30 m |
| Time to reach 90% sprint speed | 0.017 s | 0.417 s |
| Heading change, 90° (90% of the way) | 1 frame | 0.183 s, speed dips 3.2 → 2.26 m/s |
| Reversal (forward to back) | 0.017 s | 0.167 s |
| Walk along a wall you are pressed against | 0 m (pinned, speed 0) | 3.19 m at 3.2 m/s |
| Camera field of view at a run | 68° | 72° |
| Camera frames inside geometry (scripted paths) | 0 | 0 |

Top speeds are unchanged: walk 3.2 m/s, sprint 5.28 m/s. The Stalker's chase speed (3.7 m/s)
sits between them on purpose, so slowing the player down would have changed the chase, which
is a gameplay decision rather than a feel one.

### The wall-slide bug

The old resolver tested the player's circle against every collider for each axis. Pressed
flush against a wall, floating point put the player a hair *inside* the radius, so the test
failed on the axis along the wall too and the character was pinned: the probe recorded 0 m of
travel while the input was held. `Collision.ts` now allows a sub-millimetre contact skin
(`CONTACT_SKIN`), so touching a wall blocks movement *into* it and nothing else.

## Camera

- Orbit angles follow input at 30/s. Fast enough to feel direct, slow enough that a touch
  drag does not read as steppy.
- The look point is sprung at 14/s, so footsteps and uneven ground are absorbed instead of
  shaking the frame.
- The boom is pulled in instantly when geometry intrudes and eased back out at 3.5/s. The
  pulled-in position is never written back into the smoothing state, which is what made the
  old camera feel like it was fighting its way out of walls.
- A run widens the field of view by 4° and lengthens the boom by 0.35 m. Both are skipped
  when Reduced Motion is on.

## Touch

`src/game/systems/TouchControls.ts` plus its own stylesheet. The layer is only built when
`(pointer: coarse)` matches (or `?touch=1` for testing on a desktop).

- The stick is dynamic: it appears where the thumb lands inside the movement zone, not at a
  fixed spot, which is far more forgiving on a phone.
- Full deflection (86% of the radius) is a run; the ring and knob turn rust-coloured.
- The movement zone is measured against the HUD's action buttons at startup and on resize and
  is placed *above* them. At 390 px wide those buttons wrap into a full-width strip across the
  bottom of the screen, and the first version of the stick sat underneath it, so every touch
  on the stick landed on INTERACT instead.
- The look zone covers the right half of the screen and uses its own pointer id. A camera drag
  does not touch the movement input.

## Breath (stamina)

There is no stamina bar and there will not be one. Breath is read from the frame and from
the sound.

- Sprinting drains breath at 0.18/s: a full bar is about 5.8 s of running, roughly 30 m.
  Walking regains 0.34/s, standing 0.5/s.
- At zero the player keeps walking. Sprint is refused, nothing freezes, and the run comes
  back at 0.45 of breath.
- One lost step when breath empties mid-sprint: 0.55 s at a 0.55 speed factor, easing back
  to walking pace. It is telegraphed first: the warning window opens at 25% breath, about
  1.38 s before the stumble, and in that window the vignette has already closed in to
  roughly four times its resting opacity and the breathing has gone heavy and ragged.
- The run stays locked after a stumble until the player lets go of sprint, so one exhausted
  run costs one lost step rather than a stumble every few seconds.
- No stumble on ordinary turns, at any speed.

Feedback wiring:

- `#horror-vignette` had no styling at all on this branch, so the vignette the atmosphere
  system was already driving was invisible. `breath-feedback.css` gives it a real radial
  falloff and `HorrorAtmosphereSystem` drives its opacity from threat plus breath.
- `SoundscapeSystem` breathes: a filtered inhale and a lower exhale, cycle 3.4 s at rest down
  to 1.15 s when winded, weight rising with breath lost, plus a gasp on the stumble. All
  procedural, no audio assets.
- Reduced Motion damps the vignette addition to 45% and removes the pulse; the breathing
  audio is untouched, so the state is still readable by ear.

## Not done, on purpose

- **No stumble on sharp turns.** It is a mechanic, not a feel tweak, and it needs a decision
  about whether a stumble can drop the player into an attack.
- **No aim-down-sights or walk modifier.** Neither was asked for.

## Re-running the measurements

```
npx tsx scripts/movement-probe.ts          # model only, instant
node /workspace/harness/run-sim.mjs <url> <out.json> <label> <port> <repo>   # in-game, 60 Hz
```
