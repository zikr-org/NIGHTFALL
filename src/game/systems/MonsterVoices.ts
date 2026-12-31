import * as pc from "playcanvas";
import { MONSTER_BY_ID, type MonsterId } from "./MonsterRoster";
import { AudioEngine } from "./AudioEngine";

export type VoiceCue = "step" | "notice" | "hunt" | "scare" | "calm";

/**
 * How long the nurse's silence has to last before it reads as "she has stopped to look" rather
 * than as the sound dropping out.
 *
 * Measured against what she is doing: her two heel clicks are 0.22 s apart and ring for about
 * 0.1 s, so a walking pair occupies roughly 0.32 s of a 1.6 s step - which leaves 1.28 s of
 * silence, and that is where this number comes from. It is also the length of the held beat
 * authored into her shuffle clip (1.27 s), which is the same number arrived at from the other
 * direction. Below about 1.0 s the gap reads as a missed beat rather than a decision; above
 * about 3 s the player stops listening and the tension leaks out of it.
 *
 * At hunting speed there is no room for it and there should not be: her cadence is 0.5 s, so
 * the pause is not a tempo she keeps but the thing she does when she stops.
 */
export const NURSE_PAUSE_SECONDS = 1.27;

export interface VoiceState {
  id: MonsterId;
  position: pc.Vec3;
  motion: "idle" | "move" | "hunt" | "scare";
  /** Seconds until the next footfall, owned by the caller's gait. */
  footfallInterval: number;
  /**
   * Foot contacts the animation reported this frame, where the gait has measured contacts.
   * Present means the clip owns the cadence; absent means the interval above does.
   */
  contacts?: number;
  /** How far the player is, in metres. */
  distance: number;
  active: boolean;
}

interface VoiceChannel {
  panner: PannerNode;
  gain: GainNode;
  nextStep: number;
  /** Seconds since the animation last reported a contact, for the timer fallback. */
  contactSilence: number;
  nextBreath: number;
  /** Footfalls since the creature woke, so a one-legged drag can land on every second step. */
  steps: number;
  /** A drone that keeps running under everything else; only the Presence uses it. */
  drone: { oscillators: OscillatorNode[]; gain: GainNode; filter: BiquadFilterNode } | null;
}

/**
 * Per-creature amplitude, measured rather than guessed. This is the ONLY gain stage between a
 * recipe and the panner: the recipes are authored at their own amplitudes, and this number
 * brings each creature's loudest layer to the same reference peak (see the note below).
 *
 * It is not a taste control. Measured flat-chain peak of each creature's footfall and notice at
 * 4 m before this table was set: stalker -18.8, crawler -37.0, presence -16.0, nurse +7.9,
 * patient +3.4, warden +14.9 dBFS, a 52 dB spread. Equalising on peak leaves a 8.5x spread in
 * this table because a burst of seven clicks and a 0.9 s sub-bass thud have very different
 * crest factors; equalising on loudness would leave a different spread and would let the
 * warden's sub back over the limiter. Peak is the number the fairness rule is written in.
 */
/**
 * Per-creature trim in the band a handset reproduces, 900-2000 Hz, in decibels, applied as a peaking
 * filter in the channel rather than by moving AMP.
 *
 * Measured at each creature's own sight radius in that band at the master, with the room silent and
 * the player's own boots in the same run (-58.3 dBFS walking, -50.1 running): the six non-seventh
 * creatures spanned 13.5 dB, patient -34.1 down to zombie -47.6, which is not a roster that can be
 * equally fair. These four numbers close that spread to about 7 dB. AMP is untouched because AMP is
 * the peak equalisation the fairness rule is written in; this is a band, not a level.
 *
 * The constraint each number had to keep: nobody drops under his own boots at a run.
 */
const MID_TRIM: Record<string, number> = {
  patient: -1.5,
  crawler: -1.6,
  nurse: 1.5,
  zombie: 2
};

/**
 * The three bands the trim is applied in. One peaking filter at 1400 Hz moved the band by a quarter
 * of its nominal decibels - the darkness layer's lesson, that a peak's number is not the band's
 * number - so it became three overlapping peaks at Q 0.7, which cover 900-2000 as a plateau. Three
 * stacked peaks overshoot the other way: measured, the band moves by about twice the nominal value
 * (patient -4 gave -8.2 dB, zombie +6 gave +12.2). The numbers above are the nominal values that
 * land on the intended deltas - patient -3, crawler -2, nurse +2, zombie +4 - not the deltas.
 */
const MID_TRIM_BANDS = [1000, 1400, 2000];

const AMP: Record<string, number> = {
  stalker: 2.6,
  crawler: 7.8,
  presence: 2.2,
  nurse: 6.24,
  /**
   * +4 dB in two steps on 29 Dec, both from measurement rather than impression, because his warning
   * is the only thing carrying his approach when the player has his back turned.
   *
   * First +3 (4.65 -> 6.57): with the room floor measured in its own state and his cue with the
   * ambience bus muted, he sat 3.4 dB over the floor broadband at nine metres, which is a warning
   * that only holds in a quiet room.
   *
   * Then +1 (6.57 -> 7.37): measured at his channel tap with the gain ramp settled, his quietest
   * beat at nine metres sat at -21.6 dBFS against the room's loud moments at -26.7, and the rule is
   * that every beat clears the room's p90 by 6 dB. He now reads -20.9 and inside it.
   */
  patient: 7.37,
  warden: 1.73,
  /**
   * The seventh creature, the one that was a person and is now up and walking. Not part of the
   * six-creature fairness pass; left at its measured trim.
   */
  zombie: 1.6
};

