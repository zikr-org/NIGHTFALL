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

MonsterDirector owns five additional creatures defined in MonsterRoster. Most currently use a bounded shared loop:

asleep → present → notice → hunt → scare → retreat

The director checks distance and line of sight, moves each creature with the shared collision resolver, and leashes it to a 9 m zone around its authored spawn. MonsterVoices produces a different spatial Web Audio sound family for each definition. MonsterModelSystem provides GLB animation clips and a primitive fallback.

### First specialized behavior — THE NURSE

The Nurse now has an initial sound/light-led investigation pass:

- Running within 12 m or an active flashlight within 5 m can trigger investigation even without direct line of sight.
- The Nurse stores the last known player position and moves toward that location at a measured investigation pace.
- If the Nurse gains line of sight inside her notice radius, she escalates to the regular notice/hunt sequence.
- If she reaches the last known location and cannot reacquire the player, she times out and returns to her authored zone.
- The sound model is intentionally simple: it is a distance gate, not a physical propagation/occlusion simulation.

This is the first unique creature rule, not a finished Nurse encounter. Her final route, safe distractions, voice timing and counterplay still need manual tuning.

### Hiding and counterplay

- Game.ts passes hiding, running and flashlight state into MonsterDirector each frame.
- When the player hides, roaming creatures stop visual/sound detection; sleeping creatures do not wake solely from a hidden player's proximity.
- Any active notice/investigate/hunt/scare encounter transitions to retreat and returns toward its authored zone.
- This is a basic safe-hiding rule, not a simulation of sound propagation around furniture.
- Manual checks are still required for each hiding anchor, camera position, and creature spawn zone.

### Important limits

- This is still a shared prototype, not five fully independent advanced AI systems.
- A scare event is not a finished combat/damage encounter for each monster.
- Patient deception, Crawler low-route/light counterplay, Warden multi-phase encounter and Presence's final role still need dedicated logic.
- Nurse has the first sound/light-led investigation pass; it is not release-balanced yet.
- No navmesh or crowd avoidance exists.

## Required automated and manual tests

- Stalker state transition and line-of-sight tests.
- Attack through wall and cover-during-wind-up regressions.
- Hiding and flashlight/noise perception tests.
- Search timeout and return-to-patrol behavior.
- Nurse hears running or nearby flashlight stimulus at intended ranges, moves to last-known position, reacquires visible player, and times out without an unfair wall hit.
- Each roaming creature ignores hidden-player detection and retreats from an active encounter.
- All five creature spawn zones and leash limits.
- Fallback rendering when an individual GLB request fails.
- Clip lookup by name and state changes after model load.
- Player can escape each encounter; no spawn-instant scare or blocked progression.
- On-device pathing checks around furniture, doorways and the undercroft.

Do not declare a creature's AI complete until its unique behavior, counterplay, route and test evidence exist.
