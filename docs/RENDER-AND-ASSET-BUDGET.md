# Render budget and what a dropped-in GLB has to fit

Numbers below are measured in this build (PlayCanvas 2.25, WebGL2, 1280x720), not estimated.

## Bounce light, and what it costs

There is no global illumination. Each practical gets a wide, weak spot aimed at the ceiling, and a
single dim directional from below lifts undersides; that is the floor's contribution, faked. The
bounce lights are switched by distance (20 m high, 16 balanced, 12 low, at most ten at once), so a
room the player is not in costs nothing.

What it buys: the ceiling stops being black between fixtures, which was the single most
"unfinished" thing in a lit room. What it does not buy: real inter-reflection. Light does not
bounce off the floor onto the far wall, colour does not bleed, and a corner is still darker than
it would be in a photograph.

## What the scene costs now

| | before this pass (9d9a095) | after (5 casters) |
| --- | --- | --- |
| forward draw calls | 184 | 286 |
| shadow draw calls | 0 | 602 |
| primitives drawn | 21,812 | 151,566 |
| materials | 63 | 63 |
| texture VRAM | 25 MB | 33 MB |
| per-light shadow map | none | 1024px (512 at balanced and low) |

Shadow draw calls are depth-only and much cheaper per call than a forward draw, but they are
still CPU draw calls. Measured at 390x844 on the current head: **five casting lights 602 shadow
draw calls, three 388, one 131, none 0**, with forward steady at 286. So a casting practical costs
about 120 draw calls a frame, low is about 418 total against 889 at high.

The tier caps them: **high 5 casting lights, balanced 3, low 1**, and the lights that cast are the
ones nearest the player, re-chosen every two seconds. A phone starts on balanced and drops to low
on its own if frames run long.

The low tier keeps one caster and a cheaper SSAO (5 taps, 15 m radius, 0.7 scale) rather than
switching both off. Contact shadow and the occlusion in the corners are most of what separates
this look from the greybox, and low is the tier a phone actually ends up on. What low gives up
instead is render scale (0.8), shadow resolution (512) and fringing.

One thing the tier cannot change: the shadow atlas only grows. Setting
`lightTextureAtlas.shadowAtlasResolution` to 512 reads back 2048, so the atlas stays at the engine
default and the saving comes from the per-light map size, which does change.

Known follow-up: the rooms are static, so their shadow maps do not need re-rendering every
frame. Freezing the casters and re-rendering only the light the player is standing under would
take the shadow pass from 581 calls to roughly 120. Not done here because a frozen map keeps a
moving creature's shadow in the wrong place unless it is refreshed on a timer.

## What a downloaded model may cost

Measured against the engine, not a rule of thumb:

- **Triangles per creature: 150k is the ceiling, 40-80k is comfortable.** The whole level draws
  129k primitives including shadows today. One 300k-triangle creature is a third of the frame
  by itself. `MonsterModelSystem` logs every model's triangle count at load and warns above 150k.
- **Textures: 2K per material set is right, 4K is a waste in this scene.** 2K albedo + normal +
  roughness/metalness at RGBA is ~5.6 MB per set in VRAM (mipmapped, ~4.2 MB as JPEG on disk).
  Six creatures at 4K = ~135 MB of texture memory, which is past what a mid-range phone gives a
  browser tab before the driver starts evicting. The current whole scene is 33 MB.
- **Draw calls: keep a creature under ~10.** Each separate material on a model is another draw
  call. A 12-material character with six of them adds 72 draw calls.
- **Rig:** any skeleton the glTF brings. PlayCanvas plays the clips that are inside the GLB; we
  do not retarget, so a model must ship its own animations. The loader assigns every clip by
  name and the AI asks for `idle` / `walk` / `chase` / `scare`; a clip with any other name is
  still played, but only as the fallback clip, so all states look the same. **Name the clips
  after the state, or accept one loop for everything.**
- **Format: GLB with embedded textures and animations.** A `.gltf` + separate `.bin` + texture
  folder does not survive our loader path (one URL, one asset). FBX and OBJ do not load at all.