/**
 * How far each creature's voice carries. The panner's inverse law is the same shape for
 * everyone, so the only per-creature lever is how fast it falls away. These are set from the
 * fairness budget: the tell must clear the room floor by 6 dB at a distance that buys at least
 * eight seconds at that creature's own hunting speed, and must be under 6 dB by 40 m.
 *
 *   stalker  29 m needed -> 0.38      nurse    21 m -> 0.57
 *   crawler  25 m         -> 0.45     patient  18 m -> 0.70
 *   warden   24 m         -> 0.48     presence 15 m -> 0.91
 *
 * There is no distance makeup any more. It existed to keep far voices audible, but it grew
 * without limit and cancelled the falloff completely, which is how every creature ended up
 * audible from every distance and none of them locatable.
 */
const CARRY: Record<string, number> = {
  stalker: 0.38,
  crawler: 0.45,
  presence: 0.8,
  nurse: 0.57,
  patient: 0.7,
  warden: 0.48,
  zombie: 0.48
};

const reducedMotion = (): boolean => document.documentElement.dataset.reducedMotion === "true";

/**
 * Six procedurally synthesised voices. Nothing is recorded: every sound is an
 * oscillator, a noise buffer or a filter envelope built at runtime, so the whole
 * cast is free, original and owned by the project.
 *
 * The brief is that each creature is identifiable with your eyes closed, so each
 * voice is built from a different sound family rather than a different pitch of
 * the same one.
 */
export class MonsterVoices {
  private readonly channels = new Map<MonsterId, VoiceChannel>();
  private readonly lastDistance = new Map<MonsterId, number>();

  /**
   * The voices share the game's single audio graph: one master level, one limiter, one
   * mute. They used to own a second AudioContext that the HUD's sound button could not
   * reach, which meant a muted game still had six creatures in it.
   */
  constructor(private readonly engine: AudioEngine) {}

  get isRunning(): boolean {
    return this.engine.isReady;
  }

  private channelFor(id: MonsterId): VoiceChannel | null {
    const context = this.engine.context;
    const master = this.engine.bus("monsters");
    if (!context || !master) return null;
    const existing = this.channels.get(id);
    if (existing) return existing;
    const panner = context.createPanner();
    panner.panningModel = "HRTF";
    panner.distanceModel = "inverse";
    // How far a creature carries is the only per-creature distance control: the law itself is
    // shared, the rolloff comes from CARRY, and nothing adds gain back with distance.
    panner.refDistance = 5;
    panner.maxDistance = 55;
    panner.rolloffFactor = CARRY[id] ?? 0.5;
    const gain = context.createGain();
    gain.gain.value = 1;
    // The band trim sits between the channel and the panner, so it moves the creature in the phone's
    // band without touching its peak or its distance law.
    let last: AudioNode = gain;
    for (const hz of MID_TRIM_BANDS) {
      const mid = context.createBiquadFilter();
      mid.type = "peaking";
      mid.frequency.value = hz;
      mid.Q.value = 0.7;
      mid.gain.value = MID_TRIM[id] ?? 0;
      last.connect(mid);
      last = mid;
    }
    last.connect(panner);
    panner.connect(master);
    const channel: VoiceChannel = { panner, gain, nextStep: 0, contactSilence: 0, nextBreath: 3, steps: 0, drone: null };
    this.channels.set(id, channel);
    return channel;
  }

  /**
   * Move the listener to where the player is heard from. The caller decides what that is, and it is
   * the camera (MonsterDirector passes the camera's position and forward), not the body: in first
   * person that is the same thing, and in third person it is deliberate. This comment used to say
   * "the player's ears, not the camera's origin", which was the opposite of what the game does and
   * is how a wrong statement about the listener got written down twice.
   */
  setListener(position: pc.Vec3, forward: pc.Vec3, up: pc.Vec3): void {
    const context = this.engine.context;
    if (!context) return;
    const listener = context.listener;
    if (listener.positionX) {
      const t = context.currentTime;
      listener.positionX.setTargetAtTime(position.x, t, 0.05);
      listener.positionY.setTargetAtTime(position.y, t, 0.05);
      listener.positionZ.setTargetAtTime(position.z, t, 0.05);
      listener.forwardX.setTargetAtTime(forward.x, t, 0.05);
      listener.forwardY.setTargetAtTime(forward.y, t, 0.05);
      listener.forwardZ.setTargetAtTime(forward.z, t, 0.05);
      listener.upX.setTargetAtTime(up.x, t, 0.05);
      listener.upY.setTargetAtTime(up.y, t, 0.05);
      listener.upZ.setTargetAtTime(up.z, t, 0.05);
    } else {
      listener.setPosition(position.x, position.y, position.z);
      listener.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
    }
  }

