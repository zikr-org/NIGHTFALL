# Model licences

Every model in this folder is listed here with its author, its licence and the URL the
licence was read at. A model that is not in this table does not ship.

## Shipped

| File | Creature | Author | Licence | Licence URL | Attribution in game |
|---|---|---|---|---|---|
| `stalker.glb` | the antagonist | generated in this repo, `scripts/monster_rig.py` | none needed, our own code and geometry | - | none |
| `crawler.glb` | crawler | generated in this repo, `scripts/monster_rig.py` | none needed, our own code and geometry | - | none |
| `presence.glb` | presence | generated in this repo, `scripts/monster_rig.py` | none needed, our own code and geometry | - | none |
| `nurse.glb` | nurse | generated in this repo, `scripts/monster_rig.py` | none needed, our own code and geometry | - | none |
| `patient.glb` | patient | generated in this repo, `scripts/monster_rig.py` | none needed, our own code and geometry | - | none |
| `warden.glb` | warden | generated in this repo, `scripts/monster_rig.py` | none needed, our own code and geometry | - | none |

The texture atlas inside each GLB is drawn procedurally by the same script. There is no
third-party geometry, texture or rig in this folder today, so nothing here needs an
on-screen credit.

## Replacing a body with an outside model

When a model comes from outside, it is added to the table above before it is merged, with:

- the file name and which of the six it becomes;
- the author or studio name exactly as the source page spells it;
- the licence name and a link to the licence the page states (not the model page, the
  licence itself when the site links one);
- whether the licence requires attribution, and the exact sentence to show on screen;
- the date the source page was read, because licences on marketplaces change.

Rules, in order of severity:

1. **No stated licence: do not ship it.** "Free download" is not a licence.
2. **Non-commercial, editorial-only, or "no redistribution": do not ship it.** This is a
   distributed game, and every player downloads the model, which is redistribution.
3. **CC0 / public domain: ship it, no credit needed.**
4. **CC-BY: ship it, and the credit goes on screen** in the credits panel and the pause
   menu, with the author, the licence name and the licence URL.
5. **Sketchfab Standard vs Editorial:** Standard is usable in a game, Editorial is not.
   Record which one the page states, because the badge is easy to misread.

If a licence needs an on-screen line, the exact string goes here and in the credits UI in
the same commit, so the two cannot drift apart.

# Architecture and surface licences

The modular hospital shell is built in `src/game/architecture/HospitalArchitecture.ts` from our
own module geometry. Every image it maps onto that geometry is listed here. Both sources are CC0
1.0, so no on-screen credit is required; they are recorded anyway because the register is the
place a licence question gets answered.

| Files | Used for | Source asset | Author | Licence | Licence URL | Read on |
|---|---|---|---|---|---|---|
| `public/textures/hospital/wall-{color,normal,rough,ao}.jpg` | upper wall paint, door leaf | Poly Haven `concrete_wall_001` (https://polyhaven.com/a/concrete_wall_001) | Rob Tuytel, Poly Haven | CC0 1.0 | https://polyhaven.com/license | 2026-12-22 |
| `public/textures/hospital/ceiling-{color,normal,rough,ao}.jpg` | acoustic ceiling tiles | Poly Haven `plaster_grey_04` (https://polyhaven.com/a/plaster_grey_04) | Poly Haven | CC0 1.0 | https://polyhaven.com/license | 2026-12-22 |
| `public/textures/hospital/dado-{color,normal,rough}.jpg` | tiled dado band, door frame, skirting | ambientCG `Tiles141` (https://ambientcg.com/a/Tiles141) | Lennart Demes, ambientCG | CC0 1.0 | https://ambientcg.com/license | 2026-12-22 |
| `public/textures/hospital/floor-{color,normal,rough}.jpg` | terrazzo corridor floor | ambientCG `Terrazzo013` (https://ambientcg.com/a/Terrazzo013) | Lennart Demes, ambientCG | CC0 1.0 | https://ambientcg.com/license | 2026-12-22 |

All four sets were downscaled in place: colour maps to 1024 px at quality 82, the remaining maps to
512 px at quality 80. The whole set is 965 KB on disk, which matters because this ships as a phone
app and the maps are on the first-load path.

Rejected on the way, for the record: no free CC0 or CC-BY modular hospital interior *kit* exists on
the sources we can reach. Sketchfab's downloadable hospital architecture is either stylised low-poly
(`Abandoned Building – Modular Environment Kit`, 1.9k tris) or whole single rooms in the millions of
triangles (`Hospital Ward` 1.77M, `Hospital Hallway` 8.2M), and its realistic modular kits are
CC-BY-NC, which a shipped game cannot use. Poly Haven has no hospital architecture at all: four
medical props and no walls, doors or ceilings. So the shell is ours and only the surfaces are
sourced.
