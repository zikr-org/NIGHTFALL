# Audio distinctness harness

How the numbers in `docs/AUDIO-DISTINCTNESS.md` were produced, so they can be reproduced or
argued with.

Every script expects the dev server on `http://127.0.0.1:5173` except the two Python
analysis scripts, which read the WAVs the others leave behind.

## Order

```
npx vite --host 127.0.0.1 --port 5173          # in the repo root, in another shell

node scripts/audio/render_voices.mjs           # procedural layer -> /downloads/audio/*-procedural.wav
node scripts/audio/capture_live.mjs            # live mix through the game graph -> /downloads/audio/live/*.webm
python3 scripts/audio/analyse_audio.py         # per-creature centroid, dominant partial, onsets, peaks
python3 scripts/audio/band_profile.py          # octave-band share and rhythm, for pairs that look alike
python3 scripts/audio/build_listening.py       # listening files and the blind set with neutral names
```

`render_voices.mjs` writes WAVs, `build_listening.py` writes the blind set. Both write
outside the repo, to `/downloads/audio`, so nothing large lands in git.

## What each one actually does

- **render_voices.mjs** builds `MonsterVoices` against a real `AudioEngine` on an
  `OfflineAudioContext`, one event per render, and stitches three footfalls, a breath,
  notice, hunt and scare with silence between them. Two traps: the engine's master gain
  stays at zero until `unlock()` succeeds, which never happens on an offline context, so
  the script opens it by hand; and the synth helpers schedule against
  `AudioContext.currentTime`, which only advances during rendering, which is why each event
  gets its own context.
- **capture_live.mjs** taps the engine master with a `MediaStreamAudioDestinationNode` and
  records with `MediaRecorder`, so it measures the mix a player hears rather than a recipe.
  It parks every creature far away for the bed take, then brings one back at 3.5 m.
- **analyse_audio.py** decodes the shipped `.ogg` clips with ffmpeg, and reports median
  spectral centroid and median dominant partial over frames with signal, onset count and
  inter-onset intervals, and peak/RMS in dBFS.
- **band_profile.py** splits the spectrum into octaves and reports the share in each, plus
  duty cycle and crest factor. Use it when two creatures look close on one metric: it is
  what showed the stalker carrying mid-range texture the warden does not have.
- **build_listening.py** makes one file per creature (clip, gap, procedural voice) and six
  blind copies with neutral names plus a reproducible key.

## Reading the result

Two creatures may share one metric. The design rule is that no two are close on **both**
band and rhythm: a shared dominant partial is a room tone, a shared band *and* rhythm is a
confusion. When a pair fails, prefer moving the creature with the narrower identity - the
warden's horn sits on a single partial, so it moves; the stalker's texture is spread across
a band, so it does not.
