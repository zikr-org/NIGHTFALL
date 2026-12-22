# How to verify a change without fooling yourself

Written after a night of faults that all had the same shape: a check that reported on something
adjacent to the thing it claimed to check.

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

### Open: six Arch_ meshes lost when the shell flush moved earlier

491a2b5 flushes the shell at install time and flushes again after the props bake. The first-frame
number is proved (0 -> 39 entities named `Arch_` at 8 s), but the 55 s parity read is not: 0309e6b
had 45, 491a2b5 has 39. The six missing are duplicate-named materials - `propWood` (2 -> 0), `glass`
(3 -> 2), `propEnamel`, `propPlastic`, `stainless` (2 -> 1 each) - so the loss is in the second copy
of a name, never in a name that appeared once.

Instrumentation added and reverted in the working tree: `[flush] first|grew|replace <name> indices=N`
inside `Kit.finalize()`. In the run that produced 39, the captured log showed both kits' first flush
and no replacement line in the slice read, so the destroy-and-recreate path is not yet proved to be
the cause. Next run: log every flush line without truncation, then fix by swapping the mesh instance
on the existing entity instead of destroying it, and make duplicate material names unique at creation
so a name-keyed flush cannot confuse a duplicate with a replacement. Parity target is 45 exactly.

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
