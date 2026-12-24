# What is placed by a bare number, and what would notice if it were wrong

Three faults in two days have had one shape: an object placed at a literal y instead of on the floor
or surface it belongs to. The undercroft's walls sat a storey below their own floors. Three of the four
batteries floated 3.25 m above theirs. Every creature on the dropped storey was lifted to world y 0 at
load and stayed there, because the correction ratcheted the model back to the lifted baseline every
frame. None of the three was caught by anything except a person looking at a frame.

So this is the inventory: every class of object positioned by a number rather than by the floor under
it, whether anything checks it, and what the check would have to read.

| class | placed by | guard today | red case | what the guard reads |
| --- | --- | --- | --- | --- |
| walls, floors, ceilings | `addBox` plus the `CURRENT_FLOOR_Y` cursor | **yes** - `npm run check:placement` (scripts/placement-guard.mjs) | **yes** - displaces one wall by 3.2 m and requires the failure | a wall's foot against the floor of the room that contains it |
| ceiling fittings and their bezels | `addCeilingLight`, `baseY` minus the cursor | **yes** - same guard | **yes** - displaces one fitting by 3.2 m | the bezel against the ceiling directly above it, within 0.25 m |
| pickups, story items, checkpoints | `addPickup` absolute position | **yes** - `__pickupFloorFails`, report-only, not a throw | **yes** - the generator battery floated to y 0.05 reported `["Pickup_Battery_Generator y=0.05 floor=-3.20"]`, restored reported `[]` | a pickup's world y against the floor of the room its x/z falls in |
| signs and wall panels | `Sign_*`, `Wall_Utility_Panel_*` | **partial, by accident** - the `_panel_` filter catches them as walls | no | they are checked for standing on a floor, which is the wrong question for a panel bolted to a wall |
| companion | `CompanionRig` grounding | **partial** - logs the correction it applies, never fails | no | its feet against the floor, failing above a tolerance |
| creatures | `MonsterModelSystem` grounding, now the roster's own floor | **no** - fixed at HEAD, but nothing would notice it regressing | no | the model's feet against `spawn.y` from the roster |
| doors, shutters, lintels | door helpers, heights from `WALL_HEIGHT` | **no** - `_lintel_` is caught as a wall, the leaves are not | no | leaf bottom against the floor at its own z, which changes across a stair |
| props and dressing | `Prop_*`, coordinates | **no** | no | the prop's base against the surface it stands on |
| player spawn and feet | player rig position | **no** | no | spawn y against the floor of the room the player starts in |
| the stalker | mounted at hip height, `-0.95` offset | **no** | no | its feet against the corridor floor |

The placement guard reads authored position and local scale from live entities, never mesh AABBs: in
this harness a scaled box mesh reports its bounds with the scale applied twice, which is how a 9 m room
measured 81 m. Rooms are resolved by containment, never by a name pattern - `ExitVestibule` matched
"exit contains x" and `LinenStore` matched "store", and both were correct geometry reported as faults.

It found a live fault on its first run: the linen store sets the storey cursor to the undercroft and
never restores it, so four ward dividers and sixteen bed collider boxes sat a storey below their floor
and the player walked through all of them.

## Covered by nothing

Five classes have no guard and no red case: creatures (fixed at HEAD, but unguarded), doors and
shutters, props and dressing, the player's own feet, and the stalker. Signs and panels are checked by accident and by the
wrong test, and the companion only prints what it corrected.

Of those, the two that matter most are the creature (a creature off its floor is invisible and cannot
reach, which is the one failure that looks like a clean result) and the player's feet (a spawn a storey
out is either instantly obvious or, in a dark room, completely invisible).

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
