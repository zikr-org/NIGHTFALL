import * as pc from "playcanvas";

import { resolveClipName } from "./clipNames";
import { applyOpaqueAlphaPassTo } from "./alphaPass";
import { measureMinWorldY } from "./modelBounds";
import { FLOOR_CHECK_TARGET_ABOVE_M, floorCheck } from "./floorCheck";
import { assetUrl } from "../assetUrl";

/**
 * Lilian's procedural rig. Same primitive budget and shared-material approach as
 * CharacterRigSystem, but her own proportions and her own palette: a small dark shape
 * with one hi-vis accent, so she can never be mistaken for the Stalker at distance.
 */
export interface CompanionRig {
  root: pc.Entity;
  head: pc.Entity;
  leftArm: pc.Entity;
  rightArm: pc.Entity;
  leftLeg: pc.Entity;
  rightLeg: pc.Entity;
}

function makeMaterial(color: pc.Color, gloss = 0.04, emissive?: pc.Color): pc.StandardMaterial {
  const material = new pc.StandardMaterial();
  material.diffuse = color;
  material.gloss = gloss;
  if (emissive) material.emissive = emissive;
  material.update();
  return material;
}

function addPart(
  parent: pc.Entity,
  name: string,
  shape: "capsule" | "sphere" | "box",
  material: pc.StandardMaterial,
  position: pc.Vec3,
  scale: pc.Vec3
): pc.Entity {
  const part = new pc.Entity(name);
  part.addComponent("render", { type: shape, material });
  part.setLocalPosition(position);
  part.setLocalScale(scale);
  parent.addChild(part);
  return part;
}

/**
 * Feet sit at the origin of the root entity, face toward local -Z, and the skeleton is
 * the same pivot layout as the player so the walk reads as human rather than a copy.
 */
