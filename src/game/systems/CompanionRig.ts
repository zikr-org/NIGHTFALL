import * as pc from "playcanvas";

import { resolveClipName } from "./clipNames";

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
export const COMPANION_MODEL_URL: string | null = "/models/nf_companion_quaternius.glb";

/** Height her body is fitted to, measured from the feet. */
const COMPANION_MODEL_HEIGHT = 1.72;

/** Her entity's origin sits at hip height, so the model is offset inside it. */
const COMPANION_HIP_HEIGHT = 0.78;

/** Set once her model is in the scene, so the animator knows to stop driving pivots. */
let modelAnim: pc.AnimComponent | null = null;
let modelClipNames: string[] = [];
let currentClip: string | null = null;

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
  if (document.documentElement.dataset.reducedMotion === "true" || frozen) {
    modelAnim.enabled = false;
    return;
  }
  if (!modelAnim.enabled) modelAnim.enabled = true;
  const hurry = resolveClipName(modelClipNames, "chase").clip;
  const wanted = !moving ? resolveClipName(modelClipNames, "idle").clip
    : speedRatio > 0.55 ? hurry : resolveClipName(modelClipNames, "walk").clip;
  if (!wanted) return;
  if (currentClip !== wanted) {
    currentClip = wanted;
    modelAnim.baseLayer?.play(wanted);
  }
}

function attachModel(root: pc.Entity, primitives: pc.Entity[]): void {
  const app = pc.Application.getApplication() as pc.Application | null;
  if (!app || !COMPANION_MODEL_URL) return;
  app.assets.loadFromUrl(COMPANION_MODEL_URL, "container", (error, asset) => {
    if (error || !asset?.resource) {
      console.warn(`[companion] ${COMPANION_MODEL_URL} failed to load, keeping the procedural body`, error);
      return;
    }
    const container = asset.resource as pc.ContainerResource;
    const model = container.instantiateRenderEntity();
    model.name = "Companion_Model";
    root.addChild(model);

    // Fit by measured height and stand the feet on the floor, the same way the player
    // body and the monsters are fitted. A replacement body rarely arrives at the right size.
    const instances: pc.MeshInstance[] = [];
    const walk = (node: pc.Entity): void => {
      if (node.render?.meshInstances) instances.push(...node.render.meshInstances);
      for (const child of node.children) walk(child as pc.Entity);
    };
    walk(model);
    let minY = Infinity;
    let maxY = -Infinity;
    for (const instance of instances) {
      const box = instance.aabb;
      if (!box) continue;
      minY = Math.min(minY, box.getMin().y);
      maxY = Math.max(maxY, box.getMax().y);
    }
    if (Number.isFinite(minY) && Number.isFinite(maxY) && maxY - minY > 0.01) {
      const scale = COMPANION_MODEL_HEIGHT / (maxY - minY);
      model.setLocalScale(scale, scale, scale);
      model.setLocalPosition(0, -(minY - COMPANION_HIP_HEIGHT) * scale, 0);
    }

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
      if (idle) { currentClip = idle; modelAnim.baseLayer?.play(idle); }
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
    if (document.documentElement.dataset.reducedMotion === "true" || frozen) {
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
