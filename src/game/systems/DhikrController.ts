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
 *    audio path below does not touch the world buses at all. The one thing that does move is the
 *    room tone, which dips under him and comes back: a gain on the ambience, never on the Quran
 *    (RECITATION_ROOM_DUCK).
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
  /**
   * Gain on the way to the master: this clip's own peak held 4 dB under the limiter. A level,
   * never a shape. See RECITATION_ROOM_DUCK for how it was measured.
   */
  gain: number;
}

/**
 * The three recordings, in the order they are used: the two short protective surahs first,
 * because a frightened man reaches for the short ones, and Al-Ikhlas last as the one that
 * always finishes. There is no long clip: see the note under this table for why there is no
 * Al-Baqarah passage and what it would take to add one.
 */
export const RECITATION_CLIPS: RecitationClip[] = [
  { id: "dhikr-falaq", reference: "الفلق ١١٣: ١-٥", text: "قُلْ أَعُوذُ بِرَبِّ الْفَلَقِ", gain: 0.42 },
  { id: "dhikr-nas", reference: "الناس ١١٤: ١-٦", text: "قُلْ أَعُوذُ بِرَبِّ النَّاسِ", gain: 0.42 },
  { id: "dhikr-ikhlas", reference: "الإخلاص ١١٢: ١-٤", text: "قُلْ هُوَ اللَّهُ أَحَدٌ", gain: 0.3 }
];

/**
 * There is no long recitation in the tree, and this note is where that decision lives so nobody
 * invents one.
 *
 * A LONG_RECITATION was declared here for Al-Baqarah 2: 285-286, the passage for the last room,
 * with no recording behind it. Nothing ever selected it: the only selection site is the
 * RECITATION_CLIPS rotation above, so its text could not reach the screen and its id could not
 * reach the speakers. What sat in the tree was a seven-word fragment of scripture displayed
 * nowhere, and a declaration that reads like a feature. Removed on 2026-12-31.
 *
 * If the last room gets it, it arrives the way the other three did: a real CC0 recording (the
 * same Aaqib Azeez set on Wikimedia Commons carries 2: 285-286 at 1 min 41 s), a row in
 * public/audio/dhikr/LICENSES.json with its sha256 and its source page, its own measured gain,
 * and the passage whole. Never trimmed to fit the room, never a synthesised voice.
 */

/**
 * The recitation's mix: one gain per clip, and the room ducked under it. Both are gains on the
 * way to the master. The recordings themselves are never touched.
 *
 * The peak rule. The master limiter's threshold is -6 dBFS, and a limiter acting on a recitation
 * is processing like any filter, so each clip's own peak is held 4 dB under that threshold, at
 * -10 dBFS. The measured peaks are Al-Ikhlas +0.30 dBFS (a single sample), Al-Falaq -2.52 and
 * An-Nas -2.51, so the factors are 0.3, 0.42 and 0.42: after them the peaks are -10.16, -10.05
 * and -10.03 dBFS. Normalising by peak rather than by one factor for all three is why An-Nas is
 * not 2.8 dB quieter than it needs to be; the three land at -26.5, -25.9 and -26.4 dBFS rms.
 *
 * The duck. The recitation has to sit low because the room bed does not go anywhere, so the bed
 * goes somewhere: the ambience bus dips 6.9 dB (0.45) while he recites and comes back over about
 * a second. That is a gain on the room, never on the recitation, and it is the sound of the
 * hospital going quiet around a man who has stopped moving. It buys about 10 dB over the room
 * tone instead of a decibel more on the Quran.
 */
export const RECITATION_ROOM_DUCK = 0.45;
export const RECITATION_ROOM_RESTORE_SECONDS = 1.2;
/**
 * A safety net only: the episode restores the room itself when it ends. This long hold exists so
 * that a crashed episode cannot leave the room ducked forever.
 */
export const RECITATION_ROOM_HOLD_SECONDS = 90;

export interface DhikrControllerDeps {
  /** Current world state, read once a frame. */
  world: () => Omit<RecitationInput, never>;
  /** Applies the three multipliers to the systems that own them. */
  applyEffects: (values: DhikrEffectValues) => void;
  /** Starts a clip on the recitation's own path and resolves to its real length in seconds. */
  startClip: (clip: RecitationClip) => Promise<number>;
  /** Stops it, with a short fade: never a cut. */
  stopClip: (fadeSeconds: number) => void;
  /** Dips the room tone under the recitation and lets it back: a gain on the ambience, not on the Quran. */
  duckRoom: (factor: number, seconds: number) => void;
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
      if (this.clip) {
        this.deps.stopClip(0.35);
        this.deps.duckRoom(1, RECITATION_ROOM_RESTORE_SECONDS);
        this.deps.showText(null);
        this.clip = null;
        this.clipSeconds = 0;
        this.played = 0;
      }
      return;
    }

    if (!this.clip) {
      const chosen = RECITATION_CLIPS[this.next % RECITATION_CLIPS.length];
      this.next += 1;
      this.clip = chosen;
      this.played = 0;
      this.deps.showText({ text: chosen.text, reference: chosen.reference });
      // The room goes quiet under him. The hold is a safety net; the episode restores it itself.
      this.deps.duckRoom(RECITATION_ROOM_DUCK, RECITATION_ROOM_HOLD_SECONDS);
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
      this.deps.duckRoom(1, RECITATION_ROOM_RESTORE_SECONDS);
      this.deps.showText(null);
      this.clip = null;
      this.clipSeconds = 0;
      this.played = 0;
    }
  }

  /** A cutscene, a death or a chapter change: stop now, whatever the machine thinks. */
  forceStop(): void {
    this.machine.stop();
    if (this.clip) {
      this.deps.stopClip(0.2);
      this.deps.duckRoom(1, RECITATION_ROOM_RESTORE_SECONDS);
      this.deps.showText(null);
      this.clip = null;
    }
  }
}
