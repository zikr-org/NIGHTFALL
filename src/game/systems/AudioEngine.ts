/**
 * One audio graph for the whole game.
 *
 * Everything that makes a sound — cues, breathing, footsteps, room beds, the six monster
 * voices, the spoken lines — connects through here, so there is one master level, one
 * limiter and one mute. Before this, the monster voices owned a second AudioContext that
 * the HUD's sound button could not reach: muting the game left six creatures audible.
 *
 * Chain: source -> bus gain -> duck gain -> master gain -> limiter -> destination,
 * with a shared room send off every bus so the corridor has a tail.
 */

export type AudioBusName = "ambience" | "footsteps" | "monsters" | "voice" | "cues";

/**
 * A room is a shape of tail, not a volume. The corridor, the undercroft, the big concrete
 * rooms and the stairwell answer differently, and a player hears which one he is standing in
 * before he sees it. One convolver swapping buffers would cut the previous room's tail dead
 * at the doorway, so there are two: the outgoing one keeps ringing while the incoming one
 * fades up. Measured cost of the idle one is about 3% on top of a single convolver, because
 * a convolver fed silence does almost no work.
 */
export type ReverbSpace = "corridor" | "undercroft" | "concrete" | "stairwell" | "tile" | "laundry";

interface SpaceShape {
  /** How long the tail lasts. */
  seconds: number;
  /** How fast it dies inside that window: higher is deader sooner. */
  decay: number;
  /**
   * Discrete reflections, [seconds, gain]: the walls answering you. The late ones matter as much
   * as the early ones - a garage is frightening because something comes back to you a second
   * later from a wall you cannot see, and a noise tail alone does not carry that.
   */
  reflections?: ReadonlyArray<readonly [number, number]>;
  /** Flutter echo, [period seconds, repeats, gain]: a stairwell is a vertical pipe. */
  flutter?: readonly [number, number, number];
  /** How much high end survives: 1 is tile and glass, 0.35 is a soft furnished room. */
  air: number;
  /** Wet trim for this room, on top of the bus send. A hard box answers louder than a corridor. */
  wet: number;
}

export const REVERB_SPACES: Record<ReverbSpace, SpaceShape> = {
  // The default. A short, dark corridor with hard walls, not a hall.
  corridor: { seconds: 1.6, decay: 3.2, air: 0.55, wet: 1 },
  // Underground: longer than the corridor and deader on top, the tail has nowhere to go.
  undercroft: { seconds: 2.2, decay: 2.8, air: 0.4, wet: 0.95, reflections: [[0.011, 0.5], [0.023, 0.34], [0.061, 0.16]] },
  // The garage and the generator room: a hard box. Long, bright, and the early reflections
  // arrive from far walls, which is the whole reason a garage is frightening.
  concrete: {
    seconds: 3.4,
    decay: 2.6,
    air: 0.82,
    wet: 1,
    // Measured with only early taps, this room died at 1.4 s: its whole answer was in the first
    // tenth of a second, which is a small hard room, not a garage. The late slaps are the size.
    reflections: [
      [0.018, 0.62], [0.031, 0.5], [0.052, 0.38], [0.074, 0.28], [0.11, 0.2],
      [0.17, 0.16], [0.26, 0.13], [0.4, 0.1], [0.62, 0.075], [0.95, 0.05], [1.35, 0.035]
    ],
    // A 12 by 9 m box with nothing in it has two pairs of parallel hard walls 9 and 12 m apart,
    // and that is a flutter: the same slap coming back every 26 ms while it dies away. Furnished
    // rooms do not do this, which is why it belongs to the empty garage and not to the ward.
    flutter: [0.026, 4, 0.14]
  },
  // A vertical shaft: the tail comes back in taps, evenly spaced, and the top of it is
  // brighter than the bottom because the concrete is wet.
  // The stair enclosure: a landing half a flight up with a sealed fire door at the top. It is
  // not a shaft - 1.4 m of rise over 2.24 m of run inside a small hard box - so its tail is
  // short and its flutter is the enclosure's own height (about 2.4 m up, 4.8 m round trip,
  // 14 ms), not a tower's.
  stairwell: { seconds: 1.2, decay: 3.6, air: 0.72, wet: 0.95, flutter: [0.014, 5, 0.3] },
  // C-12: a small empty tiled room with a bell in it. Not a big hard room - tile is bright and
  // tight, and the reflections come back fast off four close walls. The brightness is what makes
  // it a treatment room rather than the corridor with a bed in it.
  // The laundry: hard surfaces, and bigger than any of the rooms that borrow tile. Measured against
  // the two it sits between - corridor 1.6 s, concrete 3.4 s - a washing room is longer than the
  // hallway and much shorter than a garage. The wet top is the water on the floor; the tail has to
  // stay short enough that the drum still comes through it.
  laundry: { seconds: 2.2, decay: 3.0, air: 0.9, wet: 1, reflections: [[0.012, 0.5], [0.024, 0.4], [0.044, 0.3], [0.08, 0.2], [0.15, 0.12]] },
  tile: {
    seconds: 1.4,
    decay: 4.4,
    air: 1,
    wet: 0.95,
    reflections: [[0.008, 0.55], [0.016, 0.45], [0.026, 0.34], [0.041, 0.24], [0.063, 0.16]]
  }
};

