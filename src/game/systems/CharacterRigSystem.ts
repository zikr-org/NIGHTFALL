import * as pc from "playcanvas";

export interface ProceduralCharacterRig {
  root: pc.Entity;
  head: pc.Entity;
  leftArm: pc.Entity;
  rightArm: pc.Entity;
  leftLeg: pc.Entity;
  rightLeg: pc.Entity;
  eyes: pc.Entity[];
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

function limb(
  root: pc.Entity,
  name: string,
  x: number,
  y: number,
  upper: pc.StandardMaterial,
  lower: pc.StandardMaterial,
  isArm: boolean
): pc.Entity {
  const pivot = new pc.Entity(`${name}_pivot`);
  pivot.setLocalPosition(x, y, 0);
  root.addChild(pivot);
  const length = isArm ? 0.53 : 0.4;
  // The shoulder/hip ball sits on the pivot so the limb reads as attached to the torso
  // instead of floating beside it.
  addPart(pivot, `${name}_socket`, "sphere", upper, new pc.Vec3(0, 0, 0),
    new pc.Vec3(isArm ? 0.22 : 0.26, isArm ? 0.22 : 0.24, isArm ? 0.22 : 0.26));
  addPart(pivot, `${name}_upper`, "capsule", upper, new pc.Vec3(0, -length * 0.4, 0),
    new pc.Vec3(isArm ? 0.17 : 0.23, isArm ? 0.55 : 0.4, isArm ? 0.17 : 0.22));
  addPart(pivot, `${name}_joint`, "sphere", lower, new pc.Vec3(0, -length * 0.83, 0),
    new pc.Vec3(isArm ? 0.16 : 0.22, isArm ? 0.17 : 0.2, isArm ? 0.16 : 0.21));
  if (!isArm) {
    addPart(pivot, `${name}_boot`, "box", lower, new pc.Vec3(0, -length, -0.09), new pc.Vec3(0.28, 0.16, 0.42));
  } else {
    // Overlap the wrist with the forearm so the hand is part of the arm, not a loose sphere.
    addPart(pivot, `${name}_cuff`, "sphere", upper, new pc.Vec3(0, -length * 0.94, -0.01),
      new pc.Vec3(0.18, 0.14, 0.18));
    addPart(pivot, `${name}_hand`, "sphere", lower, new pc.Vec3(0, -length * 1.02, -0.03),
      new pc.Vec3(0.17, 0.2, 0.18));
  }
  return pivot;
}

/** Build a self-contained, original low-poly humanoid from shared PlayCanvas primitives. */
export function createProceduralCharacter(root: pc.Entity, archetype: "player" | "stalker"): ProceduralCharacterRig {
  const player = archetype === "player";
  const skin = makeMaterial(player ? new pc.Color(0.5, 0.38, 0.32) : new pc.Color(0.16, 0.14, 0.15));
  const cloth = makeMaterial(player ? new pc.Color(0.3, 0.36, 0.39) : new pc.Color(0.27, 0.29, 0.28));
  const clothDark = makeMaterial(player ? new pc.Color(0.13, 0.16, 0.18) : new pc.Color(0.11, 0.12, 0.12));
  const trim = makeMaterial(player ? new pc.Color(0.42, 0.32, 0.22) : new pc.Color(0.34, 0.32, 0.27));
  const faceMaterial = makeMaterial(player ? new pc.Color(0.42, 0.3, 0.26) : new pc.Color(0.055, 0.04, 0.045));
  const eyeMaterial = makeMaterial(new pc.Color(0.2, 0.035, 0.02), 0, new pc.Color(0.32, 0.015, 0.004));

  if (player) {
    addPart(root, "Player_Jacket", "capsule", cloth, new pc.Vec3(0, 0.02, 0), new pc.Vec3(0.57, 0.76, 0.38));
    addPart(root, "Player_Shirt", "box", trim, new pc.Vec3(0, 0.09, -0.205), new pc.Vec3(0.13, 0.48, 0.035));
    addPart(root, "Player_Belt", "box", clothDark, new pc.Vec3(0, -0.39, 0), new pc.Vec3(0.48, 0.09, 0.35));
  } else {
    addPart(root, "Stalker_Torn_Gown", "capsule", cloth, new pc.Vec3(0, 0.13, 0), new pc.Vec3(0.53, 0.76, 0.37));
    addPart(root, "Stalker_Shoulder_Shroud", "box", clothDark, new pc.Vec3(0, 0.52, -0.015), new pc.Vec3(0.78, 0.18, 0.44));
    addPart(root, "Stalker_Chest_Seam", "box", trim, new pc.Vec3(0, 0.15, -0.2), new pc.Vec3(0.11, 0.58, 0.035));
  }

  const head = new pc.Entity(player ? "Player_Head_Pivot" : "Stalker_Head_Pivot");
  head.setLocalPosition(0, player ? 0.58 : 0.83, 0);
  root.addChild(head);
  addPart(head, player ? "Player_Face" : "Stalker_Mask", "sphere", faceMaterial,
    new pc.Vec3(0, 0.08, -0.045), new pc.Vec3(player ? 0.29 : 0.3, player ? 0.34 : 0.36, 0.28));
  if (player) {
    addPart(head, "Player_Hair", "sphere", clothDark, new pc.Vec3(0, 0.24, -0.025), new pc.Vec3(0.3, 0.2, 0.29));
    addPart(head, "Player_Collar", "box", trim, new pc.Vec3(0, -0.19, 0.01), new pc.Vec3(0.32, 0.09, 0.3));
  } else {
    addPart(head, "Stalker_Forehead_Shadow", "box", clothDark, new pc.Vec3(0, 0.23, -0.075), new pc.Vec3(0.38, 0.13, 0.32));
  }

  const eyes: pc.Entity[] = [];
  for (const x of [-0.105, 0.105]) {
    const eye = addPart(head, player ? "Player_Eye" : "Stalker_Eye", "sphere", player ? clothDark : eyeMaterial,
      new pc.Vec3(x, 0.115, -0.292), new pc.Vec3(0.065, 0.034, 0.025));
    eyes.push(eye);
  }
  if (player) {
    addPart(head, "Player_Nose", "box", faceMaterial, new pc.Vec3(0, 0.045, -0.31), new pc.Vec3(0.055, 0.1, 0.07));
  }

  const leftArm = limb(root, player ? "Player_Left_Arm" : "Stalker_Left_Arm", -0.3, 0.4, cloth, skin, true);
  const rightArm = limb(root, player ? "Player_Right_Arm" : "Stalker_Right_Arm", 0.3, 0.4, cloth, skin, true);
  const leftLeg = limb(root, player ? "Player_Left_Leg" : "Stalker_Left_Leg", -0.16, -0.25, clothDark, trim, false);
  const rightLeg = limb(root, player ? "Player_Right_Leg" : "Stalker_Right_Leg", 0.16, -0.25, clothDark, trim, false);
  if (!player) {
    addPart(root, "Stalker_Left_Torn_Cuff", "box", trim, new pc.Vec3(-0.37, -0.1, 0), new pc.Vec3(0.2, 0.15, 0.25));
    addPart(root, "Stalker_Right_Torn_Cuff", "box", trim, new pc.Vec3(0.37, 0.05, 0), new pc.Vec3(0.2, 0.16, 0.25));
  }

  // The threat cue is deliberately restrained while patrolling; the AI enables it only in chase.
  for (const eye of eyes) eye.enabled = false;
  return { root, head, leftArm, rightArm, leftLeg, rightLeg, eyes };
}

/**
 * Lightweight procedural animation for the player rig; all motion stops under Reduced
 * Motion. The antagonist used to be animated here too; it now renders the generated model
 * through MonsterModelSystem, so its motion comes from the GLB's clips instead.
 */
export class CharacterRigSystem {
  private elapsed = 0;
  private readonly rigMaterials = new Map<pc.Entity, pc.StandardMaterial[]>();
  private readonly rigOpacity = new Map<pc.Entity, number>();

