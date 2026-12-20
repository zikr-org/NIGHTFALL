import * as pc from "playcanvas";

/** Limited-use defensive flash device. A charge is spent only when the Stalker is stunned. */
export class DefenseSystem {
  private readonly keyboard?: pc.Keyboard;
  private readonly status = document.querySelector<HTMLElement>("#defense-status");
  private readonly button = document.querySelector<HTMLButtonElement>("#defense-action");
  private readonly threat = document.querySelector<HTMLElement>("#threat-warning");
  private chargesRemaining = 0;
  private cooldownRemaining = 0;
  private pendingUse = false;
  private readonly handleUse = (): void => { this.pendingUse = true; };

  constructor(app: pc.Application, private readonly onUse: () => boolean) {
    this.keyboard = app.keyboard ?? undefined;
    this.button?.addEventListener("click", this.handleUse);
    this.refreshHud();
  }

  get charges(): number { return this.chargesRemaining; }

  addCharges(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.chargesRemaining = Math.min(2, this.chargesRemaining + Math.floor(amount));
    this.refreshHud();
  }

  restoreCharges(amount: number): void {
    this.chargesRemaining = Number.isFinite(amount) ? Math.max(0, Math.min(2, Math.floor(amount))) : 0;
    this.refreshHud();
  }

  update(dt: number, disabled = false): void {
    this.cooldownRemaining = Math.max(0, this.cooldownRemaining - dt);
    const pressed = this.keyboard?.wasPressed(pc.KEY_R) ?? false;
    const requested = pressed || this.pendingUse;
    this.pendingUse = false;
    if (requested && !disabled) this.tryUse();
    this.refreshHud();
  }

  destroy(): void {
    this.button?.removeEventListener("click", this.handleUse);
    if (this.status) this.status.textContent = "";
    if (this.button) this.button.disabled = true;
  }

  private tryUse(): void {
    if (this.chargesRemaining <= 0 || this.cooldownRemaining > 0) return;
    if (!this.onUse()) {
      if (this.threat) {
        this.threat.hidden = false;
        this.threat.textContent = "NO STALKER IN RANGE — SAVE THE FLASH BURST";
      }
      return;
    }
    this.chargesRemaining -= 1;
    this.cooldownRemaining = 0.75;
    this.refreshHud();
  }

  private refreshHud(): void {
    if (this.status) this.status.textContent = this.chargesRemaining > 0
      ? "FLASH BURST: " + this.chargesRemaining + " / 2" : "FLASH BURST: EMPTY";
    if (this.button) {
      this.button.disabled = this.chargesRemaining <= 0 || this.cooldownRemaining > 0;
      this.button.textContent = this.chargesRemaining > 0 ? "FLASH (" + this.chargesRemaining + ")" : "NO FLARE";
      this.button.setAttribute("aria-label", "Use defensive flash burst");
    }
  }
}
