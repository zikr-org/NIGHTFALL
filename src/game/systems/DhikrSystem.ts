import type { StalkerState } from "./StalkerAISystem";
import { DHIKR_CYCLE, PLAYER_BARKS, WHISPER_BARKS, type BarkLine, type PlayerBark } from "../content/dhikrLines";

/**
 * Tuning for the automatic muttering. There is no button: his fear drives when he speaks,
 * and speaking is what brings the fear back down. Every effect is small and one-directional,
 * so the system can only ever help him.
 */
export const DHIKR_TUNING = {
  /** Fear at which he starts murmuring on his own, and the level it settles toward. */
  calmThreshold: 0.5,
  calmFloor: 0.22,
  /** Fear moves this fast toward the current target, and this fast back down while murmuring. */
  fearRisePerSecond: 0.8,
  fearFallPerSecond: 0.42,
  calmPerSecond: 0.55,
  /** Silence between two lines, and the longest a single line can hold the channel. */
  gapSeconds: 1.15,
  /**
   * A ceiling only for the fallback estimate: a real performance holds the channel for
   * exactly as long as the clip runs. The longest line in the set is under ten seconds.
   */
  maxLineSeconds: 10.5,
  /** A chase or attack cue fades the voice out: the Quran is never layered under a scare. */
  scareFadeSeconds: 0.35,
  scareSilenceSeconds: 1.4,
  /** Hearing-range multiplier while he is murmuring: quiet, but only by a few percent. */
  noiseWhileMurmuring: 0.92
} as const;

/** Per-trigger cooldowns, so a state he stays in does not repeat itself every second. */
const COOLDOWNS: Record<PlayerBark | "cycle", number> = {
  start: 0,
  "first-sighting": 0,
  hiding: 12,
  hurt: 6,
  found: 4,
  safe: 14,
  "low-health": 26,
  cycle: 0
};

export interface DhikrFrame {
  stalkerState: StalkerState;
  stalkerDistance: number;
  hidden: boolean;
  health: number;
  canAct: boolean;
}

export interface DhikrDeps {
  /**
   * Plays one line in the survivor's own voice, never processed, and resolves to its
   * length in seconds (0 when the clip is unavailable, which falls back to an estimate).
   */
  startVoice: (lineId: string, text: string) => Promise<number>;
  /** Fades the voice out; a trailing off, never a cut. */
  stopVoice: (fadeSeconds: number) => void;
  /**
   * CompanionSystem.fearMultiplier: 0.85 when Lilian is close and talking, 1 when she is
   * quiet or silent, 1.15 when she is absent or dead. Her presence is what makes the
   * corridor survivable, and losing her is what makes the rest of the run harder. The fear
   * model reads her own getter instead of keeping a second opinion about whether she is there.
   */
  fearMultiplier?: () => number;
}

interface QueuedLine {
  /** Id of the generated line; the text is only used for the subtitle and the estimate. */
  id: string;
  text: string;
  kind: PlayerBark | "cycle";
  /** Higher wins when several triggers land at once. */
  priority: number;
  /** A line nobody reached in time is dropped: he does not answer an old scare minutes later. */
  expiresAt: number;
}

/**
 * The survivor's own voice, driven by his state instead of an input.
 *
 * He mutters when the Stalker is near, when he is hiding, when he is hurt, when he reaches
 * safety, and when he picks up something that matters. When the fear stays high he keeps
 * going on his own, cycling a short set of dhikr and Quranic phrases in his own voice. The
 * murmuring pulls his fear down, and a calmer man breathes a little quieter, which is the
 * only mechanical effect: small, automatic, and it never punishes the player.
 *
 * Nothing here can be pressed, aimed or mistimed, so his faith is never a wrong choice.
 */
export class DhikrSystem {
  private readonly subtitle = document.querySelector<HTMLElement>("#voice-line");
  private readonly subtitleText = document.querySelector<HTMLElement>("#voice-text");
  private readonly mode = document.querySelector<HTMLElement>("#voice-mode");
  private readonly fill = document.querySelector<HTMLElement>("#fear-fill");
  private readonly value = document.querySelector<HTMLElement>("#fear-value");
  private readonly track = document.querySelector<HTMLElement>("#fear-track");
  private readonly status = document.querySelector<HTMLElement>("#voice-status");

  private fear = 0.12;
  private speaking = false;
  private lineRemaining = 0;
  private gapRemaining = 0;
  private currentLine = "";
  private currentKind: PlayerBark | "cycle" = "cycle";
  private queue: QueuedLine[] = [];
  private cooldowns = new Map<string, number>();
  private cycleIndex = 0;
  private scareSilenceRemaining = 0;
  private previousState: StalkerState = "dormant";
  private fired = { start: false, "first-sighting": false };
  private spokenCount = 0;
  private clock = 0;
  private lineToken = 0;
  private readonly history: string[] = [];

