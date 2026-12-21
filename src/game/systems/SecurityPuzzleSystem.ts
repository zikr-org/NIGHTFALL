import type * as pc from "playcanvas";
import type { BoxCollider } from "./Collision";
import type { PickupId } from "./InteractionSystem";

export type PowerSwitchId = "power-blue" | "power-red" | "power-green";

const ROUTING_SEQUENCE: PowerSwitchId[] = ["power-blue", "power-red", "power-green"];
const SWITCH_ORDER: PowerSwitchId[] = ["power-blue", "power-red", "power-green"];

/** Controls the three-step power-routing puzzle and the sliding security gate. */
export class SecurityPuzzleSystem {
  private readonly statusElement = document.querySelector<HTMLElement>("#puzzle-status");
  private readonly threatElement = document.querySelector<HTMLElement>("#threat-warning");
  private sequenceIndex = 0;
  private openingDoor = false;
  private _doorOpen = false;
  private _powerRestored = false;

  constructor(
    private readonly door: pc.Entity,
    private readonly doorCollider: BoxCollider,
    private readonly colliders: BoxCollider[],
    private readonly switches: Record<PowerSwitchId, pc.Entity>,
    private readonly onGateOpened: () => void,
    private readonly onStateChanged: () => void
  ) {
    this.setStatus("دايرة الأمن مقفولة");
  }

  get powerRestored(): boolean {
    return this._powerRestored;
  }

  get doorOpen(): boolean {
    return this._doorOpen;
  }

  /** Rehydrates solved puzzle/gate state from a saved checkpoint. */
  restoreProgress(powerRestored: boolean, doorOpen: boolean): void {
    this.sequenceIndex = powerRestored || doorOpen ? ROUTING_SEQUENCE.length : 0;
    this._powerRestored = powerRestored || doorOpen;
    this._doorOpen = doorOpen;
    this.openingDoor = false;
    for (const id of SWITCH_ORDER) this.setSwitchVisual(id, this._powerRestored);
    if (doorOpen) {
      const position = this.door.getPosition().clone();
      position.y = 3.8;
      this.door.setPosition(position);
      const colliderIndex = this.colliders.indexOf(this.doorCollider);
      if (colliderIndex >= 0) this.colliders.splice(colliderIndex, 1);
      this.setStatus("رجعت للحفظ — البوابة مفتوحة");
      this.onGateOpened();
    } else if (this._powerRestored) {
      this.setStatus("رجعت للحفظ — الكهربا شغالة");
    } else {
      this.setStatus("دايرة الأمن مقفولة");
    }
    this.onStateChanged();
  }

  interact(id: PickupId, hasUtilityKey: boolean): void {
    if (id === "security-door") {
      this.tryOpenDoor(hasUtilityKey);
      return;
    }

    if (!this.isPowerSwitch(id)) return;
    if (!hasUtilityKey) {
      this.setStatus("ممنوع — دوّر على مفتاح الخدمة الأول");
      return;
    }

    if (this._powerRestored) {
      this.setStatus("الدايرة تمام");
      return;
    }

    const expected = ROUTING_SEQUENCE[this.sequenceIndex];
    if (id !== expected) {
      this.sequenceIndex = 0;
      this.resetSwitchVisuals();
      this.setStatus("غلط — الترتيب أزرق، أحمر، أخضر");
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
      this.setStatus("الكهربا رجعت — بوابة الأمن شغالة");
      this.onStateChanged();
    } else {
      this.setStatus(`CIRCUIT ${this.sequenceIndex}/3 — CONTINUE THE ROUTE`);
    }
  }

  update(dt: number): void {
    if (!this.openingDoor || this._doorOpen) return;

    const position = this.door.getPosition().clone();
    position.y = Math.min(3.8, position.y + dt * 2.4);
    this.door.setPosition(position);

    // Remove the leaf collider only when the door has visually cleared the passage.
    if (position.y >= 3.05) {
      const colliderIndex = this.colliders.indexOf(this.doorCollider);
      if (colliderIndex >= 0) this.colliders.splice(colliderIndex, 1);
      this._doorOpen = true;
      this.openingDoor = false;
      this.setThreat("A SHAPE MOVES BEYOND THE GATE — RUN!");
      this.setStatus("البوابة اتفتحت — في حاجة جاية");
      this.onGateOpened();
      this.onStateChanged();
    }
  }

  destroy(): void {
    if (this.statusElement) this.statusElement.textContent = "";
    if (this.threatElement) {
      this.threatElement.hidden = true;
      this.threatElement.textContent = "";
    }
  }

  private tryOpenDoor(hasUtilityKey: boolean): void {
    if (this._doorOpen || this.openingDoor) {
      this.setStatus("بوابة الأمن مفتوحة");
      return;
    }

    if (!hasUtilityKey) {
      this.setStatus("ممنوع — محتاج مفتاح الخدمة");
      return;
    }

    if (!this._powerRestored) {
      this.setStatus("الكهربا مقفولة — حِل لوحة الدايره");
      return;
    }

    this.openingDoor = true;
    this.setStatus("تمام — البوابة بتفتح");
    this.setThreat("THE LOCK RELEASES WITH A HEAVY CLUNK…");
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
