import * as pc from "playcanvas";
import { resolveMovement, type BoxCollider } from "./Collision";
import type { PickupId } from "./InteractionSystem";

export type PowerSwitchId = "power-blue" | "power-red" | "power-green";

const ROUTING_SEQUENCE: PowerSwitchId[] = ["power-blue", "power-red", "power-green"];
const SWITCH_ORDER: PowerSwitchId[] = ["power-blue", "power-red", "power-green"];

/**
 * Controls the hospital's security gate, a three-step circuit puzzle, and the
 * first scripted Stalker pursuit. The enemy is deliberately non-lethal in this
 * sprint: this is a chase prototype, not the final damage/combat system.
 */
export class SecurityPuzzleSystem {
  private readonly statusElement = document.querySelector<HTMLElement>("#puzzle-status");
  private readonly threatElement = document.querySelector<HTMLElement>("#threat-warning");
  private sequenceIndex = 0;
  private openingDoor = false;
  private _doorOpen = false;
  private _powerRestored = false;
  private announcedApproach = false;
  private announcedClose = false;

  constructor(
    private readonly player: pc.Entity,
    private readonly door: pc.Entity,
    private readonly doorCollider: BoxCollider,
    private readonly colliders: BoxCollider[],
    private readonly stalker: pc.Entity,
    private readonly switches: Record<PowerSwitchId, pc.Entity>,
    private readonly onStateChanged: () => void
  ) {
    this.stalker.enabled = false;
    this.setStatus("SECURITY CIRCUIT OFFLINE");
  }

  get powerRestored(): boolean {
    return this._powerRestored;
  }

  get doorOpen(): boolean {
    return this._doorOpen;
  }

  interact(id: PickupId, hasUtilityKey: boolean): void {
    if (id === "security-door") {
      this.tryOpenDoor(hasUtilityKey);
      return;
    }

    if (!this.isPowerSwitch(id)) return;
    if (!hasUtilityKey) {
      this.setStatus("ACCESS DENIED — FIND THE UTILITY KEY FIRST");
      return;
    }

    if (this._powerRestored) {
      this.setStatus("POWER CIRCUIT STABLE");
      return;
    }

    const expected = ROUTING_SEQUENCE[this.sequenceIndex];
    if (id !== expected) {
      this.sequenceIndex = 0;
      this.resetSwitchVisuals();
      this.setStatus("CIRCUIT ERROR — ROUTE BLUE, RED, GREEN");
      if (id === ROUTING_SEQUENCE[0]) {
        this.sequenceIndex = 1;
        this.setSwitchVisual(id, true);
      }
      return;
    }

    this.sequenceIndex += 1;
    this.setSwitchVisual(id, true);

    if (this.sequenceIndex === ROUTING_SEQUENCE.length) {
      this._powerRestored = true;
      this.setStatus("POWER RESTORED — SECURITY GATE ONLINE");
      this.onStateChanged();
    } else {
      this.setStatus(`CIRCUIT ${this.sequenceIndex}/3 — CONTINUE THE ROUTE`);
    }
  }

  update(dt: number): void {
    if (this.openingDoor && !this._doorOpen) {
      const position = this.door.getPosition().clone();
      position.y = Math.min(3.8, position.y + dt * 2.4);
      this.door.setPosition(position);

      // Remove the leaf collider only when its bottom edge has cleared the player.
      if (position.y >= 3.05) {
        const colliderIndex = this.colliders.indexOf(this.doorCollider);
        if (colliderIndex >= 0) this.colliders.splice(colliderIndex, 1);
        this._doorOpen = true;
        this.openingDoor = false;
        this.stalker.enabled = true;
        this.setThreat("A SHAPE MOVES BEYOND THE GATE — RUN!");
        this.setStatus("GATE OPEN — SOMETHING IS COMING");
        this.onStateChanged();
      }
    }

    if (this._doorOpen && this.stalker.enabled) {
      this.updateStalker(dt);
    }
  }

  destroy(): void {
    if (this.statusElement) {
      this.statusElement.textContent = "";
    }
    if (this.threatElement) {
      this.threatElement.hidden = true;
      this.threatElement.textContent = "";
    }
  }

  private tryOpenDoor(hasUtilityKey: boolean): void {
    if (this._doorOpen || this.openingDoor) {
      this.setStatus("SECURITY GATE IS OPEN");
      return;
    }

    if (!hasUtilityKey) {
      this.setStatus("ACCESS DENIED — UTILITY KEY REQUIRED");
      return;
    }

    if (!this._powerRestored) {
      this.setStatus("POWER OFF — SOLVE THE CIRCUIT PANEL");
      return;
    }

    this.openingDoor = true;
    this.setStatus("ACCESS GRANTED — GATE OPENING");
    this.setThreat("THE LOCK RELEASES WITH A HEAVY CLUNK…");
  }

  private updateStalker(dt: number): void {
    const enemyPosition = this.stalker.getPosition().clone();
    const playerPosition = this.player.getPosition();
    const direction = new pc.Vec3(
      playerPosition.x - enemyPosition.x,
      0,
      playerPosition.z - enemyPosition.z
    );
    const distance = direction.length();

    if (distance > 1.25) {
      direction.normalize().mulScalar(3.55 * dt);
      resolveMovement(
        enemyPosition,
        direction,
        0.32,
        enemyPosition.y - 0.9,
        enemyPosition.y + 0.9,
        this.colliders
      );
      this.stalker.setPosition(enemyPosition);
      this.stalker.lookAt(playerPosition.x, enemyPosition.y, playerPosition.z);
    }

    if (distance < 6 && !this.announcedApproach) {
      this.announcedApproach = true;
      this.setThreat("THE STALKER IS CLOSE — KEEP MOVING!");
    }
    if (distance < 2.6 && !this.announcedClose) {
      this.announcedClose = true;
      this.setThreat("IT'S RIGHT BEHIND YOU — RUN!");
    }
  }

  private isPowerSwitch(id: PickupId): id is PowerSwitchId {
    return SWITCH_ORDER.includes(id as PowerSwitchId);
  }

  private setSwitchVisual(id: PowerSwitchId, active: boolean): void {
    const entity = this.switches[id];
    const scale = active ? 1.28 : 1;
    entity.setLocalScale(0.2 * scale, 0.2 * scale, 0.12 * scale);
  }

  private resetSwitchVisuals(): void {
    for (const id of SWITCH_ORDER) this.setSwitchVisual(id, false);
  }

  private setStatus(message: string): void {
    if (this.statusElement) this.statusElement.textContent = message;
  }

  private setThreat(message: string): void {
    if (!this.threatElement) return;
    this.threatElement.hidden = false;
    this.threatElement.textContent = message;
  }
}
