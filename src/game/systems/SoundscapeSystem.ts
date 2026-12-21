import type { StalkerState } from "./StalkerAISystem";
import type { BreathFeedback } from "./HorrorAtmosphereSystem";
import { AudioEngine } from "./AudioEngine";

export type HorrorCue =
  | "pickup" | "gate" | "chase" | "investigate" | "search" | "stunned"
  | "attack-windup" | "attack" | "damage" | "whisper" | "metal" | "footstep" | "escape"
  | "breath" | "notice" | "objective" | "fear-warn" | "fear-panic" | "fear-critical"
  | "hiding" | "power";

/**
 * Cues, breathing and the sound button.
 *
 * Everything here plays through the shared AudioEngine, so it sits under the same master
 * level, the same limiter and the same mute as the voices, the footsteps and the room beds.
 * Audio still starts only after a real gesture: browsers do not allow it before one.
 */
export class SoundscapeSystem {
  private breathRemaining = 0;
  private breathWasStumbling = false;
  /** Breaths voiced since the game started; exposed so the cadence can be tested. */
  breathCount = 0;
  private readonly status = document.querySelector<HTMLElement>("#audio-status");
  private readonly button = document.querySelector<HTMLButtonElement>("#audio-action");
  private heartbeatRemaining = 0;
  private ambientEventRemaining = 22;
  private hiddenMuffle = false;
  private unsubscribe: (() => void) | null = null;

