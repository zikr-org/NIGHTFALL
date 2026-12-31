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
  /** Where the followed body was last frame, so "moved" can be told apart from "walked". */
  private readonly lastPlayerPosition = new pc.Vec3();
  /** Seconds since the last look input; drives the recentre. */
  private sinceLook = 0;
  private pitch: number = GAME_CONFIG.cameraPitchRest;
  private yawTarget = 0;
  private pitchTarget: number = GAME_CONFIG.cameraPitchRest;
  /** Smoothed point the camera orbits and looks at. */
  private readonly lookAt = new pc.Vec3();
  private readonly playerPoint = new pc.Vec3();
  private readonly offset = new pc.Vec3();
  private readonly direction = new pc.Vec3();
  private readonly position = new pc.Vec3();
  private readonly lookPoint = new pc.Vec3();
  private readonly fanTarget = new pc.Vec3();
  private readonly fanDirection = new pc.Vec3();
  private readonly shoulder = new pc.Vec3();
  /** Scratch point for the boom clearance search; never read outside that loop. */
  private readonly clearProbe = new pc.Vec3();
  /** 1 = full boom, less when a wall sits between the camera and the player. */
  private boomScale = 1;
  /** How far the camera has committed to a flatter boom, 0..1 of the configured step. */
  private roomFlatten = 1;
  /** How far the camera has swung sideways to find the room's length, radians. */
  private roomYaw = 0;
  private readonly searchOffset = new pc.Vec3();
  private readonly searchDirection = new pc.Vec3();
  private fov = GAME_CONFIG.cameraFov;
  private initialised = false;
  private rigFade = 1;
  /** Last boom length, for tests and the pose sweep. */
  private boomValue = 0;
  /**
   * Last frame's collision answer, for the boom probe in scripts/camera-boom-sim.mts.
   *
   * Read-only telemetry: nothing in update() reads it back, so it cannot change behaviour. It is
   * here because the camera's decisions are otherwise invisible from outside the class, and a
   * probe that cannot see why the boom shortened can only describe the symptom.
   */
  readonly trace = {
    allowed: 0,
    length: 0,
    targetScale: 1,
    boomScale: 1,
    easedBlocked: false,
    shrinking: false,
    roomYaw: 0,
    roomFlatten: 1,
    hit: null as number | null
  };
  /** How far the shoulder slide is actually applied, 0..1, after the walls have their say. */
  private shoulderValue = 0;
  /** Rig opacity while a blocked collapse is being cut, 1 = not involved. */
  private clampFade = 1;
  /** Seconds left before the clamp fade starts coming back. */
  private clampHold = 0;
  /** Blocked collapses seen, for tests. */
  private clampCount = 0;
  /** How far above the orbit point the camera is aiming this frame, in metres. */
  private aimLift = 0;

  /** Aim lift applied this frame, for scripts/touch-look-sim.mts. */
  get aimLiftMetres(): number {
    return this.aimLift;
  }

  constructor(
    app: pc.Application,
    private readonly camera: pc.Entity,
    private player: pc.Entity,
    private readonly colliders: BoxCollider[],
    touch?: TouchControls
  ) {
    app.mouse?.on(pc.EVENT_MOUSEMOVE, (event: pc.MouseEvent) => {
      if (document.pointerLockElement !== app.graphicsDevice.canvas) return;
      this.addLook(event.dx * GAME_CONFIG.cameraSensitivity, event.dy * GAME_CONFIG.cameraSensitivity);
    });
    if (touch) touch.onLook = (dx, dy) => this.addLook(dx, dy);
  }

  /** Point the camera at whichever character the player is controlling. */
  setTarget(entity: pc.Entity): void {
    this.player = entity;
  }

  /** Horizontal orbit angle, used by the player controller to move relative to the view. */
  getYaw(): number {
    return this.yaw;
  }

  /** Boom length after collision pull-in, before any shoulder offset. */
  get boomLength(): number {
    return this.boomValue;
  }

  /** How far the shoulder offset is currently blended in, 0..1. */
  get shoulderAmount(): number {
    return this.shoulderValue;
  }

  /** 1 while the rig should be visible, 0 when the boom is too close to show it, or when a
   * blocked collapse has just cut the view. */
  get rigOpacity(): number {
    return Math.min(this.rigFade, this.clampFade);
  }

  /** How many blocked collapses have been cut, for tests. */
  get blockedCollapses(): number {
    return this.clampCount;
  }

  /**
   * Adds a look delta in radians. Mouse and touch both land here.
   *
   * Horizontal: a drag to the right turns the view to the right (yaw is subtracted because the
   * camera orbits behind the player, so a smaller yaw is a camera further round to his left).
   *
   * Vertical: a drag upwards looks up. `pitch` is the camera's elevation above the pivot, so
   * looking up means dropping the camera behind him, which is a *negative* pitchDelta added, not
   * subtracted. Subtracting inverted every vertical drag - measured in scripts/touch-look-sim.mts
   * before this line changed: a 100 px upward drag took the pitch from 11.3 to 35.1 degrees and
   * climbed the camera from 1.67 m to 3.71 m, which is the view tilting down while the thumb went
   * up. That is the inversion the player reported.
   */
  addLook(yawDelta: number, pitchDelta: number): void {
    this.sinceLook = 0;
    this.yawTarget -= yawDelta;
    this.pitchTarget = pc.math.clamp(
      this.pitchTarget + pitchDelta,
      GAME_CONFIG.cameraPitchMin,
      GAME_CONFIG.cameraPitchMax
    );
  }

  update(dt: number, sprintAmount = 0): void {
    const lookBlend = 1 - Math.exp(-GAME_CONFIG.cameraLookRate * dt);
    this.yaw += (this.yawTarget - this.yaw) * lookBlend;
    this.pitch += (this.pitchTarget - this.pitch) * lookBlend;

    const p = this.player.getPosition();
    // Moving is measured off the body itself, because the camera has no other way to know: the
    // controller owns speed, and a moved body (a restore, a hiding spot, a control switch) must not
    // count as walking.
    const moved = Math.hypot(p.x - this.lastPlayerPosition.x, p.y - this.lastPlayerPosition.y, p.z - this.lastPlayerPosition.z);
    this.lastPlayerPosition.copy(p);

    // The view comes back to level on its own. Without this, a look-up drag leaves the camera on the
    // ceiling for as long as the player leaves it there, which is a state with no way out on touch.
    this.sinceLook += dt;
    if (this.sinceLook > GAME_CONFIG.cameraRecentreDelay) {
      const boost = moved > 0.004 ? GAME_CONFIG.cameraRecentreMoveBoost : 1;
      const rate = GAME_CONFIG.cameraRecentreRate * boost;
      this.pitchTarget += (GAME_CONFIG.cameraPitchRest - this.pitchTarget) * (1 - Math.exp(-rate * dt));
    }
    // When geometry leaves the camera no room to stand off, the boom collapses toward zero and the
    // camera ends up on the pivot - 0.8 m, chest height, inside the body. Raising the pivot as the
    // boom shortens puts the view at eye level instead: in a corner that is the least bad view, and
    // it keeps the player's own head behind the lens rather than in front of it. Zero at full boom,
    // so ordinary play is untouched.
    const shortfall = Math.max(0, Math.min(1, 1 - this.boomValue / GAME_CONFIG.cameraMinBoom));
    this.playerPoint.set(
      p.x,
      p.y + GAME_CONFIG.cameraPivotHeight + shortfall * GAME_CONFIG.cameraShortBoomLift,
      p.z
    );
    // The glide is for walking. A body that was MOVED is not walked: following it at 14 per second
    // leaves the camera on the far side of a wall for as long as it takes to catch up, and what the
    // player sees in those frames is the inside of that wall. Measured in
    // scripts/camera-recovery-sim.mts: 41 frames of a wall between camera and body on a 4 m restore,
    // 0.68 s of black screen. Past the snap distance the look point goes straight to him instead.
    const teleported = this.lookAt.distance(this.playerPoint) > GAME_CONFIG.cameraSnapDistance;
    if (!this.initialised || teleported) {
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

    let length = this.offset.length();
    if (length < 1e-4) return;
    this.direction.copy(this.offset).mulScalar(1 / length);

    let allowed = this.clearanceAlong(this.direction, length);

    // A boom that is only shortening to keep out of a wall is a boom that is about to press into the
    // player's back from above, which is the worst angle a human body can be seen from: legs
    // foreshortened, shoulders widened, a 1.76 m man reading as a squat figure. Before accepting a
    // short boom, look for a direction the room can actually give: come down towards eye level, and
    // swing left or right. A ward is short behind him and long across, and the camera should use the
    // long way round rather than sit at the minimum.
    if (allowed < GAME_CONFIG.cameraMinBoom) {
      let bestAllowed = allowed;
      let bestFlatten = 1;
      let bestYaw = 0;
      const distance = GAME_CONFIG.cameraDistance + sprintAmount * GAME_CONFIG.cameraSprintDistance;
      const horizontal = Math.cos(this.pitch) * distance;
      const baseY = GAME_CONFIG.cameraHeight - GAME_CONFIG.cameraPivotHeight + Math.sin(this.pitch) * distance;
      for (const flatten of GAME_CONFIG.cameraFlattenSteps) {
        for (const yawStep of GAME_CONFIG.cameraRoomYawSteps) {
          if (flatten === 1 && yawStep === 0) continue;
          this.searchOffset.set(
            Math.sin(this.yaw + yawStep) * horizontal,
            baseY * flatten,
            Math.cos(this.yaw + yawStep) * horizontal
          );
          const candidateLength = this.searchOffset.length();
          if (candidateLength < 1e-4) continue;
          this.searchDirection.copy(this.searchOffset).mulScalar(1 / candidateLength);
          const candidateAllowed = this.clearanceAlong(this.searchDirection, candidateLength);
          // Strictly better, or better by enough to be worth the move: a 5 cm gain is not worth
          // swinging the camera across the room for.
          if (candidateAllowed > bestAllowed + 0.05) {
            bestAllowed = candidateAllowed;
            bestFlatten = flatten;
            bestYaw = yawStep;
          }
          if (bestAllowed >= GAME_CONFIG.cameraMinBoom) break;
        }
        if (bestAllowed >= GAME_CONFIG.cameraMinBoom) break;
      }
      // Commit to the room's answer over a few frames rather than snapping the view sideways.
      const blend = 1 - Math.exp(-GAME_CONFIG.cameraRoomSearchRate * dt);
      this.roomFlatten += (bestFlatten - this.roomFlatten) * blend;
      this.roomYaw += (bestYaw - this.roomYaw) * blend;
      this.searchOffset.set(
        Math.sin(this.yaw + this.roomYaw) * horizontal,
        baseY * this.roomFlatten,
        Math.cos(this.yaw + this.roomYaw) * horizontal
      );
      length = this.searchOffset.length();
      if (length < 1e-4) return;
      this.direction.copy(this.searchOffset).mulScalar(1 / length);
      allowed = this.clearanceAlong(this.direction, length);
    } else {
      const relax = 1 - Math.exp(-GAME_CONFIG.cameraRoomSearchRate * dt);
      this.roomFlatten += (1 - this.roomFlatten) * relax;
      this.roomYaw += (0 - this.roomYaw) * relax;
    }
    const targetScale = allowed / length;

    // Ease the collapse instead of cutting to it, so a doorway reads as the camera ducking rather
    // than a glitch. The easing must never land the camera inside a wall, though: if the point it
    // would reach is blocked, take the collision answer immediately.
    const shrinking = targetScale < this.boomScale;
    const rate = shrinking ? GAME_CONFIG.cameraCollapseRate : GAME_CONFIG.cameraReturnRate;
    const eased = this.boomScale + (targetScale - this.boomScale) * (1 - Math.exp(-rate * dt));
    // The eased boom may not be longer than the wall allows, and the test is against the wall
    // distance, not against whether the eased point happens to be inside a box. It used to be the
    // endpoint test, which passes whenever the eased point is on the FAR side of the wall - and
    // that is how the camera spent the first frames of a collapse in the next room, looking
    // through geometry. Measured in scripts/camera-boom-sim.mts: boom 3.69 m with a wall 1.5 m
    // behind the player, camera beyond the wall, for about five frames.
    const easedBlocked = shrinking && eased * length > allowed + 1e-3;
    this.boomScale = easedBlocked ? targetScale : eased;
    if (easedBlocked && this.boomScale * length < GAME_CONFIG.cameraRigFadeStart + GAME_CONFIG.cameraClampFadeSlack) {
      // The wall is between the old and the new boom, so the camera has to cut. Start the rig
      // fade on this exact frame, not near it: this is the frame the view jumps. Only when the
      // cut lands the camera close enough to fill the frame with the body, though: a cut that
      // leaves the camera 1.3 m back does not need the player to disappear, and hiding him there
      // is the worse fault. He must never be blind.
      this.clampCount += 1;
      this.clampHold = GAME_CONFIG.cameraClampFadeHold;
    }

    this.trace.allowed = allowed;
    this.trace.length = length;
    this.trace.targetScale = targetScale;
    this.trace.boomScale = this.boomScale;
    this.trace.easedBlocked = easedBlocked;
    this.trace.shrinking = shrinking;
    this.trace.roomYaw = this.roomYaw;
    this.trace.roomFlatten = this.roomFlatten;

    // Aim above the orbit point as the player looks up. The camera's view angle is set by the
    // boom's own vertical offset, so the only way to look up past the point where the boom meets
    // the floor is to stop aiming at the pivot and aim at something higher. The orbit is
    // untouched - the boom still measures and collides from lookAt - so at rest, where upness is
    // zero, nothing about the framing changes at all.
    const upness = Math.max(0, Math.min(1,
      (GAME_CONFIG.cameraPitchRest - this.pitch) / (GAME_CONFIG.cameraPitchRest - GAME_CONFIG.cameraPitchMin)));
    this.aimLift = upness * GAME_CONFIG.cameraLookUpAim;

    this.lookPoint.copy(this.lookAt);
    this.lookPoint.y += this.aimLift;
    // A boom of zero leaves the camera and its look point at the same place, and lookAt() with a
    // zero direction is undefined - it can leave the last orientation or produce garbage. Look a
    // little way ahead along the orbit instead, so the frame always has a forward.
    if (length * this.boomScale < 0.05) this.lookPoint.add(this.direction.clone().mulScalar(-0.5));
    const boomLength = length * this.boomScale;
    this.boomValue = boomLength;
    this.position.copy(this.lookAt).add(this.direction.clone().mulScalar(boomLength));

    // A collapsed boom puts the camera inside the character's head. Slide it over the shoulder
    // instead, from the moment the boom drops below a person's height, so the camera looks past
    // the body rather than through it. The slide is applied as far as the walls allow: a doorway
    // narrows it rather than cancelling it, which is what used to put the camera back in the face.
    const shoulderSpan = Math.max(0.01, GAME_CONFIG.cameraShoulderBoom - GAME_CONFIG.cameraShoulderFullBoom);
    const collapse = Math.max(0, Math.min(1, (GAME_CONFIG.cameraShoulderBoom - boomLength) / shoulderSpan));
    let applied = 0;
    if (collapse > 0) {
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);
      for (const scale of [1, 0.75, 0.5, 0.25]) {
        this.shoulder.set(
          rightX * GAME_CONFIG.cameraShoulderRight * collapse * scale,
          GAME_CONFIG.cameraShoulderUp * collapse * scale,
          rightZ * GAME_CONFIG.cameraShoulderRight * collapse * scale
        );
        this.position.add(this.shoulder);
        // The offset itself must not push the camera into geometry, and must not cross a wall to
        // reach the far side of it.
        const distance = this.shoulder.length();
        const clear =
          this.isClear(this.position) &&
          raycastBoxes(this.lookAt, this.shoulder.clone().mulScalar(1 / distance), distance + GAME_CONFIG.cameraCollisionPadding * 0.5, this.colliders) === null;
        if (clear) {
          applied = scale;
          break;
        }
        this.position.sub(this.shoulder);
      }
      // Aim from the shoulder too, but never move the look point itself: it is the state
      // the spring is built on, and offsetting it in place would drift off the player.
      if (applied > 0) {
        this.lookPoint.copy(this.lookAt).add(this.shoulder);
        this.lookPoint.y += this.aimLift;
      }
    }
    this.shoulderValue = collapse * applied;

    // Fade the character only when the boom is shorter than the character is wide, so
    // ordinary play, doorways and corridors at normal boom length never trigger it.
    const fadeTarget = this.fadeFor(boomLength);
    // Same rate as the collapse, so the body is still there while the camera is arriving and is
    // gone by the time it has arrived.
    this.rigFade += (fadeTarget - this.rigFade) * (1 - Math.exp(-GAME_CONFIG.cameraCollapseRate * dt));

    // A blocked collapse cuts the view to a camera sitting on the player's back. Fade the rig out
    // over the next tenth of a second and back in once the boom has settled, so the cut lands on
    // an empty frame rather than on his shoulders. Only fires when the clamp fired.
    this.clampHold = Math.max(0, this.clampHold - dt);
    const clampTarget = this.clampHold > 0 ? 0 : 1;
    const clampRate = clampTarget < this.clampFade ? GAME_CONFIG.cameraClampFadeRate : GAME_CONFIG.cameraClampRecoverRate;
    this.clampFade += (clampTarget - this.clampFade) * (1 - Math.exp(-clampRate * dt));

    this.camera.setPosition(this.position);
    this.camera.lookAt(this.lookPoint);

    this.updateFov(dt, sprintAmount);
  }

  /**
   * How far the camera can sit along one direction before a wall stops it.
   *
   * One ray along the boom, one above and one below it - a single ray goes straight through a
   * doorway and leaves the camera in the next room looking through the opening - then a bisection
   * down to the last clear point, so the endpoint is never inside geometry.
   */
  private clearanceAlong(direction: pc.Vec3, length: number): number {
    let allowed = length;
    const hit = raycastBoxes(this.lookAt, direction, length + GAME_CONFIG.cameraCollisionPadding, this.colliders);
    this.trace.hit = hit;
    if (hit !== null) allowed = Math.min(allowed, hit - GAME_CONFIG.cameraCollisionPadding);

    const fanHeight = GAME_CONFIG.cameraOcclusionFanHeight;
    for (const sign of [-1, 1]) {
      this.fanTarget.copy(this.lookAt).add(direction.clone().mulScalar(length));
      this.fanTarget.y += sign * fanHeight;
      this.fanDirection.sub2(this.fanTarget, this.lookAt);
      const fanLength = this.fanDirection.length();
      if (fanLength < 1e-4) continue;
      this.fanDirection.mulScalar(1 / fanLength);
      const fanHit = raycastBoxes(this.lookAt, this.fanDirection, fanLength + GAME_CONFIG.cameraCollisionPadding, this.colliders);
      if (fanHit === null) continue;
      const alongBoom = (fanHit - GAME_CONFIG.cameraCollisionPadding) * (length / fanLength);
      allowed = Math.min(allowed, alongBoom);
    }
    return Math.max(0, this.clearBoomDistance(direction, allowed));
  }

  /**
   * The longest distance along the boom whose endpoint keeps the camera out of geometry. Starts
   * from what the raycast allowed and bisects down until the point is clear, so a boom that would
   * end inside a wall shortens until it does not.
   */
  private clearBoomDistance(direction: pc.Vec3, allowed: number): number {
    const point = this.clearProbe;
    const clear = (distance: number): boolean => {
      point.copy(this.lookAt);
      point.x += direction.x * distance;
      point.y += direction.y * distance;
      point.z += direction.z * distance;
      return this.isClear(point);
    };
    if (allowed <= 0 || clear(allowed)) return allowed;
    let low = 0;
    let high = allowed;
    for (let i = 0; i < 12; i += 1) {
      const mid = (low + high) * 0.5;
      if (clear(mid)) low = mid;
      else high = mid;
    }
    return low;
  }

  /** True when a point keeps the camera's own clearance from every collider. */
  private isClear(point: pc.Vec3): boolean {
    const margin = GAME_CONFIG.cameraBodyClearance;
    for (const collider of this.colliders) {
      if (
        point.x > collider.min.x - margin && point.x < collider.max.x + margin &&
        point.y > collider.min.y - margin && point.y < collider.max.y + margin &&
        point.z > collider.min.z - margin && point.z < collider.max.z + margin
      ) return false;
    }
    return true;
  }

  /**
   * Opacity a character rig should have at a given camera distance. One rule for every body:
   * the player's boom and any other rig standing close to the camera fade on the same curve.
   */
  fadeFor(distance: number): number {
    const span = GAME_CONFIG.cameraRigFadeStart - GAME_CONFIG.cameraRigFadeEnd;
    if (span <= 0) return distance <= GAME_CONFIG.cameraRigFadeEnd ? 0 : 1;
    return Math.max(0, Math.min(1, (distance - GAME_CONFIG.cameraRigFadeEnd) / span));
  }

  /** A slight widening at a run; skipped entirely when the player asked for reduced motion. */
  private updateFov(dt: number, sprintAmount: number): void {
    const reduced = document.documentElement.dataset.reducedMotion === "true";
    const target = GAME_CONFIG.cameraFov + (reduced ? 0 : sprintAmount * GAME_CONFIG.cameraSprintFov);
    const component = this.camera.camera;
    // Two conditions, and the second one is not tidiness. "Settled" only says the smoothing has
    // nothing left to do; it says nothing about the camera entity. GrayboxLevel builds the camera
    // with fov 68, this.fov starts at the configured 58, and comparing the target against this.fov
    // alone made those two agree on frame one - so the early return fired and the component kept 68
    // for the whole session. The config said 58 and the game rendered 68, which is why the framing
    // was measured on screen at a wider angle than the table it was justified by. Skip only when the
    // camera itself already agrees.
    const settled = Math.abs(target - this.fov) < 0.01;
    const componentAgrees = !component || Math.abs(component.fov - this.fov) < 0.01;
    if (settled && componentAgrees) return;
    this.fov += (target - this.fov) * (1 - Math.exp(-4 * dt));
    if (component) component.fov = this.fov;
  }
}
