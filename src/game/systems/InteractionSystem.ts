import * as pc from "playcanvas";
import { BoxCollider, raycastBoxes } from "./Collision";

export type PickupId =
  | "flashlight"
  | "utility-key"
  | "battery"
  | "battery-gate"
  | "battery-generator"
  | "battery-records"
  | "battery-vestibule"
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
 | "linen-door"
 | "records-ledger"
 | "lower-store-door"
  | "generator-fuse"
  | "generator-console"
  | "checkpoint-undercroft"
  | "patient-note"
  | "incident-report"
  | "night-shift-log"
  | "transfer-manifest"
  | "isolation-card"
  | "security-revision"
  | "maintenance-audio"
  | "sluice-note"
  | "shift-roster"
  | "observation-chart"
  | "reception-log"
  | "garage-note"
  | "garage-shutter"
  | "c12-panel"
  | "c12-handset"
  | "yassin-carry"
  | "control-breaker"
  | "ward-door"
  | "isolation-door";

export type InteractionKind = "pickup" | "interactive";
export interface PickupTarget {
  id: PickupId;
  entity: pc.Entity;
  prompt: string;
  radius: number;
  kind?: InteractionKind;
  /**
   * Read on sight rather than on a press.
   *
   * A document pinned to a wall is not a thing you pick up; it is a thing you read because you
   * looked at it. Marking one target auto keeps the delivery different for that one document
   * without changing the flow for the other thirty-seven, which is the whole point of the flag.
   */
  auto?: boolean;
  /**
   * The action has been taken and cannot be taken again.
   *
   * A target that is done stops being a target: no prompt, no button, nothing to press. A prompt
   * that survives its own action is the game telling the player to do something it has already
   * recorded as done, which reads as a broken button rather than as a finished step.
   */
  done?: boolean;
}

/**
 * How far off the view axis a target may sit and still count as "under the reticle", in
 * degrees. A pure screen band made close targets lose to distant ones that happened to
 * project nearer the crosshair, so aim and proximity are scored together below.
 */
const MAX_ANGLE_DEGREES = 60;
/**
 * Degrees of aim error that count the same as one metre of distance when ranking targets.
 *
 * This used to be the other way round - a metre was worth 83 degrees - so proximity decided and
 * aim barely counted. The last door in the game lost to a battery on a shelf two metres away
 * because the battery was nearer, and the ending could not be reached from the corridor at all:
 * nobody had ever played the last thirty seconds. Aim leads now and distance breaks ties, which
 * is what a reticle means. At four degrees a metre, a target dead under the crosshair beats
 * anything within reach that is off-axis by more than about a hand's width of angle.
 */
const DISTANCE_WEIGHT = 4;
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
  private currentPickup: PickupTarget | null = null;
  /**
   * When the last action fired, so one press cannot fire two.
   *
   * update() runs once per fixed step and a frame can contain several steps, so a press seen by
   * wasPressed() in the first step was still true in the next one and the handler ran twice: on the
   * breaker that produced a prompt telling the player to pull it and a band telling him it was
   * already pulled, in the same frame. 200 ms is longer than any press a hand makes and shorter than
   * any deliberate second press.
   */
  private lastActionAt = 0;
  private pendingInteraction = false;
  private readonly handleInteract = (): void => { this.pendingInteraction = true; };

  constructor(
    app: pc.Application,
    private readonly camera: pc.Entity,
    private actor: pc.Entity,
    private readonly pickups: PickupTarget[],
    private readonly onPickup: (pickup: PickupTarget) => void,
    private readonly colliders: BoxCollider[] = []
  ) {
    this.keyboard = app.keyboard ?? undefined;
    this.interactButton?.addEventListener("click", this.handleInteract);
    this.refreshPrompt();
  }

  /** Interactions follow whoever is being controlled. */
  setActor(entity: pc.Entity): void {
    this.actor = entity;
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
    const now = performance.now();
    const pressed = (this.keyboard?.wasPressed(pc.KEY_E) ?? false) && now - this.lastActionAt > 200;
    // A target marked auto is read the moment it is under the reticle and in reach - no press.
    const shouldInteract = pressed || this.pendingInteraction || Boolean(this.currentPickup?.auto);
    this.pendingInteraction = false;
    if (shouldInteract && this.currentPickup) {
      this.lastActionAt = now;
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

    const origin = this.camera.getPosition();
    const forward = this.camera.forward.clone().normalize();
    const playerPosition = this.actor.getPosition();
    const playerAlong = playerPosition.clone().sub(origin).dot(forward);
    let best: PickupTarget | null = null;
    let bestScore = Number.POSITIVE_INFINITY;

    for (const target of this.pickups) {
      if (this.collected.has(target) || target.done || !target.entity.enabled) continue;

      const targetPosition = target.entity.getPosition();
      const playerDistance = targetPosition.distance(playerPosition);
      if (playerDistance > REACH) continue;

      const toTarget = targetPosition.clone().sub(origin);
      const distance = toTarget.length();
      if (distance < 0.05) continue;
      const direction = toTarget.clone().mulScalar(1 / distance);
      if (direction.dot(forward) <= 0) continue;
      // Ignore anything behind the player: the camera sits behind, so a switch you have
      // already walked past would otherwise project near the reticle.
      if (toTarget.dot(forward) < playerAlong - FRONT_MARGIN) continue;

      // Rank by "how well aimed, then how close": the reticle is the player's intent, and a
      // pickup lying near his feet must not outrank the thing he is looking at.
      const alignment = Math.min(1, Math.max(-1, direction.dot(forward)));
      const angleDegrees = Math.acos(alignment) * (180 / Math.PI);
      if (angleDegrees > MAX_ANGLE_DEGREES) continue;
      const score = angleDegrees + playerDistance * DISTANCE_WEIGHT;
      if (score >= bestScore) continue;

      // Nothing solid may sit between the camera and the target - except the target itself. A
      // door leaf, a wardrobe, the gate: each one carries its own collider on its own position,
      // so the first thing the ray meets is the thing it is aimed at. This used to shorten the
      // ray by the margin instead, which only protected targets further than 0.6 m from the
      // camera and left every target inside that distance refusing itself. The last door in the
      // game was one of those, and it is why nobody had ever opened it.
      const blocker = raycastBoxes(origin, direction, distance, this.colliders);
      if (blocker !== null && distance - blocker > OCCLUSION_MARGIN) continue;

      best = target;
      bestScore = score;
    }

    return best;
  }

  private refreshPrompt(): void {
    const touch = matchMedia("(pointer: coarse)").matches;
    if (this.promptElement) {
      this.promptElement.hidden = !this.currentPickup;
      this.promptElement.textContent = this.currentPickup
        ? this.currentPickup.prompt + "  ·  " + (touch ? "المس استخدم" : "دوس E")
        : "";
    }
    if (this.interactButton) {
      this.interactButton.disabled = !this.currentPickup;
      this.interactButton.textContent = "استخدم";
    }
  }
}
