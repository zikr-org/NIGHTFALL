import * as pc from "playcanvas";
import { GAME_CONFIG } from "../config";

export class PlayerController {
  private readonly keyboard: pc.Keyboard;

  constructor(app: pc.Application, private readonly player: pc.Entity) {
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
    const running = this.keyboard.isPressed(pc.KEY_SHIFT);
    const speed = GAME_CONFIG.playerSpeed * (running ? GAME_CONFIG.sprintMultiplier : 1);

    const direction = new pc.Vec3(strafe, 0, -forward);
    if (direction.lengthSq() > 0) {
      direction.normalize().scale(speed * dt);
      this.player.translate(direction);
      this.player.lookAt(
        this.player.getPosition().x + strafe,
        this.player.getPosition().y,
        this.player.getPosition().z - forward
      );
    }
  }
}