  constructor(private readonly deps: DhikrDeps) {
    this.refreshHud();
  }

  get fearLevel(): number { return this.fear; }
  get isSpeaking(): boolean { return this.speaking; }
  get currentText(): string { return this.currentLine; }
  /** Hearing-range multiplier handed to the Stalker: only ever quieter while murmuring. */
  /**
   * What the creatures hear from him right now. The recitation drives this through the
   * effects table, so the number is read back at runtime and measured rather than assumed;
   * 0.92 was the old fixed value and it was too small to feel.
   */
  private noiseMultiplier: number | null = null;

  /** Set by whoever is driving the recitation. Null falls back to the old murmuring value. */
  setNoiseMultiplier(value: number | null): void { this.noiseMultiplier = value; }

  get noiseFactor(): number {
    if (this.noiseMultiplier !== null) return this.noiseMultiplier;
    return this.speaking ? DHIKR_TUNING.noiseWhileMurmuring : 1;
  }

  /** A state change the survivor reacts to. Called by the game, never by the player. */
  notify(kind: PlayerBark): void {
    if (kind === "start" || kind === "first-sighting") {
      if (this.fired[kind]) return;
      this.fired[kind] = true;
    }
    const cooldown = this.cooldowns.get(kind) ?? 0;
    if (cooldown > 0) return;
    const lines = PLAYER_BARKS[kind];
    if (!lines || lines.length === 0) return;
    const chosen = lines[Math.floor(Math.random() * lines.length)];
    this.cooldowns.set(kind, COOLDOWNS[kind]);
    const priority = kind === "hurt" ? 3 : kind === "safe" || kind === "first-sighting" ? 2 : 1;
    this.queue.push({ id: chosen.id, text: chosen.text, kind, priority, expiresAt: this.clock + 6 });
    if (this.queue.length > 3) this.queue.sort((a, b) => b.priority - a.priority).splice(3);
  }

  update(dt: number, frame: DhikrFrame): void {
    this.clock += dt;
    this.queue = this.queue.filter((line) => line.expiresAt > this.clock);
    for (const [key, remaining] of this.cooldowns) {
      const next = remaining - dt;
      if (next <= 0) this.cooldowns.delete(key);
      else this.cooldowns.set(key, next);
    }

    this.updateFear(dt, frame);
    this.updateScheduling(dt, frame);
    this.refreshHud();
    this.previousState = frame.stalkerState;
  }

  destroy(): void {
    this.deps.stopVoice(0.1);
    if (this.subtitleText) this.subtitleText.textContent = "";
    if (this.subtitle) this.subtitle.hidden = true;
    if (this.status) this.status.textContent = "";
  }

  /** Snapshot used by the dev build and by the play-test harness. */
  getDebugState(): Record<string, number | string | boolean> {
    return {
      fear: Number(this.fear.toFixed(3)),
      speaking: this.speaking,
      line: this.currentLine,
      lineKind: this.currentKind,
      queued: this.queue.length,
      cycleIndex: this.cycleIndex,
      spokenCount: this.spokenCount,
      noiseFactor: Number(this.noiseFactor.toFixed(3)),
      scareSilence: Number(this.scareSilenceRemaining.toFixed(2)),
      lastLines: this.history.slice(-6).join(" | "),
      stalkerState: this.previousState
    };
  }

  private updateFear(dt: number, frame: DhikrFrame): void {
    const threat = frame.stalkerState === "chase" ? 1
      : frame.stalkerState === "investigate" ? 0.72
      : frame.stalkerState === "search" ? 0.6
      : frame.stalkerState === "stunned" ? 0.4
      : 0.16;
    const proximity = Math.max(0, Math.min(1, 1 - frame.stalkerDistance / 12)) * 0.28;
    const wounds = (1 - Math.max(0, Math.min(100, frame.health)) / 100) * 0.22;
    const hidingCalm = frame.hidden ? -0.12 : 0;
    const companion = this.deps.fearMultiplier?.() ?? 1;
    const scale = Number.isFinite(companion) ? Math.max(0.5, Math.min(1.5, companion)) : 1;
    // Her voice damps everything the corridor is doing to him; losing her sharpens it.
    const target = Math.max(0, Math.min(1, (threat + proximity + wounds + hidingCalm) * scale));

    if (this.speaking) {
      // His own voice is what settles him: fear falls toward the calm floor while he murmurs.
      const rate = this.fear > DHIKR_TUNING.calmFloor ? DHIKR_TUNING.calmPerSecond : 0;
      this.fear = Math.max(DHIKR_TUNING.calmFloor, this.fear - rate * dt);
      // It still cannot fall below what the corridor is doing to him all at once.
      if (target > 0.85) this.fear = Math.max(this.fear, target - 0.25);
    } else {
      const rate = target > this.fear ? DHIKR_TUNING.fearRisePerSecond : DHIKR_TUNING.fearFallPerSecond;
      this.fear += (target - this.fear) * Math.min(1, dt * rate);
    }
    this.fear = Math.max(0, Math.min(1, this.fear));
  }