/**
 * The default mix. Levels are chosen so a whisper is audible on a phone speaker while a
 * scare is loud without being painful, and so the limiter only ever catches transients.
 */
/**
 * The quietest the placed creature cues are ever allowed to be behind a wall, linear.
 *
 * It equals the placed target rather than sitting under it: -3 dB is the dullest a warning is
 * allowed to get, so the floor binds on every occluded sample and any deeper cut a future
 * number asks for is refused here and taken out of the body instead. A floor below the target
 * is decoration - it can never bind - which is what an earlier 0.6 was.
 */
const PLACED_FLOOR = 0.708;

/**
 * The output ceiling, linear, and the knee under it.
 *
 * A DynamicsCompressorNode is not a ceiling. It applies automatic makeup gain derived from its
 * threshold, knee and ratio, so the -6 in AUDIO_MIX squashes a 6.4 dB overshoot to about 0.5 dB
 * and then lifts the whole output back up by the makeup. Measured 30 Dec 2026 at the master node:
 * the opening spoken line peaked at +0.4 dBFS going into the limiter and -1.46 dBFS coming out,
 * with the reduction meter reading -0.0001 dB. So the ceiling is a soft clipper as the last stage
 * in the chain, and the number that matters is the peak measured at its output, not a parameter.
 */
const OUTPUT_CEILING = 0.5012; // -6.0 dBFS
const OUTPUT_KNEE = 0.35; // about -9 dBFS: at or under this the clipper is exactly linear

/**
 * The soft-clip curve: identity under the knee, asymptotic to the ceiling above it, so a hot
 * input is bent rather than cut. WebAudio clamps the shaper's input to [-1, 1], which means
 * anything at or over 0 dBFS lands on the last point of the curve and therefore on the ceiling.
 */
function outputClipCurve(): Float32Array<ArrayBuffer> {
  const n = 8192;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const span = Math.max(1e-4, OUTPUT_CEILING - OUTPUT_KNEE);
  for (let i = 0; i < n; i += 1) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    const y = a <= OUTPUT_KNEE ? a : OUTPUT_KNEE + span * Math.tanh((a - OUTPUT_KNEE) / span);
    curve[i] = x < 0 ? -y : y;
  }
  return curve;
}

export const AUDIO_MIX = {
  master: 0.85,
  // The voice bus was 1.0, which made the opening spoken line the loudest thing in the game: peak
  // -4.0 dBFS on its own bus, about 5 s of speech at -14 dBFS RMS over an ambience bed at -30.
  // Measured 30 Dec 2026 with real node taps. 0.62 is -4.2 dB: the line now sits about 12 dB over
  // the bed, which is a voice you can hear over a room without it being the loudest event of the game.
  buses: { ambience: 0.16, footsteps: 0.6, monsters: 0.8, voice: 0.62, cues: 0.72 },
  sends: { ambience: 0.05, footsteps: 0.08, monsters: 0.16, voice: 0.2, cues: 0.14 },
  limiter: { threshold: -6, knee: 4, ratio: 12, attack: 0.003, release: 0.18 },
  muteRampSeconds: 0.05,
  duckRampSeconds: 0.18
} as const;

