import { OPENING_BEAT, STORY_BEATS, type StoryBeat } from "../content/storyBeats";

/** How long a chapter card stays up. Long enough to read a line of Arabic at a walk. */
const CARD_SECONDS = 7.5;

/**
 * The chapter cards: one short beat when the player first walks into each place.
 *
 * It is a transient message, not a HUD block: it sits in its own overlay, takes no
 * pointer input, and never blocks play. A beat cannot gate anything, so a player who
 * ignores every card loses nothing but the line.
 */
export class ChapterSystem {
  private readonly card = document.querySelector<HTMLElement>("#chapter-card");
  private readonly chapterEl = document.querySelector<HTMLElement>("#chapter-card-chapter");
  private readonly titleEl = document.querySelector<HTMLElement>("#chapter-card-title");
  private readonly lineEl = document.querySelector<HTMLElement>("#chapter-card-line");
  private readonly seen = new Set<string>();
  private remaining = 0;
  private openingShown = false;

  /** The chapters the player has met so far, in order. */
  get seenIds(): string[] {
    return [...this.seen];
  }

  /** True once the player has met this chapter, for anything that has to be live before he arrives. */
  hasSeen(id: string): boolean {
    return this.seen.has(id);
  }

  update(dt: number, x: number, z: number): void {
    if (this.remaining > 0) {
      this.remaining -= dt;
      if (this.remaining <= 0) this.hide();
    }

    if (!this.openingShown) {
      this.openingShown = true;
      this.seen.add(OPENING_BEAT.id);
      this.show(OPENING_BEAT);
      return;
    }

    for (const beat of STORY_BEATS) {
      if (this.seen.has(beat.id)) continue;
      if (x < beat.area.minX || x > beat.area.maxX || z < beat.area.minZ || z > beat.area.maxZ) continue;
      this.seen.add(beat.id);
      this.show(beat);
      break;
    }
  }

  destroy(): void {
    this.hide();
  }

  private show(beat: StoryBeat): void {
    if (!this.card) return;
    if (this.chapterEl) this.chapterEl.textContent = beat.chapter > 0 ? `${beat.chapter} / 7` : "";
    if (this.titleEl) this.titleEl.textContent = beat.title;
    if (this.lineEl) this.lineEl.textContent = beat.line;
    this.card.hidden = false;
    this.card.classList.add("is-shown");
    // ONE OF THEM OWNS THE SCREEN. At 480x270 the card's paragraph and the vitals row were drawn
    // through each other, because hiding #intro reflows the grid and lifts the vitals into the
    // card's band. While the card is up the HUD's readings stand down, and they come back with it.
    document.documentElement.dataset.cardShown = "true";
    this.remaining = CARD_SECONDS;
  }

  private hide(): void {
    this.remaining = 0;
    if (!this.card) return;
    this.card.classList.remove("is-shown");
    this.card.hidden = true;
    delete document.documentElement.dataset.cardShown;
  }
}
