# NIGHTFALL — Release Candidate QA Checklist

**Target:** verify the current integration stabilization candidate and record tester/device/date before production promotion. Existing checks from the prior production release are historical evidence; they do not automatically approve the candidate.

## Automated and deployment evidence

- [x] Sprints 08–15 implementation was merged historically by PR #11.
- [x] Sprint 16 procedural player/Stalker pass was merged historically.
- [x] Character attachment correction was merged by PR #16.
- [x] Stalker attack line-of-sight safety correction was merged by PR #18.
- [x] Prior main release typecheck, production build and content verification passed.
- [x] Prior production deployment reached Vercel READY.
- [x] Candidate code head e28885e064f2784fed3576b7faa2a03bfa740f72 passed GitHub Actions run #293: npm ci, typecheck, production build and verify:content.
- [ ] All six public/models/*.glb files load in the runtime; a forced/missing-file failure leaves the primitive fallback visible.
- [ ] All six hospital texture files and the Arabic font return successfully; failed texture load falls back to flat materials.
- [ ] Asset-source records and project-wide license decision are resolved before redistribution.
- [x] Runtime preview deployment dpl_6jLH22Uhoujh8viPERFg2X6UEdp9 reached READY at https://nightfall-as76hpzjz-zikr1.vercel.app for code commit a3f06b03d8b30601bcf18c7b23bbc559badf3c1e.
- [x] Remote preview endpoint check returned HTTP 200 for the app shell, PWA manifest, service worker, all six creature GLBs, all six hospital texture maps and the Arabic font; MIME types matched the asset formats.
- [ ] Open the preview in a browser and complete manual runtime inspection.

## Desktop browser — manual sign-off required

- [ ] Start a fresh run and complete flashlight, utility key and BLUE → RED → GREEN puzzle.
- [ ] Open the security gate; verify Stalker patrol, investigate, chase, search, attack wind-up, stun and hiding.
- [ ] Confirm Stalker cannot hit through a wall and that reaching cover during wind-up cancels the attack.
- [ ] Trigger Crawler, Presence, Nurse, Patient and Warden individually in their intended zones.
- [ ] Confirm all roaming creatures stop detecting a hidden player and retreat to their authored zones.
- [ ] Verify each creature's silhouette, named animation clips, eye cue, sound signature and retreat/leash behavior.
- [ ] Confirm Nurse reacts to running (sound) and nearby flashlight (light) stimuli at intended ranges, moves to a floor-aligned last-known position, reacquires only with clear sight, and times out fairly even when blocked.
- [ ] Confirm Crawler recoils only when inside the active flashlight cone with clear line of sight, and that beam interruption ends recoil fairly.
- [ ] Confirm Patient freezes only while inside the player's clear camera view cone, does not retrigger notice while watched, advances after being unseen, and always leaves a readable escape window.
- [ ] Confirm Warden telegraphs for 1.5 seconds, charges only the last-known position, respects walls and its zone leash, and exposes the 1.35-second recovery window; verify a lateral dodge succeeds.
- [ ] Confirm Presence has no footstep transients and its spatial drone remains audible but safe; final encounter role must be approved before a dedicated objective is added.
- [ ] Confirm creature scares are readable and escapable; no spawn-instant hit, blocked route or softlock.
- [ ] Complete the service passage → undercroft route.
- [ ] Collect the fuse; verify generator console rejection before fuse; activate generator and powered exit.
- [ ] Save at the undercroft checkpoint, reload, and verify position, inventory, gate and substation state restore.
- [ ] Die after saving and verify restart resumes from the saved checkpoint.
- [ ] Read and close the Patient Note, Night Shift Log and Substation Incident Report.
- [ ] Check browser console and network tab for runtime errors, 404 assets and repeated load failures.
- [ ] Confirm all critical interaction targets remain reachable and visible under final lighting.

## Touch device — manual sign-off required

- [ ] Confirm dynamic movement stick appears in the intended lower-left area.
- [ ] Confirm right-side camera drag and left movement can be used simultaneously.
- [ ] Confirm interact, flashlight, defensive flash, inventory and hiding buttons remain tappable and are not covered by look/movement zones.
- [ ] Complete the entire undercroft objective chain without a keyboard.
- [ ] Test both portrait and landscape layout, including HUD, story documents and settings panel.
- [ ] Check FPS/frame time and memory on a representative physical phone; record device/browser.
- [ ] Test hybrid touchscreen behavior where the browser initially reports a fine pointer.

## Accessibility and Arabic audio

- [ ] Toggle Reduced Motion and High Contrast; reload and verify preferences persist.
- [ ] Confirm OS reduced-motion preference is honored on first run.
- [ ] Enable and mute audio with a user gesture; check footsteps, creature signatures, threat cues and safe volume on headphones.
- [ ] Confirm placeholder Arabic voice is clearly labelled and has a graceful fallback when speech synthesis/Arabic voice is unavailable.
- [ ] Confirm the survivor voice stops/fades for a scare and resumes only on a new line; it must not play under a scare.
- [ ] Confirm monsters do not quote or mock religious text.
- [ ] Confirm keyboard focus, Tab behavior and Escape-to-close for panels.

## Offline / PWA

- [ ] Load the production/preview build online and wait for service-worker installation/activation.
- [ ] Confirm JS/CSS entrypoints and the Arabic font are in the expected versioned cache.
- [ ] Load each optional GLB/texture online once and verify same-origin runtime caching behavior.
- [ ] Switch to airplane mode and reload the shell after the online visit.
- [ ] Verify cached gameplay assets remain usable offline; record expected limitations for assets not previously fetched.
- [ ] Restore connectivity and verify a new build updates the cache without stale-asset failures.

## Asset and release governance

- [ ] Record exact source pages and licenses for all bundled third-party textures/fonts.
- [ ] Resolve the missing root LICENSE decision; do not assume MIT or other redistribution rights.
- [ ] Confirm no API keys, service-role credentials or private tokens entered the client bundle.
- [ ] Update deployment notes with exact commit, Vercel deployment ID, test devices, test date and known issues.

## Sign-off

- Manual tester: ____________________
- Desktop browser / OS: ____________________
- Touch device / browser: ____________________
- Test date: ____________________
- Candidate commit: ____________________
- Preview URL: ____________________
- Known issues / failed cases: ____________________

Do not mark the release fully QA-approved, close outstanding manual gates, or certify the gameplay experience until each required check has been performed and recorded.
