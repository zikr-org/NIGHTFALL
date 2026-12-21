# NIGHTFALL — Release Candidate QA Checklist

Target: complete the manual QA gates below and record the tester/device/date before treating the current production release as fully QA-approved or promoting any subsequent release.

## Automated and deployment evidence

- [x] Sprints 08–15 merged into `develop` by PR #11.
- [x] Sprint 16 procedural Player/Stalker pass merged.
- [x] Character attachment correction merged by PR #16.
- [x] Stalker attack line-of-sight safety correction merged by PR #18.
- [x] TypeScript typecheck, production build and `verify:content` passed for PR #18.
- [x] Current release-promotion checks passed for PR #17.
- [x] PR #17 merged into `main` on 2026-12-21; production commit: `bed03aec92d5d64903d3d7ecb0fb77677b46f7cb`.
- [x] Vercel production deployment `dpl_4xDyRokQcKgvwpqF3t2wvkn4CeEv` reached `READY`.
- [x] Vercel runtime error scan reported no errors in the selected 24-hour window at verification time.
- [x] Existing v1 checkpoint records accept optional undercroft fields in the save validator.
- [x] Service worker installation precaches the production JS/CSS entrypoints and uses cache namespace v2 (static validation only; browser behavior still needs manual confirmation).

## Desktop browser — manual sign-off required

- [ ] Start a fresh run and complete flashlight, key and BLUE → RED → GREEN puzzle.
- [ ] Open the security gate; verify Stalker patrol, chase, search, attack wind-up, stun and hiding behavior.
- [ ] Confirm Stalker cannot hit through a wall and that reaching cover during the wind-up cancels the attack.
- [ ] Complete the service passage → undercroft route.
- [ ] Collect the fuse, verify console rejection before fuse, activate generator, and use the powered emergency exit.
- [ ] Save at the undercroft checkpoint, reload, and verify player position, inventory, gate and substation state restore.
- [ ] Die after saving and verify restart resumes from the saved checkpoint.
- [ ] Read and close both environmental notes.
- [ ] Check browser console for runtime errors and verify no critical interaction targets are unreachable.

## Touch device — manual sign-off required

- [ ] Confirm movement, camera, interact, flashlight, flash burst, inventory and hiding controls.
- [ ] Complete the entire undercroft objective chain without a keyboard.
- [ ] Confirm HUD, prompts, settings panel and story notes fit a narrow viewport.
- [ ] Check FPS/frame-time status on a representative mobile device and record the device/browser.

## Accessibility and audio — manual sign-off required

- [ ] Toggle Reduced Motion and High Contrast; reload and verify preferences persist.
- [ ] Confirm the OS reduced-motion preference is honored on first run.
- [ ] Enable and mute audio with a user gesture; check running footsteps, threat cues and volume comfort on headphones.
- [ ] Confirm keyboard focus and Escape-to-close behavior for panels.

## Offline/PWA — manual sign-off required

- [ ] Load the production build online and wait for service-worker installation/activation.
- [ ] Confirm the application JS and CSS entrypoints are present in the `nightfall-shell-v2` cache.
- [ ] Switch to airplane mode and reload the page.
- [ ] Verify the game shell, canvas, styles and core runtime load without network access.
- [ ] Restore connectivity and verify a new build can update the cache without stale-asset failures.

## Release decision and accepted risk

The first production promotion was explicitly authorized by the project owner before completion of these manual checks; the decision and accepted risk are recorded in [PR #13](https://github.com/zikr-org/NIGHTFALL/pull/13). The follow-up character/AI fixes were promoted by [PR #17](https://github.com/zikr-org/NIGHTFALL/pull/17).

This authorization is **not** a manual QA sign-off. The current production deployment is live, but the unchecked items above remain unverified. Successful CI, a successful build, a `READY` deployment or an error-free runtime scan do not replace hands-on testing.

- Manual tester: ____________________
- Desktop browser / OS: ____________________
- Touch device / browser: ____________________
- Test date: ____________________
- Known issues: ____________________

Do not mark this release fully QA-approved, close the outstanding manual gates, or certify the gameplay experience until each required check has been performed and recorded.
