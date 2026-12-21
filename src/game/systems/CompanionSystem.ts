import * as pc from "playcanvas";
import { resolveMovement, raycastBoxes, type BoxCollider } from "./Collision";
import type { StalkerState } from "./StalkerAISystem";
import { CompanionRigAnimator, type CompanionRig } from "./CompanionRig";
import type { CompanionVoice } from "./CompanionVoice";

export type CompanionOrder = "follow" | "wait" | "guide";
export type CompanionState = "trapped" | "following" | "waiting" | "guiding";
export type SilenceGrade = "talking" | "quiet" | "silent";

export interface CompanionSenses {
  stalkerState: StalkerState;
  stalkerPosition: pc.Vec3;
  playerHidden: boolean;
  playerMoving: boolean;
}

export interface CompanionHooks {
  onCue: (cue: "footstep" | "metal") => void;
  onRescued: () => void;
}

const WALK_SPEED = 1.75;
const CATCH_UP_SPEED = 3.1;
const KEEP_DISTANCE = 1.7;
const TELEPORT_DISTANCE = 11;
const SILENT_RADIUS = 6;
const QUIET_RADIUS = 14;

/**
 * Lilian, after the rescue. She follows, waits or guides, she goes quiet in three grades
 * as the Stalker closes, and she says what the design's script gives her. She cannot run:
 * every speed here is a walk, which is the whole point of her.
 */
export class CompanionSystem {
  private state: CompanionState = "trapped";
  private grade: SilenceGrade = "talking";
  private readonly animator = new CompanionRigAnimator();
  private footstepRemaining = 0;
  private readonly panel = document.querySelector<HTMLElement>("#companion-panel");
  private readonly stateLabel = document.querySelector<HTMLElement>("#companion-state");
  private readonly waitDistanceTime = { elapsed: 0 };
  private metLinePlayed = false;
  private leaveLinePlayed = false;
  private seenStalker = false;
  private previousStalkerState: StalkerState = "dormant";
  private moving = false;

  constructor(
    private readonly entity: pc.Entity,
    private readonly rig: CompanionRig,
    private readonly player: pc.Entity,
    private readonly colliders: BoxCollider[],
    private readonly voice: CompanionVoice,
    private readonly hooks: CompanionHooks
  ) {
    this.refreshPanel();
  }

  get isPresent(): boolean {
    return this.state !== "trapped";
  }

  get silenceGrade(): SilenceGrade {
    return this.grade;
  }

  /** Feeds the fear system: her voice damps it, her absence sharpens it. */
  get fearMultiplier(): number {
    if (!this.isPresent) return 1.15;
    if (this.grade !== "talking") return 1;
    return this.entity.getPosition().distance(this.player.getPosition()) < 5 ? 0.85 : 1;
  }

  /** The player pried the door open. */
  rescue(): void {
    if (this.state !== "trapped") return;
    this.state = "following";
    this.voice.say("names");
    this.hooks.onRescued();
    this.refreshPanel();
  }

  setOrder(order: CompanionOrder): void {
    if (!this.isPresent) return;
    this.state = order === "follow" ? "following" : order === "wait" ? "waiting" : "guiding";
    this.voice.say(order === "wait" ? "wait" : order === "guide" ? "light" : "follow");
    this.refreshPanel();
  }

  update(dt: number, senses: CompanionSenses): void {
    this.grade = this.computeGrade(senses);
    this.reactToStalker(senses);

    if (this.state === "trapped") {
      this.updateTrapped(dt);
      this.animator.update(dt, this.rig, false, 0, false);
      return;
    }

    const distance = this.entity.getPosition().distance(this.player.getPosition());
    // While the Stalker is on top of them she freezes: no footsteps, no voice, nothing to hear.
    const frozen = this.grade === "silent" && distance < 12;

    if (this.state === "waiting") {
      this.moving = false;
      this.faceTarget(this.player.getPosition());
      this.waitDistanceTime.elapsed = distance > 13 ? this.waitDistanceTime.elapsed + dt : 0;
      // She will not be left again: after twenty seconds out of earshot she comes looking.
      if (this.waitDistanceTime.elapsed > 20) {
        this.state = "following";
        this.refreshPanel();
      }
    } else if (!frozen) {
      const target = this.state === "guiding" ? this.guideTarget() : this.followTarget();
      const speed = distance > 4 ? CATCH_UP_SPEED : this.grade === "quiet" ? WALK_SPEED * 0.55 : WALK_SPEED;
      this.moving = this.moveToward(target, dt, speed);
    } else {
      this.moving = false;
    }

    if (this.moving) {
      this.footstepRemaining -= dt;
      if (this.footstepRemaining <= 0 && this.grade !== "silent") {
        this.hooks.onCue("footstep");
        // The hitch: her right step lands softer, so the cadence is 0.62 then 0.74.
        this.footstepRemaining = Math.random() < 0.5 ? 0.62 : 0.74;
      }
    } else {
      this.footstepRemaining = 0;
    }

    const speedRatio = this.state === "guiding" ? 0.6 : Math.min(1, distance / 6);
    this.animator.update(dt, this.rig, this.moving, speedRatio, frozen);
    this.refreshPanel();
  }

