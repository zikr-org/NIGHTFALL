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
measures the outside of a building.

### Derive the eye height in the probe, never by hand

The pose's y is read from the room's own floor entity at run time and the eye height added to it in
the probe, which prints the floor y, the derived eye y and the ceiling y beside every number:

```
var out = [];
nf.app.root.forEach(function (e) {
  if (/^(Laundry|Records|Control|Generator_Room)_(Floor|Ceiling)$/.test(e.name))
    out.push(e.name + "@" + e.getPosition().y.toFixed(2));
});
// refuse to measure if the floor is not where this room's storey says it is
return out.join(" ");
```

The reason is a specific failure, not caution. A hand-computed eye height is right for every room on
the ground storey and wrong by a storey for every room below it, and a camera 1.25 m above a ceiling
slab does not error: it renders, it is closed, it produces a plausible mean, and its background share
is near zero because the slab fills the frame. Four rooms were measured that way and produced a full
table of numbers, a target revision, and an approved fitting value, all taken from the top of a roof.
A pose can be wrong by four metres and still produce a table, so the check has to be in the machine.
 And the background share is not optional: without it, "dark" and
"not there" look the same in a mean.

Frames are deterministic: five identical torch-on frames at one pose read the same to the hundredth,
so one frame per step is enough. All numbers below are 480x270, head 007acc0, torch at the shipping
1.8 intensity, except the four undercroft rooms, which are head 2d52a64 and at their own dropped storey.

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
- records, near-black share: 0.05 -> 57.8%, 0.10 -> 25.6%. Five hundredths, a 32-point swing - but
  measured from above the room's ceiling slab, and re-measured from inside the same sweep is smooth
  (0.40 -> 24.1, 0.30 -> 18.4, 0.25 -> 15.8, 0.20 -> 13.6, 0.15 -> 11.7 with no discontinuity). So the
  records cliff was an artefact of a camera 1.25 m above a slab, not the renderer. The garage's cliff
  stands and is the only one measured from inside a room.

The cause is the tone curve's toe: below a certain scene-linear level, sRGB compresses everything into
the bottom few code values, so a small cut in light removes a large fraction of the frame from
visibility all at once. Above the toe the same cut costs a few points of mean and nothing else.

A sweep that is not monotonic in the variable you are sweeping is not a measurement. Fitting intensities
are set on a live scene, and a room's bounce children are re-derived from their parent every frame, so an
override that writes both can land nowhere: measured 0.40 -> 20.5, 0.36 -> 16.8, 0.32 -> 19.5 in one run,
which no live light can do. Trust the row taken from a fresh page at the room's own table value, and treat
the rest as unmeasured until the sweep climbs and falls like a sweep.

A surface's tint is not its albedo. In the look pass a Surface carries `tint` next to `gloss` and
`metalness`, and which one the tint behaves like is decided by the metalness: the records shelving is
0.25 metal with its own metalness and roughness maps, so raising its tint from 0.30 to 0.38 made the
shelves darker at grazing angles - 13.7 to 11.6 on the left bank, and 41.7% to 51.0% near-black for the
room. Before raising a tint, read the metalness. A number in a field called tint reads like an albedo and
is not one.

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
| control | a panel to read | 22-26 | <= 40% | 0.36 (kept) |

Control's near-black band moved from 25% to 40% on 24 Dec, on a frame rather than a sweep. From its
own door at (-3.20 eye height, torch at the shipping 1.8) the room measured mean 23.6 with 37.0%
below 15, and the frame shows the lit window panel at the back, the cabinets, the green status panel
and the floor across the room - a player can find the door and cross it. The 25% band was written
before the room had its cabinets, and it was describing a room with less furniture in it. The warden
spawns at (7, -3.2, -45), about a metre from that door, so part of the near-black share is his
silhouette rather than the room.
| laundry | a room to cross | 28-31 | <= 45% | 0.14, five fittings |

Laundry's band was rewritten twice on 24 Dec and only the second one counts. The first rewrite read
17.8 mean with 54.2% below 15 and concluded the room needed five fittings in a 3+2 grid before a
player could cross it. That number was measured with the player placed at eye height instead of
standing on the room's floor, so the player's own model was in the frame - the same instrument fault
that put a limb across half the ward's doorway frame. Re-measured under the pose standard, from the
same door with the same five fittings and not one watt changed, the room reads 29.4 mean with 42.2%
below 15. The band is therefore 28-31 and 45%, and the earlier figure is recorded here rather than
deleted: it was an instrument fault, the room was never the worst room in the building, and it spent
an afternoon on every list as a room that needed light.

