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


## The instrument faults, all six

Six times in one night a measurement was wrong in the same way: it verified a proxy rather than the
thing itself. They are worth keeping together, because the individual accounts read like accidents
and the list reads like a pattern.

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

The rule: a number or a frame is evidence only when you can say what it measured. Before acting on
an implausible reading, ask what else could produce it - a stale cache, an unbound shader, the first
element of a collection, a card over the lens, a scene that had not finished loading. Five of these
six were caught by somebody disbelieving the reading rather than by any check we have.

## The seventh fault was not a bad measurement

The other six were measurements of the wrong thing. This one was a measurement of the right thing
that disagreed with the engine, because the engine was following a rule nobody had read:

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

## The eighth fault: a flag that is set correctly and never read

`RenderQuality.collectCasters()` chose the lights allowed to cast a shadow from a **hard-coded list
of eight names**, once, in its constructor, and then spent a budget of three on the nearest of them.
A light whose name was not in that list never got a shadow pass, and it did not matter what
`castShadows` said on the component, because nothing read it.

The mechanism was first written down here as "the list was collected before the lights existed".
That was wrong, and the correction is the useful part: the architecture kit runs **before**
`CinematicRender`, so the ward lights were in the scene and still could not be in a list of eight
names written by hand. And every light the kit creates - `Corridor_Practical_*`, `WardDownlight_*` -
is built with `castShadows: false` of its own accord, so even a derived list would have skipped them
until that flag changed. The original diagnosis was right about the effect and wrong about why.

The proof case is the ward fitting. A shallow open-bottomed housing was built around a point light,
four cheeks and a cap, dark material, `castShadows: true` on every piece, exactly the shape a real
luminaire uses to keep its light off the wall. At intensity 3.0 the floor under the fitting measured
61.6 to 250.6 and the wall above the dado 26.0 to 225.6 against a zeroed control: the housing
occluded nothing at all. It is not a reflector, it is a box that looks like one.

This is the same shape as the other faults: **a setting that looks like it is doing something and is
not.** Fault 1 was a toggle that never recompiled, fault 3 was a guard that read the first element,
this is a flag whose only consumer was a list of names written by hand. All three read as configured
in the source and as absent in the frame.

**Fixed, in two commits.** `collectCasters` now derives the list from the scene - any point or spot
light that is one of the named practicals or has asked for shadows itself - and `refreshCasters`
rebuilds it on a slow tick and re-runs the budget when the set moves, so a light added at any point
in the game's life is picked up. Then the torch: `PlayerFlashlightBeam` had been built with
`castShadows: false` since it was written, a hard-coded false rather than a stale list, so the
player's light had gone through walls in every build. It is on at high and balanced and off at low,
where the frame budget is tight.

What the torch's shadow costs is not measured, and must not be written down as if it were: this
harness has no draw call counter and renders on SwiftShader at about a frame per second, so there is
no frame time and no draw call delta. What is known is structural - one more shadow-casting spot, one
depth pass per frame over what is inside its cone, where a point practical costs six. The figure of
602 shadow draw calls against 286 forward at 390x844 is a measurement of five casting point lights,
not of the torch.

Still open on the ward fitting: it is a point light at 0.55 with the housing around it for looks,
because the housing does not shape its light even now - the wall above the dado sits 49 above where
it started. With the caster list fixed the housing can be probed again, and the intensity can go up
while the wall comes back down.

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
