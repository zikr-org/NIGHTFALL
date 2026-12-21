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
