# Creature voice design

What each of the six sounds like, and what has to be true for a player to name it with
their eyes closed. The audio agent owns the sound layer and the mix; this is the design
brief it implements, and the checklist a rendered voice is measured against.

The rule for the whole cast: every creature sits in its own frequency band and its own
rhythm. Two creatures may share a band or a rhythm, never both.

## The six

### crawler
- **Band:** high, 2.5-4 kHz. Nails on tile.
- **Rhythm:** fast and irregular, five to seven clicks in a burst, then a wet drag.
- **Tell at 20 m:** clicking that stops when it stops moving.
- **Never:** a voice, a breath with pitch, or anything low enough to be mistaken for the
  patient's drag.

### presence
- **Band:** very low plus a beating pair around 196 Hz.
- **Rhythm:** no footfalls at all. A drone that swells and never resolves.
- **Tell at 20 m:** a tone that beats against itself, and silence where footsteps should be.
- **Never:** a transient. Nothing in this voice may have an attack, or it stops being the
  thing that makes no sound when it moves.

### nurse
- **Band:** mid, 1.5-1.8 kHz clicks plus a 174 Hz triangle under them.
- **Rhythm:** two heel clicks, a pause that lasts too long, two more.
- **Tell at 20 m:** the pause. The gap is the signature, not the step.
- **Never:** a continuous sound. Her silence between steps is the threat.

### patient
- **Band:** low-mid, 500-900 Hz noise plus an 88 Hz saw that falls in pitch.
- **Rhythm:** uneven four-beat shuffle, one foot dragging, constant and relentless.
- **Tell at 20 m:** a moan that slides downward and never quite ends.
- **Never:** a pause. This one must sound like it will not stop, because it will not.

### warden
- **Band:** sub, 30-45 Hz thud, 220 Hz chain drag, a horn that is not a voice.
- **Rhythm:** one heavy plant per step, then the chain catching up.
- **Tell at 20 m:** the sub thud arrives before the chain, so the room feels it first.
- **Never:** speed. Nothing about him may sound quick.

### stalker
- **Band:** 420 Hz lowpassed noise plus a 58 Hz body, with a wet slap on the trailing foot.
- **Rhythm:** long slow stride, uneven because one leg drags.
- **Tell at 20 m:** the drag on every second step, and a sub-bass breath underneath.
- **Never:** a run. It is always walking, which is worse.

## What a rendered voice is checked against

1. **Band separation.** Measure the spectral centroid and the dominant partial of each
   voice over a five second window. No two creatures within 15% of each other on both.
2. **Rhythm separation.** Measure the inter-onset interval distribution. No two creatures
   sharing both a mean interval within 10% and the same variance class (steady / bursty /
   pausing).
3. **The blind test.** Play five seconds of one creature at 15 m, no visuals. The listener
   names it or says "don't know". Six for six is the bar.
4. **Nothing masks.** With all six in one corridor the crawler's clicks and the nurse's
   heel clicks must still be separable, because they share a rough band and differ only in
   rhythm.

## Current state

`src/game/systems/MonsterVoices.ts` in this branch is the earlier WebAudio sketch of the
design above. It is not the shipping sound layer and should not be extended further: the
audio agent's implementation replaces it. Keep it only until that lands, then delete it in
the same change that wires the replacement, so the project does not carry two voices.
