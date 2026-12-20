import * as pc from "playcanvas";

export type PickupId =
  | "flashlight"
  | "utility-key"
  | "battery"
  | "power-blue"
  | "power-red"
  | "power-green"
  | "security-door"
  | "hide-wardrobe"
  | "hide-under-bed";

export type InteractionKind = "pickup" | "interactive";

export interface PickupTarget {
  id: PickupId;
  entity: pc.Entity;
  prompt: string;
  radius: number;
  kind?: InteractionKind;
}

/**
 * Third-person center-ray interaction for pickups and reusable world objects.
 * Pickups are removed after use; interactive objects remain for subsequent steps.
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
      const target = this.currentPickup;
      if ((target.kind ?? "pickup") === "pickup") {
        this.collected.add(target);
        target.entity.destroy();
      }
      this.currentPickup = null;
      this.onPickup(target);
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

    for (const target of this.pickups) {
      if (this.collected.has(target) || !target.entity.enabled) continue;
      const targetPosition = target.entity.getPosition();
      if (targetPosition.distance(playerPosition) > 3.25) continue;

      const toTarget = targetPosition.clone().sub(origin);
      const distanceAlongRay = toTarget.dot(direction);
      if (distanceAlongRay <= 0 || distanceAlongRay > 8 || distanceAlongRay >= bestDistance) {
        continue;
      }

      const closestPoint = origin.clone().add(direction.clone().mulScalar(distanceAlongRay));
      if (targetPosition.distance(closestPoint) <= target.radius) {
        best = target;
        bestDistance = distanceAlongRay;
      }
    }

    return best;
  }

  private refreshPrompt(): void {
    const touch = matchMedia("(pointer: coarse)").matches;
    if (this.promptElement) {
      this.promptElement.hidden = !this.currentPickup;
      this.promptElement.textContent = this.currentPickup
        ? `${this.currentPickup.prompt}  ·  ${touch ? "TAP INTERACT" : "PRESS E"}`
        : "";
    }

    if (this.interactButton) {
      this.interactButton.disabled = !this.currentPickup;
      this.interactButton.textContent = this.currentPickup ? "INTERACT" : "NO TARGET";
    }
  }
}
