# Environment map: parked, and why the measurements said otherwise

Status: parked 2026-12-22. **No environment map is applied on this branch** - there is no
`scene.skybox` and no `scene.envAtlas` anywhere in `src/`. The three experiments below were run on
the visual agent's branch, whose commits (`716f245`, `33423c8`) are not in this tree, so treat their
results as evidence about the technique, not as a description of what ships.

## The finding that matters

PlayCanvas binds a material's reflection and ambient source when it compiles that material's shader
variant. It gates both on `material.useSkybox` and `scene.envAtlas` at that moment, so **changing
`scene.envAtlas` or `scene.skybox` at runtime does not recompile anything**. Every "environment on
vs off" A/B that toggles the scene property inside one run is invalid: both frames are drawn with
the shader that was built while the environment was present, and they come out identical because
they are the same render twice.

That invalidates three results measured this way during the night of 2026-12-21/22:
`EnvLighting.generateAtlas` at construction, the same generator installed before the level
(commit `33423c8`), and a handmade cubemap (`716f245`). None of them was shown to be a no-op; the
test could not see one way or the other.

## The valid way to measure it

In the capture setup, after toggling the environment, force every material to rebuild its variant:

```js
const seen = new Set();
app.root.forEach((e) => {
  if (e.render && e.render.meshInstances) {
    for (const mi of e.render.meshInstances) {
      const m = mi.material;
      if (m && !seen.has(m)) { seen.add(m); m.update(); }
    }
  }
});
```

Measured that way, at the wheelchair, 390x844, pinned camera, mean RGB:

| region | environment on | off | delta |
|---|---|---|---|
| wheel disc | 41.9 / 48.7 / 53.1 | 35.1 / 42.0 / 45.8 | +6.8 |
| chair frame | 24.9 / 32.1 / 37.8 | 19.7 / 26.7 / 32.5 | +5.2 |
| wall behind | 71.5 / 82.2 / 83.0 | 68.0 / 78.7 / 79.1 | +3.5 |
| floor | 106.9 / 114.2 / 119.0 | 103.7 / 110.7 / 115.2 | +3.2 |

So the cubemap does reach the materials. It is a lift of a few units on a dark surface, not a
transformation, and nobody has judged whether that is enough to be worth keeping.

## If this is picked up

- Prefer a two-build A/B over a runtime toggle, and name both commits. A runtime toggle measured
  without forcing a material update is one render reported twice.
- Settle the frame before capturing: poll a frame counter or render-stats value until it stops
  changing, then read the numbers from that same frame. A fixed timeout catches the scene mid-load
  and reports two different scenes as a comparison.
- The float-target generator (`EnvLighting.generateAtlas`) was never shown to fail, only never shown
  to work; the handmade cubemap exists because it cannot fail silently.
- Metals are the target, not walls: a metal with nothing to reflect is black by definition, so a
  black steel frame is evidence about the environment, not about the metalness value.

## The other trap: a stale service worker is a stale build

The second way a frame lies: the app registers a service worker, and a capture taken through
a port that has served a build before can be answered by the previous bundle. The result is
not a slightly old frame, it is the previous picture pixel for pixel, so a real change looks
like a no-op.

Measured on the night this was written: the same pose, same code, fill enabled versus fill
disabled, came out byte-identical through port 5173 and correctly different on a fresh port.

The rule: navigate with a per-run query string and a port that has not served this app
before. A frame is evidence only when the commit is named **and** the port was fresh.

## The third trap: a check that measures a proxy

Three failures tonight had the same shape, and each one came back green.

- The service worker verified a URL rather than a build. Cache-first pinned whichever copy a
  player loaded first, so a correct build went on serving the body it had replaced.
- The stripped skin verified skin zero rather than every skin. Ten of eleven still carried the
  joints the stripper had just dropped, and the assertion that would have noticed read the first.
- The compressed model verified size, triangle count, joint count and `getBounds` rather than
  where the vertices land. Quantisation divides positions by 32767 and compensates in the inverse
  bind matrices, but a skinned mesh is placed by its joints and its node transform is ignored, so
  the two adjustments do not cancel. The character skinned to 549 metres while every number in
  hand read 1.996 and agreed with the build that worked.

