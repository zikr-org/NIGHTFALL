## Three taps, three questions - read this before measuring anything audible

- The room is measured at the ambience bus. Never at the master tap.
- One creature is measured at its channel tap, after its panner. Never at the master tap.
- The master tap answers only what the player hears as a whole, and it is the only tap that can
  answer that question. It cannot answer either of the other two.

A measurement taken at the wrong tap stays plausible and stops moving with the thing being
measured, which is why every fault below looked like a result at first.

And before any of that: **the game's update loop does not run until the first gesture unlocks
audio.** A probe that reads world state without clicking first reads a world that has never been
updated - a photograph of a room nobody has entered - and every value it returns looks exactly
like a broken mechanic. Click, unlock, confirm `audio.isReady`, and only then read anything.

## An instrument states where it was looking

Three instruments failed in one day for the same reason and none of them was wrong about what it saw:

- a capture that did not contain its subject (the pose was 0.7 m inside the doorway, facing out);
- a frame judged at a distance the creature had not loaded at;
- a scene-graph dump taken from outside the 26 m load radius that reported "model absent" as a fact.

The rule: **a capture states the subject's projected screen rect; a dump states the player's distance to
the subject; a frame judged against a load-dependent object states that the object was loaded. If the
instrument does not say where it was looking, the reading is not evidence.**

## Before any rule: ask what the instrument would have to be able to do

Six readings went wrong in one evening and not one of them was a wrong idea. Every one was a number
taken from something that could not have produced that number:

- a torch called lit that was never lit (`acquire()` grants it, `setSuppressed` lights it);
- a served module that was older than the file that had just been edited;
- a camera reported as looking down the flight while it stood 0.68 m above a landing floor;
- mesh bounds read before a frame had rendered with the box's scale applied;
- mesh bounds for a scaled box that return the scale squared (x 18.3 read as 334.9, z 30.3 as 918.1),
  which put a floor slab over a stairwell it does not reach;
- a judgement made on a 480x270 frame about a 1080x2400 target.

So before trusting a reading, ask what would have to be true for this instrument to be able to produce
it - the light actually on, the module actually served, the bounds actually transformed, the camera
actually inside the room, the frame actually at the size the claim is about - and check one of those
things before the reading becomes a finding. Every rule below is a special case of this one.

# How to verify a change without fooling yourself

Written after a night of faults that all had the same shape: a check that reported on something
adjacent to the thing it claimed to check.

## A guard that reads source as text fails on prose

`verify:content` checks the patient's wake rule by regex over the roster source: `id: "patient"`
followed within 1600 characters by `awakenRadius: 0`. A four-line comment explaining a measurement
inside that entry pushed the pair past the window, and the gate failed with "The patient can still be
woken by distance" - a behavioural fault that had not happened, caused by a comment.

**The tell:** a content guard failing on an entry nobody changed behaviourally, in a commit whose
diff is a comment.

Fix when you meet it: shorten the comment, do not widen the window. The window is the guard's
strength, and a guard that is widened the first time it is inconvenient stops being a guard. Record
here that any long comment inside a roster entry with a positional guard will trip it, so the next
person spends a minute instead of an hour.

## A mesh added to a skinned rig must be a root node with an identity transform

The patient's new eyeballs were added as children of the armature, which carries a scale of 1.6837.
A child inherits that scale, so the position the file says the eyeball sits at and the position the
skin actually puts it at disagree - on this file by 0.907 m in Y. Dividing the authored position by the
armature scale does not fix it either, because the skin matrix at rest is identity and the division then
over-corrects.

**The tell:** skin-bounds reports a non-zero rest delta on exactly one axis for exactly one mesh, while
every other mesh in the same file reports zero. A single non-zero axis on an otherwise clean file is
almost never the pose; it is a space mismatch on one mesh.

**Why the gate catches it and the eye does not:** the render shows the skinned result, which is correct
in both the broken and the fixed file. The gate compares authored positions against skinned positions,
which is the one comparison a render cannot show you.

Fix: add the mesh as a root node with an identity transform, so the authored space and the skinned space
are the same space.

## Measure the sockets before assuming a face is symmetric

The patient's two eye-socket floors turned out to be mirror images to the millimetre. The nurse's are
not: her head is turned in the rest pose, so 457 of her head vertices in the eye band fall on the visible
side against 17 on the far side, and she has one socket and half of another. Building her a second eye on
the assumption of a mirror would have put a wet sclera on the wrong side of a head that is looking away.

**The tell:** numbers that do not add up and send you looking for a bug in the wrong place.

**Why no gate catches it:** no mesh gate has an opinion about anatomy. An anatomical assumption is a
measurement you have not taken, and the cost of taking it is one vertex count per side.

Fix: count the vertices in the band per side before authoring anything that assumes a mirror.

## A mesh AABB is in node-local space

`meshInstance.aabb` is not in world space. Projecting its corners straight through the camera puts the
box wherever the node's transform would have taken it, which for a creature whose rig sits at an origin
is a few pixels wide and nowhere near the body.

**The tell:** a projected body box four pixels wide for something standing three metres away.

Fix: transform every corner through `mi.node.getWorldTransform()` before `worldToScreen`, and take the
union over every mesh instance under the entity.

## An unset AABB projects to hundreds of thousands of pixels

A mesh instance that has never had its bounds computed carries an empty or unset AABB, and its corners
project to coordinates in the hundreds of thousands. The union of one of those with a real box is a box
that covers the world.

**The tell:** a box whose coordinates are six digits, or a box that starts above the frame and never ends.

Fix: skip any instance whose extents are not finite and sane before the union, and reject the row rather
than clamping it - a clamped box is a measurement of nothing.

## A creature that is asleep IS drawn - this entry used to say the opposite

CORRECTED 28 Dec. The old entry here said an asleep creature is not rendered, on the strength of two
byte-identical frames and a state column reading `asleep`. That is wrong on the delivered tree: the
zombie stood drawn at its anchor while its state read `asleep`, in a frame taken at the same pose. The
two identical frames were a measurement of a creature that was not in view, not of a creature that was
not drawn - the same instrument fault as the rest of this file, and it survived here for days because it
explained the wrong thing neatly.

What is true: a creature's BODY is drawn as soon as its model has parsed, whatever its state; what the
state decides is whether it moves. The preload runs one parse at a time from inside the simulation and
only after the player has control, so a room entered early is empty and the creature appears at its
anchor while the player is already looking at the place it should have been.

**The tell:** a state column that says `asleep` and a body that is visible anyway. Do not read `asleep`
as "not there" - read `modelLoaded` and the parse queue.

Consequence for any sight or readability measurement: place the PLAYER, not just the camera, and carry
the creature's state into the row. A row that cannot be woken is a row about the wake path, not about
sight. The patient and the zombie have `awakenRadius: 0` and only appear through a scripted `wake` call.

## The harness does not boot above 480x270 in this box

Measured repeatedly: 1920x1080 and 1280x720 load the page and never reach the `[architecture]` line
(175 s and 110 s of waiting, no shots), while 480x270 boots in 36 s every time. Deleting stale
`/tmp/puppeteer_dev_chrome_profile-*` directories is what fixed an earlier total boot failure, so a
profile left behind by a killed run can also stop every page from booting.

That last one is the general rule under all of them, and it is not only about resolution. A measurement
taken at a resolution, in a state, or from a position the game never actually uses answers a different
question from the one that was asked, and it answers it confidently. The number is real; the question
is not.

## Before believing a difference, prove the two cases differ in the variable you changed

Every instrument fault in this project has had the same shape: two frames that were supposed to differ
in one thing and did not, and a number computed from them anyway. The rule is one line and it comes
before the measurement, not after it.

1. Change the thing you mean to change.
2. Read the thing back from the running scene - not from the code that set it. For a light: entity
   flag, component flag and intensity, printed side by side. For a material: the material name and
   value off the mesh instance. For an object: its projected pixel.
3. Take a frame with the object present and a frame with it absent, and require the changed region to
   be non-empty, inside the frame, and centred where the projection said it would be.
4. Sample the background from the frame where the object is ABSENT. The background is what the object
   was covering; a bright object sampled against a frame it is in drags its own background up and
   flattens every contrast figure.
5. Only then compute the number.

Faults this would have caught on the night it was written: a torch "on" case that was never lit because
`acquire()` grants the beam without lighting it; a lit/unlit comparison that read the component flag,
which stays true in both cases; a shadow-casting toggle that moved nothing because the shadow map is not
rebuilt at runtime; a bloom toggle that changed the frame by zero pixels; a player brightness figure
taken from a frame difference, which measures what the player occludes rather than the player, and so
understated him most when he was brightest; a creature contrast figure whose window landed on a lit
doorway with the creature outside the frame; and a material diff by object id, which produced twenty
"differences" that were the same materials renumbered between runs.

Two corollaries. A guard that has only ever been green has told you it ran, not that it works - float
the fault, watch it go red, put it back. And a sweep that is not monotonic in the variable you are
sweeping is not a measurement; the override is not landing.

## The harness is not the build

The harness build (`vite build --mode harness`) is a production-shaped bundle that keeps the
`__nightfall` handle. It is not the artifact that ships, and there are differences that matter:
the handle itself, `DEBUG_READOUTS`, and any code that branches on the mode.

**When you touch a rig, a camera or a load path, verify it in a production bundle as well.** The
production bundle strips the handle, so the way to look inside it is a temporary gate, not a
permanent one:

1. Temporarily add `|| new URLSearchParams(window.location.search).has("probe")` to the
   `harnessEnabled` condition in `src/game/Game.ts`.
2. `npx vite build --outDir /tmp/dist-probe` and serve that directory.
3. Load it with `?probe=1` and count what you came to count.
4. Revert `Game.ts` and check `git status` is clean before you do anything else.

A debug handle that can be switched on in a shipped build is the bug that shipped an English
subtitle under Lilian's Arabic line. The gate is a measurement, not a feature: it goes in, it is
used, it comes out.