interface Bus {
  gain: GainNode;
  duck: GainNode;
  send: GainNode;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  /** The last stage: the soft clipper that actually holds the output ceiling. */
  private clipNode: WaveShaperNode | null = null;
  private readonly channels = new Map<AudioBusName, Bus>();
  /** The two convolvers the tail alternates between, and the gain that decides which is live. */
  private readonly spaces: { node: ConvolverNode; gain: GainNode }[] = [];
  private spaceValue: ReverbSpace = "corridor";
  /** 1 normally, less when the wind in the garage is covering the creatures. */
  private creatureMaskValue = 1;
  /** Lowpass and level on the creature body, driven by whether a wall is in the way. */
  private creatureFilter: BiquadFilterNode | null = null;
  private creatureOcclusionGain: GainNode | null = null;
  /** The placed cues get their own filter and trim: sharing the body's would send them down
   *  the bus path as well and they would arrive twice. */
  private placedFilter: BiquadFilterNode | null = null;
  private placedOcclusionGain: GainNode | null = null;
  private creatureOcclusionValue = 0;
  /** The gain every placed creature cue passes through, so the wind covers that route too. */
  private placedCreatureGain: GainNode | null = null;
  private spaceIndex = 0;
  private readonly impulses = new Map<ReverbSpace, AudioBuffer>();
  private noiseBuffer: AudioBuffer | null = null;
  /** The one recitation that may be playing. Its own path, see playRecitation. */
  private recitation: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
  private mutedValue = false;
  private unlockedValue = false;
  private readonly listeners = new Set<() => void>();

  /** The context, once it exists. Null before the first gesture or without Web Audio. */
  get context(): AudioContext | null {
    return this.ctx;
  }

  /** True when audio is unlocked and running: the moment a line may start. */
  get isReady(): boolean {
    return this.unlockedValue && this.ctx?.state === "running";
  }

