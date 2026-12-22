# The environment atlas is parked

Status: **parked deliberately, not abandoned.** No environment map is applied to the scene.
`metalness` stays at 0.18 as a stopgap. Read this before starting on it again.

## What it was meant to fix

Metal with nothing to reflect is black by definition. `metalness` was set to 0.9 for the doors,
handrails and the wheelchair, with no environment map in the scene, so every steel surface
rendered black or near-black. That was the root cause of the black wheelchair, the black
handrails, and the flat, dead look of the walls next to the survivor.

## What was tried

Route (a): generate and assign the atlas **before the level exists and before any material
compiles**, on the theory that materials compiled before the atlas existed were caching
`useSkybox: false` and never picking it up afterwards.

## Why it is parked

It measures as nothing. Two frames, same pose, same run, atlas on against atlas off:

- wheel disc: identical to a tenth of a unit
- chair frame: identical
- wall: identical
- floor: identical

So the compile-order theory was necessary but not sufficient, and the actual cause is not known.
Spending more of the night on it was a poor trade: this corridor is plaster, terrazzo, painted
steel and a few fittings. There is almost no metal in it to reflect anything, which is exactly why
the 0.18 stopgap has been invisible to a player. The atlas is a correctness fix for a problem the
player cannot currently see, and there are visible problems that can be.

## The three hypotheses, for whoever picks this up

1. **`generateAtlas` returns a texture the WebGL2 device cannot use.** It renders into float
   targets, and the shot harness runs SwiftShader, where that can fail silently: you get a
   texture object, no error, and no effect.
2. **`scene.envAtlas` needs a skybox or a `skyboxIntensity` to take effect.** Assigning an atlas
   with no skybox may simply do nothing.
3. **Materials compile with `useSkybox: false`** and keep it, whatever is assigned afterwards.

## The one alternative worth trying first

Render six views of the room into a plain **RGBA8 cubemap with an ordinary camera**, instead of
using the float-target `generateAtlas`. That sidesteps hypothesis 1 entirely and is cheap to test:
if an RGBA8 cubemap changes the metal, the problem was the generator; if it changes nothing, the
problem is in how the atlas is assigned or in the materials (hypotheses 2 and 3).

## How to measure it without wasting another run

- Settle the frame before capturing: poll a frame counter or a render-stats value until it stops
  changing, then capture and read stats from that same settled frame. A fixed timeout catches the
  scene mid-load and reports two different scenes as an A/B (150,660 against 35,686 primitives,
  400 ms apart, was one such pair tonight).
- Use `scripts/shot-arch.mjs`, which now exits non-zero and prints to stderr when the setup snippet
  throws, instead of leaving a screenshot of the wrong pose.
- Sample the same pixels in both frames. "It looks better" is not a measurement.

## When to unpark it

When the corridor has metal that a player can see themselves in, or when a build shows the stopgap
failing visibly. Not before: the honest value for a scene with no environment is 0.18, and 0.9
without an atlas tells us nothing.
