import * as pc from "playcanvas";
import type { MonsterDefinition } from "./MonsterRoster";

export type MonsterMotion = "idle" | "move" | "hunt" | "scare";

interface LoadedMonster {
  anim: pc.AnimComponent;
  clips: string[];
  model: pc.Entity;
  /** Threat cue: two emissive spheres on the head bone, off until the hunt. */
  eyes: pc.Entity[];
}

const reducedMotion = (): boolean => document.documentElement.dataset.reducedMotion === "true";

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
      this.applyMaterial(model, container, definition);
      model.name = `${definition.id}_model`;
      model.setLocalPosition(0, offsetY, 0);
      model.setLocalScale(definition.scale, definition.scale, definition.scale);
      root.addChild(model);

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
      const entry: LoadedMonster = { anim, clips: names, model, eyes };
      this.loaded.set(definition.id, entry);
      const wanted = this.pending.get(definition.id) ?? "idle";
      this.pending.delete(definition.id);
      this.playClip(definition, entry, wanted);
      console.info(`[monsters] ${definition.id}: loaded clips ${names.join(", ")}`);
    });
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
    const head = model.findByName("head");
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
          : gait.idleClip;
    const clipName = entry.clips.includes(wanted) ? wanted : entry.clips[0];
    if (!clipName) return;
    // Reduced Motion calms the animation instead of removing it: the creature still
    // moves, it just stops being busy about it.
    const calm = reducedMotion() ? 0.22 : 1;
    const rate = (motion === "idle" ? 1 : speed) * calm;
    entry.anim.speed = rate;
    for (const eye of entry.eyes) eye.enabled = motion === "hunt" || motion === "scare";
    const layer = entry.anim.baseLayer;
    if (!layer) return;
    if (layer.activeState === clipName) return;
    if (layer.states.includes(clipName)) {
      layer.transition(clipName, 0.25);
    } else {
      layer.play(clipName);
    }
  }

  /** Keep every loaded creature's animation rate honest against the clock. */
  update(dt: number): void {
    void dt;
    const calm = reducedMotion() ? 0.22 : 1;
    for (const entry of this.loaded.values()) {
      if (entry.anim.speed === 0) entry.anim.speed = calm;
    }
  }

  destroy(): void {
    this.loaded.clear();
    this.fallbacks.clear();
  }
}
