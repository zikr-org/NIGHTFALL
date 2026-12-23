# NIGHTFALL — Production Deployment

## Latest production release — 2026-12-21

- Platform: Vercel Hobby.
- Production aliases: https://nightfall-ochre.vercel.app and https://nightfall-zikr1.vercel.app.
- Deployment status: `READY`.
- Vercel deployment ID: `dpl_4xDyRokQcKgvwpqF3t2wvkn4CeEv`.
- Deployment URL: https://nightfall-9jvkqh89o-zikr1.vercel.app.
- Source repository: `zikr-org/NIGHTFALL`.
- Source branch: `main`.
- Source commit: `bed03aec92d5d64903d3d7ecb0fb77677b46f7cb`.
- Release PR: [#17](https://github.com/zikr-org/NIGHTFALL/pull/17), merged 2026-12-21 00:59:30 UTC.
- GitHub Actions run: [#157](https://github.com/zikr-org/NIGHTFALL/actions/runs/50704445948), completed successfully.
- Production error scan: no runtime errors reported by Vercel for the selected 24-hour window at verification time.
- Region: `iad1`.

The release includes the Sprint 16 procedural Player/Stalker rig, the follow-up shoulder/hand/boot attachment correction from PR #16, and the Stalker line-of-sight attack safety correction from PR #18. The latter requires visible line of sight both before the attack wind-up and again at damage impact; a pending wind-up is cancelled when distance or cover breaks the attack.

## Verification performed for this release

- PR #18 CI passed TypeScript typecheck, production build and `verify:content`.
- PR #18 Vercel preview reached `READY`.
- PR #17 promotion checks passed on the current `develop` head before merge.
- Production GitHub Actions run #157 completed with `success`.
- Vercel production deployment reached `READY` and the canonical production aliases were assigned.
- Vercel runtime error scan reported no errors in the selected 24-hour window.

## Build and performance notes

- Vite emitted a chunk-size warning: `dist/assets/index-CbXtcEWF.js` was 2,246.71 kB (582.62 kB gzip); the CSS bundle was 8.09 kB (2.41 kB gzip).
- The build completed successfully. This is a performance optimization item, not a failed deployment.
- Vercel's npm output also emitted environment/install-script warnings; `npm ci` completed and reported zero known vulnerabilities in its audit.

## Manual QA status — not signed off

The production deployment is live, but it is **not a completed manual QA certification**. The project owner explicitly accepted the release risk before the first production promotion (recorded in PR #13). That authorization is a release decision, not evidence that desktop, touch, accessibility/audio or offline tests passed.

The remaining hands-on checks are tracked in [RELEASE-CHECKLIST.md](./RELEASE-CHECKLIST.md). Do not mark those checks complete based on successful CI, build output, a READY deployment or a clean runtime-error scan.

## Runtime and integrations

- Existing checkpoint/save data remains browser-local.
- Supabase, Cloudinary and Cloudflare resources are not configured as part of this release.
- No external character, model or audio assets were added in Sprint 16.
- No root `LICENSE` file is present; this document makes no claim about redistribution rights for project code.
- The current Player and Stalker bodies are original PlayCanvas procedural primitives, not final skeletal models or AAA-quality assets.

## Corrections — 2026-12-23

The release record above is a snapshot of the 2026-12-21 deployment and three of its statements are
no longer true of the tree. They are corrected here rather than edited in place, because a release
record should keep what was believed on the day it was signed.

- **The bodies are no longer procedural primitives.** The survivor renders from
  `public/models/nf_survivor_arberry.glb` (meshopt-compressed, 11 meshes, 13 clips) and the stalker
  from `public/models/stalker.glb`. The procedural bodies still exist and are still what the game
  draws until a model has loaded — they are the fallback, not the character. `PlayerRig` reports a
  failed load on the console and in `window.__nfPlayerModel`, so a build showing a primitive body can
  be told apart from one that is working.
- **External assets have been added.** Seven creature models, a companion, the survivor and 17
  prop models are in `public/models`, with a per-asset register in `public/models/licences/`. The
  zombie body is owner-supplied and cleared for the public repository in writing; the rigs carry
  CC BY 4.0 attribution in the same register.
- **The bundle is larger than the figure above.** The build now ships the models and the wasm meshopt
  decoder as well as the engine, so the chunk-size warning quoted in the build notes is out of date
  in both directions — larger overall, split differently.

Two operational facts learned on 2026-12-23, worth having here rather than in a chat:

- A phone build must be signed with the project keystore or the install is refused and the player's
  saves are lost. Do not regenerate the key.
- The deployed web build can serve a stale bundle from a service worker. When a frame or a load
  result disagrees with the tree, check the bundle hash before believing either of them: a cached
  bundle once showed a primitive survivor from a build where the model loads correctly.
