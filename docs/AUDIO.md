# NIGHTFALL — الصوت (the sound layer)

Every sound in the game is made at runtime or played from a generated clip. Nothing is
licensed, nothing is downloaded, and there is one audio graph for all of it.

## 1. One graph, one mute

`src/game/systems/AudioEngine.ts` owns the only `AudioContext` in the project.

```
source -> bus gain -> duck stage -> master gain -> limiter -> destination
                       \-> room send -> convolver -/
```

- Buses: `ambience`, `footsteps`, `monsters`, `voice`, `cues`, with the default levels in
  `AUDIO_MIX`. The limiter (threshold -6 dB, ratio 12) is the last thing before the output,
  so six creatures and a scare in one corridor cannot clip.
- One mute: the HUD's sound button and the **M** key both call `AudioEngine.setMuted`. Before
  this, the creature voices owned a second context the button could not reach, so a muted
  game still had six voices in it.
- Audio starts only after a real gesture, because browsers require one. `verify:content`
  fails if a second `AudioContext` ever appears in the source.

## 2. Footsteps

`FootstepSystem.ts`. The surface comes from the level's floor plan (`SURFACE_ZONES`), and the
step is synthesised from that material's own recipe: tile click and ring, concrete body,
carpet hush, wet tile with a splash, steel grating with a ringing plate. Steps are driven by
distance travelled, so the cadence follows walk and sprint and stops when he stops.

## 3. Room tone

`RoomAmbience.ts`. A bed per space, crossfaded by the player's position:

| Space | What you hear |
|---|---|
| corridor | fluorescents at 100/200 Hz with a slow flicker, air handling |
| wards | quieter hum, a drip somewhere |
| service passage, undercroft | deep air, water, pipes taking the strain |
| laundry | three washers, a motor, water in the sluice |
| records | room tone, paper moving, a clock |
| control | fan, 50 Hz hum, relays, CRT whine |
| generator | the diesel set; sputters when the substation is down, runs when it is up |
| vestibule | sign buzz, wind through the door |

### Room level, and the air layer

The beds were authored at different amplitudes and never compared, so the rooms were 8 dB apart
from each other: the corridor nearly silent, the generator room shouting. Each room now carries a
`ROOM_TRIM` - one number, solved rather than guessed - applied to everything a room is made of
except its air.

Solved in one pass from two measured components per room: the low content below 700 Hz, which the
trim touches, and the air, which it does not. Target -14.1 dBFS rms at the room's own bus, which
is about -30 at the master tap once the ambience bus gain is applied, with the laundry and the
generator allowed 3 dB more because they are machine rooms. Measured after solving, from a second
process on a second server: ward -14.3, corridor -14.6, service -14.1, undercroft -14.0, laundry
-11.6, records -14.2, control -14.5, generator -11.5, vestibule -14.1. Every room within 0.5 dB of
its target and the spread across nine rooms 3.1 dB. Quote 3.1 and 0.5, not 3 and 0.3.

The air is deliberately outside the trim. Every bed is built from 40-520 Hz drones, water and hum,
and a phone speaker rolls off below about 500 Hz: modelled on the user's handset the room floor
fell 23 dB below the full-range floor and the building went quiet between creatures. Each room
therefore has two air bands a few semitones apart, drifting at different rates, in the band a
handset reproduces. Taking them down with the low content would buy a limiter reading at the cost
of the room, which is why they bypass the trim.

One measurement limit, recorded so nobody reads a solved number where there is not one: the
component probe lowpasses at 700 Hz to separate low content from air, and the vestibule's air bands
are at 650 and 1050 Hz, so its air component reads as silence. Its total is correct and its trim
was solved from the full-band delta. The vestibule is the one room whose air has not been measured
directly.

Room tone is not what the master tap measures at idle. Muting the ambience bus changes the tap's
rms by 0.6 dB, because the creature channels and the player's own layers dominate it. See section
13 for what that cost before it was found.

## 4. The creatures

`MonsterVoices.ts` is the procedural layer for movement and presence: six different sound
families, spatialised with HRTF, one per creature. The rules from the creature voice design
are enforced in the recipes: the presence has no transient at all, the crawler bursts five to
seven nail clicks and then drags, the stalker's wet drag lands on every second step, the nurse
never sustains a tone (her pause is the signature), the patient never pauses, the warden's
sub thud lands before the chain, and the horn sits at 82/120 Hz so it does not share the
stalker's partial in the same corridor.

The AI-driven Stalker is not one of the director's roaming cast, so the game hands its voice
in through `MonsterDirector.extraVoices` every frame.