- **Embedded animations work**, but only if the exporter wrote them into the GLB (Blender's
  "Animation > Export" with NLA strips, Sketchfab's download keeps them). A model with no
  animation loads as a statue that slides.
- **Scale and origin:** the model is grounded at load by measuring its lowest posed vertex, so
  origin placement does not matter. Metres do: a model authored in centimetres arrives 100x too
  big, and there is no unit conversion in the loader.
- **PBR maps are kept.** A model with its own albedo/normal/roughness/metalness keeps them; the
  code only multiplies a night-time tone into the albedo. Models without maps get the old flat
  treatment.

## What will break

- 4K textures on iOS Safari (tab crash on load, not a slow frame).
- A GLB over ~50 MB on a phone connection (it loads, eventually, and the player stares at the
  fallback capsule meanwhile).
- Draco-compressed GLBs: the loader needs the Draco decoder registered; ours is not, so the
  model fails to load and the creature falls back to its primitive.
- Skinned models with more than 4 bone influences per vertex are silently clamped.
- A creature with no clip named for a state, or no clips at all, will not read as alive.

## The honest ceiling

With a good 40-80k triangle PBR creature, 2K maps, and this lighting/post pass, a browser scene
can look like a mid-budget horror game running on a laptop: correct materials, real shadows,
grounded contact, filmic tone. It will not look like a pre-rendered cutscene, and the gap is not
the code. It is:

1. **No global illumination.** Everything is direct light plus a flat ambient term. Real rooms
   bounce light off the floor into the ceiling; ours cannot, so corners read darker and flatter
   than reality.
2. **One shadow-casting pass per practical**, 1024px, no contact-hardening, no soft area shadows
   from the ceiling panels. Shadow edges are visible at close range.
3. **No screen-space reflections.** Wet floors reflect the ceiling as a blurred normal-map
   highlight, not the room.
4. **512px source textures.** The CC0 set ships at 512 to keep the first load small; at corridor
   scale that is soft, and soft albedo is most of what "untextured" means to the eye. A 2K set
   would fix it and cost ~12 MB of the download.

Those four are the difference between "a good-looking browser game" and "cinematic". The first
three are engine features we could add (SSR, GI probe, cascaded shadows) at a real frame cost;
the fourth is a texture download.


## What the corridor practicals cost, and how we found out

A lighting change on 22 Dec put a practical every 6 m down the main corridor instead of one every
9 m, to kill the black stripes between the ceiling pools. It looked better and nobody counted what
it cost. Three days of screenshots later, the shot harness could not capture a frame at that head
at all: four attempts at 640x300 with the tier confirmed, every one dying inside captureScreenshot
while the game itself returned its flags in a second.

The cause was not the harness. The corridor had gone from three point lights to eight - the level's
own three at z = -9, 0, 9 were never removed, and five new practicals stood between them - and
lightHospital only retunes entities named CeilingLight_/WardLight_/Undercroft_Light_/
Generator_Room_Light, so the new ones kept a 9 m range.

Counting the lights that cover a fragment at eye height, every metre down the corridor:

| corridor lighting | lights | mean lights per fragment | against the original |
|---|---|---|---|
| three level lights, 6.5 m range (before) | 3 | 1.28 | 1.00 |
| three level + five practicals, 9 m (the change) | 8 | 3.79 | 2.97 |
| five practicals only, 6 m apart, 9 m range | 5 | 2.52 | 1.97 |
| **five practicals only, 6 m apart, 6 m range (the plan)** | **5** | **1.69** | **1.32** |
| three practicals, 9 m apart, 12 m range | 3 | 1.97 | 1.54 |
| three practicals, 9 m apart, 9 m range | 3 | 1.55 | 1.22 |

Two lessons, and they are the same lesson twice. **The three level ceiling lights are duplicates of
the practicals standing in the same places** - removing them costs nothing visually and takes a third
off the cost. And **the range fills the stripes more cheaply than the spacing does**: 6 m apart at
6 m range is cheaper than 9 m apart at 12 m range, so if the pools look right, tighten the range
rather than adding lights.

**None of this says the phone is slow.** A CPU rasteriser shades every pixel on the CPU, so 3x the
per-pixel lighting is the difference between a frame and a timeout there and very little on a GPU.
The measurement that decides it is a frame time on the device at a fixed pose with the practicals on
and off - twenty minutes' work - not a screenshot from the harness.

Every pickup also carries its own point light (0.45 intensity, 2.6 m range) and there are thirty of
them. Cheap individually, worth deleting wherever the prop is already lit by the room.

The general rule this cost us twice in one night: **a visual change that adds lights, draw calls or
props has to be counted in what the renderer does per pixel and per frame, not in how it looks.**
The other instance was the prop budget skipping ten props without anyone noticing the rooms had gone
empty.
