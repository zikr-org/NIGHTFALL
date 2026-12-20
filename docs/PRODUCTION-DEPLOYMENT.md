# NIGHTFALL — Production Deployment

## Current deployment

- Platform: Vercel Hobby.
- Production URL: https://nightfall-zikr1.vercel.app
- Deployment alias: https://nightfall-ochre.vercel.app
- Status at verification: READY; both URLs returned HTTP 200 without redirecting to SSO.
- Deployed source: `feature/sprint-16-procedural-character-pass`, commit `e0b02cf5713a02f1fd34468164f72b486f7fc8e2`.
- Vercel deployment ID: `dpl_3sJYPj5ihdm3yLLCYSHCTvoPpGGh`.
- GitHub review: `zikr-org/NIGHTFALL` PR #15, targeting `develop`; it was left open and unmerged. The TypeScript check and production build checks passed in CI at the time of deployment.

The production deployment was created from the feature branch as an explicit release decision before manual gameplay QA was complete. The project's Vercel production Git branch remains `main`; this one-time production deployment does not merge the pull request or change the branch configuration. Preview deployments remain SSO-protected; production deployments are public so the browser game can be accessed without a login.

## Verification performed

- Production HTML, JavaScript bundle, and CSS bundle returned HTTP 200. The page title was `NIGHTFALL | Hospital Vertical Slice`.
- Chromium loaded the production page, created the game canvas, and obtained a WebGL2 context (780 × 437 in the headless run).
- No JavaScript exceptions or console errors were observed during that headless startup check.
- Repository validation before the release: `npm ci`, `npm run typecheck`, `npm run build`, `npm run verify:content`, and `git diff --check` succeeded. Vite emitted a warning that a JavaScript chunk exceeds 500 KB.

## Limits and follow-up

The headless startup check is not a gameplay playthrough. Keyboard/touch controls, progression, saves, full AI behavior, and performance on physical desktop and mobile devices still require hands-on QA. Do not treat this deployment as a final release certification. The project contains no root `LICENSE` file, so this document does not make a claim about redistribution rights for project code. No external art, model, or audio files were added in Sprint 16. Supabase, Cloudinary, and Cloudflare resources were not configured as part of this deployment; existing save data remains browser-local.
