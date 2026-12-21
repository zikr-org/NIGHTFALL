# Swapping a monster's body

The six creatures are behaviour, sound, spawn and movement in code. The body is a file.
Replacing the body must not touch any of the rest.

## The swap, in four steps

1. Put the GLB in `public/models/`, named for the creature it becomes.
2. Point that creature's `modelUrl` at it in `src/game/systems/MonsterRoster.ts`. One line.
3. If the body is not already the right size, set `targetHeight` in metres on the same
   definition. The loader measures the model and scales it to that height.
4. If the body faces a different way, set `modelYawDeg`. Movement, sounds, spawn point,
   threat lines, the eye cue and the floor grounding all keep working untouched.

Nothing else in the definition changes. `scale` stays 1 when `targetHeight` is set.

## What a replacement model has to satisfy

**File format**
- One `.glb` with its texture embedded. A `.gltf` with sidecar `.bin` or `.png` will not
  load: the loader fetches a single file.
- Plain glTF 2.0. No Draco compression and no meshopt: this engine build fails on both
  (a real download failed with `glTF buffer view 0 is meshopt compressed`).
- No lights, cameras, colliders or physics bodies. They are ignored, and they bloat the file.

**Rig and animation**
- A skinned mesh with an armature. There is **no retargeting in this project**: we do not
  transfer our clips onto someone else's skeleton. We play the clips inside the GLB, so
  **the GLB must contain its own animation**.
- At minimum one idle clip. Ideally four: idle, walk or crawl, chase or run, and a scare
  or attack.
- Clip names are matched by meaning, not exactly: `Idle`, `idle_01`, `Idle_A`, `Walk`,
  `Crawl`, `Run`, `Chase`, `Scream`, `Roar` all resolve. Case and punctuation are ignored.
- Bone names are free. Four bone influences per vertex or fewer, 120 bones or fewer.
- Root motion should be baked out or kept tiny; the game moves the entity itself.

**Budget, per creature**
- Triangles: 25k or fewer for the five roaming creatures, 40k for the antagonist (it gets
  closest to the camera).
- One material, one texture, 2K maximum (1K preferred).
- 8 MB per GLB. All six are resident at once.

**Orientation and scale**
- Y up, any consistent unit (`targetHeight` handles the unit).
- Facing +Z or -Z; anything else needs `modelYawDeg`.
- Origin anywhere: the loader grounds the model by measuring its lowest vertex.

## What fails silently, and what now says so

| Symptom | Cause | Evidence |
|---|---|---|
| Creature holds one pose and never changes | no clip matched a state | console: `no "hunt" clip in ...; it will hold its pose for that state` |
| Creature is a still mannequin | model has no skin or no clips | console: `clips idle=MISSING move=MISSING ...` |
| Grey or white body | textures not embedded in the GLB | console: `model failed to load`, or a flat body in the scene |
| Primitive greybox stands in for the creature | GLB failed to load (Draco, meshopt, sidecar files) | console: `model failed to load, keeping primitive` |
| 20 m giant, or a creature the size of a cat | model authored in another unit | console: `fitted to X m from Y m` when `targetHeight` is set |
| Limbs folding wrong | more than four bone influences | visible immediately |

Every load prints the mapping it settled on:

```
[monsters] crawler: clips idle=idle move=walk hunt=chase scare=scare
```

A swap is acceptable when that line has no `MISSING` and the creature stands on the floor
in a screenshot.

## Audio

Nobody has heard any of the creature audio yet. All of it is synthesised at runtime in
WebAudio, nothing is recorded, and no one has listened on a device. Treat the sound design
as unverified until someone plays it with headphones.