The five fittings stay, and they were not chosen on that number. They were chosen on frames - two
fittings left the far end of a 9.0 by 6.8 m room as a torch pool on a linen stack with no far wall,
which is a fact about the room whatever the camera's owner was doing - and the frames were taken at
the correct eye height. What the fault changed was the measurement, not the room.

| generator | machinery, visited once | 16-20 | <= 35% | 0.18 -> sweep |
| records | where you read paper | 22-25 | <= 45% | 0.40 (kept) |

Records has been through three bands and the third one is the one that survived contact with the room.
15 to 19 was written before the room had furniture. It was replaced by 20 to 22 after a sweep taken from
above the room's ceiling slab, which is not a sweep of the room. Measured from inside at the room's own
eye height, at its shipping 0.40, the room reads mean 23.4 with 41.7% of the frame below 15 - and no
fitting value improves both halves, because from the entrance two thirds of the frame is archive
shelving either side of a corridor. So the band is 22 to 25 with near-black at most 45%, and the reason
is that the near-black share is a proxy for how much of the frame is unreadable: in a room this
furnished at this mean, 42% is a furnished room, not a torch pool. What the proxy exists to catch is the
other case - mean 10.3 with 78.2% below 15, which is a torch pool and nothing else.

## Five shadow casters, and what that costs the picture

The whole building has five shadow casters. Every other light in it is `castShadows: false`, which is
the right default for a phone and the reason a room's lights are cheap - but it has a consequence that
is not obvious until you try to use it: **a body cannot occlude a surface, so nothing in this game
silhouettes anything.** Put a lamp on a wall behind a creature and the wall and the creature both come
up until they are the same value; there is no shadow for the body to cast on the plaster. A building
where nothing casts a shadow reads flat however good the textures are, and when "looks real" becomes a
pass rather than a fault list, this number is the first one to look at.

The cost of a sixth caster is one more shadow map at 1024 px per frame. It is a phone decision, not a
room decision.

## How to light something so it READS: measure the thing against what is behind it

A lighting fix aimed at how something reads has to be measured on the contrast between the thing and
whatever is directly behind it from the player's line of sight - plus the value of that background,
because lifting the background destroys the contrast as surely as darkening the subject. Measuring the
subject's own luminance is measuring the wrong thing, and it goes wrong in both directions.

The garage's zombie, from the doorway, torch off, hide-and-show, four attempts:

| attempt | creature | surface behind | contrast | reads as |
| --- | --- | --- | --- | --- |
| no lamp | 6.7 | 15.3 | 8.6 | a dark shape, not a tell |
| lamp on the wall behind him, 0.35 | 23.9 | 16.9 | 7.0 | a pale smudge - lit his back |
| lamp on the north wall behind him, 0.6 | 24.6 | 24.9 | 0.3 | gone - wall and body converged |
| lamp in front of him, 0.5 over 5 m | 33.7 | 15.0 | 18.7 | a standing figure |

His own luminance went 6.7 to 23.9 to 24.6 while he got less readable twice. What worked was lighting
HIM and leaving the surface behind him where it was, and the mechanism is the range: he is 3.3 m from a
5 m fitting and gets 0.17 of it, while the wall behind him is 5.6 m away and gets nothing at all. **A
fitting whose range stops short of the background lights the subject and not the wall** - that is the
reusable sentence, and it is worth more than the intensity.

## The doorway row

Every room measured in one pose: from the room's own opening, camera at eye height for that room's
floor, torch acquired and switched on at the shipping 1.8, nothing in front of the lens. Mean luma of
the whole frame and the share of the frame below 15.

