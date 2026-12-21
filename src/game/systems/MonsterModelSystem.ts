import * as pc from "playcanvas";
import type { MonsterDefinition } from "./MonsterRoster";

export type MonsterMotion = "idle" | "move" | "hunt" | "scare" | "search" | "stun" | "attack" | "death";

interface LoadedMonster {
  anim: pc.AnimComponent;
  clips: string[];
  model: pc.Entity;
  /** Threat cue: two emissive spheres on the head bone, off until the hunt. */
  eyes: pc.Entity[];
  /** Time accumulated between post-animation floor checks. */
  groundingElapsed: number;
  /** Number of bounded corrective adjustments applied to this model. */
  groundingCorrections: number;
}

const reducedMotion = (): boolean => document.documentElement.dataset.reducedMotion === "true";

const normalizeClipName = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]/g, "");

const MOTION_CLIP_ALIASES: Record<MonsterMotion, string[]> = {
  idle: ["idle", "stalker_idle"],
  move: ["walk", "move", "stalker_walk"],
  hunt: ["chase", "run", "hunt", "stalker_run"],
  scare: ["scare", "stalker_attack", "attack"],
  search: ["search", "stalker_search", "walk"],
  stun: ["stun", "stalker_stun", "idle"],
  attack: ["stalker_attack", "attack", "scare"],
  death: ["stalker_death", "death"]
};

/**
 * Loads a generated monster GLB onto its entity and drives the clips by name.
 *
 * The primitive stand-in stays visible until the model is in the scene, so a missing
 * or broken GLB degrades to the old greybox enemy instead of an empty corridor.
 */
export class MonsterModelSystem {
  private readonly loaded = new Map<string, LoadedMonster>();
  private readonly pending = new Map<string, MonsterMotion>();
  private readonly fallbacks = new Map<string, pc.Entity>();
  private readonly failed = new Set<string>();

  constructor(private readonly app: pc.Application, private readonly definitions: MonsterDefinition[]) {}

  /** Build one entity per monster: the loaded model goes inside, the stand-in below it. */
  createEntities(): Map<string, pc.Entity> {
    const entities = new Map<string, pc.Entity>();
    for (const definition of this.definitions) {
      const root = new pc.Entity(`Monster_${definition.id}`);
      root.setPosition(definition.spawn.x, 0, definition.spawn.z);
      root.setEulerAngles(0, definition.yaw, 0);
      this.app.root.addChild(root);
      this.fallbacks.set(definition.id, this.buildFallback(root, definition));
      entities.set(definition.id, root);
      this.load(definition, root);
    }
    return entities;
  }

  /**
   * Dress an entity the game already owns instead of spawning one. The AI antagonist is
   * moved by StalkerAISystem, so it brings its own entity, position and rotation; this
   * only hangs the model inside it. The primitive stand-in stays as the fallback until
   * the model is in the scene, so a missing GLB leaves something to run from.
   *
   * offsetY lifts the model inside the entity: the antagonist entity's origin sits at hip
   * height, while the generated models are authored with their origin on the floor.
   */
  mount(definition: MonsterDefinition, root: pc.Entity, offsetY = 0): void {
    const fallback = this.buildFallback(root, definition);
    fallback.setLocalPosition(0, offsetY, 0);
    this.fallbacks.set(definition.id, fallback);
    this.load(definition, root, offsetY);
  }

  /** A greybox body so the creature exists before, or instead of, its GLB. */
  private buildFallback(root: pc.Entity, definition: MonsterDefinition): pc.Entity {
    const material = new pc.StandardMaterial();
    material.diffuse = new pc.Color(0.24, 0.23, 0.22);
    material.gloss = 0.05;
    material.update();

    const holder = new pc.Entity(`${definition.id}_primitive`);
    root.addChild(holder);
    const height = definition.eyeHeight + 0.25;
    const torso = new pc.Entity(`${definition.id}_primitive_torso`);
    torso.addComponent("render", { type: "capsule", material });
    torso.setLocalPosition(0, height * 0.52, 0);
    torso.setLocalScale(height * 0.24, height * 0.42, height * 0.2);
    holder.addChild(torso);

    const head = new pc.Entity(`${definition.id}_primitive_head`);
    head.addComponent("render", { type: "sphere", material });
    head.setLocalPosition(0, height * 0.92, 0);
    head.setLocalScale(height * 0.13, height * 0.15, height * 0.13);
    holder.addChild(head);
    return holder;
  }

