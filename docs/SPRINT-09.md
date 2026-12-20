# Sprint 09 — Undercroft Chapter Expansion

## Delivered
- Opened the service-passage end wall into a new undercroft corridor and wider generator chamber.
- Added generator cabinets, cable tray, control desk, fuse pickup, generator console, and a new checkpoint.
- Reworked the end objective: open the hospital security gate, collect the substation fuse, activate the generator console, then reach the emergency exit.
- Added two environmental documents that reveal the lower-plant incident.
- Extended objective tracking from five to seven steps.
- Extended checkpoint payloads with optional substation fields so existing version-1 local saves remain loadable.

## Acceptance checks
- The undercroft is reachable only through the opened security gate.
- The generator console rejects interaction before the gate is open or the fuse is collected.
- The exit does not complete the run until substation power is restored.
- Existing saves without the new optional fields default to fuse-not-found and substation-offline.
