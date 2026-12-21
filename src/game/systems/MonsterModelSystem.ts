import * as pc from "playcanvas";
import type { MonsterDefinition } from "./MonsterRoster";

export type MonsterMotion = "idle" | "move" | "hunt" | "scare";

interface LoadedMonster {
  anim: pc.AnimComponent;
  clips: string[];
  model: pc.Entity;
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

  private load(definition: MonsterDefinition, root: pc.Entity): void {
    this.app.assets.loadFromUrl(definition.modelUrl, "container", (error, asset) => {
      if (error || !asset?.resource) {
        this.failed.add(definition.id);
        console.warn(`[monsters] ${definition.id}: model failed to load, keeping primitive`, error);
        return;
      }
      const container = asset.resource as pc.ContainerResource;
      const model = container.instantiateRenderEntity();
      model.name = `${definition.id}_model`;
      model.setLocalPosition(0, 0, 0);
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

      const entry: LoadedMonster = { anim, clips: names, model };
      this.loaded.set(definition.id, entry);
      const wanted = this.pending.get(definition.id) ?? "idle";
      this.pending.delete(definition.id);
      this.playClip(definition, entry, wanted);
      console.info(`[monsters] ${definition.id}: loaded clips ${names.join(", ")}`);
    });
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