## A minified bundle cannot be grepped

Searching `dist/assets/*.js` for a class name such as `AnimComponentSystem` returns zero whether
the code is there or not, because minification mangles identifiers. A zero count is not evidence
and a non-zero count is not evidence either - it may be a string literal in an error message.

Run the bundle and count at runtime instead. That is how the anim-component question was actually
settled, after the grep produced a convincing and completely wrong answer.

## Wait for the load window

The scene is not finished when the page fires `load`. Models arrive over the network, parse, and
attach afterwards. Counting components at 30 s in a build that finishes at 47 s reports zero, and
zero looks exactly like a broken asset pipeline.

Two ways to wait, both better than a fixed sleep:

- Watch the console for the rig's own line, which names the model and its clips, e.g.
  `model /models/nf_survivor_arberry.glb: clips idle=Idle_Loop move=Walk_Loop run=chase`.
- Poll until the count stops changing, with a ceiling, and report the ceiling as a failure rather
  than as a zero.

## Settle the camera before the shutter

The follow camera eases. At the ward pose used for the lighting frames, the boom reads 3.638 m
after 30 simulation steps, 4.313 m after 60, and 4.455 m after 120 - so a frame shot at 60 steps
is a photograph of a camera still arriving, and two harnesses shooting the "same pose" can
legitimately disagree by 10 cm.

Step at least 120 frames, or wait until the camera-to-pivot distance is stable, before shooting.

## Four instruments that lied tonight

Each of these cost time and none of them was a fault in the game. They are written down because
each one will cost someone else a night if it is not.

### app.stats.drawCalls

It read 924, 298, 896, 1501 and 822 on near-identical scenes, and on the same pose it read 822 where
a `frameend` count read 366. It is a frame-counter that depends on when it is read and what ran
before it, not a measurement of the frame in front of you.

Use a `frameend` listener instead: arm `app.once("frameend", ...)` after the scene has settled, read
the stored value on the following frame. That is the number materials and I both trust, and it is
the only one either of us should quote.

### The model-load window

A component count taken at 30 s in a build that finishes loading at 47 s reports zero, and zero is
indistinguishable from a broken asset pipeline. One night was nearly spent rewriting nine model
files because of it. Wait for the rig's own console line - it names the model and its clips - or poll
until the count stops changing, and report a ceiling as a failure rather than as a zero.

### A harness cap near the load time

The scene now takes roughly 70 s to load with the cladding and the lighting. A harness capped at 70 s
kills the browser mid-shutter and reports `Target closed`, which reads exactly like a renderer crash
and is not one. If a harness has a timeout anywhere near the load time, raise it before believing a
crash.

### Hiding an entity in a merged module proves nothing

Static batching merges meshes into shared geometry, so disabling an entity's render component does
not remove its triangles from the batch. Any test of the form "hide it and see whether it is still
there" is worthless in a batched scene: it passes whether the thing was hidden or not. Count what is
in the scene and read the material, the way the panel check had to.

### The blind window is about forty-eight seconds, and it is a greybox

The kit's shell used to be flushed by `HospitalArchitecture.ts` only after `Promise.all` over the two
prop bakes resolved: 29 baked GLBs, about 131k triangles, 48 s in a harness build on a phone profile.
Until then the kit had built nothing that drew, and the only walls in the scene were the level's own
boxes - so the first ~48 s of every session was a greybox the player could walk through, and the
building appeared afterwards. Read on `app.root`: 0 entities named `Arch_` at 30 s, 45 at 55 s, with
`[props] baked 10 prop(s)` and `[props] baked 19 prop(s)` logged at +48 s.

It is not a four-second window. Any reading taken before the shell flushes is a reading of the
greybox, and it is worth stating which of the two a frame shows before drawing a conclusion from it.

### The six "lost" Arch_ meshes were a read taken too early

This entry used to say that 491a2b5 lost six Arch_ meshes. It did not. The 55 s read was taken before
the prop bake resolved, so it counted the shell and not the props: 39 at 55 s, 45 at 100 s, and the
sorted name lists at 100 s are identical between 0309e6b and 491a2b5 - propWood, glass, propEnamel,
propPlastic and stainless all present, nothing else moved.

What made the wrong reading believable: at 55 s the 0309e6b build had already merged its props (its
single flush waits for them), so the same wall-clock second held 45 on one build and 39 on the other.
The difference was never meshes leaving; it was one build having merged its props and the other not.
Two builds cannot be compared at a fixed second when the fix changes when each one's work completes.

The rule this leaves: a parity read must be taken after both builds have finished their work, not at
a matched stopwatch, and the read has to show that the work finished - the `[props] baked` lines or a
bucket count - rather than assuming it did because the clock says so.

### Queued: one exposure session covers both ends of the range

Five independent sightings, all measured by different agents on different objects, say the torch
overexposes the scene: a white laundry machine flat at 1.5 m, a white door plate blown at 2 m, a
specular blowout on a near-black security panel, a 0.18 grey shirt clipping to white at 2 m, and a
0.26 blue-green going near-white at 4 m - the last one at the distance a player actually stands from
a creature. A surface at 0.18 reaching 1.0 means roughly 5x the exposure that surface needs, with no
curve to roll it off.

The intro is the other end: torch off, third person, camera at (0, 2.33, 14.65), player at
(0, 0.90, 11.50), boom 3.212 m - geometry and spawn correct - and the survivor's jacket reads as an
unlit black slab filling the bottom of the frame. Do not lengthen the boom; the body is the right
size and the wrong brightness.

One session answers both: is a tonemap on, what is the torch's intensity in linear terms, what base
value does a surface stop clipping at two metres and at four, how many corridor ceiling fittings
carry a Light component versus emissive geometry only (and whether the wired ones came from one
pass), and what the survivor's back receives at spawn with the torch off.

## An all-zero result from an enumeration is the enumeration failing

A per-layer light-list call returned 0 lights for every layer, including the one the level's own
geometry renders in. That is not a dark scene: it is a call whose signature or cache was wrong, and
the only reason it was not read as "no lights contribute" is that a scene with 84 enabled lights in
it cannot have zero in every layer. Before a zero is evidence, check that the same enumeration
returns a non-zero somewhere it must.

## A sight reading compares a thing to its own background inside one frame, never one frame to another

The re-taken warden frame read 72.3 at the chest with him present and 100.7 at the same pixel with him
hidden. A frame-difference test reports that as the warden subtracting 28 units of brightness - he does
not. He stands in a lit doorway, so removing him uncovers lit wall and the frame gets brighter. The
difference measures what the creature OCCLUDES, and it understates him most exactly where he is most
visible, which is the case the measurement exists to catch.

The same error in the other direction is what made the zombie look acceptable: sampled against the frame
he was absent from, he picks up the wall behind him as if it were his own value.

The rule: sample the thing at its projected pixel, sample a ring around that pixel in the SAME frame, and
compare those two numbers. The absent frame is only ever used to prove the thing is drawn at all, never
to establish its brightness. Every instrument in this project that compares two frames - the tint probe,
the pickup luma read, the material probes - is suspect on this basis until it is shown to be sampling
inside one frame.
## The patient stops rendering entirely when no light casts shadows

Measured on the harness at 480x270, the patient woken and frozen, camera pinned 3 m in front of her:

    casters: 5, turned: 5, pinnedDelta: 0
    every pixel outside her bounding box: byte-identical between the two shots (control max diff 0)
    inside the box: 543 speckle pixels (>12 luma from a 3x3 median) with shadows on, 20 with shadows off
    and the 20 are empty floor. She is not in the frame at all.

So the shadow-off frame is not clean skin, it is her absence, and the number that looks like a fix is a
missing creature. This is a known renderer fault, not tonight's job: with castShadows turned off on every
caster in the scene, the patient is not drawn. Shadows are a player-facing setting on the target device,
so a build that can be run with shadows off can run with her invisible.

Two further attempts to isolate the bare-skin speckle are recorded here because they are instrument
failures, not results. Setting shadowNormalBias 0 -> 0.08 on the same five casters produced frames
byte-identical to the castShadows pair (md5 equal), so the change never reached the shader in that run.
Pinning her host entity as well as her model kept her in frame but the pair then differed in 11,421
pixels and the speckle count went the wrong way (196 -> 505), so it differed in something other than the
bias. A pair is only evidence once the two frames are identical outside her box and she is in both.

A 2x frame is not obtainable in this harness: with devicePixelRatio forced to 2 the graphics device still
reports a canvas of [480, 270], so the screenshot is a 480x270 render upscaled and carries no more detail
than the 1x frame. A larger CSS viewport leaves the canvas at 480x270 in the corner and the rest black.
## Replacing a mesh instance's material changes nothing; mutating the one it holds changes the frame

Measured on the circuit panel, at the same pose, twice:

    meshInstance.material = new StandardMaterial(...)     0 pixels changed
    meshInstance.material.diffuse = new Color(0.65, ...)  6,266 pixels changed

The renderer holds the reference it was given, so a probe that swaps the material object measures the
old material and reports "the edit did not reach the frame". The first attempt at diagnosing the black
panel concluded exactly that and was wrong; only mutating the existing material gave an answer (the
face went from 26.0 mean to 147.6 with emissive, which proved the geometry and winding were fine and
the face was simply unlit).

The same trap sits under a probe that reads a property back off an entity and believes it: reading a
material name or a diffuse value off the instance proves what the instance holds, not what is drawn.
Mutate, then look at pixels.

## The instrument can pass because the object left the region being measured

The circuit panel was moved from the middle of the corridor to a wall, and the centre-of-frame
below-8 share fell from 49.3% to 5.2% while the panel's own face stayed at 54.2% below 8 - pure black.
The number improved because the object stopped being counted, not because the object got better.

Any measurement of a region is a measurement of what is in the region. When the thing being judged can
move, measure the thing: project its own bounding box into the frame and take that region, and require
it to be large enough to mean something before believing the number.
## The harness renders fewer pixels than the phone, so it understates detail

