# NIGHTFALL — Character import

How an outside model becomes a NIGHTFALL character. The runtime contract lives in
`src/game/systems/MonsterRoster.ts` (per-character fields) and
`src/game/systems/clipNames.ts` (how a clip name is resolved). This document covers the
offline step that makes a downloaded file fit that contract.

## Why a conversion step exists

A model from a marketplace is authored for a renderer, not for this game. In practice it
arrives with all of the following wrong at once:

- bone names in the vendor's convention (`mixamorig:Hips`, `Bip01 L Thigh`);
- units in centimetres, so the character is 197 m tall;
- the face on +Z, where the game's characters face -Z;
- one clip called `Armature|Walk`, where the game asks for idle, walk and chase;
- far more triangles than a browser scene can spend on one creature.

Loading that at runtime and hoping is how a corridor ends up with an invisible or
exploded monster. The conversion happens once, offline, and writes a report.

## Usage

```bash
npm run import:character -- <input.glb> --id stalker [options]
```

| Option | Meaning |
|---|---|
| `--id <monsterId>` | which character this becomes; sets the default triangle cap |
| `--out <path>` | output GLB, default `public/models/<id>.glb` |
| `--report <path>` | report JSON, default `reports/character-import/<id>.json` |
| `--budget <n>` | triangle cap; default 40000 for the stalker, 25000 for everything else |
| `--height <m>` | rescale to this height |
| `--yaw <deg>` | force the facing correction instead of detecting it |
| `--keep-clips` | report the clips, do not rename or derive any |
| `--register <csv>` | the licence register; validated first, and the row decides the expected triangle count |
| `--expect-triangles <n>` | fail when the file disagrees with the page count |
| `--max-bytes <n>` | GLB size cap, default 8 MB |
| `--max-texture <n>` | texture cap, default 2048 px |
| `--dry-run` | analyse and report, write no GLB |

The exit code is non-zero when a check fails, so the command can gate a merge.

## What it does, in order

1. **Reads the file twice.** Once with glTF Transform, and once with a small independent
   reader that counts triangles, texture sizes and clips straight out of the binary. The
   numbers in the report come from the second reader, so a tool cannot report its own
   success.
2. **Maps the skeleton** onto the 21 joints every NIGHTFALL character shares. Joints are
   addressed by index in both skinning weights and animation channels, so renaming cannot
   break the bind and nothing is re-weighted. A joint that already carries a canonical
   name is never touched. Roles are read from the name, in an order that puts `forearm`
   before `arm` and `lowerleg` before `leg`; the topmost joint above the hips becomes
   `root`.
3. **Puts the model in the game's frame.** A wrapper node carries a uniform scale and a
   yaw correction, so the model's own nodes keep the transforms its animation was
   authored against. Height is measured with node transforms applied. A height outside
   0.25-4.5 m is treated as a unit error and rescaled. Facing is detected from the jaw's
   offset from the head, which is the same convention the shipped rig uses (jaw on -Z).
4. **Normalises the clips.** Names are resolved with the vocabulary in `clipNames.ts`,
   read out of the TypeScript at run time so the two cannot drift, and renamed to
   `idle` / `walk` / `chase` / `scare`. A model with one clip gets the missing ones
   derived by retiming, and the report records every derived clip with its source and
   factor. A derived clip is a placeholder with the right tempo, not a real run cycle;
   the report says so rather than hiding it.
5. **Decimates, skeleton preserved.** Runs after the rename, so nothing can rename a
   simplified joint out from under the weights. `weld` + `simplify` keep `JOINTS_0` and
   `WEIGHTS_0`.
6. **Verifies the written file**, not the in-memory document: triangle count against the
   cap, joint count, every required bone present, every primitive still skinned, joint
   indices inside the skeleton, inverse bind matrix count, animation inputs carrying
   min/max, materials and textures still there, and the measured height of the output.

## After importing

Add the model to `public/models/LICENSES.md` first — the file's own rules say a model
that is not in that table does not ship, and a CC-BY model needs its credit on screen in
the credits panel and the pause menu in the same commit.

Then point `modelUrl` in `src/game/systems/MonsterRoster.ts` at the new file. The runtime
already fits the model to `targetHeight`, applies `modelYawDeg`, grounds it, and resolves
clips by meaning, so no other field needs to change for a straight body swap.

## The licence register

`public/models/LICENSES.md` is the rule and the register CSV is the data. Pass it with
`--register` and the importer refuses to work on a file that is not cleared:

```bash
npm run check:register -- /downloads/NIGHTFALL-model-licence-register-r3.csv
npm run import:character -- nf_monster_stalker.glb --id nf_monster_stalker --register <csv>
```

The register is validated before the file is touched. It fails when an `in_use` row has
no planned file name, when two `in_use` rows claim the same role, when a `removed` row
still names a file, when a row has no licence, licence URL or source URL, or when the
status is neither `in_use` nor `removed`. The duplicate-role rule is the important one:
the register lists a role twice when a model was replaced, so a script that ignores the
status column finds a conflict instead of quietly picking the model that was dropped.

The row also supplies the expected triangle count, so the import fails on a disagreement
with the page rather than trusting either number, and the report carries the exact credit
line the credits panel has to show for that model.

## Checking the pipeline itself

```bash
npm run test:import
```

This builds a fixture that looks like a real download — Mixamo bone names, centimetre
units, the face on +Z, one clip, over budget — from the shipped `stalker.glb`, runs the
importer over it, and asserts what came out. It is the regression test for this script;
run it after any change to the mapping or the decimation.

## Triangle caps

25000 per character, 40000 for the stalker. The shipped six are between 6071 and 11948
triangles, so the caps leave room for a scanned replacement without doubling the scene's
character cost. `MonsterModelSystem.TRIANGLE_BUDGET` is still 150000 and is a different
number on purpose: it is the runtime's hard refusal, not the art budget.
