# Harness notes

What the instruments in this project have got wrong, so the next one does not repeat it. Every entry
here cost a window or produced a number that was believed.

## The one rule

**A probe that compares two cases must first assert that the two cases differ in the variable it is
varying, before it compares the thing being measured.**

A negative result is the most dangerous measurement there is, because it agrees with the hypothesis
that nothing is wrong. Two false negatives in a row on a mechanic that was actually working is how a
working feature gets "fixed" until it breaks.

Every case in this file would have been caught by that assertion:

- The warden's torch probe came back identical in both cases because the "lit" run was never lit -
  `acquire()` grants the torch without lighting it, there is no `toggle()`, and the optional call
  swallowed the difference. First `cycle()` from off is what lights it.
- The same probe then read the light component's `enabled` flag, which stays true either way, because
  `FlashlightSystem.applyBeam` toggles the **entity's** flag and leaves intensity at the preset. Both
  cases read "enabled, 1.8" and looked identical a second time.
- The presence's look probe's first version had the creature in front of the camera in the "facing
  away" case (dot 0.896) because the third-person camera looks through the player. It now refuses the
  result unless the aim is where the case needs it.

## Instruments that lied, and how

- **A camera the follow loop overwrites every frame.** A pose measured from under the floor because
  the third-person camera took the transform back. Use the capture hold.
- **A method that returns without effect.** `followCamera.addLook` only moves `yawTarget`; yaw eases
  toward it inside `ThirdPersonCamera.update`, which does not run while the capture hold owns the
  camera. Settle the look in the camera that renders, then read `camera.forward` back after a frame.
- **A service worker takeover detaching the frame.** The production build registers one; its takeover
  can detach the frame every handle was taken against. Bypass it on the CDP session
  (`Network.setBypassServiceWorker`). It does **not** fix re-boot in the same browser.
- **A check that deadlocks against its own server.** `execFileSync` blocks the event loop of the
  process that is also serving the build, so the child waits for a page that can never be served, and
  puppeteer reports it as a navigation timeout or a detached frame. Spawn the child and await it. When
  three plausible causes each fail to change the symptom, the fault is upstream of all three.
- **A page that will not boot twice.** Under SwiftShader this game cannot be booted twice in one
  browser - a second page or a second navigation times out waiting for `window.__nightfall`. One
  browser per pose, one process per pose.
- **A probe that moved the player and did not say where.** Print the position, the build and the
  variable you varied, in the same output as the result.
- **A step function that does not drive the game.** `app.tick(1/60)` advances the engine but not
  `updateGame`, so a probe built on it measured a survivor standing still and reported a 0 mm hip
  amplitude as if it were a result. It was the second zero-amplitude reading in one day from the same
  instrument, which is the pattern: **if a probe returns zero amplitude, suspect the probe first.**
  The correct handle is on the game itself - `__nightfall.step(dt, n)` calls `updateGame` directly
  (Game.ts), and `app.update(dt)` fires the component systems' `animationUpdate` first and the game's
  `update` event after it, so the animation writes the pose and the game moves the body in the order
  the real frame does. Same shape as the loading world and the disabled fitting: something that
  measures perfectly and is not measuring the thing you meant.
- **A sampler that steps the simulation between captures.** Two frames of one pose, taken with a
  `step` in between, came back 4.7 luma apart on the mean and 10 on the floor band - bigger than the
  differences the probe existed to resolve. Settle the pose once, freeze the torch
  (`flashlight.update = () => {}`), prime the shadow maps with a few full renders, then capture three
  frames back to back with nothing in between and print the spread. If the spread is not near zero,
  the run is void and the probe says so.
- **An amplitude sampled at the render rate.** This harness renders at ~0.1-0.5 fps, so a 22-second
  window yields five or six samples; a stride cycle sampled that way aliases and the min/max it
  reports is noise (369, 561, 558, 496 mm across four windows of one unchanged pose). For anything
  periodic, drive `app.update(1/60)` by hand with the engine's own frame loop cancelled
  (`cancelAnimationFrame(app.frameRequestId)`) and step the exact dt you mean.

## "Does not apply" is not "is not in the tree"

`git apply` fails on exactly the lines a patch adds when those lines are already there, so a patch
that will not apply tells you nothing about whether its work landed. On 1 Jan the building-details
patch failed on four files and read as missing work; every added code line of the commit that carried
it (a165ec0) was present - Game.ts 2 of 2, AudioEngine.ts 2 of 2, RoomAmbience.ts 5 of 5,
SoundscapeSystem.ts 100 of 100. Before reporting a patch as needed or as missing, look for its added
lines in the tree. This is the fourth instrument fault of the same shape in one day: the tool answered
a different question from the one being asked.

## HUD layout traps (found on the touch targets, 1 Jan)

