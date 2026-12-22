# Retargeting an external character onto our clips

`scripts/retarget-clips.mjs` takes a body with any humanoid skeleton and bakes our clip library
onto its own joints, so a downloaded character can be dropped into a build that already has
animation. Before it existed, that was a hope.

```
node scripts/retarget-clips.mjs --body BODY.glb --library UAL.glb [--out OUT.glb]
     [--report report.json] [--clips Walk_Loop,Idle_Loop] [--toe-degrade drop|fold]
     [--fingers] [--hip-ratio auto|1] [--rest-correction 0|1] [--dry-run]
```

It identifies bones by hierarchy and position, not by name, so a rig with every bone called
`bone_00`..`bone_64` works as well as `Bip01 L UpperArm`. It retargets in world space with a
per-bone offset rather than copying local quaternions, because two rigs can both be T-posed and
still disagree about which way their local axes point.

The output is a body GLB with the clips baked onto its own joints, which
`scripts/import-character.mjs` then fits, renames and registers as usual.

`scripts/fbx-inspect.mjs` answers the question before that one, for a model that arrives as FBX:
nothing in this environment reads FBX - no Blender, no assimp, no FBX2glTF - so it reads the binary
format directly and reports the geometry, the skeleton's rest transforms, the materials and the
texture files the model expects but does not contain. `--json` for a machine-readable report.

## What it reports rather than hides

On a rig with no toe joints it prints the exact degrees of toe-off lost per clip, so the loss is a
number in the report rather than a surprise on screen.

The fidelity figure is an absolute angle per bone - does this bone point where the animator pointed
it - not a swept comparison, which flattered any rig whose rest pose was wrong. Two bugs found and
fixed by that change: hip height was being read with the other rig's joint index, so the pelvis
scale was divided by the wrong number, and the rest-pose correction is now on by default.

## Known limitations

- **The self-test cannot run on a clean checkout.** `scripts/retarget-clips.test.mjs` reads two
  external files from fixed paths, `/downloads/UAL1_Standard-*.glb` (the clip library) and
  `/downloads/nf_survivor_quaternius_male_*.glb` (the body). Neither is in the repo, by size and by
  licence. Making those two paths come from argv or the environment is the small change that would
  let anyone run it.

## Two pre-existing importer bugs, found while building this

Recorded, not fixed. Neither is caused by the retarget harness.

1. **`scripts/import-character.mjs` maps bones by name and gets 20 of 21 from Biped names.**
   Harmless today because the animations are baked onto joint indices, but on an unfamiliar rig it
   will map fewer, and the failure is silent.
2. **With a single clip in a file, the idle family matches `Walk_Loop`** through the word "loop"
   and renames it to idle, so the walk goes missing. Only bites on a one-clip model.

## Correction: there was no eleven-skin bug

Earlier notes - including the commit that landed the stripper - described the joint-removal bug as
"the stripper rewrote only the first of eleven skins". That was wrong. The fix was right, the
reason given for it was not.

gltf-transform's `node.dispose()` detaches a node from every skin it appears in, so removing a
joint always removed it from all eleven. What was actually broken was narrower: the inverse bind
matrix accessor was rebuilt and applied to skin zero only, so skins one through ten kept 160 bind
matrices against 55 joints. The importer's refusal - "160 bind matrices against 55 joints" - came
from those ten skins, not from skin zero.

Two things survive the correction. The guard now iterates every skin rather than reading
`listSkins()[0]`, which is what would have shown the difference. And the pattern is worth naming:
a check that reads the first element of a collection reports on the collection.

## A skinned mesh node's transform is ignored, and the exporter wrote one anyway

The Arberry survival body arrived with five of its eleven meshes - Eyebrows, Eyeleash, Eye, Mouth1
and Body3, which is the head, the neck and the bare arms - carrying a -90 degree X rotation on their
node. glTF is explicit that a skinned mesh node's transform MUST be ignored: the joints place the
vertices. So those 9,181 vertices were drawn in the node's local space, 1.8 m in front of and below
the head, at rest and under every clip.

That single fault produced every symptom the pipeline chased for six hours. Two dark blades crossing
the corridor. A mesh that measured 1.12 m of span at rest against 2.96 m under the idle pose. A
weight fold that "put 22,285 vertices under the head joint" - the count was real, and it was the head
mesh plus the hair, which is what should be under the head joint; the vertices were in the wrong
place, not the wrong joint. Ten vertices "dominated by clav_r at 2.98 m" were head-chunk vertices
that happened to carry a clavicle weight. Stripping bones, correcting the rest pose and re-running
the retarget all changed nothing, because none of them touches a node transform.

The measurement, from the file itself, skinning every vertex against its own joint matrices and
inverse bind matrices:

| | before the bake | after |
|---|---|---|
| depth of the character at rest | 2.197 m | 0.627 m |
| furthest vertex from the head joint | 2.512 m | 0.264 m |
| worst joint in the file | head, 2.512 m | thigh_l, 0.434 m |
| height | 1.88 m | 1.88 m |
| X span at rest | 1.121 m | 1.121 m |

The 1.12 was the arm span. It never disagreed with anything.

`scripts/bake-skin-frames.mjs` bakes the transform from the mesh node up to the shared ancestor of
the mesh and the skin's joints into POSITION and NORMAL, then clears it from every node in that
chain. Two traps, both found by rendering rather than reasoning:

- Bake the node's **world** matrix and the importer's own 180 degree wrapper is folded in, and the
  character comes out mirrored.
- Clear the transform only from the mesh node and a wrapper above it keeps its rotation, so the
  authored bounds stay rotated while the vertices have already moved.

`npm run test:bake` builds the fault into the shipped stalker - a wrapper with a -90 X rotation
above its mesh - and asserts that the fault is real before the fix, that the fix clears it on every
axis, that the node transform is gone, and that a second bake changes nothing.

**For the next import:** this step belongs in `scripts/import-character.mjs` before
`orientAndScale` measures the model. That function measures with node transforms applied, so it
reports a height and a footprint the player will never see - which is exactly how this shipped.

## The material, when there are no textures at all

The file carries eight materials, five of them authored `baseColorFactor [1, 1, 0, 0.498]` - yellow
and half transparent - and one embedded image, a 1x1 PNG standing in for a normal map. There is
nothing to sample.

The body is cut into named parts, so `scripts/character-material.mjs` gives each part its own
material: jacket, backpack, gloves, jeans, shoes, hair, brows, lashes, eyes, mouth, and skin for the
head, neck and arms. That is the decision, not a placeholder: it is what ships until real maps
exist, and the palette table is the single place to change when they do.