export function createCompanionRig(root: pc.Entity): CompanionRig {
  const overalls = makeMaterial(new pc.Color(0.11, 0.14, 0.2));
  const shirt = makeMaterial(new pc.Color(0.27, 0.29, 0.3));
  const skin = makeMaterial(new pc.Color(0.48, 0.36, 0.3));
  const hair = makeMaterial(new pc.Color(0.055, 0.05, 0.055));
  const boot = makeMaterial(new pc.Color(0.09, 0.09, 0.1));
  // The only bright thing on her. Retroreflective band, so the player's torch is what lights it.
  const band = makeMaterial(new pc.Color(0.42, 0.46, 0.16), 0.02, new pc.Color(0.3, 0.33, 0.09));
  const eye = makeMaterial(new pc.Color(0.09, 0.07, 0.06));

  // Torso: narrower and shorter than the survivor, shoulders 0.36 m.
  addPart(root, "Companion_Vest", "capsule", shirt, new pc.Vec3(0, 0.02, 0), new pc.Vec3(0.44, 0.66, 0.32));
  addPart(root, "Companion_Overalls", "box", overalls, new pc.Vec3(0, -0.12, 0), new pc.Vec3(0.42, 0.5, 0.3));
  addPart(root, "Companion_Belt", "box", boot, new pc.Vec3(0, -0.34, 0), new pc.Vec3(0.44, 0.08, 0.31));
  addPart(root, "Companion_Band_Chest", "box", band, new pc.Vec3(0, 0.2, 0.005), new pc.Vec3(0.45, 0.07, 0.335));
  addPart(root, "Companion_Band_Back", "box", band, new pc.Vec3(0, 0.2, 0), new pc.Vec3(0.45, 0.07, 0.34));

  const head = new pc.Entity("Companion_Head_Pivot");
  head.setLocalPosition(0, 0.5, 0);
  root.addChild(head);
  addPart(head, "Companion_Face", "sphere", skin, new pc.Vec3(0, 0.07, -0.04), new pc.Vec3(0.24, 0.29, 0.24));
  // Dark hair tied back: a tight mass, not a hood, so the head reads soft and dark.
  addPart(head, "Companion_Hair", "sphere", hair, new pc.Vec3(0, 0.16, 0.01), new pc.Vec3(0.26, 0.22, 0.26));
  addPart(head, "Companion_Hair_Tie", "sphere", hair, new pc.Vec3(0, 0.06, 0.16), new pc.Vec3(0.13, 0.13, 0.13));
  for (const x of [-0.085, 0.085]) {
    addPart(head, "Companion_Eye", "sphere", eye, new pc.Vec3(x, 0.1, -0.235), new pc.Vec3(0.05, 0.03, 0.02));
  }

  const arm = (side: "Left" | "Right", x: number): pc.Entity => {
    const pivot = new pc.Entity(`Companion_${side}_Arm_pivot`);
    pivot.setLocalPosition(x, 0.34, 0);
    root.addChild(pivot);
    addPart(pivot, `Companion_${side}_Arm_Socket`, "sphere", shirt, new pc.Vec3(0, 0, 0), new pc.Vec3(0.17, 0.17, 0.17));
    addPart(pivot, `Companion_${side}_Arm`, "capsule", overalls, new pc.Vec3(0, -0.2, 0), new pc.Vec3(0.14, 0.46, 0.14));
    addPart(pivot, `Companion_${side}_Hand`, "sphere", skin, new pc.Vec3(0, -0.44, -0.02), new pc.Vec3(0.13, 0.15, 0.13));
    // Hi-vis band on the right sleeve only, so her front and back both show one.
    if (side === "Right") {
      addPart(pivot, "Companion_Right_Sleeve_Band", "box", band, new pc.Vec3(0, -0.15, 0), new pc.Vec3(0.15, 0.05, 0.15));
    }
    return pivot;
  };

  const leg = (side: "Left" | "Right", x: number): pc.Entity => {
    const pivot = new pc.Entity(`Companion_${side}_Leg_pivot`);
    pivot.setLocalPosition(x, -0.24, 0);
    root.addChild(pivot);
    addPart(pivot, `Companion_${side}_Hip`, "sphere", overalls, new pc.Vec3(0, 0, 0), new pc.Vec3(0.22, 0.2, 0.22));
    addPart(pivot, `Companion_${side}_Leg`, "capsule", overalls, new pc.Vec3(0, -0.17, 0), new pc.Vec3(0.19, 0.38, 0.19));
    addPart(pivot, `Companion_${side}_Boot`, "box", boot, new pc.Vec3(0, -0.39, -0.06), new pc.Vec3(0.22, 0.13, 0.33));
    return pivot;
  };

  const rig = {
    root,
    head,
    leftArm: arm("Left", -0.24),
    rightArm: arm("Right", 0.24),
    leftLeg: leg("Left", -0.12),
    rightLeg: leg("Right", 0.12)
  };

  // A real body, when one is configured. The procedural parts above stay as the fallback
  // and are hidden only once the model is actually in the scene, so a broken or missing
  // GLB leaves Lilian as she was rather than removing her from the game.
  if (COMPANION_MODEL_URL) attachModel(root, [...root.children] as pc.Entity[]);

  return rig;
}

/**
 * The one line that swaps Lilian's body. The import pipeline writes the file; this
 * constant is the whole change. Null keeps the procedural rig.
 */
export const COMPANION_MODEL_URL: string | null = "/models/nf_companion_v2.glb";

/** Height her body is fitted to, measured from the feet. */
const COMPANION_MODEL_HEIGHT = 1.72;

/** Her entity's origin sits at hip height, so the model is offset inside it. */
const COMPANION_HIP_HEIGHT = 0.78;

/** Set once her model is in the scene, so the animator knows to stop driving pivots. */
let modelAnim: pc.AnimComponent | null = null;
let modelClipNames: string[] = [];
let currentClip: string | null = null;

/** Set while the floor is being measured, so she cannot drift into idle mid-window. */
let pinnedClip: string | null = null;

/** True once a real body is driving her instead of the primitive pivots. */
export function companionHasModel(): boolean {
  return modelAnim !== null;
}