The rule: check the thing the player will see, not a number that correlates with it. For a
skinned model that means applying the joints and the bind matrices - not reading `getBounds`,
which reports the rest pose and calls it done.

`scripts/skin-bounds.mjs` does that, and `verify:content` runs it on every GLB under
`public/models`: the skinned top and the rest-pose top have to agree within 3 cm or the build
fails. The check is cheap, it caught a deliberately broken skeleton on the first run, and nothing
else in the build would have caught the 549-metre character at all.


## The instrument faults, all eight

Eight times in a day and a night a measurement was wrong in the same way: it verified a proxy rather
than the thing itself. They are worth keeping together, because the individual accounts read like
accidents and the list reads like a pattern.

1. **A runtime toggle that never recompiles a material.** PlayCanvas binds the reflection source at
   shader-compile time, so switching the environment map at runtime changed nothing and three
   identical pairs were reported as "no effect". The valid A/B forces `material.update()`.
2. **A stale service worker.** A capture through a port that had served before was answered by the
   previous bundle, so a real change read as a no-op - pixel for pixel.
3. **A guard reading `skins[0]`.** Ten of eleven skins were broken and the assertion looked at the
   first, so the stripper's self-check passed while the model was wrong.
4. **A shot measuring through a story card.** The harness hid a fixed list of overlay ids and the
   story card was not on it, so a half-faded card in the middle of the frame was read as a blown
   highlight and a lighting fix was aimed at it.
5. **A shot measuring through a chapter card.** Hiding overlays by position misses it: the chapter
   card is a static child of a positioned wrapper and the chapter system re-shows it a couple of
   seconds after the level starts, so a one-shot hide leaves it in the frame. Two frames in one
   night measured interface as a lighting fault. It is now hidden by id until the shutter.
6. **A shot taken before the level finished building.** One frame in five came back as a bare
   greybox - no terrazzo, no kit, two floating panels - because the shutter fired while the
   architecture kit was still being constructed. The answer to "why does this frame look like a
   different game" was "wait for the kit", not "chase the lighting".

7. **A guard that read one axis of one box.** The survivor's skin check compared the top of the
   skinned model against the top of the authored model. Both were the hair, both were correct, and
   they agreed to the millimetre while 9,181 vertices of head, face and mouth were being drawn
   1.8 m in front of and below the character. One axis of one box is the same mistake as
   `skins[0]`, and it cost six hours of chasing an animation that was never wrong.

8. **A comparison whose two frames were not held the same way.** The beam's intensity decays as the
   battery drains, so two frames taken seconds apart differed by 77% of the frame, all of it the beam
   pool, and that read as a result. With the intensity pinned to the same value every frame and
   `castShadows` the only difference between the pair, the real effect is 24.8% of the frame and every
   changed pixel is darker. Same shape as the torch-off control that never turned off: two things
   compared as if they were held still while one of them was moving.

The rule: a number or a frame is evidence only when you can say what it measured. Before acting on
an implausible reading, ask what else could produce it - a stale cache, an unbound shader, the first
element of a collection, a card over the lens, a scene that had not finished loading, a battery
draining under the comparison. Most of them were caught by somebody disbelieving the reading rather
than by any check we have.

## The fault that was not a bad measurement

The faults in the list above were measurements of the wrong thing. This one was a measurement of the
right thing that disagreed with the engine, because the engine was following a rule nobody had read:

> Only the joint transforms are applied to the skinned mesh; the transform of the skinned mesh node
> MUST be ignored. - glTF 2.0, Skinned Mesh Nodes

Five of the eleven meshes in the Arberry survival body - Eyebrows, Eyeleash, Eye, Mouth1 and Body3,
which is the head, the neck and the bare arms - carried a -90 degree X rotation on their node. The
FBX exporter wrote it because the source scene had it. PlayCanvas ignores it, as the spec says, so
those 9,181 vertices were drawn in the node's local space: 1.8 m in front of the head, in every
clip, which is the pair of dark blades that crossed the corridor.

