# NIGHTFALL — Production Deployment and Candidate Status

## Current live production — 2026-12-21

- Platform: Vercel Hobby.
- Project: nightfall.
- Repository: zikr-org/NIGHTFALL.
- Production aliases: https://nightfall-ochre.vercel.app and https://nightfall-zikr1.vercel.app.
- Latest production deployment observed: dpl_7CKT2Ae2jYi8Q8zFPYKQ74zFFcsT.
- Deployment URL: https://nightfall-qd8g7wxm6-zikr1.vercel.app.
- Deployment state: READY.
- Source branch: main.
- Source commit: cb739da271669445e52bcd9b3b3f2deef8c87f57.
- The production gameplay code was promoted by PR #17 at commit bed03aec92d5d64903d3d7ecb0fb77677b46f7; PR #19 subsequently refreshed release/QA documentation.
- Vercel runtime scan returned no errors in the selected 24-hour window at the time of verification. This is not a full gameplay test.

## Production verification already recorded

- TypeScript typecheck, Vite production build and verify:content passed in the prior main release workflow.
- PR #18 added Stalker attack line-of-sight checks before wind-up and at impact.
- PR #17 promoted the Sprint 16 player/Stalker procedural rig and safety fix.
- The production deployment reached READY and production aliases were assigned.

## Integration stabilization candidate — NOT production

- Candidate branch: release/integration-stabilization-2026-12-21.
- Base at integration review: integration/playable, then 21 commits ahead of main and 0 commits behind. The release branch now contains the integrated candidate plus stabilization commits.
- Draft integration PR: https://github.com/zikr-org/NIGHTFALL/pull/24 (base main). It is intentionally not merged.
- Verified candidate head: e658de22eb56905f6c811341b881bf6704f1b987.
- GitHub Actions run #235 / run ID 50793142460: success for npm ci, TypeScript typecheck, Vite production build and verify:content.
- Vercel preview: dpl_FT3cLQhEe4CLLcYnNTrJ1yLFoUhY, READY.
- Preview URL: https://nightfall-1ji3ft9r4-zikr1.vercel.app.
- The candidate combines hospital dressing/lighting, Arabic HUD/font, dynamic touch controls, movement/breath model, six generated GLB creatures, MonsterDirector/MonsterVoices, the survivor-voice/dhikr placeholder and the Night Shift Log story pickup.
- Candidate-only fixes include single TouchControls disposal, hiding-aware roaming creature behavior, touch/HUD z-index correction, service-worker cache v3, Arabic font precache and extended content verification.
- CI/READY evidence is not a manual QA certificate. No physical-device testing or hands-on route completion is claimed.
- A comment in HospitalLook.ts claims the bundled PBR textures are CC0 ambientCG assets, but exact source asset IDs/pages are absent from the current asset register. This provenance gate remains open.
- The Arabic font's exact upstream source/license record is not yet in the repository.
- There is no root LICENSE file. Do not imply project-wide redistribution permission until the owner approves and commits a license.

## Build and performance risks

- The last production main JS chunk was approximately 2,246.71 kB uncompressed (582.62 kB gzip).
- The integration candidate build reports approximately 2,307.57 kB minified (602.36 kB gzip). The Vite build succeeds but emits a chunk-size warning.
- The candidate adds six GLBs, PBR textures and an Arabic font. Transfer size, first-frame time, model load, memory use and mobile frame-time need measurement.
- The PWA service worker precaches the app shell, built JS/CSS and Arabic font. Optional GLB/texture cold-start offline behavior is not guaranteed until tested after an online asset load.

## Manual QA status — NOT signed off

The existing production promotion was authorized before all hands-on checks were complete. That was a release-risk decision, not manual QA approval. The integration candidate has the same rule: CI and Vercel READY do not close hands-on checks.

Open checks:
- full desktop gameplay from fresh run to exit;
- checkpoint/reload/death recovery;
- touch movement and camera on an actual phone;
- Stalker attack fairness and creature encounter counterplay;
- model/texture/font loading and visible fallback behavior in a real browser;
- audio, Arabic voice placeholder behavior and Reduced Motion;
- PWA install, cache update and airplane-mode reload;
- asset provenance and project license decision.

Do not promote the integration candidate to production until RELEASE-CHECKLIST.md is signed.

## Runtime and integrations

- Saves and accessibility preferences are browser-local.
- Supabase, Cloudinary and Cloudflare are not configured as runtime dependencies.
- Vercel remains the current hosting platform.
- No final recorded human voice pack or motion-capture asset is included.
