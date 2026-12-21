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
 * The default mix. Levels are chosen so a whisper is audible on a phone speaker while a
 * scare is loud without being painful, and so the limiter only ever catches transients.
 */
export const AUDIO_MIX = {
  master: 0.85,
  buses: { ambience: 0.5, footsteps: 0.6, monsters: 0.8, voice: 1, cues: 0.72 },
  sends: { ambience: 0.05, footsteps: 0.08, monsters: 0.16, voice: 0.2, cues: 0.14 },
  limiter: { threshold: -6, knee: 4, ratio: 12, attack: 0.003, release: 0.18 },
  reverb: { seconds: 1.6, decay: 3.2 },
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
  private readonly channels = new Map<AudioBusName, Bus>();
  private noiseBuffer: AudioBuffer | null = null;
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
      this.applyMasterGain(0.35);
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
    if (!this.limiter) return false;
    this.limiter.connect(node);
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
    this.channels.clear();
    this.noiseBuffer = null;
    this.unlockedValue = false;
    if (ctx && ctx.state !== "closed") void ctx.close();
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

    master.connect(limiter);
    limiter.connect(ctx.destination);

    // A short, dark room: a corridor with hard walls, not a hall.
    const reverb = ctx.createConvolver();
    reverb.buffer = this.buildImpulse(ctx);
    reverb.connect(master);

    for (const name of Object.keys(AUDIO_MIX.buses) as AudioBusName[]) {
      const gain = ctx.createGain();
      gain.gain.value = AUDIO_MIX.buses[name];
      const duck = ctx.createGain();
      duck.gain.value = 1;
      const send = ctx.createGain();
      send.gain.value = AUDIO_MIX.sends[name];
      gain.connect(duck);
      duck.connect(master);
      gain.connect(send);
      send.connect(reverb);
      this.channels.set(name, { gain, duck, send });
    }

    this.ctx = ctx;
    this.master = master;
    this.limiter = limiter;
  }

  private buildImpulse(ctx: AudioContext): AudioBuffer {
    const seconds = AUDIO_MIX.reverb.seconds;
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel += 1) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < length; i += 1) {
        const t = i / length;
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, AUDIO_MIX.reverb.decay);
      }
    }
    return buffer;
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}
