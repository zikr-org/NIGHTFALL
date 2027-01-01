import * as pc from "playcanvas";
import { resolveMovement, raycastBoxes, type BoxCollider } from "./Collision";
import type { StalkerState } from "./StalkerAISystem";
import { CompanionRigAnimator, type CompanionRig } from "./CompanionRig";
import type { CompanionVoice } from "./CompanionVoice";
import { GAME_CONFIG } from "../config";

export type CompanionOrder = "follow" | "wait" | "guide";
export type CompanionState = "trapped" | "following" | "waiting" | "guiding" | "downed" | "dead";
export type SilenceGrade = "talking" | "quiet" | "silent";

export interface CompanionSenses {
  stalkerState: StalkerState;
  stalkerPosition: pc.Vec3;
  playerHidden: boolean;
  playerMoving: boolean;
}

export interface CompanionHooks {
  onCue: (cue: "footstep" | "metal" | "damage") => void;
  onRescued: () => void;
  onDeath: () => void;
}

/**
 * Her hips sit this far above the floor she is standing on.
 *
 * It used to be a world height: revive() wrote 0.78 and layDown() wrote 0.28 straight into the
 * position, which is the ground floor's hip height and nothing else. In the undercroft, where the
 * floor is 3.2 m lower, that pinned her four metres over the player's head - measured in a run at
 * (7.84, 0.78, -33.33) while the player stood at y -2.3 in the records room. Everything that
 * places her now asks the floor, not the world.
 */
const HIP_HEIGHT = 0.78;
const PRONE_HEIGHT = 0.28;
const DOWN_WINDOW = 12;
const REVIVE_RADIUS = 1.6;
const REVIVE_TIME = 2.5;
const CATCH_RADIUS = 1.35;

const WALK_SPEED = 1.75;
const CATCH_UP_SPEED = 3.1;
const KEEP_DISTANCE = 1.7;
// She teleports when she is further than this. It has to sit UNDER the exit's wait distance
// (Game.ts:800, which refuses the exit while she is 10 m or more away), because between the two
// numbers there was a band where the door would not open and she would not snap: a player standing
// at the exit with the store already found had neither the exit nor the insist-and-leave branch,
// and would read that as a soft-lock. 9.5 m closes the band; the exit's branch order is untouched.
const TELEPORT_DISTANCE = 9.5;
const SILENT_RADIUS = 6;
const QUIET_RADIUS = 14;

/**
 * Lilian, after the rescue. She follows, waits or guides, she goes quiet in three grades
 * as the Stalker closes, and she says what the design's script gives her. She cannot run:
 * every speed here is a walk, which is the whole point of her.
 */