  private updateScheduling(dt: number, frame: DhikrFrame): void {
    // A chase beginning, or the Stalker being stunned, is a scare: the voice stops for it.
    const scare = (frame.stalkerState === "chase" && this.previousState !== "chase") ||
      (frame.stalkerState === "stunned" && this.previousState !== "stunned");
    if (scare) {
      this.scareSilenceRemaining = DHIKR_TUNING.scareSilenceSeconds;
      if (this.speaking) this.endLine();
    }
    this.scareSilenceRemaining = Math.max(0, this.scareSilenceRemaining - dt);

    if (this.speaking) {
      this.lineRemaining -= dt;
      if (this.lineRemaining <= 0) this.endLine();
      return;
    }

    this.gapRemaining = Math.max(0, this.gapRemaining - dt);
    if (this.gapRemaining > 0) return;
    if (!frame.canAct || this.scareSilenceRemaining > 0) return;

    const next = this.pickLine(frame);
    if (!next) return;
    this.speak(next, frame);
  }

  private pickLine(frame: DhikrFrame): QueuedLine | null {
    if (this.queue.length > 0) {
      const sorted = [...this.queue].sort((a, b) => b.priority - a.priority);
      const chosen = sorted[0];
      this.queue = this.queue.filter((item) => item !== chosen);
      return chosen;
    }

    // Long states: while the fear stays up he keeps going on his own, cycling the short set.
    const wantsCycle = this.fear >= DHIKR_TUNING.calmThreshold && (frame.hidden || frame.stalkerState !== "dormant");
    if (!wantsCycle) return null;

    if (frame.hidden && Math.random() < 0.35) {
      const whisper: BarkLine = WHISPER_BARKS[Math.floor(Math.random() * WHISPER_BARKS.length)];
      return { id: whisper.id, text: whisper.text, kind: "cycle", priority: 0, expiresAt: this.clock + 6 };
    }

    const line = DHIKR_CYCLE[this.cycleIndex % DHIKR_CYCLE.length];
    this.cycleIndex = (this.cycleIndex + 1) % DHIKR_CYCLE.length;
    return { id: line.id, text: line.arabic, kind: "cycle", priority: 0, expiresAt: this.clock + 6 };
  }

  private speak(line: QueuedLine, frame: DhikrFrame): void {
    const words = line.text.split(/\s+/).filter(Boolean).length;
    const estimate = Math.min(DHIKR_TUNING.maxLineSeconds, Math.max(1.6, 1.1 + words * 0.42));
    const seconds = estimate;
    this.speaking = true;
    this.currentLine = line.text;
    this.currentKind = line.kind;
    this.lineRemaining = seconds;
    this.spokenCount += 1;
    this.history.push(line.text);
    if (this.history.length > 24) this.history.shift();
    // The clip's real length takes over as soon as it is known, so the subtitle and the
    // fear system hold for exactly as long as he is speaking.
    const token = ++this.lineToken;
    void this.deps.startVoice(line.id, line.text).then((length) => {
      if (token !== this.lineToken || !this.speaking || length <= 0) return;
      this.lineRemaining = Math.min(DHIKR_TUNING.maxLineSeconds, length + 0.12);
    });
    if (this.subtitleText) this.subtitleText.textContent = line.text;
    if (this.subtitle) this.subtitle.hidden = false;
    if (this.status) this.status.textContent = frame.hidden ? "الصوت: بيهمس (مستخبي)" : "الصوت: بيتمتم";
  }

  private endLine(): void {
    this.speaking = false;
    this.currentLine = "";
    this.gapRemaining = DHIKR_TUNING.gapSeconds;
    this.deps.stopVoice(DHIKR_TUNING.scareFadeSeconds);
    if (this.subtitleText) this.subtitleText.textContent = "";
    if (this.subtitle) this.subtitle.hidden = true;
  }

  private refreshHud(): void {
    const percent = Math.round(this.fear * 100);
    if (this.fill) this.fill.style.width = percent + "%";
    if (this.value) this.value.textContent = String(percent);
    if (this.track) this.track.setAttribute("aria-valuenow", String(percent));
    // A note for whoever reads the code, not a label on the player's screen.
    if (this.mode) this.mode.dataset.voice = "temporary";
    if (this.status && !this.speaking) this.status.textContent = this.fear >= DHIKR_TUNING.calmThreshold ? "الصوت: هيتمتم" : "الصوت: ساكت";
  }
}
