import type { StalkerState } from "./StalkerAISystem";
import type { BreathFeedback } from "./HorrorAtmosphereSystem";

export type HorrorCue =
  | "pickup" | "gate" | "chase" | "investigate" | "search" | "stunned"
  | "attack-windup" | "attack" | "damage" | "whisper" | "metal" | "footstep" | "escape"
  | "breath";

/**
 * Procedural horror soundscape built with Web Audio.
 * Browser audio is unlocked only after a real player gesture.
 */
export class SoundscapeSystem {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private ambience: GainNode | null = null;
  private noiseFilter: BiquadFilterNode | null = null;
  private ambienceStarted = false;
  private enabled = true;
  private unlocked = false;
  private hiddenMuffle = false;
  private buttonUnlockPending = false;
  private ambientEventRemaining = 22;
  private footstepRemaining = 0;
  private playerFootstepRemaining = 0;
  private breathRemaining = 0;
  private breathWasStumbling = false;
  /** Breaths voiced since the game started; exposed so the cadence can be tested. */
  breathCount = 0;
  private readonly status = document.querySelector<HTMLElement>("#audio-status");
  private readonly button = document.querySelector<HTMLButtonElement>("#audio-action");
  private voiceBed: GainNode | null = null;
  private voiceBedSource: AudioBufferSourceNode | null = null;
  private utterance: SpeechSynthesisUtterance | null = null;
  private voice: SpeechSynthesisVoice | null | undefined = undefined;
  private speaking = false;
  private heartbeatRemaining = 0;

  private readonly unlockOnGesture = (): void => { void this.unlock(); };
  private readonly handleButtonPointerDown = (): void => {
    if (this.enabled && !this.unlocked) {
      this.buttonUnlockPending = true;
      void this.unlock();
    }
  };
  private readonly handleToggle = (): void => {
    // The first press enables audio; it must not immediately mute the context
    // that was just resumed by the pointer gesture.
    if (this.buttonUnlockPending) {
      this.buttonUnlockPending = false;
      return;
    }
    if (this.enabled && !this.unlocked) {
      void this.unlock();
      return;
    }

    this.enabled = !this.enabled;
    this.refreshUi();
    if (this.enabled && this.unlocked && this.master && this.context) {
      this.master.gain.setTargetAtTime(0.62, this.context.currentTime, 0.08);
    } else if (this.enabled) {
      void this.unlock();
    } else if (this.master && this.context) {
      this.master.gain.setTargetAtTime(0, this.context.currentTime, 0.08);
    }
  };

  constructor() {
    window.addEventListener("pointerdown", this.unlockOnGesture, { once: true });
    window.addEventListener("keydown", this.unlockOnGesture, { once: true });
    this.button?.addEventListener("pointerdown", this.handleButtonPointerDown);
    this.button?.addEventListener("click", this.handleToggle);
    this.refreshUi();
  }

  playCue(cue: HorrorCue): void {
    const context = this.context;
    if (!this.enabled || !this.unlocked || !context || context.state !== "running" || !this.master) return;

    switch (cue) {
      case "pickup":
        this.tone(520, 0.16, "sine", 0.09, 760);
        this.tone(780, 0.2, "sine", 0.055, 980, 0.08);
        break;
      case "gate":
        this.noiseBurst(0.8, 0.22, 420);
        this.tone(74, 0.95, "sawtooth", 0.22, 38);
        this.tone(310, 0.48, "triangle", 0.08, 92, 0.1);
        break;
      case "chase":
        this.tone(112, 0.8, "sawtooth", 0.12, 94);
        this.tone(119, 0.72, "triangle", 0.09, 103, 0.04);
        this.noiseBurst(0.32, 0.045, 1200);
        break;
      case "investigate":
        this.tone(175, 0.52, "triangle", 0.075, 128);
        this.tone(640, 0.22, "sine", 0.025, 440, 0.12);
        break;
      case "search":
        this.tone(210, 0.7, "sine", 0.035, 145);
        break;
      case "stunned":
        this.tone(360, 0.52, "sine", 0.1, 1280);
        this.tone(720, 0.38, "triangle", 0.055, 420, 0.06);
        break;
      case "attack-windup":
        this.noiseBurst(0.48, 0.13, 1700);
        this.tone(190, 0.52, "sawtooth", 0.12, 68);
        break;
      case "attack":
        this.noiseBurst(0.24, 0.18, 700);
        this.tone(58, 0.62, "square", 0.2, 34);
        break;
      case "damage":
        this.noiseBurst(0.38, 0.22, 560);
        this.tone(68, 0.42, "triangle", 0.19, 42);
        break;
      case "whisper":
        this.noiseBurst(1.55, 0.055, 1500);
        this.tone(185, 1.05, "sine", 0.025, 116);
        break;
      case "metal":
        this.tone(980, 0.44, "square", 0.075, 240);
        this.tone(116, 0.72, "triangle", 0.09, 74, 0.04);
        break;
      case "footstep":
        this.noiseBurst(0.12, 0.035, 240);
        this.tone(62, 0.15, "sine", 0.045, 46);
        break;
      case "breath":
        this.breathe(1, true);
        break;
      case "escape":
        this.tone(260, 0.7, "sine", 0.1, 420);
        this.tone(390, 0.9, "triangle", 0.07, 620, 0.1);
        this.tone(520, 1.1, "sine", 0.055, 780, 0.18);
        break;
    }
  }

