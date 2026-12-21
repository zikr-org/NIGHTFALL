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
- Three in-world story documents: Patient Note, Night Shift Log and Substation Incident Report.
- Story Bible, Sprints 17–22 roadmap and updated character, AI, animation, asset, architecture, deployment and QA documentation.

## Stabilization changes made on this branch

- Removed a duplicate TouchControls.destroy() call from Game.destroy().
- Extended verify:content to check touch wiring, single disposal, creature roster, GLB files, hospital texture paths and the Arabic font.
- Roaming creatures now suppress visual detection when the player is hidden and retreat from active encounters to their authored zones.
- Corrected touch input z-order so virtual controls stay above the canvas while the HUD's action/settings/audio buttons remain clickable.
- Advanced the service-worker shell cache to v3 and precached the Arabic font explicitly.
- Added the Night Shift Log pickup and its Arabic recovered-document content at the nurses' station.
- Preserved authored paragraph breaks in found documents and added regression checks.
- Replaced stale README status with a source-of-record for the integration candidate.
- Added STORY-BIBLE.md, ROADMAP-17-22.md and SPRINT-17.md.
- Updated character, creature, AI, animation, architecture, GDD, asset, deployment and QA docs to match the candidate's real implementation and limits.

## Automated verification — passed

- Candidate head: e658de22eb56905f6c811341b881bf6704f1b987.
- GitHub Actions run #235 / run ID 50793142460: **success**.
- Passed steps: npm ci, TypeScript typecheck, Vite production build and verify:content.
- Vercel preview deployment: dpl_FT3cLQhEe4CLLcYnNTrJ1yLFoUhY.
- Preview URL: https://nightfall-1ji3ft9r4-zikr1.vercel.app
- Preview state: **READY**.
- This verifies dependency installation, static/build validation and deployment readiness. It does not constitute a manual game-play QA sign-off.
- Main/production remains unchanged on its existing release.

## Limits and open gates

- No manual desktop or physical-phone test is claimed.
- The five roaming creatures are prototypes using a shared loop, not five completed bespoke AI systems.
- The player remains a procedural primitive rig; generated enemy models are not final realistic production art.
- The exact source IDs/pages for the generic concrete/metal/tile texture files are not recorded in the repository asset register.
- The Arabic font's exact upstream license notice must be verified and retained.
- The repository has no root LICENSE file; the project owner must approve a license before redistribution claims.
- Final human voice recording and review of religious text have not been completed.
- The main JS bundle is approximately 2.3 MB minified (about 602 KB gzip) in the integration candidate and requires measured code-splitting/performance work.
- Actual browser rendering, individual model loads, audio behavior, physical touch controls and offline behavior remain manual test items.

## Acceptance

1. [x] npm ci, typecheck, production build and verify:content pass on the candidate.
2. [x] Vercel preview reaches READY.
3. [ ] Open and manually inspect the preview in desktop browser.
4. [ ] Test Stalker LOS/attack, creature counterplay, full route and save/reload.
5. [ ] Physical touch-device route passes without keyboard fallback.
6. [ ] Audio, Reduced Motion, PWA and offline tests are recorded.
7. [ ] Asset provenance and project-wide license decisions are resolved before public redistribution.
8. [ ] Only after all release gates pass may this candidate be promoted to main.