Read off the running build, not argued:

    src/game/Game.ts:124-125   setCanvasFillMode(FILLMODE_FILL_WINDOW); setCanvasResolution(RESOLUTION_AUTO)

    viewport 480x270, dpr 1        css canvas 480x270   backing store 480x270   maxPixelRatio 1
    viewport 480x270, dpr 2        css canvas 480x270   backing store 480x270   maxPixelRatio 1
    viewport 873x393, dpr 2.75     css canvas 873x393   backing store 873x393   maxPixelRatio 1

The backing store is the CSS viewport and devicePixelRatio never multiplies it, because maxPixelRatio
is 1. A 1080x2400 phone is about 873x393 in landscape, so the game renders 1.82x wider and 2.65x more
pixels than the harness, and the panel upscales that.

What follows, and it cuts both ways:

- A detail that is invisible in a 480x270 frame is not invisible on the phone, it is marginal. A 2 px
  chip in the harness is about 3.6 px on his screen. "I could not see it at 480x270" is a reason to
  raise the harness or look at the phone case, never a reason to delete the detail.
- Anything that reads as an artefact in the harness - static, a visible repeat, a seam - is worse on
  his screen, not softer, because it survives the upscale.

So judge artefacts in the harness and judge detail with the ratio in mind. The first version of this
note said the opposite, from a portrait viewport, and would have had every lane authoring for a screen
the game is not played on.
## Where the triangles are, and the one number that would surprise you

Read off the shipped GLBs by the census (1bf2a42): patient 18,004 | survivor 44,402 | companion 29,836
| warden 14,967 | yassin 12,524 | presence 11,600 | stalker 9,477 | nurse 9,326 | crawler 9,008 |
zombie 3,610. Ten models, 162,754 triangles.

Two of those are worth remembering and neither is a fault today:

- The zombie is 3,610 against a next-lowest of 9,008. He has almost nothing for the eye to catch, which
  is why he reads as a hole in a dark corridor and why no tone change fixed him. The model lane owns it.
- The survivor is 44,402 - the heaviest model in the game and 27% of the whole set - for a model the
  player sees almost nothing of in first person. If frame time ever becomes the constraint on the
  phone, that is where the triangles are, and nobody would guess it.
## An orphan mesh is invisible to every check that reads the scene graph

The warden shipped for a day carrying two orphan meshes - entries in the GLB's meshes array that no node
points at, named Cube and Cube.001. No node references them, so they have no transform, no parent and no
place in the scene, and every scene-graph check passed them because they are not in the scene graph.
Blender builds an object for an orphan on import, which is the only reason anyone saw them.

So the check has to be at the FILE level or it does not exist: scripts/creature-objects.mjs fails a mesh
with no material, a mesh with no skin and no material, a mesh carrying a default primitive name, and a
mesh in the meshes array that no node references. It is a gate in the chain (check:objects).

The standard for deleting one is the standard for any deletion: render the live file and the stripped
file from the same camera with denoising off and require zero changed pixels. The warden's strip was
0 of 288,000 pixels, empty difference bounding box.

## A creature is only ever built on the live file, fetched fresh

The stale-base rule, and it is the same fault as reading a stale remote-tracking ref: a model rebuilt on
anything other than the live file silently reverts whatever landed after the copy was taken. Never build
from a copy under /tmp; fetch the file fresh from the tree, and check the base's md5 in the build's own
report.

Landing order matters for the same reason: the warden's worksuit rebuild must land ON TOP of
nf_warden_clean, never before it, or the orphan Cubes come back in the file that ships.

## A frame is only a measurement of the scene if everything in it is the scene

Four instrument faults today had the same shape - the measurement included something that was not the
thing being measured - and the fourth was the harness itself: the chapter card and the objective line
were in the frame, because the chapter system re-shows the card after load even when the harness hides
the HUD. Two corridor rows came back identical across two different lights because the overlay was most
of what was being measured.

The checklist, and it belongs in the harness rather than in a note somebody reads: before a frame is
kept, the HUD, the chapter card, the objective line, subtitles, damage vignettes and the player's own
rig must all be off, and the frame must be looked at before any number taken from it is believed.
## A creature was written off as broken on a frame that was measuring an overlay

The presence read 369 changed pixels on the sheet of 24 Dec and was parked as unusable - a fragment of
legs, nothing that read as a creature. Nothing was done to her model afterwards. On the sheet taken
against 6a27a31 at the same bearings she reads 3,503 changed pixels as a white-gowned figure standing in
the corridor.

The difference was the instrument, twice over: the pose had the player placed at eye height rather than
on the room's floor, so his own body stood in the frame, and the chapter card was still up because the
chapter system re-shows it after the harness hides the HUD. Both are now part of the pose standard and
the harness kills the card on an interval.

This is the most expensive instrument fault of the day, because it cost two days of a creature that was
never broken: a lane read "unusable" off a frame and stopped building her. A creature is only unusable
when a frame that contains nothing but the creature says so.

## A frame whose exposure you have not calibrated cannot judge a value, a contrast or a material

Three builds went into a geometry fix because the render said the patch would not darken. It would.
The shot rig was a 60 W key against a dark world with a filmic view transform, which put the whole
face in the shoulder of the tone curve, where a 9:1 albedo difference compresses to almost nothing.
Measured on the frame that produced the verdict: panel RGB (81,77,74) against forehead (72,67,52) and
(108,101,82) - the panel was never bright, and the material had been correct for two builds.

The rule: never judge a colour, a contrast or a material from a frame whose exposure you have not
calibrated. Set a Standard view transform, fix the light rig and record its numbers, and if a value
"will not change", check the exposure before you rebuild the geometry. A rebuild is expensive and it
is silent; a mis-exposed frame looks exactly like a real result.

The instrument that ships with this rule is a shot script that sets its own exposure (Standard
transform, key 7 W, fill 3 W, world 0.35 for a head at 0.75 m) and prints the values it used, so a
later frame can be compared with it and a difference in the numbers can be attributed to the model.

## A sheet placed behind the frontmost point of a curved surface is in front of it everywhere else

A patch intended to sit inside a forehead was placed at the frontmost surface y plus a few
millimetres, with a shallow quadratic to push its edges back. The forehead curves away from that
frontmost point far faster than the patch did, so at the sides the patch came out in front of the
skin and covered the brow as a plate with a hard edge. Two further builds moved it and made it worse
in a new way: pulled back far enough to stop covering the brow, a corner poked through as a peg.

The rule: an inset surface must be placed relative to the LOCAL surface under each of its own
vertices, never relative to one extreme point of the surface it is hiding behind. Fit the local
surface first - a least-squares quadratic over the vertices of the region, here 26 forehead vertices
at 2.6 mm mean and 15 mm max residual - evaluate it at every patch vertex, and offset inward from
that. Then the patch cannot stand proud anywhere the fit holds, and the only place it can be seen is
the gap it is there to fill.

Corollary for the verdict: a filled gap reads as a recess with a wall behind it, and a hole reads as
black. Do not chase the hole's blackness with the fill; that is how a cavity becomes a hole again.

## Timing is counted in frames, never in wall clock

Measured on 24 Dec: the software-rendered harness fires requestAnimationFrame at **under 0.5 fps**. A
chapter card on a 7.5 second game timer was still on screen after 30 real seconds, because the game had
advanced about one second of game time. The card was never broken and the report that it stuck was a
report about the harness.

Every timing number this project designs against is a game second - the card's 7.5, the stalker's
0.81 s fall and 0.65 s wind-up, the fear drain, the footstep cadence - and none of them can be observed
by waiting in this harness. Use `scripts/lib/deterministic-step.mjs`: `stepFrames(page, 49)` advances
49 frames at dt 1/60, which is 0.8167 s of game time, the same on any machine. A timing claim that does
not name its dt and its frame count is a claim about the harness's frame rate and nothing else.

## The instrument is part of the measurement: tonight's six

Six readings in one evening were produced by an instrument rather than by the build, and every one of
them would have been filed as a fault. They are collected here because the pattern is the lesson.

1. **A harness that replaces `update()` also stops whatever `update()` was doing.** The creature
   director loads models by proximity inside `update()`; the shot harness replaces `update()` with a
   no-op to hold the creatures still, so no model ever loaded and four creatures were photographed as
   their placeholder capsules. The fix is `monsters.loadAll()` before freezing, and the guard is a
   count: two render children is a placeholder, six or more is a model. Refuse the frame below six.
2. **The load check has to be about the thing you are photographing.** A wait at spawn proves nothing
   about a creature three rooms away, because the loader is proximity-driven. Wait for the target.
3. **A component's `enabled` is not the entity's.** A light component reports `enabled: true` under a
   disabled parent entity, so "the torch is off" looked false when it was true. Read the entity.
4. **A stale base is an instrument fault one layer up.** A worktree cut from a local branch that is
   not on origin measured a build that is not the build. Fetch, cut from `origin/main` by name, and
   print the base hash before any frame.
5. **A 1x crop cannot diagnose a feature smaller than about ten pixels.** The top-centre line of the
   boot frame was called two overlapping strings; it was one 9 px string with .22em tracking on a
   box too narrow for it. Zoom or measure before naming a cause.
6. **"I cannot find it by name" is not evidence that it is absent.** The architecture kit merges
   everything into per-material `Arch_*` buckets, so a scene-graph name probe cannot find a dressed
   object. Count triangles in the bucket, or measure the pixels.

## The instrument measuring itself

Five faults in one night, all the same class: the thing being measured was being changed by the
thing doing the measuring, and every one of them produced a plausible number.

- A footfall window whose voice clock never advanced inside it. The forced step was scheduled and
  never fired, so the window was silent and every figure in that table was the notice cue alone.
- A teleport that did not put the player in the room it asked for. One room's level was another
  room's, and the trim table built from it was a guess wearing a number's clothes.
