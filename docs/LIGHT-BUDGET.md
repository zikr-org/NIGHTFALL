# What a room is made of: the four-term light budget

A room that looks flat has one of four things wrong with it, and they need different fixes: the
ambient term, the room's own fittings, emissive surfaces, or the background showing through a hole.
This page is how to tell which, and the measured budget for the rooms done so far.

## Method

One page load per session, several frames from it. Everything is cumulative, and each frame restores
every light intensity and every material's emissive to its own original before applying the next
reduction - otherwise a frame inherits the previous frame's mutations and the numbers are meaningless.

1. `base` - the room as it ships, torch on, camera inside at eye height.
2. `amb0` - `scene.ambientLight` to black. The drop is the ambient term.
3. `lights0` - ambient plus every point and spot except the torch to zero. The drop from `amb0` is
   what the room's own fittings carry.
4. `em0` - plus every `emissiveIntensity` to zero. The drop is the emissive term.
5. `bg` - clear colour to magenta (1, 0, 1) and count magenta pixels. That share of the frame is
   nothing at all: no geometry, no surface. A room with a high background share cannot be budgeted
   until it is closed, because a quarter of the frame is open air rather than a dark wall.

Two rules learned the hard way. The camera must be **inside** the room and at eye height, checked
against that room's floor and ceiling rather than assumed - a pose 1.5 m above a storey's wall tops
measures the outside of a building. And the background share is not optional: without it, "dark" and
"not there" look the same in a mean.

Frames are deterministic: five identical torch-on frames at one pose read the same to the hundredth,
so one frame per step is enough. All numbers below are 480x270, head 007acc0, torch at the shipping
1.8 intensity.

## The two fairness checks

A budget says how much light a room has. These two say whether that light is doing its job, and they
outrank any target in this file: if a room cannot pass them at its target, the target is wrong.

**Kill check.** With the torch on and pointed at the room's far wall, that wall's 90th percentile of
luma must be at least 50 and the frame's median at least 8. The anchor is the ward frame that was
accepted as right: its beds sit at median 7 and 90th percentile 58, its far wall at median 16 and 90th
percentile 83. Below that, a creature at the far wall is a silhouette against nothing, and the standing
rule is that nobody is killed by something they could not see or hear coming.

**Findability check.** Any room holding something the player is meant to find or use - the records
room's documents, the control room's panel and switches, the generator's machine - must have that
object readable with the torch on it from three metres. Readable means you can tell what it is, not
that you can read its text; getting closer is what the text is for. Measured as: from a pose three
metres from the object along the room's door axis, the object's own region must reach a 90th
percentile of at least 50 and a median of at least 20, and its median must differ from the wall behind
it by at least 15. The last term is the one that matters: an object lit to the same level as the
surface behind it is invisible however bright the room is.

Both checks are frame measurements at 480x270, torch at the shipping intensity, camera inside the room
at its own eye height. Report them beside the mean, never instead of it.

## The toe: why a fitting sweep has cliffs

The response between a fitting's intensity and the frame is not smooth, and two rooms have now
measured the same discontinuity. Do not interpolate across a sweep - measure the adjacent values.

- garage, near-black share: 0.35 -> 63.3%, 0.45 -> 17.4%. Ten hundredths of intensity, a 45-point
  swing in how much of the room is black.
- records, near-black share: 0.05 -> 57.8%, 0.10 -> 25.6%. Five hundredths, a 32-point swing.

The cause is the tone curve's toe: below a certain scene-linear level, sRGB compresses everything into
the bottom few code values, so a small cut in light removes a large fraction of the frame from
visibility all at once. Above the toe the same cut costs a few points of mean and nothing else.

Two consequences for anyone sweeping a fitting in this project. A value picked by interpolating
between two measured points can land on the wrong side of the toe and be a third of the room darker
than intended. And a room's target has to be checked against the toe: a mean target that sits inside
the cliff is a target with no reachable value, which is how the records room's original 15 to 19
band was withdrawn - 18.4 mean came with 57.8% near-black and 21.0 with 25.6%, so no value satisfied
both halves of the band.

## Measured

| room | base mean | median | near-black | ambient | own fittings | emissive | background |
| --- | --- | --- | --- | --- | --- | --- | --- |
| corridor | 24.4 | 23 | 16.6% | 2.4 | 19.0 | 0.6 | 0.0% |
| ward | 36.9 | 38 | 19.5% | 3.5 | 33.2 | 0.2 | 0.0% |
| garage | 11.1 | 8 | 91.5% | 3.6 | 4.6 | 0.2 | 0.4% |

Read as: the corridor and the ward are their fittings (78% and 90% of the frame), with ambient as a
floor and emissive as trim. The garage was the exception - one fitting set to the corridor's dimmed
value because the room table had no garage row - and it was fixed by giving it its own row, not by
adding a light.

## The garage, as the worked example

The room is 12 x 9 m with a 3.6 m ceiling and one fitting. With that fitting at the corridor's
0.24 over 8 m: 11.1 mean, 91.5% of the frame below 15. Sweep at the same pose, torch on:

| fitting | mean | median | near-black |
| --- | --- | --- | --- |
| 0.24 / 8 m (inherited) | 11.1 | 8 | 91.5% |
| 0.35 / 11 m | 16.1 | 13 | 63.3% |
| 0.45 / 11 m | 20.5 | 18 | 17.4% |
| 0.55 / 11 m | 25.2 | 22 | 8.5% |
| 0.45 / 11 m plus a second fitting | 26.4 | 22 | 6.2% |

0.45 over 11 m was chosen: a room you can cross, still darker than the corridor, torch still doing
work. The second fitting was rejected - it buys six points of mean and turns a chase room into a lit
one, and the room was never missing a light.

## What this does not cover

The laundry, records, control and generator rooms measured a high background share in the inside
survey (12% to 26%) because their walls did not reach: addWallAlongZ and addWallAlongX applied the
storey cursor that addBox applies again, so every wall built while the cursor was set stood a full
storey below its own floor. That is closed as of the undercroft-walls commit - the corridor pose
measures 0.0% background with this procedure, and the remaining five poses are still being measured
end to end, so treat any per-room number here as provisional until they are.

So those four rooms are owed their own rows, not their own walls. Budget them now; the mean is no
longer mostly open air.

## Targets for the four rooms that had none

Set before the geometry existed, tied to a pose, and subordinate to the two checks above.

| room | job | target mean | near-black | fitting |
| --- | --- | --- | --- | --- |
| control | a panel to read | 22-26 | <= 25% | 0.18 -> sweep |
| laundry | a room to cross | 18-22 | <= 30% | 0.16 -> sweep |
| generator | machinery, visited once | 16-20 | <= 35% | 0.18 -> sweep |
| records | where you read paper | 20-22 | <= 30% | 0.40 -> 0.10 |

Records' original band of 15 to 19 was withdrawn: no value met it and the near-black limit at the same
time. 0.10 is the darkest value where the room still reads without the torch on it, and it keeps the
findability check passing with 17 of separation between the desk and the wall behind it.
