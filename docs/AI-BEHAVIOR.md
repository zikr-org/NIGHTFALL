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

### Specialized behavior prototypes

**THE NURSE — last-known investigation**

- Running within 12 m or an active flashlight within 5 m can trigger investigation even without direct line of sight.
- The Nurse stores the last known player position on her floor plane and moves toward it.
- Reacquiring line of sight inside her notice radius escalates into notice/hunt.
- A hard five-second investigation window now expires even when collision prevents reaching the target; she then returns to her authored zone.
- This is a distance-gated stimulus, not physical acoustic propagation.

**THE CRAWLER — direct-beam recoil**

- The Crawler checks the camera-forward cone matching the flashlight's 25-degree outer beam and 22 m range.
- AABB line-of-sight occlusion is checked; merely having the flashlight switched on behind the Crawler does not repel it.
- When illuminated, it recoils away from the player at a higher patrol pace, then settles back into its zone-bounded loop.
- This is light counterplay, not a new crawl-space route. The current level has no authored ducts or crouch-only passages.

**THE PATIENT — deceptive stillness**

- Within 24 m, the Patient checks whether it sits inside a 32-degree half-angle around the player's camera with a clear AABB line of sight.
- While directly observed, it freezes; a notice wind-up is cancelled if the player looks back.
- It advances only while outside the player's view and cannot trigger its scare while directly watched.
- This is a camera-cone approximation, not eye tracking or a full stealth simulation; reaction windows and escape routes need manual balancing.

**THE WARDEN — telegraphed charge prototype**

- On clear sight inside notice radius, the Warden gives a dedicated warning and holds a 1.5-second telegraph.
- It then charges toward the player's last-known floor-plane position rather than continuously steering toward the moving player.
- The charge is time-bounded and remains inside the 9 m zone leash; collision or leash limits can end it early.
- On reaching the target or timing out, the Warden enters a 1.35-second recovery window before returning to present.
- Hiding still breaks awareness and forces retreat. This is a readable rush/recovery prototype, not a finished multi-room environmental boss encounter or a bespoke damage system.

**THE PRESENCE — audio identity correction**

- The Presence no longer emits periodic step transients. Its continuous spatial drone and rising tonal notice cue carry its identity.
- Its final gameplay role is still pending approval; it remains in the shared encounter loop for now.

These rules are prototypes layered on the bounded shared state machine. They are not final, release-balanced encounters.

### Hiding and counterplay

- Game.ts passes hiding, running and flashlight state into MonsterDirector each frame.
- When the player hides, roaming creatures stop visual/sound detection; sleeping creatures do not wake solely from a hidden player's proximity.
- Any active notice/investigate/hunt/scare encounter transitions to retreat and returns toward its authored zone.
- This is a basic safe-hiding rule, not a simulation of sound propagation around furniture.
- Manual checks are still required for each hiding anchor, camera position, and creature spawn zone.

### Important limits

- This is still a shared prototype, not five fully independent advanced AI systems.
- A scare event is not a finished combat/damage encounter for each monster.
- Warden's larger environmental encounter and Presence's final gameplay role still need dedicated logic. Warden now has a telegraphed charge/recovery loop; Crawler has light recoil but no duct route; Patient has gaze-based stillness but needs balance and player-escape testing.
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
