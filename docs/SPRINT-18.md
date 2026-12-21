# Sprint 18 — Performance and Asset Pipeline

**Status:** initial code-splitting pass implemented and verified. Full performance acceptance remains open pending browser/device measurements.

## Changes delivered in the candidate

### Startup and code splitting

- `src/main.ts` now imports styles and shows the HTML/CSS intro before dynamically importing `src/game/Game.ts`.
- `Game.ts` dynamically imports hospital dressing, lighting, PBR texture loader and roaming creature systems only after `app.start()`.
- Optional imports respect the game destroy lifecycle; late async completion does not attach resources after the app is destroyed.
- Procedural player/Stalker and graybox environment remain fallbacks if optional art/creature modules fail.
- `vite.config.ts` separates the PlayCanvas dependency into a dedicated vendor chunk through `manualChunks`.
- `verify:content` guards the lazy entry, optional enhancement imports, teardown guard and PlayCanvas manual chunk.

### Measured build output

CI run #255 / run ID `50794717173`, candidate commit `27d74e6b28f0a15a78f3abf736e23b2e4ba6212e`:

| Output | Minified | Gzip |
|---|---:|---:|
| HTML | 8.26 KB | 2.50 KB |
| Initial JS entry | 1.78 KB | 0.98 KB |
| Game module | 94.78 KB | 28.87 KB |
| PlayCanvas vendor | 2,185.98 KB | 564.82 KB |
| MonsterDirector | 14.46 KB | 4.81 KB |
| MonsterModelSystem | 4.01 KB | 1.78 KB |
| MonsterRoster | 4.05 KB | 1.54 KB |
| HospitalDressing | 3.94 KB | 1.71 KB |
| HospitalLook | 2.15 KB | 1.09 KB |
| HospitalLighting | 1.04 KB | 0.58 KB |

- `npm ci`: passed; dependency audit reported zero known vulnerabilities.
- TypeScript typecheck: passed.
- Vite production build: passed.
- `verify:content`: passed.
- Vercel preview deployment `dpl_8f7vBwFERvcjxadvLWtRPweHfDGV`: READY.
- Preview URL: https://nightfall-e5uldkm2q-zikr1.vercel.app.

## Interpretation

This is a **loading-boundary and cacheability improvement**, not a claim that the total game payload has been reduced by the same amount. PlayCanvas still weighs approximately 2.19 MB minified / 565 KB gzip and triggers Vite's 500 KB chunk warning. The total required gameplay code remains substantial.

The new boundaries allow the browser to render the intro before loading the game module and cache the engine independently from project code. Actual Time to First Byte, First Contentful Paint, first playable frame, transfer bytes, long tasks and mobile frame time have not yet been measured in a real browser/device.

## Remaining Sprint 18 work

- Measure preview waterfall and first playable frame on desktop and a physical phone.
- Profile PlayCanvas import/evaluation and identify safely deferrable engine features.
- Set a reasoned texture/model/font transfer budget; compress/downscale assets when visual quality permits.
- Confirm optional model and texture requests happen after base game startup.
- Test load failure and offline cache behavior for each optional asset class.
- Avoid lowering the warning threshold or suppressing the 500 KB warning without a performance rationale.
- Only claim a speed improvement after repeatable browser/device measurements.

## Acceptance status

- [x] Lazy HTML entry and game module split.
- [x] Optional hospital and creature systems deferred until after app start.
- [x] PlayCanvas isolated into a dedicated vendor chunk.
- [x] Automated validation passes.
- [x] Vercel preview reaches READY.
- [ ] Desktop/browser network and rendering measurements recorded.
- [ ] Physical mobile frame-time/memory measurements recorded.
- [ ] Offline PWA test of lazy-loaded optional assets recorded.
