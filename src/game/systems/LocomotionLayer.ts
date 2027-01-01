import type * as pcType from "playcanvas";

/**
 * A procedural locomotion layer over whatever the clip does.
 *
 * The shipped clips are honest walk and run cycles, but they animate the legs and leave the torso
 * as a block: measured across four phases of Walk_Loop, Spine1's local rotation stays within a
 * rounding error of the identity while the legs swing ±18° and the arms swing ±25°. A body carried
 * rigid by its hips reads as a mannequin on a trolley no matter how correct the legs are, and the
 * arms leading harder than the legs makes it worse.
 *
 * So this does not re-author anything. It adds, per frame, after the animation system has written
 * the pose and before the frame is drawn:
 *
 *   - spine counter-rotation against the hips, scaled by speed, so shoulders and pelvis disagree;
 *   - a vertical bob on the hips at twice stride frequency, small enough to read as weight and not
 *     as a limp;
 *   - a forward lean that scales with speed, near zero standing and visible running;
 *   - the clip's arm swing scaled DOWN, so the legs lead again.
 *
 * Every number is named, in one place, and means something a person can argue with.
 */

/** Named constants. The four the layer is built from, plus the joints it drives. */
export const LOCOMOTION = {
  /** Fraction of the hips' yaw that the chest answers in the opposite direction. 0 = a block. */
  SPINE_COUNTER_ROTATION: 0.35,
  /** How far up the spine the counter-rotation is spread: Spine gets most of it, Spine2 least. */
  SPINE_SHARE: [0.5, 0.3, 0.2] as const,
  /** Vertical bob amplitude in metres, one-sided: 1.5 cm is 30 mm peak to peak. 4 cm peak to peak
   *  (the first value) put more vertical motion in a healthy walk than the 35 mm limp dip puts in an
   *  injured one, so the injury had to compete with the gait instead of sitting on top of it. */
  HIP_BOB_M: 0.015,
  /** Bob frequency as a multiple of stride frequency. A human's hips rise twice per stride. */
  HIP_BOB_HARMONICS: 2,
  /** Forward lean in degrees per m/s of ground speed. */
  LEAN_DEG_PER_MS: 4.0,
  /** Lean ceiling in degrees, so a sprint cannot fold him over. */
  LEAN_MAX_DEG: 12,
  /** Extra lean while running, degrees. A run leans more than its speed alone would give. */
  RUN_LEAN_EXTRA_DEG: 3,
  /** The clip's arm swing is multiplied by this. Below 1 the legs lead. */
  ARM_SCALE: 0.6,
  /** Speed below which none of this applies, m/s. Standing still is the clip's business. */
  MIN_SPEED: 0.05
} as const;

const JOINTS = {
  hips: "mixamorig:Hips",
  spine: "mixamorig:Spine",
  spine1: "mixamorig:Spine1",
  spine2: "mixamorig:Spine2",
  leftArm: "mixamorig:LeftArm",
  rightArm: "mixamorig:RightArm"
} as const;

export type LocomotionLayer = {
  /**
   * Call once per frame, after the animation system has written the pose and before the frame is
   * drawn. `frame` is the application's frame counter and is what makes the call idempotent: every
   * call in the same frame derives from the pose the clip wrote, so calling it once or fifteen
   * times in a frame gives the same result.
   */
  apply(frame: number, dt: number, speed: number, moving: boolean, running: boolean): void;
  /** The phase the bob is at, for a probe to read. */
  phase(): number;
};

