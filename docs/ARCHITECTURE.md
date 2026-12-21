# Architecture: how the hospital is built

The spaces in NIGHTFALL are assembled from modules in `src/game/architecture/HospitalArchitecture.ts`.
Nothing in a room is a bespoke mesh: a room is a list of modules at positions and sizes.

## The modules

| Module | What it is |
|---|---|
| `wallRun` | Wall cladding in the layers a real wall has: coved skirting, tiled dado to 1.2 m, capping, painted plaster above, and a stainless crash rail. Broken by door openings, with the wall carrying on over each door. |
| `doorSet` | Lining set into the opening, architrave on both faces, a leaf on a hinge (propped open past square where it should be), vision panel, kick plate, push plate, lever, and a room plate beside it. |
| `ceiling` | Suspended grid of tees carrying acoustic tiles, wall angle, and the tile field. |
| `luminaire` | Recessed fitting: shell, lip, diffuser. |
| `services` | Sprinkler main with heads, and a cable tray with brackets. |
| `sign` | A plate with real words on it, drawn to a canvas at runtime (ward names, directions, fire exit). |

## Why it batches down to nothing

Box geometry is generated with **UVs measured in metres**, so texel density is a property of the
material rather than the panel, and geometry is **baked in world space** into one buffer per
building material. The corridor's ~270 modules become roughly 20 draw calls: one mesh per material,
plus one per sign. A module costs no node, no transform and no draw call.

That is also what makes a phone build possible: `mobile` selects a cheap tier that drops the crash
rail, architraves, kick plates, push plates and sprinkler heads, and doubles the ceiling tee spacing.
The layered wall, the door linings and the ceiling grid stay, because those are what make the space
read as a hospital rather than as boxes.

## Surfaces

All CC0, recorded with author, licence and URL in `public/models/LICENSES.md`:

- upper wall and door leaves: Poly Haven `concrete_wall_001`
- ceiling tiles: Poly Haven `plaster_grey_04`
- dado tiles, door frames, skirting: ambientCG `Tiles141`
- floor: ambientCG `Terrazzo013`

## Sourcing decision (do not re-run this search)

There is **no free CC0 or CC-BY modular hospital interior kit** at the sources reachable from this
project:

- Sketchfab: downloadable hospital architecture is either stylised low-poly (Abandoned Building
  modular kit, 1.9k triangles for the whole kit) or single rooms at 1.8M-8.2M triangles; the
  realistic modular kits are CC-BY-NC, which cannot ship.
- Poly Haven: four medical props, no walls, doors or ceilings.
- ambientCG: surfaces, no interior kit.

So the shell is ours and only the surfaces are sourced. Buying a kit is the only alternative and
this project does not buy.
