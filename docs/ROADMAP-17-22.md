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

**Purpose:** unify the candidate implementation and establish a truthful source-of-record.

- Integrate the Arabic HUD, touch movement/camera, movement model, breath feedback, monster GLB loader/director, generated monster models, hospital dressing and lighting, and automatic survivor-voice prototype.
- Correct lifecycle defects, path drift, duplicate listeners/disposal and stale docs.
- Verify all referenced static paths, model files, texture files and font assets.
- Confirm fallback behavior if any model or texture fails to load.
- Validate that the five roaming creature prototypes are distinct but do not falsely claim fully independent advanced AI.
- Verify current version-1 local saves still load.

**Acceptance:** typecheck, production build, content verification, Vercel preview READY, and recorded desktop/touch QA.  
**Current state:** integration candidate assembled; static verification expanded; lifecycle cleanup fixed. CI and manual QA are still required.

## Sprint 18 — Performance and asset pipeline

- Analyze the first-load JS bundle and identify PlayCanvas/game systems safe to lazy-load.
- Split non-critical content without delaying game initialization.
- Set explicit budgets for GLB, texture, font and total first-load size.
- Confirm mobile texture resolution, mipmaps, filtering and memory use.
- Ensure the Service Worker caches the app shell and versioned essential assets, but does not eagerly download every large optional model.
- Confirm runtime caching of optional models on a successful online visit and test offline behavior afterward.
- Add load-failure telemetry that does not reveal secrets or personal data.

**Acceptance:** measured before/after bundle sizes, stable first frame, mobile frame-time report, and offline/PWA test evidence.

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
- Nurse: sound-led search and route denial with safe distraction windows.
- Patient: deceptive stationary presentation and readable movement trigger.
- Crawler: low-profile movement with a clear light/height counterplay.
- Warden: multi-phase encounter, environmental counterplay and clear recovery windows.
- Presence: approve or remove its role; if retained, keep it primarily atmospheric and avoid duplicating another creature's damage loop.
- Preserve zone leashes and line-of-sight checks until navigation is replaced by a tested pathfinding system.
- Add focused state/encounter tests and player escape tests.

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