- A master-tap reading taken while a scripted beat was walking the player. It attributed 7.3 dB of
  the idle floor to footsteps; the bus is at -120 dBFS with the player at rest.
- An occlusion probe that set a value the game loop overwrote every frame, so both conditions
  measured the same thing and the honest-looking result was "occlusion does nothing".
- A graph built from one cue: the filter was inserted on the node passed in on the first call,
  which is not the node later calls are handed, so every cue after the first bypassed it.

The rules that would have caught all five, in the order they are cheap:

1. Assert the state you measured in. Log it beside the number: distance, speed, motion state,
   room, bus, whether a script is running. A negative result is the most dangerous measurement in
   the building because it agrees with the hypothesis that nothing is wrong.
2. Read the parameter, not only the sound. A gain that reaches its target proves the mechanism; a
   loudness difference measured through a room proves the room. When the two disagree, the
   parameter is the fact and the sound is the environment.
3. One sample is not a graph. Exercise the path twice before believing a wiring change, because
   first-call branches are where filters go to be bypassed.
4. Compare inside one run, never across two. Paired differences survive a noisy world; two
   absolutes taken minutes apart do not, and a 5 dB noise floor makes any ordering inside it a
   fiction.

## Model files: a round trip is not free, and a clip name is not a path

**Corrected 25 Dec, 12:00.** This section used to say that a Blender re-export breaks the
production container loader. That is withdrawn: it was a correlation, and the cause was found the
same day and is a different thing entirely.

### What the error actually is

`e.getChild is not a function` on a `glb-container` is not a container fault. The trace, from the
built harness:

```
TypeError: e.getChild is not a function
    at AnimController._getNodeFromPath
    at AnimController.addAnimation
    at AnimComponent.assignAnimation
```

PlayCanvas reads an animation state name as a **dot-separated path into its blend tree**. Blender
names an action after the rig it belongs to, so a clip arrives as `Attack_Human.rig.001`;
`assignAnimation` splits it into three segments, walks them, and calls `getChild` on a leaf
`AnimNode`, which has no such method. Measured per clip on the three files that carry such names:

| model | clips that assign | clips that throw |
| --- | --- | --- |
| presence | Attack, Presence_Idle_Loop, Presence_Glide_Loop, Presence_Hunt_Loop | Drag, Idle, Shamble |
| crawler | Attack, Crawler_Crawl_Loop | Drag, Idle, Shamble |
| patient | Attack, Patient_Lunge | Drag, Idle, Gather, Shuffle, Shamble |

Replace the dots with underscores before assigning and all 19 clips assign with no error.
`MonsterModelSystem` does exactly that, so the loader is immune now whatever a file is called.

The reason this read as a *load* failure for two days: the throw happens inside the asset's load
callback, and PlayCanvas reports an exception from a callback as
`Failed to load resource [url-container]`. The asset never becomes ready, the model's entry is
never set, and the primitive stand-in stays visible over a model that is already in the scene.
A clean Blender export shipped as a greybox that way, twice, with every file-level gate green.

### What the earlier boot-rate table does and does not show

The 25 Dec table is kept below because the boots were real, but it does not isolate the exporter:

| file | production boots |
| --- | --- |
| v34 as delivered (295a4f94) | 2 of 2 clean |
| v34 + idle, byte surgery (81800938) | 2 of 2 clean |
| v34 + idle + glide + hunt, byte surgery (22b3dcb8) | 2 of 2 clean |
| v34 + idle, Blender re-export (f81eccc8) | 3 of 3 FAILED |
| v34 + glide, Blender re-export (8567dcbc) | 2 of 2 FAILED |
| all three, Blender re-export (9a7a3683) | 2 of 2 FAILED |

Two variables moved together across those rows: whether the file went through Blender's importer
and exporter, and what its clips were called. The failing files carried Blender action names with
the rig in them; the byte-surgery files carried names without dots. The error text is now traced to
the names, so the exporter column is not established by this table. Do not read it as one.

### What stands on its own evidence

**A no-op round trip is not free.** The `base.001` round trip - Blender in and straight back out,
with nothing changed - added 960 vertices and 50 KB. So: do not put a production model through
Blender for a change that can be made surgically. That rule is about bytes, not about loading.

Two corollaries from the same night still hold:

1. **A harness pass is not a build pass.** The dev and production container loaders differ, and
   the difference is exactly where this class of fault lives.
2. **One boot is not a result.** A single clean boot on a file that fails two of three times reads
   as green; the number that means anything is the rate over two or three boots, one variable at a
   time.

And the corollary this fault added:

3. **A model that loads is not a model that renders.** The load callback can throw after the model
   is already in the scene, which leaves the primitive stand-in on top of a body nobody can see.
   The only proof a creature is itself is a frame of it, at 480x270, in the built game.

## Creatures: what loads them, and what a creature frame is measuring

Two instruments were burned in one night on a creature that was never there. Both faults are in
the harness, not the game.

### The loader is keyed on the player entity, and driven by update

`MonsterDirector.loadNearby()` reads `this.player.getPosition()` - the player entity, not the
camera - and runs only inside `update(dt)`. A creature loads when the player is inside its
territory or within 26 m of it. So a harness that aims the camera and never moves the player, or
that renders frames without stepping the simulation, will never load a nearby creature no matter
how long it waits. `scripts/shot-rows.mjs` sets the player position and then the camera; a
`capture.hold`-only harness does not, and both have been used in the same night.

### Load is not instant, and the wait has to be measured in the engine

Measured at b8db3c5, zombie, player at the garage door pose 9.5 m away:
`[monsters] zombie load cost: queued-to-ready 9533 ms, instantiate 2, material 1, fit 0, anim 1`.
Nine and a half seconds of wall clock to fetch and parse 1.29 MB, before any animation. A wait that
ends before that shows the primitive stand-in and nothing else - which is indistinguishable, in a
graph, from a creature that failed to load. When a creature is missing, read
`monsters.models.failed` and the console, and give the load its measured time.

There is no per-creature path that skips a load. All six director creatures come from one
`createEntities(true)` and one `load()`. The zombie is the slowest to ready and the only one with
several scene roots; he loads and grounds like the rest.

### The primitive meshes are batched at build time

The greybox stand-ins do not follow their entity. Disabling or moving `Monster_zombie` while he is
still a primitive changes a frame by 0.0 luma across all 129,600 pixels, because the primitive was
merged into a batch at build time. Any hide-test or move-test run on a creature before its model
loads is measuring nothing at all.

## The capture size is the phone's size, and it was never chosen

Every capture script shot at 480x270 for two days. That number was never a decision: it was the first
viewport typed into a probe and then copied into 43 of them. It matters because the game does not render
at device resolution either, so the frames were smaller than the thing they were judging.

The game's render size, traced through the tree: `Game.ts:126` sets `pc.RESOLUTION_AUTO`, which sizes the
canvas backing store to the canvas's CSS size times PlayCanvas's `maxPixelRatio`, and that defaults to 1
(engine: `Math.min(1, window.devicePixelRatio)`). Nothing in `src` raises it. `RenderQuality.ts:377` then
sets `frame.rendering.renderTargetScale` from the tier (1.0 high, 0.9 balanced, 0.8 low), and a phone
starts on balanced (`RenderQuality.ts:153`).

His panel is 1080x2400 at about DPR 2.75, so landscape CSS is 873x393 and that is the canvas; balanced
draws the scene at about 785x354 and the compositor upscales to 2400x1080. That is a third of the panel's
linear resolution, and 11% of its pixels.

So the harness now shoots at 873x393 (`scripts/lib/viewport.mjs` holds the number and this derivation).
Frames shot at 480x270 were 62% of the width he sees, which is why texture judgements made on them were
harsher than reality and not flattered. The portrait probes that still say 320x480 are portrait
emulations with framing arithmetic tied to that size; they are not phone-size captures and have not been
moved.

## A gate with no input must not report a verdict

check:placement and check:props both serve `dist-harness/index.html`. A `npm run build:harness` that is
killed before vite writes the directory leaves that file absent, and both gates then exit 1 with ENOENT
on it - the same exit code as a real geometry fault, and the only thing that separates them is one line
of stderr. A gate that reports failure when its input is missing is a gate that will one day be believed.

Both now check for the file before they start and print `MISSING: <path> is not there - run npm run
build:harness first.` plus `[gate] MISSING input, no verdict`, then exit 3. 0 is a pass, 1 is a fault,
3 is no verdict; nothing can mistake one for another.

The same rule applies to the capture size. check:placement and check:props ask whether a box touches a
ceiling or a wall, which is not judged by eye, so they stay at 480x270 (`GATE_VIEWPORT`) and stay inside
one command's budget. Anything a person looks at uses `CAPTURE_VIEWPORT`, 873x393. A gate that only just
fits its budget fails intermittently the next time anything gets slower, and an intermittent geometry
gate is worse than no gate.

## A delivered model file is checked against the CURRENT tree md5, not its ancestor

The survivor is the most-seen object in the game and its md5 is a value a later lane can silently undo.
It has already happened twice in one morning: two model files arrived built on pre-rename ancestors, and
the only thing that caught them was byte surgery done by hand after the fact.

So the rule, and it is a rule rather than a note: before a delivered model file is applied, hash the file
in the tree. If the delivered file's ancestor is not that hash, it goes back to the lane. It does not go
through surgery here, and it does not get three-way merged - a model whose ancestry is not the current
tree is a model nobody can describe.

Current bases, taken at the head named beside them:

  public/models/nf_survivor_arberry.glb  c8db6553acc17ced974491eeb8d348ce  3,580,116 B  (fe0588c, hair final)
  replaced 2fbc27eefff13dc89806e368d61e85f7  2,891,756 B  (the pre-hair survivor)

The hair build is a straight file replacement, not a patch: nodes and skin byte-identical to its
ancestor, 13 materials with none added, the 56-joint skin and all 13 animations unchanged. Changed: the
hair primitive's vertex positions, recomputed normals, COLOR_0 removed, and a second primitive on the
hair mesh (the scalp shell, 496 verts, 792 tris). Hair_gen roughness stays 0.72.

