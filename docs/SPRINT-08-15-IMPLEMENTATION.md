# NIGHTFALL — Sprints 08–15 Implementation Summary

Target branch: `develop`  
Delivery PR: [#11](https://github.com/zikr-org/NIGHTFALL/pull/11)  
Merged commit: `9885e2d20c87f770e1b224654d470a5133676809`  
Scope: eight implementation stages (the previously planned Sprints 08–10 plus five additional stages).

## Delivery status

| Sprint | Focus | Implemented scope |
|---|---|---|
| 08 | Hospital visual pass | In-engine environmental dressing, wall rails, conduit, curtains, nurse station details and utility fixtures. |
| 09 | New playable area | Undercroft corridor, generator chamber, fuse pickup, generator console, new checkpoint, powered exit, two story documents, seven-step objective chain. |
| 10 | Stalker behavior | Extended patrol coverage, search sweep, running/flashlight attraction and procedural capsule movement. |
| 11 | Audio and narrative | Player running footsteps, threat-aware ambience mix, recoverable patient and incident notes. |
| 12 | Accessibility | Persistent Reduced Motion and High Contrast options, OS reduced-motion default, Escape-to-close settings panel. |
| 13 | Performance diagnostics | FPS/frame-time HUD and sustained low-frame-rate warning. |
| 14 | Offline shell | Web app manifest, SVG icon, production service-worker registration, app-shell plus built JS/CSS pre-cache and offline navigation fallback. |
| 15 | QA/release | Dependency-free content verification script, package command, CI integration, updated release notes and validation boundaries. |

## Gameplay flow after implementation

1. Follow the existing hospital loop: flashlight, utility key, BLUE → RED → GREEN power sequence, and security gate.
2. Enter the undercroft beyond the service passage.
3. Search the generator room for the substation fuse.
4. Activate the generator console only after the gate is open and the fuse is collected.
5. Activate the emergency exit to complete the expanded level.

## Compatibility and technical boundaries

- Existing `nightfall.checkpoint.v1` records remain readable; new substation values are optional fields and default to false when absent.
- The Stalker is still a graybox capsule. The new motion is procedural presentation, not an authored skeletal animation rig.
- The enemy still uses simplified steering and AABB collision; a navigation mesh is not included.
- Sprint 13 provides telemetry only. It does not claim automatic render-resolution adaptation.
- Sprint 14 precaches the production entry bundles on service-worker installation, but the browser airplane-mode check is still an explicit manual release gate.
- All new visual props are PlayCanvas primitives/materials. No Blender-authored model pack or external asset CDN was created.

## Validation

The merged implementation commit passed GitHub Actions run [50656057619](https://github.com/zikr-org/NIGHTFALL/actions/runs/50656057619), including:
- `npm ci`
- `npm run typecheck`
- `npm run build`
- `npm run verify:content`

The post-merge `develop` run [50656112774](https://github.com/zikr-org/NIGHTFALL/actions/runs/50656112774) also passed all four steps.

No local build or hands-on browser/mobile playtest is claimed. The repository has no connected Vercel preview project, so the live-device QA gate remains open.

## External integrations

- GitHub: repository changes, sprint documentation and CI are committed and merged into `develop`.
- Cloudinary: not connected; this implementation does not import external image/audio assets that need hosting.
- Supabase: not connected; cloud identity and cloud saves are outside this offline/local-save sprint scope.
- Vercel and Cloudflare: no hosting/DNS/CDN resource was created or deployed.
- Lovable and Figma: no parallel UI project or design file was created; implementation was applied directly to the existing PlayCanvas project.
- Blender Bridge: no new 3D model was generated; the available connection previously reported an account/trial/subscription blocker.

## Release status

- `develop` contains Sprints 08–15 and CI is green.
- `main` remains on the Sprint 07 baseline.
- No release tag or production deployment has been created.
- Promotion to `main` is blocked by the remaining manual desktop, touch-device, audio and offline checks in [RELEASE-CHECKLIST.md](RELEASE-CHECKLIST.md).