  /** Advance every creature's voice: footsteps, breathing and proximity cues. */
  update(dt: number, states: VoiceState[]): void {
    const context = this.engine.context;
    if (!context || !this.isRunning) return;
    const now = context.currentTime;
    for (const state of states) {
      const channel = this.channelFor(state.id);
      if (!channel) continue;
      // The position is followed whenever the creature is awake. It used to freeze past 34 m,
      // which meant anything further away kept sounding from where it was last at 34 m: the
      // level stopped falling and the bearing stopped being true. The panner's maxDistance
      // already bounds how far it can be heard, so the gate was doing nothing but lying.
      const target = state.active ? state.position : null;
      if (target) {
        if (channel.panner.positionX) {
          channel.panner.positionX.setTargetAtTime(target.x, now, 0.08);
          channel.panner.positionY.setTargetAtTime(target.y, now, 0.08);
          channel.panner.positionZ.setTargetAtTime(target.z, now, 0.08);
        } else {
          channel.panner.setPosition(target.x, target.y, target.z);
        }
      }
      if (!state.active) {
        channel.nextStep = now + 0.4;
        channel.nextBreath = now + 2.5;
        this.stopDrone(channel);
        continue;
      }
      if (state.id === "presence") {
        this.ensureDrone(channel, state.motion === "hunt" ? 0.07 : 0.045);
        // Heard only while it is moving, and it only moves while he is not looking at it.
        if (channel.drone) {
          const target = state.motion === "idle" ? 0 : (state.motion === "hunt" ? 0.07 : 0.045);
          channel.drone.gain.gain.setTargetAtTime(target, now, 0.35);
        }
      }
      // One gain stage, no distance term: how far a creature carries is the panner's job (CARRY).
      const level = AMP[state.id] ?? AMP.zombie;
      channel.gain.gain.setTargetAtTime(level, now, 0.4);
      // Gate the whole channel, not just the drone: being watched has to be silence, not quiet,
      // and a gate on one layer leaves the others audible.
      if (state.id === "presence" && state.motion === "idle") channel.gain.gain.setTargetAtTime(0, now, 0.25);

      // The cadence follows the legs. A creature hunting at 2.6 m/s on a fixed 1.1 s step is
      // covering 2.9 m per footfall, which sounds like a body being carried; but a constant
      // stride is wrong in the other direction too, because a runner's stride grows as well as
      // their cadence. Human walking is about 0.53 s per step at 1.4 m/s and running about
      // 0.33 s at 4 m/s, which is an interval that scales as speed^-0.45, and that is what this
      // uses: it takes the zombie from 1.1 s walking to 0.65 s hunting rather than to 0.34 s.
      const gait = MONSTER_BY_ID[state.id]?.gait;
      const speed = state.motion === "hunt" ? (gait?.huntSpeed ?? 1) : (gait?.patrolSpeed ?? 1);
      const scaled = gait
        ? gait.footfallInterval * Math.pow(Math.max(0.2, gait.patrolSpeed) / Math.max(0.2, speed), 0.45)
        : state.footfallInterval;
      const interval = state.motion === "idle"
        ? state.footfallInterval * 2.4
        : Math.min(3.2, Math.max(0.4, scaled));
      if (typeof state.contacts === "number") {
        // The clip says when the foot is down, so the sound cannot drift from the body. The interval
        // is still advanced underneath as the fallback for a frame where the animation reports
        // nothing - a clip change, a stalled state - so silence never becomes a gap.
        const fired = Math.min(3, Math.max(0, Math.floor(state.contacts)));
        if (fired > 0) {
          for (let i = 0; i < fired; i += 1) {
            this.step(state, channel);
            channel.steps += 1;
          }
          channel.contactSilence = 0;
          channel.nextStep = now + interval;
        } else {
          // A clip that stops reporting contacts must not turn the creature silent: a model that
          // failed to load, an animation that stalled, a state that is not running all report zero
          // while the body still moves. After two and a half seconds of that the timer takes over,
          // because a creature the player cannot hear coming is the one thing this cannot be.
          channel.contactSilence += dt;
          if (channel.contactSilence > 2.5 && now >= channel.nextStep) {
            this.step(state, channel);
            channel.steps += 1;
            channel.nextStep = now + interval;
          }
        }
      } else if (now >= channel.nextStep) {
        this.step(state, channel);
        channel.steps += 1;
        const jitter = reducedMotion() ? 0 : (Math.random() - 0.5) * interval * 0.18;
        // The Presence has no gait to keep. Its gaps are drawn from a wide, uneven range so that
        // nothing about it can be counted, hummed or predicted from the last one.
        channel.nextStep = state.id === "presence"
          ? now + 1.6 + Math.random() * 4.4
          : now + interval + jitter;
      }
      if (now >= channel.nextBreath) {
        this.breath(state, channel);
        channel.nextBreath = now + (state.motion === "hunt" ? 1.6 : 3.6) + Math.random() * 1.4;
      }

      // Proximity swell: the closer it is, the more the room carries it.
      const previous = this.lastDistance.get(state.id) ?? state.distance;
      const closing = previous - state.distance;
      this.lastDistance.set(state.id, state.distance);
      if (state.motion === "hunt" && closing > 0.02 && Math.random() < dt * 1.4) {
        this.cue(state.id, "hunt", channel);
      }
    }
  }

