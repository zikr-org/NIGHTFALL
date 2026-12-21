# Model licences

The register is the CSV files in `public/models/licences/`, one file per source:

- `sketchfab.csv` — the eight third-party models, all CC BY 4.0. Author, licence, deed link
  and source page per row.
- `project.csv` — the models generated inside this repository. Project-owned.

The credits panel in the game is generated from these files at build time
(`vite.config.ts` → `virtual:credits`), so the panel and the register cannot drift apart.
Do not type credit lines into the interface by hand.

Adding a model: drop the file in `public/models/` and add one row to the right CSV with the
same columns as the others. `npm run verify:content` fails the build if a model in
`public/models` has no row, or if a row has no title, author, licence or source.

Every third-party model here is CC BY 4.0, which allows commercial use provided the author
is credited. That is why the panel is reachable from the pause menu and the title card, and
why it is a licence obligation rather than a nicety.
