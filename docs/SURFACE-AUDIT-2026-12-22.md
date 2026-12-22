# Surface audit, 22 Dec 2026 (uncommitted working notes)

Measured on `integration/playable` at **a916443**, built with `vite build --mode harness`
(a production `vite build` strips the `__nightfall` handle and the capture harness hangs),
served on a fresh port, 390x844, cameras `-2.6,1.55,10.0,90,-6` (ward A) and
`-2.6,1.55,0.0,90,-6` (ward B).

## The finding

The surfaces are textured. 410 materials in the scene: 252 carry a diffuse map, 236 a normal
map, 234 a gloss map. What they carry is empty:

| map | mean | std |
| --- | --- | --- |
| `hospital/wall-normal.jpg` | 143.3 | **2.81** |
| `hospital/dado-normal.jpg` | 142.0 | **1.59** |
| `hospital/floor-normal.jpg` | 142.0 | **0.12** (a constant) |
| `hospital/wall-rough.jpg` | 231.3 | **3.65** (uniformly rough) |
| `hospital/ceiling-normal.jpg` | 133.7 | 7.14 |
| `hospital/wall-color.jpg` | 135.6 | 12.42 |
| `hospital/floor-color.jpg` | 205.2 | 57.55 |

A flat normal map is no normal map; a constant roughness map is the scalar it replaces. Albedo is
the only channel with content, which under a dim practical is a grey field.

Frame check, same ward A frame, mean absolute horizontal luminance gradient:

- upper wall (rows 150-400): **0.35**
- wall + dado (rows 400-600): 0.45
- floor (rows 700-840): **1.20** (3.4x the wall, from albedo alone)

## Second problem: two surface systems

The corridor's kit panels use the `hospital/*` set at 2.4 m repeats with pale tints. The ward
walls are `HospitalLook` clones of the legacy `/textures` set: `Wall_OuterLeft_panel_0` and
`Wall_DividerLeft_-5`, tinted `#686f68`, gloss 0.45, repeats 17.6 x 2 on a 30 m slab. The
corridor was upgraded to the kit; the wards were left on the pre-kit path.

## Third problem: draw calls

Ward frame: **1410 draw calls**, 74 lights (57 point, 15 spot, 2 directional, 6 casting).
The kit reports 47 draw calls for its own geometry. `HospitalLook` clones a material per panel to
give each panel its own tiling - 234+ clones, each a batch break. That is the phone cost, not the
post-processing.

Post-processing at the high tier, all confirmed running: ACES tone mapping, SSAO combine 12 taps
@ 22 m (intensity 0.9, power 3.2), bloom 0.55 / threshold 0.85 / blur 8, grading contrast 1.16,
saturation 0.88, tint #f2fcff, colorEnhance shadows -0.16 highlights +0.06 midtones +0.04
vibrance -0.10 dehaze 0.10, fringing 0.12, vignette off, 4x MSAA, render scale 1, sharpness 0.2.

## Next steps, in order

1. Give the normal and roughness channels content: derive from the albedo (sobel height ->
   normal; luminance -> roughness with grime and wear at the skirting and around fittings), or
   fetch the authored ambientCG maps properly. The floor normal is a constant and goes first.
2. Point the ward walls at the `hospital/*` set so both rooms share one surface definition.
3. Fold the per-panel material clones back into shared materials (tiling attribute or atlas) to
   bring 1410 draw calls down.
4. Re-shoot the same two cameras and report the gradient numbers above, before and after.

## Harness (uncommitted, in `scripts/`)

- `surface-batch.mjs <spec.json>` - one page load, many doorway frames; waits on the kit's own
  "N modules" log line and the `__nightfall` handle, dumps the material audit once.
  Set `SHOT_PORT` to a fresh port every run. Spec: `{size, prefix, audit, shots:[{name, freecam,
  torch}]}`.
- `surface-audit.mjs <name> [freecam] [size]` - single frame plus audit.

Known harness bug: the torch-off shot calls `flashlight.setSuppressed(true)` and never clears it,
so a following torch-on shot stays dark. Call `setSuppressed(false)` before `restoreState`.
