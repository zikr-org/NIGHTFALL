# NIGHTFALL — Game Design Document

## Approved pillars
- 3D survival horror for the web.
- Third-person camera.
- Multi-location world.
- Blend of psychological, supernatural, stealth, chase and combat horror.
- Solo and cooperative play.
- Adaptive visual quality.
- Vertical-slice target.

## Vertical Slice: The Abandoned Hospital
A short, replayable level proving the core experience:
1. Spawn in a dark ward.
2. Find and activate a flashlight.
3. Explore connected rooms and find a key.
4. Solve a simple environmental puzzle.
5. Trigger an enemy investigation and chase.
6. Escape using stealth or limited defensive resources.
7. Reach a safe room and save progress.

## Prototype scope
- One player controller and third-person camera.
- Graybox hospital layout.
- Basic lighting and atmospheric fog.
- One enemy with patrol, investigate, chase and search states.
- Interaction prompt and one puzzle.
- Basic health and one defensive item.
- Local save checkpoint.
- Multiplayer interfaces designed but multiplayer is not a Sprint 01 deliverable.

## Non-goals for Sprint 01
- Final character art.
- Production-ready enemy AI.
- Full online matchmaking.
- Final narrative cinematics.
- Full world streaming.

## Locations

The story bible (docs/STORY-BIBLE.md) splits the hospital into seven chapters. This is what
exists in the build today.

| Chapter | Space | State |
|---|---|---|
| 01 Ward C | five wards, nurses' station, main corridor | built |
| 02 Security | circuit panel, powered gate, service passage | built |
| 03 Undercroft | service corridor, generator room | built |
| 04 Laundry | washer bay, sluice, folding table, drying rails | built, off the undercroft corridor's west wall |
| 05 Records / Isolation | archive rows, desk, one locked isolation bay | built, off the undercroft corridor's east wall |
| 06 Control Sublevel | control desk, switchgear, breaker panel, CCTV bank | built, off the generator room |
| 07 Emergency exit | lit exit vestibule past the generator room | built; switch beside the door, door at the end of the route |

Every new room is lit, has one lit doorway sign, and holds no creature. Documents in the game:
patient-note (Ward C), incident-report (Substation), night-shift-log (nurses' station),
transfer-manifest (laundry), isolation-card (isolation bay), security-revision (control
sublevel), maintenance-audio (generator room). All of them are Egyptian colloquial Arabic and
all are optional reads: none of them gates a door, an objective or survival.