  /** One-shot voice events driven by the behaviour loop. */
  cue(id: MonsterId, cue: VoiceCue, channelOverride?: VoiceChannel): void {
    const context = this.engine.context;
    if (!context || !this.isRunning) return;
    const channel = channelOverride ?? this.channelFor(id);
    if (!channel) return;
    const out = channel.gain;
    switch (cue) {
      case "notice":
        this.notice(id, out);
        break;
      case "hunt":
        this.hunt(id, out);
        break;
      case "scare":
        this.scare(id, out);
        break;
      case "calm":
        this.calm(id, out);
        break;
      default:
        break;
    }
  }

  // ------------------------------------------------------------------ voices

  private step(state: VoiceState, channel: VoiceChannel): void {
    const out = channel.gain;
    const heavy = state.motion === "hunt";
    if (this.isSeventh(state.id)) { this.seventhStep(out, heavy); return; }
    switch (state.id) {
      case "stalker": {
        // A long stride with one leg dragging: the wet slap lands on every second step,
        // which is the thing a player can recognise through a wall.
        const dragging = channel.steps % 2 === 1;
        this.noise(out, heavy ? 0.16 : 0.11, "lowpass", 420, 0.7, 0.09);
        this.tone(out, 58, heavy ? 0.22 : 0.16, "sine", 0.16, 42);
        if (dragging) this.noise(out, 0.1, "bandpass", 2100, 3.5, 0.09, 0.07);
        // Bearing, not presence: something on his kit that ticks in the 1.5-4 kHz band the
        // head can actually shadow. Quiet, and only on some steps, so it locates him without
        // announcing him - his 30-45 Hz body gives distance and no direction at all.
        // A boot on a hard floor, in the band a phone speaker lives in. Measured, he was
        // 4.8 dB under the room floor at 7 m in the open with no wall involved: his body is a
        // 58 Hz sine and a 420 Hz lowpass, and that chain has a 450 Hz highpass and a -9 dB
        // shelf at 200, so he was filtered out rather than turned down. The boot is two
        // events rather than one: the crack of the sole landing, then the scuff of it
        // dragging after. That shape is what keeps him a man in boots instead of a set of
        // nails, which is what the crawler is, in the same octave.
        // Set by measurement, not by ear: his channel runs at AMP 2.6 against the crawler's
        // 7.8, because on a full-range chain his 58 Hz body carries him. On a phone that body
        // is gone, so the band has to carry the whole creature, and the boot is loud on a
        // phone because a boot is loud in a room.
        this.noise(out, 1.0, "bandpass", 1750 + Math.random() * 200, 2.2, 0.05);
        this.noise(out, 0.66, "bandpass", 1150 + Math.random() * 250, 1.4, 0.13, 0.045);
        break;
      }
      case "crawler": {
        // Five to seven nails on tile, then the body dragging after them. The silence
        // between bursts is the tell: it clicks while it moves and stops when it stops.
        const clicks = 5 + Math.floor(Math.random() * 3);
        for (let i = 0; i < clicks; i += 1) {
          // Q 9 at 2.6-3.9 kHz passed a fifth of an octave and threw away most of a 28 ms
          // click. Q 2.5 and 45 ms keeps the same nails and puts roughly 12 dB more of them
          // into the 1.5-4 kHz band the head can actually shadow.
          this.noise(out, 0.075, "bandpass", 2600 + Math.random() * 1300, 2.5, 0.045, i * (0.045 + Math.random() * 0.02));
        }
        this.noise(out, 0.14, "lowpass", 620, 1.2, 0.4, clicks * 0.05);
        // His clicks are the highest tell in the game and the occlusion corner sits at
        // 1602 Hz, so one wall took the whole step: measured at 7 m through a wall he fell
        // from 8 dB over the room to 9 dB under it. This band is the same drag heard through
        // the floor rather than the air, and it is what a wall leaves behind. It sits under
        // the clicks in the open, so the identity does not change.
        this.noise(out, 0.055, "bandpass", 1250, 1.6, 0.09, clicks * 0.04);
        break;
      }
      case "presence":
        // It is only audible in the gap after the player looks away: its trait is that it moves
        // only while nobody is looking, so if it is standing still it makes no sound at all. A
        // loop here would give it away while he is watching it, which is the one thing the
        // mechanic cannot survive.
        if (state.motion === "idle") break;
        // No impact and no footfall: it never touches the floor, so it cannot have a step. What
        // it does have is cloth, because it is a body moving through a room, and cloth drags.
        // The band matters more than the level: 700-1600 Hz is what a head can shadow, so the
        // drag gives a direction the drone never could. Nothing here has an attack, so it still
        // reads as something passing rather than something walking.
        this.noise(out, 0.05, "bandpass", 1100, 1.5, 0.42, 0.02);
        this.noise(out, 0.035, "bandpass", 620, 1.1, 0.5, 0.14);
        // Measured, everything above gave her -51.3 dBFS in 900-2000 Hz at eleven metres, which is
        // 1.2 dB UNDER the player's own boots while he runs: on a handset she was silent, and a
        // creature that cannot be heard coming is the defect the fairness rule exists to prevent.
        // No gain fixes that - her sound was cloth at 1.1 kHz and a sub thump, with nothing the
        // speaker can play - so this is content: a wet drag, longer and brighter than the cloth,
        // that only exists while she is moving. Nothing of the recitation is in it; it is noise
        // through two band-passes and it is generated here, not sampled.
        // The helper's arguments are (volume, type, frequency, Q, duration, delay): the first number
        // is the level and the fifth is the length. The first cut of this read the fifth as the
        // level, so it made a 3.9-second wash at 0.16 instead of a drag - which is why two doublings
        // bought 0.6 dB of band and a hiss. Measured as it stands now, a 0.9-second drag at 0.45 put
        // her at -39.0 dBFS in 900-2000 Hz at eleven metres, level with the warden in the band and
        // too present for a creature that is supposed to be nearly subliminal. 0.32 is the trim back
        // to about -42: still 8 dB over the player's own boots at a run, and quiet enough to be cloth.
        this.noise(out, 0.32, "bandpass", 1400, 1.2, 0.9, 0.03);
        this.noise(out, 0.16, "bandpass", 1900, 2, 0.4, 0.09);
        this.tone(out, 44, 0.6, "sine", 0.05, 34, 0.05);
        break;
      case "nurse":
        // Q 6 passed a sixth of an octave, which on a phone speaker is most of a 35 ms tap
        // thrown away. Measured she was 1.3 dB over the room at 7 m. Q 3 and more level keeps
        // her two soft taps - the shape stays hers, two events 220 ms apart, nothing sliding
        // and nothing falling.
        this.noise(out, 0.4, "bandpass", 1750, 3, 0.035);
        this.tone(out, 420, 0.06, "triangle", 0.05, 300);
        this.noise(out, 0.28, "bandpass", 1500, 3, 0.035, 0.22);
        break;
      case "patient":
        // One foot drags, four uneven beats, and it never pauses: the moan slides down and
        // the next one starts before it has finished.
        this.noise(out, 0.11, "lowpass", 900, 0.8, 0.34);
        this.tone(out, 88, 0.55, "sawtooth", 0.035, 54);
        this.tone(out, 132, 0.7, "sine", 0.012, 96, 0.18);
        // His drag in the band a phone carries. Measured he was 0.2 dB over the room at 7 m on
        // a handset, which is the same hole the stalker and the warden had: everything he owns
        // is under 900 Hz. The shape is a slide rather than a tap, because the thing that is
        // wrong with him is a foot that does not lift - a broad 900-1500 Hz smear over 300 ms
        // that no other creature makes.
        this.noise(out, 0.19, "bandpass", 1150, 0.9, 0.3, 0.05);
        break;
      case "warden":
        // The plant lands first, the chain catches up a beat later, so the room feels him
        // before it hears what is dragging. The chain carries a link tick in the 1.5-3 kHz
        // band, because his sub thud gives the player distance and no bearing.
        this.tone(out, 42, 0.42, "sine", 0.3, 30);
        this.noise(out, 0.16, "lowpass", 220, 0.9, 0.16);
        this.metal(out, 0.06, 0.14);
        if (Math.random() < 0.5) this.tone(out, 1900 + Math.random() * 900, 0.06, "triangle", 0.05, 1400, 0.18);
        // A 2.3 m creature should be felt through the floor, and measured he was 10.7 dB
        // under the room floor on a phone in the open, which is a voice problem rather than a
        // mix problem: 42 Hz and a 220 Hz lowpass are both under the handset's range. His
        // weight arrives in the band as a slow low-mid fall rather than an attack - the only
        // creature in that octave whose shape is a fall, so he cannot be taken for the
        // stalker's boot or the crawler's nails.
        this.noise(out, 0.34, "bandpass", 880, 1.1, 0.3);
        this.tone(out, 620, 0.34, "sine", 0.12, 420, 0.02);
        break;
      default:
        break;
    }
  }

