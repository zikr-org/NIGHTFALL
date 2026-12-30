import { AudioEngine } from "./AudioEngine";
import voiceData from "../content/voice-lines.json";

/**
 * The spoken layer: every line in the game, played from a generated performance.
 *
 * The words live in src/game/content/voice-lines.json, the same file the TTS manifest is
 * built from, and the audio lives in public/audio/voice/<id>.ogg. Nothing is synthesised at
 * runtime any more: the browser's speech engine is gone.
 *
 * THE HARD LINE from docs/ARABIC-VOICE-SCRIPT.md, enforced here rather than remembered:
 * the survivor's lines - his barks, his whispers and the dhikr - are played exactly as
 * recorded. No pitch shift, no filter, no chopping, never layered under a scare. Only the
 * six creatures are treated, and only so each one sounds like itself.
 */

export interface VoiceLineDefinition {
  id: string;
  speaker: string;
  kind: "speech" | "dhikr" | "quran" | "monster";
  group: string;
  /** The words, for the subtitle. Empty on the companion's lines, whose script owns them. */
  text: string;
  note?: string;
}

interface VoiceLineFile {
  version: number;
  note?: string;
  speakers: Record<string, { voice: string; instructions: string }>;
  lines: VoiceLineDefinition[];
}

const data = voiceData as VoiceLineFile;

export const VOICE_LINES: VoiceLineDefinition[] = data.lines;
export const VOICE_SPEAKERS = data.speakers;

const BY_ID = new Map(VOICE_LINES.map((line) => [line.id, line]));

export function voiceLine(id: string): VoiceLineDefinition | undefined {
  return BY_ID.get(id);
}

export function linesForGroup(group: string): string[] {
  return VOICE_LINES.filter((line) => line.group === group).map((line) => line.id);
}

/** Every line one creature can say, by its roster id. */
export const MONSTER_LINE_IDS: Record<string, string[]> = {
  stalker: linesForGroup("stalker"),
  crawler: linesForGroup("crawler"),
  presence: linesForGroup("presence"),
  nurse: linesForGroup("nurse"),
  patient: linesForGroup("patient"),
  warden: linesForGroup("warden")
};

/** How a creature's line is coloured. The survivor is never treated. */
export type VoiceTreatment = "none" | "presence" | "pa" | "child" | "wet" | "close";

export interface PlayOptions {
  /** World position for a spatial line; omitted means it plays in the player's head. */
  position?: { x: number; y: number; z: number };
  volume?: number;
  /** Push the world down under this line. Defaults to on for the survivor. */
  duck?: boolean;
}

const TREATMENT_BY_SPEAKER: Record<string, VoiceTreatment> = {
  survivor: "none",
  dhikr: "none",
  whisper: "close",
  stalker: "close",
  crawler: "child",
  presence: "presence",
  nurse: "none",
  patient: "wet",
  warden: "pa",
  lilian: "none"
};

export class VoicePlayer {
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly missing = new Set<string>();
  private readonly pending = new Map<string, Promise<AudioBuffer | null>>();
  private readonly active: { source: AudioBufferSourceNode; gain: GainNode }[] = [];
  private preloading: Promise<void> | null = null;
  private playingValue = false;

  constructor(private readonly engine: AudioEngine) {}

  get isPlaying(): boolean {
    return this.playingValue;
  }

  /** True once every line is decoded and ready to start without a delay. */
  get isLoaded(): boolean {
    return this.buffers.size + this.missing.size >= VOICE_LINES.length;
  }

  /** When the line currently playing stops, on the audio clock. 0 when nothing is speaking. */
  private speakingUntil = 0;

  /**
   * The last line to start, and when. Twelve Lilian lines, the survivor's own lines and the chapter
   * beats all arrive at play(), and until this field existed nothing in a build said which one had
   * fired - every audio measurement had to infer it from timing. A probe reads this; a log names it.
   */
  lastLine: { id: string; speaker: string; volume: number; at: number; seconds: number } | null = null;

  /** True while the survivor or anyone else is actually saying something. */
  get isSpeaking(): boolean {
    const ctx = this.engine.context;
    return Boolean(ctx) && this.speakingUntil > (ctx?.currentTime ?? 0);
  }

  /** Decode every line once, in the background, after the first gesture unlocks audio. */
  preload(): Promise<void> {
    if (this.preloading) return this.preloading;
    this.preloading = (async () => {
      await Promise.all(VOICE_LINES.map((line) => this.load(line.id)));
    })();
    return this.preloading;
  }

  /** Length of a line in seconds, or 0 when it has not loaded or does not exist. */
  duration(id: string): number {
    return this.buffers.get(id)?.duration ?? 0;
  }

