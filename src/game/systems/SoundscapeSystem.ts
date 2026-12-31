import type { StalkerState } from "./StalkerAISystem";
import type { BreathFeedback } from "./HorrorAtmosphereSystem";
import { AudioEngine, type ReverbSpace } from "./AudioEngine";

export type HorrorCue =
  | "pickup" | "gate" | "chase" | "investigate" | "search" | "stunned"
  | "attack-windup" | "attack" | "damage" | "whisper" | "metal" | "footstep" | "escape"
  | "breath" | "notice" | "objective" | "fear-warn" | "fear-panic" | "fear-critical"
  | "hiding" | "power"
  | "torch-on" | "torch-off" | "door-locked" | "paper-open" | "paper-close"
  | "hinge" | "door-slam" | "c12-call" | "c12-silence-first" | "c12-silence-final"
  | "stair-answer" | "stair-door" | "room-pipe" | "room-tile" | "stalker-drop";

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
  private readonly placed = new Set<AudioNode>();
  private unsubscribe: (() => void) | null = null;

  /**
   * Unlock on a gesture, and KEEP TRYING until it works.
   *
   * This listener used to be registered with `{ once: true }`, which meant one attempt and no
   * retry: if that first pointerdown arrived before the context could resume - a WebView that
   * refuses the first resume, a gesture that lands while the graph is still being built, a resume
   * that rejects once - the listener was gone and every later tap was ignored. The player then had
   * a silent game and one HUD button that might bring it back, with nothing anywhere saying why.
   * A tap that fails to start the audio now costs nothing: the next one tries again, and the
   * listener takes itself off only when the engine reports it is running.
   */
  private readonly unlockOnGesture = (): void => {
    void this.unlock().then((ok) => {
      if (!ok) return;
      window.removeEventListener("pointerdown", this.unlockOnGesture);
      window.removeEventListener("keydown", this.unlockOnGesture);
    });
  };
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
    window.addEventListener("pointerdown", this.unlockOnGesture);
    window.addEventListener("keydown", this.unlockOnGesture);
    window.addEventListener("keydown", this.handleMuteKey);
    this.button?.addEventListener("pointerdown", this.handleButtonPointerDown);
    this.button?.addEventListener("click", this.handleToggle);
    this.unsubscribe = this.engine.onChange(() => this.refreshUi());
    this.refreshUi();
  }

  /**
   * The garage wind covering the creatures. The story rule is that the wind masks the player and
   * that masking works both directions, so while the shutter is open and he is standing in it,
   * the creature bus sits at half.
   */
  setWindMasking(active: boolean): void {
    this.engine.setCreatureMask(active ? 0.5 : 1);
  }

  /**
   * Hand the room tail over to another room. Safe to call every frame: the engine ignores a
   * room he is already in, and crossing a doorway cross-fades rather than cutting the tail.
   */
  setSpace(space: ReverbSpace): void {
    this.engine.setSpace(space);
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

  /**
   * Play a cue. Pass a destination to place it in the world instead of on the cue bus: the
   * C-12 bell has to be locatable from the corridor, so it goes through a panner.
   */
  playCue(cue: HorrorCue, out?: AudioNode): void {
    const ctx = this.engine.context;
    const bus = out ?? this.engine.bus("cues");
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
        // The tell before he hits. Measured at 3 m it sat 5 dB BELOW the room tone, and its
        // growl was a 190 Hz saw, which a phone speaker does not reproduce: the only part of
        // it that survived was 1.7 kHz of noise, which reads as a hiss and does not say
        // "behind you". The growl now starts at 300 Hz and falls to 110, so its second and
        // third harmonics (600, 900) live in the band a handset can play, and it carries a
        // 150 Hz layer for weight on a full-range chain. The grit moved down to 1400 Hz and
        // up in level, because it is what makes the growl read as a throat.
        this.tone(bus, 300, 0.5, "sawtooth", 0.7, 110);
        this.tone(bus, 150, 0.55, "sawtooth", 0.4, 62);
        this.noiseBurst(bus, 0.45, 0.45, 1400);
        break;
      case "stalker-drop":
        // He leaves a surface 6.8 m up, and the first 3.6 m of the fall are outside the torch
        // cone: the player sees nothing for 0.81 s. So this is not the sound of him arriving,
        // it is the sound of the surface letting go, placed at his position up there so the
        // instinct is to look up rather than around.
        //
        // Band first, because a phone speaker is the target: metal taking his weight at 1.9 and
        // 2.47 kHz (inharmonic, so it reads as a beam and not a note), air moving down through
        // 2.6 kHz and then 1.15 kHz, and a 55 Hz thump for weight that only exists on a
        // full-range chain. Distinct from his footstep (a 50 ms tick at 2.9 kHz), from his
        // wind-up (a 300 -> 110 Hz growl, 0.5 s) and from the warden's horn, which is below
        // 320 Hz and sustained.
        this.tone(bus, 1900, 0.34, "square", 0.12, 1760);
        this.tone(bus, 2470, 0.28, "triangle", 0.09, 2290, 0.01);
        this.noiseBurst(bus, 0.45, 0.11, 2600);
        this.noiseBurst(bus, 0.5, 0.1, 1150);
        this.tone(bus, 55, 0.5, "sine", 0.11, 40);
        break;
      case "attack":
        // The hit has to be the loudest moment, and on a phone it was the quietest of the three:
        // 58 Hz and a 700 Hz burst are both under or at the edge of what a handset reproduces,
        // so measured on the phone chain the impact peaked 15 dB BELOW the wind-up that warned
        // of it. The body stays for a full-range chain; the 900 Hz burst and the 220 Hz saw are
        // what carry it on the device he plays on.
        this.noiseBurst(bus, 0.24, 1.8, 900);
        this.tone(bus, 220, 0.4, "sawtooth", 1.9, 70);
        this.tone(bus, 58, 0.62, "square", 0.31, 34);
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
      // The torch: the switch, then the lens. Off is duller than on, so the player can hear
      // which way it went without looking at the HUD.
      case "torch-on":
        // Matched to the off click: measured 13 dB quieter than it, which is backwards.
        this.tone(bus, 1500, 0.03, "square", 0.3, 900);
        this.noiseBurst(bus, 0.045, 0.12, 6200);
        break;
      case "torch-off":
        // Measured 19 dB under the "on" click, which is a switch he would not hear. Matched.
        this.tone(bus, 950, 0.025, "square", 0.3, 620);
        this.noiseBurst(bus, 0.05, 0.12, 3200);
        break;
      // A door that will not open: the handle moves, the door does not, and then the weight
      // of it lands against the frame. The sound has to say "your input worked, the door did
      // not" or the player cannot tell a locked door from a broken game.
      case "door-locked":
        this.tone(bus, 640, 0.05, "square", 0.09, 380);
        this.tone(bus, 720, 0.05, "square", 0.07, 420, 0.08);
        this.tone(bus, 560, 0.05, "square", 0.06, 340, 0.16);
        this.tone(bus, 56, 0.5, "sine", 0.24, 38, 0.22);
        this.noiseBurst(bus, 0.24, 0.08, 420);
        break;
      case "paper-open":
        this.rustle(bus, 0.38, 2700, 0.34);
        break;
      case "paper-close":
        this.rustle(bus, 0.24, 1900, 0.24);
        break;
      // A hinge under weight: a narrow band of a saw being bent, plus cloth.
      case "hinge":
        // A narrow bandpass throws most of the creak away: measured 49 dB down before this.
        this.creak(bus, 0.55, 200, 130, 0.9);
        this.noiseBurst(bus, 0.4, 0.09, 800);
        break;
      case "door-slam":
        this.tone(bus, 52, 0.75, "sine", 0.36, 33);
        this.noiseBurst(bus, 0.55, 0.24, 900);
        this.tone(bus, 330, 0.1, "square", 0.11, 150, 0.03);
        break;
      // The C-12 call bell. Two tones a fifth apart, struck twice, with a long decay so it
      // carries down the corridor and can be walked towards.
      case "c12-call":
        this.bell(bus, 880, 1.7, 0.24);
        this.bell(bus, 1320, 1.5, 0.14, 0.02);
        this.bell(bus, 880, 1.7, 0.22, 0.55);
        this.bell(bus, 1320, 1.5, 0.13, 0.57);
        break;
      // Silencing it the first time: a clean mechanical press, and the tone stops dead.
      case "c12-silence-first":
        this.tone(bus, 1100, 0.03, "square", 0.1, 700);
        this.noiseBurst(bus, 0.04, 0.05, 4000);
        break;
      // The second time it stays off, and it has to sound different: the press, a relay
      // letting go, and the tone sagging away instead of stopping.
      case "c12-silence-final":
        this.tone(bus, 1100, 0.03, "square", 0.1, 700);
        this.noiseBurst(bus, 0.04, 0.05, 4000);
        this.tone(bus, 30, 0.12, "square", 0.08, 40, 0.05);
        this.tone(bus, 880, 1.1, "sine", 0.05, 220, 0.06);
        break;
      // The stairwell landing: he stands at the gate and the dark below answers him once,
      // late and low, from further down than the stairs go. It is the sound of a place that
      // is deeper than it looks, and it is why he does not want to go down.
      case "stair-answer":
        this.tone(bus, 44, 1.9, "sine", 0.1, 27, 0.05);
        this.tone(bus, 168, 1.4, "triangle", 0.035, 121, 0.42);
        this.tone(bus, 251, 1.1, "sine", 0.02, 188, 0.47);
        this.noiseBurst(bus, 1.2, 0.035, 300);
        break;
      // C-12 with nobody in it: a pipe taking the strain two rooms away, and a ceiling tile
      // ticking as it cools. The room has no bed under it on purpose - it is empty, so the only
      // things in it are what the player brings in, the bell, and the building settling.
      // The sealed fire door at the top of the flight: something on the far side of it, heard
      // through a door rather than through air. Everything here is low and dull because a
      // fire door is a slab of steel and mineral board, and nothing arrives from above it.
      case "stair-door":
        this.tone(bus, 38, 2.2, "sine", 0.09, 26, 0.08);
        this.tone(bus, 91, 1.4, "triangle", 0.03, 74, 0.12);
        this.noiseBurst(bus, 1.1, 0.03, 180);
        break;
      case "room-pipe":
        this.tone(bus, 182, 1.7, "triangle", 0.03, 149, 0.1);
        this.tone(bus, 273, 0.9, "sine", 0.012, 240, 0.12);
        this.noiseBurst(bus, 0.12, 0.02, 1800);
        break;
      case "room-tile":
        this.noiseBurst(bus, 0.035, 0.05, 3600);
        this.tone(bus, 2400, 0.09, "sine", 0.018, 1900);
        break;
      case "hiding":
        this.noiseBurst(bus, 0.5, 0.02, 900);
        this.tone(bus, 120, 0.5, "sine", 0.04, 96);
        break;
    }
  }

  /**
   * A cue from a point in the world: the same recipes, placed, so it can be walked towards.
   *
   * Measured, a PannerNode was not usable for this: at the listener it came out 15 dB above the
   * same cue on the bus, at 3 m it was 63 dB down, and past 8 m it was silence - in both panning
   * models, while a bare panner in the same browser behaved. A cue the player must hear cannot
   * depend on that. So the distance is computed here, with a curve I can measure and read, and
   * the side of the head it lands on comes from the angle against the listener's facing.
   */
  playCueAt(
    cue: HorrorCue,
    position: { x: number; y: number; z: number },
    options: { send?: number; width?: number; creature?: boolean } = {}
  ): void {
    const ctx = this.engine.context;
    const bus = this.engine.bus("cues");
    if (!ctx || !bus || !this.engine.isReady || this.engine.isMuted) return;

    const listener = ctx.listener;
    const lx = listener.positionX ? listener.positionX.value : 0;
    const ly = listener.positionY ? listener.positionY.value : 0;
    const lz = listener.positionZ ? listener.positionZ.value : 0;
    const dx = position.x - lx;
    const dy = position.y - ly;
    const dz = position.z - lz;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

    // Half volume at 8 m, a quarter at 21 m, never below a tenth: a bell down a corridor has to
    // stay findable, and a stairwell that is four metres below him is still four metres away.
    const REF = 6;
    const ROLLOFF = 0.6;
    const level = Math.max(0.1, Math.min(1, REF / (REF + ROLLOFF * Math.max(0, distance - REF))));

    const fx = listener.forwardX ? listener.forwardX.value : 0;
    const fz = listener.forwardZ ? listener.forwardZ.value : -1;
    const fLength = Math.hypot(fx, fz) || 1;
    const rx = -fz / fLength;
    const rz = fx / fLength;
    const side = distance > 0.001 ? (dx * rx + dz * rz) / Math.max(1, Math.hypot(dx, dz)) : 0;
    // Width above 1 pushes the point further out than the angle alone would, which matters for
    // a creature a few metres to one side: the angle is small, the danger is not.
    const pan = Math.max(-1, Math.min(1, side * (options.width ?? 1)));

    const trim = ctx.createGain();
    trim.gain.value = level;
    const stereo = ctx.createStereoPanner();
    stereo.pan.value = pan;
    trim.connect(stereo);
    if (options.send === undefined) stereo.connect(bus);
    else this.engine.connectPlaced(stereo, options.send, options.creature);
    // Kept referenced until the sound has finished: a node with no reference can be collected
    // mid-flight, and a placed cue that vanishes is worse than one that never played.
    this.placed.add(stereo);
    window.setTimeout(() => {
      this.placed.delete(stereo);
      try { trim.disconnect(); stereo.disconnect(); } catch { /* already gone */ }
    }, 4000);
    this.playCue(cue, trim);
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

  /** Paper, cloth, a page: a short band of noise with a shape on it. */
  private rustle(out: AudioNode, duration: number, frequency: number, volume: number): void {
    const context = this.engine.context;
    const noise = this.engine.noise(0.5);
    if (!context || !noise) return;
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = frequency;
    filter.Q.value = 0.8;
    const gain = context.createGain();
    const now = context.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + duration * 0.3);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    source.start(now, Math.random() * 0.3, duration + 0.05);
  }

  /** A hinge: a saw bent slowly through a narrow band, which is what a creak is. */
  private creak(out: AudioNode, duration: number, from: number, to: number, volume: number): void {
    const context = this.engine.context;
    if (!context) return;
    const now = context.currentTime;
    const osc = context.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(from, now);
    osc.frequency.linearRampToValueAtTime(to, now + duration);
    const filter = context.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 620;
    filter.Q.value = 5;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + duration * 0.25);
    gain.gain.linearRampToValueAtTime(volume * 0.6, now + duration * 0.7);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  /** A struck bell: two partials, a long decay. The only tuned sound in the game. */
  private bell(out: AudioNode, frequency: number, duration: number, volume: number, delay = 0): void {
    const context = this.engine.context;
    if (!context) return;
    const now = context.currentTime + delay;
    // The partials above 1.5 kHz are what carry: measured at 13.5 m in the full mix, the bell's
    // fundamental sat 2.4 dB above the bed, which is not a bell a player can name. The bed is
    // concentrated low (16 dB louder in 100-400 Hz than in the bell's own band), so the way to
    // make the call carry without making it loud is to put its energy where the building is
    // quiet - a struck bell has those partials anyway, they are just usually the quiet ones.
    for (const [ratio, level] of [[1, 1], [2.01, 0.4], [3.02, 0.34], [4.16, 0.13]] as const) {
      const osc = context.createOscillator();
      osc.type = "sine";
      osc.frequency.value = frequency * ratio;
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume * level, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + duration + 0.05);
    }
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
      // word in the corner, not a standing instruction. The instruction is a button label, not a
      // sentence: «دوس عشان تشغّل الصوت» filled the corner of a 873 px landscape phone with a
      // 14-character hint and read as a banner over the game.
      this.button.textContent = !ready ? "شغّل الصوت" : muted ? "الصوت: مقفول" : "الصوت";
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