  /**
   * PLACEHOLDER VOICE — temporary, and clearly marked as such in the HUD.
   *
   * The survivor mutters in his own voice. Until a real performance is recorded, this uses
   * the browser's speech synthesizer for the words (slow, quiet, pitch untouched: this is a
   * man's own voice, never an effect) plus a procedural breath bed so the line is audible
   * even when the browser ships no Arabic voice.
   *
   * It is never pitch-shifted, filtered, chopped into a stinger or layered under a scare:
   * a scare stops it and it is picked up on the next line instead.
   */
  startVoice(text: string): void {
    if (!this.enabled || !this.unlocked || !this.context || !this.master) return;
    this.speaking = true;
    this.startVoiceBed();
    if (this.speakWithSynth(text)) return;
    // No speech engine available: the breath bed alone carries the placeholder.
  }

  stopVoice(fadeSeconds = 0.35): void {
    this.speaking = false;
    const context = this.context;
    if (this.voiceBed && context) {
      this.voiceBed.gain.setTargetAtTime(0.0001, context.currentTime, Math.max(0.05, fadeSeconds / 3));
    }
    if (this.voiceBedSource) {
      const source = this.voiceBedSource;
      this.voiceBedSource = null;
      const stopAt = (context?.currentTime ?? 0) + Math.max(0.2, fadeSeconds) + 0.1;
      try { source.stop(stopAt); } catch { /* already stopped */ }
    }
    const synth = window.speechSynthesis;
    if (synth && this.utterance) {
      this.utterance = null;
      synth.cancel();
    }
  }

  get isSpeakingPlaceholder(): boolean { return this.speaking; }
  /** True once a real player gesture has unlocked audio: the right moment to start speaking. */
  get isReady(): boolean { return this.enabled && this.unlocked; }

  update(dt: number, state: StalkerState, playerHidden: boolean, playerRunning = false, fear = 0.1, breath?: BreathFeedback): void {
    this.setMuffled(playerHidden);
    this.updateBreathing(dt, breath);

    // A frightened man's pulse, from the existing audio system rather than a new one.
    if (fear > 0.55 && !playerHidden) {
      this.heartbeatRemaining -= dt;
      if (this.heartbeatRemaining <= 0) {
        this.tone(52, 0.22, "sine", 0.06 + fear * 0.06, 38);
        this.heartbeatRemaining = 1.15 - fear * 0.45;
      }
    } else {
      this.heartbeatRemaining = 0;
    }

    if (playerRunning && !playerHidden) {
      this.playerFootstepRemaining -= dt;
      if (this.playerFootstepRemaining <= 0) {
        this.playCue("footstep");
        this.playerFootstepRemaining = 0.42;
      }
    } else {
      this.playerFootstepRemaining = 0;
    }

    if (state === "chase" && !playerHidden) {
      this.footstepRemaining -= dt;
      if (this.footstepRemaining <= 0) {
        this.playCue("footstep");
        this.footstepRemaining = 0.68;
      }
    } else {
      this.footstepRemaining = 0;
    }

    if (this.ambience && this.context) {
      this.ambience.gain.setTargetAtTime(state === "chase" ? 0.17 : playerHidden ? 0.12 : 0.28, this.context.currentTime, 0.3);
    }
    if (state === "chase" || playerHidden || this.speaking) return;
    this.ambientEventRemaining -= dt;
    if (this.ambientEventRemaining <= 0) {
      this.playCue(Math.random() < 0.55 ? "whisper" : "metal");
      this.ambientEventRemaining = 21 + Math.random() * 18;
    }
  }