/**
 * Her clip playback, driven by the same state the procedural animator uses: idle, walk,
 * and the faster locomotion clip when she is hurrying. There is no separate run clip for
 * her, and inventing one would be a lie about what the animation library contains.
 */
export function updateCompanionClips(moving: boolean, speedRatio: number, frozen: boolean): void {
  if (!modelAnim) return;
  if (pinnedClip) {
    if (currentClip !== pinnedClip) {
      currentClip = pinnedClip;
      modelAnim.baseLayer?.play(pinnedClip);
    }
    return;
  }
  // Only a scripted pin freezes her. Reduce Motion used to freeze her too, which held her pose
  // while she walked to catch up: a 100% foot slide, on the character who is beside him for most of
  // the game, for exactly the players who asked for less on-screen motion. Her stride is matched to
  // the ground she covers (below), and comfort settings do not touch a locomotion cycle.
  if (frozen) {
    modelAnim.enabled = false;
    return;
  }
  if (!modelAnim.enabled) modelAnim.enabled = true;
  const chase = resolveClipName(modelClipNames, "chase").clip;
  const walk = resolveClipName(modelClipNames, "walk").clip;
  // A hurry with no hurry clip is the walk played faster. Returning with no clip at all is
  // how she ended up sprinting to catch up while the idle loop played under her.
  const hurrying = moving && speedRatio > 0.55;
  const wanted = !moving ? resolveClipName(modelClipNames, "idle").clip : hurrying ? chase ?? walk : walk;
  if (!wanted) return;
  if (currentClip !== wanted) {
    currentClip = wanted;
    modelAnim.baseLayer?.play(wanted);
  }
  // HER FEET, KEYED BY CLIP NAME AND NOT BY BODY. Each clip covers a fixed amount of ground per
  // cycle, so the ratio that stops her sliding is the speed she is actually travelling at divided by
  // the ground her clip covers at speed 1.0. Keyed by clip name, so the next body swap inherits it:
  // these clips came from the UAL library and the other characters play the same names.
  const ground = COMPANION_CLIP_GROUND_SPEED[wanted] ?? 0;
  const desired = hurrying ? COMPANION_CATCH_UP_SPEED : COMPANION_WALK_SPEED;
  modelAnim.speed = ground > 0.01 ? Math.min(3, Math.max(0.4, desired / ground)) : 1;
}

/**
 * Metres per second each clip covers at playback speed 1.0, measured by the survivor lane from the
 * files with scripts/clip-stride.py and reported with the model. A clip with no row keeps speed 1.
 */
export const COMPANION_CLIP_GROUND_SPEED: Record<string, number> = {
  Idle_Loop: 0,
  Walk_Loop: 0.596,
  Jog_Fwd_Loop: 1.541,
  Hit_Chest: 0
};

/** Her movement speeds, from CompanionSystem. Kept here so the ratio above can be computed without
 * threading a new argument through four call sites; if those constants move, these move with them. */
const COMPANION_WALK_SPEED = 1.75;
const COMPANION_CATCH_UP_SPEED = 3.1;

