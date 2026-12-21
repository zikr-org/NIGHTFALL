import * as pc from "playcanvas";
import { resolveMovement, raycastBoxes, type BoxCollider } from "./Collision";

export type StalkerState = "dormant" | "patrol" | "investigate" | "chase" | "search" | "stunned";
export interface StalkerAwareness {
  playerHidden: boolean;
  playerRunning: boolean;
  flashlightOn: boolean;
  /**
   * Hearing-range multiplier from the player's own noise (0.18 while whispering dhikr,
   * up to ~1.25 when panic makes him breathe hard). Defaults to 1 for older callers.
   */
  playerNoise?: number;
  /** Lilian holding her breath: sound stops finding her, sight does not. */
  breathHeld?: boolean;
}
export type StalkerAudioEvent = "chase" | "investigate" | "search" | "stunned" | "attack-windup" | "attack";

/** Patrol, investigation, chase, search and short defensive-stun states for the first enemy. */
export class StalkerAISystem {
  private state: StalkerState = "dormant";
  private readonly status = document.querySelector<HTMLElement>("#enemy-state");
  private readonly threat = document.querySelector<HTMLElement>("#threat-warning");
  private readonly lastKnown = new pc.Vec3(0, 0.95, -15.8);
  private readonly waypoints = [
    new pc.Vec3(0, 0.95, -20.7), new pc.Vec3(1.05, 0.95, -18.3),
    new pc.Vec3(-0.9, 0.95, -18.7), new pc.Vec3(0, 0.95, -25.5),
    new pc.Vec3(1.2, 0.95, -31.2), new pc.Vec3(-0.8, 0.95, -35.2),
    new pc.Vec3(1.1, 0.95, -42.3), new pc.Vec3(0, 0.95, -45.1)
  ];
  private waypointIndex = 0;
  private searchRemaining = 0;
  private lostSightRemaining = 0;
  private attackCooldownRemaining = 0;
  private attackWindupRemaining = 0;
  private stunnedRemaining = 0;
  private started = false;
  private animationTime = 0;

  constructor(
    private readonly player: pc.Entity,
    private readonly stalker: pc.Entity,
    private readonly colliders: BoxCollider[],
    private readonly onAttack: (damage: number) => void,
    private readonly onAudioEvent: (event: StalkerAudioEvent) => void = () => undefined
  ) {
    this.stalker.enabled = false;
    this.refreshState();
  }

  get currentState(): StalkerState { return this.state; }

  start(): void {
    if (this.started) return;
    this.started = true;
    this.stalker.enabled = true;
    this.setState("patrol");
    this.setThreat("خطوات ورا البوابة");
  }

  /**
   * Something loud happened here. The Stalker walks to it and searches, without needing
   * to have seen or heard the player first. Used when the linen store door is forced.
   */
  disturb(position: pc.Vec3): void {
    if (!this.started || this.state === "dormant" || this.state === "stunned") return;
    this.lastKnown.copy(position);
    this.lostSightRemaining = 0;
    this.attackWindupRemaining = 0;
    if (this.state !== "chase") {
      this.setState("investigate");
      this.setThreat("SOMETHING MOVED IN THE UNDERCROFT");
    }
  }

  /** The flash only affects a nearby Stalker with an unobstructed line of sight. */
  stunFrom(sourcePosition: pc.Vec3): boolean {
    if (!this.started || this.state === "dormant" || this.state === "stunned") return false;
    const origin = sourcePosition.clone();
    origin.y += 0.75;
    const target = this.stalker.getPosition().clone();
    target.y += 0.62;
    const direction = target.clone().sub(origin);
    const distance = direction.length();
    if (distance > 7.5 || distance < 0.001) return false;
    direction.normalize();
    if (raycastBoxes(origin, direction, distance, this.colliders) !== null) return false;

    this.stunnedRemaining = 3;
    this.attackWindupRemaining = 0;
    this.lostSightRemaining = 0;
    this.stalker.setLocalScale(0.9, 0.58, 0.9);
    const crouchedPosition = this.stalker.getPosition().clone();
    crouchedPosition.y = 0.45;
    this.stalker.setPosition(crouchedPosition);
    this.setState("stunned");
    this.setThreat("وميض! الوحش اتصد — اتحرك!");
    return true;
  }

