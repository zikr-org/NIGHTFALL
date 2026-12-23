# Controls, movement and the startup freeze - measurements, 23 Dec 2026

Written at 05:15 on 23 Dec from the tree cut at f52d5b6, on a box with one core, no GPU
(software rasterizer) and 1.5 GB of free memory. Read the limits section before quoting any
absolute time from this file.

## 1. The backing store is capped at 1x CSS pixels

A 390x844 phone viewport renders 390x844 - about 0.33 MPix - at device pixel ratio 2 and 3 alike.

- playcanvas 2.25.0 sets `maxPixelRatio = Math.min(1, window.devicePixelRatio)` when the graphics
  device is built (`node_modules/playcanvas/build/playcanvas.mjs:7203`), and `resizeCanvas` uses
  `Math.min(maxPixelRatio, devicePixelRatio)` (`:7574`).
- Game.ts passes no `devicePixelRatio` in `graphicsDeviceOptions`, so the engine default holds.
- Measured on the deployed build at 390x844 / DPR 2 / iPhone UA: `canvas.width/height` = 390x844.
- `GAME_CONFIG.adaptiveQuality.pixelRatioCap: 1.5` (config.ts:93) is read by nothing. It is dead
  config: delete it or wire it, but do not believe it.

So the "renderer dies at DPR 2" report was not the game rendering at 780x1688. It never does.

## 2. The phone tier

`matchMedia("(pointer: coarse)")` selects mobile (Game.ts). Mobile starts at **balanced**, never
high: renderScale 0.9, SSAO 12 taps at 2 m, bloom on, fringing off, shadow atlas 1024 (512 per
casting light), 3 shadow casters, MSAA 1 sample. Three slow windows (fps < 42, 2 s each) drop it
to **low**: renderScale 0.8, SSAO 8 taps, 1 caster. It cannot go below low.

The tier touches post, render scale, shadow count and shadow map size only. It does not swap or
skip any character model.

## 3. The startup freeze - the timeline

Phone profile, 390x844 DPR 1, `?debug`, console timestamps from page start:

```
+0.67 s  arch build start
+0.84 s  shell installed: 40 arch meshes, 774 mesh instances
+0.85 s  render tier chosen: balanced
+9.4  s  prop bake still running
+48.3 s  crawler model ready
+55.0 s  presence, nurse, patient, warden land within 0.2 s of each other
+55.7 s  stalker
+73.9 s  last monster model (zombie)
```

The world is installed and controllable at 0.85 s. Everything after that is model loading behind a
running loop: seven monster GLBs, the survivor (2.4 MB), the companion (1.4 MB) and 17 prop models
(3.2 MB), each parsed on the main thread by `app.assets.loadFromUrl(url, "container", cb)`.

### A serialised load queue was tried and rejected

Queueing the monster loads with a yielded frame between each (stalker first) moved the stalker 3 s
earlier and everything else 12-15 s later, because the loads no longer overlap:

```
                  before    after
shell installed   +0.84 s   +0.86 s
crawler           +48.3 s   +52.6 s
stalker           +55.7 s   +52.7 s
presence          +55.0 s   +67.0 s
nurse             +55.0 s   +67.7 s
```

Reverted. The next lever is **deferral, not serialisation**: the six roster creatures are not
needed in the first minutes and each already has a primitive stand-in from `buildFallback`, so
loading them only when the player is a chapter away from meeting them removes six of the nine
loads from startup instead of spreading them.

The prop bake belongs to the packaging agent (moving to build time); do not edit it here.

## 4. Movement: the dt clamp (fixed, proven)

PlayCanvas clamps dt to `app.maxDeltaTime` (0.1 s = 10 fps) before the game sees it, and
`stepMovement` clamps again at 0.1 s. Below ten frames a second the whole game ran in slow motion.

`scripts/movement-loop-sim.mts` runs the real `stepMovement` for 3 s of wall clock, old loop vs
new:

```
fps    before                       after
 60    9.32 m (3.00 s simulated)    9.32 m (3.00 s simulated)
 20    9.37 m (3.00 s simulated)    9.32 m (3.00 s simulated)
  5    4.63 m (1.50 s simulated)    9.32 m (3.00 s simulated)
```

Fix: `app.maxDeltaTime = 0.25`, and the simulation advances in fixed 1/60 sub-steps with catch-up
capped at 0.25 s (`simulate(dt)` inside `updateGame` in Game.ts).

## 5. Measuring tools added

- `window.__nfDebug` in Game.ts, gated by `DEBUG_READOUTS` (dev build or `?debug`): the app,
  render, controller, camera, touch, level and AI, so a probe reads the engine's own counters.
- `scripts/movement-loop-sim.mts`: the fixed-timestep movement proof above. Needs no browser.

Harness scripts live outside the tree, in the agent's workspace (`probe.mjs` for the load timeline
and engine counters, `block.mjs` for long tasks and frame gaps).

## 6. Limits of these measurements

- No GPU here: absolute frame times do not transfer to a phone. Draw calls, triangles, shader
  programs, texture and buffer counts, and the load timeline do.
- Runs that hold the game open past ~50 s die with "Target closed" on this box (1.5 GB), inside the
  model-loading window. That is a memory signal, not proof of a phone fault - but it is the same
  failure reported from a DPR 2 probe, and it is worth watching.
- Per-frame draw calls are still unmeasured. The shell alone is 774 mesh instances at install.

## 7. Open

1. Defer the six roster models (and the companion) until they are needed; verify with the same
   timeline probe.
2. Camera: the collapse to a 1.07 m boom near walls is unread, unfixed and unmeasured. The numbers
   are `cameraMinBoom 2.4`, `cameraShoulderBoom 1.5`, `cameraShoulderUp 0.55`, pivot 0.8,
   rigFade 0.85 -> 0.45. At 1.07 m the camera sits 1.35 m up, 1.07 m back and 0.6 m to the side:
   over the skull, body filling the middle of the frame.
3. Per-frame draw call count, once a box can hold the game open.