  destroy(): void {
    window.removeEventListener("pointerdown", this.unlockOnGesture);
    window.removeEventListener("keydown", this.unlockOnGesture);
    this.button?.removeEventListener("pointerdown", this.handleButtonPointerDown);
    this.button?.removeEventListener("click", this.handleToggle);

    this.stopVoice(0.1);
    const context = this.context;
    this.context = null;
    this.master = null;
    this.ambience = null;
    this.noiseFilter = null;
    this.voiceBed = null;
    if (context && context.state !== "closed") void context.close();
  }

  private async unlock(): Promise<void> {
    if (!this.enabled || this.unlocked) return;
    try {
      if (!this.context) this.createAudioGraph();
      if (!this.context) return;
      await this.context.resume();
      if (this.context.state !== "running") return;

      this.unlocked = true;
      if (this.master) this.master.gain.setTargetAtTime(0.62, this.context.currentTime, 0.25);
      this.startAmbience();
      this.refreshUi();
    } catch {
      this.setStatus("AUDIO: UNAVAILABLE");
    }
  }

  private createAudioGraph(): void {
    const AudioContextConstructor = window.AudioContext;
    if (!AudioContextConstructor) {
      this.setStatus("AUDIO: NOT SUPPORTED");
      return;
    }

    const context = new AudioContextConstructor();
    const master = context.createGain();
    master.gain.value = 0;
    master.connect(context.destination);

    const ambience = context.createGain();
    ambience.gain.value = 0.28;
    ambience.connect(master);

    const voiceBed = context.createGain();
    voiceBed.gain.value = 0.0001;
    voiceBed.connect(master);

    this.context = context;
    this.master = master;
    this.ambience = ambience;
    this.voiceBed = voiceBed;
    this.refreshUi();
  }

  private startAmbience(): void {
    const context = this.context;
    const ambience = this.ambience;
    if (!context || !ambience || this.ambienceStarted) return;
    this.ambienceStarted = true;

    const droneA = context.createOscillator();
    droneA.type = "sine";
    droneA.frequency.value = 43;
    const droneAGain = context.createGain();
    droneAGain.gain.value = 0.22;
    droneA.connect(droneAGain);
    droneAGain.connect(ambience);
    droneA.start();

    const droneB = context.createOscillator();
    droneB.type = "triangle";
    droneB.frequency.value = 57.4;
    const droneBGain = context.createGain();
    droneBGain.gain.value = 0.075;
    droneB.connect(droneBGain);
    droneBGain.connect(ambience);
    droneB.start();

    const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < channel.length; i += 1) channel[i] = (Math.random() * 2 - 1) * 0.22;

    const noise = context.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 260;
    filter.Q.value = 0.7;

