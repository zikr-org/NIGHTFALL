# Character pipeline (MakeHuman + MPFB2 + Blender 4.2.3)

This is the pipeline every human-shaped character in NIGHTFALL is built with: Lilian the
companion, and the six creature bodies. It is headless, scriptable, and reproducible from
free assets only.

## 1. Tools and why

| Piece | Version | Why |
| --- | --- | --- |
| Blender | **4.2.3 LTS** | MPFB2 requires Blender >= 4.2. 4.0.2 refuses to enable the addon. |
| MPFB2 (MakeHuman for Blender) | v2.0.18 | Free, CC0 base mesh, real rig, real shape targets. |
| MakeHuman system assets (CC0) | `makehuman_system_assets_cc0.zip` | Skins, clothes, hair, eyes. No character presets ship with it. |
| Blender 4.0.2 | kept, unused for characters | Only useful for plain conversion work; cannot run MPFB2. |

Download URLs:

```
https://download.blender.org/release/Blender4.2/blender-4.2.3-linux-x64.tar.xz
https://api.github.com/repos/makehumancommunity/mpfb2/zipball/v2.0.18
https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip
```

Install the extension (zip the `src/mpfb` folder, not the repo root):

```
./blender-4.2.3-linux-x64/blender --command extension install-file -r user_default --enable /tmp/mpfb.zip
```

Unzip the system assets into the user data dir, which is
`~/.config/blender/4.2/extensions/.user/user_default/mpfb/data/` on Linux. After that the
directories `skins/`, `clothes/`, `hair/`, `eyes/`, `targets/` exist and are read by MPFB's
`LocationService`.

### Headless quirk (costs an hour if you do not know it)

When Blender runs with `-b`, MPFB's module-level `MPFB_CONTEXTUAL_INFORMATION` is `None` and
every service import fails. Set it by hand before importing services:

```python
P = 'bl_ext.user_default.mpfb'
pkg = importlib.import_module(P)
if pkg.MPFB_CONTEXTUAL_INFORMATION is None:
    pkg.MPFB_CONTEXTUAL_INFORMATION = {"__package__": P, "__package_short__": "mpfb",
                                       "__file__": pkg.__file__}
HumanService = importlib.import_module(P + '.services.humanservice').HumanService
```

## 2. Build order (this order is load-bearing)

1. `HumanService.create_human(mask_helpers=True, macro_detail_dict=MACRO)` with the macro dict
   (gender, age, muscle, weight, proportions, height, cupsize, firmness, race).
2. Apply shape targets with `TargetService.load_target(human, path, weight)`.
3. **Add the rig before any clothes**: `HumanService.add_builtin_rig(human, 'mixamo')`.
   Clothes added before the rig arrive with zero vertex groups and the sleeves tear open at
   the shoulder on any arm-overhead frame. This was a real bug in this project.
4. Skin: `HumanService.set_character_skin(path, human, skin_type="ENHANCED_SSS")`.
5. Clothes and hair: `HumanService.add_mhclo_asset(path, human, asset_type="Clothes"|"Hair", subdiv_levels=1)`.
6. Delete the `Cube` (and any other loose mesh that is not the human) - MPFB leaves a helper
   cube in the scene.
7. Normalise: measure, scale, ground (section 4).
8. Downscale textures (section 5).
9. Export with `export_apply=True` (section 3).

The rig is the **mixamo preset**: 52 bones, names `mixamorig:Hips`, `mixamorig:Spine`, ...
Mixamo clips drop straight onto it with an F-curve copy (section 6).

## 3. Export flags

```python
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB',
                          export_animations=True, export_animation_mode='NLA_TRACKS',
                          export_skins=True, export_morph=False, use_selection=True,
                          export_apply=True, export_image_format='WEBP', export_image_quality=55)
```

- `export_apply=True` is mandatory. Without it the MASK helper geometry ships and the character
  arrives in a floor-length gown.
- `export_animation_mode='NLA_TRACKS'` puts every clip into one GLB as a separate animation.
- `export_morph=False` keeps the companion under her 2 MB budget; the morph targets are not
  needed at runtime.

## 4. Measuring: always the evaluated mesh

Bound-box numbers from the object's `bound_box` are the *undeformed* box and lie once a
modifier stack or a scale on the rig is in play. Take the depsgraph-evaluated mesh:

```python
d = bpy.context.evaluated_depsgraph_get()
for o in meshes:
    oe = o.evaluated_get(d)
    for c in oe.bound_box:
        w = oe.matrix_world @ Vector(c)   # accumulate min/max
```

Then `rig.scale = target_height / measured_height`, and `rig.location.z -= measured_min_z` to
put the feet on 0.000. Measure **after** the scale is applied, not before: the scale changes
which vertices are lowest. Every delivered file is re-measured on the exported GLB with
`verify_glb.py` (feet z, height, triangles, joints, clip names, bone named `head`).

## 5. Textures

Downscale every image over the budget before export:

```python
f = MAXPIX / max(img.size)
img.scale(int(img.size[0]*f), int(img.size[1]*f))
```

768 px for creatures, 512 px for LODs. Exported as WebP at quality 55.

## 6. Retargeting clips

The five clips used by this game (Idle, Shamble, Drag, Attack, Reach) come from a Mixamo zombie
skeleton. Because the MPFB mixamo preset matches Mixamo bone names 52/52, retargeting is a
straight F-curve copy by bone name: no constraints, no baking, no retarget addon.

- Import the source GLB **first**, in an empty scene, and keep its actions. Importing the target
  second and copying works; building the target first in the same session and then importing the
  source produced flat curves (all rotation ranges 0.000) - the animation silently exported as a
  rest pose. Two Blender passes are the reliable shape: pass 1 builds and exports the body, pass 2
  imports source + body, copies the curves, exports.
- Rename the head bone to exactly `head` and rewrite the action data path
  `pose.bones["mixamorig:Head"]` -> `pose.bones["head"]`. The game's build guard fails a creature
  with no bone named exactly `head`.
- Put each action on its own NLA track, then export with `NLA_TRACKS`.
- Clip names in the GLB must be plain (`Idle`, `Attack`). Blender appends `.001` suffixes to
  action and armature names when scenes are merged; strip the suffix from the GLB's animation
  names after export (rewrite the JSON chunk).

## 7. Faces

MPFB ships **no character presets**. The system assets pack has skins, clothes, hair and eyes
only - there is no "young woman" head to start from. The female read on the companion comes from
eighteen targets at these weights:

```
chin width -1.0        chin prominent -0.9     chin height -0.5
chin bones -0.6        chin jaw drop -0.5      cheekbones +0.55 (both sides)
cheek volume +0.35     nose point width -0.6   nose nostrils width -0.5
nose hump -0.7         forehead temple -0.55   head inverted-triangular +0.35
head depth -0.3        eyebrows down +0.35     lower lip width -0.4
mouth angles up +0.25  age macro 0.30
```

## 8. Texture edits (in place, on the asset files)

Some art is baked into the MakeHuman diffuse maps and cannot be removed with geometry:

- `clothes/female_casualsuit01/female_casualsuit01_diffuse.png` carried an emblem on the chest
  and orange piping along every seam. The piping is the light line that reads as a torn seam on
  the shoulder. Both were erased by replacing the orange with the shirt's median blue and filling
  the emblem region with the panel colour. The original is kept beside it as `.orig`.
- Skin warmth: the delivered skin textures were tinted toward a warmer value; the tint is baked
  into the exported WebP, not applied at runtime.
- Hair tint: `bob02` is a white/grey asset; it was recoloured to a dark brown in the texture.

Editing the asset file rather than the scene means every later build inherits the fix.

## 9. Known dead ends

- **Ready Player Me**: shut down. `readyplayer.me` states services were discontinued on
  Jan 31, 2026, and `models.readyplayer.me` no longer resolves.
