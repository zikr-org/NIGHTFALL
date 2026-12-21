# NIGHTFALL — Production Deployment and Candidate Status

## Current live production — 2026-12-21

- Platform: Vercel Hobby.
- Project: nightfall.
- Repository: zikr-org/NIGHTFALL.
- Production aliases: https://nightfall-ochre.vercel.app and https://nightfall-zikr1.vercel.app.
- Latest Vercel deployment observed: dpl_7CKT2Ae2jYi8Q8zFPYKQ74zFFcsT.
- Deployment URL: https://nightfall-qd8g7wxm6-zikr1.vercel.app.
- Deployment state: READY.
- Source branch: main.
- Source commit: cb739da271669445e52bcd9b3b3f2deef8c87f57.
- The production gameplay code was promoted by PR #17 at commit bed03aec92d5d64903d3d7ecb0fb77677b46f7cb; PR #19 subsequently refreshed release/QA documentation.
- Vercel runtime scan returned no errors in the selected 24-hour window at the time of verification. This is not a full gameplay test.

## Production verification already recorded

- TypeScript typecheck, Vite production build and verify:content passed in the release workflow for the prior main release.
- PR #18 added Stalker attack line-of-sight checks before wind-up and at impact.
- PR #17 promoted the Sprint 16 player/Stalker procedural rig and safety fix.
- The deployment reached READY and production aliases were assigned.

## Integration stabilization candidate — NOT production

- Candidate branch: release/integration-stabilization-2026-12-21.
- Base: integration/playable, which was verified as 21 commits ahead of main and 0 commits behind at integration review time.
- The candidate combines the hospital dressing/lighting pass, Arabic HUD and font, dynamic touch controls, movement/breath model, six generated GLB creatures, MonsterDirector/MonsterVoices, automatic survivor voice/dhikr prototype and related docs.
- Candidate-only maintenance already made: remove duplicate TouchControls.destroy() call, extend static validation, update README, character/AI/animation/asset architecture docs, add STORY-BIBLE and Sprints 17–22 roadmap.
- Candidate is not deployed to production, has not received CI sign-off in this stabilization pass, and has not completed device/audio/offline QA.
- A comment in HospitalLook.ts claims the bundled PBR textures are CC0 ambientCG assets, but the exact source asset IDs/pages are absent from the current repository asset register. This provenance gate remains open.
- There is no root LICENSE file in the repository. Do not imply project-wide redistribution permission until the owner approves and commits a license.

## Build and performance risks

- The last production report recorded a main JS chunk of approximately 2,246.71 kB uncompressed (582.62 kB gzip). It built successfully but needs splitting and performance work.
- The integration candidate adds several GLBs, textures and a font. Its bundle, transfer size, first-frame time and mobile memory use must be measured independently.
- The PWA service worker caches the app shell and built JS/CSS; optional model/texture cold-start offline behavior is not guaranteed until tested after an online asset load.

## Manual QA status — NOT signed off

The existing release promotion was authorized before all hands-on checks were complete. That was a release-risk decision, not a manual QA approval.

The current checklist remains open for:
- full desktop gameplay from fresh run to exit;
- checkpoint/reload/death recovery;
- touch movement and camera on an actual phone;
- Stalker attack fairness and creature encounter counterplay;
- audio, Arabic voice placeholder behavior and Reduced Motion;
- PWA install, cache update and airplane-mode reload;
- asset provenance and project license decision.

Do not mark the candidate production-ready based only on a green CI result or Vercel READY state.

## Runtime and integrations

- Saves and accessibility preferences are browser-local.
- Supabase, Cloudinary and Cloudflare are not configured as runtime dependencies.
- Vercel remains the current hosting platform.
- No final recorded human voice pack or motion-capture asset is included.
