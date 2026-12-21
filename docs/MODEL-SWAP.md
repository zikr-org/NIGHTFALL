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

## Check the clips before the mesh ships

Every clip in a creature GLB has to bottom out on the floor. A clip authored with its feet
below the origin sinks the creature; one authored above it leaves it hovering, which is
worse because nobody notices in a dark corridor.

`scripts/clip_floor.py` measures it without the game running: it skins the mesh frame by
frame through each clip's own channels, exactly as the engine does, and reports the lowest
vertex over the clip.

```
python3 scripts/clip_floor.py public/models/<creature>.glb
```

Read it as: **negative means under the floor, positive means floating**, and both are
defects. The six generated creatures are all at 0.000 today. A replacement mesh has to be
measured the same way before it goes in, because its skeleton and its clips are its own and
none of the existing offsets apply to it.

## A taller threat pose has to extend, not translate

The generator normalises every clip's lowest vertex to the floor, so raising a creature's
hips does nothing to its silhouette: the grounding pass takes the lift straight back out.
Measured, on three attempts at the stalker, nurse and patient - hips up, spine straight,
arms raised, and the pose envelope moved by 0% in height each time.

If a threat pose has to read as a different shape from the walk, the change has to come
from extending the body: a spine that straightens, a neck that reaches, arms that go past
vertical, a lunge that changes the depth. Translating the body vertically cannot work while
the grounding pass is doing its job. The crawler's scare is the working example - 0.96 m
tall walking, 2.03 m rearing - and it got there by pitching the body up about the hips,
not by lifting it.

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