function attachModel(root: pc.Entity, primitives: pc.Entity[]): void {
  const app = pc.Application.getApplication() as pc.Application | null;
  if (!app || !COMPANION_MODEL_URL) return;
  app.assets.loadFromUrl(assetUrl(COMPANION_MODEL_URL), "container", (error, asset) => {
    if (error || !asset?.resource) {
      console.warn(`[companion] ${COMPANION_MODEL_URL} failed to load, keeping the procedural body`, error);
      return;
    }
    const container = asset.resource as pc.ContainerResource;
    const model = container.instantiateRenderEntity();
    model.name = "Companion_Model";
    root.addChild(model);
    // The imported body faces +Z; the rig convention is -Z, so the model is reconciled here.
    model.setLocalEulerAngles(0, 180, 0);

    // Fit by measured height and stand the feet on the floor, the same way the player
    // body and the monsters are fitted. A replacement body rarely arrives at the right size.
    const instances: pc.MeshInstance[] = [];
    const walk = (node: pc.Entity): void => {
      if (node.render?.meshInstances) instances.push(...node.render.meshInstances);
      for (const child of node.children) walk(child as pc.Entity);
    };
    walk(model);
    // Same fault as the survivor's: an imported body casts no shadow until something says so, and
    // a companion with no contact shadow reads as a cardboard cut-out standing beside a person.
    for (const instance of instances) {
      instance.castShadow = true;
      instance.receiveShadow = true;
    }
    // The same opaque alpha pass the player gets, for the same reason: an imported body declares
    // every material BLEND, and a blended garment has no depth write. Keyed on the declaration, so
    // a material that really is transparent becomes a cutout instead of drawing opaque.
    applyOpaqueAlphaPassTo(instances);
    let minY = Infinity;
    let maxY = -Infinity;
    for (const instance of instances) {
      const box = instance.aabb;
      if (!box) continue;
      minY = Math.min(minY, box.getMin().y);
      maxY = Math.max(maxY, box.getMax().y);
    }
    // Height comes from the file's rest pose, which is what a static AABB describes. The
    // floor contact does not: it is measured again below, from the pose the animation drives,
    // because the offset that stood her on the floor in the rest pose left her a hand's width
    // above it in the walk.
    // The offset is the distance from the model's lowest point to the floor, and the old line
    // spent a world-space measurement as if it were a local one: -(minY - HIP) came out at
    // about zero for a body whose feet were already 0.78 m up, so she hung at hip height.
    // Scaling happens about the entity's origin, so the world minimum after scaling is
    // rootY + scale * (minY - rootY), and the offset that puts it on the floor is its negative.
    const rootY = root.getWorldTransform().getTranslation(new pc.Vec3()).y;
    if (Number.isFinite(minY) && Number.isFinite(maxY) && maxY - minY > 0.01) {
      const scale = COMPANION_MODEL_HEIGHT / (maxY - minY);
      model.setLocalScale(scale, scale, scale);
      model.setLocalPosition(0, -(rootY + scale * (minY - rootY)), 0);
    }
    const restMinY = minY;

    for (const part of primitives) part.enabled = false;

    if (container.animations.length) {
      model.addComponent("anim", { activate: true });
      modelAnim = model.anim as pc.AnimComponent;
      for (const clip of container.animations) {
        const track = clip.resource as pc.AnimTrack;
        const name = track?.name || clip.name;
        modelAnim.assignAnimation(name, track);
        modelClipNames.push(name);
      }
      const mapping = (["idle", "walk", "chase"] as const)
        .map((state) => `${state}=${resolveClipName(modelClipNames, state).clip ?? "MISSING"}`).join(" ");
      console.info(`[companion] clips ${mapping}`);
      const idle = resolveClipName(modelClipNames, "idle").clip;
      const walk = resolveClipName(modelClipNames, "walk").clip;
      // Measure the floor on the walk clip: it is the pose she spends the game in, and a clip
      // whose feet sit higher than idle's would leave her hovering every time she moves.
      const measureOn = walk ?? idle;
      if (measureOn) { currentClip = measureOn; modelAnim.baseLayer?.play(measureOn); }
      const floorWorldY = (): number =>
        root.getWorldTransform().getTranslation(new pc.Vec3()).y - COMPANION_HIP_HEIGHT;
      // A walk's lowest point moves from frame to frame: the swing foot is up, the planted one is
      // down, and the pair swap. One measurement on one frame is a number from a pose she is not
      // in a moment later, which is how she ended up 124 mm off the floor after a single-shot fix.
      // So the driven pose is sampled across a whole cycle, and the model is lowered whenever a
      // new low appears. What it converges on is the cycle's lowest point sitting on the floor.
      // The lowest point of the driven pose moves through a walk - swing foot up, planted foot
      // down, then the pair swap - and it also arrives late, because the anim component starts
      // playing some frames after it is created. So the driven pose is watched for the first
      // seconds and the model is lowered whenever a new low appears, with each measurement
      // converted back to an unshifted frame so a value taken before a correction stays
      // comparable to one taken after it. One measurement, or one taken too early, is how this
      // ended up 124 mm and then 109 mm above the floor on two earlier attempts.
      let applied = 0;
      let cycleLow = Infinity;
      const watch = (until: number, onDone: () => void): void => {
        const tick = (): void => {
          const minY = measureMinWorldY(model);
          // A skin that has not been bound yet reports vertices pushed out by the bones' world
          // transforms - about 1.75 m up for this body - so early frames are not poses at all.
          // Anything that far from the rest measurement is skipped rather than believed.
          const plausible = Number.isFinite(minY) && Math.abs(minY - applied) < 3.0;
          if (plausible) {
            const unshifted = minY - applied;
            if (unshifted < cycleLow - 0.0005) {
              cycleLow = unshifted;
              const correction = floorWorldY() - cycleLow - applied;
              applied += correction;
              const position = model.getLocalPosition();
              model.setLocalPosition(position.x, position.y + correction, position.z);
            }
          }
          if (performance.now() < until) {
            app.on("update", tick);
            return;
          }
          app.off("update", tick);
          onDone();
        };
        app.on("update", tick);
      };
      const settle = (): void => {
        // Hold the walk clip for the whole measurement: she walks up to the player during it and
        // would otherwise settle into idle, and the floor was then measured on a pose she is not
        // standing in when the walk's swing brings her lower.
        pinnedClip = walk ?? idle;
        watch(performance.now() + 25000, () => {
          if (!Number.isFinite(cycleLow)) {
            console.warn(`[companion] ${COMPANION_MODEL_URL}: no skinned bounds to ground from, feet may float`);
            return;
          }
          console.info(`[companion] grounded by ${(-applied).toFixed(3)} m from the driven pose over a walk cycle (rest min y ${Number.isFinite(restMinY) ? restMinY.toFixed(3) : "n/a"}, cycle low ${cycleLow.toFixed(3)}, floor ${floorWorldY().toFixed(3)})`);
          // MEASURE THE CYCLE BY PHASE, NOT BY WALL CLOCK. A window in milliseconds holds however
          // many frames the box manages - one or two under software rendering - and the minimum
          // over two samples is not the minimum over a cycle. That is how a correction measured
          // 5.5 mm one way and the next window found the low 4.8 mm on the other side: the first
          // window never saw the true low, and the body was moved by a number that was not one.
          // Thirty-two phases of the clip's own duration is deterministic at any frame rate, costs
          // nothing, and gives the same answer here as on the phone.
          const sweep = (clip: string | null, phases: number): { low: number; phase: number } => {
            const track = container.animations.find((a) => a.resource?.name === clip)
              ?? container.animations.find((a) => String(a.resource?.name ?? "").toLowerCase().includes(String(clip ?? "").toLowerCase()));
            const duration = track?.resource?.duration ?? 0;
            if (!track || !duration || !clip || !modelAnim?.baseLayer) return { low: NaN, phase: -1 };
            modelAnim.baseLayer.play(clip);
            let low = Infinity;
            let at = -1;
            for (let i = 0; i < phases; i += 1) {
              modelAnim.baseLayer.activeStateCurrentTime = (i / phases) * duration;
              modelAnim.update(0);
              const minY = measureMinWorldY(model);
              if (Number.isFinite(minY) && minY < low) { low = minY; at = i; }
            }
            return { low, phase: at };
          };
          // A millimetre above the floor, not on it: rounding and the next phase should never leave
          // her a fraction under. Floating a millimetre is invisible; sinking is not.
          const TARGET_ABOVE = FLOOR_CHECK_TARGET_ABOVE_M;
          const PHASES = 32;
          const first = sweep(pinnedClip, PHASES);
          if (!Number.isFinite(first.low)) {
            console.warn(`[companion] no skinned bounds to check over ${PHASES} phases of ${String(pinnedClip)}; feet may float`);
            pinnedClip = null;
            return;
          }
          const before = first.low - floorWorldY();
          const correction = floorWorldY() + TARGET_ABOVE - first.low;
          if (Math.abs(correction) > 0.0005) {
            const position = model.getLocalPosition();
            model.setLocalPosition(position.x, position.y + correction, position.z);
            applied += correction;
          }
          const second = sweep(pinnedClip, PHASES);
          const delta = second.low - floorWorldY();
          console.info(`[companion] floor check window ${PHASES} phases of ${(container.animations.find((a) => a.resource?.name === pinnedClip)?.resource?.duration ?? 0).toFixed(3)} s ${String(pinnedClip)} (was ${(before * 1000).toFixed(1)} mm off at phase ${first.phase}, corrected ${(correction * 1000).toFixed(1)} mm to +${(TARGET_ABOVE * 1000).toFixed(0)} mm)`);
          const verdict = floorCheck("companion", delta, `lowest skinned vertex over ${PHASES} phases`, `phase ${second.phase}, floor ${floorWorldY().toFixed(3)}`);
          if (verdict.ok) console.info(verdict.line); else console.warn(verdict.line);
          pinnedClip = null;
          if (idle && currentClip !== idle) { currentClip = idle; modelAnim?.baseLayer?.play(idle); }
        });
      };
      app.once("update", settle);
    }

    console.info(`[companion] model ${COMPANION_MODEL_URL}: ${instances.length} mesh instance(s), ${container.animations.length} clip(s)`);
  });
}

