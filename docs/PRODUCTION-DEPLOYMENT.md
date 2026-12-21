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