  private readonly unlockOnGesture = (): void => { void this.unlock(); };
  private readonly handleButtonPointerDown = (): void => {
    if (!this.engine.isReady) void this.unlock();
  };
  private readonly handleToggle = (): void => {
    if (!this.engine.isReady) {
      void this.unlock();
      return;
    }
    this.engine.toggleMuted();
  };
  private readonly handleMuteKey = (event: KeyboardEvent): void => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
    if (event.key !== "m" && event.key !== "M" && event.code !== "KeyM") return;
    event.preventDefault();
    this.handleToggle();
  };

  constructor(private readonly engine: AudioEngine) {
    window.addEventListener("pointerdown", this.unlockOnGesture, { once: true });
    window.addEventListener("keydown", this.unlockOnGesture, { once: true });
    window.addEventListener("keydown", this.handleMuteKey);
    this.button?.addEventListener("pointerdown", this.handleButtonPointerDown);
    this.button?.addEventListener("click", this.handleToggle);
    this.unsubscribe = this.engine.onChange(() => this.refreshUi());
    this.refreshUi();
  }

  /** True once a real gesture has unlocked audio: the right moment to start speaking. */
  get isReady(): boolean {
    return this.engine.isReady;
  }

  get isMuted(): boolean {
    return this.engine.isMuted;
  }

  async unlock(): Promise<boolean> {
    const ok = await this.engine.unlock();
    this.refreshUi();
    return ok;
  }

  playCue(cue: HorrorCue): void {
    const ctx = this.engine.context;
    const bus = this.engine.bus("cues");
    if (!ctx || !bus || !this.engine.isReady || this.engine.isMuted) return;

    switch (cue) {
      case "pickup":
        this.tone(bus, 520, 0.16, "sine", 0.09, 760);
        this.tone(bus, 780, 0.2, "sine", 0.055, 980, 0.08);
        break;
      case "gate":
        this.noiseBurst(bus, 0.8, 0.22, 420);
        this.tone(bus, 74, 0.95, "sawtooth", 0.22, 38);
        this.tone(bus, 310, 0.48, "triangle", 0.08, 92, 0.1);
        break;
      case "power":
        this.tone(bus, 60, 1.4, "sawtooth", 0.16, 120);
        this.noiseBurst(bus, 0.5, 0.1, 900);
        this.tone(bus, 240, 1.1, "triangle", 0.05, 320, 0.3);
        break;
      case "chase":
        this.tone(bus, 112, 0.8, "sawtooth", 0.12, 94);
        this.tone(bus, 119, 0.72, "triangle", 0.09, 103, 0.04);
        this.noiseBurst(bus, 0.32, 0.045, 1200);
        break;
      case "investigate":
        this.tone(bus, 175, 0.52, "triangle", 0.075, 128);
        this.tone(bus, 640, 0.22, "sine", 0.025, 440, 0.12);
        break;
      case "search":
        this.tone(bus, 210, 0.7, "sine", 0.035, 145);
        break;
      case "stunned":
        this.tone(bus, 360, 0.52, "sine", 0.1, 1280);
        this.tone(bus, 720, 0.38, "triangle", 0.055, 420, 0.06);
        break;
      case "attack-windup":
        this.noiseBurst(bus, 0.48, 0.13, 1700);
        this.tone(bus, 190, 0.52, "sawtooth", 0.12, 68);
        break;
      case "attack":
        this.noiseBurst(bus, 0.24, 0.18, 700);
        this.tone(bus, 58, 0.62, "square", 0.2, 34);
        break;
      case "damage":
        this.noiseBurst(bus, 0.38, 0.22, 560);
        this.tone(bus, 68, 0.42, "triangle", 0.19, 42);
        break;
      case "whisper":
        this.noiseBurst(bus, 1.55, 0.055, 1500);
        this.tone(bus, 185, 1.05, "sine", 0.025, 116);
        break;
      case "metal":
        this.tone(bus, 980, 0.44, "square", 0.075, 240);
        this.tone(bus, 116, 0.72, "triangle", 0.09, 74, 0.04);
        break;
      case "footstep":
        this.noiseBurst(bus, 0.12, 0.035, 240);
        this.tone(bus, 62, 0.15, "sine", 0.045, 46);
        break;
      case "breath":
        this.breathe(1, true);
        break;
      case "escape":
        this.tone(bus, 260, 0.7, "sine", 0.1, 420);
        this.tone(bus, 390, 0.9, "triangle", 0.07, 620, 0.1);
        this.tone(bus, 520, 1.1, "sine", 0.055, 780, 0.18);
        break;
      // The Stalker turning its head towards you: a held, rising tone with no rhythm in it.
      case "notice":
        this.tone(bus, 62, 1.5, "sine", 0.13, 74);
        this.tone(bus, 233, 1.2, "triangle", 0.03, 210, 0.15);
        this.noiseBurst(bus, 0.7, 0.02, 2600);
        break;
      // An objective closing: a single clean bell, the only warm sound in the game.
      case "objective":
        this.tone(bus, 392, 0.9, "sine", 0.08, 392);
        this.tone(bus, 587, 1.1, "sine", 0.05, 587, 0.09);
        this.tone(bus, 784, 1.3, "sine", 0.025, 784, 0.18);
        break;
      // Fear crossing a line. Three steps up, each one less musical than the last.
      // The two low steps measured 25 dB under the rest of the cues, which is a sound
      // nobody would notice: raised so each step is a step you hear.
      case "fear-warn":
        this.tone(bus, 148, 0.5, "triangle", 0.19, 132);
        this.tone(bus, 296, 0.4, "sine", 0.07, 270, 0.05);
        break;
      case "fear-panic":
        this.tone(bus, 92, 0.7, "sawtooth", 0.26, 74);
        this.tone(bus, 184, 0.55, "triangle", 0.1, 150, 0.04);
        this.noiseBurst(bus, 0.3, 0.07, 3200);
        break;
      case "fear-critical":
        this.tone(bus, 48, 1.6, "sine", 0.16, 41);
        this.tone(bus, 96, 1.2, "triangle", 0.06, 88, 0.02);
        this.noiseBurst(bus, 0.9, 0.03, 1800);
        break;
      case "hiding":
        this.noiseBurst(bus, 0.5, 0.02, 900);
        this.tone(bus, 120, 0.5, "sine", 0.04, 96);
        break;
    }
  }

  update(dt: number, state: StalkerState, playerHidden: boolean, _playerRunning = false, fear = 0.1, breath?: BreathFeedback): void {
    this.setMuffled(playerHidden);
    this.updateBreathing(dt, breath);

    // A frightened man's pulse, from the existing audio system rather than a new one.
    if (fear > 0.55 && !playerHidden) {
      this.heartbeatRemaining -= dt;
      if (this.heartbeatRemaining <= 0) {
        const bus = this.engine.bus("cues");
        if (bus) {
          this.tone(bus, 52, 0.22, "sine", 0.06 + fear * 0.06, 38);
          this.tone(bus, 44, 0.18, "sine", 0.04 + fear * 0.04, 34, 0.22);
        }
        this.heartbeatRemaining = 1.15 - fear * 0.45;
      }
    } else {
      this.heartbeatRemaining = 0;
    }

    if (state === "chase" || playerHidden) return;
    this.ambientEventRemaining -= dt;
    if (this.ambientEventRemaining <= 0) {
      this.playCue(Math.random() < 0.55 ? "whisper" : "metal");
      this.ambientEventRemaining = 21 + Math.random() * 18;
    }
  }

  destroy(): void {
    window.removeEventListener("pointerdown", this.unlockOnGesture);
    window.removeEventListener("keydown", this.unlockOnGesture);
    window.removeEventListener("keydown", this.handleMuteKey);
    this.button?.removeEventListener("pointerdown", this.handleButtonPointerDown);
    this.button?.removeEventListener("click", this.handleToggle);
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  /** Hidden in a wardrobe, the world goes quiet and dull: the beds and the creatures drop. */
  private setMuffled(hidden: boolean): void {
    if (this.hiddenMuffle === hidden) return;
    this.hiddenMuffle = hidden;
    this.engine.duck("ambience", hidden ? 0.45 : 1, 0.4);
    this.engine.duck("monsters", hidden ? 0.6 : 1, 0.4);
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
    const bus = this.engine.bus("cues");
    const ctx = this.engine.context;
    if (!bus || !ctx || !this.engine.isReady) return;
    const weight = Math.min(1.2, Math.max(0.15, intensity));
    // Inhale: air through a narrow filter, bright when the breath is short.
    this.noiseBurst(bus, 0.34, 0.016 + 0.052 * weight, ragged ? 1500 + 700 * weight : 900 + 300 * weight);
    // Exhale, slightly later and lower.
    window.setTimeout(() => {
      const later = this.engine.bus("cues");
      if (!later) return;
      this.noiseBurst(later, 0.3, 0.013 + 0.042 * weight, ragged ? 900 : 620);
    }, 330);
    if (ragged) this.tone(bus, 96, 0.22, "sine", 0.02 + 0.02 * weight, 72);
  }

  private tone(
    out: AudioNode,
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
    envelope.connect(out);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.025);
  }

  private noiseBurst(out: AudioNode, duration: number, volume: number, cutoff: number): void {
    const context = this.engine.context;
    const noise = this.engine.noise(0.5);
    if (!context || !noise) return;

    const source = context.createBufferSource();
    source.buffer = noise;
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
    envelope.connect(out);
    source.start(now, Math.random() * 0.4, duration + 0.02);
  }

  private refreshUi(): void {
    const ready = this.engine.isReady;
    const muted = this.engine.isMuted;
    if (this.button) {
      // Teaching once: before the first tap it says what to do, afterwards it is a small state
      // word in the corner, not a standing instruction.
      this.button.textContent = !ready ? "دوس عشان تشغّل الصوت" : muted ? "الصوت: مقفول" : "الصوت";
      this.button.setAttribute("aria-pressed", String(ready && !muted));
      this.button.classList.toggle("is-settled", ready && !muted);
    }
    // While the button still asks for the tap, the status line stays empty: a "ready" line
    // next to a "tap to enable" bar reads as two things saying different things at once.
    this.setStatus(!ready ? "" : muted ? "الصوت: مقفول" : "الصوت: شغال");
  }

  private setStatus(message: string): void {
    if (this.status) this.status.textContent = message;
  }
}
