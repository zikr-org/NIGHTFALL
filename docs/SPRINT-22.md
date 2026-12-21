# NIGHTFALL — Sprint 22: Release Candidate and Final QA

**Status:** automated validation passes; release candidate is not manually approved and is not in production.

## Latest code and deployment evidence

- Production branch `main` remains unchanged at `cb739da271669445e52bcd9b3b3f2deef8c87f57`.
- Release candidate branch: `release/integration-stabilization-2026-12-21`.
- Draft PR: https://github.com/zikr-org/NIGHTFALL/pull/24.
- The current candidate branch head is maintained in PR #24; do not hard-code it in this handoff.
- GitHub Actions run #334 / run ID `50803679090` passed npm ci, TypeScript typecheck, production build and `verify:content` on validation baseline commit `b4167fb94de106bfba6e533587822479aea68122`. The later PR commits update release documentation and endpoint verification records only.
- Runtime code commit `a3f06b03d8b30601bcf18c7b23bbc559badf3c1e` has a Vercel preview `dpl_6jLH22Uhoujh8viPERFg2X6UEdp9` in READY state: https://nightfall-as76hpzjz-zikr1.vercel.app.
- The later branch commits update documentation and QA checklists only. Vercel reported a build-rate limit for the docs-only deployments; the READY preview still reflects the runtime code commit.
- The preview shell, PWA manifest, service-worker script, all six creature GLBs, all six hospital texture maps and the Arabic font were fetched successfully with HTTP 200 and expected MIME types. This proves delivery endpoints are available; it does not prove runtime decoding, scene rendering, touch behavior or offline operation.

## Automated gates

- [x] npm ci.
- [x] TypeScript typecheck.
- [x] Vite production build.
- [x] verify:content checks for game wiring, story assets, creature behavior and release files.
- [x] Vercel preview for current runtime code reached READY.
- [ ] Browser runtime smoke tests for actual asset/model loading and all gameplay interactions.
- [ ] Full E2E route automation with deterministic test evidence.

## Manual release gates

### Desktop route
- [ ] Start a fresh run and complete all seven objectives through the emergency exit.
- [ ] Test Stalker line-of-sight safety, wind-up, cover interruption, hiding and defensive flash.
- [ ] Test Nurse stimulus, last-known investigation and hard timeout when blocked.
- [ ] Test Crawler direct-beam recoil and escape route.
- [ ] Test Patient gaze freeze, notice suppression, movement when unseen and escape window.
- [ ] Test Warden's 1.5-second telegraph, last-known-position charge, walls/leash and 1.35-second recovery window.
- [ ] Verify Presence audio signature and confirm its narrative/gameplay role before adding a dedicated objective.
- [ ] Test pickup documents, checkpoint/reload/death recovery, inventory, puzzles and final exit.

### Physical phone
- [ ] Complete the route on a real phone without a keyboard.
- [ ] Use movement and camera-look zones simultaneously.
- [ ] Test all action buttons, hiding, story-note panel, settings, orientation and safe-area layout.
- [ ] Record physical device, OS, browser, frame time and memory.

### Audio, accessibility and PWA
- [ ] Test mute/unmute and all creature sound signatures with speakers and headphones.
- [ ] Confirm Arabic speech synthesis fallback and Reduced Motion/High Contrast persistence.
- [ ] Test keyboard focus and Escape close/release behavior.
- [ ] Install PWA, load all assets online once, switch to airplane mode, reload, then update to a newer cache.

### Asset and legal approvals
- [ ] Record exact official source pages, IDs and matching hashes for all six PBR images currently bundled.
- [ ] Verify the exact Noto Sans Arabic font release and add its required OFL notice.
- [ ] Decide and commit the root project LICENSE; do not presume redistribution rights.
- [ ] Verify third-party dependency and bundled asset notices.

## Sign-off record

- Manual tester: ____________________
- Desktop OS/browser: ____________________
- Physical phone model/browser: ____________________
- Test date: ____________________
- Candidate commit tested: ____________________
- Preview URL: ____________________
- Failed cases / evidence links: ____________________
- Asset/license reviewer: ____________________
- Project license approved by: ____________________

Do not close Sprint 22, mark the release as QA-approved, merge PR #24 or promote production until all required checks have a named owner, date and recorded result.