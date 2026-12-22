# Model licences

The licence register is the single source of truth: the CSVs in `public/models/licences/`.
Nothing in this folder ships without a row there. `verify:content` fails the build when a model
in `public/models` has no row, when a row has no licence or no source URL, or when two rows
describing one file disagree. The credits panel is generated from those CSVs at build time, so a
model that is not in the register is also a model nobody is credited for.

- `register-r4.csv` - sourced and candidate assets, one row per model.
- `architecture.csv` - the surface sets the hospital shell maps.
- `project.csv` - the six creature bodies this repository generates itself.

The columns, and the five statuses, are documented at the top of `scripts/licence-register.mjs`.

This file used to carry its own table and said there was no third-party geometry in the folder.
That was false: the survivor's body and the companion had arrived and were not in the table. A
second copy of the register is what let it go wrong, so there is no second copy any more.

## What is in the tree today

Twenty-five model files. Exactly one is not CC0: `nf_survivor_arberry.glb`, the survivor's body,
CGTrader Royalty Free. The companion is Quaternius CC0, the seventeen props are Kimchistan Studio
and Kenney CC0, the six creatures are generated in this repository by `scripts/monster_kit.py`
and `scripts/monster_rig.py`, and the surface maps are Poly Haven and ambientCG CC0.

That one row is the only asset in this folder whose licence asks for anything on screen.

## Adding a model

Add the row before the file is merged, with:

- the file name and the role it fills;
- the author or studio exactly as the source page spells it;
- the licence name, and a link to the licence itself rather than the model page where the site
  provides one;
- whether attribution is required, and the exact sentence to show on screen;
- the date the source page was read, because marketplace terms change.

Rules, in order of severity:

1. **No stated licence: do not ship it.** "Free download" is not a licence.
2. **Non-commercial, editorial-only, or "no redistribution": do not ship it.** This is a
   distributed game and every player downloads the model.
3. **CC0 / public domain: ship it, no credit needed.**
4. **CC-BY: ship it, and the credit goes on screen** in the credits panel and the pause menu,
   with the author, the licence name and the licence URL.
5. **Sketchfab Standard vs Editorial:** Standard is usable in a game, Editorial is not. Record
   which one the page states, because the badge is easy to misread.

If a licence needs an on-screen line, the exact string goes in the register and in the credits UI
in the same commit, so the two cannot drift apart.

## One licence note

The survivor's row points at CGTrader's help-centre article for the Royalty Free License, read on
2026-12-22, because the model page itself does not render to a plain fetch. The article's terms
require the asset to be incorporated so that a third party cannot retrieve it on its own, and
require reasonable measures to stop an end user getting at the file. That is a question about how
the file is distributed, not about whether a game may contain it.
