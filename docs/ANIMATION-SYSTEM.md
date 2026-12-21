# NIGHTFALL — Animation System

## Current integration candidate

NIGHTFALL now has two animation paths. They are deliberately different and must not be described as one finished rigging system.

### Player

- CharacterRigSystem builds a low-poly player from PlayCanvas primitives.
- Arms, legs and head move procedurally from movement and sprint state.
- Reduced Motion resets the procedural motion.
- The player does not yet use an imported skeletal GLB or authored animation clips.

### THE STALKER and roaming creatures

- The generated GLB pipeline creates a model, skin/skeleton, texture atlas and named animation clips for six creature definitions.
- MonsterModelSystem loads the container and instantiates the render entity.
- Clips are assigned and selected by name (idle, walk/move, chase/approach, scare and related per-creature clip names).
- A primitive stand-in remains visible until the GLB has loaded; a failed load leaves the fallback rather than an empty scene.
- Eyes are separate state-driven emissive geometry, enabled for hunt/scare.
- Stalker locomotion remains owned by StalkerAISystem; the five additional creature prototypes are driven by MonsterDirector.

## Current limitations

- The generated GLB models are original code-generated prototypes, not final realistic hero assets.
- The player's rig remains procedural.
- The enemy state graph is limited to named clip switching; it is not yet a fully authored layered animation state graph with blends for every edge case.
- No motion capture, foot locking, cloth simulation or face animation.
- No final crouch/crawl/door interaction/death animation set for the player.
- The creature encounter behavior is not equivalent to a production animation/AI pipeline.
- Visual review under flashlight, shadows, different camera distances and mobile frame budgets remains required.

## Upgrade path

1. Lock scale, pivots, forward axis (-Z), and skeleton/clip naming conventions.
2. Inspect generated models in-game, not only in Blender or a GLB viewer.
3. Replace selected prototypes only with license-verified assets that improve the intended silhouette.
4. Introduce explicit state graphs and blended transitions for locomotion, attack wind-up, hit, stun and recovery.
5. Add foot locking and ground-contact tests; inspect penetration at sprint stride and uneven camera angles.
6. Add player crouch/crawl and object interaction clips only when the corresponding mechanics are implemented.
7. Keep Reduced Motion and a robust model fallback throughout.

## Acceptance

A model is not complete because a GLB exists or loads. It must have readable silhouette, correct facing, working named clips, correct floor contact, no camera/collider regression, a verified license record, and an acceptable frame-time impact on desktop and mobile.