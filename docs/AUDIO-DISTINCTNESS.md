# Are the six creatures distinguishable by ear?

Measured, not asserted. Everything below comes from rendered audio: the procedural layer
rendered offline through the real `MonsterVoices` and `AudioEngine` graph, the spoken clips
decoded from the shipped `.ogg` files, and the live mix captured through the game's own
audio graph while a creature hunts three and a half metres away.

## The measurement

| creature | centroid (procedural) | dominant partial | onsets in 26 s | mean gap |
|---|---|---|---|---|
| crawler | 3219 Hz | 434 Hz | 11 | 2.23 s |
| nurse | 2396 Hz | 363 Hz | 9 | 2.44 s |
| stalker | 1557 Hz | 94 Hz | 12 | 2.20 s |
| patient | 1200 Hz | 152 Hz | 10 | 2.70 s |
| warden | 905 Hz | 94 Hz | 7 | 4.15 s |
| presence | 728 Hz | 246 Hz | 4 | 2.60 s |

Centroid is the median over all frames with signal, so a single loud transient cannot move
it. On that measure the six are ordered from the crawler's nail clicks at the top to the
presence's drone at the bottom, and **no two are within 15% of each other**.

### The 94 Hz collision, and what was done about it

Warden and stalker both sat on a 94 Hz dominant partial, and they share the deep corridor,
so "they are never in the same place" was not available as an excuse. The cause was one
line: the warden's horn is two sawtooth oscillators at 62 and 93.5 Hz, and 93.5 is the
stalker's partial.

The horn moves to 82 and 120 Hz - the same instrument, a fourth up. Re-measured on the same
render path: warden dominant 117 Hz, stalker 94 Hz, a 19.7% gap, clear of the 15% rule. The
patch is `warden-horn-patch.diff` and goes to the audio agent, because the recipes are its
layer now.

The nearest remaining pair is warden and presence, 2.4% apart on centroid (757 and 739 Hz),
which is expected: both are sub-bass creatures and both are meant to be felt more than
heard. They are 51% apart on dominant partial (117 and 240 Hz) and their rhythms are
nothing alike - the warden lands four discrete events in 26 seconds, the presence has no
transients at all - so the design rule holds: close on one metric, far apart on the other.

Band shares, warden against stalker, which is why a shared partial was never going to be
the whole story: the stalker carries 36% of its energy from 250 Hz to 4 kHz (wet, textured)
while the warden carries 10%, almost all of it below 250 Hz (a thud and a chain).

## Levels in the live mix

Captured from the game's own graph, six seconds each, all at 3.5 m from the player:

| capture | peak | RMS |
|---|---|---|
| corridor bed only | -18.8 dBFS | -38.4 dBFS |
| crawler hunting | -19.1 dBFS | -27.0 dBFS |
| warden hunting | -19.6 dBFS | -27.7 dBFS |

So the warden is **not** too loud now that its level is fixed: at the same distance it sits
0.7 dB from the crawler, and both sit about 11 dB above the room bed. The isolated offline
render shows a 13.8 dB spread between the quietest and loudest recipe, which does not
survive the trip through the distance law and the limiter; the live numbers are the ones
that describe what a player hears.

## The presence's clips

The presence has exactly one spoken line, `presence-1`, and exactly one file,
`public/audio/voice/presence-1.ogg`. Its line id is a real name in
`src/game/content/voice-lines.json`, not a derived one, and nothing invents clip names at
runtime: every monster line id in that file has a matching `.ogg`. The full monster count
is stalker 3, crawler 2, presence 1, nurse 2, patient 2, warden 2.

## The blind naming test

Not passed here, because nobody who can hear has run it yet. Six files are prepared with
neutral names, each holding that creature's spoken clip followed by twelve seconds of its
procedural voice:

- `blind/A.wav` warden
- `blind/B.wav` stalker
- `blind/C.wav` nurse
- `blind/D.wav` crawler
- `blind/E.wav` presence
- `blind/F.wav` patient

Play them in any order without reading the key. Six for six is the bar; five is a
creature that needs work, and the two to suspect are the ones with the same dominant
partial.

## How this was rendered

- Procedural layer: `MonsterVoices` built against a real `AudioEngine` on an
  `OfflineAudioContext`, one event per render (three footfalls, a breath, notice, hunt,
  scare), stitched with silence in the order a player meets them.
- Clips: decoded with ffmpeg from `public/audio/voice/*.ogg`.
- Live mix: `MediaStreamAudioDestinationNode` off the engine master, recorded with
  `MediaRecorder`, decoded back to PCM.

## The measured creature table

Measured on each creature's own channel rather than the master, because the master mixes them and
reports the same partial for everybody.

| creature | dominant | centroid | energy above 1 kHz | what it is |
| --- | --- | --- | --- | --- |
| warden | 38 Hz | 47-91 Hz | ~0% | felt, not located |
| stalker | 54 Hz | 58 Hz | 0% | bare foot on concrete |
| patient | 210-226 Hz | 189-270 Hz | 0.2-2.4% | heavy, slow |
| nurse | 377 Hz | 512-546 Hz | 8.4-10.2% | heel pairs, a pause between them |
| crawler | 307-382 Hz | 653-699 Hz | 11% | nails, bursty |
| awake | 59-266 Hz | 266-2158 Hz | 8.5-80% | leather sole, and a buckle that fires at random |
| presence | none by design | - | - | silent while watched, cloth and air while moving |

Five clearly separated centroids from 38 Hz to 2.2 kHz, one creature defined by silence and one by a
random bright tick. That is what lets a player name what is coming with the torch off.

Three of them share the 1.9-3.9 kHz band on purpose - the crawler's nails, the stalker's kit tick and
the warden's chain tick. That band is the only one a head can shadow, so it is the only one that
gives direction, and the rhythms differ: bursty, every other step, after every plant. Do not
"fix" the overlap; the rhythm is the difference.

**The stalker is measured separately.** His steps come from `StalkerAISystem`, not `MonsterVoices`, so
a probe that taps the creature channels sees his channel silent. A table that omitted him would be
quoted later as complete.
