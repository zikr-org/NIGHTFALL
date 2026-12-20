import * as pc from "playcanvas";

export interface InventoryView {
  hasFlashlight: boolean;
  flashlightCharge: number;
  hasUtilityKey: boolean;
  batteriesCollected: number;
  flashCharges: number;
  health: number;
}

/** Small inventory overlay for the key survival items carried through the hospital. */
export class InventorySystem {
  private readonly keyboard?: pc.Keyboard;
  private readonly panel = document.querySelector<HTMLElement>("#inventory-panel");
  private readonly button = document.querySelector<HTMLButtonElement>("#inventory-action");
  private readonly contents = document.querySelector<HTMLElement>("#inventory-items");
  private open = false;

  private readonly handleToggle = (): void => this.toggle();

  constructor(app: pc.Application, private readonly readInventory: () => InventoryView) {
    this.keyboard = app.keyboard ?? undefined;
    this.button?.addEventListener("click", this.handleToggle);
    this.refresh();
  }

  update(): void {
    if (this.keyboard?.wasPressed(pc.KEY_I)) this.toggle();
    else if (this.open) this.refresh();
  }

  refresh(): void {
    if (!this.contents) return;
    const items = this.readInventory();
    this.contents.textContent = [
      "FLASHLIGHT       " + (items.hasFlashlight ? "CARRIED" : "NOT FOUND"),
      "BATTERY          " + (items.hasFlashlight ? Math.round(items.flashlightCharge) + "%" : "—"),
      "UTILITY KEY      " + (items.hasUtilityKey ? "CARRIED" : "NOT FOUND"),
      "BATTERY CELLS    " + items.batteriesCollected,
      "FLASH BURSTS     " + items.flashCharges,
      "HEALTH           " + items.health + " / 100"
    ].join("\n");
  }

  destroy(): void {
    this.button?.removeEventListener("click", this.handleToggle);
    if (this.panel) this.panel.hidden = true;
  }

  private toggle(): void {
    this.open = !this.open;
    if (this.panel) this.panel.hidden = !this.open;
    if (this.button) {
      this.button.setAttribute("aria-expanded", String(this.open));
      this.button.textContent = this.open ? "CLOSE BAG" : "INVENTORY";
    }
    if (this.open) this.refresh();
  }
}
