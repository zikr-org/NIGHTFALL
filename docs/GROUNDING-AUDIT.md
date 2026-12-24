# What is placed by a bare number, and what would notice if it were wrong

Three faults in two days have had one shape: an object placed at a literal y instead of on the floor
or surface it belongs to. The undercroft's walls sat a storey below their own floors. Three of the four
batteries floated 3.25 m above theirs. Every creature on the dropped storey was lifted to world y 0 at
load and stayed there, because the correction ratcheted the model back to the lifted baseline every
frame. None of the three was caught by anything except a person looking at a frame.

So this is the inventory: every class of object positioned by a number rather than by the floor under
it, whether anything checks it, and what the check would have to read.

| class | placed by | guard today | what the guard must read |
| --- | --- | --- | --- |
| pickups, story items, checkpoints | `addPickup` absolute position | **yes** - `__pickupFloorFails`, proven red on a floated battery and green restored | pickup world y against the floor of the room its x/z falls in |
| creatures | `MonsterModelSystem.groundModel`, ground 0 | **in progress** - the guard exists and fires on all seven, but its feet measurement disagrees with the known 3.2 m lift, so it is not landable yet | the lowest SKINNED vertex against `spawn.y` from the roster |
| walls, floors, ceilings | `addBox` plus the `CURRENT_FLOOR_Y` cursor | **no** | every box's y against the storey its room is on; the cursor is applied twice by any helper that also passes a base |
| ceiling fittings and their bezels | `addCeilingLight`, `baseY` minus the cursor | **no** | the fitting's y against the ceiling of its room |
| doors, shutters, lintels | door helpers, heights from `WALL_HEIGHT` | **no** | leaf bottom against the floor at its own z, which differs across a stair |
| props and dressing | `Prop_*`, coordinates | **no** | the prop's base against the surface it stands on |
| signs and wall panels | `Sign_*`, `Wall_Utility_Panel_*` | **no** | the panel's back against the wall plane it is mounted on |
| companion | `CompanionRig` grounding | **partial** - logs a correction, does not fail | its feet against the floor, failing above a tolerance |
| player spawn and feet | player rig position | **no** | spawn y against the floor of the room the player starts in |
| the stalker | mounted at hip height, `-0.95` offset | **no** | its feet against the corridor floor |

## The three that would hurt most if they were wrong

1. **Creatures.** Not because a creature in the ceiling kills anyone, but because it cannot be seen and
   cannot reach: the sight lane spent an evening measuring creatures that were behind a slab, and the
   standing rule is that nobody is killed by something they could not see coming. A creature in the
   wrong place breaks that rule in the one direction that looks like a clean result.
2. **The player's own feet.** A spawn a storey out is either instantly obvious or, in a dark room,
   completely invisible - the player falls through a floor or stands in the ceiling of the room below
   and the frame still looks like a dark room.
3. **Pickups.** The three floating batteries were unreachable, which means a player who needed one
   would search a room, not find it, and conclude the game was broken. This is the one class that is
   already guarded, and it was guarded because it had already happened.

## The rule the three share

A bare number means something different on every storey. Every placement should name the floor it
belongs to - the roster's `spawn.y`, the room's own floor entity, the storey cursor - and every one of
them should be able to fail a build rather than be checked by a person noticing a frame looks odd.
