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
- Candidate branch comparison against main: **145 commits ahead, 0 behind** at the last recorded comparison; main remains the merge base and has not been changed by this work.
- Draft integration PR: https://github.com/zikr-org/NIGHTFALL/pull/24.
- The current candidate branch head is maintained in PR #24; this deployment note keeps the validation baseline separate from subsequent documentation-only commits.
- GitHub Actions run #352 / run ID `50804440664`: **success** for npm ci, TypeScript typecheck, Vite production build and verify:content on validation baseline commit `b28827b49e5130f30a3346d7ac4ff7b9f40224a9`, including the retained Noto Arabic OFL notice check. Later PR commits update release documentation and QA handoffs only.
- Runtime code commit: `a3f06b03d8b30601bcf18c7b23bbc559badf3c1e`.
- Vercel preview deployment: `dpl_6jLH22Uhoujh8viPERFg2X6UEdp9`, **READY**.
- Preview URL: https://nightfall-as76hpzjz-zikr1.vercel.app.
- Later commits after the runtime code commit add third-party license text, verifier coverage and documentation/QA handoffs; no gameplay runtime code changed after that preview. Vercel's build-rate limit blocked a fresh docs/test-only deployment; the READY preview still reflects the latest gameplay runtime.
- Candidate work includes hospital dressing/lighting, Arabic HUD/font, dynamic touch controls, movement/breath model, six generated GLB creature prototypes, creature-specific behavior prototypes, survivor-voice/dhikr placeholder and the Night Shift Log story pickup.
- Stabilization fixes include single TouchControls disposal, hiding-aware roaming creature behavior, touch/HUD z-index correction, service-worker cache v3, Arabic font precache and extended content verification.
- Specialized creature passes: Nurse last-known investigation with a hard timeout; Crawler recoil inside the active flashlight cone with AABB occlusion; Patient freezes while directly viewed and cannot enter notice while watched; Warden telegraphs for 1.5 seconds, charges the last-known position and recovers for 1.35 seconds; Presence has no footstep transients and keeps its spatial drone identity.
- Creature rules remain prototypes pending route, fairness and physical gameplay tests. Warden has no full multi-room environmental boss sequence; Presence's final narrative/gameplay role remains unapproved.
- Remote preview endpoint checks returned HTTP 200 for the shell, manifest, service worker, all six GLBs, all six texture files and Arabic font with expected MIME types. This confirms HTTP delivery only, not 3D decoding or visible in-game rendering.
- CI/READY evidence is not a manual QA certificate. No physical-device testing or hands-on route completion is claimed.
- Exact source asset IDs/pages for the bundled PBR textures are absent from the asset register. Official Noto Arabic SIL OFL 1.1 text is retained at `third_party/licenses/NotoArabic-OFL.txt`; the exact bundled WOFF2 release and hash still need to be matched.
- There is no root LICENSE file. Do not imply project-wide redistribution permission until the owner approves and commits a license.

## Build and performance risks

- The last production main JS chunk was approximately 2,246.71 kB uncompressed (582.62 kB gzip).
- The earlier integration candidate build reports approximately 2,307.57 kB minified (602.36 kB gzip). The latest code-splitting pass measured entry 1.78 KB, Game module 94.78 KB and PlayCanvas 2,185.98 KB minified (564.82 KB gzip). The Vite build succeeds but emits a chunk-size warning.
- Transfer size, first-frame time, model load, memory use and mobile frame-time still need measurement.
- The PWA service worker precaches the app shell, built JS/CSS and Arabic font. Optional GLB/texture cold-start offline behavior is not guaranteed until tested after an online asset load.

## Manual QA status — NOT signed off

Open checks:
- full desktop gameplay from fresh run to exit;
- checkpoint/reload/death recovery;
- touch movement and camera on an actual phone;
- Stalker attack fairness and creature encounter counterplay (including Nurse timeout, Crawler beam response, Patient gaze response, Warden charge/recovery and Presence audio);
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
