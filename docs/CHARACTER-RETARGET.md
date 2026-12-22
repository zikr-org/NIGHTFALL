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