  get isMuted(): boolean {
    return this.mutedValue;
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  /**
   * Build the graph and resume the context. Browsers only allow this inside a real gesture,
   * so the first pointer or key event calls it and every later caller is a no-op.
   */
  async unlock(): Promise<boolean> {
    if (!this.ctx) this.build();
    const ctx = this.ctx;
    if (!ctx) return false;
    try {
      if (ctx.state !== "running") await ctx.resume();
    } catch {
      return false;
    }
    if (ctx.state !== "running") return false;
    if (!this.unlockedValue) {
      this.unlockedValue = true;
      // 0.35 here and 1 in the mute toggle were two answers to the same question, and the
      // player could hear the disagreement: the mix arrived 9.1 dB quieter than the one they
      // got after touching mute once. Measured, the limiter never took more than 0.33 dB at
      // this level, so the quiet start was not protecting anything - it was just a value set
      // once. Both paths now apply the full master.
      this.applyMasterGain(1);
      this.emit();
    }
    return true;
  }

  /** A bus to connect a source into. Null until the graph exists. */
  bus(name: AudioBusName): GainNode | null {
    return this.channels.get(name)?.gain ?? null;
  }

  /** A bus's duck stage, for momentary dips (the voice pushes the world down). */
  duckStage(name: AudioBusName): GainNode | null {
    return this.channels.get(name)?.duck ?? null;
  }

  /** The live duck level of a bus, 0..1: what the mix is actually doing right now. */
  duckLevel(name: AudioBusName): number {
    return this.channels.get(name)?.duck.gain.value ?? 1;
  }

  /** Dip a bus under a spoken line, then let it back up. */
  duck(name: AudioBusName, factor: number, seconds: number): void {
    const ctx = this.ctx;
    const stage = this.channels.get(name)?.duck;
    if (!ctx || !stage) return;
    const now = ctx.currentTime;
    stage.gain.setTargetAtTime(Math.max(0.05, Math.min(1, factor)), now, AUDIO_MIX.duckRampSeconds);
    window.setTimeout(() => {
      if (!this.ctx) return;
      stage.gain.setTargetAtTime(1, this.ctx.currentTime, AUDIO_MIX.duckRampSeconds);
    }, Math.max(200, seconds * 1000));
  }

  setMuted(muted: boolean): void {
    if (this.mutedValue === muted) return;
    this.mutedValue = muted;
    this.applyMasterGain(muted ? 0 : 1);
    this.emit();
  }

  toggleMuted(): boolean {
    this.setMuted(!this.mutedValue);
    return this.mutedValue;
  }

  /**
   * Tap the end of the master chain: analysis or recording, after the limiter, so what is
   * measured is what the player would hear.
   */
  connectTap(node: AudioNode): boolean {
    const out = this.clipNode ?? this.limiter;
    if (!out) return false;
    out.connect(node);
    return true;
  }

  /**
   * Scale the creature bus. The wind at the garage shutter masks the player, and masking works
   * both ways: while it is blowing, the things that are coming are harder to hear. This is the
   * only bus it touches - his own sounds and the building's ambient are not covered by weather.
   */
  /**
   * How much a wall is between the player and a creature: 0 clear, 1 through a wall.
   *
   * This game had no occlusion at all - the panner is HRTF with a distance law and nothing
   * else - so a creature behind a wall sounded exactly like one in the room, which is worse
   * than silence because it teaches the player to distrust the bearing.
   *
   * Two numbers, because the body and the warning have different jobs. The body goes to -9 dB
   * and a 1.6 kHz corner: at 3 dB a wall read as distance, and a wall that reads as distance
   * is a lie about geometry. The placed cues - his stings, the wind-up, the departure - go to
   * -3 dB, because at 0 a scare arrives from behind a wall as if it were in the room, and at
   * -9 the player loses the bearing on the one thing that tells him he is about to die.
   *
   * PLACED_FLOOR is the one value in this system that is not tuned for atmosphere: the warning
   * never drops below a level that is locatable on a phone speaker. If a future number would
   * take it under, the floor wins and the body takes the rest of the cut instead.
   */
  setCreatureOcclusion(amount: number): void {
    const ctx = this.ctx;
    const filter = this.creatureFilter;
    if (!ctx || !filter) return;
    const clamped = Math.max(0, Math.min(1, amount));
    if (Math.abs(clamped - this.creatureOcclusionValue) < 0.02) return;
    this.creatureOcclusionValue = clamped;
    const t = ctx.currentTime;
    filter.frequency.setTargetAtTime(18000 * Math.pow(0.089, clamped), t, 0.3);
    const placed = Math.max(PLACED_FLOOR, Math.pow(0.708, clamped));
    this.placedOcclusionGain?.gain.setTargetAtTime(placed, t, 0.3);
    this.placedFilter?.frequency.setTargetAtTime(18000 * Math.pow(0.089, clamped), t, 0.3);
    // Whatever the placed path did not give up is taken out of the body, so the total cut the
    // player hears never depends on which of the two paths a sound happens to travel.
    // The corner above is what makes a wall sound like a wall; it already costs a 3 kHz
    // tell 12 dB on its own. The gain on top of it was -9 dB and measured, that turned a
    // muffle into a deletion: at 7 m through one wall the crawler sat 9 dB under the room
    // and every creature in the game went with him, because a corridor has corners. -4 dB
    // keeps a wall a wall and leaves the player a muffled thing they cannot place, which is
    // the rule: never killed by something they could not see or hear coming.
    const body = Math.pow(0.631, clamped) * (placed / Math.pow(0.708, clamped));
    this.creatureOcclusionGain?.gain.setTargetAtTime(Math.min(1, body), t, 0.3);
  }

  setCreatureMask(scale: number): void {
    const ctx = this.ctx;
    const channel = this.channels.get("monsters");
    const clamped = Math.max(0, Math.min(1, scale));
    this.creatureMaskValue = clamped;
    if (!ctx || !channel) return;
    // Cancel first: an earlier ramp to a different target would otherwise win, which is how the
    // mask read 0.5 while the bus still measured 0.8.
    const param = channel.gain.gain;
    const now = ctx.currentTime;
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(AUDIO_MIX.buses.monsters * clamped, now + 0.3);
    // The placed creature route does not pass through the bus - it has its own send so its pan
    // survives - so it needs the same mask applied at its own gain, or the wind would be covering
    // a sound that no longer goes through the thing it turns down.
    if (this.placedCreatureGain) {
      const placed = this.placedCreatureGain.gain;
      placed.cancelScheduledValues(now);
      placed.setValueAtTime(placed.value, now);
      placed.linearRampToValueAtTime(clamped, now + 0.3);
    }
  }

  get creatureMask(): number {
    return this.creatureMaskValue;
  }

  /** Which room the tail is currently shaped like. */
  get space(): ReverbSpace {
    return this.spaceValue;
  }

  /**
   * Hand the tail over to another room. Called when the player crosses into a zone; a no-op
   * when he is already there, so it is safe to call every frame.
   */
  setSpace(space: ReverbSpace): void {
    if (space === this.spaceValue) return;
    const ctx = this.ctx;
    if (!ctx || this.spaces.length < 2) {
      this.spaceValue = space;
      return;
    }
    const incoming = this.spaces[1 - this.spaceIndex];
    const outgoing = this.spaces[this.spaceIndex];
    incoming.node.buffer = this.impulseFor(ctx, space);
    const now = ctx.currentTime;
    // Both tails are audible for a moment at a doorway: the room he is leaving finishes
    // ringing under the room he is entering.
    incoming.gain.gain.setTargetAtTime(REVERB_SPACES[space].wet, now, 0.16);
    outgoing.gain.gain.setTargetAtTime(0, now, 0.16);
    this.spaceIndex = 1 - this.spaceIndex;
    this.spaceValue = space;
  }

  /**
   * Tap only the room tail: what the convolver is putting out, with the dry sound left out of
   * the meter. Measuring a tail through the master means measuring the dry cue on top of it.
   */
  connectWetTap(node: AudioNode): boolean {
    const active = this.spaces[this.spaceIndex];
    if (!active) return false;
    active.gain.connect(node);
    return true;
  }

  /**
   * A sound that needs a point more than it needs a room: it goes straight to the master with its
   * own send into the tail, so a creature can be placed hard to one side without the corridor
   * filling both ears and pulling it back to the middle. Measured, the shared cue send is what
   * cost the stalker his direction: 2.5 dB of pan at 4.2 m.
   */
  connectPlaced(node: AudioNode, sendLevel: number, creature = false): boolean {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return false;
    if (creature) {
      // One shared gain for every placed creature cue, carrying the current mask.
      if (!this.placedCreatureGain) {
        const gain = ctx.createGain();
        gain.gain.value = this.creatureMaskValue;
        gain.connect(master);
        this.placedCreatureGain = gain;
        // A placed creature cue is a warning as often as it is a scare - the wind-up and the
        // departure are how the player learns he is about to die - so behind a wall it is
        // dulled, never removed. This trim sits between the shared filter and the placed gain.
        const pf = ctx.createBiquadFilter();
        pf.type = "lowpass";
        pf.frequency.value = 18000;
        pf.Q.value = 0.6;
        const occl = ctx.createGain();
        occl.gain.value = 1;
        node.connect(pf);
        pf.connect(occl);
        occl.connect(gain);
        this.placedFilter = pf;
        this.placedOcclusionGain = occl;
      } else {
        node.connect(this.placedFilter ?? this.placedCreatureGain);
      }
    } else {
      node.connect(master);
    }
    // The sends come off the same point the dry does, so a masked creature's tail is masked too.
    const source = creature ? this.placedCreatureGain ?? node : node;
    for (const space of this.spaces) {
      const send = ctx.createGain();
      send.gain.value = sendLevel;
      source.connect(send);
      send.connect(space.node);
    }
    return true;
  }

  /** Two seconds of white noise, reused by every synth that needs grit. */
  noise(seconds = 2): AudioBuffer | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    if (this.noiseBuffer && this.noiseBuffer.duration >= seconds) return this.noiseBuffer;
    const length = Math.max(1, Math.floor(ctx.sampleRate * Math.max(2, seconds)));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
    return buffer;
  }

