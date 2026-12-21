# NIGHTFALL — AI Behavior

## THE STALKER

StalkerAISystem is the primary antagonist system.

### States

- dormant: hidden until the security gate event starts the encounter.
- patrol: moves through fixed waypoints.
- investigate: responds to simplified sound attraction.
- chase: moves toward the player while perception conditions hold.
- search: sweeps around the last known location after losing sight or when the player hides.
- stunned: temporary recovery state after a valid defensive flash.

### Perception and fairness

- Vision is distance-gated and checked with raycast against the level's AABB colliders.
- Flashlight state changes the effective view distance.
- Running and nearby flashlight use are simplified sound stimuli; this is not a physical sound-propagation simulation.
- Hiding is a direct awareness input; the Stalker transitions into search rather than seeing through the hiding spot.
- Attack begins only within range and with a clear line of sight. It rechecks line of sight at impact, so a player who reaches cover during wind-up is not hit.
- Damage, wind-up and cooldown are fixed tuning values documented in the enemy design file.

### Movement limits

The Stalker uses direct steering and AABB collision resolution. There is no full navmesh, route planner or advanced obstacle avoidance. Doorways, beds, cabinets and narrow service corridors remain manual test cases.

## Five roaming creature prototypes

MonsterDirector owns five additional creatures defined in MonsterRoster. Their current behavior is intentionally bounded:

asleep → present → notice → hunt → scare → retreat

The director checks distance and line of sight, moves each creature with the shared collision resolver, and leashes it to a 9 m zone around its authored spawn. MonsterVoices produces a different spatial Web Audio sound family for each definition. MonsterModelSystem provides GLB animation clips and a primitive fallback.

### Hiding and counterplay

- Game.ts passes the hiding state into MonsterDirector every frame.
- When the player hides, the roaming creatures stop visual detection; an asleep creature does not wake solely from a hidden player's proximity.
- Any active notice/hunt/scare encounter transitions to retreat and returns toward its authored zone.
- This is a basic safe-hiding rule, not a simulation of sound propagation or creature search behavior around furniture.
- A manual check is still required for each hiding anchor, camera position, and creature spawn zone.

### Important limits

- This is a shared encounter prototype, not five fully independent AI systems.
- A scare event is not a finished combat/damage encounter for each monster.
- Nurse's sound-led search, Patient's deception, Crawler's low-route behavior and Warden's multi-phase encounter still need dedicated logic.
- Presence needs an explicit narrative/gameplay decision before it becomes a permanent enemy.
- No navmesh or crowd avoidance exists.

## Required automated and manual tests

- Stalker state transition and line-of-sight tests.
- Attack through wall and cover-during-wind-up regressions.
- Hiding and flashlight/noise perception tests.
- Search timeout and return-to-patrol behavior.
- Each roaming creature must ignore hidden-player detection and retreat from an active encounter.
- All five creature spawn zones and leash limits.
- Fallback rendering when an individual GLB request fails.
- Clip lookup by name and state changes after model load.
- Player can escape each encounter; no spawn-instant scare or blocked progression.
- On-device pathing checks around furniture, doorways and the undercroft.

Do not declare a creature's AI complete until its unique behavior, counterplay, route and test evidence exist.
