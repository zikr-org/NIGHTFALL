import * as pc from "playcanvas";
import { BoxCollider, raycastBoxes } from "./Collision";

export type PickupId =
  | "flashlight"
  | "utility-key"
  | "battery"
  | "flare"
  | "medkit"
  | "checkpoint-start"
  | "checkpoint-security"
  | "checkpoint-service"
  | "hospital-exit"
  | "power-blue"
  | "power-red"
  | "power-green"
  | "security-door"
  | "hide-wardrobe"
  | "hide-under-bed"
  | "generator-fuse"
  | "generator-console"
  | "checkpoint-undercroft"
  | "patient-note"
  | "incident-report";

export type InteractionKind = "pickup" | "interactive";
export interface PickupTarget {
  id: PickupId;
  entity: pc.Entity;
  prompt: string;
  radius: number;
  kind?: InteractionKind;
}

/**
 * How far from the centre of the screen a target may project and still count as
 * "under the reticle", as a fraction of screen height. The third-person camera keeps the
 * player on the reticle, so the band covers the interaction area around and just below it.
 */
const RETICLE_BAND = 0.25;
/** How far a target may be from the player and still be reachable. */
const REACH = 3.25;
/** A target must sit at least this far in front of the player, not between camera and player. */
const FRONT_MARGIN = 0.6;
/** Ignore blockers this close to the target, so a target's own collider cannot hide it. */
const OCCLUSION_MARGIN = 0.6;

/** Third-person reticle interaction for pickups and reusable world objects. */
export class InteractionSystem {
  private readonly keyboard?: pc.Keyboard;
  private readonly promptElement = document.querySelector<HTMLElement>("#interaction-prompt");
  private readonly interactButton = document.querySelector<HTMLButtonElement>("#interact-action");
  private readonly collected = new Set<PickupTarget>();
  private readonly device: pc.GraphicsDevice;
  private readonly screen = new pc.Vec3();
  private currentPickup: PickupTarget | null = null;
  private pendingInteraction = false;
  private readonly handleInteract = (): void => { this.pendingInteraction = true; };

  constructor(
    app: pc.Application,
    private readonly camera: pc.Entity,
    private readonly player: pc.Entity,
    private readonly pickups: PickupTarget[],
    private readonly onPickup: (pickup: PickupTarget) => void,
    private readonly colliders: BoxCollider[] = []
  ) {
    this.device = app.graphicsDevice;
    this.keyboard = app.keyboard ?? undefined;
    this.interactButton?.addEventListener("click", this.handleInteract);
    this.refreshPrompt();
  }

  getCollectedPickupIds(): string[] {
    return [...new Set([...this.collected].map((target) => target.id))];
  }

  restoreCollectedPickupIds(ids: readonly string[]): void {
    const restored = new Set(ids);
    for (const target of this.pickups) {
      if ((target.kind ?? "pickup") === "pickup" && restored.has(target.id)) {
        this.collected.add(target);
        target.entity.destroy();
      }
    }
    this.currentPickup = null;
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
    if (this.promptElement) { this.promptElement.hidden = true; this.promptElement.textContent = ""; }
  }

  private findTarget(): PickupTarget | null {
    const cameraComponent = this.camera.camera;
    if (!cameraComponent) return null;

    const width = this.device.width;
    const height = this.device.height;
    const centreX = width * 0.5;
    const centreY = height * 0.5;
    const band = height * RETICLE_BAND;
    const origin = this.camera.getPosition();
    const forward = this.camera.forward.clone().normalize();
    const playerPosition = this.player.getPosition();
    const playerAlong = playerPosition.clone().sub(origin).dot(forward);
    let best: PickupTarget | null = null;
    let bestOffset = Number.POSITIVE_INFINITY;

    for (const target of this.pickups) {
      if (this.collected.has(target) || !target.entity.enabled) continue;

      const targetPosition = target.entity.getPosition();
      if (targetPosition.distance(playerPosition) > REACH) continue;

      const toTarget = targetPosition.clone().sub(origin);
      const distance = toTarget.length();
      if (distance < 0.05) continue;
      const direction = toTarget.clone().mulScalar(1 / distance);
      if (direction.dot(forward) <= 0) continue;
      // Ignore anything behind the player: the camera sits behind, so a switch you have
      // already walked past would otherwise project near the reticle.
      if (toTarget.dot(forward) < playerAlong - FRONT_MARGIN) continue;

      cameraComponent.worldToScreen(targetPosition, this.screen, width, height);
      const offset = Math.hypot(this.screen.x - centreX, this.screen.y - centreY);
      if (offset > band || offset >= bestOffset) continue;

      // Nothing solid may sit between the camera and the target. The margin keeps a target's
      // own collider (the gate leaf, a wardrobe) from occluding itself.
      const blocker = raycastBoxes(origin, direction, distance - OCCLUSION_MARGIN, this.colliders);
      if (blocker !== null) continue;

      best = target;
      bestOffset = offset;
    }

    return best;
  }

  private refreshPrompt(): void {
    const touch = matchMedia("(pointer: coarse)").matches;
    if (this.promptElement) {
      this.promptElement.hidden = !this.currentPickup;
      this.promptElement.textContent = this.currentPickup
        ? this.currentPickup.prompt + "  ·  " + (touch ? "TAP INTERACT" : "PRESS E")
        : "";
    }
    if (this.interactButton) {
      this.interactButton.disabled = !this.currentPickup;
      this.interactButton.textContent = this.currentPickup ? "INTERACT" : "NO TARGET";
    }
  }
}
