# NIGHTFALL — Roadmap Sprints 17–22

**Baseline:** main production release as verified 2026-12-21.  
**Candidate branch:** release/integration-stabilization-2026-12-21.  
**Rule:** candidate code is not production until CI, preview and manual QA gates pass.

## Delivery principles

- Keep main stable; work in a feature/release branch and merge through a pull request.
- Treat code presence, CI, manual playtest and release approval as four separate states.
- Keep original saves backward-compatible. Do not change checkpoint version without migration tests.
- Do not add dependencies or backend services without a concrete requirement and size/security review.
- Keep generated GLBs and external PBR files behind a fallback. A missing model/texture must not prevent the level from starting.
- Keep original and third-party asset provenance and license evidence in docs/ASSET-LICENSES.md.

## Sprint 17 — Integration and stabilization

**Delivered in the candidate:** Arabic HUD, dynamic touch movement/camera, movement and breath model, hospital dressing/lighting/PBR loader, generated six-model creature pipeline, MonsterDirector/MonsterVoices, dhikr placeholder, Night Shift Log story pickup, updated project bibles and release checklists.

**Stabilization fixes:** duplicate touch disposal removed; roaming creatures now respect hiding; touch layer sits under clickable HUD controls; service-worker cache v3 precaches Arabic font; found notes preserve paragraph breaks; content verifier guards assets and wiring.

**Automated acceptance:** GitHub Actions runs #235, #240, #243, #247 and #255 passed the documented checks at their respective heads. Vercel previews reached READY. Manual QA and asset-license gates remain open.

## Sprint 18 — Performance and asset pipeline

**Initial code-splitting pass delivered and verified.**

- main.ts renders the HTML/CSS intro before dynamically importing Game.ts.
- Game.ts defers HospitalDressing, HospitalLighting, HospitalLook, MonsterDirector, MonsterModelSystem and MonsterRoster until after app.start().
- Optional load failures preserve the graybox/procedural fallbacks; async imports check the destroyed lifecycle.
- vite.config.ts isolates PlayCanvas into its own vendor chunk.
- verify:content checks the deferred imports, teardown guards and manual chunk configuration.

**Measured output from CI run #255, commit 27d74e6b28f0a15a78f3abf736e23b2e4ba6212e:**

| Output | Minified | Gzip |
|---|---:|---:|
| Initial JS entry | 1.78 KB | 0.98 KB |
| Game module | 94.78 KB | 28.87 KB |
| PlayCanvas vendor | 2,185.98 KB | 564.82 KB |
| MonsterDirector | 14.46 KB | 4.81 KB |
| Other hospital / creature chunks | 1.04–4.05 KB | 0.58–1.78 KB |

The initial entry and Game code are now separate from PlayCanvas and optional content. This improves loading boundaries and independent cacheability; it does **not** eliminate the engine transfer. PlayCanvas still exceeds Vite's 500 KB advisory and the total game payload remains large.

**Remaining work:** browser waterfall, FCP/first-playable-frame, physical phone frame-time/memory, texture/model budgets and full PWA offline validation. Do not claim a measured real-device speed-up until these are recorded.

## Sprint 19 — Story and environmental narrative

- Lock the first chapter sequence using docs/STORY-BIBLE.md.
- Keep the protagonist unnamed and Stalker's origin unresolved.
- Add the Laundry/service story beat and transfer manifest only after the room and route exist.
- Add an evidence board/list in the player's journal only if it improves comprehension without replacing exploration.
- Keep every document short, localized and linked to a world location.
- Review all Arabic dialogue; preserve the religious-content audio rules in docs/ARABIC-VOICE-SCRIPT.md.

**Acceptance:** every new document is reachable, has a unique ID, updates an authored narrative state only when necessary, and is tested on desktop and touch.

## Sprint 20 — Specialized creature behavior

- Separate perception, movement, encounter rules and voice from shared rendering.
- Nurse: first running/flashlight-stimulus investigation prototype delivered (running/flashlight stimulus → last-known position → line-of-sight reacquisition/timeout); final route denial and safe distraction windows remain.
- Patient: deceptive stationary presentation and readable movement trigger.
- Crawler: low-profile movement with a clear light/height counterplay.
- Warden: multi-phase encounter, environmental counterplay and clear recovery windows.
- Presence: approve or remove its role; if retained, keep it primarily atmospheric and avoid duplicating another creature's damage loop.
- Preserve zone leashes and line-of-sight checks until navigation is replaced by a tested pathfinding system.
- Add focused state/encounter tests and player escape tests.

**Progress:** Nurse last-known investigation now has a hard timeout; Crawler has direct-beam recoil; Patient freezes while observed and advances outside camera view; Warden has a telegraphed last-known-position charge and recovery window; Presence no longer emits footstep transients. Presence's final role, Warden's full environmental encounter, and all prototype balancing/escape tests remain pending.

**Acceptance:** each enemy has a distinct, documented loop; each can be escaped; no unfair wall hits or unavoidable spawn attacks; no duplicate rewards/save states.

## Sprint 21 — Final character and animation quality

- Decide whether to retain the generated models or replace selected hero assets with license-verified, visually stronger GLB models.
- Improve the player separately from enemy models; the player currently remains a primitive procedural rig.
- Add named animation clips and transitions for idle, walk, run, turn, stun, scare, attack and any required crouch/crawl/interactions.
- Confirm facial/eye cues, foot contact, cloth silhouette, ground placement, camera clearance and Reduced Motion.
- Keep primitive or generated fallback until the replacement is confirmed in runtime.

**Acceptance:** visual review at gameplay distances and flashlight range, animation state coverage, asset license record, no missing-model softlocks and performance budget pass.

## Sprint 22 — Release candidate and final QA

- Run the complete desktop route from new run to exit.
- Run the complete touch route on an actual phone.
- Verify checkpoint/reload/death migration and existing save compatibility.
- Test Reduced Motion, High Contrast, keyboard focus and audio mute.
- Test PWA install, first online caching, offline reload and update from a newer release.
- Review license records, root project license decision, privacy/security and dependency audits.
- Update deployment notes with the exact commit, Vercel deployment ID, test devices, date and known issues.
- Promote to production only after the manual checklist is signed.

**Acceptance:** every release gate has a tester, device/browser, date and result; no unverified claim is marked complete.

## Deferred external services

- Supabase: only when cloud saves, identity or cross-device progression are approved.
- Cloudinary: not needed for small bundled static assets; consider only for versioned hosted media or remote content delivery.
- Cloudflare: do not duplicate Vercel CDN without a measured need for DNS/WAF/R2/Workers.
- Blender: use when an authored hero asset or custom animation is materially better than the generated models; keep a GLB fallback.
- Figma: use for a defined HUD/art-direction review, not as a parallel implementation.
- Lovable: do not create a second app that diverges from the PlayCanvas source.
