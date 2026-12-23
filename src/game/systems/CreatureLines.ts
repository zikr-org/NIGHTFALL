/**
 * The creatures' own words, on screen.
 *
 * MonsterDirector dispatches `nightfall:monster-notice` and `nightfall:monster-scare` with a line
 * written for that creature, and until this file existed nothing listened. Ten lines were written,
 * dispatched into an empty room and never reached a player: a creature whose only announcement is a
 * synth cue is a noise with a body behind it.
 *
 * The line goes in the alert lane, because it is a threat. That lane is shared - the stalker, the
 * defense system and the security gate all write there and none of them know about each other - so
 * this one yields rather than fights: if somebody else is using the lane when a creature speaks,
 * the creature waits for it to clear. A warning the player has to act on outranks a line about
 * something two rooms away.
 */
export interface CreatureLineDetail {
  id: string;
  name: string;
  line: string;
  at: number;
}

/** How long a waiting line is kept before it is dropped. Dropped is logged, never silent. */
const HOLD_SECONDS = 6;
/** The same creature does not say the same thing twice inside this window. */
const REPEAT_SECONDS = 12;
/** Seconds, from the same clock the HUD fades the lane with. */
type Clock = () => number;

export class CreatureLines {
  private readonly lane = document.querySelector<HTMLElement>("#threat-warning");
  private pending: { text: string; kind: string; at: number } | null = null;
  /** The last line this system put on screen, so the lane can tell its own text from a stranger's. */
  private shown = "";
  private lastText = "";
  private lastAt = Number.NEGATIVE_INFINITY;

  private readonly onNotice = (event: Event): void => this.enqueue(event, "notice");
  private readonly onScare = (event: Event): void => this.enqueue(event, "scare");

  constructor(private readonly now: Clock = () => performance.now() / 1000) {
    window.addEventListener("nightfall:monster-notice", this.onNotice);
    window.addEventListener("nightfall:monster-scare", this.onScare);
  }

  /** Called once a frame, after the HUD has had its say about the lane. */
  update(): void {
    if (!this.pending) return;
    const lane = this.lane;
    if (!lane) return;
    const text = lane.textContent ?? "";
    // Somebody else owns the lane: wait. Their text is not ours to overwrite.
    const strangerSpeaking = !lane.hidden && text.length > 0 && text !== this.shown;
    if (strangerSpeaking) {
      if (this.now() - this.pending.at > HOLD_SECONDS) {
        console.warn(`[creatures] line dropped, the alert lane stayed busy: ${this.pending.text}`);
        this.pending = null;
      }
      return;
    }
    this.shown = this.pending.text;
    this.lastText = this.pending.text;
    this.lastAt = this.now();
    lane.textContent = this.pending.text;
    lane.dataset.creatureLine = this.pending.kind;
    lane.classList.remove("is-fading");
    lane.hidden = false;
    this.pending = null;
  }

  destroy(): void {
    window.removeEventListener("nightfall:monster-notice", this.onNotice);
    window.removeEventListener("nightfall:monster-scare", this.onScare);
    this.pending = null;
  }

  private enqueue(event: Event, kind: string): void {
    const detail = (event as CustomEvent<CreatureLineDetail>).detail;
    const text = (detail?.line ?? "").trim();
    // A creature with no line says nothing rather than saying its name.
    if (text.length === 0) return;
    const now = this.now();
    if (text === this.lastText && now - this.lastAt < REPEAT_SECONDS) return;
    this.pending = { text, kind, at: now };
  }
}
