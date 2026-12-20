# Sprint 15 — QA and Release Hardening

## Delivered
- Added a dependency-free Node content verification script for required UI IDs, undercroft gameplay targets, objective count, save compatibility, PWA manifest/service-worker lifecycle, accessibility preferences, and sprint documentation.
- Added the verification script to the package scripts and CI workflow after typecheck/build.
- Updated the README with the expanded game flow and accurate prototype limitations.

## Validation boundary
- GitHub Actions is the authoritative build/typecheck result for this branch.
- The local environment used for this work could not resolve GitHub for a local clone, so no local npm build or browser playtest is claimed.
- A manual browser, touch-device, audio and offline-reload pass remains a release checklist item.
