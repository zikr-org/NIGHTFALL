import * as pc from "playcanvas";
import { GAME_CONFIG } from "../config";
import { BoxCollider, depenetrate, resolveMovement, supportHeight } from "./Collision";
import { levelFloorAt } from "../scenes/GrayboxLevel";
import { MOVE_TUNING, MoveInput, MoveState, MoveTuning, createMoveState, stepMovement } from "./MovementModel";
import type { TouchControls } from "./TouchControls";

/**
 * Camera-relative third-person movement.
 *
 * The keyboard is digital, the touch stick is analog, and both feed the same movement
 * model in MovementModel.ts: the character accelerates, sheds speed, and turns at a
 * limited rate, so a run reads as a decision rather than a speed toggle.
 */
export class PlayerController {
  private readonly keyboard: pc.Keyboard;
  private readonly state: MoveState = createMoveState();
  private readonly input: MoveInput = { forward: 0, strafe: 0, sprint: false };
  /**
   * What he is carrying, as a movement cost. Null is an empty pair of hands.
   *
   * Carrying Yassin is not a stamina drain or a bar: it is the legs. Walk speed x0.72 and no
   * sprint, because the two things the creatures listen to are how fast he moves and how often
   * his feet land, and both of those are the same system that already exists.
   */
  private carrying = false;
  /**
   * How badly hurt he is, as a movement cost: 1 is unhurt. Below 30 health the legs are worse -
   * walk and sprint both scaled, never to a crawl, and never so far that a chase he could win
   * becomes one he cannot. Applied through a tuning of its own so it composes with carrying
   * rather than replacing it.
   */
  private injuryScale = 1;
  private readonly carryTuning: MoveTuning = {
    ...MOVE_TUNING,
    walkSpeed: MOVE_TUNING.walkSpeed * 0.72,
    sprintMultiplier: 1
  };
  private moving = false;
  private running = false;
  private speedValue = 0;
  private sprintAmountValue = 0;
  private staminaValue = 1;
  private exhaustedValue = false;
  private stumblingValue = false;
  private breathWarnValue = false;
  private readonly position = new pc.Vec3();
  private readonly delta = new pc.Vec3();

  get isMoving(): boolean {
    return this.moving;
  }

  get isRunning(): boolean {
    return this.running;
  }

  /** Intended horizontal speed in m/s. */
  get speed(): number {
    return this.speedValue;
  }

  /** 0 = walking, 1 = full sprint. Drives the camera and the audio mix. */
  get sprintAmount(): number {
    return this.sprintAmountValue;
  }

  /** Breath left, 0..1. Read by the atmosphere and the breathing mix; never shown as a bar. */
  get stamina(): number {
    return this.staminaValue;
  }

  /** True while breath is gone: the player can walk but not run until it recovers. */
  get isExhausted(): boolean {
    return this.exhaustedValue;
  }

  /** True during the single lost step after breath runs out mid-sprint. */
  get isStumbling(): boolean {
    return this.stumblingValue;
  }

  /** True in the warning window before breath runs out. */
  get breathWarning(): boolean {
    return this.breathWarnValue;
  }

  constructor(
    app: pc.Application,
    private readonly player: pc.Entity,
    private readonly cameraYaw: () => number,
    private readonly colliders: BoxCollider[],
    private readonly touch?: TouchControls
  ) {
    this.keyboard = app.keyboard!;
    app.mouse?.on(pc.EVENT_MOUSEDOWN, () => {
      if (this.touch?.isActive) return;
      if (document.pointerLockElement !== app.graphicsDevice.canvas) {
        app.graphicsDevice.canvas.requestPointerLock?.();
      }
    });

    // A restored checkpoint can place the player inside furniture after a save format change.
    this.position.copy(this.player.getPosition());
    depenetrate(
      this.position,
      GAME_CONFIG.playerRadius,
      this.position.y - GAME_CONFIG.playerHeight * 0.5,
      this.position.y + GAME_CONFIG.playerHeight * 0.5,
      this.colliders
    );
    this.player.setPosition(this.position);
  }

