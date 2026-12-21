# NIGHTFALL — Sprint 21: Character and Animation Quality

**Status:** partially prepared; final authored character assets and production animation acceptance are blocked.

## Current verified baseline

- The playable Survivor uses an original low-poly procedural rig built in `src/game/systems/CharacterRigSystem.ts`.
- Player locomotion currently uses procedural arm/leg swing and head motion.
- The Survivor has no imported skeletal GLB, authored animation clips, motion capture, facial rig, crouch/crawl set, interaction set or death animation.
- Six generated GLB creature models exist and are loaded through `MonsterModelSystem`; they are prototypes, not final realistic hero assets.
- Primitive fallbacks remain in place so missing models do not create empty encounters.
- Reduced Motion suppresses player procedural motion and slows creature clip playback.

## Work completed in this integration candidate

- Unified player/enemy model scale and kept the player and creature pipelines explicitly separate in the animation documentation.
- Preserved model-name clip lookup and fallback rendering for generated creatures.
- Added creature-specific behavior states that select the existing named clips without inventing unsupported motion-capture data.
- Updated Character Bible and Animation System docs to state what exists and what is still a placeholder.
- Added manual acceptance criteria for gameplay lighting, flashlight falloff, floor contact, camera clearance, animation transitions and mobile performance.

## Blocker

Blender Bridge returned an account entitlement message asking the owner to review the trial/subscription before continuing. No Blender scene creation, final character sculpt, rigging, animation authoring or GLB export was completed in this pass. Do not claim otherwise.

## Remaining implementation and acceptance

- [ ] Restore Blender Bridge account access and confirm a compatible Blender 4.2+ installation/extension.
- [ ] Approve a visual reference and art direction for the unnamed Survivor without changing the character's narrative continuity.
- [ ] Create and export a final Survivor GLB with a named skeletal rig and idle/walk/run/turn clips.
- [ ] Add crouch/crawl, door interaction, hit/stun, scare and death animations only when the corresponding mechanics are implemented.
- [ ] Review all six creature GLBs and decide which should be replaced or refined.
- [ ] Record source files, generator version, model scale, forward axis, materials and redistribution rights.
- [ ] Validate GLB loads, fallback behavior, clip names, ground contact, face/eye cues, flashlight readability and collision clearance in the game.
- [ ] Profile frame time and memory on desktop and a representative physical phone.
- [ ] Keep Reduced Motion behavior meaningful across every new animation state.

## Exit criteria

Sprint 21 is complete only when the final player model and required clips exist in the repository, load in the runtime, have verified asset rights, pass visual/animation checks and stay within the performance budget. A generated placeholder or successful TypeScript build alone is not acceptance evidence.