/**
 * Procedural walk for Lilian. The hitch is the point: her right step is shorter and lands
 * softer than her left, so the rhythm alone tells the player it is her coming.
 */
export class CompanionRigAnimator {
  private phase = 0;
  private idleTime = 0;

  update(dt: number, rig: CompanionRig, moving: boolean, speedRatio: number, frozen: boolean): void {
    this.idleTime += dt;
    // A real body brings its own animation. The pivots below stay untouched so the two
    // never fight over the same entity.
    if (companionHasModel()) {
      updateCompanionClips(moving, speedRatio, frozen);
      return;
    }
    // As above: a scripted pin holds her still, a comfort setting does not. The primitive body is
    // only what shows when no model loaded, and it slides the same way if it is frozen mid-walk.
    if (frozen) {
      this.reset(rig);
      return;
    }

    if (moving) {
      this.phase += dt * (5.6 + speedRatio * 2.4);
      const swing = Math.sin(this.phase) * 0.3;
      // Right leg carries 0.8 of the swing and the right foot is the soft one.
      rig.leftLeg.setLocalEulerAngles(swing * 48, 0, 0);
      rig.rightLeg.setLocalEulerAngles(-swing * 0.8 * 48, 0, 0);
      rig.leftArm.setLocalEulerAngles(-swing * 34, 0, 0);
      rig.rightArm.setLocalEulerAngles(swing * 34, 0, 0);
      rig.head.setLocalEulerAngles(Math.sin(this.phase * 2) * 1.4, Math.sin(this.phase * 0.5) * 2, 0);
      return;
    }

    const breath = Math.sin(this.idleTime * 1.4);
    rig.leftArm.setLocalEulerAngles(breath * 2, 0, -3);
    rig.rightArm.setLocalEulerAngles(-breath * 2, 0, 3);
    rig.leftLeg.setLocalEulerAngles(0, 0, 0);
    // Weight on the good leg: the bad one hangs a little and the hip drops.
    rig.rightLeg.setLocalEulerAngles(-4, 0, 2);
    rig.head.setLocalEulerAngles(breath * 1.1, Math.sin(this.idleTime * 0.6) * 3, 0);
  }

  private reset(rig: CompanionRig): void {
    rig.head.setLocalEulerAngles(0, 0, 0);
    rig.leftArm.setLocalEulerAngles(0, 0, 0);
    rig.rightArm.setLocalEulerAngles(0, 0, 0);
    rig.leftLeg.setLocalEulerAngles(0, 0, 0);
    rig.rightLeg.setLocalEulerAngles(0, 0, 0);
  }
}