    const noiseGain = context.createGain();
    noiseGain.gain.value = 0.11;
    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ambience);
    noise.start();
    this.noiseFilter = filter;
    if (this.hiddenMuffle) {
      ambience.gain.value = 0.12;
      filter.frequency.value = 115;
    }
  }

  private setMuffled(hidden: boolean): void {
    if (this.hiddenMuffle === hidden) return;
    this.hiddenMuffle = hidden;
    if (!this.context || !this.ambience || !this.noiseFilter) return;
    const now = this.context.currentTime;
    this.ambience.gain.setTargetAtTime(hidden ? 0.12 : 0.28, now, 0.22);
    this.noiseFilter.frequency.setTargetAtTime(hidden ? 115 : 260, now, 0.18);
  }

  /** A breathy, syllabic murmur under the synthesised words: the placeholder's body. */
  private startVoiceBed(): void {
    const context = this.context;
    const bed = this.voiceBed;
    if (!context || !bed) return;
    if (this.voiceBedSource) {
      bed.gain.setTargetAtTime(0.12, context.currentTime, 0.12);
      return;
    }

    const length = Math.floor(context.sampleRate * 3);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      // Syllables: a slow amplitude wobble over filtered noise reads as whispered speech.
      const t = i / context.sampleRate;
      const syllable = Math.max(0, Math.sin(t * Math.PI * 3.4)) ** 2;
      data[i] = (Math.random() * 2 - 1) * (0.35 + 0.65 * syllable);
    }

    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = context.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 720;
    filter.Q.value = 0.9;

    source.connect(filter);
    filter.connect(bed);
    source.start();
    this.voiceBedSource = source;
    bed.gain.setTargetAtTime(0.12, context.currentTime, 0.12);
  }

  private speakWithSynth(text: string): boolean {
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === "undefined") return false;
    if (this.voice === undefined) this.voice = this.pickArabicVoice();
    try {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = this.voice?.lang ?? "ar-EG";
      if (this.voice) utterance.voice = this.voice;
      // Slow and quiet, like a man muttering to himself. Pitch stays at 1: never an effect.
      utterance.rate = 0.82;
      utterance.pitch = 1;
      utterance.volume = 0.55;
      utterance.onend = () => { if (this.utterance === utterance) this.utterance = null; };
      this.utterance = utterance;
      synth.speak(utterance);
      return true;
    } catch {
      return false;
    }
  }

  private pickArabicVoice(): SpeechSynthesisVoice | null {
    const voices = window.speechSynthesis?.getVoices?.() ?? [];
    return voices.find((voice) => /^ar(-|_)/i.test(voice.lang)) ?? null;
  }

  private tone(
    frequency: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    endFrequency?: number,
    delay = 0
  ): void {
    const context = this.context;
    const master = this.master;
    if (!context || !master) return;

    const start = context.currentTime + delay;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    if (endFrequency && endFrequency > 0) {
      oscillator.frequency.exponentialRampToValueAtTime(endFrequency, start + duration);
    }
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.linearRampToValueAtTime(volume, start + Math.min(0.025, duration * 0.2));
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(envelope);
    envelope.connect(master);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.025);
  }

  /**
   * Breath is the stamina meter: there is no bar, so the rate and weight of the breathing
   * carries it. Calm at rest, heavier as breath drains, panting once it is gone, and a gasp
   * on the stumble. Nothing here needs a player gesture beyond the existing unlock.
   */
  private updateBreathing(dt: number, breath?: BreathFeedback): void {
    if (!breath) return;

    if (breath.stumbling && !this.breathWasStumbling) {
      this.breathe(1.25, true);
      this.breathRemaining = 0.5;
    }
    this.breathWasStumbling = breath.stumbling;

    const pressure = Math.max(0, Math.min(1, (0.85 - breath.stamina) / 0.85));
    const period = breath.exhausted ? 1.15 : 3.4 - 1.9 * pressure;
    this.breathRemaining -= dt;
    if (this.breathRemaining > 0) return;
    this.breathRemaining = period;
    if (pressure <= 0.12 && !breath.exhausted) return;
    this.breathe(breath.exhausted ? 1 : pressure, breath.warning || breath.exhausted);
  }

  /** One in-and-out breath, scaled by how hard the player is working. */
  private breathe(intensity: number, ragged: boolean): void {
    this.breathCount += 1;
    const context = this.context;
    if (!context || !this.unlocked || context.state !== "running" || !this.master || !this.enabled) return;
    const weight = Math.min(1.2, Math.max(0.15, intensity));
    // Inhale: air through a narrow filter, bright when the breath is short.
    this.noiseBurst(0.34, 0.016 + 0.052 * weight, ragged ? 1500 + 700 * weight : 900 + 300 * weight);
    // Exhale, slightly later and lower.
    window.setTimeout(() => {
      if (!this.enabled) return;
      this.noiseBurst(0.3, 0.013 + 0.042 * weight, ragged ? 900 : 620);
    }, 330);
    if (ragged) this.tone(96, 0.22, "sine", 0.02 + 0.02 * weight, 72);
  }

  private noiseBurst(duration: number, volume: number, cutoff: number): void {
    const context = this.context;
    const master = this.master;
    if (!context || !master) return;

    const length = Math.max(1, Math.floor(context.sampleRate * duration));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;

    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = cutoff;
    const envelope = context.createGain();
    const now = context.currentTime;
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.linearRampToValueAtTime(volume, now + 0.018);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(master);
    source.start(now);
    source.stop(now + duration + 0.02);
  }

  private refreshUi(): void {
    if (this.button) {
      this.button.textContent = this.enabled ? (this.unlocked ? "SOUND: ON" : "SOUND: TAP TO ENABLE") : "SOUND: OFF";
      this.button.setAttribute("aria-pressed", String(this.enabled));
    }
    this.setStatus(!this.enabled ? "AUDIO: MUTED" : this.unlocked ? "AUDIO: ACTIVE" : "AUDIO: READY");
  }

  private setStatus(message: string): void {
    if (this.status) this.status.textContent = message;
  }
}