  private load(definition: MonsterDefinition, root: pc.Entity, offsetY = 0): void {
    this.app.assets.loadFromUrl(definition.modelUrl, "container", (error, asset) => {
      if (error || !asset?.resource) {
        this.failed.add(definition.id);
        console.warn(`[monsters] ${definition.id}: model failed to load, keeping primitive`, error);
        return;
      }
      const container = asset.resource as pc.ContainerResource;
      const model = container.instantiateRenderEntity();
      if (definition.preserveSourceMaterials) {
        this.preserveImportedMaterials(model);
      } else {
        this.applyMaterial(model, container, definition);
      }
      model.name = `${definition.id}_model`;
      model.setLocalPosition(0, offsetY, 0);
      model.setLocalScale(definition.scale, definition.scale, definition.scale);
      root.addChild(model);
      // Align the bind pose before the animation component starts playing.
      this.groundModel(model, definition);

      model.addComponent("anim", { activate: true });
      const anim = model.anim as pc.AnimComponent;
      const names: string[] = [];
      for (const clip of container.animations) {
        const track = clip.resource as pc.AnimTrack;
        const name = track?.name || clip.name;
        anim.assignAnimation(name, track);
        names.push(name);
      }
      const fallback = this.fallbacks.get(definition.id);
      if (fallback) fallback.enabled = false;

      const eyes = this.buildEyes(model, definition);
      const entry: LoadedMonster = {
        anim,
        clips: names,
        model,
        eyes,
        groundingElapsed: 0,
        groundingCorrections: 0
      };
      this.loaded.set(definition.id, entry);
      const wanted = this.pending.get(definition.id) ?? "idle";
      this.pending.delete(definition.id);
      this.playClip(definition, entry, wanted);
      console.info(`[monsters] ${definition.id}: loaded clips ${names.join(", ")}`);
    });
  }

  /** Lowest point of the model's posed geometry in world space, or Infinity if nothing measures. */
  private measureMinWorldY(model: pc.Entity): number {
    const instances: pc.MeshInstance[] = [];
    const walk = (entity: pc.Entity): void => {
      if (entity.render?.meshInstances) instances.push(...entity.render.meshInstances);
      for (const child of entity.children) {
        if (child instanceof pc.Entity) walk(child);
      }
    };
    walk(model);

    let minWorldY = Infinity;
    for (const instance of instances) {
      const skinned = this.skinnedMinWorldY(instance);
      if (skinned !== null) {
        minWorldY = Math.min(minWorldY, skinned);
        continue;
      }
      const box = instance.aabb;
      if (box) minWorldY = Math.min(minWorldY, box.getMin().y);
    }
    return minWorldY;
  }

