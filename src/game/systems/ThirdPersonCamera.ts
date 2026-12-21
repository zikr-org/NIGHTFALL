import * as pc from "playcanvas";
import { GAME_CONFIG } from "../config";
import { BoxCollider, raycastBoxes } from "./Collision";

export class ThirdPersonCamera {
  private yaw = 0;
  private pitch = -0.12;
  private readonly target = new pc.Vec3();
  private readonly desired = new pc.Vec3();
  private readonly smoothed = new pc.Vec3();
  private readonly offset = new pc.Vec3();

  constructor(
    app: pc.Application,
    private readonly camera: pc.Entity,
    private readonly player: pc.Entity,
    private readonly colliders: BoxCollider[]
  ) {
    app.mouse?.on(pc.EVENT_MOUSEMOVE, (event: pc.MouseEvent) => {
      if (document.pointerLockElement !== app.graphicsDevice.canvas) return;
      this.applyLook(event.dx * GAME_CONFIG.cameraSensitivity, event.dy * GAME_CONFIG.cameraSensitivity);
    });
  }

  /**
   * Applies a look delta in radians. Mouse look and the touch look surface both come
   * through here so the two input paths cannot drift apart.
   */
  applyLook(deltaYaw: number, deltaPitch: number): void {
    this.yaw -= deltaYaw;
    this.pitch = pc.math.clamp(this.pitch - deltaPitch, -0.55, 0.35);
  }

  /** Horizontal orbit angle, used by the player controller to move relative to the view. */
  getYaw(): number {
    return this.yaw;
  }

  update(dt: number): void {
    const p = this.player.getPosition();
    this.target.set(p.x, p.y + 0.8, p.z);
    const distance = GAME_CONFIG.cameraDistance;
    const horizontal = Math.cos(this.pitch) * distance;

    this.desired.set(
      p.x + Math.sin(this.yaw) * horizontal,
      p.y + GAME_CONFIG.cameraHeight + Math.sin(this.pitch) * distance,
      p.z + Math.cos(this.yaw) * horizontal
    );

    const alpha = 1 - Math.exp(-8 * dt);
    const current = this.camera.getPosition();
    this.smoothed.set(
      current.x + (this.desired.x - current.x) * alpha,
      current.y + (this.desired.y - current.y) * alpha,
      current.z + (this.desired.z - current.z) * alpha
    );

    this.keepOutOfGeometry(this.smoothed);
    this.camera.setPosition(this.smoothed);
    this.camera.lookAt(this.target);
  }

  /** Pulls the camera toward the player when a wall sits between them. */
  private keepOutOfGeometry(position: pc.Vec3): void {
    this.offset.sub2(position, this.target);
    const length = this.offset.length();
    if (length < 1e-4) return;

    this.offset.mulScalar(1 / length);
    const hit = raycastBoxes(this.target, this.offset, length, this.colliders);
    if (hit === null) return;

    // Geometry always wins over the comfort distance: better a close camera than one inside a wall.
    const allowed = Math.max(GAME_CONFIG.cameraMinDistance, Math.min(length, hit - 0.25));
    position.copy(this.target).add(this.offset.mulScalar(allowed));
  }
}