export class CompanionSystem {
  private state: CompanionState = "trapped";
  /**
   * Whether the player has actually met her — that is, pried the linen store door open.
   *
   * Kept apart from `isDead` on purpose. The walk-away death kills a companion the player never
   * met, which is the point of it, so "dead" cannot stand in for "known". The ending body is
   * chosen by this flag, and it is the only thing that decides whether the game may tell him he
   * left someone behind.
   */
  private met = false;
  private grade: SilenceGrade = "talking";
  private readonly animator = new CompanionRigAnimator();
  private footstepRemaining = 0;
  private readonly panel = document.querySelector<HTMLElement>("#companion-panel");
  private readonly hud = document.querySelector<HTMLElement>("#hud");
  private readonly stateLabel = document.querySelector<HTMLElement>("#companion-state");
  private readonly waitDistanceTime = { elapsed: 0 };
  private metLinePlayed = false;
  private leaveLinePlayed = false;
  private seenStalker = false;
  private previousStalkerState: StalkerState = "dormant";
  private moving = false;
  private downRemaining = 0;
  private reviveProgress = 0;
  private downs = 0;
  private playerControlled = false;
  private externalMoving = false;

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
    return this.state !== "trapped" && this.state !== "dead";
  }

  get isDead(): boolean {
    return this.state === "dead";
  }

  /** True once he has opened the door and seen her. Restored from the save, never inferred. */
  get hasMet(): boolean {
    return this.met;
  }

  /** Restores the meeting from a checkpoint. Separate from rescue(), which also moves her. */
  markMet(): void {
    this.met = true;
  }

  get isDowned(): boolean {
    return this.state === "downed";
  }

  /** While the player is her, the companion AI stops steering and the controller drives her. */
  setPlayerControlled(controlled: boolean): void {
    this.playerControlled = controlled;
    this.externalMoving = false;
  }

  /** The controller tells the animator whether she is walking. */
  noteExternalMotion(moving: boolean): void {
    this.externalMoving = moving;
  }

  /** Distance to Layl, for the exit choice and anything else that needs it. */
  distanceToPlayer(): number {
    return this.entity.getPosition().distance(this.player.getPosition());
  }

  /** The player went through the door alone. Same death path, no new state. */
  sacrifice(): void {
    if (!this.isPresent) return;
    this.die();
  }

  /**
   * Restores a run where she did not make it.
   *
   * `force` is for the restore path only. A saved death can belong to a companion who is still
   * in the store — that is what the walk-away death writes — and without forcing it the world
   * would come back with her alive behind the door while the save said she was gone. She is
   * never resurrected by opening the door afterwards: rescue() refuses unless she is trapped.
   */
  markDead(force = false): void {
    if (this.state === "trapped" && !force) return;
    this.state = "dead";
    this.layDown();
    this.refreshPanel();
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
    this.met = true;
    this.state = "following";
    // The store is upstairs from nothing: she is met on the ground floor today, but the snap costs
    // one line and means a rescue anywhere in the building puts her on that room's floor.
    const met = this.entity.getPosition().clone();
    this.entity.setPosition(met.x, this.standY(), met.z);
    // Two lines, in the order the moment happens: the door gives way and she reacts to it, and
    // then she asks who he is. "pry" was written, clipped and never spoken by anything.
    this.voice.say("pry");
    window.setTimeout(() => this.voice.say("names"), 1800);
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

    if (this.state === "dead") {
      this.animator.update(dt, this.rig, false, 0, true);
      this.refreshPanel();
      return;
    }

    if (this.state === "downed") {
      this.updateDowned(dt);
      this.animator.update(dt, this.rig, false, 0, true);
      this.refreshPanel();
      return;
    }

    // The Stalker does not target her, but it does not step around her either.
    if (
      senses.stalkerState === "chase" &&
      this.entity.getPosition().distance(senses.stalkerPosition) < CATCH_RADIUS
    ) {
      this.goDown();
      return;
    }

    if (this.playerControlled) {
      this.animator.update(dt, this.rig, this.externalMoving, 1, false);
      this.refreshPanel();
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
        // The hitch: her right step lands softer, so the cadence is 0.484 then 0.577.
        // Her root is scaled 0.7803 to stand 1.68 m, so her world step is 78% of the clip's:
        // the same ground covered in shorter steps is the same cadence times 0.7803.
        this.footstepRemaining = Math.random() < 0.5 ? 0.484 : 0.577;
      }
    } else {
      this.footstepRemaining = 0;
    }

    const speedRatio = this.state === "guiding" ? 0.6 : Math.min(1, distance / 6);
    this.animator.update(dt, this.rig, this.moving, speedRatio, frozen);
    this.holdHeight();
    this.refreshPanel();
  }

  private goDown(): void {
    this.downs += 1;
    this.state = "downed";
    this.downRemaining = DOWN_WINDOW;
    this.reviveProgress = 0;
    this.layDown();
    this.voice.scream();
    this.hooks.onCue("damage");
    this.refreshPanel();
  }

  private updateDowned(dt: number): void {
    this.downRemaining = Math.max(0, this.downRemaining - dt);
    const playerNear = this.entity.getPosition().distance(this.player.getPosition()) < REVIVE_RADIUS;
    if (playerNear) {
      this.reviveProgress += dt;
      if (this.reviveProgress >= REVIVE_TIME) {
        this.revive();
        return;
      }
    } else {
      this.reviveProgress = 0;
    }
    // A second down is lethal, and so is letting the window close.
    if (this.downRemaining <= 0 || this.downs > 1) this.die();
  }

  private revive(): void {
    this.state = "following";
    this.reviveProgress = 0;
    const position = this.entity.getPosition().clone();
    position.y = this.standY();
    this.entity.setPosition(position);
    this.entity.setLocalEulerAngles(0, this.entity.getLocalEulerAngles().y, 0);
    this.voice.say("revived");
    this.refreshPanel();
  }

  /**
   * He leaves without her. This is an act, not a corridor: it is called from the exit when the
   * player insists after being told, and it is the only way a companion he never met is lost.
   * An invisible line in the undercroft used to do this, which meant every player who finished the
   * game had abandoned her before reaching the store that saves her.
   */
  leave(): void {
    if (this.state === "dead") return;
    this.abandon();
  }

  private abandon(): void {
    this.state = "dead";
    this.voice.say("dying");
    this.hooks.onDeath();
    this.refreshPanel();
  }

  private die(): void {
    this.state = "dead";
    this.layDown();
    this.voice.say("dying");
    this.hooks.onDeath();
    this.refreshPanel();
  }

  private layDown(): void {
    const position = this.entity.getPosition().clone();
    position.y = this.standY() - (HIP_HEIGHT - PRONE_HEIGHT);
    this.entity.setPosition(position);
    this.entity.setLocalEulerAngles(-82, this.entity.getLocalEulerAngles().y, 0);
  }

  /** Her hips over the floor under her, which is the floor under the player. */
  private standY(): number {
    return this.player.getPosition().y - GAME_CONFIG.playerHeight * 0.5 + HIP_HEIGHT;
  }

  /**
   * Her height is not hers to keep.
   *
   * Every path that places her - the catch-up teleport, the rescue, the revive, a walk - sets her
   * x and z and nothing else, so a y written once at the ground floor stayed written: measured in a
   * run at 0.78 while the player stood at -2.3 in the records room, which is her model's feet 3.2 m
   * over that room's floor. One invariant instead of four call sites: while she is up, her hips are
   * over the floor under the player.
   */
  private holdHeight(): void {
    if (!this.isPresent || this.state === "downed") return;
    const position = this.entity.getPosition();
    const stand = this.standY();
    if (Math.abs(position.y - stand) < 0.001) return;
    this.entity.setPosition(position.x, stand, position.z);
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
    if (this.metLinePlayed && !this.leaveLinePlayed && distance > 6.5) {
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
    position.y = this.standY();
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
    if (this.panel) {
      this.panel.hidden = this.state === "trapped";
      // Her bar takes the band just above the dock on a phone, which is where the interaction
      // prompt and the toast live, so the message lane lifts clear of it while she is on screen.
      this.hud?.classList.toggle("has-companion", !this.panel.hidden);
    }
    if (!this.stateLabel) return;
    const labels: Record<CompanionState, string> = {
      trapped: "قافلة ورا الباب",
      following: "ماشية وراك",
      waiting: "مستنية",
      guiding: "بتودّيك",
      downed: "واقعة",
      dead: "ضاعت"
    };
    if (this.state === "downed") {
      this.stateLabel.textContent = `واقعة · ${Math.ceil(this.downRemaining)} ث · اقرب منها`;
      return;
    }
    this.stateLabel.textContent = this.grade === "silent" && this.isPresent ? "ساكتة" : labels[this.state];
  }

  destroy(): void {
    if (this.panel) this.panel.hidden = true;
    this.hud?.classList.remove("has-companion");
  }
}