Each family has a measured level trim (`VOICE_LEVEL`), because the recipes were written at
very different amplitudes: played alone at 15 m with the room ducked away, the spread was
22 dB before trimming and is under 6 dB after.

## 5. Spoken lines

`src/game/content/voice-lines.json` is the only place the words live. `VoicePlayer.ts` plays
`public/audio/voice/<id>.ogg` through the voice bus.

- 50 lines: the survivor's barks by state, his whispers, the three dhikr phrases and the twelve
  creature lines, plus Lilian's twelve, which the companion owns and this player carries.
- Spatial for creatures, in the player's head for the survivor.
- Held for the clip's real length, so the subtitle and the fear system follow the performance
  instead of an estimate.

**The hard line** (`docs/ARABIC-VOICE-SCRIPT.md`): the survivor's lines and the dhikr are
played exactly as generated. No pitch shift, no filter, no chopping, never layered under a
scare. Only the six creatures are treated, and `verify:content` fails if that ever changes.

The three dhikr phrases in this file are generated performances. The Quran is not in this file
at all: a synthesised recitation is not something this game ships, and `verify:content` fails if
a `kind: "quran"` line ever appears here or in `DHIKR_CYCLE`.

### The recitations

`DhikrController` plays three real recordings from `public/audio/dhikr`, named by
`RECITATION_CLIPS`:

| id | Surah | Length |
|---|---|---|
| `dhikr-falaq` | Al-Falaq 113: 1-5 | 35.2 s |
| `dhikr-nas` | An-Nas 114: 1-6 | 50.1 s |
| `dhikr-ikhlas` | Al-Ikhlas 112: 1-4 | 25.4 s |

Reciter Aaqib Azeez (عاقب عزيز), Hafs an Asim, murattal. CC0 1.0, via Wikimedia Commons. The
files are Wikimedia's own Ogg Vorbis transcodes of the CC0 MP3s; the licence record, with the
sha256 of each file and the page it came from, is `public/audio/dhikr/LICENSES.json`.

**Credit: Quran recitation: Aaqib Azeez, CC0 1.0, via Wikimedia Commons.** CC0 requires no
attribution. It is written because it is right.

**The recitation is never processed.** Its buffer goes through one gain straight to the master:
no room send, no reverb, no pitch, no ducking of the recitation, no layering under a scare. The
gain is per clip, on `RECITATION_CLIPS` in `DhikrController.ts`, and it is a level, set so the
limiter never touches the signal either, because a limiter acting on a recitation is processing
like any other. Each clip's own peak is held 4 dB under the limiter's -6 dBFS threshold, at
-10 dBFS. The measured peaks are Al-Ikhlas +0.30 dBFS (a single sample), Al-Falaq -2.52 and
An-Nas -2.51, so the factors are 0.3, 0.42 and 0.42, and the peaks after them are -10.16, -10.05
and -10.03 dBFS. Normalising by peak rather than by one factor for all three is why An-Nas is not
2.8 dB quieter than it has any reason to be: the three land at -26.5, -25.9 and -26.4 dBFS rms,
about 17.5 dB under the survivor's spoken line at -8.5. Computed from the files' own peak and rms
levels against a master gain of 1, not re-measured through the graph; the first real measurement
will be a listening check.

**The room ducks under him.** `RECITATION_ROOM_DUCK` dips the ambience bus 6.9 dB (0.45) for as
long as he recites and lets it back over about a second (`RECITATION_ROOM_RESTORE_SECONDS`), with
a 90 s safety hold in case an episode dies. The duck is on the room, never on the recitation:
with room tone at about -30 dBFS at the master tap, it puts the three recordings roughly 10 dB
over the room while they play instead of 0.6 to 3.5 dB. It is also the right sound. He has
stopped moving and he is whispering, so the hospital's hum falling away under him is what that
should sound like, and it gives the fear drop the mechanic already applies a sound to go with it.

**The silent fallback is the default.** If a recording is missing, fails to fetch or fails to
decode, `playRecitation` returns 0 and he recites silently: the line on screen and the
breathing, with the same three effects. There is no Al-Baqarah passage in the tree: a
`LONG_RECITATION` was declared for 2: 285-286, no recording existed, nothing ever selected it,
and it was removed on 2026-12-31 rather than left as a fragment of scripture that could only
ever be text. If the last room gets it, it arrives as a recording added like the other three.

**The line that is not a mixing decision.** No monster quotes or mocks a verse, and no creature
sound may be derived from these recordings. `verify:content` requires each file to be present,
to hash to the file its licence row describes, to be a real Ogg Vorbis recording rather than a
clip from `public/audio/voice`, and to have no synthesised clip of the same id in the tree.
Lilian's scream is the same as the recitation: it must be a human recording.