  private breath(state: VoiceState, channel: VoiceChannel): void {
    const out = channel.gain;
    if (this.isSeventh(state.id)) { this.seventhBreath(out); return; }
    switch (state.id) {
      case "stalker":
        this.noise(out, 0.05, "bandpass", 700, 1.4, 0.85);
        this.tone(out, 96, 0.9, "sawtooth", 0.025, 78);
        break;
      case "crawler":
        this.noise(out, 0.045, "highpass", 1800, 0.7, 0.3);
        this.tone(out, 210, 0.18, "square", 0.012, 160);
        break;
      case "presence":
        // Standing still is the same as being watched, and being watched is silence. No breath
        // may fire while it holds still or the mechanic is dead.
        if (state.motion === "idle") break;
        // A breath, and air around it, rather than another held tone: a body this close is
        // heard as breathing before it is heard as anything else.
        this.noise(out, 0.045, "bandpass", 480, 0.9, 1.1, 0.05);
        this.noise(out, 0.03, "bandpass", 900, 1.3, 0.7, 0.55);
        this.drone(out, state.motion === "hunt" ? 0.09 : 0.055, 2.6);
        break;
      case "nurse":
        // Never continuous: her signature is the pause that lasts too long, so she makes
        // no held tone between steps at all.
        break;
      case "patient":
        this.tone(out, 232, 1.1, "sine", 0.035, 148);
        this.noise(out, 0.03, "lowpass", 480, 1.2, 0.6);
        break;
      case "warden":
        this.horn(out, 0.06);
        break;
      default:
        break;
    }
  }