  update(dt: number, awareness: StalkerAwareness): void {
    if (!this.started || this.state === "dormant") return;
    this.attackCooldownRemaining = Math.max(0, this.attackCooldownRemaining - dt);

    if (this.state === "stunned") {
      this.animateStunned(dt);
      this.stunnedRemaining = Math.max(0, this.stunnedRemaining - dt);
      if (this.stunnedRemaining <= 0) {
        this.stalker.setLocalScale(0.9, 1.1, 0.9);
        const recoveredPosition = this.stalker.getPosition().clone();
        recoveredPosition.y = 0.95;
        this.stalker.setPosition(recoveredPosition);
        this.searchRemaining = 2.6;
        this.setState("search");
        this.setThreat("الوحش بيلخبط — استغل المسافة");
      }
      return;
    }

    if (awareness.playerHidden) {
      if (this.state === "chase" || this.state === "investigate") {
        this.searchRemaining = 5.5;
        this.lostSightRemaining = 0;
        this.attackWindupRemaining = 0;
        this.setState("search");
        this.setThreat("الوحش بيفتّش — استخبى");
      }
      this.updateSearch(dt);
      return;
    }

    const enemyPosition = this.stalker.getPosition();
    const playerPosition = this.player.getPosition();
    const distance = enemyPosition.distance(playerPosition);
    const noise = Number.isFinite(awareness.playerNoise) ? Math.max(0.05, awareness.playerNoise as number) : 1;
    const canSee = distance <= (awareness.flashlightOn ? 15 : 9.5) && this.hasLineOfSight();
    const hearingRange = (awareness.playerRunning ? 13 : awareness.flashlightOn ? 5.5 : 0) * noise;
    // Holding her breath is the one thing she can do that Layl cannot: sound stops mattering,
    // sight does not. It is not hiding: standing in the open with a held breath is still fatal.
    const canHear = !awareness.breathHeld && hearingRange > 0 && distance <= hearingRange;

    if (canSee) {
      this.lastKnown.copy(playerPosition);
      this.lostSightRemaining = 0;
      if (this.state !== "chase") {
        this.setState("chase");
        this.setThreat("الوحش شافك — اجري!");
      }
    } else if (canHear) {
      this.lastKnown.copy(playerPosition);
      this.lostSightRemaining = 0;
      if (this.state !== "chase" && this.state !== "investigate") {
        this.setState("investigate");
        this.setThreat("الوحش سمعك — بيدوّر");
      }
    }

    if (this.state === "chase") {
      if (!canSee && !canHear) this.lostSightRemaining += dt;
      this.moveToward(this.lastKnown, 3.7, dt);
      const attackDistance = this.stalker.getPosition().distance(this.player.getPosition());
      const hasAttackLineOfSight = this.hasLineOfSight();
      if (attackDistance <= 1.6 && hasAttackLineOfSight) {
        if (this.attackWindupRemaining > 0) {
          this.attackWindupRemaining = Math.max(0, this.attackWindupRemaining - dt);
          // Re-check visibility at impact; a player who reaches cover during wind-up must not be hit.
          if (this.attackWindupRemaining <= 0 && attackDistance <= 1.85 && this.hasLineOfSight()) {
            this.onAudioEvent("attack");
            this.onAttack(18);
            this.attackCooldownRemaining = 1.8;
            this.setThreat("الوحش ضرب — ابعد!");
          }
        } else if (this.attackCooldownRemaining <= 0) {
          this.attackWindupRemaining = 0.55;
          this.onAudioEvent("attack-windup");
          this.setThreat("الوحش بيرفع إيده — ابعد!");
        }
      } else {
        // Cancel a stale wind-up as soon as cover or distance breaks the attack.
        this.attackWindupRemaining = 0;
      }
      if (this.lostSightRemaining > 3.2) {
        this.searchRemaining = 5;
        this.attackWindupRemaining = 0;
        this.setState("search");
        this.setThreat("ضيّعته… بس لسه قريب");
      }
      return;
    }

    if (this.state === "investigate") {
      this.moveToward(this.lastKnown, 3.1, dt);
      if (this.stalker.getPosition().distance(this.lastKnown) < 1.1) {
        this.searchRemaining = 3.5;
        this.setState("search");
      }
      return;
    }
    if (this.state === "search") { this.updateSearch(dt); return; }
    this.updatePatrol(dt);
  }

