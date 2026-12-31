import type { VoicePlayer } from "./VoicePlayer";

export type CompanionLineId =
  | "meet" | "pry" | "names" | "stalker-first" | "chase" | "calm"
  | "wait" | "follow" | "light" | "leave" | "revived" | "dying" | "stay" | "file" | "yassin";

interface CompanionLine {
  arabic: string;
  english: string;
}

/**
 * Lilian's spoken lines. Egyptian colloquial Arabic, her own register: low and level when
 * it is safe, nothing at all when it is not. No Quran, ever, and no religious formula that
 * belongs to Layl. The audio here is a browser voice, marked as placeholder on screen; the
 * recorded performance replaces this file's speech path only, never the timing or the states.
 */
const LINES: Record<CompanionLineId, CompanionLine> = {
  meet: {
    arabic: "في حد؟ … أنا سامع نفس. لو انت بره، متجيش بسرعة. في حاجة في الممر.",
    english: "Is someone there? I can hear breathing. If you're out there, don't come fast. There's something in the corridor."
  },
  pry: {
    arabic: "استنى… استنى، أنا ورا الباب.",
    english: "Wait… wait, I'm behind the door."
  },
  names: {
    arabic: "أنا ليليان. أنا كنت شغالة هنا… الكهربا. وأنت شكلك تعبان أوي.",
    english: "I'm Lilian. I worked here… electrical. You look like you've had a worse night than me."
  },
  "stalker-first": {
    arabic: "شفت ده؟ … ده مش عيان. العيان مش بيمشي كده.",
    english: "Did you see that? That's not a patient. A patient doesn't walk like that."
  },
  chase: {
    arabic: "اجري يا ليل! متبصش ورا!",
    english: "Run, Layl! Don't look back!"
  },
  calm: {
    arabic: "خلاص يا ليل. أنا معاك. خد نفس، إحنا لسه هنا.",
    english: "It's over, Layl. I'm with you. Breathe, we're still here."
  },
  wait: {
    arabic: "ماشي، هستنى. بس متطولش… أنا مش هستنى كتير تاني.",
    english: "Fine, I'll wait. Just don't take long. I'm not waiting long again."
  },
  follow: {
    arabic: "أنا وراك.",
    english: "I'm behind you."
  },
  light: {
    arabic: "هفضل قدامك… خلي نورك على الممر.",
    english: "I'll take the light… keep your eyes on the corridor."
  },
  leave: {
    arabic: "لو سامعني… متسيبنيش.",
    english: "If you can hear me… don't leave me here."
  },
  revived: {
    arabic: "أنا لسه معاك… بس مش هقدر أجري.",
    english: "I'm still with you. But I can't run."
  },
  dying: {
    arabic: "ليل… خد بالك من نفسك.",
    english: "Layl… look after yourself."
  },
  stay: {
    arabic: "روح إنت. أنا هتصرف.",
    english: "You go on. I'll manage."
  },
  file: {
    arabic: "مكتوب نُقل. مش مكتوب مات… يعني لسه جوه.",
    english: "It says transferred. It doesn't say he died. So he's still inside."
  },
  yassin: {
    arabic: "ياسين… أنا ليليان. افتح يا ياسين.",
    english: "Yassin… it's Lilian. Open the door, Yassin."
  }
};


const VOICE_TAG = "صوت مُولَّد";

/** Line ids that exist as clips in the shared Opus set, under `lilian.<id>`. */
const CLIPPED: ReadonlySet<CompanionLineId> = new Set([
  "meet", "pry", "names", "stalker-first", "chase", "calm",
  "wait", "follow", "light", "leave", "revived", "dying"
]);

/**
 * Subtitle-first companion voice. The subtitle is the source of truth for what she said;
 * speech is best effort and never required for the line to count as spoken.
 */
export class CompanionVoice {
  private readonly lineElement = document.querySelector<HTMLElement>("#companion-line");
  private readonly textElement = document.querySelector<HTMLElement>("#companion-line-text");
  private readonly tagElement = document.querySelector<HTMLElement>("#companion-line-tag");
  private hideTimer = 0;

  /**
   * Her playback goes through the game's single voice bus, so the one mute, the one limiter
   * and the one spatial mix cover her too. No Audio elements of her own, no separate volume.
   */
  constructor(private readonly voice?: VoicePlayer) {
    if (this.tagElement) this.tagElement.textContent = VOICE_TAG;
    if (this.lineElement) this.lineElement.hidden = true;
  }

  /** True while a line is still on screen, so callers can avoid stepping on themselves. */
  get isSpeaking(): boolean {
    return this.hideTimer > 0;
  }

  say(id: CompanionLineId): void {
    const line = LINES[id];
    if (!line) return;
    this.setTag(VOICE_TAG);
    this.show(line);
    // A missing clip is not an error: the subtitle already carries the line.
    if (CLIPPED.has(id)) void this.voice?.play("lilian." + id, { volume: 0.9, duck: false }).catch(() => undefined);
  }

  /** The one wordless sound she makes. It is never processed, pitched or filtered. */
  scream(): void {
    this.setTag(VOICE_TAG);
    if (this.textElement) this.textElement.textContent = "— صرخة —";
    // Nothing goes under her line. The gloss that used to sit here was her English translation,
    // shown in dev and harness builds - and a harness APK is a build that reaches a phone, so
    // English reached a frame that was about to ship. A line with Arabic shows Arabic.
    if (this.lineElement) this.lineElement.hidden = false;
    this.hideTimer = 3;
  }

  /** Subtitles without speech, for states where she is heard but not talking (breath, a shout). */
  whisper(id: CompanionLineId): void {
    const line = LINES[id];
    if (line) {
      this.setTag(VOICE_TAG);
      this.show(line);
    }
  }

  /**
   * Someone else speaking through the same box.
   *
   * Yassin has a face and no recorded performance: his words are subtitles, and the tag is what
   * tells the player that the man on the floor is the one talking. The box is hers, the timer is
   * hers, the words are his.
   */
  sayAs(tag: string, arabic: string): void {
    this.setTag(tag);
    this.show({ arabic, english: "" });
  }

  private setTag(tag: string): void {
    if (!this.tagElement) return;
    this.tagElement.textContent = tag;
    this.tagElement.hidden = false;
  }

  private show(line: CompanionLine): void {
    if (this.textElement) this.textElement.textContent = line.arabic;
    if (this.lineElement) this.lineElement.hidden = false;
    // Rough read time: Arabic at about 11 characters a second, with a floor of 3 s.
    this.hideTimer = Math.max(3, line.arabic.length / 11);
  }

  update(dt: number): void {
    if (this.hideTimer <= 0) return;
    this.hideTimer = Math.max(0, this.hideTimer - dt);
    if (this.hideTimer === 0 && this.lineElement) this.lineElement.hidden = true;
  }

  destroy(): void {
    if (this.lineElement) this.lineElement.hidden = true;
  }
}
