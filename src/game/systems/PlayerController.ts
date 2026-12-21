import * as pc from "playcanvas";
import { GAME_CONFIG } from "../config";
import { BoxCollider, resolveMovement } from "./Collision";

export class PlayerController {
  private readonly keyboard: pc.Keyboard;
  private readonly move = new pc.Vec3();
  private running = false;
  private moving = false;
  private touchForward = 0;
  private touchStrafe = 0;
  private touchRunning = false;

  get isMoving(): boolean {
    return this.moving;
  }

  get isRunning(): boolean {
    return this.running;
  }

  /** Movement pushed in from the touch stick, in the same axes as the keyboard. */
  setTouchInput(forward: number, strafe: number, running: boolean): void {
    this.touchForward = forward;
    this.touchStrafe = strafe;
    this.touchRunning = running;
  }

  constructor(
    app: pc.Application,
    private readonly player: pc.Entity,
    private readonly cameraYaw: () => number,
    private readonly colliders: BoxCollider[]
  ) {
    this.keyboard = app.keyboard!;
    app.mouse?.on(pc.EVENT_MOUSEDOWN, () => {
      if (document.pointerLockElement !== app.graphicsDevice.canvas) {
        app.graphicsDevice.canvas.requestPointerLock?.();
      }
    });
  }

  update(dt: number): void {
    const keyForward = (this.keyboard.isPressed(pc.KEY_W) ? 1 : 0) - (this.keyboard.isPressed(pc.KEY_S) ? 1 : 0);
    const keyStrafe = (this.keyboard.isPressed(pc.KEY_D) ? 1 : 0) - (this.keyboard.isPressed(pc.KEY_A) ? 1 : 0);
    const forward = Math.max(-1, Math.min(1, keyForward + this.touchForward));
    const strafe = Math.max(-1, Math.min(1, keyStrafe + this.touchStrafe));
    const magnitude = Math.min(1, Math.hypot(forward, strafe));
    this.moving = magnitude > 0.01;
    this.running = this.moving && (this.keyboard.isPressed(pc.KEY_SHIFT) || this.touchRunning);
    if (!this.moving) return;

    const speed = GAME_CONFIG.playerSpeed * (this.running ? GAME_CONFIG.sprintMultiplier : 1) * magnitude;
    const yaw = this.cameraYaw();
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);

    // The camera orbits at yaw behind the player, so forward is the direction away from it.
    this.move.set(-sin * forward + cos * strafe, 0, -cos * forward - sin * strafe);
    this.move.normalize().mulScalar(speed * dt);

    const position = this.player.getPosition();
    const halfHeight = GAME_CONFIG.playerHeight * 0.5;
    resolveMovement(
      position,
      this.move,
      GAME_CONFIG.playerRadius,
      position.y - halfHeight,
      position.y + halfHeight,
      this.colliders
    );
    this.player.setPosition(position);

    this.player.lookAt(position.x + this.move.x, position.y, position.z + this.move.z);
  }
}
