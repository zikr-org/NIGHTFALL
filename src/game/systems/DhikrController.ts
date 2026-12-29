/**
 * The dhikr, wired: one object that reads the world, decides, applies the effects and plays the
 * recitation. Game.ts only has to construct it and call update().
 *
 * TWO RULES LIVE HERE IN CODE, not in a design note:
 *
 * 1. A RECITATION ENDS WHEN THE PLAYER ENDS IT, NEVER WHEN A CLOCK DOES. The clip's own length
 *    is the episode's length. A timer that cuts a verse in half is the same fault as a
 *    synthesised recitation: the words are the point and half of them are not the words.
 *
 * 2. THE RECITATION IS NEVER PROCESSED. It goes to its own gain straight to the master, with no
 *    room send, no reverb, no pitch and no ducking by any creature. If something in the monster
 *    mix ever wants to sit under it, the recitation wins and the monster moves. This is why the
 *    audio path below does not touch the world buses at all.
 *
 * THE SILENT FALLBACK IS THE DEFAULT. If the recordings are missing - not licensed, not
 * shipped, failed to decode - he recites silently: the text on screen and the breathing, and
 * the same three effects. A silent recitation is honest; a wrong voice is not.
 */
import { DhikrRecitation, type RecitationInput, type RecitationReason } from "./DhikrRecitation";
import { dhikrEffectsFor, type DhikrEffectValues } from "./DhikrEffects";

export interface RecitationClip {
  /** File under public/audio/dhikr, without the extension. */
  id: string;
  /** Surah and ayah range, for the subtitle and the record. */
  reference: string;
  /** First ayah's text, for the subtitle when the audio is missing. */
  text: string;
}

/**
 * The three recordings, in the order they are used: the two short protective surahs first,
 * because a frightened man reaches for the short ones, and Al-Ikhlas last as the one that
 * always finishes. Al-Baqarah 285-286 is the long one for the last room and is chosen by the
 * caller, not by this rotation.
 */
export const RECITATION_CLIPS: RecitationClip[] = [
  { id: "dhikr-falaq", reference: "الفلق ١١٣: ١-٥", text: "قُلْ أَعُوذُ بِرَبِّ الْفَلَقِ" },
  { id: "dhikr-nas", reference: "الناس ١١٤: ١-٦", text: "قُلْ أَعُوذُ بِرَبِّ النَّاسِ" },
  { id: "dhikr-ikhlas", reference: "الإخلاص ١١٢: ١-٤", text: "قُلْ هُوَ اللَّهُ أَحَدٌ" }
];

export const LONG_RECITATION: RecitationClip = {
  id: "dhikr-baqarah",
  reference: "البقرة ٢: ٢٨٥-٢٨٦",
  text: "آمَنَ الرَّسُولُ بِمَا أُنزِلَ إِلَيْهِ مِن رَّبِّهِ"
};

export interface DhikrControllerDeps {
  /** Current world state, read once a frame. */
  world: () => Omit<RecitationInput, never>;
  /** Applies the three multipliers to the systems that own them. */
  applyEffects: (values: DhikrEffectValues) => void;
  /** Starts a clip on the recitation's own path and resolves to its real length in seconds. */
  startClip: (clip: RecitationClip) => Promise<number>;
  /** Stops it, with a short fade: never a cut. */
  stopClip: (fadeSeconds: number) => void;
  /** The subtitle line, or null to clear it. */
  showText: (line: { text: string; reference: string } | null) => void;
}

export class DhikrController {
  private readonly machine = new DhikrRecitation();
  private clip: RecitationClip | null = null;
  private clipSeconds = 0;
  private played = 0;
  private next = 0;

  constructor(private readonly deps: DhikrControllerDeps) {}

  /** The nearest creature as the last frame saw it, for the bookkeeping in Game.ts. */
  nearestDistance: number | null = null;
  /** Exactly what the world said last frame. A probe reads this instead of guessing. */
  lastInput: RecitationInput | null = null;

  get isReciting(): boolean { return this.machine.isReciting; }
  get reason(): RecitationReason | null { return this.machine.reason; }
  /** Everything a measurement or a HUD needs, in one object. */
  getDebugState(): Record<string, number | string | boolean | null> {
    const values = dhikrEffectsFor(this.machine.reason);
    return {
      reciting: this.machine.isReciting,
      reason: this.machine.reason,
      elapsed: +this.machine.elapsed.toFixed(2),
      clip: this.clip?.id ?? null,
      clipSeconds: +this.clipSeconds.toFixed(2),
      noticeScale: values.noticeScale,
      noise: values.noise,
      breathRate: values.breathRate,
      torchSway: values.torchSway
    };
  }

  update(dt: number): void {
    const world = this.deps.world();
    this.lastInput = world;
    this.nearestDistance = world.nearestCreatureDistance;
    this.machine.update(dt, world);
    const values = dhikrEffectsFor(this.machine.reason);
    this.deps.applyEffects(values);

    if (!this.machine.isReciting) {
      if (this.clip) { this.deps.stopClip(0.35); this.deps.showText(null); this.clip = null; this.clipSeconds = 0; this.played = 0; }
      return;
    }

    if (!this.clip) {
      const chosen = RECITATION_CLIPS[this.next % RECITATION_CLIPS.length];
      this.next += 1;
      this.clip = chosen;
      this.played = 0;
      this.deps.showText({ text: chosen.text, reference: chosen.reference });
      this.clipSeconds = 0;
      void this.deps.startClip(chosen).then((seconds) => {
        // The fallback: no recording means no audio, and the episode is then paced by the text
        // rather than by a clip. It is still a recitation, and it is still not a wrong voice.
        this.clipSeconds = seconds > 0 ? seconds : Math.max(8, chosen.text.length * 0.12);
      });
      return;
    }

    this.played += dt;
    // Rule 1: the clip's own length ends the episode, not a cap. Nothing else in this class
    // measures the episode against a clock.
    if (this.clipSeconds > 0 && this.played >= this.clipSeconds) {
      this.machine.stop();
      this.deps.stopClip(0.35);
      this.deps.showText(null);
      this.clip = null;
      this.clipSeconds = 0;
      this.played = 0;
    }
  }

  /** A cutscene, a death or a chapter change: stop now, whatever the machine thinks. */
  forceStop(): void {
    this.machine.stop();
    if (this.clip) { this.deps.stopClip(0.2); this.deps.showText(null); this.clip = null; }
  }
}
