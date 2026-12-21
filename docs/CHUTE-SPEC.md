# CHUTE-SPEC — what Lilian's second mission needs from the level

**For:** the environment agent rebuilding the hospital from the modular kit.
**Why:** this is the geometry that makes her second mission possible. It is a specification, not a request to build the mission.

The chute is **not free-movement geometry**. It is entered by an interaction and played as a short scripted crawl, because the game has no crouch and no vertical movement. The collision only needs two clear openings and a clear approach at each; the rest is look and framing.

## Numbers

| # | Requirement | Value |
|---|---|---|
| 1 | Duct interior | 0.60 m wide × 0.55 m high, straight, 4.5 m long |
| 2 | Duct height | horizontal, floor level with the corridor floor, no steps, no bends |
| 3 | Mouths | two, one in the linen store and one in the laundry corridor |
| 4 | Mouth clearance | at least 0.62 × 0.58, no collider across either, no lintel under 0.58 |
| 5 | Mouth centre height | 0.55 m above the floor |
| 6 | Approach | a clear 1.2 m × 1.2 m patch of floor in front of each mouth |
| 7 | Flap | steel, hinged at the top, 0.65 × 0.60, closed at start, opens outward; a prop swap is fine, no physics |
| 8 | Interior surfaces | floor, ceiling and both walls visible, distinct material, no missing faces: the camera goes inside |
| 9 | Landing | the corridor mouth opens into a small storage bay that also has a normal door onto the corridor |
| 10 | Bay prop | one shelf at 0.4 m with a small bundle (0.25 m) reachable from the floor |
| 11 | Light | no ceiling light within 2 m of the corridor mouth; the player's torch is the light source |

## Why each one matters

- **0.60 × 0.55** is what a 1.6 m character can crawl and a 1.8 m character with a 0.4 m collider radius cannot. That difference is the whole mission.
- **Straight, horizontal, 4.5 m** gives a six to eight second crawl with a visible far end, and it needs no vertical movement from the engine.
- **The second door into the bay** is not optional. It is the route Layl takes when she is dead, and losing her has to cost time and risk, not content.
- **The shadow at the mouth** is the shot: he holds the torch on the opening while she is inside, and looking away is what puts her in the dark.
- **No colliders inside the duct** so the scripted crawl cannot be blocked by the kit's own collision.

## Acceptance

1. A 1.8 m character with a 0.4 m radius cannot enter either mouth.
2. A 0.22 m radius capsule can pass the full 4.5 m.
3. Both mouths are visible and reachable, with the approach patch clear.
4. The bay is reachable on foot from the corridor without using the chute.
5. Nothing in the kit's collision blocks either mouth or the approach patch.

## Fallback

If a 4.5 m duct does not fit the kit, a 1.2 m hatch with the same openings, the same flap and the same two routes is enough. The mission works; the crawl is just shorter.

## Where it must not go

The undercroft corridor already carries the linen store at z −29.4 to −32.0 and the generator room from z −37.7 to −48.8. Keep the chute and its bay out of both footprints.