  private notice(id: MonsterId, out: AudioNode): void {
    if (this.isSeventh(id)) { this.seventhRoar(out, 1.5, 0.9); return; }
    switch (id) {
      case "stalker":
        this.tone(out, 132, 1.1, "sawtooth", 0.13, 74);
        this.noise(out, 0.09, "bandpass", 520, 2.2, 0.7);
        // His body gives distance and no direction: 58-132 Hz cannot be shadowed by a head.
        // The notice was therefore heard as "somewhere" at best. This is the same tick his
        // footfalls already carry, so it identifies him rather than adding a new sound.
        this.noise(out, 0.07, "bandpass", 2800, 2.5, 0.14, 0.05);
        break;
      case "crawler":
        // He does not make a new sound when he notices you: he stops. The old notice was
        // seven clicks at 3100 Hz, which was his own footfall with the body taken out -
        // measured 2.2 dB quieter than his walking and inside a decibel of it in band, so
        // the warning arrived as more of the sound it was warning about.
        // This is the drag ending and the breath going in. Neither is part of his gait, and
        // both sit under the 1602 Hz occlusion corner, so a wall cannot erase the warning
        // even when it erases the walk.
        this.noise(out, 0.1, "bandpass", 1250, 1.1, 0.26);
        this.noise(out, 0.055, "highpass", 1900, 0.7, 0.17, 0.1);
        break;
      case "presence":
        this.tone(out, 196, 2.4, "sine", 0.075, 780);
        this.tone(out, 198.5, 2.4, "sine", 0.055, 784);
        // The same gesture an octave and a half up. On a phone speaker the pair above is
        // under the handset's range - measured, the Presence was 7.5 dB over the room at 4 m
        // and gone by 16 m, the only creature that failed on the chain the user plays on.
        // It is not a different sound: same two tones, same 2.5 Hz beat, same rise.
        this.tone(out, 1240, 2.4, "sine", 0.05, 2480);
        this.tone(out, 1244.1, 2.4, "sine", 0.038, 2488.2);
        break;
      case "nurse":
        this.tone(out, 330, 0.7, "triangle", 0.06, 246);
        this.noise(out, 0.08, "bandpass", 1600, 5, 0.05, 0.35);
        break;
      case "patient":
        this.tone(out, 250, 1.4, "sine", 0.06, 120);
        break;
      case "warden":
        this.horn(out, 0.13);
        this.tone(out, 48, 0.9, "sawtooth", 0.16, 36);
        break;
      default:
        break;
    }
  }

  private hunt(id: MonsterId, out: AudioNode): void {
    if (this.isSeventh(id)) { this.seventhGrowl(out, 0.55, 0.6); return; }
    switch (id) {
      case "stalker":
        this.tone(out, 118, 0.5, "sawtooth", 0.05, 96);
        break;
      case "crawler":
        this.noise(out, 0.06, "bandpass", 3600, 3, 0.12);
        break;
      case "presence":
        this.tone(out, 320, 1.6, "sine", 0.035, 640);
        break;
      case "nurse":
        this.tone(out, 262, 0.6, "triangle", 0.035, 248);
        break;
      case "patient":
        this.tone(out, 205, 0.9, "sine", 0.04, 150);
        break;
      case "warden":
        this.metal(out, 0.1);
        break;
      default:
        break;
    }
  }

  private scare(id: MonsterId, out: AudioNode): void {
    const context = this.engine.context;
    if (!context) return;
    if (this.isSeventh(id)) { this.seventhRoar(out, 1.9, 1); return; }
    switch (id) {
      case "stalker":
        this.tone(out, 340, 0.5, "sawtooth", 0.2, 62);
        this.noise(out, 0.22, "lowpass", 900, 0.8, 0.3);
        break;
      case "crawler":
        this.noise(out, 0.24, "highpass", 1400, 0.7, 0.35);
        for (let i = 0; i < 9; i += 1) {
          this.noise(out, 0.08, "bandpass", 3400, 12, 0.02, i * 0.03);
        }
        break;
      case "presence":
        this.tone(out, 90, 1.5, "sine", 0.22, 900);
        this.tone(out, 91.5, 1.5, "sine", 0.16, 906);
        this.noise(out, 0.16, "highpass", 2400, 0.7, 1.1);
        break;
      case "nurse":
        this.tone(out, 520, 0.4, "square", 0.09, 180);
        this.noise(out, 0.18, "bandpass", 1900, 4, 0.25);
        break;
      case "patient":
        this.tone(out, 190, 1.1, "sawtooth", 0.14, 70);
        this.noise(out, 0.16, "lowpass", 700, 1.0, 0.4);
        break;
      case "warden":
        this.horn(out, 0.24);
        this.tone(out, 36, 1.2, "sine", 0.3, 24);
        this.noise(out, 0.2, "lowpass", 300, 0.7, 0.5);
        break;
      default:
        break;
    }
  }

  private calm(id: MonsterId, out: AudioNode): void {
    if (this.isSeventh(id)) { this.noise(out, 0.55, "lowpass", 700, 0.9, 0.1); return; }
    switch (id) {
      case "presence":
        this.tone(out, 120, 2.0, "sine", 0.05, 60);
        break;
      case "warden":
        this.metal(out, 0.05);
        break;
      default:
        this.tone(out, 140, 0.6, "sine", 0.03, 90);
        break;
    }
  }


  // ---------------------------------------------------- the seventh creature