  /** He picks a body up, or puts it down. */
  /** 1 = unhurt. Values below 1 slow the walk and the sprint by the same factor. */
  setInjured(scale: number): void {
    this.injuryScale = Math.max(0.6, Math.min(1, scale));
  }

  setCarrying(carrying: boolean): void {
    this.carrying = carrying;
  }

  get isCarrying(): boolean {
    return this.carrying;
  }

  /** Stops the character where it stands, for hiding or death. */
  halt(): void {
    this.state.vx = 0;
    this.state.vz = 0;
    this.state.sprintBlend = 0;
    this.speedValue = 0;
    this.sprintAmountValue = 0;
    this.moving = false;
    this.running = false;
    this.stumblingValue = false;
    // Breath is kept: hiding is a rest, not a reset.
    this.input.forward = 0;
    this.input.strafe = 0;
    this.input.sprint = false;
  }

  update(dt: number): void {
    const keyboardForward = (this.keyboard.isPressed(pc.KEY_W) ? 1 : 0) - (this.keyboard.isPressed(pc.KEY_S) ? 1 : 0);
    const keyboardStrafe = (this.keyboard.isPressed(pc.KEY_D) ? 1 : 0) - (this.keyboard.isPressed(pc.KEY_A) ? 1 : 0);
    const stick = this.touch?.moveInput;
    const shift = this.keyboard.isPressed(pc.KEY_SHIFT);

    this.input.forward = clamp(keyboardForward + (stick?.forward ?? 0), -1, 1);
    this.input.strafe = clamp(keyboardStrafe + (stick?.strafe ?? 0), -1, 1);
    // Sprint is off while he is carrying someone: not slowed, unavailable. A man with another man
    // over his shoulder does not get to choose to run.
    this.input.sprint = this.carrying ? false : (shift || (stick?.sprint ?? false));

    const base = this.carrying ? this.carryTuning : MOVE_TUNING;
    const tuning = this.injuryScale === 1 ? base : {
      ...base,
      walkSpeed: base.walkSpeed * this.injuryScale,
      sprintMultiplier: base.sprintMultiplier * (0.6 + 0.4 * this.injuryScale)
    };
    const step = stepMovement(this.state, this.input, dt, this.cameraYaw(), tuning);
    this.speedValue = step.speed;
    this.sprintAmountValue = step.sprintAmount;
    this.staminaValue = step.stamina;
    this.exhaustedValue = step.exhausted;
    this.stumblingValue = step.stumbling;
    this.breathWarnValue = step.breathWarn;
    this.moving = step.moving;
    this.running = step.running;

    const position = this.player.getPosition();
    const halfHeight = GAME_CONFIG.playerHeight * 0.5;
    this.delta.set(step.dx, 0, step.dz);
    resolveMovement(
      position,
      this.delta,
      GAME_CONFIG.playerRadius,
      position.y - halfHeight,
      position.y + halfHeight,
      this.colliders
    );
    // GROUND FOLLOWING. The horizontal move is done; now stand him on whatever is under him. There
    // was none of this before, so every change of floor height in the level was ignored - the
    // service stair's 3.2 m descent was walked over at corridor height. A step of up to 0.4 m is a
    // stair and he takes it; anything further is left alone so a ledge cannot drop him.
    const support = supportHeight(this.colliders, position.x, position.z, GAME_CONFIG.playerRadius, position.y - halfHeight);
    // No collider under him is not "stay where you are": keeping the current height switched
    // gravity off and let the player walk the back half of the corridor on nothing. Ask the level
    // where its floor is instead, and only take it when it is within the same 0.4 m step.
    const fallback = levelFloorAt(position.x, position.z);
    const ground = support !== null ? support : (Math.abs(fallback - (position.y - halfHeight)) <= 0.4 ? fallback : null);
    this.player.setPosition(position.x, ground !== null ? ground + halfHeight : position.y, position.z);
    this.player.setEulerAngles(0, (this.state.facing * 180) / Math.PI, 0);
  }
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}