| room | mean | below 15 | pose |
| ward | 22.5 | 43.8% | door at x -2.05 on z -10, 0.70 m inside |
| corridor, doorway (pitch -2) | 20.0 | 23.6% | north end, centreline z 14.30, looking down the run - the worst pose in the run |
| corridor, mid (pitch -2) | 33.8 | 10.9% | centreline z 0, looking down the run |
| corridor, south (pitch -2) | 52.7 | 22.8% | z -14.30 looking back up the run; a creature stands at z -12 in this pose |
| corridor, look-down (pitch -25) | 21.4 | 26.8% | north end; the pose the near-field light is judged at |
| laundry | 29.4 | 42.2% | 0.70 m inside x -2.1 on z -30, five fittings |
| records | 21.1 | 35.6% | 0.70 m inside x 2.1 on z -35 |
| control | 24.5 | 35.0% | 0.70 m inside x 5.1 on z -46 |
| generator | 12.8 | 67.6% | 0.70 m inside x 5.1 on z -46, five fittings |
| undercroft | 19.7 | 38.5% | centreline 1.4 m past its north opening |
| garage | 22.6 | 27.8% | 1.10 m inside the 3.1 m shutter at x -2.1 on z -24.9 |

Every row was re-taken under the pose standard with the chapter card killed, so these supersede every
earlier number in this file. What moved and why:

- Laundry 17.8 / 54.2% -> 29.4 / 42.2%: the player had been placed at eye height rather than on the
  floor, so the frame was partly the player's own model. The room did not change by a watt. It was on
  every list today as a room that needed light, and it was already fine.
- Ward 21.8 -> 22.5, records 21.8 -> 21.1, control 23.6 -> 24.5: under a point and a half. Those rows
  happened to be right; they are now measured.
- Corridor: one row cannot hold a 30 m run. The doorway pose reads 20.0 and the south end reads 52.7,
  because the lit middle is a small part of the frame from the ends. The doorway row is the standard
  and the worst-point row is the doorway one; the look-down pose exists because the floor under the
  player's feet is below the frame at pitch -2, so pitch -2 cannot judge the near field.

The garage row stays at 1.10 m on purpose. 1.10 m inside a 3.1 m shutter is the same geometry as
0.70 m inside a 1 m door; moving the camera to 0.70 m to match the number rather than the opening
would put it in the shutter's own reveal and make the row worse. Do not "correct" it.

The generator's five fittings are a coverage fix, not a value change, and the curve is why: one
fitting gave 7.9 mean and 93.0% below 15 in a 10.2 by 11.1 m room, a second gave 9.4 and 88.1, and a
2+1+2 grid of five gave 12.7 and 67.8. Each fitting buys about 1.1 of mean and 6.7 points of
near-black here, so the room flattens out rather than reaching the laundry's 42%. The remaining dark
in that frame is the machine's own unlit face - a black mass in front of a lit floor - which is a
surface question for the materials lane, not another fitting.

Every fault that mattered in this build was found by measuring the right thing in the wrong way
first: a creature read asleep, a room read from under a fitting, a probe pointed at the wrong
entity, a boundary count taken after an export, a frame difference that measured occlusion instead
of appearance. The instrument was always the bug. The doorway pose is the fix for one of those, and
it is the one thing here worth inheriting.

## The pose standard, and the two rules it took four faults to learn

A doorway row is only a row if all of this is true, and the run that takes it says so in its log:

1. The player stands on that room's floor - not at eye height. Two rows were shot with the player
   floating at 1.6 m, and the player's own model stood in the frame: the ward read 22.1 and 32.3%
   with a limb across half of it, and the corridor's south end had a creature standing in the pose.
2. The player mesh is hidden for the frame. A first-person camera with the body rendered is a body in
   every frame you will ever take.
3. The camera is 1.6 m above that room's floor, at the opening, with nothing between it and the room.
4. The torch is on at the shipping value. It follows the camera, not the player: two frames with the
   player 45 m apart came back identical to a tenth of a point.

Every row names the pose it was taken at. A room longer than about 8 m cannot have one row: the
corridor measured 17.4 mean and 38.7% below 15 from its north end, and the integration lane measured
50.5 mean and 10.8% below 8 in the same corridor from its doorway with a lit creature in it. Both are
honest and they differ by a factor of three, because a 30 m run is not one room's worth of light. Long
rooms get the doorway row as the standard and a worst-point row beside it.

The batch harness is scripts/shot-rows.mjs: every row in one pass, the pose standard applied in code,
because the rows that were shot by hand were the rows that were wrong.
