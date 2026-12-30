# NIGHTFALL — Companion implementation

**Branch:** `feature/companion-lilian`
**Date:** 22 December 2026
**Design source:** the approved Lilian document (12 sections, delivered 21 December). This file records what is actually in the build, and what is not.

## What is in the build

- **Her model.** `src/game/systems/CompanionRig.ts` builds her from the same shared PlayCanvas primitives as the player and the Stalker: 1.6 m against the Stalker's 1.9 m, narrow shoulders, dark overalls, dark hair tied back, one hi-vis band across the chest, back and right sleeve. The band is emissive, so the player's flashlight is what makes her visible.
- **Her walk.** `CompanionRigAnimator` gives her a hitch: the right leg swings 0.8 of the left and the right foot lands softer, so the rhythm alone identifies her. Reduced Motion stops all of it and leaves her standing.
- **The meeting.** A linen store now stands in the undercroft corridor at z -29.4 to -32.0, x -2.05 to -0.15, with a steel shelf collapsed against its door. The prompt is `PRY THE DOOR OPEN · IT WILL BE LOUD`. Forcing it hides the door and the shelf, collapses both colliders, plays the metal cue, flickers the corridor light, and calls `StalkerAISystem.disturb()`, so the noise pulls the Stalker to the undercroft.
- **Orders.** `FOLLOW`, `WAIT`, `GUIDE`, on the companion chip. Follow trails 1.7 m behind and 0.55 m to the left, catches up rather than getting lost, and waits without being left behind for more than 20 seconds.
- **Silence, in three grades.** `talking` in the clear, `quiet` when the Stalker is investigating or searching within 14 m (she slows and stops talking), `silent` in a chase or within 6 m (she freezes, no footsteps, no voice). The chip reads `SILENT` when that happens.
- **Fear coupling.** `CompanionSystem.fearMultiplier` returns 0.85 while she is close and talking, 1.0 while she is quiet or silent, and 1.15 when she is not there. Nothing consumes it yet: the dhikr/fear system lives on `feature/dhikr-mechanic`, and that branch should read this getter rather than duplicating it.
- **Her voice.** `src/game/systems/CompanionVoice.ts` holds ten lines in Egyptian colloquial Arabic with English glosses. They render as a subtitle with a `PLACEHOLDER VOICE` tag, and speak through the browser's Arabic voice at rate 0.86 with no pitch shift and no filter. The subtitle is the source of truth; speech is best effort.
- **Reactions.** She speaks on the first sight of the Stalker, on a chase starting, when a chase ends, on each order, and once through the door when the player comes near and once if he walks away.

## Red line, as built

Her lines contain no Quran and no formula from Layl's dhikr set. `verify:content` now fails the build if `بسم الله الرحمن الرحيم`, `قل هو الله أحد` or `حسبي الله لا إله إلا هو` appears in `CompanionVoice.ts`. Nothing about her is processed, pitched or filtered.

## Ported onto integration/playable

This work was written against `main` and rebased onto `integration/playable` (f5774eb), which had already absorbed the first three companion commits. The port kept her features and took the integration branch's architecture where the two disagreed: the new `StalkerAwareness.playerNoise` field stays, and `breathHeld` sits beside it so her held breath zeroes the hearing range whatever his noise is. The audio path was rewritten for the shared bus and the twelve WAVs were deleted.

## What is not in the build

- **Death.** No downed state, no 12-second window, no second down, no autosave on death. She cannot die yet, which means the sacrifice stair and the walk-away death in the design are not implemented.
- **The two missions** (the file at the nurses' station, the chute in the laundry corridor) and the character switch. The laundry corridor does not exist until Sprint 09.
- **Save state.** She is not in the checkpoint record. Reloading a save puts her back behind the door even if she had been rescued. The v2 companion block is designed but not written.
- **Hold the light.** She has no torch and cannot take Layl's, so the third order is `GUIDE`: she walks 2.6 m ahead so her band leads him. The light transfer needs a hook in `FlashlightSystem`.
- **Yassin, the stair and the endings.**

## Deviations from the design, and why

1. **Primitives, not a generated GLB.** The Stalker's GLB generator exists only on another agent's local branch and is not in `main`. Her rig is built the same way the player and the Stalker are built in this repository today, so it works in the current build. When the GLB pipeline lands, `CompanionRig.ts` is the only file to replace.
2. **Guide instead of hold the light**, as above.
3. **One name beat, not two.** With no dialogue input, she introduces herself in one line. The three-beat exchange (`اسمك إيه؟` / `ليل.` / `ليل… ماشي يا ليل`) needs the dialogue runner that the dhikr branch's voice queue will provide.

## Verification

- `npm run typecheck` passes.
- `npm run build` passes.
- `npm run verify:content` passes, with new guards for the companion UI, the level placement, the game-loop wiring, Reduced Motion and the Quran red line.
- Captured in a real browser at 1280x720 and 390x844: the meeting, a close-up, the silent reaction with the Stalker placed next to her, and the phone layout. Panel state read back as `WAITING`, `SILENT`, `FOLLOWING`, and the fear multiplier as 0.85 while talking and 1.0 while silent.

## Her body, as of b992965

`nf_companion_v2.glb`, md5 e8284aa02f74ac43f61c605ad79ab654, 2,097,544 B: 6 meshes, 9 materials, 8
images, 52 joints, 13 clips, 299 channels, 35,278 triangles, feet at 0.0000. The load path is a fixed
name, `COMPANION_MODEL_URL = "/models/nf_companion_v2.glb"` at `CompanionRig.ts:122` - the bundles
carry the same literal, so replacing the file is the whole change and no manifest moves.

**Why adding shoes LOWERED the triangle count by 400** (35,678 to 35,278). Shoes03 carries an mhclo
delete-mask that removes the body geometry it covers below Y 0.210 and the toenail mesh - the same
mechanism that already removes her body under the jeans and the coat. Read out of both files and
compared mesh by mesh: the body mesh loses 4,528 triangles (4,128 of foot, 400 of toenail) and shoes03
adds 4,128, so the net is -400. Nothing else changed: lips, fingernails, ears, hair, tee, coat and the
low-poly mesh are identical counts.

A file-level fact worth keeping, because it cost a lane an afternoon: its worktree was cut at 43518bc,
before main moved this constant to the v2 name, so its own harness kept requesting an older file and
reported a hashed name that exists nowhere in this tree. The name in this tree is v2 and always has
been since the swap.
