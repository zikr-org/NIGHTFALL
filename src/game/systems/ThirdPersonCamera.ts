import * as pc from "playcanvas";
import { GAME_CONFIG } from "../config";
import { BoxCollider, raycastBoxes } from "./Collision";
import type { TouchControls } from "./TouchControls";

/**
 * Third-person orbit camera.
 *
 * Two things keep it from fighting the player. The orbit angles follow the input almost
 * immediately (a lagging camera reads as bad aim), while the look point is sprung so
 * footsteps and uneven ground are absorbed. The boom is pulled in the instant geometry
 * intrudes and eased back out slowly, which is what stops the camera popping in and out
 * of walls; the pulled-in position is never fed back into the smoothing state, so a
 * close camera does not fight its way back out.
 */
export class ThirdPersonCamera {
  private yaw = 0;
  private pitch = -0.12;
  private yawTarget = 0;
  private pitchTarget = -0.12;
  /** Smoothed point the camera orbits and looks at. */
  private readonly lookAt = new pc.Vec3();
  private readonly playerPoint = new pc.Vec3();
  private readonly offset = new pc.Vec3();
  private readonly direction = new pc.Vec3();
  private readonly position = new pc.Vec3();
  /** 1 = full boom, less when a wall sits between the camera and the player. */
  private boomScale = 1;
  private fov = GAME_CONFIG.cameraFov;
  private initialised = false;

  constructor(
    app: pc.Application,
    private readonly camera: pc.Entity,
    private readonly player: pc.Entity,
    private readonly colliders: BoxCollider[],
    touch?: TouchControls
  ) {
    app.mouse?.on(pc.EVENT_MOUSEMOVE, (event: pc.MouseEvent) => {
      if (document.pointerLockElement !== app.graphicsDevice.canvas) return;
      this.addLook(event.dx * GAME_CONFIG.cameraSensitivity, event.dy * GAME_CONFIG.cameraSensitivity);
    });
    if (touch) touch.onLook = (dx, dy) => this.addLook(dx, dy);
  }

  /** Horizontal orbit angle, used by the player controller to move relative to the view. */
  getYaw(): number {
    return this.yaw;
  }

  /** Adds a look delta in radians. Mouse and touch both land here. */
  addLook(yawDelta: number, pitchDelta: number): void {
    this.yawTarget -= yawDelta;
    this.pitchTarget = pc.math.clamp(this.pitchTarget - pitchDelta, -0.55, 0.35);
  }

  update(dt: number, sprintAmount = 0): void {
    const lookBlend = 1 - Math.exp(-GAME_CONFIG.cameraLookRate * dt);
    this.yaw += (this.yawTarget - this.yaw) * lookBlend;
    this.pitch += (this.pitchTarget - this.pitch) * lookBlend;

    const p = this.player.getPosition();
    this.playerPoint.set(p.x, p.y + GAME_CONFIG.cameraPivotHeight, p.z);
    if (!this.initialised) {
      this.lookAt.copy(this.playerPoint);
      this.initialised = true;
    } else {
      this.lookAt.lerp(this.lookAt, this.playerPoint, 1 - Math.exp(-GAME_CONFIG.cameraFollowRate * dt));
    }

    const distance = GAME_CONFIG.cameraDistance + sprintAmount * GAME_CONFIG.cameraSprintDistance;
    const horizontal = Math.cos(this.pitch) * distance;
    // Offset from the look point to the ideal camera position: a raised boom plus the orbit.
    this.offset.set(
      Math.sin(this.yaw) * horizontal,
      GAME_CONFIG.cameraHeight - GAME_CONFIG.cameraPivotHeight + Math.sin(this.pitch) * distance,
      Math.cos(this.yaw) * horizontal
    );

    const length = this.offset.length();
    if (length < 1e-4) return;
    this.direction.copy(this.offset).mulScalar(1 / length);

    const hit = raycastBoxes(this.lookAt, this.direction, length + GAME_CONFIG.cameraCollisionPadding, this.colliders);
    const allowed = hit === null
      ? length
      : Math.max(GAME_CONFIG.cameraMinDistance, Math.min(length, hit - GAME_CONFIG.cameraCollisionPadding));
    const targetScale = allowed / length;

    if (targetScale < this.boomScale) {
      // Geometry always wins over the comfort distance: better a close camera than one inside a wall.
      this.boomScale = targetScale;
    } else {
      this.boomScale += (targetScale - this.boomScale) * (1 - Math.exp(-GAME_CONFIG.cameraReturnRate * dt));
    }

    this.position.copy(this.lookAt).add(this.direction.clone().mulScalar(length * this.boomScale));
    this.camera.setPosition(this.position);
    this.camera.lookAt(this.lookAt);

    this.updateFov(dt, sprintAmount);
  }

  /** A slight widening at a run; skipped entirely when the player asked for reduced motion. */
  private updateFov(dt: number, sprintAmount: number): void {
    const reduced = document.documentElement.dataset.reducedMotion === "true";
    const target = GAME_CONFIG.cameraFov + (reduced ? 0 : sprintAmount * GAME_CONFIG.cameraSprintFov);
    if (Math.abs(target - this.fov) < 0.01) return;
    this.fov += (target - this.fov) * (1 - Math.exp(-4 * dt));
    const component = this.camera.camera;
    if (component) component.fov = this.fov;
  }
}
