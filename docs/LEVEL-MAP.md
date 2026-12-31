# The building, room by room

A map of what exists in the level, not what the story route touches. Every space below is built
geometry in `src/game/scenes/GrayboxLevel.ts` unless it says otherwise. Coordinates are level space,
metres, y = 0 at the floor.

The building is 26 spaces: 13 rooms, 9 corridors or passages, 3 thresholds and 1 sealed ward.

## The critical path, in the order the player meets it

| # | Space | Where | What is in it | Reachable |
|---|-------|-------|---------------|-----------|
| 1 | Ward corridor (chapter 1) | x +-1.9, z +-15, 3.4 m high | 30 m of corridor, suspended ceiling, a fitting every 3 m, a practical every 6 m, handrails both sides, a gurney at z 6.5, a supply trolley at z -6.2, a fire-exit sign at the far end | Yes - the player spawns in it |
| 2 | Six ward cells, chapter 1 | left x -9.0..-2.2 and right x 2.2..9.0, at z -10, 0, 10 | Two beds, rails, locker, chair, drip stand, gas panel, call button, chart, notice board, clock, curtain rail and curtain, bin, a downlight, a ceiling. One patient in one bed in the left ward at z 0 | Yes, five of six |
| 3 | Sealed ward | right side, z 10 | Ceiling, two beds and full furniture, no door, no fixture | No. There is no doorway in the corridor wall at that cell |
| 4 | Nurses' station (chapter 1) | inside the right-hand ward at z 0, x 3.6..5.2 | Desk, counter, cabinet, monitor, keyboard, stool, the admission ledger | Yes - it is furniture inside a ward, not a room |
| 5 | Security gate (chapter 2) | back wall, z -15 | Powered sliding leaf, lintel, switch at the gate | Yes, once the switch is thrown |
| 6 | Service passage (chapter 2) | x +-2.1, z -15.3..-23.2 | Bare concrete, no light of its own, kept dark for the first enemy reveal, lintelled threshold into the undercroft | Yes |
| 7 | Undercroft corridor (chapter 3) | x +-2.1, z -23.2..-37.9 | Two ceiling lights, cable tray, hazard stripes both sides, the linen store door on the west wall, the laundry door and the records door further down | Yes |
| 8 | Laundry (chapter 4) | west, x -11.1..-2.1, z -33.4..-26.6 | Washers, dryer loads, carts, rails, folding table, a laundry chute in the north wall - all primitives with flat colours | Yes, through a lit doorway at z -30 |
| 9 | Records (chapter 5) | east, x 2.1..10.1, z -37.5..-31.8 | Two rows of shelving, files, a desk, a chair, the isolation card | Yes, through a lit doorway at z -35 |
| 10 | Isolation bay (chapter 5) | the eastern third of records, x 6.6..10.1 | One bed made, a window in the dividing wall, a door at z -34.6 | Yes |
| 11 | Linen store | x -2.05..-0.15, z -32.0..-29.4 | One shelf unit, a collapsed shelf against the door, a 1.1 m leaf, Lilian behind it | Yes - optional by design, the only way to meet her |
| 12 | Generator room (chapter 6 approach) | x +-5.1, z -48.8..-37.7 | Two generator cabinets with status lights, a control desk, one ceiling light | Yes |
| 13 | Control sublevel (chapter 6) | east of the generator room, x 5.1..13.1, z -48.8..-41.5 | Desk, three monitors, chair, two switchgear cabinets, the camera board and the breaker | Yes, through a doorway at z -46 |
| 14 | Exit vestibule (chapter 7) | x +-2.6, z -54.6..-48.8 | Hazard stripes, handrail, hose reel, the door leaf and bar, the lit exit sign, two ceiling lights | Yes |
| 15 | Lower store | x -7.6..-2.6, z -52.8..-48.8, entered by a door in its east wall at x -2.6, z -50.8, beside the exit vestibule | 5.0 by 4.0 m of store room: floor, ceiling, three walls and a door head, stacked beds against the west wall, a made-up bed, and Yassin on the floor beside the last bed | Yes - through the door the ending asks the player to open |

## Spaces that exist and are not on the story route

- The five unoccupied ward cells: enterable, furnished, and the story never sends the player into
  any of them. This is where a player who wanders spends his time.
- The linen store (11): optional, and the only way to meet Lilian.
- The laundry (8) and records (9): both on the route, but a player can walk past the documents in
  either without stopping.

## Not rooms, but places

- Ward corridor, undercroft corridor and service passage: three separate corridor volumes. Eleven
  surfaces in the building read as "a corridor"; three of them are actual corridors and the rest are
  room edges.
- The security gate (5), the lintelled threshold into the undercroft, and the doorway from the
  generator room into the exit vestibule: three thresholds that are neither rooms nor corridors.
- The laundry chute: a hatch in a wall, not a space.

## What the fiction names that the building does not have

| Named in | Where | What the player can reach |
|----------|-------|--------------------------|
| C-12 | Night-shift log, transfer manifest, and the closing line of the game | **The room exists and is empty** - the right-hand ward at centre z -10, built with the worn rectangle where its beds stood and no bed in it (GrayboxLevel.ts:1458). The bed is in the laundry: Laundry_Bed_C12 at (-8.5, -30.4). This row said "no door, no plate, no room" and was stale. What is still missing is the number: no plate on that doorway reads C-12, and no beat fires in the room. See docs/C12-BEAT.md |
| The garage below | Incident report: the main breaker was opened by hand from the garage | **The garage exists** (GARAGE bounds x -14.1..-2.1, z -27.0..-18.0, with its own ramp, shutter, car and breaker cabinet) and this row was stale until 26 Dec. The breaker it names does not: the main breaker is Control_BreakerPanel at (7.2, 1.5, -48.55) in the control sublevel, so the incident report's wording is what needs to change, not the building |
| Isolation room 2 | Isolation card in records | One isolation bay exists (10) and nothing numbers it, so the number refers to a room that is not identified |
| The service door | Handwritten note on the night-shift log | The security gate (5). It exists, and it is not signed as a service door |
| The floor below | Transfer manifest | The undercroft (6, 7, 8, 9, 12, 13). It exists |

## The count, plainly

- Rooms: 13 - six ward cells, laundry, records, isolation bay, linen store, generator room, control
  sublevel, exit vestibule, lower store.
- Corridors and passages: 3 - ward corridor, service passage, undercroft corridor.
- Thresholds: 3 - the gate, the undercroft lintel, the vestibule doorway.
- Sealed and unreachable: 1 - the right-hand ward at z 10.
- Named in the fiction and not built: 1 number (isolation 2). The garage and C-12 were both listed
  here and neither is missing: the garage is built with its own zone in the footsteps table since
  26 Dec, and C-12 is the empty right-hand ward at z -10, which the level builds on purpose. In both
  cases the map was the stale document. What C-12 lacks is not a room but its number - no plate on
  the doorway - and a beat; docs/C12-BEAT.md is the decision.

Twelve of the thirteen rooms are on or beside the route; five of the six ward cells are optional and
identical to each other; one ward cannot be entered at all.
