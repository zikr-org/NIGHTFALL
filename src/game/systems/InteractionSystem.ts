import * as pc from "playcanvas";

export type PickupId = "flashlight" | "utility-key" | "battery";

export interface PickupTarget {
  id: PickupId;
  entity: pc.Entity;
  prompt: string;
  /** Radius around the camera ray that makes the pickup targetable. */
  radius: number;
}

/**
 * Lightweight third-person interaction targeting.
 * It selects the closest pickup intersected by the camera's center ray and
 * accepts either E on keyboard or the on-screen interaction button.
 */
export class InteractionSystem {
  private readonly keyboard?: pc.Keyboard;
  private readonly promptElement = document.querySelector<HTMLElement>("#interaction-prompt");
  private readonly interactButton = document.querySelector<HTMLButtonElement>("#interact-action");
  private readonly collected = new Set<PickupTarget>();

  private currentPickup: PickupTarget | null = null;
  private pendingInteraction = false;

  private readonly handleInteract = (): void => {
    this.pendingInteraction = true;
  };

  constructor(
    app: pc.Application,
    private readonly camera: pc.Entity,
    private readonly player: pc.Entity,
    private readonly pickups: PickupTarget[],
    private readonly onPickup: (pickup: PickupTarget) => void
  ) {
    this.keyboard = app.keyboard ?? undefined;
    this.interactButton?.addEventListener("click", this.handleInteract);
    this.refreshPrompt();
  }

  update(): void {
    this.currentPickup = this.findTarget();
    this.refreshPrompt();

    const pressed = this.keyboard?.wasPressed(pc.KEY_E) ?? false;
    const shouldInteract = pressed || this.pendingInteraction;
    this.pendingInteraction = false;

    if (shouldInteract && this.currentPickup) {
      const pickup = this.currentPickup;
      this.collected.add(pickup);
      this.currentPickup = null;
      pickup.entity.destroy();
      this.onPickup(pickup);
      this.refreshPrompt();
    }
  }

  destroy(): void {
    this.interactButton?.removeEventListener("click", this.handleInteract);
    if (this.promptElement) {
      this.promptElement.hidden = true;
      this.promptElement.textContent = "";
    }
  }

  private findTarget(): PickupTarget | null {
    const origin = this.camera.getPosition();
    const playerPosition = this.player.getPosition();
    const direction = this.camera.forward.clone().normalize();
    let best: PickupTarget | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;

    for (const pickup of this.pickups) {
      if (this.collected.has(pickup) || !pickup.entity.enabled) continue;

      const targetPosition = pickup.entity.getPosition();
      if (targetPosition.distance(playerPosition) > 3.25) continue;
      const toTarget = targetPosition.clone().sub(origin);
      const distanceAlongRay = toTarget.dot(direction);

      if (distanceAlongRay <= 0 || distanceAlongRay > 8 || distanceAlongRay >= bestDistance) {
        continue;
      }

      const closestPoint = origin.clone().add(direction.clone().mulScalar(distanceAlongRay));
      const distanceFromRay = targetPosition.distance(closestPoint);

      if (distanceFromRay <= pickup.radius) {
        best = pickup;
        bestDistance = distanceAlongRay;
      }
    }

    return best;
  }

  private refreshPrompt(): void {
    if (this.promptElement) {
      this.promptElement.hidden = !this.currentPickup;
      this.promptElement.textContent = this.currentPickup
        ? `${this.currentPickup.prompt}  ·  ${matchMedia("(pointer: coarse)").matches ? "TAP INTERACT" : "PRESS E"}`
        : "";
    }

    if (this.interactButton) {
      this.interactButton.disabled = !this.currentPickup;
      this.interactButton.textContent = this.currentPickup ? "INTERACT" : "NO TARGET";
    }
  }
}