  destroy(): void {
    const ctx = this.ctx;
    this.ctx = null;
    this.master = null;
    this.limiter = null;
    this.clipNode = null;
    this.channels.clear();
    this.spaces.length = 0;
    this.impulses.clear();
    this.noiseBuffer = null;
    this.unlockedValue = false;
    if (ctx && ctx.state !== "closed") void ctx.close();
  }

  /**
   * THE RECITATION'S OWN PATH. source -> gain -> master, and nothing else in between.
   *
   * It does not go through a bus, so it has no room send, no occlusion filter, no creature
   * lowpass and no ducking of the recitation itself. That is the rule in code rather than in a
   * design note: a recitation is never processed, never reverbed into a haunted room and never
   * pitched, and no monster mix may sit on top of it. If something has to give way, the monster
   * moves. What gives way is the room tone, ducked on the ambience bus by the caller; that is a
   * gain on the room, not on this path.
   *
   * Resolves to the clip's real length in seconds, or 0 when there is no usable recording.
   * 0 is not a failure to be papered over: the caller falls back to a silent recitation with
   * the text on screen. A silent recitation is honest; a wrong voice is not.
   */
  async playRecitation(url: string, volume = 1): Promise<number> {
    this.stopRecitation(0.05);
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return 0;
    let buffer: AudioBuffer;
    try {
      const response = await fetch(url);
      if (!response.ok) return 0;
      buffer = await ctx.decodeAudioData(await response.arrayBuffer());
    } catch {
      return 0;
    }
    if (!Number.isFinite(buffer.duration) || buffer.duration <= 0) return 0;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = Math.max(0, Math.min(1, volume));
    source.connect(gain);
    gain.connect(master);
    source.start();
    this.recitation = { source, gain };
    source.onended = () => {
      if (this.recitation?.source === source) this.recitation = null;
    };
    return buffer.duration;
  }

