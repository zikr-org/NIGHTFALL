# Sprint 17 — Integration and Stabilization Candidate

## Goal

Bring the separate integration work into one coherent release candidate without changing the stable production branch until automated and manual acceptance gates pass.

## Candidate scope assembled

- Arabic RTL HUD, story-note presentation, fear meter and voice subtitle/status display.
- Dynamic touch movement stick with a separate camera-look pointer.
- Shared movement model for keyboard and touch, sprint/breath feedback and camera collision handling.
- Hospital dressing, lighting and PBR texture loader with a flat-material fallback.
- Generated GLB pipeline for THE STALKER plus Crawler, Presence, Nurse, Patient and Warden.
- MonsterModelSystem with named clip selection and primitive fallback.
- MonsterDirector prototype with zone leash, line-of-sight checks and a shared presence/notice/hunt/scare/retreat loop for five roaming creatures.
- Procedural positional MonsterVoices and automatic survivor-voice/dhikr prototype.
- Updated story, character, AI, animation, asset, architecture, deployment and release documentation.

## Stabilization changes made on this branch

- Removed a duplicate TouchControls.destroy() call from Game.destroy().
- Extended verify:content to check touch wiring, single disposal, creature roster, GLB files, hospital texture paths and the Arabic font.
- Replaced the stale README status with a source-of-record for the integration candidate.
- Added STORY-BIBLE.md and ROADMAP-17-22.md.
- Updated the Character Bible, creature design, AI, animation, architecture, GDD, asset register and release checklist to match the candidate implementation and known limits.
- Separated the live production deployment record from the unapproved candidate status.

## Limits and open gates

- The candidate has not yet passed this stabilization branch's CI run.
- No manual desktop or physical-phone test is claimed.
- The five roaming creatures are prototypes using a shared loop, not five completed bespoke AI systems.
- The player remains a procedural primitive rig; generated enemy models are not final realistic production art.
- The exact source IDs/pages for the generic concrete/metal/tile texture files are not recorded in the repository asset register.
- The Arabic font's exact upstream license notice must be verified and retained.
- The repository has no root LICENSE file; the project owner must approve a license before redistribution claims.
- Final human voice recording and review of religious text have not been completed.
- The main JS bundle and mobile asset memory still need measured optimization.

## Acceptance

1. npm ci, typecheck, production build and verify:content pass on the candidate.
2. Vercel preview reaches READY and loads all model/texture/font paths.
3. Desktop route, Stalker LOS/attack, creature encounter and save/reload tests pass.
4. Physical touch-device route passes without keyboard fallback.
5. Audio, Reduced Motion, PWA and offline tests are recorded.
6. Asset provenance and project-wide license decisions are resolved before public redistribution.
7. Only then can this candidate be promoted to main.
