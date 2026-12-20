export interface ObjectiveState {
  flashlightFound: boolean;
  utilityKeyFound: boolean;
  powerRestored: boolean;
  gateOpen: boolean;
  generatorFuseFound: boolean;
  substationOnline: boolean;
  escaped: boolean;
}

interface ObjectiveStep {
  id: string;
  title: string;
}

const STEPS: ObjectiveStep[] = [
  { id: "flashlight", title: "Find the flashlight" },
  { id: "key", title: "Search the nurses' station for the utility key" },
  { id: "power", title: "Restore power — BLUE, RED, GREEN" },
  { id: "gate", title: "Open the security gate" },
  { id: "fuse", title: "Find the substation fuse" },
  { id: "substation", title: "Restore power in the generator room" },
  { id: "escape", title: "Activate the emergency exit" }
];

/** Derives the active objective and checklist from authoritative gameplay state. */
export class ObjectiveSystem {
  private readonly activeElement = document.querySelector<HTMLElement>("#objective");
  private readonly progressElement = document.querySelector<HTMLElement>("#objective-progress");
  private readonly victory = document.querySelector<HTMLElement>("#victory");
  private complete = false;

  get isComplete(): boolean { return this.complete; }

  update(state: ObjectiveState): void {
    const completed = [
      state.flashlightFound,
      state.utilityKeyFound,
      state.powerRestored,
      state.gateOpen,
      state.generatorFuseFound,
      state.substationOnline,
      state.escaped
    ];
    const done = completed.filter(Boolean).length;
    const next = STEPS.find((_, index) => !completed[index]);

    if (this.activeElement) {
      this.activeElement.textContent = next ? "OBJECTIVE: " + next.title.toUpperCase() : "OBJECTIVE: HOSPITAL ESCAPED";
    }
    if (this.progressElement) {
      this.progressElement.textContent = STEPS.map((step, index) =>
        (completed[index] ? "[✓] " : "[ ] ") + step.title
      ).join("\n");
    }

    this.complete = state.escaped;
    if (this.victory) this.victory.hidden = !this.complete;
    const counter = document.querySelector<HTMLElement>("#objective-count");
    if (counter) counter.textContent = "OBJECTIVES: " + done + " / " + STEPS.length;
  }

  destroy(): void {
    if (this.victory) this.victory.hidden = true;
  }
}
