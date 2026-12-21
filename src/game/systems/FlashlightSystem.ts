import * as pc from "playcanvas";

/**
 * A camera-mounted spotlight with a finite battery.
 * The light component's native beam points along local -Y, so it is rotated
 * 90 degrees around X to align with the camera's local -Z view direction.
 */
export class FlashlightSystem {
  private readonly keyboard?: pc.Keyboard;
  private readonly beam: pc.Entity;
  private readonly statusElement = document.querySelector<HTMLElement>("#flashlight-status");
  private readonly toggleButton = document.querySelector<HTMLButtonElement>("#flashlight-action");

  private owned = false;
  private active = false;
  private suppressed = false;
  private charge = 0;
  private lastStatus = "";

  private readonly handleToggle = (): void => {
    this.toggle();
    this.refreshHud();
  };

  constructor(app: pc.Application, camera: pc.Entity) {
    this.keyboard = app.keyboard ?? undefined;

    this.beam = new pc.Entity("PlayerFlashlightBeam");
    this.beam.addComponent("light", {
      type: "spot",
      color: new pc.Color(0.82, 0.9, 1),
      intensity: 4.2,
      range: 22,
      innerConeAngle: 13,
      outerConeAngle: 25,
      castShadows: false
    });
    this.beam.setLocalPosition(0, -0.08, -0.18);
    this.beam.setLocalEulerAngles(90, 0, 0);
    camera.addChild(this.beam);
    this.beam.enabled = false;

    this.toggleButton?.addEventListener("click", this.handleToggle);
    this.refreshHud();
  }

  get hasFlashlight(): boolean {
    return this.owned;
  }

  get isOn(): boolean {
    return this.active;
  }

  get batteryPercent(): number {
    return Math.ceil(this.charge);
  }

  /** Grants the flashlight once and initializes its first battery charge. */
  acquire(): boolean {
    if (this.owned) return false;

    this.owned = true;
    this.charge = 72;
    this.refreshHud();
    return true;
  }

  /** Restores flashlight ownership and charge from a checkpoint without turning it on. */
  restoreState(owned: boolean, charge: number): void {
    this.owned = owned;
    this.charge = owned && Number.isFinite(charge) ? Math.max(0, Math.min(100, charge)) : 0;
    this.active = false;
    this.beam.enabled = false;
    this.refreshHud();
  }

  /** Adds battery charge after clamping to the 100% capacity. */
  addCharge(amount: number): void {
    if (!this.owned || !Number.isFinite(amount) || amount <= 0) return;

    this.charge = Math.min(100, this.charge + amount);
    this.refreshHud();
  }

  setSuppressed(suppressed: boolean): void {
    this.suppressed = suppressed;
    if (suppressed) {
      this.active = false;
      this.beam.enabled = false;
    }
    this.refreshHud();
  }

  toggle(): void {
    if (this.suppressed) return;
    if (!this.owned || this.charge <= 0) {
      this.active = false;
      this.beam.enabled = false;
      this.refreshHud();
      return;
    }

    this.active = !this.active;
    this.beam.enabled = this.active;
    this.refreshHud();
  }

  update(dt: number): void {
    if (this.keyboard?.wasPressed(pc.KEY_F)) {
      this.toggle();
    }

    if (this.active) {
      // A full battery lasts roughly four minutes of continuous use.
      this.charge = Math.max(0, this.charge - dt * 0.25);
      if (this.charge === 0) {
        this.active = false;
        this.beam.enabled = false;
      }
    }

    this.refreshHud();
  }

  destroy(): void {
    this.toggleButton?.removeEventListener("click", this.handleToggle);
    this.beam.destroy();
  }

  private refreshHud(): void {
    const label = !this.owned
      ? "الكشاف: لسه ملقيتهوش"
      : `الكشاف: ${this.active ? "شغال" : "مقفول"} · البطارية ${Math.ceil(this.charge)}%`;

    if (label !== this.lastStatus && this.statusElement) {
      this.statusElement.textContent = label;
      this.lastStatus = label;
    }

    if (this.toggleButton) {
      this.toggleButton.disabled = !this.owned || this.charge <= 0 || this.suppressed;
      this.toggleButton.textContent = this.active ? "اقفل الكشاف" : "شغّل الكشاف";
      this.toggleButton.setAttribute("aria-pressed", String(this.active));
    }
  }
}