  /**
   * Measure the lowest vertex after applying the current bone transforms and inverse bind pose.
   * The static mesh AABB is a rest-pose bound and can miss a dipping animated foot.
   */
  private skinnedMinWorldY(instance: pc.MeshInstance): number | null {
    const skinInstance = instance.skinInstance;
    const mesh = instance.mesh;
    const skin = skinInstance?.skin;
    if (!skinInstance || !mesh || !skin?.inverseBindPose?.length) return null;

    const vertexBuffer = mesh.vertexBuffer;
    const format = vertexBuffer?.format;
    const storage = vertexBuffer?.storage;
    if (!vertexBuffer || !format || !storage) return null;

    const element = (name: string) => format.elements.find((entry) => entry.name === name);
    const position = element("POSITION") ?? element("position");
    const indices = element("BLENDINDICES") ?? element("skinIndex");
    const weights = element("BLENDWEIGHT") ?? element("skinWeight");
    if (!position || !indices || !weights) return null;

    const matrices = skinInstance.bones.map((bone, index) => {
      const matrix = new pc.Mat4();
      matrix.mul2(bone.getWorldTransform(), skin.inverseBindPose[index]);
      return matrix.data;
    });
    const view = new DataView(storage);
    const stride = format.size;
    const indexSize = indices.dataType === pc.TYPE_UINT8 ? 1 : indices.dataType === pc.TYPE_UINT16 ? 2 : 4;
    const readIndex = (offset: number): number =>
      indexSize === 1 ? view.getUint8(offset)
        : indexSize === 2 ? view.getUint16(offset, true)
          : view.getUint32(offset, true);

    let minY = Infinity;
    for (let vertex = 0; vertex < vertexBuffer.numVertices; vertex += 1) {
      const base = vertex * stride;
      const x = view.getFloat32(base + position.offset, true);
      const y = view.getFloat32(base + position.offset + 4, true);
      const z = view.getFloat32(base + position.offset + 8, true);
      let skinnedY = 0;
      let totalWeight = 0;
      for (let slot = 0; slot < 4; slot += 1) {
        const weight = view.getFloat32(base + weights.offset + slot * 4, true);
        if (!weight) continue;
        const boneIndex = readIndex(base + indices.offset + slot * indexSize);
        const matrix = matrices[boneIndex];
        if (!matrix) continue;
        skinnedY += weight * (matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13]);
        totalWeight += weight;
      }
      if (!totalWeight) skinnedY = y;
      if (skinnedY < minY) minY = skinnedY;
    }
    return Number.isFinite(minY) ? minY : null;
  }

  /** Place the loaded model's lowest measured point on the level's y=0 floor. */
  private groundModel(model: pc.Entity, definition: MonsterDefinition): void {
    const minWorldY = this.measureMinWorldY(model);
    if (!Number.isFinite(minWorldY)) return;
    const correction = -minWorldY;
    if (Math.abs(correction) < 0.001) return;
    const position = model.getLocalPosition();
    model.setLocalPosition(position.x, position.y + correction, position.z);
    console.info(
      `[monsters] ${definition.id}: grounded by ${correction.toFixed(3)} m (mesh min y ${minWorldY.toFixed(3)}, ground 0.000)`
    );
  }

  /**
   * Animation can move a foot below the rest-pose floor after spawn. Sample periodically
   * and correct only meaningful downward penetration; never snap a badly authored rig.
   */
  private correctAnimatedGroundPenetration(id: string, entry: LoadedMonster): void {
    const minWorldY = this.measureMinWorldY(entry.model);
    if (!Number.isFinite(minWorldY)) return;
    const penetration = -minWorldY;
    if (penetration <= 0.012 || penetration > 0.25) return;

    const correction = Math.min(penetration, 0.08);
    const position = entry.model.getLocalPosition();
    entry.model.setLocalPosition(position.x, position.y + correction, position.z);
    entry.groundingCorrections += 1;
    if (entry.groundingCorrections === 1) {
      console.info(
        `[monsters] ${id}: animated floor penetration corrected by ${correction.toFixed(3)} m (measured ${penetration.toFixed(3)} m)`
      );
    }
  }

  /**
   * The material is applied here rather than trusted from the container.
   *
   * PlayCanvas instantiates the render entity before the container's material and
   * texture assets have finished loading, so the mesh can end up on the default
   * white material - which is exactly what made these creatures look like lit
   * mannequins under the torch. Owning the material in code also keeps the atlas
   * texture (the per-part tones) and the tone control in one place.
   */
  /** Keep authored PBR maps (base color, metallic/roughness and normal) on the external Stalker GLB. */
  private preserveImportedMaterials(model: pc.Entity): void {
    const materials = new Set<pc.Material>();
    const collect = (entity: pc.Entity): void => {
      if (entity.render?.meshInstances) {
        for (const instance of entity.render.meshInstances) {
          if (instance.material && !materials.has(instance.material)) {
            materials.add(instance.material);
            instance.material.update();
          }
        }
      }
      for (const child of entity.children) {
        if (child instanceof pc.Entity) collect(child);
      }
    };
    collect(model);
    console.info(`[monsters] stalker: preserved ${materials.size} imported PBR material(s)`);
  }

  private applyMaterial(model: pc.Entity, container: pc.ContainerResource, definition: MonsterDefinition): void {
    const material = new pc.StandardMaterial();
    material.name = `${definition.id}_material`;
    material.useMetalness = false;
    material.gloss = 0.06;
    material.specular = new pc.Color(0.03, 0.03, 0.03);
    const texture = container.textures?.[0]?.resource as pc.Texture | undefined;
    if (texture) material.diffuseMap = texture;
    material.diffuseVertexColor = true;
    const tone = 0.95 * definition.tone;
    material.diffuse = new pc.Color(tone, tone, tone);
    material.update();

    const instances: pc.MeshInstance[] = [];
    const collect = (entity: pc.Entity): void => {
      if (entity.render?.meshInstances) instances.push(...entity.render.meshInstances);
      for (const child of entity.children) {
        if (child instanceof pc.Entity) collect(child);
      }
    };
    collect(model);
    for (const instance of instances) instance.material = material;
    console.info(`[monsters] ${definition.id}: material applied to ${instances.length} mesh instance(s), texture ${texture ? "atlas" : "none"}`);
  }

  /**
   * Eyes are geometry that switches on, not baked faces: the face stays blank until
   * the creature decides it has seen you, and then it has two points of light.
   */
  private buildEyes(model: pc.Entity, definition: MonsterDefinition): pc.Entity[] {
    // The adapted NIGHTFALL asset contains its own chase-only eye mesh under the head bone.
    // Reuse it instead of creating a second pair of procedural eyes.
    const authoredEyes = model.findByName("Stalker_Chase_Eyes") as pc.Entity | null;
    if (authoredEyes) {
      authoredEyes.enabled = false;
      return [authoredEyes];
    }
    const head = model.findByName("head") ?? model.findByName("Stalker_Head");
    if (!head) return [];
    const material = new pc.StandardMaterial();
    material.diffuse = new pc.Color(0.02, 0.02, 0.02);
    material.emissive = new pc.Color(definition.eyeColor[0], definition.eyeColor[1], definition.eyeColor[2]);
    material.useLighting = false;
    material.update();
    const eyes: pc.Entity[] = [];
    for (const sign of [-1, 1]) {
      const eye = new pc.Entity(`${definition.id}_eye_${sign}`);
      eye.addComponent("render", { type: "sphere", material });
      eye.setLocalPosition(sign * definition.eyeLocal.x, definition.eyeLocal.y, definition.eyeLocal.z);
      eye.setLocalScale(0.052, 0.026, 0.024);
      eye.enabled = false;
      head.addChild(eye);
      eyes.push(eye);
    }
    return eyes;
  }

  /** True when the generated model is in the scene (not the greybox stand-in). */
  isModelLoaded(id: string): boolean {
    return this.loaded.has(id);
  }

  hasFailed(id: string): boolean {
    return this.failed.has(id);
  }

  setMotion(id: string, motion: MonsterMotion, speed = 1): void {
    const entry = this.loaded.get(id);
    if (!entry) {
      this.pending.set(id, motion);
      return;
    }
    this.playClip(this.definitions.find((d) => d.id === id)!, entry, motion, speed);
  }

  private playClip(definition: MonsterDefinition, entry: LoadedMonster, motion: MonsterMotion, speed = 1): void {
    const gait = definition.gait;
    const wanted = motion === "hunt" ? gait.huntClip
      : motion === "move" ? gait.moveClip
        : motion === "scare" ? gait.scareClip
          : motion === "idle" ? gait.idleClip
            : motion;
    const candidates = [wanted, ...MOTION_CLIP_ALIASES[motion]].map(normalizeClipName);
    const clipName = entry.clips.find((name) => candidates.includes(normalizeClipName(name)))
      ?? entry.clips[0];
    if (!clipName) return;
    // Reduced Motion calms the animation instead of removing it: the creature still
    // moves, it just stops being busy about it.
    const calm = reducedMotion() ? 0.22 : 1;
    const rate = (motion === "idle" ? 1 : speed) * calm;
    entry.anim.speed = rate;
    for (const eye of entry.eyes) eye.enabled = motion === "hunt" || motion === "scare" || motion === "attack";
    const layer = entry.anim.baseLayer;
    if (!layer) return;
    if (layer.activeState === clipName) return;
    if (layer.states.includes(clipName)) {
      layer.transition(clipName, 0.25);
    } else {
      layer.play(clipName);
    }
  }

  /**
   * Keep animation speed responsive while checking animated floor contact at a throttled rate.
   * Five models at ~5 Hz is materially cheaper than scanning every skinned vertex every frame.
   */
  update(dt: number): void {
    const calm = reducedMotion() ? 0.22 : 1;
    const elapsed = Math.min(Math.max(dt, 0), 0.25);
    for (const [id, entry] of this.loaded) {
      if (entry.anim.speed === 0) entry.anim.speed = calm;
      entry.groundingElapsed += elapsed;
      if (entry.groundingElapsed < 0.18) continue;
      entry.groundingElapsed = 0;
      this.correctAnimatedGroundPenetration(id, entry);
    }
  }

  destroy(): void {
    this.loaded.clear();
    this.fallbacks.clear();
  }
}