  /**
   * The seventh creature: the one that was a person and is now up and walking.
   *
   * Every other creature in the game is a sound without a body in it: clicks, whispers, a
   * drone, a horn. This one is the opposite, because the thing that makes it frightening is
   * that it is still somebody. So the voice is built from breath and formants rather than
   * from tones: a saw through two moving formants gives a throat, a wet click gives a mouth,
   * and a flat heavy foot gives weight. It also carries a rasp at 2.1 kHz and a buckle at
   * 2.6 kHz, because a body alone is not locatable in a dark corridor - the high band is
   * what tells the player which way to run.
   */
  private isSeventh(id: string): boolean {
    return id === "zombie";
  }

  private seventhStep(out: AudioNode, heavy: boolean): void {
    // Shoes on concrete, not a bare foot: the only one of the seven wearing them, and the only
    // one in a hurry. A leather sole is a hard short slap with almost no low body in it, which
    // is what separates it from the stalker's soft 58 Hz foot - his weight, its footwear.
    // Measured with the first version of this, the sole was in the recipe and inaudible: he
    // still read as an 86 Hz body, which is the stalker at another pitch, so the slap is now
    // the loudest thing in the step and the body sits under it.
    // Measured through the phone chain, he was 14.5 dB under the room floor at 4 m and 22.6 under
    // at 12 m: not quiet, absent. His whole step ran at 0.05 and 0.08 through a channel at AMP
    // 0.5, against the crawler's 0.075 clicks through 7.8 - 27 dB of difference before distance.
    // The sole is now the loudest thing in the step, in the band a handset carries, and the body
    // sits under it so full-range listening still gets his weight. Concrete, not tile: the
    // garage is where he lives.
    // He is barefoot, and the geometry says so rather than my ear: the only mesh below waist
    // height is the skin mesh (2,080 triangles for the whole body, no separate shoe, no cloth
    // material under Y 0.97). So this is a bare heel on concrete, not a leather sole - the
    // contact sits lower and softer than a sole would, and there is no buckle on him to tick.
    this.noise(out, 0.3, "bandpass", 900, 1.6, 0.22, 0);
    this.noise(out, 0.28, "bandpass", 520, 1.1, 0.09, 0.015);
    this.tone(out, 64, heavy ? 0.16 : 0.12, "sine", 0.15, 46);
  }

  private seventhBreath(out: AudioNode): void {
    this.formantVoice(out, 1.0, 104, 86, 0.55);
    this.noise(out, 0.45, "bandpass", 2100, 1.3, 0.035, 0.05);
  }

  private seventhGrowl(out: AudioNode, duration: number, level: number): void {
    this.formantVoice(out, duration, 118, 92, level);
    this.noise(out, duration, "bandpass", 2200, 1.2, 0.05);
  }

