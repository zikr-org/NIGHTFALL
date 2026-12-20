import * as pc from "playcanvas";
import { GAME_CONFIG } from "../config";
import { BoxCollider, resolveMovement } from "./Collision";

export class PlayerController {
  private readonly keyboard: pc.Keyboard;
  private readonly move = new pc.Vec3();
  private running = false;
  private moving = false;

  get isMoving(): boolean {
    return this.moving;
  }

  get isRunning(): boolean {
    return this.running;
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
    const forward = (this.keyboard.isPressed(pc.KEY_W) ? 1 : 0) - (this.keyboard.isPressed(pc.KEY_S) ? 1 : 0);
    const strafe = (this.keyboard.isPressed(pc.KEY_D) ? 1 : 0) - (this.keyboard.isPressed(pc.KEY_A) ? 1 : 0);
    this.moving = forward !== 0 || strafe !== 0;
    this.running = this.moving && this.keyboard.isPressed(pc.KEY_SHIFT);
    if (forward === 0 && strafe === 0) return;

    const speed = GAME_CONFIG.playerSpeed * (this.running ? GAME_CONFIG.sprintMultiplier : 1);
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
