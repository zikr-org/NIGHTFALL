# State

Things that are known, deliberate, and owed, with the reasoning attached, so the next person inherits
the argument rather than only the task.

## Owed: the unnamed materials (168 "Untitled", 61 with no name at all)

Measured at 2c6c423 by walking every rendered mesh and grouping by the material it carries:

| meshes | material name | first example |
| 168 | "Untitled" | Floor_Main |
| 61 | (no name) | Undercroft_WarningStripe_Left |

Not fixed, deliberately, and the reasoning is worth keeping because it is not the obvious one.

**The name is not the fault.** A material called "Untitled" is only a defect if its effective albedo
is wrong for the surfaces wearing it, and this codebase's real fault class is a missing tint, not a
missing name. Two shared surfaces were found with no tint at all - concreteSurface (rendered at 0.48
linear against the level's 0.16-0.19, which is what made the service-passage flight clip to white) and
trimSurface (0.21-0.29 against the level's 0.15-0.19, 73 pipes and rails) - and both were found by
tabulating values, not by reading names. Naming 229 meshes would have changed nothing anybody can see.

**The one real risk.** A name is also how a surface is looked up: the `Arch_` pass resolves a mesh's
surface from its material name through kitSurface, and anything not in that table resolves to
"surface". So an unnamed material cannot be checked against that table at all, and one of those 168
could be wearing a surface nobody has accounted for. That is the argument for naming them, and it is a
debuggability argument, not a look argument.

**What to do when it comes up.** Name them by walking the four `roles` entries and the seventeen
kitSurface keys first - every one of those is now tinted and registered, so the values are known. Then
the remaining unnamed meshes are the ones that need a decision, and they can be found by subtraction
rather than by reading 229 names.

## Fixed and worth not re-breaking

- concreteSurface and trimSurface both had no tint. `applySurface` leaves `material.diffuse` alone when
  no tint is given, and a StandardMaterial's default diffuse is white - so an untinted surface renders
  at its map's own brightness. Every Surface in HospitalLook must carry a tint.
- Five surfaces were missing from kitSurface (floor, paint, shelf, paper, quarry), so surfaceKey()
  returned "surface" for all of them and four different materials shared one name. They are registered.
- addWallAlongZ / addWallAlongX applied the storey cursor twice, so every wall built while the cursor
  was set sat a full storey below its own floor. The helpers now leave the cursor to addBox.
- A hand mesh with an open boundary loop renders as a black cavity, and at 1.2 m a black cavity reads as
  broken geometry rather than as damage. The patient's base asset shipped with 259 open edges across
  0.128 m at the wrist and palm; the claw the user was playing was partly a hole through the model.

## How to verify

Method is not state. The rule for checking a change without fooling yourself - prove the two cases
differ in the variable you changed, and the two corollaries about guards that have only ever been green
and sweeps that are not monotonic - lives in docs/VERIFICATION-NOTES.md. Start there before measuring
anything in this file.
