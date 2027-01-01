import { bidiNumber } from "./bidiNumber";
export interface ObjectiveState {
  flashlightFound: boolean;
  utilityKeyFound: boolean;
  powerRestored: boolean;
  gateOpen: boolean;
  generatorFuseFound: boolean;
  /** The main breaker in the control sublevel has been pulled. */
  breakerThrown: boolean;
  substationOnline: boolean;
  escaped: boolean;
  /** He has tried the exit and been told what is behind the lower-store door. */
  yassinRequired: boolean;
  /** The lower-store door is open. */
  yassinOpened: boolean;
}

interface ObjectiveStep {
  id: string;
  title: string;
  /**
   * A step that only exists once the game has told him about it. The exit is gated on Yassin,
   * and a gate the player has no line for is a wall with no handle, so trying the door is what
   * puts this on the list. Until then the list is seven and the counter says seven.
   */
  conditional?: "yassin";
}

const STEPS: ObjectiveStep[] = [
  { id: "flashlight", title: "دوّر على الكشاف" },
  { id: "key", title: "دوّر على مفتاح الخدمة في محطة التمريض" },
  { id: "power", title: "رجّع الدايره. أزرق، أحمر، أخضر" },
  { id: "gate", title: "افتح بوابة الأمن" },
  { id: "fuse", title: "دوّر على فيوز المحطة" },
  { id: "breaker", title: "اسحب القاطع في غرفة التحكم" },
  { id: "substation", title: "شغّل المحطة في غرفة المولّد" },
  { id: "escape", title: "افتح باب الطوارئ" },
  { id: "yassin", title: "افتح باب المخزن التحتي. فيه راجل جواه", conditional: "yassin" }
];

/** Derives the active objective and checklist from authoritative gameplay state. */
export class ObjectiveSystem {
  private readonly activeElement = document.querySelector<HTMLElement>("#objective");
  private readonly progressElement = document.querySelector<HTMLElement>("#objective-progress");
  private readonly victory = document.querySelector<HTMLElement>("#victory");
  private complete = false;
  /** The step the player is being pointed at, or null once the chain is done. */
  private activeStep: ObjectiveStep | null = null;

  get isComplete(): boolean { return this.complete; }

  /**
   * Which step is live, for anything that needs to know where the objective IS and not only what
   * it is called. The wayfinding tape is the first reader: the line and the arrow have to be the
   * same step, or the player is told to find the key while the arrow points at the gate.
   */
  get nextId(): string | null { return this.activeStep?.id ?? null; }

  update(state: ObjectiveState): void {
    const flags: Record<string, boolean> = {
      flashlight: state.flashlightFound,
      key: state.utilityKeyFound,
      power: state.powerRestored,
      gate: state.gateOpen,
      fuse: state.generatorFuseFound,
      breaker: state.breakerThrown,
      substation: state.substationOnline,
      escape: state.escaped,
      yassin: state.yassinOpened
    };
    const steps = STEPS.filter((step) => !step.conditional || (step.conditional === "yassin" && state.yassinRequired));
    const completed = steps.map((step) => flags[step.id] ?? false);
    const done = completed.filter(Boolean).length;
    // A set conditional step is the next thing to do, even though it is appended at the end of the
    // list. The list and the pointer have to agree: a counter that says eight while the active line
    // still points at a step he finished twenty minutes ago is worse than no counter at all.
    const conditionalPending = steps.find((step, index) => Boolean(step.conditional) && !completed[index]);
    const next = conditionalPending ?? steps.find((_, index) => !completed[index]);
    this.activeStep = next ?? null;

    if (this.activeElement) {
      this.activeElement.textContent = next ? next.title.toUpperCase() : "خرجت من المستشفى";
    }
    if (this.progressElement) {
      this.progressElement.textContent = steps.map((step, index) =>
        (completed[index] ? "✓ " : "• ") + step.title
      ).join("\n");
    }

    this.complete = state.escaped;
    if (this.victory) this.victory.hidden = !this.complete;
    const counter = document.querySelector<HTMLElement>("#objective-count");
    if (counter) {
      counter.innerHTML = bidiNumber(done) + " من " + bidiNumber(steps.length);
    }
  }

  destroy(): void {
    if (this.victory) this.victory.hidden = true;
  }
}