export function createLocomotionLayer(pc: typeof pcType, model: pcType.Entity, anim: pcType.AnimComponent): LocomotionLayer {
  const find = (name: string) => model.findByName(name) as pcType.GraphNode | null;
  const hips = find(JOINTS.hips);
  const spineChain = [find(JOINTS.spine), find(JOINTS.spine1), find(JOINTS.spine2)];
  const arms = [find(JOINTS.leftArm), find(JOINTS.rightArm)];

  // The arms are scaled away from the pose the clip would give them, towards their rest pose, so
  // the rest rotation is captured once - at load, before the first clip runs.
  const armRest = arms.map((arm) => (arm ? arm.getLocalRotation().clone() : null));

  const q = new pc.Quat();
  const qYaw = new pc.Quat();
  const qLean = new pc.Quat();
  let phase = 0;

  // IDEMPOTENT BY CONSTRUCTION. The first call in a frame captures the pose the animation system
  // left; every call in that frame writes an absolute result derived from that capture.
  //
  // It used to add the bob to whatever local position it found and multiply the counter-rotation
  // into whatever rotation it found, which is correct at exactly one call per frame. updateGame
  // runs up to fifteen substeps on a slow frame (MAX_FRAME_SIM 0.25 / SUBSTEP 1/60), so fifteen
  // calls stacked a 40 mm bob into 600 mm of hips travel and stacked the spine counter-rotation
  // with it. At 60 fps the walk measured 42 mm; the same code at four frames per second was not a
  // walk. Keying on the frame counter makes a caller that runs the layer inside a substep loop and
  // a caller that runs it once in prerender produce the same pose.
  let baseFrame = -1;
  const baseHips = new pc.Vec3();
  const baseHipsRot = new pc.Quat();
  const baseSpine = spineChain.map(() => new pc.Quat());
  const baseArms = arms.map(() => new pc.Quat());

  const captureBase = (frame: number): void => {
    if (frame === baseFrame) return;
    baseFrame = frame;
    if (hips) {
      baseHips.copy(hips.getLocalPosition());
      baseHipsRot.copy(hips.getLocalRotation());
    }
    for (let i = 0; i < spineChain.length; i += 1) {
      const joint = spineChain[i];
      if (joint) baseSpine[i].copy(joint.getLocalRotation());
    }
    for (let i = 0; i < arms.length; i += 1) {
      const arm = arms[i];
      if (arm) baseArms[i].copy(arm.getLocalRotation());
    }
  };

  return {
    phase: () => phase,
    apply(frame, dt, speed, moving, running) {
      if (!hips) return;
      captureBase(frame);
      if (!moving || speed < LOCOMOTION.MIN_SPEED) {
        phase = 0;
        return;
      }

      // The bob is tied to the clip's own clock rather than to wall time, so it cannot drift out of
      // step with the feet when the clip is stride-matched to a speed the author did not bake for.
      const duration = anim.baseLayer?.activeStateDuration ?? 0;
      const clipTime = anim.baseLayer?.activeStateCurrentTime ?? 0;
      if (duration > 0) {
        phase = (clipTime / duration) * Math.PI * 2 * LOCOMOTION.HIP_BOB_HARMONICS;
      } else {
        phase += dt * speed * 4;
      }

      // 1. Bob, on top of the pose the clip wrote this frame - not on top of the last thing this
      //    layer wrote.
      hips.setLocalPosition(baseHips.x, baseHips.y + Math.sin(phase) * LOCOMOTION.HIP_BOB_M, baseHips.z);

      // 2. Spine counter-rotation and 3. lean, both composed from the clip's own rotation of each
      //    joint rather than from whatever is on it now.
      const hipsYaw = baseHipsRot.getEulerAngles().y;
      const counter = -hipsYaw * LOCOMOTION.SPINE_COUNTER_ROTATION;
      const leanDeg = Math.min(
        LOCOMOTION.LEAN_MAX_DEG,
        speed * LOCOMOTION.LEAN_DEG_PER_MS + (running ? LOCOMOTION.RUN_LEAN_EXTRA_DEG : 0)
      );
      for (let i = 0; i < spineChain.length; i++) {
        const joint = spineChain[i];
        if (!joint) continue;
        const share = LOCOMOTION.SPINE_SHARE[i] ?? 0;
        if (share <= 0) continue;
        qYaw.setFromEulerAngles(0, counter * share, 0);
        qYaw.mul(baseSpine[i]);
        if (i === 0) {
          // Lean goes on the lower spine, above the counter-rotation: the chest goes over the toes
          // while the legs stay under him.
          qLean.setFromEulerAngles(leanDeg, 0, 0);
          qLean.mul(qYaw);
          joint.setLocalRotation(qLean);
        } else {
          joint.setLocalRotation(qYaw);
        }
      }

      // 4. Arms down. Slerp each arm from the clip's rotation back towards its rest rotation, which
      //    shrinks the swing without touching its phase - the legs keep leading.
      for (let i = 0; i < arms.length; i++) {
        const arm = arms[i];
        const rest = armRest[i];
        if (!arm || !rest) continue;
        q.copy(baseArms[i]);
        q.slerp(rest, q, 1 - LOCOMOTION.ARM_SCALE);
        arm.setLocalRotation(q);
      }
    }
  };
}