  destroy(): void {
    if (this.status) this.status.textContent = "";
    if (this.threat) { this.threat.hidden = true; this.threat.textContent = ""; }
  }

  private updatePatrol(dt: number): void {
    const target = this.waypoints[this.waypointIndex];
    this.moveToward(target, 1.7, dt);
    if (this.stalker.getPosition().distance(target) < 0.65) {
      this.waypointIndex = (this.waypointIndex + 1) % this.waypoints.length;
    }
  }

  private updateSearch(dt: number): void {
    if (this.searchRemaining > 0) {
      this.searchRemaining = Math.max(0, this.searchRemaining - dt);
      this.animationTime += dt * 1.4;
      const sweep = this.lastKnown.clone();
      sweep.x += Math.sin(this.animationTime) * 1.05;
      sweep.z += Math.cos(this.animationTime * 0.8) * 0.9;
      this.moveToward(sweep, 2.1, dt);
    } else {
      this.setState("patrol");
      this.setThreat("الوحش رجع يلف");
    }
  }

  private moveToward(target: pc.Vec3, speed: number, dt: number): void {
    const position = this.stalker.getPosition().clone();
    const direction = target.clone().sub(position);
    direction.y = 0;
    const distance = direction.length();
    if (distance < 0.08) return;
    direction.normalize().mulScalar(Math.min(speed * dt, distance));
    resolveMovement(position, direction, 0.32, position.y - 0.9, position.y + 0.9, this.colliders);
    this.stalker.setPosition(position);
    this.stalker.lookAt(target.x, position.y, target.z);
    this.animateStride(dt, speed);
  }

  /** Procedural body motion keeps the graybox enemy readable without an external rig. */
  private animateStride(dt: number, speed: number): void {
    if (document.documentElement.dataset.reducedMotion === "true") return;
    this.animationTime += dt * (speed > 3 ? 9.5 : 4.2);
    const position = this.stalker.getPosition().clone();
    position.y = 0.95 + Math.abs(Math.sin(this.animationTime)) * (speed > 3 ? 0.085 : 0.035);
    this.stalker.setPosition(position);
    const angles = this.stalker.getEulerAngles().clone();
    this.stalker.setEulerAngles(angles.x, angles.y, Math.sin(this.animationTime * 0.5) * (speed > 3 ? 5 : 2));
  }

  private animateStunned(dt: number): void {
    if (document.documentElement.dataset.reducedMotion === "true") return;
    this.animationTime += dt * 3;
    const angles = this.stalker.getEulerAngles().clone();
    this.stalker.setEulerAngles(angles.x, angles.y, Math.sin(this.animationTime) * 2.5);
  }

  private hasLineOfSight(): boolean {
    const origin = this.stalker.getPosition().clone();
    origin.y += 0.62;
    const target = this.player.getPosition().clone();
    target.y += 0.75;
    const direction = target.clone().sub(origin);
    const distance = direction.length();
    if (distance < 0.001) return true;
    direction.normalize();
    return raycastBoxes(origin, direction, distance, this.colliders) === null;
  }

  private setState(state: StalkerState): void {
    if (this.state === state) return;
    this.state = state;
    this.refreshState();
    if (state === "chase" || state === "investigate" || state === "search" || state === "stunned") {
      this.onAudioEvent(state);
    }
  }

  private refreshState(): void {
    if (!this.status) return;
    const labels: Record<StalkerState, string> = {
      dormant: "الوحش: ساكن", patrol: "الوحش: بيلف", investigate: "الوحش: بيدوّر",
      chase: "الوحش: بيجري وراك", search: "الوحش: بيفتّش", stunned: "الوحش: مصدوم"
    };
    this.status.textContent = labels[this.state];
  }

  private setThreat(message: string): void {
    if (!this.threat) return;
    this.threat.hidden = false;
    this.threat.textContent = message;
  }
}
