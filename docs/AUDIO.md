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

- 41 lines: the survivor's barks by state, his whispers, the six dhikr lines, and the twelve
  creature lines. Plus Lilian's twelve, which the companion owns and this player carries.
- Spatial for creatures, in the player's head for the survivor.
- Held for the clip's real length, so the subtitle and the fear system follow the performance
  instead of an estimate.

**The hard line** (`docs/ARABIC-VOICE-SCRIPT.md`): the survivor's lines and the dhikr are
played exactly as generated. No pitch shift, no filter, no chopping, never layered under a
scare. Only the six creatures are treated, and `verify:content` fails if that ever changes.

The six dhikr lines are generated performances. Three of them are Quran, and the script
document asks for a human recording reviewed word by word; that recording drops into the same
slot with no code change. Lilian's scream is the same: it must be a human recording.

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

## 8. Re-running the checks

```
npx vite --port 5173 --host 127.0.0.1 &
node scripts/audio-check.mjs foot|rooms|creatures|misc|duck|all
node scripts/creature-probe.mjs      # one creature at a time, bed ducked away
node scripts/duck-probe2.mjs         # the bed under a spoken line
python3 scripts/audio-analyze.py     # needs the captures converted to /tmp/an/*.wav
```

## 9. Payload, and two facts worth not re-litigating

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