- **An RTL flex row runs the other way.** The action dock is a flex row inside an RTL document, so
  the FIRST item is the rightmost one and leftmost is the last. Moving a control to the left is
  `order: 1` plus `margin-inline-start: auto`, not `order: -1`. The first attempt at the torch used
  the -1 and it stayed where it was.
- **A bare id loses to every rule above it.** `#pause-action { min-height: 48px }` did nothing
  because `#hud-controls button` sets its own min-height further up and outranks it. The button
  measured 41x30 again. Check the cascade for a more specific rule before concluding the declaration
  is wrong.
- **`env(safe-area-inset-*)` is 0 in headless Chrome**, so a harness frame can never prove the
  safe-area half of a layout. Say so when quoting one.

## The tick recipe for a live page

From the story lane, and the one that works for a page you actually want to render:

```js
await page.goto(url, { waitUntil: "domcontentloaded" });
await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 60000, polling: 300 });
await page.evaluate(() => window.__nightfall.render.setTier("low"));   // immediately
// 480x270 viewport, and sample in windows of at least 2 seconds
```

Do **not** gate on the ready line. At the low tier the clock ratio is about 0.125 s of game per
second of wall time - an upper bound for the harness, not a property of the game.

## Two measurements that belong next to the code they describe

- **The locomotion layer's bob is not additive to the clip.** The clip's own hips travel 51 mm in the
  walk, the layer adds +/-15 mm, and the composed walk measures 42 mm - so the bob partly cancels the
  clip's double bounce rather than adding weight on top of it. The composed figure is *less* than the
  clip alone. If the walk ever reads as too smooth, the lever is the layer's **phase**, not its
  amplitude.
- **`NF_IV_Stand` is one node, not three.** The patient's pole, bag and base all live in that single
  node, so a by-name lineage check on a new patient file is the node itself plus the unchanged mesh
  and material counts (9 meshes, 12 materials, 18,340 triangles, 52 joints, 8 clips). Looking for
  separate pole or bag nodes will find nothing and conclude something went missing.
- **A `pgrep`/`pkill -f` matching its own command line.** `pkill -f 'http.server 5174'` kills the shell
  that contains that string. Use `[h]ttp.server` and check the pattern against the whole script.
- **Wall clock is not game time.** Use `nf.step(1/60, n)` for fixed-dt simulation; `nf.step` does not
  advance `app.time`, so durations cannot be read from it.
- **`page.screenshot` at the phone size under SwiftShader.** At 873x393 the capture waits on a
  surface frame that never arrives: the probe frames the pose, then sits in the capture until it is
  killed. Boot at 480x270, `graphicsDevice.resizeCanvas` to the capture size, and shoot with
  `optimizeForSpeed` the way `scripts/_seven-faces.mjs` does; a CDP `Page.captureScreenshot` has the
  same wait.
- **A skinned mesh's `aabb` is already in world space.** Reading `meshInstance.aabb` through the
  node's world matrix applies the world matrix twice - the companion's box centre came out at z -59.5
  while her root stood at z -30.6, which reads as a 29 m offset and is not one. Frame off the entity
  root, and print the raw box centre beside the transformed one when the question is the box itself.
- **A gate reported through a pipe.** `npm run -s check:strings 2>&1 | tail -6; echo "exit=$?"`
  prints `tail`'s exit status, which is always 0. That reported a red gate as green on 31 Dec and
  the green was believed for an hour. Redirect to a file, read the exit code from npm itself, and
  keep the raw output: a gate result without its own exit code is a rumour.
- **`check:strings` cannot see a glyph swap.** Its comparison normalises the harvested strings, and
  the circuit-order arrow is a non-Arabic glyph, so a register row reading «→» matches an
  `index.html` reading «←». Measured 31 Dec: both forms give exit 0. The gate covers strings, not
  the direction they are drawn in.
- **`rg` over the working tree here times out.** It walks `public/models/*.glb` and the binary
  assets; a whole-tree search killed a 90 s call on 31 Dec. Use `git grep` on the tracked tree
  instead - it skips binaries and answers in a second.
- **The third screenshot in one session kills the page.** Three `TargetCloseError`s on 31 Dec, every
  one of them on the third capture of a multi-shot run, while single-shot runs completed every time.
  One screenshot per browser session, and boot a new one for the next frame.
- **A frame that is a uniform field is a result, not a render.** Measure the lit-pixel count and
  refuse to hand the frame over below a threshold. The title card, two flat brown walls and a pale
  dot were all low-information frames that looked like output.
- **Which way `check:strings` compares, settled.** It scans `index.html` and `src`, harvests the
  Arabic strings, and reports any that are NOT in the register - tree against register, never the
  other way - and `--write` regenerates the register from that same scan. Measured 31 Dec on
  2b74c5c: `--write` produced 446 strings and the register held the same 446, a zero delta, so the
  register was complete on that head. A report of ~200 unregistered strings did not reproduce here
  and most likely came from a tree with content this one does not have.