  /** Ends a recitation with a short fade. Never a cut: a cut recitation sounds like a fault. */
  stopRecitation(fadeSeconds = 0.35): void {
    const recitation = this.recitation;
    const ctx = this.ctx;
    if (!recitation || !ctx) return;
    this.recitation = null;
    const now = ctx.currentTime;
    recitation.gain.gain.cancelScheduledValues(now);
    recitation.gain.gain.setValueAtTime(recitation.gain.gain.value, now);
    recitation.gain.gain.linearRampToValueAtTime(0, now + Math.max(0.02, fadeSeconds));
    try { recitation.source.stop(now + Math.max(0.02, fadeSeconds) + 0.05); } catch { /* already stopped */ }
  }

  private applyMasterGain(fraction: number): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const target = AUDIO_MIX.master * Math.max(0, Math.min(1, fraction));
    master.gain.setTargetAtTime(target, ctx.currentTime, AUDIO_MIX.muteRampSeconds);
  }

  private build(): void {
    const Ctor = window.AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    const master = ctx.createGain();
    master.gain.value = 0;

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = AUDIO_MIX.limiter.threshold;
    limiter.knee.value = AUDIO_MIX.limiter.knee;
    limiter.ratio.value = AUDIO_MIX.limiter.ratio;
    limiter.attack.value = AUDIO_MIX.limiter.attack;
    limiter.release.value = AUDIO_MIX.limiter.release;

    const clip = ctx.createWaveShaper();
    clip.curve = outputClipCurve();
    clip.oversample = "4x";

    master.connect(limiter);
    limiter.connect(clip);
    clip.connect(ctx.destination);

    // Two convolvers so a room change can cross-fade instead of cutting the old tail.
    for (let i = 0; i < 2; i += 1) {
      const node = ctx.createConvolver();
      const gain = ctx.createGain();
      gain.gain.value = i === 0 ? REVERB_SPACES[this.spaceValue].wet : 0;
      node.normalize = false;
      node.buffer = this.impulseFor(ctx, this.spaceValue);
      node.connect(gain);
      gain.connect(master);
      this.spaces.push({ node, gain });
    }
    this.spaceIndex = 0;

    for (const name of Object.keys(AUDIO_MIX.buses) as AudioBusName[]) {
      const gain = ctx.createGain();
      gain.gain.value = AUDIO_MIX.buses[name];
      const duck = ctx.createGain();
      duck.gain.value = 1;
      const send = ctx.createGain();
      send.gain.value = AUDIO_MIX.sends[name];
      let tail: AudioNode = gain;
      if (name === "monsters") {
        // One filter and one trim for the creature body, between the bus and everything
        // downstream, so a muffled creature also has a muffled tail rather than a dull body
        // in a bright room.
        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 18000;
        filter.Q.value = 0.6;
        const occl = ctx.createGain();
        occl.gain.value = 1;
        gain.connect(filter);
        filter.connect(occl);
        this.creatureFilter = filter;
        this.creatureOcclusionGain = occl;
        tail = occl;
      }
      tail.connect(duck);
      duck.connect(master);
      tail.connect(send);
      for (const space of this.spaces) send.connect(space.node);
      this.channels.set(name, { gain, duck, send });
    }

    this.ctx = ctx;
    this.master = master;
    this.limiter = limiter;
    this.clipNode = clip;
  }

  /** The impulse for a room, built once and kept: a room does not change shape. */
  private impulseFor(ctx: AudioContext, space: ReverbSpace): AudioBuffer {
    const cached = this.impulses.get(space);
    if (cached) return cached;
    const built = this.buildImpulse(ctx, REVERB_SPACES[space]);
    this.impulses.set(space, built);
    return built;
  }

  private buildImpulse(ctx: AudioContext, shape: SpaceShape): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * shape.seconds));
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    const rate = ctx.sampleRate;
    // One-pole low pass, applied to the noise so the tail has a colour and not just a length.
    const cutoff = 1200 + 9000 * Math.max(0, Math.min(1, shape.air));
    const alpha = 1 - Math.exp((-2 * Math.PI * cutoff) / rate);
    for (let channel = 0; channel < 2; channel += 1) {
      const data = buffer.getChannelData(channel);
      let previous = 0;
      for (let i = 0; i < length; i += 1) {
        const t = i / length;
        const noise = (Math.random() * 2 - 1) * Math.pow(1 - t, shape.decay);
        previous += alpha * (noise - previous);
        data[i] = previous;
      }
      // The noise floor is levelled here, before the taps: measured from the finished buffer,
      // a room with loud early reflections had its tail scaled down to pay for them, and the
      // undercroft came out dead at 600 ms while the corridor was still ringing.
      {
        let sum = 0;
        const window = Math.min(length, Math.floor(rate * 0.3));
        for (let i = 0; i < window; i += 1) sum += data[i] * data[i];
        const rms = Math.sqrt(sum / Math.max(1, window));
        if (rms > 0) {
          const scale = 0.09 / rms;
          for (let i = 0; i < length; i += 1) data[i] *= scale;
        }
      }
      // Early reflections: discrete taps, slightly different per ear, which is what makes a
      // big room feel like it has walls at a distance rather than a halo around the head.
      const taps = shape.reflections ?? [];
      for (const [time, level] of taps) {
        const index = Math.floor((time + channel * 0.0007) * rate);
        if (index > 0 && index < length) data[index] += (channel === 0 ? 1 : -1) * level;
      }
      const flutter = shape.flutter;
      if (flutter) {
        const [period, repeats, level] = flutter;
        for (let n = 1; n <= repeats; n += 1) {
          const index = Math.floor((period * n + channel * 0.0009) * rate);
          if (index > 0 && index < length) {
            data[index] += (channel === 0 ? 1 : -1) * level * Math.pow(1 - n / (repeats + 1), 1.6);
          }
        }
      }
    }
    return buffer;
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}
