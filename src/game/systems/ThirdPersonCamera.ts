import * as pc from "playcanvas";
import { GAME_CONFIG } from "../config";

export class ThirdPersonCamera {
  private yaw = 0;
  private pitch = -0.12;
  private readonly target = new pc.Vec3();
  private readonly desired = new pc.Vec3();

  constructor(
    app: pc.Application,
    private readonly camera: pc.Entity,
    private readonly player: pc.Entity
  ) {
    app.mouse?.on(pc.EVENT_MOUSEMOVE, (event: pc.MouseEvent) => {
      if (document.pointerLockElement !== app.graphicsDevice.canvas) return;
      this.yaw -= event.dx * GAME_CONFIG.cameraSensitivity;
      this.pitch = pc.math.clamp(
        this.pitch - event.dy * GAME_CONFIG.cameraSensitivity,
        -0.55,
        0.35
      );
    });
  }

  update(dt: number): void {
    const p = this.player.getPosition();
    this.target.set(p.x, p.y + 1.15, p.z);
    const distance = GAME_CONFIG.cameraDistance;
    const horizontal = Math.cos(this.pitch) * distance;

    this.desired.set(
      p.x + Math.sin(this.yaw) * horizontal,
      p.y + GAME_CONFIG.cameraHeight + Math.sin(this.pitch) * distance,
      p.z + Math.cos(this.yaw) * horizontal
    );

    const alpha = 1 - Math.exp(-8 * dt);
    const current = this.camera.getPosition();
    this.camera.setPosition(
      current.x + (this.desired.x - current.x) * alpha,
      current.y + (this.desired.y - current.y) * alpha,
      current.z + (this.desired.z - current.z) * alpha
    );
    this.camera.lookAt(this.target);
  }
}