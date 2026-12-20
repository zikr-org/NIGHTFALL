# Sprint 06 — Inventory, Objectives & Save Checkpoints

**Status:** Complete, CI-verified and merged into `main` on 2026-12-20.

## Scope

- Add an inventory overlay toggled with I on desktop and an INVENTORY touch control on supported touch layouts.
- Inventory exposes flashlight ownership and charge, utility key, battery-cell count, defensive flash charges and current health.
- Add a five-step objective tracker: find flashlight, find utility key, restore power, open the security gate and activate the emergency exit.
- Add three optional manual checkpoints: Nurses' Ward, Security Hall and Service Passage.
- Checkpoints write a versioned record to browser localStorage. The record includes player position, health, carried progression, collected pickups and security puzzle / gate state.
- On reload, the latest valid checkpoint is restored, including collected pickups, flashlight charge, defensive charges, key ownership, health and gate state.
- The game-over retry reloads the scene and resumes from the last checkpoint when browser storage is available.
- Add an emergency exit interaction and a victory state after the security gate is open.

## Controls

- I: open or close inventory
- E: interact with pickups, checkpoints and the exit switch
- Touch UI: INVENTORY button and standard interaction action

## Save format

- Storage key: \`nightfall.checkpoint.v1\`
- Save schema version: \`1\`
- Saving is explicit: activate a green checkpoint marker to write the record.
- Invalid, unsupported or inaccessible browser storage is handled as an empty / unavailable save; the game remains playable without persistence.
- Checkpoints are device- and browser-local. They are not cloud saves and do not synchronize between devices.

## Checkpoint contents

- Checkpoint ID and timestamp
- Player world position and current health
- Utility key state and battery-cell count
- Flashlight ownership and remaining charge
- Remaining defensive flash charges
- Collected pickup IDs
- Power restored and security gate open flags

## Validation

- `npm ci`, `npm run typecheck` and `npm run build`: passed on [GitHub Actions run 61](https://github.com/zikr-org/NIGHTFALL/actions/runs/50643358322).
- [Pull Request #7](https://github.com/zikr-org/NIGHTFALL/pull/7) merged successfully. Merge commit: `e971a954a19ee8eb916316f9626fe7ac7573502b`.
- Manual browser storage, desktop, mobile and gameplay playtesting: not performed in this environment.

## Known limitations

- Save data is local to the browser profile and can be cleared by browser storage cleanup.
- Enemy AI state and exact enemy position are intentionally reset when a checkpoint reloads; when restoring after the gate opened, the Stalker restarts from its authored spawn / patrol start.
- Checkpoints save only when the player interacts with their markers; there is no autosave on every pickup.
- Inventory is a read-only status panel in this sprint; there is no item dropping, equipment slots or consumable selection.
- The service-passage exit currently completes the vertical slice rather than transitioning to another streamed level.
- Multiplayer, cloud saves, final animations, VFX and audio remain out of scope.