  /**
   * Play a line. Resolves to the clip's length in seconds so the caller can hold the
   * subtitle and the fear system for exactly as long as the words take.
   */
  async play(id: string, options: PlayOptions = {}): Promise<number> {
    if (!this.engine.isReady) return 0;
    const buffer = await this.load(id);
    const ctx = this.engine.context;
    const bus = this.engine.bus("voice");
    if (!buffer || !ctx || !bus) return 0;

    const definition = BY_ID.get(id);
    const treatment = TREATMENT_BY_SPEAKER[definition?.speaker ?? "survivor"] ?? "none";
    const volume = options.volume ?? 1;
    const start = ctx.currentTime + 0.01;
    this.speakingUntil = start + buffer.duration;
    this.lastLine = { id, speaker: definition?.speaker ?? "survivor", volume, at: start, seconds: buffer.duration };
    // One line of log per spoken line, so a recorded run says what it heard instead of when.
    console.debug(`[voice] ${id} at ${start.toFixed(2)}s vol ${volume} ${buffer.duration.toFixed(2)}s`);
    const out = ctx.createGain();
    out.gain.value = volume;

    let destination: AudioNode = out;
    if (options.position) {
      const panner = ctx.createPanner();
      panner.panningModel = "HRTF";
      panner.distanceModel = "inverse";
      panner.refDistance = 2;
      panner.maxDistance = 40;
      panner.rolloffFactor = 1.2;
      if (panner.positionX) {
        panner.positionX.value = options.position.x;
        panner.positionY.value = options.position.y;
        panner.positionZ.value = options.position.z;
      } else {
        panner.setPosition(options.position.x, options.position.y, options.position.z);
      }
      out.connect(panner);
      destination = panner;
    }

    const sources: AudioBufferSourceNode[] = [];
    switch (treatment) {
      case "presence": {
        // Three detuned copies at once: the script asks for one voice speaking in three
        // layers, not three voices in sequence.
        for (const layer of [[-9, 0.5], [0, 0.6], [7, 0.45]] as const) {
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          source.detune.value = layer[0];
          const gain = ctx.createGain();
          gain.gain.value = layer[1];
          source.connect(gain);
          gain.connect(destination);
          sources.push(source);
        }
        break;
      }
      case "pa": {
        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = 1500;
        filter.Q.value = 0.6;
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(filter);
        filter.connect(destination);
        sources.push(source);
        // The broken announcement repeats behind itself, a beat late and quieter.
        const echo = ctx.createBufferSource();
        echo.buffer = buffer;
        const echoGain = ctx.createGain();
        echoGain.gain.value = 0.3;
        const echoDelay = ctx.createDelay(0.5);
        echoDelay.delayTime.value = 0.13;
        echo.connect(echoGain);
        echoGain.connect(echoDelay);
        echoDelay.connect(destination);
        echo.start(start + 0.13);
        sources.push(echo);
        break;
      }
      case "child": {
        const filter = ctx.createBiquadFilter();
        filter.type = "highpass";
        filter.frequency.value = 280;
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = 1.06;
        source.connect(filter);
        filter.connect(destination);
        sources.push(source);
        break;
      }
      case "wet": {
        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 4200;
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(filter);
        filter.connect(destination);
        sources.push(source);
        break;
      }
      default: {
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(destination);
        sources.push(source);
        break;
      }
    }

    destination.connect(bus);
    for (const source of sources) source.start(start);
    const entry = { source: sources[0], gain: out };
    this.active.push(entry);
    this.playingValue = true;
    if (options.duck !== false) this.duckWorld(buffer.duration);

    sources[0].onended = () => {
      const index = this.active.indexOf(entry);
      if (index >= 0) this.active.splice(index, 1);
      if (this.active.length === 0) this.playingValue = false;
    };
    return buffer.duration;
  }

  stop(fadeSeconds = 0.3): void {
    const ctx = this.engine.context;
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const entry of this.active) {
      entry.gain.gain.setTargetAtTime(0.0001, now, Math.max(0.05, fadeSeconds / 3));
      try { entry.source.stop(now + fadeSeconds + 0.05); } catch { /* already stopped */ }
    }
    this.active.length = 0;
    this.playingValue = false;
    this.engine.duck("ambience", 1, 0.3);
    this.engine.duck("monsters", 1, 0.3);
    this.engine.duck("footsteps", 1, 0.3);
  }

  private duckWorld(seconds: number): void {
    this.engine.duck("ambience", 0.5, seconds);
    this.engine.duck("monsters", 0.7, seconds);
    this.engine.duck("footsteps", 0.8, seconds);
  }

  private load(id: string): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(id);
    if (cached) return Promise.resolve(cached);
    if (this.missing.has(id)) return Promise.resolve(null);
    const inFlight = this.pending.get(id);
    if (inFlight) return inFlight;
    const ctx = this.engine.context;
    if (!ctx) return Promise.resolve(null);
    const job = (async () => {
      try {
        const response = await fetch(`/audio/voice/${id}.ogg`);
        if (!response.ok) throw new Error(String(response.status));
        const bytes = await response.arrayBuffer();
        const buffer = await ctx.decodeAudioData(bytes);
        this.buffers.set(id, buffer);
        return buffer;
      } catch {
        this.missing.add(id);
        return null;
      } finally {
        this.pending.delete(id);
      }
    })();
    this.pending.set(id, job);
    return job;
  }
}
