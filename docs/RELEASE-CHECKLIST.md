# NIGHTFALL — Release Candidate QA Checklist

Target: promote the current `develop` build to `main` only after the manual gates below pass.

## Automated evidence

- [x] Sprints 08–15 merged into `develop` by PR #11.
- [x] GitHub Actions on the implementation branch passed: `npm ci`, `npm run typecheck`, `npm run build`, and `npm run verify:content`.
- [x] Post-merge `develop` CI passed.
- [x] Existing v1 checkpoint records accept optional undercroft fields in the save validator.
- [x] Service worker installation precaches the production JS/CSS entrypoints and uses cache namespace v2 (static validation only; browser behavior still needs manual confirmation).

## Desktop browser — manual sign-off required

- [ ] Start a fresh run and complete flashlight, key and BLUE → RED → GREEN puzzle.
- [ ] Open the security gate; verify Stalker patrol, chase, search, attack wind-up, stun and hiding behavior.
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

## Release decision

- Manual tester: ____________________
- Desktop browser / OS: ____________________
- Touch device / browser: ____________________
- Test date: ____________________
- Known issues: ____________________

Do not create a release tag, merge to `main`, or claim production readiness until all mandatory manual checks above are signed off. The automated checks do not substitute for hands-on gameplay, device, audio or offline validation.