  constructor(private readonly playerRig: ProceduralCharacterRig) {
    this.materialsFor(playerRig.root);
    this.rigOpacity.set(playerRig.root, 1);
  }

  /**
   * A rig's own materials, collected once. Each character builds its own, so fading one rig
   * cannot touch another.
   */
  private materialsFor(root: pc.Entity): pc.StandardMaterial[] {
    const existing = this.rigMaterials.get(root);
    if (existing) return existing;
    const materials: pc.StandardMaterial[] = [];
    const collect = (entity: pc.Entity): void => {
      const render = entity.render;
      if (render) {
        for (const meshInstance of render.meshInstances) {
          const material = meshInstance.material as pc.StandardMaterial;
          if (material && materials.indexOf(material) === -1) materials.push(material);
        }
      }
      for (const child of entity.children) collect(child as pc.Entity);
    };
    collect(root);
    this.rigMaterials.set(root, materials);
    return materials;
  }

  /**
   * Fades one character rig, 1 = fully visible, 0 = gone. Used when the camera ends up so close
   * to a body that it would fill the frame. Every character goes through this, so a second body
   * beside the player cannot stay opaque while the player's fades.
   */
  setRigOpacity(rig: { root: pc.Entity }, value: number): void {
    const clamped = Math.max(0, Math.min(1, value));
    const current = this.rigOpacity.get(rig.root) ?? 1;
    if (Math.abs(clamped - current) < 0.01) return;
    this.rigOpacity.set(rig.root, clamped);
    const solid = clamped >= 0.995;
    for (const material of this.materialsFor(rig.root)) {
      material.opacity = clamped;
      material.blendType = solid ? pc.BLEND_NONE : pc.BLEND_NORMAL;
      material.depthWrite = solid;
      material.update();
    }
  }