## 6. Stings

`SoundscapeSystem.playCue`: the Stalker noticing, three fear thresholds (55%, 75%, 92%), an
objective closing, the power returning, hiding, the gate, the exit, pickups, damage, the
attack wind-up and the escape.

## 7. Measured, not claimed

`scripts/audio-check.mjs` plays the game in headless Chrome with the sound on, unlocks it with
a click, taps the master after the limiter, and records each scenario. `scripts/audio-analyze.py`
measures the files. Latest run:

| Check | Result |
|---|---|
| Mute | peak -72.3 dBFS / RMS -96.3 muted, -7.9 / -15.6 unmuted |
| Bed under a spoken line | 100 Hz hum drops **10.0 dB** while the line plays, back to within 5 dB after |
| Spoken lines | survivor -8.5, dhikr -9.7, a creature line at 15 m -13.0 dBFS |
| Creatures at 15 m, isolated | crawler -7.8, presence -6.9, nurse -7.8, patient -7.4, warden -2.2 dBFS |
| Band separation | NOT PASSING as measured: see below |
| Rhythm separation | indicative only: 12 s windows hold one to five onsets, which is not a distribution |

The band check does not pass yet, and the reason is the measurement rather than the mix.
The rig now mutes the ambience and voice buses outright (setting their gain to zero, not the
duck stage, because the voice player restores the duck when a line ends and the bed came back
mid-window). With the bed gone, every one of the five creature recordings still returns a
dominant partial of 218-222 Hz and a centroid of 1.1-1.5 kHz, including the crawler, whose
whole signature is nails at 2.5-4 kHz. A value that identical across five different recipes
is an artefact of the capture path, not a property of the voices, so the number is not usable
and is not claimed. The fix is to measure the synthesis rather than the recording: render
each voice into an OfflineAudioContext, or tap the channel before the panner. Reading the
analyser's spectrum in the page was tried twice and crashed the session both times, so the
offline render is the route to take, not another live capture.

The rhythm check needs longer windows per creature. Both are rig work, not game work.

## 8. The duck curve, isolated

`scripts/duck-curve.mjs`: the player stands in one room for the whole run, every bus except
ambience is muted at the gain node, and the duck is driven by script through the same
`AudioEngine.duck` the game calls. Each reading averages five seconds, because the corridor
bed's own flicker is several decibels and would otherwise swamp the step. The drop is the
baseline minus the reading.

| Stalker distance | duck factor | bed level | drop |
|---|---|---|---|
| 12 m or more | 1.0 | -24.5 dB | 0 |
| 9.6 m | 0.9 | -25.3 dB | -0.8 dB |
| 7.2 m | 0.8 | -26.4 dB | -1.9 dB |
| 4.8 m | 0.7 | -27.4 dB | -2.9 dB |
| 2.4 m | 0.6 | -28.7 dB | -4.2 dB |
| contact | 0.5 | -30.3 dB | -5.8 dB |

That tracks 20*log10(factor) to within 0.3 dB at every step, so the room tone really does
step back as the creature closes, and by 5.8 dB at contact.

## 9. Direction, which is only half measured

At 60 degrees off axis in the corridor, the warden (30-45 Hz sub band) gives an interaural
level difference of -1.6 dB at 3 m, -1.3 dB at 5 m and -1.6 dB at 8 m. That is not a
direction a player can use, and it is not a bug in the panner: a 30-45 Hz source has almost
no shadow across a human head, so the physics gives no level cue to work with.