## Do not run two SwiftShader gates in parallel

Measured control, 26 Dec: check:placement and check:props run one after another finished in 55.9 s and
53.5 s, exit 0 both. The same two launched together never finished inside 115 s and were killed twice.
Two software-rendered browsers contend for the same cores, and each takes roughly twice as long, so a
parallel run looks like a hang. One gate per command, alone.

## Every frame this project has captured was rasterised on a CPU

Chrome in this box runs SwiftShader. There is no GPU here, so every screenshot, every luma reading,
every "the room reads as a room" judgement in these notes was made on a software rasteriser.

What that makes VALID: geometry, lighting, materials and post-processing are deterministic shader
maths - the same arithmetic runs on SwiftShader and on an Adreno, and it is what every visual decision
in this project has actually been made on. A frame shot here shows what the game draws.

What that makes INVALID: anything about speed. A frame here costs 1300 ms at 400x225 and 8466 ms at
800x450, and those are a CPU rasteriser's numbers, two orders of magnitude from a phone. The ratio
between them is a property of SwiftShader's tile loop, not of a mobile GPU's fill rate.

The rule: no lane quotes a frame time or an fps from this box as if it described his phone. If a
number is needed about performance, it comes from the device or it is labelled a judgement.

## The render cap is 1.5, and it is a judgement

`Game.ts` sets `app.graphicsDevice.maxPixelRatio = Math.min(window.devicePixelRatio, 1.5)`. Before it,
PlayCanvas's default of `min(1, devicePixelRatio)` pinned the canvas to one pixel per CSS pixel, so a
DPR-2 device drew 25% of its panel and his DPR 2.75 phone drew 11%.

The number is not measured. The only frame-time curve available came off SwiftShader and cannot price
fill on a real GPU, so 1.5 was chosen as a cap that cannot hurt him rather than one that looks best in
a screenshot: 0.77 M pixels a frame against 1.37 M at 2, on an Adreno 610 driving 2400x1080. One cap,
no adaptivity - an adaptive ratio that drops during a chase is a stutter at the moment the player needs
a stable frame. His play is the measurement; if it stutters, the number goes down.

## Visual rows decided before e0758db were judged at 786x354

26 Dec. Until e0758db the game rendered at 786x354 on a phone and upscaled to the panel. From
e0758db the scene target is 1178x530 at a DPR-2 device, three times the pixels. Every visual judgement
made before that head - a soft edge accepted, a small feature called invisible, a texture called fine -
was made at two thirds of the resolution the player now sees.

Nothing is being re-opened wholesale for this. The rule is: a row decided before e0758db is re-judged
the next time its room or model is touched for another reason, at the new size, rather than inherited.
A row that survives the extra pixels stays; a row that was only true because the pixels were not there
does not.

## Colour, roughness and specular: what a material property means here

Three facts that are cheap to write down and expensive to rediscover. Anyone who reads a
`StandardMaterial` property out of the running scene and compares it to the number in the glb
will "find" a gamma bug that is not there, and anyone who reads `gloss` as roughness will
"find" an inversion that is not there either. Both were found and killed in one afternoon.

1. **`baseColorFactor` is linear on the wire, and `material.diffuse` is sRGB in memory.**
   The engine's glTF importer does `material.diffuse.set(r, g, b).gamma()`, and its exporter does
   `baseColor.clone().linear()` to write the factor back. So a factor of 0.0176 in the file is
   0.1412 on the material, and that is correct: the shader decodes it again when it shades.
   Measured example: Hair_gen, authored 0.0176/0.0103/0.0070, reads 0.1412/0.1020/0.0784 live.
   Do not "correct" it - doing so darkens every untextured surface in the game by up to eight times.

2. **`gloss` holds roughness, and `glossInvert` is what makes that correct.** The importer sets
   `material.gloss = pbrData.roughnessFactor` and `material.glossInvert = true`. The shader chunk
   `getGlossiness()` starts at 1.0, multiplies by `material_gloss`, and then, under
   `STD_GLOSS_INVERT`, does `dGlossiness = 1.0 - dGlossiness`. An authored roughness of 0.72
   therefore shades at glossiness 0.28, which is the roughness the file asked for. Not an inversion.

3. **The importer sets `material.specular` to white on every glTF material.** A surface with no
   specular extension therefore gets a full white specular term. Where a surface reads as a broad
   grey wash rather than a highlight - dark hair in a corridor is the measured case - that default is
   the first thing to look at, and overriding it per material is a deliberate art choice rather than
   a correction.

A fourth, for anyone reading a creature's colour: the monster path multiplies every authored
material by `0.95 * definition.tone`, and four of the seven roster tones put that multiplier above
1.0 (presence 1.282, patient 1.235, zombie 1.330, warden 1.615). Above white the albedo map clips
and the surface flattens, so a creature that reads as a slab may be reading that way because of the
tone, not because of its texture.

## A corrupt object can be HEAD's own tree, and git will not tell you

26 Dec. A failed `git add` left a corrupt loose object. The object git named was HEAD's tree itself, which
means the commit existed and had been pushed, `git log` worked, `git status` reported a clean tree - and
`git add` of the file I was trying to commit failed with an inflate error that scrolled past. The result:
a working-tree change that source control did not have, and a build that read it. That is the silent
divergence this file exists to catch, produced by git rather than by a lane.

The second half is the part that makes it worse: deleting the objects git calls corrupt can delete HEAD's
tree. It did here, and then `git log` still worked while `git show` said "bad tree object HEAD".

What to do, in this order:
1. `git fsck --connectivity-only` to characterise, and read what it names before touching anything.
2. Restore from a fresh clone rather than deleting: clone the remote head into /tmp (depth 1, 14 s here),
   then copy the clone's `.git/objects/pack/*` into the damaged repo's pack directory. That restored the
   missing tree with no history risk.
3. Then confirm, in one line each: `git cat-file -p HEAD^{tree}` succeeds, `git fsck` reports no corrupt or
   missing objects, `git status` is clean, and HEAD equals the remote head.

A build from a tree git cannot read is not evidence of what shipped.

## The FAST readback path returns a black buffer

26 Dec. Every byte of a 480x270 `gl.readPixels` through the harness's FAST path is zero, proved with a
positive control: move the camera and the FAST path still reads zero. So any FAST frame this project has
produced is a black image, and no FAST frame is evidence.

This is the most dangerous shape of instrument fault, because a black frame does not read as black. It
reads as "the room is very dark" or "the subject is not in frame" - both plausible findings in a horror
game - so it produces answers that look like answers. Every row in the environment table is a CDP surface
capture, not FAST, so the table stands. Any judgement ever made from a FAST frame is void.

(The same investigation disproved the bind-pose caveat that was nearly written here: with the camera held
still, two frames two seconds apart differ on 2.4% of pixels, all inside the creature's projected rect -
legs together and arms in on one, a stride with the arm swung out on the other. Animation is live in a
frozen capture, and the legibility verdicts were made against a live pose.)

So before believing a frame, check its mtime. A capture that fails silently leaves the previous frame
at that path, and a stale frame is indistinguishable from a new one - which is how three runs compared
the same 11:03 PNG and nearly reported a creature as missing after a change that had never touched it.

### Correction, 26 Dec: a hide test on a loaded creature does work

The section above says the placeholder primitives are batched at build time and do not follow their
entity, on the strength of a hide test and a move test that each changed a frame by 0.0 luma, byte
identical. That is the signature of the black readback path, and the rule does not survive a
measurement: with the nurse's model loaded, at the station ward door pose, moving `Monster_nurse` 60 m
up changes 4,376 of 129,600 pixels (3.4%, max 28 levels) and every changed pixel sits inside her own
rect, x 349-417. The primitive follows the entity. A 0.0 result from a hide test is either a black
frame or a creature that was never in the frame; it is not evidence that the primitive is batched.
Keep the tests, and check the frame's mtime first.

A live dump at 91f94a3 settles the same question from the other side: of 24 creature render entities
in the tree, every one has `batchGroupId` -1, and the two static groups hold 848 shell entities and 30
dressing props, none of them a creature and none carrying a colour stream.

## Creature tone multiplier: measured, and it does not affect the picture

The monster tone in `MonsterModelSystem.applyMaterial` is `0.95 * definition.tone`, which puts four of
seven creatures above white in sRGB: presence 1.282, patient 1.235, zombie 1.330, warden 1.615. The
theory was that above white the albedo map clips and the surface flattens, and that clamping the
multiplier to 1.0 would restore the map's variation.

It does not. Measured on the warden at commit e0758db, camera 2.60 m from `warden_primitive`, +1.30
height, 2 deg down, torch on, one page load, warm-up shot first (the model node does not exist until
the player is within 26 m and the parse has run):

| arm | materials | frame | mean/255 | sd | share under 15 |
| as-is 1.615 | 7 @ 1.615 | gs-asis.png | 29.6 | 20.6 | 21.8% |
| clamped to 1.0 | 7 @ 1.000, emissive 0 | gy-clamp1.png | 29.8 | 20.6 | 21.4% |
| clamped + emissive 0.07 | 7 @ 1.000, emissive 0.070 | gy-clamp1emi.png | 37.0 | 30.2 | 20.0% |

The first two rows are a fair comparison: same camera, same room, warden in the same place. Mean moves
+0.2, standard deviation moves 0.0, share under 15 moves -0.4 points. At 4x the head crops are
indistinguishable. **The tone multiplier is not what drives the creature's appearance.** No tone change
goes in, and every creature row measured at the current tones stands as measured.

**The third arm is invalid and the emissive question is unmeasured.** The warden walks: he moved from
x 9.56 to x 7.55 between the second and third shots, and the camera, which was anchored to him, followed
him into a doorway. Its mean 37.0 and sd 30.2 are the new viewpoint, not the emissive. Answering it
needs a camera at an absolute world position rather than one anchored to a walking creature.

