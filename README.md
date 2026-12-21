# NIGHTFALL

Web-first third-person survival-horror vertical slice built with PlayCanvas, TypeScript and Vite.

## Current repository state

- `main` is the stable production line.
- `integration/playable` contains the combined visual, touch, creature and Arabic narrative prototype.
- `release/integration-stabilization-2026-12-21` is the stabilization candidate. The authoritative candidate branch head is shown in PR #24. GitHub Actions run #352 passed dependency installation, TypeScript typecheck, production build and content verification on candidate baseline `b28827b49e5130f30a3346d7ac4ff7b9f40224a9`; subsequent candidate commits update documentation and QA handoffs only. Runtime code commit `a3f06b03d8b30601bcf18c7b23bbc559badf3c1e` has a Vercel preview at READY. Later commits only update docs/QA; Vercel's build-rate limit blocked a fresh docs-only deployment. The candidate is **not production-approved** until manual QA and asset/licensing gates pass.
- A successful build, green CI run or Vercel `READY` state is not a substitute for desktop, touch, audio and offline playtesting.

## What is in the integration candidate

- Hospital ward, service passage and undercroft/generator-room route.
- Player movement model with acceleration, deceleration, turning, sprint breath/stumble feedback and camera collision handling.
- Keyboard/mouse plus dynamic touch stick and independent camera drag.
- Flashlight, batteries, utility key, BLUE → RED → GREEN power puzzle, flash burst, hiding, health, inventory and checkpoints.
- Stalker pursuit AI with line-of-sight checks, attack wind-up and cover re-check at impact.
- Five roaming creatures managed by a separate zone-leashed director: Crawler, Presence, Nurse, Patient and Warden. Current specialized prototypes: Nurse last-known investigation with timeout; Crawler direct-flashlight-beam recoil; Patient gaze-based stillness; Warden telegraphed charge at last-known position followed by recovery; Presence drone-based audio identity. These are bounded prototypes, not final balanced encounters.
- Six code-generated GLB character models with named animation clips and a primitive fallback if a model fails to load.
- Hospital surface textures, environmental dressing, lighting pass and Arabic font asset.
- Arabic HUD/story-note direction and the automatic survivor-voice/dhikr prototype.
- Reduced Motion, High Contrast, performance telemetry and installable/offline app shell.

The creature director is an initial readable gameplay loop, not a claim of fully independent advanced AI for every creature. Some threats now have creature-specific phases, but no full navigation mesh, bespoke environmental boss routes or production-balanced damage system is complete. See `docs/AI-BEHAVIOR.md` and `docs/SPRINT-20.md`.

## Requirements

- Node.js 22 (the CI workflow uses Node 22).
- npm compatible with the lockfile.

## Run locally

```bash
npm ci
npm run dev
```

Open the local Vite URL shown in the terminal. Add `?touch=1` to exercise the touch layer on a desktop browser.

## Validate

```bash
npm run typecheck
npm run build
npm run verify:content
```

## Controls

### Desktop
- WASD: move.
- Shift: sprint; breath is limited and recovers while resting.
- Mouse: rotate the third-person camera.
- E: interact with the highlighted target.
- F: toggle the flashlight after finding it.
- R: use a defensive flash burst when a Stalker is in range and visible.
- I: inventory.
- Q: leave a hiding spot.
- Escape: release pointer lock / close supported panels.
- SOUND: unlock, enable or mute procedural audio after a user gesture.

### Touch
- Left dynamic stick: walk and sprint.
- Right-side drag: camera look.
- On-screen action buttons: interact, flashlight, defensive burst, inventory and leave hiding.

## Main playable route

1. Find the flashlight and utility key.
2. Restore the security circuit in BLUE → RED → GREEN order.
3. Collect the defensive flash burst and open the security gate.
4. Survive the Stalker encounter using cover, hiding and timed flash.
5. Cross the service passage into the undercroft.
6. Find the substation fuse, restore generator power and activate the emergency exit.
7. Recover environmental documents that expand the hospital incident: Patient Note, Night Shift Log and Substation Incident Report.

## Narrative and character continuity

The protagonist remains unnamed. The Stalker's origin is deliberately unresolved. The hospital incident is revealed through found documents, spatial clues and character voice—not an opening exposition dump. The expanded story proposal is recorded in [docs/STORY-BIBLE.md](docs/STORY-BIBLE.md). The Arabic voice remains a clearly labelled browser-synthesized placeholder; final human recordings and religious-text review are not complete.

## Asset and integration boundaries

- Generated creature GLBs and their generator scripts are maintained in this repository.
- Hospital texture loader comments claim ambientCG CC0, but exact source IDs/pages for the bundled concrete/metal/tile JPGs are not recorded yet; asset provenance is an open release gate. The official Noto Arabic SIL OFL 1.1 notice is included at `third_party/licenses/NotoArabic-OFL.txt`; the exact bundled WOFF2 release and file hash still need verification.
- Checkpoints and accessibility preferences are browser-local. No Supabase cloud saves or accounts are configured.
- Cloudinary is not required for bundled local assets.
- Vercel remains the hosting target; Cloudflare is not added as a duplicate CDN without a measured need.
- No third-party voice recordings are included. The repository has no root LICENSE file; do not claim project-wide redistribution permission until a license is approved and committed.

Performance work to date: the HTML entry is 1.78 KB minified, the Game module 94.78 KB, and PlayCanvas is isolated in a 2,185.98 KB vendor chunk (564.82 KB gzip); the total engine payload remains large and still needs physical-device profiling. CI run #325 passed TypeScript, production build and content verification. Preview: https://nightfall-as76hpzjz-zikr1.vercel.app. See [docs/SPRINT-17.md](docs/SPRINT-17.md), [docs/SPRINT-18.md](docs/SPRINT-18.md), [docs/SPRINT-19.md](docs/SPRINT-19.md), [docs/SPRINT-20.md](docs/SPRINT-20.md) and [docs/ROADMAP-17-22.md](docs/ROADMAP-17-22.md) for delivery and outstanding gates.\n\nSee [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/CHARACTER-BIBLE.md](docs/CHARACTER-BIBLE.md), [docs/ENEMY-CREATURE-DESIGN.md](docs/ENEMY-CREATURE-DESIGN.md), [docs/AI-BEHAVIOR.md](docs/AI-BEHAVIOR.md), [docs/ANIMATION-SYSTEM.md](docs/ANIMATION-SYSTEM.md), [docs/ASSET-LICENSES.md](docs/ASSET-LICENSES.md), [docs/STORY-BIBLE.md](docs/STORY-BIBLE.md), [docs/SPRINT-21.md](docs/SPRINT-21.md), [docs/SPRINT-22.md](docs/SPRINT-22.md), and [docs/RELEASE-CHECKLIST.md](docs/RELEASE-CHECKLIST.md).
