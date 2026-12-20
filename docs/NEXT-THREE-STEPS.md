# NIGHTFALL — Next Three Steps (Sprint 08–10)
Date: 2026-12-20
Repository: https://github.com/zikr-org/NIGHTFALL
Baseline: main/develop at 864dde73323dc693a9ac597a4111cc964e4c92a0 (verified before this planning commit).

## Scope and sequencing
These are the next three sequential milestones after Sprint 07. This file is the implementation brief and acceptance contract; it does not claim that game code, Blender assets, a deployment, or external service resources have already been delivered.

## Step 1 — Sprint 08: Hospital Visual Polish
Goal: replace the bare graybox look without compromising navigation or performance.
- Build a modular environmental art pass: wall/floor material variants, ceiling fixtures, emergency signage, damaged doors, bedside equipment, wheelchairs, carts, curtains, medical clutter, decals, grime and water damage.
- Establish a consistent material palette: desaturated hospital green/blue, dirty off-white, oxidized metal, restrained emergency red; use roughness/normal detail rather than excessive geometry.
- Improve lighting: baked/static fill where possible, selective flicker near security corridor, readable flashlight falloff, controlled exposure and fog.
- Add a reusable prop/decoration placement layer and keep colliders simple and separate from render meshes.
- Stalker visual pass: silhouette readability, material contrast, emissive/reflective eye cue only when justified by threat state; preserve simple geometry budget until a final rig is available.
- Acceptance: no blocked critical paths; all pickups/interactions remain reachable; no new TypeScript/build errors; target 60 FPS desktop and a documented mobile fallback target of 30 FPS on representative devices; reduced-motion remains respected; lighting must not hide interaction prompts.
- Deliverables: updated graybox scene, reusable prop prefabs, screenshot set, art/performance notes.

## Step 2 — Sprint 09: New Playable Area / Chapter Expansion
Goal: extend the playable slice beyond the initial hospital wing with a second connected zone.
- Area: underground service level / generator & laundry corridor.
- Route: security gate → service stair/elevator transition → generator room → laundry corridor → maintenance exit.
- Core mechanic: restore auxiliary power by routing a fuse and balancing a limited-power panel; use existing inventory/interactions and objective tracker rather than creating duplicate systems.
- Add environmental storytelling: outage logs, patient tags, broken intercom, abandoned trolley, emergency lighting and a safe checkpoint before the new threat beat.
- Reuse the Stalker AI with configurable patrol nodes and threat tuning; avoid scripting a guaranteed chase that makes the area non-replayable.
- Persist the new area unlock, puzzle state, checkpoint and collected items with backward-compatible save migration from nightfall.checkpoint.v1.
- Acceptance: complete start-to-exit traversal; every objective can be completed; no softlocks after reload/death; checkpoint migration tested for v1 saves; no duplicate pickups; keyboard and touch interactions work.
- Deliverables: second zone, transition trigger, power-routing puzzle, objectives, save migration and route test checklist.

## Step 3 — Sprint 10: Stalker Animation, AI Readability & Release Hardening
Goal: make the threat legible, responsive and production-ready.
- Add an animation state layer for idle, patrol, investigate, chase, attack wind-up, attack, stunned, search and death/retreat; provide procedural fallback when no rigged model exists.
- Separate perception from navigation: configurable hearing radius, flashlight visibility, line-of-sight checks, investigate memory timeout, search pattern and chase disengage rules.
- Telegraph attack wind-up consistently; validate damage/invulnerability timing; prevent hits through walls and repeated overlap damage.
- Add accessibility settings: camera shake, vignette, flicker, audio ambience, master volume and subtitle/caption toggle for authored cues; preserve prefers-reduced-motion.
- Add automated checks: save-schema migration tests, objective progression tests, AI state transition tests, interaction reachability smoke tests, build/typecheck and asset-size budget checks.
- Release hardening: error overlay, restart recovery, asset loading fallbacks, mobile input regression, browser compatibility matrix and final QA checklist.
- Acceptance: all state transitions covered; no persistent player lock; save reload/death recovery passes; no critical browser console errors during the manual test matrix; release candidate tagged only after manual desktop and mobile playtests.

## Integration plan for connected tools
- GitHub: canonical source, branch/PR flow, CI and milestone documentation.
- Blender Bridge: create and export original modular props / Stalker model only after the Bridge account and Blender connection are active. Current probe reported account/trial/subscription access blocker; no Blender scene or render was created in this run.
- Cloudinary: use only if hosted image/video asset delivery becomes necessary; prefer versioned, optimized game assets and immutable URLs.
- Supabase: defer backend until cross-device cloud saves, player accounts, leaderboard or telemetry are approved. Browser localStorage remains the current baseline; do not create a paid database/project without an identified need and cost approval.
- Vercel: suitable for preview/production hosting of the Vite web build once a deployment project/team is confirmed. No Vercel project or deployment was created in this run.
- Cloudflare: optional CDN/DNS/WAF/asset delivery layer after hosting and domain decisions; do not duplicate Vercel CDN without a measured need.
- Lovable: optional rapid UI prototype only; do not introduce a second app implementation that diverges from the PlayCanvas game.
- Figma: optional art direction, HUD/accessibility and environment reference boards. No new Figma file was created in this run.
- Keep external integrations behind adapters and environment configuration; never commit API keys or service-role secrets.

## Execution policy
- Work in feature branches from develop, one sprint per branch and PR.
- Each PR must pass npm ci, npm run typecheck and npm run build.
- Add focused tests as systems are implemented; document any untestable manual requirements.
- Merge to develop first; promote to main after acceptance.
- Keep main and develop synchronized after each accepted milestone.
- Never report a sprint as complete until code, CI and required manual playtests are evidenced.

## Current verified state
- Public repository: zikr-org/NIGHTFALL.
- main and develop were both at 864dde73323dc693a9ac597a4111cc964e4c92a0 at the start of this work.
- No open PRs were present at the start of this work.
- Blender Bridge setup probe returned an account/trial/subscription access blocker.
- The three sprints above are fully specified as planned scope, not falsely labeled implemented.
