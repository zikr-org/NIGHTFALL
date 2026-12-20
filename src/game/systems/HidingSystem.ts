import * as pc from "playcanvas";
import type { PickupId, PickupTarget } from "./InteractionSystem";
import { FlashlightSystem } from "./FlashlightSystem";

export type HidingSpotId = "hide-wardrobe" | "hide-under-bed";

/**
 * Hides the player inside a designated graybox spot.
 * The player's visual entity is disabled while hidden, but its transform remains
 * available to the camera and AI so the Stalker can search the last known position.
 */
export class HidingSystem {
  private readonly keyboard?: pc.Keyboard;
  private readonly status = document.querySelector<HTMLElement>("#hide-status");
  private readonly hideButton = document.querySelector<HTMLButtonElement>("#hide-action");
  private hidden = false;
  private currentSpot: PickupTarget | null = null;

  private readonly handleExit = (): void => {
    this.exit();
  };

  constructor(
    app: pc.Application,
    private readonly player: pc.Entity,
    private readonly flashlight: FlashlightSystem,
    private readonly onChanged: () => void
  ) {
    this.keyboard = app.keyboard ?? undefined;
    this.hideButton?.addEventListener("click", this.handleExit);
    this.refreshHud();
  }

  get isHidden(): boolean {
    return this.hidden;
  }

  toggle(target: PickupTarget): boolean {
    if (this.hidden) {
      this.exit();
      return true;
    }

    if (target.id !== "hide-wardrobe" && target.id !== "hide-under-bed") return false;
    if (target.entity.getPosition().distance(this.player.getPosition()) > 3.25) return false;

    const anchor = target.entity.getPosition();
    this.player.setPosition(anchor.x, 0.9, anchor.z);
    this.hidden = true;
    this.currentSpot = target;
    this.player.enabled = false;
    this.flashlight.setSuppressed(true);
    this.refreshHud();
    this.onChanged();
    return true;
  }

  update(): void {
    if (this.hidden && this.keyboard?.wasPressed(pc.KEY_Q)) {
      this.exit();
    }
  }

  destroy(): void {
    this.hideButton?.removeEventListener("click", this.handleExit);
    this.player.enabled = true;
    this.flashlight.setSuppressed(false);
    if (this.status) this.status.textContent = "";
  }

  private exit(): void {
    if (!this.hidden) return;

    const anchor = this.currentSpot?.entity.getPosition();
    if (anchor) {
      // Step out toward the corridor side of both hiding props.
      const exitX = anchor.x < 0 ? anchor.x + 0.72 : anchor.x - 0.72;
      this.player.setPosition(exitX, 0.9, anchor.z + 0.15);
    }

    this.hidden = false;
    this.currentSpot = null;
    this.player.enabled = true;
    this.flashlight.setSuppressed(false);
    this.refreshHud();
    this.onChanged();
  }

  private refreshHud(): void {
    if (this.status) {
      this.status.textContent = this.hidden
        ? `HIDDEN — ${this.currentSpot?.id === "hide-wardrobe" ? "WARDROBE" : "UNDER BED"} · PRESS Q TO EXIT`
        : "HIDE: FIND A WARDROBE OR BED";
    }

    if (this.hideButton) {
      this.hideButton.hidden = !this.hidden;
      this.hideButton.disabled = !this.hidden;
      this.hideButton.textContent = "EXIT HIDING";
    }
  }
}