  private computeGrade(senses: CompanionSenses): SilenceGrade {
    const distance = this.entity.getPosition().distance(senses.stalkerPosition);
    if (senses.stalkerState === "chase" || distance < SILENT_RADIUS) return "silent";
    if ((senses.stalkerState === "investigate" || senses.stalkerState === "search") && distance < QUIET_RADIUS) {
      return "quiet";
    }
    return "talking";
  }

  private reactToStalker(senses: CompanionSenses): void {
    const previous = this.previousStalkerState;
    this.previousStalkerState = senses.stalkerState;
    if (!this.isPresent) return;

    const stalkerDistance = this.entity.getPosition().distance(senses.stalkerPosition);
    if (!this.seenStalker && senses.stalkerState !== "dormant" && stalkerDistance < 18) {
      this.seenStalker = true;
      this.voice.say("stalker-first");
      return;
    }
    if (senses.stalkerState === "chase" && previous !== "chase") {
      this.voice.say("chase");
      return;
    }
    if (previous === "chase" && (senses.stalkerState === "search" || senses.stalkerState === "patrol")) {
      this.voice.say("calm");
    }
  }

  private updateTrapped(dt: number): void {
    const distance = this.entity.getPosition().distance(this.player.getPosition());
    if (!this.metLinePlayed && distance < 7) {
      this.metLinePlayed = true;
      this.voice.say("meet");
    }
    if (this.metLinePlayed && !this.leaveLinePlayed && distance > 11) {
      this.leaveLinePlayed = true;
      this.voice.say("leave");
    }
    this.faceTarget(this.player.getPosition());
    void dt;
  }

  private followTarget(): pc.Vec3 {
    const position = this.player.getPosition();
    const forward = this.player.forward;
    const right = this.player.right;
    return new pc.Vec3(
      position.x - forward.x * KEEP_DISTANCE - right.x * 0.55,
      position.y,
      position.z - forward.z * KEEP_DISTANCE - right.z * 0.55
    );
  }

  private guideTarget(): pc.Vec3 {
    const position = this.player.getPosition();
    const forward = this.player.forward;
    return new pc.Vec3(position.x + forward.x * 2.6, position.y, position.z + forward.z * 2.6);
  }

  private moveToward(target: pc.Vec3, dt: number, speed: number): boolean {
    const position = this.entity.getPosition().clone();
    const distance = position.distance(target);
    if (distance > TELEPORT_DISTANCE) {
      // She catches up through a doorway the direct steering cannot solve, rather than being lost.
      const spawn = this.followTarget();
      this.entity.setPosition(spawn.x, position.y, spawn.z);
      return false;
    }
    if (distance < 0.35) return false;

    const direction = target.clone().sub(position);
    direction.y = 0;
    direction.normalize().mulScalar(Math.min(speed * dt, distance));
    resolveMovement(position, direction, 0.28, position.y - 0.75, position.y + 0.75, this.colliders);
    this.entity.setPosition(position);
    this.entity.lookAt(target.x, position.y, target.z);
    return true;
  }

  private faceTarget(target: pc.Vec3): void {
    const position = this.entity.getPosition();
    if (position.distance(target) < 0.2) return;
    this.entity.lookAt(target.x, position.y, target.z);
  }

  /** True when she has a clear line to the player, used to decide whether she can follow. */
  canSeePlayer(): boolean {
    const origin = this.entity.getPosition().clone();
    origin.y += 0.6;
    const target = this.player.getPosition().clone();
    target.y += 0.7;
    const direction = target.clone().sub(origin);
    const distance = direction.length();
    if (distance < 0.001) return true;
    direction.normalize();
    return raycastBoxes(origin, direction, distance, this.colliders) === null;
  }

  private refreshPanel(): void {
    if (this.panel) this.panel.hidden = !this.isPresent;
    if (!this.stateLabel) return;
    const labels: Record<CompanionState, string> = {
      trapped: "TRAPPED BEHIND THE DOOR",
      following: "FOLLOWING",
      waiting: "WAITING",
      guiding: "GUIDING"
    };
    this.stateLabel.textContent = this.grade === "silent" && this.isPresent ? "SILENT" : labels[this.state];
  }

  destroy(): void {
    if (this.panel) this.panel.hidden = true;
  }
}