Method note for whoever repeats this: the clamp must rebuild each material colour with
`m.diffuse.constructor`; `pc` is not exposed on the debug handle, so `new pc.Color(...)` throws and the
whole setup silently aborts, producing a frame identical to the unclamped one.

## A mesh instance's visibility flag does not tell you whether anything draws

26 Dec. A probe found 38 body nodes across two hierarchies all reporting `visible`, and nearly filed "the
player is drawn twice". The reading was wrong: `meshInstance.visible` is the per-instance flag and stays
true when the entity that owns the instance is disabled. The code settles it - PlayerRig hides the greybox
primitives with `part.enabled = false` on GLB load, and is deliberately loud when the GLB fails so a
greybox survivor cannot pass for a working build. One body, one shadow.

The rule: a visibility flag on a mesh instance does not tell you whether anything draws; test the entity's
enabled state.

This is the fifth instrument fault of the day and the same shape as the other four: the instrument
answered a slightly different question than the one asked, and the answer looked like an answer. The
others: a capture that did not contain its subject; a dump taken outside the 26 m load radius; a black
readback read as darkness; a census that counted meshes while claiming to count creatures.

### A census that looks for mesh names only sees the rigs it knows (26 Dec)

The harness found creatures by looking for meshes named `Human.*`. Six of the seven are on that rig:
stalker (`Human.male_casualsuit01`, `Human.short04`), crawler (`Human.male_casualsuit05`), presence
(`Human.female_elegantsuit01`, `Human.long01`), nurse (`Human.female_casualsuit02`), patient
(`Human.short01`, `gown`), warden (`Human.male_worksuit01`) - each with `Human.001` and `Human.shoes05`.

The zombie is not. `zombie.glb` holds 73 nodes in 8 roots named `Zombie_Reference`, `Zombie_Hips`,
`Zombie_LeftLeg` ... and `sborka_pod_uv_sdelannaya_*`, with zero `Human.*` nodes. It is also the only
creature that is not a MakeHuman/MPFB2 body: `public/models/licences/register-r4.csv` records it as
owner-supplied, author unnamed, no source URL, and the glb carries no author or licence string - only
`"generator": "glTF-Transform v4.5.1"`.

So the census reported the garage EMPTY three times while the zombie was loaded, enabled and standing
at his roster spawn (-9, -3.2, -23.9), and that row came within one step of being written as "no
creature here".

Blast radius, stated plainly: one instrument was blind in one room. The table is not in doubt - every
other row was shot with a census that could see its creature, and the garage row was re-shot from the
zombie's proven spawn. "One instrument was blind in one room" and "the table is unreliable" are
different statements, and only the first is true.

Find a creature by identity instead: the entity is `Monster_<id>`, whether it is drawn is whether that
entity has enabled render descendants, and where it stands is that entity's own position. That works
for any rig. Two traps in the fix: this PlayCanvas build has no `getWorldPosition` on GraphNode, and
`GraphNode.forEach` already visits every descendant, so recursing inside the callback lists each
creature once per ancestor.

### The room table as of 26 Dec: today's rows are the table

Station ward and garage reproduce to the decimal (24.3/42.8 and 16.7/45.0; 25.1/15.0 and 22.8/16.4).
Laundry's mean reproduces (22.1 and 18.0 then, 21.9 and 17.9 now) but its dark share does not (39.7%
and 40.6% then, 29.5% and 30.4% now) because the pose changed, so the old dark share is unreproduced
rather than deleted. The patient row does not reproduce at all (24.8/29.8 and 19.7/31.8 then;
32.8/16.3 and 29.7/18.3 now) and is superseded by the row that carries a rect. Superseded rows stay
in the file, marked superseded: a row that was replaced is information, a row that vanished is not.

### The corridor torch-on row is unfinished because one creature is untextured

The presence's suit, hair and shoes have no diffuse map bound and her glb carries two images, so there
is nothing to bind; the fix is authoring maps, which is asset work. The row is parked behind the
creature preload and the stalker, and its state is unfinished, not forgotten.

## The zombie has no measured audible distance, and nobody should assume otherwise

The audio lane's level tables cover six creatures: crawler, stalker, nurse, patient, warden and
presence. The zombie is the seventh body in the roster and has never been in one of them, so there
is no measured audible distance for him at any distance, through a wall or open. That is a gap in
the measurement, not a fault in the build: his voice exists and his footsteps fire.

Recorded here for one reason - so that "the garage was measured" is never assumed from the six
rows that were. If a level question ever turns on the zombie's loudness, the measurement has to be
taken before the answer means anything.

His footstep cadence was wrong and is now fixed in the roster: `footfallInterval` 1.1 s against a
3.083 s walk cycle in play, which fired his sound 2.8 times per stride. He is the only creature
whose `clipSpeedReference` (1.0) is not his `patrolSpeed` (0.8), which is how the gap appeared -
the interval had been set once and never checked against his own clip. The clip length (2.467 s at
authored speed) is the audio lane's measurement; the two roster numbers are in the file.

## Two instrument rules from a day of failed capture runs

**A pkill pattern can match the shell that issues it.** `pkill -9 -f "[v]ite preview"` killed the
shell running the capture command, because that shell's own command line contained the literal text
the pattern matches. The bracket trick protects the pkill process from matching itself; it does
nothing for the parent, whose argv holds the whole script. Build the pattern from a variable
(`V=$(printf 'vit%s' 'e preview')`) so the literal never appears in the calling command line. A run
that dies instantly with no output and exit -1 is this, not the harness.

**Reap before you measure.** A killed run leaves chrome children unreaped (PPID 1, state defunct),
and they keep the machine loaded after the process that made them is gone, so the next run measures
the last run's mess. Check `uptime` and the load average before blaming the build: a page load that
went 77 s at 14:00 and 106 s at 19:26 on the same tree is the box degrading, not the code. On this
2 GB box a load average above about 10 with kswapd0 busy means swap thrashing, and a 480x270 frame
will not finish inside a 118 s command window however warm the cache is.

### Name a frame after what it is, and after the run that made it

26 Dec, and the example is the person who wrote the mtime rule above. A 1.8 m close-up of the presence
was shot, inspected and cropped, and then a later run in the same session wrote its own frame to the
same path (`row-corridor-on.png`) and the close-up was gone. The crops survived only because they had
been saved under another name. The mtime rule catches a frame that did not update; it does not catch a
frame that updated over something still needed.

So a captured frame's filename carries what it is and which run made it, and a run never writes to a
name that a previous run's evidence already occupies. A rule written by the person best placed to
follow it slipped inside four hours, which is the argument for a mechanism rather than a habit.

### The CDP capture path can hang; read the canvas in the app's own postrender hook

26 Dec, on a box at load average 0.00 with 1.7 GB free: `Page.captureScreenshot` - the CDP surface
capture behind every row of the environment table - stopped returning. It hung past 40 s a frame where
it had taken 10-13 s that morning, and two runs were killed on it. It is not the game: the app's frame
counter advanced and the scene was rendering.

Working path: from inside the page, read `document.querySelector("canvas").toDataURL("image/png")` in a
handler on the app's `postrender` event and write the PNG from the page. 18-23 s a frame, reliable, no
compositor round trip. It lives in `scripts/pairs.mjs` behind `CANVAS_SHOT=1`.

If a capture times out, check the box before concluding the game is broken - and note that slow is not
the same as loaded: this box was running at twice its morning cost with a load average of 0.00, while a
different box that could not produce a frame at all was thrashing at load 12.

### 480x270 cannot hold three HUD bands; that is the camera, not the HUD

26 Dec. The harness capture size is 480x270. Once the threat warning, the interaction card and the
dhikr line became one flex column - so they can never share a band - the column is 125 px tall and the
grid's rows total 310 px in a 270 px window. The voice line then reads past the bottom edge, at
102-112% of frame height, in any frame shot at that size.

It is not a HUD fault and there is nothing to chase: no phone is 480 px wide in landscape. The same
layout at 640x360 with a coarse pointer holds with nothing clipped - warning above, card at 75.8-85.1%,
voice line at 89.5-96.7% - and that is the size that describes a player. So do not shrink gaps or
padding to fit the capture size; shoot the frame at a phone landscape size instead, and read the
480x270 frame as evidence about everything except the bottom band.

### A projected rect proves the subject is in front of the camera, not that it is visible

27 Dec, and this one explains a class of bad frame rather than a single one. The presence was pinned at
(0, 0, -13) and the camera set to (1.0, 1.6, -10.0), yaw 0, pitch -3. The harness reported her projected
centre [173,170] at 118 px, VALID - in frame, comfortably over the 15 px floor. The frame at that point
is the inside of a wall, with her behind it.

The camera was not the problem, and that was measured rather than assumed: the scene has exactly two
camera objects, `nf.camera.camera` and `systems.camera[0]` (ThirdPersonCamera), both project her to the
same point at the same depth (2.83 m), the camera entity sits at (1.0, 1.6, -10.0) with the player at
(1.0, 0, -10.0). The pose was inside the ward door recess. The projection was arithmetically correct and
the picture was still worthless.

So a rect is a projection test. It says the subject is in front of the camera and large enough; it says
nothing about occlusion. A row whose rect is VALID and whose frame does not show the subject is VOID,
not passed, and the frame is the evidence - not the rect.

An automatic occlusion test is NOT available through the physics system: `rigidbody.raycastFirst` from
the camera to the subject returns no hit at all, at the very pose where the frame is unambiguously the
inside of a wall, so the level's colliders are not visible to that query. The shape of a check that
would work, not built: read the depth buffer at the subject's centre pixel and compare it against the
subject's own distance, with a positive control (an unobstructed pose and an obstructed one) proving the
read can tell them apart. Until that exists, look at the frame.

### The postrender hook cannot see the HUD, and the hang was the box

