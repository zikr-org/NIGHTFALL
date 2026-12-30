# Shooting the HUD at phone density on a software renderer

How a frame of this build was taken at 873x393 CSS / DPR 2.75 (2400x1080 device px) on a box that
renders in software at roughly 19 s per megapixel, in 45 seconds for three frames.

Apparatus: `scripts/_hudverify.mjs` (three frames) and `scripts/_hudverify2.mjs` (the same, plus the
DOM chain dump and the torch/threat drives). Both serve `dist-harness/` themselves and need
`npm run build:harness` first - or `vite build --mode harness --outDir dist-harness` plus a
`HEAD.txt` written the way `build-harness.mjs` writes it.

## The two faults it was written after

**Boot costs 85 s, and none of it is the game.** `createGame` returns in about 3 s, but the harness
handle only becomes readable at ~86 s, because the first `app.tick` - one long task - holds the main
thread that whole time (a 250 ms heartbeat fires **once** in 86 s). A probe that waits on
`window.__nightfall` and blames the boot is measuring the first frame.

**Every wait in milliseconds is a wait that never happens.** At 873x393 the canvas is 1527x687 and
one frame is tens of seconds. `page.waitForFunction` polling cannot run during a frame, so a probe
that waits for a frame to arrive "soon" reads a frozen canvas.

## The fix: pump the frame loop yourself

Intercept `requestAnimationFrame` **before the page loads**:

```js
await page.evaluateOnNewDocument(() => {
  const q = [];
  window.__rafq = q;
  window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
  window.cancelAnimationFrame = () => {};
});
```

PlayCanvas's `Application.start()` ends in `requestAnimationFrame(this.tick)`, so the engine's loop
becomes a queue. Boot to the handle then takes **5 s**, because no frame ever runs behind your back.
One frame is one pump:

```js
const cbs = window.__rafq.splice(0, window.__rafq.length);
for (const cb of cbs) cb(performance.now());
```

Two things follow, and both are the point:

- The simulation is advanced with `nf.step(1/60, n)` and the picture with a pump, so a pose is
  `step` -> `pump` -> `screenshot`, in that order, and nothing races.
- **The shutter can be made to wait for the renderer's own counter.** Pump until
  `nf.render.frameIndex` changes, then shoot. A frame whose `frameIndex` did not move is a still of
  a canvas that has not drawn, and it looks exactly like a rendered frame.

## The resolution the HUD is judged at, and the one the room is drawn at

The DOM is composited at the device pixel ratio you asked for, whatever the canvas is doing. So:

- Set the viewport to the phone's own CSS size and DPR (`873x393`, `deviceScaleFactor: 2.75`).
- Lower the canvas cost first: `nf.app.graphicsDevice.maxPixelRatio = 0.6` (the game caps it at
  `min(devicePixelRatio, 1.75)` itself), then `app.resizeCanvas()`.
- Print `canvas.width x canvas.height` next to every frame. At 0.6 the room is 523x235 and soft; the
  HUD in the same PNG is a true 5.5 device pixels per CSS pixel. A frame that does not say which of
  the two it is showing invites the next reader to judge text on a soft room.

## Sample points, chosen by looking at what is under them

Three readings were wrong before they were right, all three because the sample point was picked
without checking the pixel beneath it:

- The "floor" behind the stick was sampled 12 CSS px above the ring and landed on a **lit wall**
  (rgb 60,64,61) instead of the corridor floor (rgb 23,26,28). Take the dark quartile of a box
  around the ring instead: the floor is the dark thing, and it is the thing the stick has to beat.
- The dock's top edge was scanned at the dock's own centre x - which at this viewport sits **under
  the ring** - so the scan found the ring's bottom rim and reported a 5 px overlap that does not
  exist. Scan a column inside the dock but outside the ring (`dock.left + 2` CSS px).
- The knob's centre was taken as the centroid of its brightest 1% of pixels, which is its **top
  rim**, and reported the knob 25 CSS px off centre. Take the rim's top/bottom/left/right extents
  and use their midpoints.

And the general rule that keeps catching this project: a **visibility probe must distinguish
`display:none` from absent**. Dump the element's own computed `display`, `visibility` and `opacity`
**and its ancestor chain**, or a hidden element and a missing element read identically as 0x0.

## Driving states the game owns

- **The torch**: `flashlight.acquire()` grants it (`owned`, charge 72) and does **not** light it.
  `flashlight.cycle()` from off is what lights it, and it refuses to do anything while
  `owned === false`. Read `PlayerFlashlightBeam.enabled` back before the shutter.
- **A threat**: `stalkerAI.start()` moves it off `dormant` to `patrol`, and
  `stalkerAI.disturb(new nf.pc.Vec3(...))` is the game's own "it heard you" path
  (`investigate`). Placing the body in front of the player and stepping lets its own sight decide
  `chase`. The harness exposes the engine as `nf.pc`; `pc` is **not** a page global.
- **What the threat state changes**: `html[data-threat]` in the CSS reveals `#defense-action` and
  `#breath-action`, so a scare frame is also the only frame that shows the full dock.

## Nothing is clickable until the roster gate opens, and that wait is not a constant

`#loading-screen` is a full-bleed overlay at `z-index: 90`, so until it lifts, every point on the
screen belongs to it: `document.elementFromPoint` at the pause button returns the loading screen, not
the button. A probe that taps before the gate opens is not testing the pause menu.

The gate opens from **inside the simulation** - `monsters.pumpLoads()` runs in the update loop and the
screen goes on the frame the last model parses, not on a timer - so pumping frames is what opens it.
Measured twice, same head, same 873x393 DPR 2.75 viewport, opening the drawer with real taps:

| run | pumped frames to lift the gate | models parsed per pumped frame |
| --- | --- | --- |
| A | 9 | 4, 4, 4, 4, 4, 5, 5, 5, 6 |
| B | 13 | 2, 2, 2, 2, 2, 3, 3, 4, 5, 5, 5, 5, 6 |

Both end at 6 of 6, and the count where they start differs because the first gesture lands at a
different point in the parse. So the wait between the page appearing and the game being reachable
**varies with what else the box is doing**: 9 to 13 pumped frames here, and on a phone it is a real
duration the player sits through, not a fixed one. The load-dependence is the fact; the number is a
sample of it. If that ever becomes a complaint, the answer is a loading state that says something is
happening rather than a faster load.
