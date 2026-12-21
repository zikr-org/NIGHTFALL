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
- Base at integration review: integration/playable, then 21 commits ahead of main and 0 commits behind.
- Candidate branch comparison against main: **67 commits ahead, 0 behind**; main remains the merge base and has not been changed by this work.
- Draft integration PR: https://github.com/zikr-org/NIGHTFALL/pull/24.
- Latest verified candidate head: 47a4286bf973e1500e5ed2e04529226dcddeee8a.
- GitHub Actions run #240 / run ID 50793577770: **success** for npm ci, TypeScript typecheck, Vite production build and verify:content.
- Vercel preview deployment: dpl_DM8bHPkhTGK2djXBY97Ro1nTSJDM, **READY**.
- Preview URL: https://nightfall-ss66yim53-zikr1.vercel.app.
- Candidate work combines hospital dressing/lighting, Arabic HUD/font, dynamic touch controls, movement/breath model, six generated GLB creatures, MonsterDirector/MonsterVoices, survivor-voice/dhikr placeholder and the Night Shift Log story pickup.
- Stabilization fixes include single TouchControls disposal, hiding-aware roaming creature behavior, touch/HUD z-index correction, service-worker cache v3, Arabic font precache and extended content verification.
- CI/READY evidence is not a manual QA certificate. No physical-device testing or hands-on route completion is claimed.
- Exact source asset IDs/pages for the bundled PBR textures are absent from the asset register. The Arabic font's upstream license notice also remains unverified.
- There is no root LICENSE file. Do not imply project-wide redistribution permission until the owner approves and commits a license.

## Build and performance risks

- The last production main JS chunk was approximately 2,246.71 kB uncompressed (582.62 kB gzip).
- The integration candidate build reports approximately 2,307.57 kB minified (602.36 kB gzip). The Vite build succeeds but emits a chunk-size warning.
- Transfer size, first-frame time, model load, memory use and mobile frame-time still need measurement.
- The PWA service worker precaches the app shell, built JS/CSS and Arabic font. Optional GLB/texture cold-start offline behavior is not guaranteed until tested after an online asset load.

## Manual QA status — NOT signed off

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