The interaural time difference could not be measured reliably in this rig: with a sparse
transient source the cross-correlation locks onto whichever loudest event is in the window,
which gave a 604 us reading for a source straight ahead. The high-band creatures (the
crawler's nails at 2.5-4 kHz) should localise far better, but the comparison run did not
complete, so it is not claimed.

What follows from the part that did measure: direction in this game comes from the high band,
not from the low. The crawler's clicks and the nurse's heels carry it; the warden and the
stalker carry distance and presence, not bearing.

So both low-band creatures gained a high-band component on their footfall: the stalker a
quiet buckle tick at 2.9-3.6 kHz on about six steps in ten, the warden a chain link tick at
1.9-2.8 kHz on half of his plants. Quiet on purpose: they should locate him, not announce him.

The panner itself is fine, and that was measured in isolation rather than through the game: a
2.5 kHz oscillator through the same HRTF panner gives 5.6 dB of interaural level at 3 m off
axis one way and 3.8 dB the other. What could not be measured is the same figure inside the
game: injecting a fixed voice state into the director produced the same 2.1 dB at every
bearing and distance, which means the injection never reached the panner. That is a fault in
the rig, not a finding about the game, so it is not quoted. Judging the bearing of the new
tick needs a listener, not this harness.

## 10. Re-running the checks

```
npx vite --port 5173 --host 127.0.0.1 &
node scripts/audio-check.mjs foot|rooms|creatures|misc|duck|all
node scripts/creature-probe.mjs      # one creature at a time, bed ducked away
node scripts/duck-probe2.mjs         # the bed under a spoken line
python3 scripts/audio-analyze.py     # needs the captures converted to /tmp/an/*.wav
```

## 11. Payload, and two facts worth not re-litigating

**The audio layer is 1.3 MB.** That is 53 Opus clips under `public/audio/voice`, measured from the
tree. The master WAVs those were encoded from are 8.34 MB and are deliberately not in the
repository, and the companion's own WAVs used to take 2.73 MB of the payload before her lines moved
onto the shared voice bus. So: masters are 8.34 MB, what ships is 1.3 MB. The saving is real, and it
is easy to re-litigate months later by someone who finds the masters on a disk and assumes they are
in the build.

**The Stalker has a voice; it was just never asked to speak.** `MonsterVoices.ts` carries a full
recipe for it, plus a panner and a bus, and its three Arabic lines (`stalker-1`, `stalker-2`,
`stalker-3`) existed as clips. But the voice wiring only covered the director's roaming cast, and
the Stalker is not one of those, so for the whole of the game the thing that hunts you had a stride
and a breath and no voice. It now speaks on the state change: `stalker-3` when it commits to a
chase, `stalker-1` or `stalker-2` at random when it starts investigating or searching.

**The 35.5 dB duck figure is unverified.** It was measured at 100 Hz as the Stalker closed, but the
player changed rooms during the test, so most of the drop was the previous room's bed ending rather
than the duck itself. The duck exists and is wired to the same bus and limiter - half the room tone
at contact - but the number needs re-measuring with the voice bus silenced before anyone quotes it.

## 12. The fairness rule, measured

The rule: the player must never be killed by something he could not hear coming, and the sound
that warns him must be the sound of the creature being there rather than the sound of it arriving.

The test, per creature: the tell must clear the room floor by 6 dB at a distance that buys at
least eight seconds at that creature's own hunting speed, sit between 12 and 18 dB over the floor
at 4 m so that close is present and not deafening, and fall under 6 dB by 40 m so that distance
still means something. Eight seconds is two seconds of reaction plus six of margin; the earlier
"can he turn and move in 2 s" test was the wrong question, because it measures the wrong thing.

Measured peak over the room floor, dB. Full-range chain, floor -25.3 dBFS:

| creature |  4 m |  8 m | 16 m | 24 m | 32 m | 40 m | 6 dB crossing |
|----------|------|------|------|------|------|------|---------------|
| stalker  | 12.1 | 13.2 |  9.8 |  7.5 |  5.0 |  3.5 | ~32 m, 9.0 s  |
| crawler  | 14.4 | 11.1 |  9.3 |  6.3 |  4.7 |  4.8 | ~31 m, 10.0 s |
| presence | 16.1 | 15.1 |  8.3 |  6.2 |  2.0 |  0.0 | ~26 m, 13.7 s |
| nurse    | 13.6 | 12.2 |  7.8 |  4.8 |  2.6 |  3.0 | ~26 m, 10.0 s |
| patient  | 12.5 | 15.6 |  8.9 |  5.8 |  1.3 | -0.6 | ~24 m, 10.9 s |
| warden   | 15.2 | 12.7 |  9.9 |  7.2 |  3.7 |  2.0 | ~26 m, 8.7 s  |

Tolerance: plus or minus 2 dB. The windows are single footfalls, and a single footfall is one
sample of an uneven gait - the stalker drags on every second step and the patient's shuffle is
deliberately uneven - which is why a cell can read 1 dB higher at 8 m than at 4 m. The cells are
not exact and should not be read as exact.

Distinctness is not a centroid rule on its own. Two voices are distinct if they differ by 15% on
spectral centroid OR by a factor of three or more on attack time. The rule was first written as
centroid and dominant partial only, and that is too weak: the stalker and the seventh creature
measured 16% apart on centroid with fundamentals 4% apart, which reads as a near miss on paper,
while their attacks are 0.08 s and 0.33 s - a snap against a swell. A 0.08 s snap and a 0.33 s
swell are further apart to a listener than 16% of centroid, so the envelope counts, and a report
that rounds a 16% measurement into a pass teaches everyone downstream to stop trusting the number.

On a phone speaker (high-pass 450 Hz, low shelf -9 dB at 200 Hz, +2.5 dB at 2.5 kHz) the same six
pass all three rules with a floor of -35.0 dBFS. The phone chain runs hotter relative to its floor
because the room loses more of itself to a handset than the creatures do; the meaningful phone
tests are audibility and the crossing distance, not the 12-18 dB band.

### The seventh

الصاحي is not in the six-recipe table, and he was missed by the first fairness pass because of it.
He is the creature where the tell carries the most weight: the garage shutter moving wakes him and
nothing else does (awakenRadius 0), so there is no proximity cue behind the sound.

Measured after normalising him: 15.6 dB over the floor at 4 m, 12.6 at 16 m, crossing 6 dB at
about 28 m, which is 10.8 s at his 2.6 m/s hunting speed against the 20.8 m his 11 m notice radius
implies. 4.5 dB at 40 m. On the phone chain 17.9 at 4 m, crossing about 35 m, 7.2 at 40 m. He
passes all three rules on both chains.

He was 35 dB too loud before this. His trim was still 28 from the old table, which put his notice
at +20.4 dBFS four metres away - 26 dB over full scale and into the limiter. A creature that loud
is not a creature, it is an event that drowns the game.

He is distinct from the warden and the stalker: centroid 1824 Hz against 796 and 1536. His dominant
partial is 129 Hz, four per cent from the stalker's 124, so the two are separated on centroid (16%)
and on envelope rather than on pitch - the stalker's notice reaches its peak in 0.08 s and the roar
takes 0.33 s, a snap against a swell. The warden's horn is shaped like the roar (0.38 s attack) but
its centroid is more than an octave and a half lower.

Two things this measurement caught that no amount of listening would have:

- The distance makeup, `level * (1 + max(0, d - 5) * 0.12)`, grew without limit and multiplied
  by 4.2 at 32 m, which cancelled the panner's falloff exactly. Every creature was audible from
  every distance and none of them could be placed. It is deleted; how far a creature carries is
  now the panner's `rolloffFactor`, one number per creature, set from its own budget.
- The crawler's tell was seven 20 ms clicks through a bandpass at Q 10. A tenth-of-an-octave
  filter on a 20 ms click keeps almost none of the energy: measured, the crawler sat 7.6 dB BELOW
  the room floor four metres away - a tell that was not playing. Q 2.5 and 45 ms keeps the same
  nails and the same rhythm.

The beds are 40-520 Hz, so on a handset the room floor fell 23 dB and the building went silent
between creatures. Each room now carries an air layer in the band a handset can reproduce, two
bands a few semitones apart drifting at different rates, per room. Corridor 1850/2400 Hz, ward
1500/2050, service 1150/1750, undercroft 850/1350, laundry 2500/3300, records 1400/1950, control
2100/2750, generator 780/1250, vestibule 650/1050.

## 13. Before reporting a defect, prove the state

Assert the state you measured in; do not assume it. A negative result is the most dangerous
measurement in the building, because it agrees with the hypothesis that nothing is wrong.

Three separate faults in one day were the instrument rather than the game, and all three were the
same shape: a number taken in a state nobody checked. A footfall window whose clock never advanced,
so it measured silence and the table was the notice cue alone. A teleport that put the player in
the wrong room, so a room's level was another room's. A master-tap reading taken while a scripted
beat was walking the player, which attributed 7.3 dB of the idle floor to footsteps.

That last one is worth keeping as the worked example, because it is still in an older mute table
and will be re-opened by whoever reads it next. Measured directly on the bus, with the player at
rest and the state asserted - speed 0.00, isMoving false - the footsteps bus is at -120 dBFS
(digital silence) and so is the voice bus. FootstepSystem has one producer and gates on
speed < 0.12. So the idle floor at rest is honest: a standing player contributes nothing to it, and
the 7.3 dB was a scripted walk.

The rule for anything measured in the live game: log the state beside the number. Distance, speed,
motion state, which room, which bus, whether a script is running. A number without its state has
cost more windows than any bug in the audio.

## How audio changes arrive

Patches carry `src/` only. Every probe, meter and one-off script lives in the worktree where it
was written and does not travel with the game code.

The reason is not tidiness. A probe that travels with a patch is how a diff ends up modifying a
file that was never created in the branch it is applied to, which rejects the patch and costs
whoever integrates it time to diagnose a fault that was never about the audio at all. Two of the
three rejected audio patches in one night were exactly that.

If a measurement needs to be repeatable, the number and how it was taken belong in this file, in
prose, next to the thing they describe - not as a script in `scripts/`.