27 Dec. The postrender/canvas path above is the right instrument for a scene row and the wrong one for a
HUD row, and the distinction is not obvious until it wastes a window: the HUD is DOM, laid out over the
canvas and outside it, so `canvas.toDataURL` returns the corridor with no HUD on it at all. Two frames
from the same boot prove it - the canvas read is a clean 640x360 render of the corridor and nothing else,
the page screenshot of the same moment carries the chapter card, the interaction card and the dhikr line.

So: scene evidence, canvas read. HUD evidence, page screenshot.

And the correction that matters for the next diagnosis: a page screenshot that hangs is the box, not the
path. `Page.captureScreenshot` hung past 40 s on the night of 26 Dec and returned in 29.1 s the next
morning on a fresh box at load 0.31, same code, same viewport, same call. The night's note that the
postrender hook had closed the page was wrong in the direction that makes the tool look broken - the page
died under the screenshot, not under the hook.

### What you built is not what you think you built until something renders it

27 Dec, the same lesson as the rect rule above in a different material. The laundry's linen chute was
built with its dark mouth 4 cm inside the wall. The wall is a solid box, so the mouth was swallowed
whole and the frame rendered as a pale panel with a border around it - it read as a notice board, and
nothing in the source said so. Moving the mouth 5 cm proud of the inner face fixed it in one move. A
recess in a box wall is not a recess; it is a hole in a box you cannot see into.

Both cases have the same tell: the geometry or the arithmetic was right and the picture disagreed, and
the picture was the evidence. Build it, then look at what it built.

### A timed UI element on this box is timed in simulated seconds, not wall seconds

27 Dec. PlayCanvas clamps dt to `app.maxDeltaTime`, 0.1 s, before the game's update sees it. So a
`CARD_SECONDS = 7.5` chapter card is 7.5 s of the player's life at 30-60 fps where the clamp never bites,
and about 37 s of wall time on a box running at two frames a second. Measured here: the opening card was
still up 39.5 s after it appeared, which is the clamp and this box, not a card that fails to dismiss.

This is the timed equivalent of the black readback. Before concluding that a timed element never expires,
check the frame rate the timer is being fed - and if you need the real number, read the constant and the
clamp rather than the wall clock.

### The hinge does not read back what it was set to

28 Dec. `setLocalEulerAngles` on the ward door's hinge is a snap, not a lerp, so the open pose is one
frame wide and cannot be caught part-way. It also does not read back what it was given: the level sets
the hinge to -95 and reading the same hinge inside the same page returns **-85**. Set it to 0 and it
reads 0. Reproduced deliberately, setting and reading in one call, so it is the property and not a
stale pose.

What this means for probes: the open pose reads -85 in every series and the closed pose reads 0, and
**no probe may treat -85 as "partly open"**. Read the door as a binary - 0 or not 0 - and if a number
between the two ever appears, it is a reading to investigate rather than a door caught mid-swing.

### A teleported player is not a player

28 Dec. The fighter was reported as standing still with the player behind the car: 0.09 m in eight
seconds, forced into hunt, against 2.2 m in one and a half seconds with a clear line. It was an
instrument fault, and a bad one, because it was reported as a gameplay hole and put at the top of a
lane before anyone asked whether the player could stand there.

The position was (-8.0, -21.0), the pocket between the car's north face and the ramp's first step.
A flood fill of the garage floor at 0.1 m for a 0.34 m body, from the garage door, reaches 6,015
cells and that pocket is not one of them: the slot is 0.84 m wide and the two columns at its ends
close it to 0.1 m and 0.3 m. Nothing that walks can get in, so nothing the fighter does there is a
fault.

The honest test is the same series at a reachable position with the same blocked line, (-6.0, -22.0):
the creature closes 3.55 m to 1.92 m and scares, on the tree without any fix at all.

Third case, 29 Dec: the warden was reported as unable to approach - 10.4,-45.20 to 10.4,-45.14 in
four seconds of hunt - from a player at (10.4, -39.2). The control room is z -48.8..-41.5, so that
player stood two metres north of the room's own wall. On a flood-filled cell inside the room he
closes 5.87 -> 1.99 m in three seconds and scares, with a clear line AND with the desk
(7.6..11.2 x, -44.8..-43.6 z) across the line: 7.67 m and 6.78 m travelled respectively. The
steering was never broken. Every one of the three cases in this entry was a player standing
somewhere no player can stand.

**Before a position is used in a probe, flood-fill the floor from where the player enters and check
that the cell is in the reachable set.** A player set down by `setPosition` stands wherever the probe
puts him; the game's own player can only stand where he can walk.

### Reading a flag back proves the flag, not the pixels

28 Dec. A door leaf was ruled out as the object filling a doorway by hiding its batch and watching the
slab survive the frame. The hide was checked the careful way - the batch entity's `enabled` read back
`[true, true]` before, `[false, false]` while hidden, `[true, true]` after - and the conclusion was
still wrong: these are **batch groups**, and disabling the node does not remove its mesh instances
from the batch, so the leaf kept rendering with its node switched off.

The identity was settled in one call by `pc.Picker` - `new pc.Picker(app, 640, 360)`, `prepare(camera,
app.scene)`, `getSelection(x, y, w, h)` - which named `Arch_doorLeaf` at the exact pixels and needs no
frames at all.

**A visibility test has to change the pixels. A flag that says "hidden" is a fact about the flag.**

### A DOM read is not evidence of pixels, and a screenshot is not evidence of DOM state

28 Dec. A capture was posed on a wall with the opening card stepped away: `document.body.innerText`
read at the moment of the capture said the card was gone, and the frame came back with the card
squarely over the thing being measured. Both readings were taken at the same pose, seconds apart, and
they disagreed about the most visible object in the scene.

The rule is the same one that cost the afternoon on the batch flag, one layer up: **the DOM tells you
what the DOM thinks, the frame tells you what was drawn, and neither is evidence about the other.** A
capture that matters has to be checked in the pixels it produced - and a state read that matters has to
be checked against the pixels too. When the two disagree, that disagreement is the finding, not an
inconvenience to be explained away.

Practical: before any capture used as evidence, take one throwaway frame first and look at it, then
pose and shoot. The throwaway is what catches the card, the overlay, the loading line and the stale
HUD that a state read will happily report as absent.

## Six instrument faults from one night of corridor work

Each of these produced a confident wrong answer, and each is cheap to avoid once it is named.

**1. A frame that does not say what drew it.** Every frame this project shot for weeks was taken
without recording the tier, and the renderer's own frame-budget guard drops the tier to `low` within
seconds in software rendering. So every frame was a low frame, and settings quoted from them were
settings the frame never used. Two builds that differed only in a balanced-tier value produced
byte-identical images, which read as "the change is invisible" and meant "the change never ran".
Every capture line now prints `{"tier","css","canvas","dpr"}`. A frame that cannot say what drew it is
not evidence about anything.

**2. `undefined` against a bitmask is a confident zero.** `meshInstance.shaderDefs` is not a public
property in this engine build; it returns `null`, and `null & SHADERDEF_VCOLOR` is `0`. That read was
reported as "the vertex-colour define is off" and it was wrong - the real field is the private
`_shaderDefs` and the bit was set. Check that the field you are reading exists before you trust its
value.

**3. A darkening probe cannot work on a dark surface.** The same vertex-colour term was tested by
writing 0.06 against 1.0 into it, on a floor that was already near black: both branches produced
near-black pixels, nine pixels changed, and the null result was read as "the term does not render".
Re-run as a brightening probe, 6.0 against 0.2, the same term changed 61,654 pixels. Probe a dark
surface by making it brighter, never darker.

**4. A failed run leaves the last frame in place.** A probe run died on a refused connection and the
copy step picked up the previous run's PNG; it read as "no change". The run must print its own capture
line before anything is copied, and the copied file's mtime must be the run's.

**5. A name-based scene dump cannot see batched geometry.** `piece()` takes a name and discards it,
baking each piece into a per-material bucket, so a dump by name finds nothing and the geometry is
there by design. An empty name dump means "not named", never "not built".

**6. A patch cut from a stale base re-applies finished work.** A floor patch cut from a base that
predated a door-hardware commit carried that commit's hunk again as if it were new: it would have
installed a second kick plate and a second push plate at the same coordinates, and nothing would have
thrown. Base every patch on current `origin/main` and read the diff for hunks that are not yours.

## The cylinder test flags wall-mounted fixtures

A creature or checkpoint standing 12 cm proud of a wall is inside the wall's skin at a 0.34 m radius,
and a swept test reports it as "inside geometry". Checkpoints are wall-mounted buttons, and
`CheckpointSystem.save` records the player's own position rather than a fixed spawn, so a flagged
checkpoint cannot strand him. Before filing a level fault from this instrument, ask whether the thing
being tested is something that stands on the floor or something bolted to a wall.

### Per-creature level is measured at the channel tap, never at the master tap

Measured 29 Dec at a0dc213, patient at 4 m with the ambience running: the room bed is -28.8 dBFS
broadband and the creature's cue -17.5, so past about six metres the bed is the larger signal in
the window. A master-tap measurement of one creature therefore answers a question about the room
whenever the cue is quiet, and it answers it silently: the number stays plausible and stops moving
with distance. Measure at `voices.channels.get(id).panner` instead. Nothing else in the game can
reach that tap.

### Calibrate the tap before believing a level, and know what the panner does

A steady 1 kHz tone injected into the channel gain and measured at the channel tap, patient's
panner (inverse, refDistance 5, rolloff 0.7, equal-power for the measurement), master 0.85:

| distance | measured vs 4 m | inverse law | error |
| --- | --- | --- | --- |
| 4 m | 0.00 dB | 0.00 dB | 0.00 |
| 5 m | -0.47 dB | 0.00 dB | -0.47 |
| 9 m | -3.09 dB | -3.86 dB | +0.77 |
| 12 m | -4.62 dB | -5.93 dB | +1.31 |
| 30 m | -10.98 dB | -13.06 dB | +2.08 |