- **`check-strings --write` is a proposal, never the fix.** It regenerates the register from the
  tree, so running it to make a red gate green is the register approving itself - and one of the
  strings it would approve is scripture. The register is a human approval; a regeneration is a
  proposal that a person reads. Same rule for any `--write`/`--fix` flag on a gate that certifies
  content rather than formatting.
- **`enabledInHierarchy` does not exist in PlayCanvas 2.25.** Reading it gives `undefined`, so a
  selector that filters on it matches nothing and an A/B built that way toggles zero lights while
  still producing two different pictures. The real field is `_enabledInHierarchy` - private in the
  type definitions, which is the tell. Verified in this tree: `playcanvas.d.ts` declares only
  `private _enabledInHierarchy`, and the engine's own `enabled` getter is
  `_enabled && _enabledInHierarchy`. Print the toggle list and refuse the run if it is empty.
- **Frames are deterministic across boots, not within one.** Two separate boots at a matched pose
  gave byte-identical frames; frames 18 and 23 of the SAME session differ with nothing toggled,
  because something settles over the first frames (a torch ramp or a flicker light). A before/after
  pair must match the frame index and print it - a matched pose is not enough. "Byte-identical, so
  there is no noise floor" is true across boots and false within one.
- **A harness build in `dist/`.** `verify:content` fails with "The debug harness leaked into the
  production bundle" - correctly. The harness build writes `dist-harness/`.
- **A frame counter that has not moved.** `nf.render.frameIndex` is the renderer's own count. Pump the
  frame loop until it changes before the shutter, or you are filing a still of a canvas that has not
  drawn - and it looks exactly like a rendered frame. This is the same shape as the entry above it:
  the instrument reports something true about the wrong thing.
- **A skinned mesh's AABB is in bind space.** Auto-framing a head shot from the union of mesh AABBs
  put four shots on empty background: the patient reported 4.76 m tall for a figure that measures
  1.79 m in a wide shot, 2.7x over, because the rig's bind pose is not the pose that renders. Measure
  the silhouette in a wide frame and give the close shot its height and distance explicitly. Every
  entry in this section is the same mistake - a number taken from something that could not have
  produced that number.
- **A probe that poses a state the game also computes.** `refreshProgressHud` recomputes the active
  objective from the real progress flags, so an objective set before a wait-out loop is overwritten
  and the arrow is honestly pointing at something else - a frame that looks right and answers a
  different question. Set the state last, and print it AFTER the set as well as before. A posed state
  is not a state until you read it back at the shutter.

## Guards, and how to test them

A guard is proved by making it fail, not by reading it.

- `check:strings` treats a file as player-facing if it writes to the document (`textContent`,
  `innerText`, `innerHTML`, `insertAdjacentHTML`, `aria-label`, `title`, `alt`, `placeholder`). It
  ignores comments - so a test that injects English into a **comment** reports a pass and proves
  nothing. Inject a real DOM write.
- `check:rooms` reads the matcher out of `RoomLighting.ts` and the light names out of
  `GrayboxLevel.ts`, and fails if a room light falls through to the corridor. It found
  `ServicePassage_Light` on its first run.
- The room background gate (`npm run build:harness`) measures one pose per build, chosen by hashing
  HEAD, and exits non-zero over 2% magenta. `ROOM_BG_ALL=1` runs all six where the runner has the
  headroom for six Chrome boots; this sandbox (1992 MB) does not.

## Probe rules (see docs/HARNESS-PROBE-RULES.md)

A probe that reports "nothing moved" must print `app.frame` at both samples and refuse to
conclude unless the frame advanced. This harness renders at ~0.1-0.5 fps, so a 600 ms
wall-clock sample can fall inside one frame and report a still image as frozen animation.

## The shared `dist-harness`, and what it was built from

`dist-harness/` is one directory every lane shoots from, so a lane that inherits it inherits an
assumption unless the build says what it was. Two rules, both cheap:

- **Build it with `npm run build:harness`, never with `vite build --mode harness` alone.** The script
  is the room background gate as well as the bundle. The bare vite command skips the gate and leaves a
  directory that looks exactly like a checked one, so the next lane has no way to know. A lane short
  of time can still shoot a model frame from a bare build, but it has to say so, and the shared copy
  is rebuilt the honest way afterwards.
- **Read `dist-harness/HEAD.txt` before quoting a frame.** `build-harness.mjs` stamps the head it was
  built from, and appends `-dirty` when the tracked tree had uncommitted changes. A frame of a dirty
  tree is a frame of a tree that exists nowhere else, and the stamp is the only thing that says so.

Built 2026-12-31 by integration from `bafd71f`, with `npm run build:harness`; the room background gate
ran on the "control" pose and passed at 0.0% against its 2% limit.