- **Old FBX**: format 6100 is refused by Blender 4.0 and 2.79 alike ("Version 6100 unsupported,
  must be 7100 or later"). Convert with assimp, not with a newer Blender.
- **Hair shifted off the face**: moving the hair object back 12 mm exposes the unfitted scalp as a
  bald patch. There is no scalp under these assets. Keep the fringe where the asset puts it, or
  edit the fringe geometry by hand.
- **Free human model libraries**: OpenGameArt humans are 2006-2014 PS2-era, Poly Pizza is Google
  Poly / Quaternius stylized. Neither can carry a realistic character. Generation beats sourcing.

## 10. Budgets

Companion: <= 44,402 triangles (the survivor's count) and <= 2 MB with morphs off.
Lilian ships at 27,796 tris / 1.52 MB.

Creature set: the repo baseline is 58,174 triangles and 3.90 MiB for all six. The full-detail
bodies built with this pipeline total ~188k triangles and ~10 MB, so the shipped set needs either
a raised budget or the LOD variants (decimated to ~9.5k tris each, 512 px textures).

## 11. Creature parameters

| Creature | Height | Gender | Age | Muscle | Weight | Proportions | Skin | Clothes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Stalker | 1.973 | male | 0.35 | 0.85 | 0.15 | 0.85 | young_caucasian_male | casualsuit01 |
| Warden | 2.430 | male | 0.90 | 0.90 | 0.95 | 0.12 | old_caucasian_male | worksuit01 |
| Crawler | 1.750 | male | 0.30 | 0.65 | 0.30 | 0.60 | middleage_caucasian_male | casualsuit05 |
| Nurse | 1.894 | female | 0.30 | 0.30 | 0.30 | 0.60 | young_caucasian_female2 | casualsuit02 + ponytail01 |
| Patient | 1.680 | male | 0.10 | 0.20 | 0.25 | 0.62 | young_caucasian_male2 | casualsuit06 + short01 |
| Presence | 2.164 | 0.60 | 0.70 | 0.20 | 0.12 | 0.95 | middleage_caucasian_female | elegantsuit01 + long01 |

Height is normalised to the creature definition, so the macro `height` value only shapes
proportions; the final measurement is authoritative.

## 12. Addendum after the creature set (measured, not guessed)

- **The Icosphere bug.** MPFB leaves a helper mesh called `Icosphere` spanning -1..1 m in the
  scene. It does not render (it sits at the origin behind the body) but it exports into the GLB,
  so every character file carried a two-metre sphere at the feet. Delete any mesh whose name
  contains `sphere` before export, and check node names in the verification pass.
- **Thinning keyframes does not shrink a glTF.** The exporter bakes every frame at the scene fps,
  so removing keys from the F-curves leaves the file byte-identical. To cut animation size, set
  `scene.render.fps` to 15 and multiply every keyframe time (and handle) by `15/old_fps`. That
  took the six-creature set from 4.84 MB to 4.15 MB with no visible change at gameplay distance.
- **Targets live at** `data/targets/<group>/<name>.target.gz` (1,260 of them: arms, asym, cheek,
  chin, ears, eyebrows, eyes, expression, feet, forehead, hands, head, hip, legs, macrodetails,
  mouth, neck, nose, pelvis, stomach, torso). Read the index before naming a target: invented
  spellings silently fail. Useful ones for a gaunt, wrong face:
  `l-cheek-inner-decr`, `r-cheek-inner-decr`, `l-cheek-bones-incr`, `r-cheek-bones-incr`,
  `chin-jaw-drop-decr`, `chin-prognathism-decr`, `eyebrows-angle-down`, `forehead-temple-decr`,
  `mouth-angles-down`, `mouth-trans-out`, `mouth-scale-horiz-incr`, `mouth-lowerlip-ext-down`.
- **Asymmetry is what stops a face reading as a person.** `asym-mouth-1-l` and `asym-jaw-1-l`
  applied on the LEFT ONLY (no right-hand counterpart) turn a sad face into a wrong one. Symmetric
  expression targets produce a feeling; a feeling is still a person.
- **Eyes: none.** The base mesh has sockets and no eyeballs. With the target stack the sockets read
  as dark holes at gameplay distance and up close, which is cheaper and creepier than sunken eyes.
- **Texture horror pass.** Skin: desaturate toward grey-green, multiply down, two noise octaves
  (block 9 and block 2) for bruising and fine mottling that survives a head close-up. Cloth:
  desaturate, darken hard, then blend stains toward dark red (0.17, 0.013, 0.010) - blending, not
  adding, because adding red to a bright shirt gives pink. Skip `_normal` maps entirely.
- **What this pipeline cannot do yet:** a hospital gown. A lofted tube around the torso reads as a
  barrel; measuring the body by height-slices picks up the arms and flares like a lampshade. It
  needs a shell from the torso cross-section (arm vertices excluded by vertex group), armholes,
  and shoulder weights on the clavicles.
- **All-fours pose: unsolved.** IK (chain 2 on forearms and legs, pole targets, sockets read off
  the posed skeleton) and direct bone-aiming both failed to plant the hands and feet. A quadruped
  armature, or a proper constraint setup with pole targets placed from the posed skeleton rather
  than guessed, is the remaining route.