The distance relationship is real and monotonic, and the panner runs 1-2 dB above the textbook
law at long range. Any per-creature measurement must be read against this curve, not against the
formula.

### A creature's footfall is four uneven beats, so a short window measures phase, not distance

Three attempts to measure the patient's falloff from a few single steps produced non-monotonic
tables - 12 m louder than 4 m, 40 m louder than 30 m - because the patient's cycle is four beats
of different weight and the spread between beats is about 3 dB, which is the same size as the
6 dB of falloff over the span being resolved. Averaging over a whole cycle did not fix it either:
the window catches one or two beats depending on where it starts. The only statistics that hold
here are one named beat repeated, or a steady tone as in the calibration above. Loudest-of-three
is not a measurement.

### The room is measured at the ambience bus; the master tap is not a room tone

Measured 29 Dec at e8feee4, corridor zone: at the ambience bus the room reads a median -29.9 dBFS
over twelve seconds with a p10-p90 spread of 4.6 dB, and the bus gain is 0.16. RoomAmbience solves
each bed to -14.1 dBFS rms at the room's own bus, about -30 at the master tap, and the solved
spread across nine rooms is 3 dB. Its own header says the master tap is dominated at idle by the
creature channels and the player's breath - muting the ambience bus moves it by 0.6 dB.

So a master-tap reading of "the room" across a run is not the room: readings of -28.8, -21.2 and
-26.7 dBFS on the same pose in three runs were the whole mix, not the bed, and the conclusion drawn
from them - that the room tone drifts 14 dB - was withdrawn. Three taps, three questions: room at
the ambience bus, one creature at its channel tap, and the master tap only for what the player
actually hears as a whole.

## A push to a URL does not move a tracking ref

`refs/remotes/origin/main` is written by fetch and by pushes to the remote *name*. A push to the
credential URL - `git push "https://x-access-token:...@github.com/owner/repo.git" main` - updates
the remote and leaves the tracking ref where it was. In this clone it sat twenty commits and one
whole window behind, and `git log origin/main` would have answered a question about the past with
the confidence of a question about the present.

Two commands, two different questions, and they are not interchangeable:

- `git ls-remote origin main` answers **what is on the remote right now**. This is the one to quote
  in a report, and the one to check before telling anyone a head exists.
- `git log origin/main` answers **what I last fetched**. It is a local cache and says nothing about
  the remote until the fetch that fills it.

So after any push by URL, fetch before reading a tracking ref, and never report a head from
`git log origin/main` alone. The same trap has a second face: `git fetch origin <sha>` refusing a
commit is not evidence that the commit is missing. GitHub will not serve a reachable ancestor by id
unless `uploadpack.allowReachableSHA1InWant` is on, so an ancestor and a commit that was never
pushed fail identically. Ask for a ref and walk it.

## A viewport override is not a resize event

`page.setViewport()` in Chrome DevTools emulation changes the layout viewport and does **not**
deliver a `window` `resize` event. A capture taken after one photographs whatever size the canvas
was last given, inside the new viewport - and in an RTL document a fixed-width block sits at the
inline start, so it reads as the game rendering in a panel in the top-right corner with the rest
black.

Three lanes lost time to this in one night from three directions: a dhikr frame at 873x393 with the
scene in a corner, two byte-identical black frames from a probe that had changed the viewport, and a
ward frame at 1178x530 that filled correctly because that probe had booted at its size and never
changed it. The frames were true about the canvas and none of them showed a player-facing bug.

What to do instead: change the viewport, then dispatch `window.dispatchEvent(new Event("resize"))`
or call `app.resizeCanvas()`, then capture. Measured at 873x393: after `setViewport(640x360)` alone
the canvas is still 873x393 at x=-233; after one dispatched resize event it is 0,0 640x360 with a
640x360 drawing buffer and the corridor fills the frame.

The player-facing half was real and separate: a real rotation does fire `resize`, and neither
PlayCanvas 2.6 nor this tree was listening, so the canvas kept the old orientation's size. `Game.ts`
now listens, debounced 150 ms so a rotation's burst of events is one buffer allocation, and the first
frame asserts its own size against the viewport in case the layout settles after it.

A related default worth knowing: an untouched canvas is 300x150, the HTML default. The look lane
found one at that size in an 873x393 viewport on a fresh clone - 34% of the width with the rest
black, the same shape as the frames above.

## Two numbers in one Arabic sentence are a trap

«n من m» is the shape every counter in this game takes - the mission counter, the flash charges,
health out of 100. Each digit run is isolated with `bidiNumber()`, and in an RTL paragraph the first
item in the template is the one on the **right**. So `bidiNumber(done) + " من " + bidiNumber(total)`
reads to an Arabic reader as "done of total" and to a left-to-right eye as "total of done".

Do not settle an argument about it by reading the source, and do not settle it from a screenshot of
the running game. Render both orders in the game's own CSS and photograph them:
`node scripts/bidi-render-test.mjs` writes /downloads/bidi-test.png with (1, 7) and (7, 1) side by
side. If the picture matches the template, the template is not the bug - the values are.

## A readback that echoes what you wrote is not evidence

Three of tonight's failed frames were the same fault wearing different clothes, and the instrument
never once complained.

**`camera.getPosition()` on a parented node returns the LOCAL position.** The camera is parented to
the player rig, so `capture.read()` reports the value that was written, not the place photographed.
A frame log that says `position [0, 2.60, -24.2], angle off target 0` and a picture of the torch's
pool on the floor are both true: the number is what the code asked for, the picture is where the
camera went. Print `camera.getWorldTransform().getTranslation()` beside the value written, on one
line, and the disagreement is visible before the frame is shot.

The three cases, all tonight:

- The survivor's shoulders, twice: aimed at y 2.32 m because the player entity's origin is at HIP
  height (0.90) and 1.42 was added to it. The body's hair tops out at 1.72. Two 5-minute runs
  photographed the wall above his head with the readback reporting the aim as perfect.
- The stalker at 3 m: camera at y 2.60 with the torch on it, aimed down at a head 0.85 m below. At
  1.5 m the beam still caught him; at 3 m it landed on the floor, and the frame was a grey field
  with a white blob. The same shot at eye height (1.60) is correct and needed no other change.

**The rule, in three parts.** An entity origin is not the body's centre - measure the mesh, do not
assume the node. A setter on a parented node takes the parent's space - convert with the parent's
inverted world transform, and read the world position back afterwards. And a readback that confirms
the aim cannot confirm the target: `angle off target 0` says the camera points at the point you
named, not that the point you named is the thing you meant to photograph.

**Two lines that would have saved tonight four frames and one wrong sentence.**

A readback that agrees with the number you just wrote is not evidence of anything except that the
setter stored what you gave it: print the world position you read back beside the value you wrote,
on every probe frame, and let the pair disagree where it will.

`player.setPosition()` takes the entity origin, and on this rig the origin is at the hips (0.90),
not the feet and not the eye, so a probe that copies a creature's `y` into the player's `y` places
the body about a metre out, in the same direction every time, and the error survives every check
that only compares written against written.

**A black frame from a camera carrying no light is not a rendering fault.**

The torch is a child of the player, so a frame shot through a detached camera - `capture.hold` two
metres off the bed, nothing moved but the camera - photographs an unlit ward and comes back black.
That is the instrument answering a question nobody asked: the room is fine, the camera was simply
not carrying the light. Before reading a dark frame as "this room is broken", check which object the
light hangs from and move that object, not the camera. Three retries tonight were spent on it.

**A rule enforced in one file and not in the file that feeds it is documentation, not a gate.**

The dhikr lived in two places: `DHIKR_CYCLE` in `dhikrLines.ts` and the line list in
`voice-lines.json`. `verify-content` refused `kind: "quran"` in the first and said nothing about the
second, which carried three synthesised Quran clips that nothing played and that shipped inside the
APK anyway. Worse, the clip check demanded an `.ogg` for every entry in that list, so the gate would
have forced the offending files back in if anyone removed them. When a rule names a kind of content,
grep every file that can hold that kind before trusting the gate: the guard was correct, complete
and pointed at half the problem.

**A commit message that answers a question the tree does not answer closes it for the next reader.**

One commit said the surahs "arrive as CC0 recordings played by DhikrRecitation", listing four of
them. No recording ever landed: the directory it loads from does not exist and the fallback has been
the silent recitation all along. The message was believed for a day, by people who had no reason to
re-check a sentence that sounded like a settled fact. Describe what the tree does, not what the plan
is, and leave the plan out of the commit.

**The room is nearly empty in the phone band, and that is a property of the room, not a measurement.**

Measured at the ambience bus and put on the master's scale through the two gain stages between them:
the room's steady bed reads -35.8 dBFS broadband and -66.6 dBFS in 900-2000 Hz. Thirty-one decibels
less in the band a handset reproduces than it has overall, because the beds are rumble with almost no
mid in them. Two consequences worth carrying into any later tuning:

- A creature is not masked by the room in the phone band. Its masker there is the player's own boots
  (-58.3 walking, -50.1 running, same band, same scale), the cues, and the recitation while it plays.
  Measure against those, not against the bed.
- This is why the darkness layer's in-band peaking cut was the fix and the shelf alone was not: the
  shelf lives under 420 Hz, where the room already has all of its energy and the handset has none.

The bed wanders with the zone he is standing in - -28.6 in one run and -35.8 in another, same code -
so audibility is zone-dependent by about seven decibels, and the quietest zone is where a creature
needs the most margin. That is a design fact about the building, not noise in the instrument.

**Reading a creature at the master measures the player's breathing.**

An audibility sweep that taps the master for both the room and the creature reads the player's own
breath and the room's random events as if they were the creature: levels come back non-monotonic with
distance, and the loudest frame is often not the thing under test. Tap the creature at its own bus,
tap the room at the master, and reconcile through the bus gains that sit between them (monsters 0.8
and master 0.85, -3.35 dB; footsteps 0.6 and master 0.85, -5.8 dB). One scale, two uncontaminated
sources.
