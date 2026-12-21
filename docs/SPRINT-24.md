# SPRINT 24 — Stalker rig runtime integration

## Implemented

- Added semantic clip-name resolution so the primary Stalker can use the authored `Stalker_*` GLB animation tracks without depending on track order.
- Mapped AI patrol, investigation, chase, search and stun states to Walk, Search, Run and Stun clips.
- Triggered the Attack clip during the Stalker AI attack wind-up and held it through the impact window.
- Reused the authored `Stalker_Chase_Eyes` mesh and kept it hidden except during chase/attack; this avoids creating a second pair of eyes.
- Added `VITE_STALKER_MODEL_URL` as the external asset URL override while keeping `/models/stalker.glb` as a safe fallback.
- Preserved imported PBR materials for the external high-detail model instead of replacing its base-color, metallic/roughness and normal maps with the generated atlas material.
- Expanded static content checks to guard clip mapping, eye toggling, URL override and PBR preservation.

## Validation and remaining deployment work

- The code changes are isolated on `feat/stalker-rigged-animation-runtime-2026-12-21`.
- GitHub Actions must pass TypeScript, production build and content verification before this PR is accepted.
- The 41.6 MiB rigged GLB has not been published to a public CDN or included in Git. The URL override therefore remains unset until the asset upload is completed.
- The game continues using the checked-in `/models/stalker.glb` fallback until `VITE_STALKER_MODEL_URL` is configured.
- In-browser clip timing, mesh deformation, floor contact, material response and physical-mobile performance still require visual QA.
- This sprint does not merge into `main` or promote Production.


## CI trigger
This integration branch uses the repository's configured `feature/**` push workflow so the validation pipeline runs on the PR head.
