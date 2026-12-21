# NIGHTFALL — Sprints 08–15 Historical Implementation Summary

**This document is a historical record for Sprints 08–15, not the current project status.** Use PRODUCTION-DEPLOYMENT.md, RELEASE-CHECKLIST.md and ROADMAP-17-22.md for current release and next-step status.

Target branch at delivery: develop  
Delivery PR: #11  
Merged implementation commit: 9885e2d20c87f770e1b224654d470a5133676809

## Historical delivery

| Sprint | Focus | Delivered at the time |
|---|---|---|
| 08 | Hospital visual pass | In-engine dressing, wall rails, conduit, curtains, nurse station details and utility fixtures. |
| 09 | New playable area | Undercroft corridor, generator chamber, fuse, generator console, checkpoint, powered exit, two story documents and seven-step objective chain. |
| 10 | Stalker behavior | Extended patrol coverage, search sweep, running/flashlight attraction and procedural movement. |
| 11 | Audio and narrative | Running footsteps, threat-aware ambience and recoverable patient/incident notes. |
| 12 | Accessibility | Persistent Reduced Motion and High Contrast options, OS reduced-motion default and Escape-to-close settings. |
| 13 | Performance diagnostics | FPS/frame-time HUD and sustained low-frame-rate warning. |
| 14 | Offline shell | Web app manifest, icon, service-worker registration and built JS/CSS app-shell cache. |
| 15 | QA/release | Dependency-free content verification, npm command, CI integration and release-boundary documentation. |

## Compatibility and boundaries recorded at delivery

- Existing nightfall.checkpoint.v1 records were retained; optional undercroft fields defaulted safely when absent.
- At the time, Stalker visuals were a graybox/procedural presentation, not an authored skeletal asset.
- Stalker navigation used simplified steering and AABB collision.
- Performance diagnostics reported telemetry; they did not automatically adapt render resolution.
- The first offline visit required network access; the browser airplane-mode behavior remained a manual gate.
- No cloud save, multiplayer server or third-party runtime media host was part of these sprints.

## Historical validation

The implementation commit passed the documented CI workflow at the time, including dependency installation, typecheck, production build and content verification. This historical result is not evidence that later integration branches or the current stabilization candidate pass.

## Current status references

- Release state: PRODUCTION-DEPLOYMENT.md
- Manual acceptance: RELEASE-CHECKLIST.md
- Current candidate and future work: ROADMAP-17-22.md
- Story continuity: STORY-BIBLE.md
