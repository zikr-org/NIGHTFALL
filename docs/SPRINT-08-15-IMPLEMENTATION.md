# NIGHTFALL — Sprints 08–15 Implementation Summary

Target branch: `sprint-08-15-implementation`  
Base: `develop`  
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
| 14 | Offline shell | Web app manifest, SVG icon, production service-worker registration, versioned cache and offline navigation fallback. |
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
- Sprint 14 supports offline reload only after the application shell and runtime assets have first been fetched successfully online.
- All new visual props are PlayCanvas primitives/materials. No Blender-authored model pack or external asset CDN was created.
- The implementation branch has not yet been merged into `develop` or `main`.

## Validation

The branch CI workflow runs:
- `npm ci`
- `npm run typecheck`
- `npm run build`
- `npm run verify:content`

A local clone could not be created in the execution environment because the GitHub host was not resolvable. Therefore no local build or hands-on browser/mobile playtest is claimed. GitHub Actions and subsequent manual playtesting are the validation sources for this branch.

## External integrations

- GitHub: repository changes, sprint documentation and CI workflow are committed to the implementation branch.
- Cloudinary: not connected; this implementation does not import external image/audio assets that need hosting.
- Supabase: not connected; cloud identity and cloud saves are outside this offline/local-save sprint scope.
- Vercel and Cloudflare: no hosting/DNS/CDN resource was created or deployed.
- Lovable and Figma: no parallel UI project or design file was created; implementation was applied directly to the existing PlayCanvas project.
- Blender Bridge: no new 3D model was generated; the available connection previously reported an account/trial/subscription blocker.

## Next manual release checks

- Run the browser build on desktop and a touch device.
- Complete both hospital and generator-room routes, including a death/reload from the undercroft checkpoint.
- Verify Reduced Motion, High Contrast, and sound toggles with keyboard and touch.
- Load the page online once, then test refresh/navigation in airplane mode.
- Check frame-time telemetry on representative target devices and decide whether adaptive rendering or additional scene optimization is needed.