  private seventhRoar(out: AudioNode, duration: number, level: number): void {
    const context = this.engine.context;
    if (!context) return;
    const now = context.currentTime;
    const osc = context.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.linearRampToValueAtTime(152, now + duration * 0.35);
    osc.frequency.exponentialRampToValueAtTime(72, now + duration);
    const first = context.createBiquadFilter();
    first.type = "bandpass";
    first.Q.value = 3;
    first.frequency.setValueAtTime(480, now);
    first.frequency.linearRampToValueAtTime(920, now + duration * 0.4);
    first.frequency.linearRampToValueAtTime(560, now + duration);
    const second = context.createBiquadFilter();
    second.type = "bandpass";
    second.frequency.value = 1180;
    second.Q.value = 5;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(level, now + duration * 0.22);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(first);
    osc.connect(second);
    first.connect(gain);
    second.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.05);
    // The rasp on top of the roar: the air in a throat that is not breathing properly.
    this.noise(out, duration, "bandpass", 2300, 1.1, 0.09);
  }

  /** A voiced sound with two formants over it: the difference between a tone and a throat. */
  private formantVoice(out: AudioNode, duration: number, from: number, to: number, level: number): void {
    const context = this.engine.context;
    if (!context) return;
    const now = context.currentTime;
    const osc = context.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(from, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, to), now + duration);
    const first = context.createBiquadFilter();
    first.type = "bandpass";
    first.frequency.value = 520;
    first.Q.value = 4;
    const second = context.createBiquadFilter();
    second.type = "bandpass";
    second.frequency.value = 1150;
    second.Q.value = 6;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(level, now + duration * 0.25);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(first);
    osc.connect(second);
    first.connect(gain);
    second.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  // ------------------------------------------------------------- primitives


  private tone(
    destination: AudioNode,
    frequency: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    endFrequency?: number,
    delay = 0
  ): void {
    const context = this.engine.context;
    if (!context) return;
    const start = context.currentTime + delay;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, start);
    if (endFrequency !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(12, endFrequency), start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + Math.min(0.05, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(destination);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  private noise(
    destination: AudioNode,
    volume: number,
    filterType: BiquadFilterType,
    frequency: number,
    q: number,
    duration: number,
    delay = 0
  ): void {
    const context = this.engine.context;
    const buffer = this.engine.noise(2);
    if (!context || !buffer) return;
    const start = context.currentTime + delay;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = 0.8 + Math.random() * 0.5;
    const filter = context.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + Math.min(0.03, duration * 0.3));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(destination);
    source.start(start, Math.random() * 1.2, duration + 0.05);
  }

  /** A breathing two-oscillator drone that beats against itself. */
  private drone(destination: AudioNode, volume: number, duration: number): void {
    const context = this.engine.context;
    if (!context) return;
    const start = context.currentTime;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + duration * 0.4);
    gain.gain.linearRampToValueAtTime(0.0001, start + duration);
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    const base = 57 + Math.random() * 3;
    for (const detune of [0, 0.7]) {
      const osc = context.createOscillator();
      osc.type = "sine";
      osc.frequency.value = base + detune;
      if (!reducedMotion()) {
        const lfo = context.createOscillator();
        const lfoGain = context.createGain();
        lfo.frequency.value = 0.13 + Math.random() * 0.05;
        lfoGain.gain.value = 1.4;
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);
        lfo.start(start);
        lfo.stop(start + duration);
      }
      osc.connect(filter);
      osc.start(start);
      osc.stop(start + duration);
    }
    filter.connect(gain);
    gain.connect(destination);
  }

  private horn(destination: AudioNode, volume: number): void {
    const context = this.engine.context;
    if (!context) return;
    const start = context.currentTime;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.6);
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 320;
    const shaper = context.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i += 1) {
      const x = (i / 255) * 2 - 1;
      curve[i] = Math.tanh(x * 3.2);
    }
    shaper.curve = curve;
    // 93.5 Hz sat on the stalker's dominant partial and the two share the deep corridor,
    // so the horn moves up a fourth: same character, clear of the stalker's band.
    for (const frequency of [82, 120]) {
      const osc = context.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = frequency;
      osc.connect(filter);
      osc.start(start);
      osc.stop(start + 1.7);
    }
    filter.connect(shaper);
    shaper.connect(gain);
    gain.connect(destination);
  }

  private metal(destination: AudioNode, volume: number, delay = 0): void {
    const context = this.engine.context;
    if (!context) return;
    for (let i = 0; i < 3; i += 1) {
      this.noise(destination, volume, "bandpass", 2400 + Math.random() * 1800, 14, 0.08, delay + i * 0.07 + Math.random() * 0.03);
    }
  }

  /** The Presence is silent by design, so its drone must be continuous, not scheduled. */
  private ensureDrone(channel: VoiceChannel, volume: number): void {
    const context = this.engine.context;
    if (!context || channel.drone) return;
    const gain = context.createGain();
    gain.gain.value = volume;
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 380;
    const oscillators: OscillatorNode[] = [];
    // A second beating pair an octave and a half up, so the drone exists on a phone speaker
    // at all: 56 Hz through a 380 Hz lowpass is silence on a handset.
    for (const [frequency, level] of [[1120, 0.16], [1127, 0.12]] as [number, number][]) {
      const osc = context.createOscillator();
      osc.type = "sine";
      osc.frequency.value = frequency;
      const band = context.createGain();
      band.gain.value = level;
      osc.connect(band);
      band.connect(gain);
      osc.start();
      oscillators.push(osc);
    }
    for (const detune of [0, 0.7, 1.9]) {
      const osc = context.createOscillator();
      osc.type = "sine";
      osc.frequency.value = 56 + detune;
      if (!reducedMotion()) {
        const lfo = context.createOscillator();
        const lfoGain = context.createGain();
        lfo.frequency.value = 0.11 + Math.random() * 0.06;
        lfoGain.gain.value = 1.2;
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);
        lfo.start();
        oscillators.push(lfo);
      }
      osc.connect(filter);
      osc.start();
      oscillators.push(osc);
    }
    // Air, not a tone. The Presence never touches anything, so it cannot have a footfall, and a
    // pure drone reads as a humming object rather than a body moving through a room. What a body
    // moving through a room actually does is push air around, so that is the layer it gets: a
    // breath of filtered noise that swells slowly, and a sub an octave below the body for the
    // pressure of something with mass going past.
    const air = context.createBufferSource();
    air.buffer = this.engine.noise(2);
    air.loop = true;
    const airFilter = context.createBiquadFilter();
    airFilter.type = "bandpass";
    airFilter.frequency.value = 320;
    airFilter.Q.value = 0.6;
    const airGain = context.createGain();
    airGain.gain.value = volume * 0.45;
    air.connect(airFilter);
    airFilter.connect(airGain);
    airGain.connect(gain);
    // No swell LFO: a periodic breath is a loop, and a loop tells the player where it is while
    // he is looking at it. The air moves because the body moves, not on a timer.
    air.start();
    oscillators.push(air as unknown as OscillatorNode);
    const sub = context.createOscillator();
    sub.type = "sine";
    sub.frequency.value = 33;
    const subGain = context.createGain();
    subGain.gain.value = 0.5;
    sub.connect(subGain);
    subGain.connect(gain);
    sub.start();
    oscillators.push(sub);
    filter.connect(gain);
    gain.connect(channel.gain);
    channel.drone = { oscillators, gain, filter };
  }

  private stopDrone(channel: VoiceChannel): void {
    if (!channel.drone) return;
    for (const osc of channel.drone.oscillators) {
      try { osc.stop(); } catch { /* already stopped */ }
    }
    channel.drone = null;
  }

  destroy(): void {
    for (const channel of this.channels.values()) {
      this.stopDrone(channel);
      try {
        channel.panner.disconnect();
        channel.gain.disconnect();
      } catch {
        // A closed context throws on disconnect; nothing left to clean.
      }
    }
    this.channels.clear();
  }
}
