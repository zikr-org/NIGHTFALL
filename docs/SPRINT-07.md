# Sprint 07 — Audio, Atmosphere & Horror Events

**Status:** Complete, CI-verified and merged into `main` on 2026-12-20.

## Scope delivered

- Add a procedural Web Audio soundscape with a low hospital drone and filtered noise texture.
- Add original synthesized cues for pickups, the gate, investigation, chase, searching, the defensive stun, attack wind-up, impact, player damage, distant metal sounds, whispers, footsteps and escape.
- Keep footsteps rhythmic during an active chase and schedule occasional distant ambient events while the threat is not actively chasing.
- Muffle the ambience while the player is hiding.
- Add a visible sound toggle. Audio starts only after a player gesture so browser autoplay rules are respected.
- Add a practical point light near the security corridor which flickers during threat events and occasionally between encounters.
- Add a restrained threat vignette which intensifies during a chase or while hiding.
- Respect `prefers-reduced-motion` by disabling the flicker effect.

## Controls

- SOUND button: enable / mute audio.
- The first pointer or keyboard gesture unlocks audio when the browser allows it.
- Existing keyboard and touch controls are unchanged.

## Audio implementation

The soundscape is generated at runtime with oscillators, gain envelopes, filters and short noise buffers. No external music, samples, recorded voices or downloaded sound assets are required. Ambient audio is started only after a user gesture. If Web Audio is unavailable or browser storage/policy prevents audio startup, the game remains playable.

## Visual atmosphere

- Flickering practical light beside the security corridor.
- Threat vignette during pursuit and while concealed.
- Reduced-motion preference disables the flicker sequence; the vignette remains subtle and non-flashing.

## Validation

- `npm ci`, `npm run typecheck` and `npm run build`: passed on [GitHub Actions run 83](https://github.com/zikr-org/NIGHTFALL/actions/runs/50653991006).
- [Pull Request #8](https://github.com/zikr-org/NIGHTFALL/pull/8) merged successfully. Merge commit: `a77ab558f4b23cdf22b541c9c72ad6bd65ce8f17`.
- Manual browser audio, headphones, volume-balance, desktop and mobile playtesting: not performed in this environment.

## Known limitations

- All audio is synthesized; there is no recorded voice acting, authored music track, spatialized 3D audio or per-room acoustic simulation.
- Browser autoplay policies require the player to interact before audio begins.
- The occasional ambient whisper is abstract filtered noise, not intelligible speech.
- The corridor flicker is a single point light and is not a complete dynamic lighting system.
- The Stalker still uses its simplified direct steering and AABB collision movement model.
