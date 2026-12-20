# Sprint 05 — Combat & Survival

**Status:** Complete, CI-verified and merged into `main` on 2026-12-20.

## Scope delivered

- Defensive flash burst pickup grants two charges.
- Press R or use the touch button to trigger a defensive burst.
- A charge is consumed only when the Stalker is within 7.5 world units and has a clear line of sight to the player.
- Successful burst stuns the Stalker for 3 seconds, interrupts its attack wind-up and gives the player an escape window.
- A medical kit in the service passage restores up to 40 health, capped at 100. A dead run cannot be revived.
- The Stalker attack now has a 0.55-second wind-up and 1.8-second attack cooldown. The player can avoid damage by breaking contact before the wind-up completes.
- Touch UI exposes the defensive flash action; HUD displays remaining charges.

## Controls

- R: defensive flash burst
- Touch devices: FLASH button

## Balance values

| System | Value |
|---|---:|
| Flash burst charges | 2 |
| Flash stun duration | 3.0 s |
| Flash effective radius | 7.5 units |
| Stalker attack wind-up | 0.55 s |
| Stalker attack damage | 18 HP |
| Stalker attack cooldown | 1.8 s |
| Medical kit recovery | Up to 40 HP |
| Player maximum health | 100 HP |

## Validation

- `npm ci`, `npm run typecheck` and `npm run build`: passed on [GitHub Actions run 57](https://github.com/zikr-org/NIGHTFALL/actions/runs/50636879747).
- [Pull Request #5](https://github.com/zikr-org/NIGHTFALL/pull/5) merged successfully. Merge commit: `8929e9d8708aaff57716165c0dde787082ed418b`.
- Manual desktop, mobile and gameplay balance playtest: not performed in this environment.
- Visuals and effects are intentionally graybox/prototype quality; the flash is represented by a temporary Stalker stagger rather than a final VFX/audio treatment.

## Known limitations

- Defensive flash is a proximity/line-of-sight check, not a directional cone or physics-based light simulation.
- Medical kit is consumed on pickup even when the player's health is already full.
- Stalker movement still uses direct steering and AABB collision; no navmesh or attack animation has been added.
- No save/checkpoint, multiplayer, healing animation, combat combo or final audio is included.
