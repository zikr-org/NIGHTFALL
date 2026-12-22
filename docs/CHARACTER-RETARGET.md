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

## What it reports rather than hides

On a rig with no toe joints it prints the exact degrees of toe-off lost per clip (25.3 on the walk,
50.8 on the crouch), so the loss is a number in the report rather than a surprise on screen.

## Known limitations

- **`--rest-correction` over-corrects badly on A-posed rigs** - hands land about 1.2 m from the
  pelvis - so it defaults to off. If the character we buy turns out to be A-posed, that option is
  the piece to finish before using it.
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
