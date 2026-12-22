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