  /** Fades the player rig, and stops drawing it entirely once it is gone. */
  setPlayerOpacity(value: number): void {
    this.setRigOpacity(this.playerRig, value);
    this.playerRig.root.enabled = (this.rigOpacity.get(this.playerRig.root) ?? 1) > 0.02;
  }

  /** Current rig opacity, for tests. */
  get playerOpacityValue(): number {
    return this.rigOpacity.get(this.playerRig.root) ?? 1;
  }

  update(dt: number, playerMoving: boolean, playerRunning: boolean): void {
    this.elapsed += dt;
    if (document.documentElement.dataset.reducedMotion === "true") {
      this.resetMotion(this.playerRig);
      return;
    }

    const playerPhase = this.elapsed * (playerRunning ? 10.5 : 6.5);
    const playerStride = playerMoving ? Math.sin(playerPhase) * (playerRunning ? 0.62 : 0.34) : 0;
    this.setStride(this.playerRig, playerStride, playerStride * 0.84);
    this.playerRig.head.setLocalEulerAngles(Math.sin(this.elapsed * 1.1) * 1.2, Math.sin(this.elapsed * 0.7) * 1.8, 0);
  }

  private setStride(rig: ProceduralCharacterRig, legs: number, arms: number): void {
    rig.leftLeg.setLocalEulerAngles(legs * 48, 0, 0);
    rig.rightLeg.setLocalEulerAngles(-legs * 48, 0, 0);
    rig.leftArm.setLocalEulerAngles(-arms * 44, 0, 0);
    rig.rightArm.setLocalEulerAngles(arms * 44, 0, 0);
  }

  private resetMotion(rig: ProceduralCharacterRig): void {
    rig.head.setLocalEulerAngles(0, 0, 0);
    rig.leftArm.setLocalEulerAngles(0, 0, 0);
    rig.rightArm.setLocalEulerAngles(0, 0, 0);
    rig.leftLeg.setLocalEulerAngles(0, 0, 0);
    rig.rightLeg.setLocalEulerAngles(0, 0, 0);
    rig.eyes.forEach((eye) => { eye.enabled = false; });
  }
}
