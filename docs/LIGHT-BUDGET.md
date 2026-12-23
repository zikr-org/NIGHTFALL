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
storey below its own floor. That is closed as of the undercroft-walls commit - every room now reads
0.0% background except the garage at 0.4%, measured with this procedure.

So those four rooms are owed their own rows, not their own walls. Budget them now; the mean is no
longer mostly open air.