Every number we took from the file agreed with the wrong picture, because every tool we used -
gltf-transform, our own bounds helpers, the importer's height fit - applies the node transform. The
character measured 1.88 m tall and 1.12 m wide, all of it true, while the depth it was drawn at was
2.20 m instead of 0.63.

The fix is `scripts/bake-skin-frames.mjs`: bake the transform from the mesh node up to the shared
ancestor of the mesh and the skin's joints into the vertices, then clear it from the node. Bake the
node's **world** matrix and the importer's own 180 degree wrapper is folded in, and the character
comes out mirrored - which is how that mistake was caught, by rendering it, not by reasoning about
it.

For any future import, this step belongs in `scripts/import-character.mjs` **before**
`orientAndScale` measures the model, because that function measures with node transforms applied
and will otherwise report a height and a footprint the player will never see.

## Capturing a frame

Three agents lost runs to "Page.captureScreenshot never returns" tonight. It returns; the page is
not answering yet, and the call is queued behind a blocked main thread.

What works, exactly:

```js
const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage",
         "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader",
         "--autoplay-policy=no-user-gesture-required", "--mute-audio"]
});
const page = await browser.newPage();
page.setDefaultTimeout(240000);
await page.setViewport({ width: 768, height: 432, deviceScaleFactor: 1 });
await page.setCacheEnabled(false);
await page.goto(`http://localhost:PORT/?shot=${Date.now()}`, { waitUntil: "domcontentloaded" });
await sleep(55000);            // the boot blocks the main thread; wait it out on the clock
await page.evaluate(...);      // now it answers
await page.screenshot({ path: "/downloads/shots/name.png" });
```

- **It is `page.screenshot()`**, which is `Page.captureScreenshot` underneath. No canvas readback,
  no `toDataURL`.
- **The build is the harness build** (`vite build --mode harness`) served by `vite preview`. In a
  dev server the same boot took 93 s; in the production bundle it took 48 s. The dev server's
  module graph is a large part of the cost.
- **The wait is on the clock, not on a poll.** A `page.evaluate` made while the level is building
  does not fail and does not return - it queues. A harness that polls for readiness from the first
  second looks identical to a hung screenshot, which is what "never returns" was.
- **Give the shutter its own time.** The first screenshot on SwiftShader took 30 s. Do not put a
  short `timeout` around it; the whole run is two to three minutes.
- **The service worker is the other trap.** A fresh port and a `?shot=<timestamp>` query string per
  run, plus `setCacheEnabled(false)`, is what stops the previous bundle being served.
- **Do not fight the camera.** `__nightfall.followCamera` owns the camera transform every frame.
  To put the camera anywhere else, replace `followCamera.update` with a no-op first, then
  `camera.setPosition(...)` and `camera.setEulerAngles(...)`.
- **Long runs outlive a single shell call.** The whole sequence takes 2-3 minutes, so start it
  detached (`setsid nohup node scripts/shot-survivor.mjs ... &`) and read
  `/tmp/shot-survivor.log` from the next call. It logs every step with a timestamp, because a
  silent run and a hung run look the same.

## Known and failing, on purpose: `check:register`

`scripts/check-register.mjs` (`npm run check:register`) is not part of `verify:content` and does
not pass: 125 failing rows on the register as it stands at `5f3dda0`. It rejects the 14
`dressing_lowpoly` rows that are marked `removed` while still carrying a planned filename, and one
clothing row with no source URL, and it wants every row to be `in_use` or `removed` with nothing
else. It is a hygiene job, not the CI gate. The gate is `verify:content`, and that is green.

Do not discover this cold. If it is picked up, it is one commit on its own with its own test, and
it should not ride along with a build that is going somewhere.

## The head bone, which fails silently

The creatures' threat cue is two emissive spheres parented to `model.findByName("head")`
(`MonsterModelSystem.buildEyes`). That lookup is an exact, case-sensitive compare, and when it
misses the function returns an empty array without a word: the creature loads, animates, hunts and
scares, and the player never sees the eyes that say it is coming. Nothing else in the build
notices.

`scripts/head-bone.mjs` reads each creature model the roster points at, requires a node named
exactly `head`, and names the file and the head-like names it did find when it fails;
`scripts/head-bone.test.mjs` proves it refuses `mixamorig:Head`, `Head` and `skull_top` on a copy
of a real creature, and `verify:content` runs it over every creature in the roster. It is green on
the six generated bodies. It is written now because every sourced candidate measured so far is a
Mixamo rig, where the bone is `mixamorig:Head`, and a rename is the whole fix.

## The shadow-caster list, and the number that decides whether the corridor gets real shadows

`RenderQuality.collectCasters()` used to run once, in the constructor, against a hardcoded
allow-list of eight names. Two failures hid in that:

- A light that was in the scene but not in the list could never cast a shadow, whatever its
  `castShadows` said. The first diagnosis of this was that the architecture kit's lights were
  created *after* the constructor; they are not, the kit runs at `Game.ts:81` against the
  constructor at `:89`. The effect was as described, the mechanism was a name list.
- Everything the kit builds - `Corridor_Practical_*`, `WardDownlight_*` - is created with
  `castShadows: false` of its own. So even a rule that could see them would have found nothing to
  enable.

It is now a rule derived from the scene (any point or spot light that is either a named practical
or has asked for shadows itself) plus `refreshCasters()` on a slow tick, so a light added at any
point in the game's life is picked up. Verified: a point light created at runtime with
`castShadows: true` joined the list on the next tick.

**The separate bug that mattered more.** `PlayerFlashlightBeam` was built with
`castShadows: false` - a hard-coded false, not a stale list - so the player's torch had never cast
a shadow in any build and its light went through walls. In a game that is a dark corridor and one
beam, that is the game not working. It now casts a shadow at every tier except low, where the
frame budget is tight; the tier policy lives in `RenderQuality.applyShadows`, the flashlight keeps
the honest default. Verified by cycling high/balanced/low and reading the caster list each time.

**The decision waiting to be made.** Of 74 lights in the scene, 5 cast shadows: the corridor's
three ceiling lights and the two ward lights. At 390x844, five casting point lights cost 602 shadow
draw calls against 286 forward ones. So real shadows across the level is not a rendering setting,
it is roughly two shadow draw calls per forward call per casting point light, and the corridor's
own practicals are six each because they are points. Nothing was turned on. That number is here so
the decision can be made deliberately rather than discovered by someone who wonders why the
corridor reads flat.

**Fault recurrence, which is the honest thing to record about fault lists.** The chapter-card fault
- a shot measured through the story overlay the harness had not hidden - happened again on 22 Dec,
to the same agent, about three hours after it was written down here. It was caught only because a
number refused to move when it should have. Writing a fault down does not stop it happening; it
only makes it faster to recognise.

**The proof case, and the five things ruled out.** A shallow open-bottomed housing was built around
the ward fitting - four cheeks and a cap, dark material, `castShadows: true` on every piece - and at
intensity 3.0 the floor under it went 61.6 to 250.6 and the wall above the dado 26.0 to 225.6 against
a zeroed control. The housing occluded nothing, which is what led to the allow-list.

With the caster list fixed (`7bc8713`) the housing still occludes nothing, and five explanations have
been eliminated by measurement on the same camera against the same zeroed control:

- **the caster set.** The visual agent read the set back at that camera: the downlight is in it, at
  6.0 m, having displaced `WardLight_Right` at 9.8.
- **the shadow bias.** 0.05 / 0.03 as configured against 0.01 / 0.005 on every ward downlight: wall
  80.3 to 79.0, floor 104.7 to 101.2.
- **the wall thickness.** 3 cm cheeks against 8 cm: wall 80.3 to 80.3.
- **the housing volume.** 0.46 by 0.32 against 0.7 by 0.5 deep: wall 80.3 to 79.0.
- **the shadow camera's near plane.** A housing wide enough that the cheeks sit half a metre from the
  light, which is a real reflector's proportions and outside any plausible near plane: floor 104.7 to
  104.0, wall 80.3 to 80.0. Nothing.

Five explanations, five numbers, no movement - and each row is its own run, with only that one thing
changed, so they are not a sum. The largest single effect of the five is 1.3 of 255, and no run ever
combined them: a reader who adds the column is adding measurements that were never taken together.

The honest conclusion is that this build does not resolve shadow occlusion through a small housing at
all, whatever the geometry, and the ward keeps the compromise it has: a point light at 0.55, floor
61.6 to 103.0, beds by about 7, wall above the dado by 49, and a room that still needs the torch.
Anyone picking this up should start from that conclusion rather than from the theory - the theory has
been tested and it is wrong.

**What small occluders do cast under: the torch, and only the torch.** Same corridor pose, practicals
zeroed so the beam is the only light, the beam's intensity pinned to 6 every frame so battery drain
cannot masquerade as a result, and the only difference between the two frames is `castShadows` on the
beam. 24.8% of the frame changed and every changed pixel was darker with shadows on - no brighter
pixel anywhere, which is what a shadow looks like and what an exposure difference does not. The
removed light is a band across the wall where the dado rail and the door jamb cut the beam.

So the limitation is specific and worth stating that way: a small occluder casts under a spot, and
does not cast under a point light, and points are the ones we are not turning shadows on for because
six cube faces each is how the frame budget dies. Nothing in the game needs a point light to show a
doorframe's shadow; the torch will do it.

**A number written next to a list goes stale the moment the list grows.** This section said "four
things ruled out" over five rows, and "changes the wall by 2 of 255" over rows that do not sum to 2.
Both were caught by someone else reading the table and not the sentence. When a list is the evidence,
count it from the list and let the prose describe the shape rather than the arithmetic.

**One caveat on the bias row, recorded because it is easy to read as a clean A/B and it is not.** The
bias run was captured from a build whose housing was still the enlarged one, because the source was
reverted without a rebuild. The 0.1-level agreement between the bias row and the volume row is that
mistake, not a controlled result. The elimination stands - bias is not the lever - but the number
came from the wrong build and says so here rather than in a commit message nobody reads.

So the fitting stays a point light at 0.55 with the housing around it for looks: the floor under it
lifts 61.6 to 103.0, the beds by about 7, and the wall above the dado by 49. 0.55 is not a final
number, and a wider housing may make it one.

## Shadow bias, and the thin things that may be casting nothing

`RenderQuality.selectCasters` configures every casting light with `shadowBias = 0.05`,
`normalOffsetBias = 0.03` and `shadowDistance = 13`. That is a five centimetre depth bias plus a
three centimetre normal offset. It exists to keep acne off large flat walls, and it is far bigger
than anything thin in this building: a housing cheek, a doorframe, a handrail, a chair leg, a bed
frame. **Anything thinner than that may be casting no shadow at all.**

Whether it actually is is unproven. The first test that would settle it is the ward downlight's
housing, on the branch that has the housing: set `shadowBias 0.01` and `normalOffsetBias 0.005` on
that one light and re-measure the wall above the dado against the zeroed control. If it comes off
80 and heads for 26, this is the answer and it is not a ward problem.

What has been measured, in the corridor with the torch as the only light, 390x844, both biases on
every casting light:

| region | 0.05 / 0.03 | 0.01 / 0.005 |
|---|---|---|
| lit floor patch, local std | 48.26 | 48.27 |
| left wall | mean 15.1, std 19.06 | mean 15.0, std 18.88 |
| right wall | mean 13.3, std 14.08 | mean 11.6, std 11.18 |
| floor near / mid | 10.6 / 96.2 | 10.6 / 96.4 |
| ceiling | mean 9.0, std 15.94 | mean 9.0, std 16.49 |

2,286 pixels of 329,160 (0.7%) change by more than 30, and roughly twice as many get darker as get
brighter - which is what restoring a missing shadow looks like - with no acne appearing anywhere
measured. A signal, not a proof. Nothing was changed in the tree; the default is untouched.

If it does hold, the shape of the fix is per-light, not global: 0.05 is doing a job on the
corridor's big flat surfaces where the practical is 3.3 m up, and the lights that need the smaller
value are the ones with thin geometry near them - the ward downlight and the player's torch.

## What the environment is, and what it is not: the greybox inventory

Written after the ward furnishing pass, because the frames flatter the work and this list does
not. It is the honest answer to "how finished is this building", and it belongs beside the fault
list because the two are the same kind of statement: what is real, and what only looks real.

What is built and reads as itself: the corridor shell, its ceiling field, fittings and services;
six ward cells with ceilings, one fixture each, two beds, side rails, a bedside cabinet, a chair,
a drip stand with a bag, a gas panel and call button at each bed head, a chart board on each foot
rail, a notice board, a clock and a sanitiser bracket on the divider wall, and a bay curtain rail
with one bunched curtain; one patient in one bed, under a sheet, with a head on the pillow, oxygen
tubing from the gas panel and a lead from the monitor; the records room shelving, boxes, desk and
chair; the isolation room bed and gas panel; the linen store stacks and cart. All of it is baked
kit geometry, merged per material, and none of it adds a light.

What is greybox, item by item:

- The patient is five boxes. No arms, no hands, no face, no feet, no shape under the blanket
  beyond a torso ridge and a foot lump. It reads as a person at four metres and as boxes at one.
- The curtains are flat boxes bunched at one end of a rail. There is no cloth in the building.
- No locker doors, handles, drawers or hinges on any cabinet. Every cabinet is a box with a top.
- No clinical waste bin with a lid, no sluice, no linen trolley in the wards, no wheelchair, no
  examination lamp, no overbed reading light, no oxygen mask, no ECG leads beyond the one lead.
- The isolation room has a bed, a gas panel, a chair and a bin, and nothing else.
- The linen store uses the shelf unit the level already had; it has no shelving of its own.
- The beds are geometry, not furniture: no adjustable mechanism, no brake pedals, no IV pole
  clamp, no mattress seam, no pillow crease.
- Every wall, floor and ceiling surface is a flat normal map. That is the materials agent's work
  and it is the reason these rooms still read as painted boxes no matter how much is in them.

Two observations recorded, not fixed:

- The right-hand ward door leaf swings open into the room and blocks about a third of the view
  from the corner camera. A player will walk past that. Whether it should open the other way, or
  be held open against the wall, is a decision for whoever owns the level, not for the kit.
- The first furnishing pass hung the call panels 0.13 m inside the outer wall's plaster because
  the wall is centred on `wardOuterX` and the panels were placed at `wardOuterX - 0.02`. Anything
  else hung on that wall must come off the face at `wardOuterX - wallThickness / 2`.

<<<<<<< HEAD
## Two doors, and only one of them is the linen store

Walking the ending in a harness cost twenty minutes to this, so it is written down. `lower-store-door`
is Yassin's door: opening it requires `companion.isPresent` already, because he is behind it and she is
the one who knows he is there. The linen store is `openLinenDoor`, which is what calls
`companion.rescue()` and sets `hasMet`. A harness that teleports to `lower-store-door` and presses
interact therefore gets nothing - no prompt change, no rescue - and it reads as a broken interaction
rather than as the wrong door. Open the linen store first, then walk to the exit.

The other thing this walk taught: a teleport that lands inside a pickup's own origin clears the
interaction prompt. Stand a step in front of it, not on it.
=======
## The eighth fault: a frame that is plausible and wrong

Four shots in a row on the same build, same camera, same freecam arguments. The first returned the
bed with the patient on it. The next returned a bare wall with the torch blob on it, twice, with no
error anywhere: the page logged its normal boot, the architecture reported 2723 modules and 59 draw
calls, the freecam logged the pose it applied, and the shutter wrote a PNG. The last two crashed the
harness outright.

That is worse than the crash. A crash tells you it failed. A plausible wrong frame looks exactly
like evidence, and it will be read as evidence by anyone who was not there when it was taken. The
same run had 76 chrome processes left behind by earlier shots whose bash call had timed out, and the
frames that came back wrong are the frames taken while they were accumulating: a software renderer
under memory pressure will render the scene it has, not the scene you asked for.

The rule this leaves: a frame only counts if the run that produced it also printed the numbers you
expect for the build - module count, draw calls - AND you looked at it. If the numbers are right and
the picture is wrong, believe the picture and stop, because the picture is what the player sees.
>>>>>>> 195b575 (env: the wards furnished, the patient a sheet, and the building mapped)
