import type { VoicePlayer } from "./VoicePlayer";

export type CompanionLineId =
  | "meet" | "pry" | "names" | "stalker-first" | "chase" | "calm"
  | "wait" | "follow" | "light" | "leave" | "revived" | "dying";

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
    arabic: "هشيل النور… خلي عينك على الممر.",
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
  }
};

const CLIP_BASE = "/audio/lilian/";
const PLACEHOLDER_TAG = "GENERATED VOICE";

/**
 * Subtitle-first companion voice. The subtitle is the source of truth for what she said;
 * speech is best effort and never required for the line to count as spoken.
 */
export class CompanionVoice {
  private readonly lineElement = document.querySelector<HTMLElement>("#companion-line");
  private readonly textElement = document.querySelector<HTMLElement>("#companion-line-text");
  private readonly glossElement = document.querySelector<HTMLElement>("#companion-line-gloss");
  private readonly tagElement = document.querySelector<HTMLElement>("#companion-line-tag");
  private hideTimer = 0;
  private lastSpokenAt = 0;
  private readonly clips = new Map<CompanionLineId, HTMLAudioElement>();

  constructor(private readonly voice?: VoicePlayer) {
    if (this.tagElement) this.tagElement.textContent = PLACEHOLDER_TAG;
    if (this.lineElement) this.lineElement.hidden = true;
    // With the shared player her lines go through the game's voice bus, so the one mute and
    // the one limiter cover her too. Without it, the old per-line Audio elements stand in.
    if (this.voice) return;
    for (const id of Object.keys(LINES) as CompanionLineId[]) {
      const audio = new Audio(CLIP_BASE + id + ".wav");
      audio.preload = "auto";
      audio.volume = 0.9;
      this.clips.set(id, audio);
    }
  }

  /** True while a line is still on screen, so callers can avoid stepping on themselves. */
  get isSpeaking(): boolean {
    return this.hideTimer > 0;
  }

  say(id: CompanionLineId): void {
    const line = LINES[id];
    if (!line) return;
    this.show(line);
    this.play(id, line.arabic);
  }

  /** The one wordless sound she makes. It is never processed, pitched or filtered. */
  scream(): void {
    if (this.textElement) this.textElement.textContent = "— صرخة —";
    if (this.glossElement) this.glossElement.textContent = "(a scream, cut short)";
    if (this.lineElement) this.lineElement.hidden = false;
    this.hideTimer = 3;
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }

  /** Subtitles without speech, for states where she is heard but not talking (breath, a shout). */
  whisper(id: CompanionLineId): void {
    const line = LINES[id];
    if (line) this.show(line);
  }

  private show(line: CompanionLine): void {
    if (this.textElement) this.textElement.textContent = line.arabic;
    if (this.glossElement) this.glossElement.textContent = line.english;
    if (this.lineElement) this.lineElement.hidden = false;
    // Rough read time: Arabic at about 11 characters a second, with a floor of 3 s.
    this.hideTimer = Math.max(3, line.arabic.length / 11);
  }

  private play(id: CompanionLineId, fallbackText: string): void {
    const now = performance.now();
    if (now - this.lastSpokenAt < 900) return;
    this.lastSpokenAt = now;

    if (this.voice) {
      // Her clips live in the same table as everyone else's, so one mute covers the game.
      void this.voice.play(`lilian.${id}`, { volume: 0.95 });
      return;
    }

    const audioButton = document.querySelector<HTMLButtonElement>("#audio-action");
    if (audioButton?.getAttribute("aria-pressed") === "false") return;
    const clip = this.clips.get(id);
    if (!clip) {
      this.speak(fallbackText);
      return;
    }
    clip.currentTime = 0;
    void clip.play().catch(() => this.speak(fallbackText));
  }

  private speak(text: string): void {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const audioButton = document.querySelector<HTMLButtonElement>("#audio-action");
    if (audioButton?.getAttribute("aria-pressed") === "false") return;
    const synthesis = window.speechSynthesis;
    const utterance = new SpeechSynthesisUtterance(text);
    const arabicVoice = synthesis.getVoices().find((voice) => voice.lang?.toLowerCase().startsWith("ar"));
    if (arabicVoice) utterance.voice = arabicVoice;
    utterance.lang = arabicVoice?.lang ?? "ar-EG";
    // No pitch shift, no filter, no processing: the same rule as the recorded script.
    utterance.rate = 0.86;
    utterance.pitch = 1;
    utterance.volume = 0.85;
    synthesis.cancel();
    synthesis.speak(utterance);
  }

  update(dt: number): void {
    if (this.hideTimer <= 0) return;
    this.hideTimer = Math.max(0, this.hideTimer - dt);
    if (this.hideTimer === 0 && this.lineElement) this.lineElement.hidden = true;
  }

  destroy(): void {
    for (const clip of this.clips.values()) clip.pause();
    this.clips.clear();
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    if (this.lineElement) this.lineElement.hidden = true;
  }
}
