import * as pc from "playcanvas";
import type { MonsterDefinition } from "./MonsterRoster";
import { resolveClipName } from "./clipNames";
import { applyOpaqueAlphaPassTo } from "./alphaPass";
import { HEAD_TRACK, trackHead } from "./HeadTracking";
import { assetUrl } from "../assetUrl";

export type MonsterMotion = "idle" | "move" | "hunt" | "scare";

/**
 * Per-creature posture, written onto bones AFTER the animation has run.
 *
 * Six creatures share one 52-joint rig and one set of clips, so they differ in mesh and not in
 * posture - measured on the stalker, the LeftHand bone sits within 1.4 cm of the same height in
 * all four clips and the forearm is at 45 degrees in every one. At 3.46 m in a dark corridor a
 * player reads posture before detail, so six bodies in one stance still read as one family.
 *
 * A clip edit would fix that and has bitten this project twice: a re-export is a new file to
 * re-verify, and it changes every creature that shares the clip. This table is the other way.
 * HeadTracking already writes a bone's local rotation every frame on top of the clip - that is
 * what turns the presence's head to follow the player - so the mechanism is proven, and a table
 * can be tuned in one frame while a clip has to be rebuilt.
 *
 * Degrees, local axes. Y is the twist axis on the spine chain on this rig and X/Z carry the
 * clip's own bend, which is why the head tracker touches Y only.
 */
const POSE_OFFSETS: Record<string, { bone: string; euler: [number, number, number] }[]> = {
  // The long arm, hanging instead of bent: it is the hand the player sees first. Plus the stance,
  // which is the only part of this creature that survives at the size he is actually seen.
  //
  // Rotations only, and that is the point: a rotation moves the outline and moves no bone length,
  // so the six clips need no re-fit. The day one of these lines has to become a translation, the
  // clips are in scope again and that is a decision, not an edit.
  //
  // Axes measured off stalker.glb's own node transforms, not guessed: a negative X on a shoulder
  // raises its joint (15 deg lifts the arm root 36-40 mm); negative X on the spine carries the
  // shoulders forward; positive X on a shin folds the foot back and up, which is a bent knee; on
  // the head node X is pitch and Z is the sideways tilt, and neither is written by the head
  // tracker, which owns yaw alone. The two sides never get the same number - a body with one
  // shoulder higher and one knee more bent reads as wrong faster than any proportion.
  stalker: [
    { bone: "mixamorig:LeftArm", euler: [-26, 0, -16] },
    { bone: "mixamorig:LeftForeArm", euler: [-12, 0, 0] },
    // Shoulders up and forward, so the head sits down inside them instead of on top of them.
    { bone: "mixamorig:LeftShoulder", euler: [-20, 0, -5] },
    { bone: "mixamorig:RightShoulder", euler: [-24, 0, 5] },
    // The spine is a curve, not a plumb line, and it leans to one side.
    { bone: "mixamorig:Spine1", euler: [-5, 0, 3] },
    { bone: "mixamorig:Spine2", euler: [-7, 0, 4] },
    // Head down and cocked, permanently, as if listening to something at his feet.
    { bone: "head", euler: [-9, 0, 7] },
    // Knees not locked: the leg line breaks at the joint instead of running to the floor.
    { bone: "mixamorig:LeftUpLeg", euler: [-5, 0, 2] },
    { bone: "mixamorig:LeftLeg", euler: [11, 0, 0] },
    { bone: "mixamorig:RightUpLeg", euler: [-3, 0, -2] },
    { bone: "mixamorig:RightLeg", euler: [8, 0, 0] }
  ],
  // THE FOLD. A body folded over at the waist, arms hanging down its sides, legs still under it.
  //
  // Measured 30 Dec at scale 1.5, blend 0, 3 m, torch lit: silhouette 1.03 m, geometry 1.39 m
  // (upper bound - a skinned MeshInstance aabb is a conservative box, and it reads HIGHER once a
  // limb swings out of the rest envelope, so it is not a fold-depth instrument; the silhouette is).
  // Two columns, never one: silhouette = what reads at 9 m, geometry = the standing body only.
  //
  // Amplitude is the whole point and it is why the first attempt failed: the shipped table asked
  // for 5-6 degrees of spine, which is two pixels of silhouette. 40 and 45 degrees is a fold.
  // Arms need 70 to undo what 40 degrees of spine does to the arm line - at 40 they still point at
  // the ceiling, which reads as a wave, not a fold.
  //
  // Spine only, no knee bend: bending the knees swings the feet up and hangs the body 32 cm in the
  // air, and the penetration corrector cannot help because it only removes penetration - it made
  // it worse by 2.8 cm. A spine fold keeps the feet planted, so this pose needs no root offset and
  // no fight with the corrector.
  //
  // The floor reference is a range, not a point: the contact point moved 3.4 cm between identical
  // runs (-0.069 against -0.103 m). Do not quote a contact height to the millimetre.
  //
  // NOTICE_OFFSETS already interpolates to a near-stand, so the blend from this rest pose to the
  // notice pose is a real unfold - the fold is the shape at 9 m and the head coming up is the beat.
  patient: [
    { bone: "mixamorig:RightArm", euler: [70, 0, -10] },
    { bone: "mixamorig:RightForeArm", euler: [25, 0, 0] },
    // The posture is the whole creature at 9 m, where he is 17 px of head on a 120 px body and a
    // hem is a horizontal line across 20 px. A man standing upright with his arms at his sides is
    // a man standing upright with his arms at his sides: the fix is the spine, the shoulders and
    // where the head sits, all rotations, so no bone length and no clip changes.
    // Direction is deliberate: frail is down and forward with the head hanging, which reads old.
    // Wrong is the torso hunched with the head tipped BACK and cocked, looking up from under a
    // lowered brow. Negative X on a spine leans it forward (the stalker's Spine2 X-15 was +39 mm
    // of shoulder travel forward); negative X on a shoulder lifts the arm root.
    { bone: "mixamorig:Spine1", euler: [-40, 7, 0] },
    { bone: "mixamorig:Spine2", euler: [-45, 6, 0] },
    { bone: "mixamorig:LeftShoulder", euler: [-14, 0, -8] },
    { bone: "mixamorig:RightShoulder", euler: [6, 0, 4] },
    { bone: "mixamorig:Neck", euler: [-25, 0, 4] },
    { bone: "head", euler: [-20, 9, 8] },
    { bone: "mixamorig:LeftArm", euler: [70, 0, -14] },
    { bone: "mixamorig:LeftForeArm", euler: [25, 0, 0] }
  ],
  // The wind's resting twist. The live amount, driven by how often the player looks away, is a
  // separate pass; this is the pose it starts from.
  presence: [
    { bone: "mixamorig:Spine1", euler: [0, 10, 0] },
    { bone: "mixamorig:Spine2", euler: [0, 8, 0] }
  ]
};

/**
 * The pose a creature takes when it has noticed the player. Same shape as POSE_OFFSETS, and the
 * offsets are LERPED between the two tables, never swapped: a creature that snaps from one pose to
 * another reads as a machine, and the whole beat is that a folded thing slowly becomes a man while
 * the player watches it decide.
 *
 * The rest pose is the one a creature is met in. For the patient that is a fold: a metre of curled
 * gown at 9 m, measured at 28.8 px of silhouette, which is why he reads as a bundle and not a man.
 * The notice pose is a near-stand that is still wrong - shoulders unequal, a twist left in the
 * spine - because a fully upright patient is just a man and this creature never is one.
 *
 * A creature with no entry here has no unfold: it holds its rest pose, which is what every creature
 * except the patient does today.
 */
const NOTICE_OFFSETS: Record<string, { bone: string; euler: [number, number, number] }[]> = {
  patient: [
    { bone: "mixamorig:Spine1", euler: [-2, 3, 0] },
    { bone: "mixamorig:Spine2", euler: [-2, 3, 0] },
    { bone: "mixamorig:LeftShoulder", euler: [-6, 0, -4] },
    { bone: "mixamorig:RightShoulder", euler: [3, 0, 2] },
    { bone: "mixamorig:Neck", euler: [-3, 0, 2] },
    { bone: "head", euler: [4, 5, 4] },
    { bone: "mixamorig:LeftArm", euler: [-3, 0, -8] },
    { bone: "mixamorig:RightArm", euler: [-52, 0, -8] },
    { bone: "mixamorig:RightForeArm", euler: [-12, 0, 0] }
  ]
};

/** Bones whose motion leads the unfold: the head arrives before the body, or it is a man getting up. */
const HEAD_LEAD_BONES = ["mixamorig:Neck", "head"];
/** Fraction of the blend at which the head chain has finished. The spine finishes at 1.0. */
const HEAD_LEAD_FRACTION = 0.45;
/** Seconds for a natural unfold. A lunge overrides it with NOTICE_SNAP_SECONDS. */
const NOTICE_SECONDS = 2.0;
const NOTICE_SNAP_SECONDS = 0.15;

interface LoadedMonster {
  anim: pc.AnimComponent;
  clips: string[];
  model: pc.Entity;
  /** The head joint itself, when the rig has one: the presence and the stalker turn it. */
  head?: pc.Entity;
  /** Foot-contact phases of the clip that is playing, as fractions of its cycle. */
  contactPhases: number[];
  /** Clip progress at the last contact read, so a crossing is counted exactly once. */
  contactProgress: number;
  /** Contacts the animation has crossed and the voice has not consumed yet. */
  contactsPending: number;
  /** Time accumulated between post-animation floor checks. */
  groundingElapsed: number;
  /** Keep floor-correction telemetry to one info line per model. */
  groundingCorrections: number;
  /** The model's local Y as the load-time grounding left it: the pose baseline. */
  groundBaseY: number;
  /** Bones this creature's posture table offsets after the animation has run. */
  pose: {
    bone: pc.Entity;
    /** The offset actually applied this frame: lerp(rest, notice, factor). */
    euler: [number, number, number];
    rest: [number, number, number];
    notice: [number, number, number];
    /** True for the neck and head: they run on the lead curve, not the torso curve. */
    lead: boolean;
    written: [number, number, number];
  }[];
  /** 0 = rest pose, 1 = notice pose. Owned here, driven by the state machine. */
  noticeBlend: number;
  noticeTarget: number;
  /** Seconds for the current transition; a lunge sets NOTICE_SNAP_SECONDS. */
  noticeSeconds: number;
  /** Where this body is in its own stride, for the roll and pitch overlay. */
  gaitPhase: number;
}

const reducedMotion = (): boolean => document.documentElement.dataset.reducedMotion === "true";

/** Triangles one creature may spend before it stops being affordable in a browser scene. */
export const TRIANGLE_BUDGET = 150000;

/**
 * Loads a generated monster GLB onto its entity and drives the clips by name.
 *
 * The primitive stand-in is built but hidden: a creature that has not parsed is simply not on
 * screen yet, rather than standing in the room as a grey capsule.
 */
export class MonsterModelSystem {
  private readonly loaded = new Map<string, LoadedMonster>();
  private readonly pending = new Map<string, MonsterMotion>();
  private readonly fallbacks = new Map<string, pc.Entity>();
  private readonly failed = new Set<string>();

  constructor(private readonly app: pc.Application, private readonly definitions: MonsterDefinition[]) {}

  /** Build one entity per monster: the loaded model goes inside, the stand-in below it. */
  /** Roots waiting for the player to come near, so nine GLB parses do not all run at startup. */
  private readonly deferred = new Map<string, { definition: MonsterDefinition; root: pc.Entity }>();

  /**
   * Load a creature's model now rather than waiting for the player to approach. Safe to call
   * twice: the second call is a no-op once the model is in.
   */
  ensureLoaded(id: string): void {
    const pending = this.deferred.get(id);
    if (!pending) return;
    this.deferred.delete(id);
    this.load(pending.definition, pending.root);
  }

  /** How many creatures are still waiting to be loaded. */
  get deferredCount(): number {
    return this.deferred.size;
  }

  createEntities(deferLoads = false): Map<string, pc.Entity> {
    const entities = new Map<string, pc.Entity>();
    for (const definition of this.definitions) {
      const root = new pc.Entity(`Monster_${definition.id}`);
      root.setPosition(definition.spawn.x, definition.spawn.y ?? 0, definition.spawn.z);
      root.setEulerAngles(0, definition.yaw, 0);
      this.app.root.addChild(root);
      this.fallbacks.set(definition.id, this.buildFallback(root, definition));
      entities.set(definition.id, root);
      // Nine GLB parses on the main thread at startup is most of a minute on a phone. The
      // primitive stand-in is already in the scene, so a creature can wait until the player is
      // close enough to see it.
      if (deferLoads) this.deferred.set(definition.id, { definition, root });
      else this.load(definition, root);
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

  /**
   * A greybox body, built and left OFF the screen.
   *
   * It used to stand in the room until the model parsed, and a grey capsule standing in the control
   * room seven seconds after the title tap is the single strongest "this is unfinished" signal in
   * the build: it reads as a placeholder, not as a creature. The guard is what makes hiding it
   * safe - a creature cannot awaken before isModelLoaded, so the capsule was never protecting
   * fairness, only pop-in, and a creature that appears when it is ready is ordinary in games.
   *
   * So it is built (the geometry stays for the failure path and for anything that measures the
   * scene) and it is disabled. Nothing re-enables it except a parse that failed, which logs an
   * error: a failed creature is then invisible AND inert, because the awaken check wants a model,
   * so it cannot hunt the player from nowhere. An empty room is a bug in the build; an invisible
   * hunter is a bug in the game.
   */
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
    // Off the screen from the first frame. See the note on buildFallback.
    holder.enabled = false;
    return holder;
  }

  /**
   * How long a single model load may stay unresolved before it counts as failed. See the note in
   * load(): the alternative is a permanently dead world, which is worse than a missing creature.
   */
  private static readonly LOAD_TIMEOUT_MS = 60_000;

  private load(definition: MonsterDefinition, root: pc.Entity, offsetY = 0): void {
    // Where the time goes, per model, so the load path can be worked on from numbers instead of
    // from the total. "queued to ready" is the fetch plus the container parse and decode; the rest
    // are the steps this file does afterwards, and they are the ones a change here can move.
    const queued = performance.now();
    // A LOAD THAT NEITHER SUCCEEDS NOR CALLS BACK STOPS THE WHOLE GAME. The roster gate
    // (`MonsterDirector.rosterReady`) holds every simulated system shut until each creature is
    // either loaded or failed, and `simulate()` returns at its first line while the gate is closed -
    // so one fetch that hangs leaves the world dead on «بيحمّل…» with no timeout, no error and no way
    // out. On a phone that is indistinguishable from the game freezing.
    //
    // The number: 60 s, which is 1.6x the worst parse measured on the box (37.3 s for the nurse) and
    // far above the 3-7 s the rest of the queue takes. A timeout shorter than a real slow load would
    // delete a creature that would have arrived; one longer than a minute buys nothing a player can
    // wait through anyway.
    let settled = false;
    const giveUp = setTimeout(() => {
      if (settled) return;
      settled = true;
      this.failed.add(definition.id);
      console.error(`[monsters] ${definition.id}: model did not load within ${MonsterModelSystem.LOAD_TIMEOUT_MS / 1000} s; counted as failed so the game can start. The creature will be invisible and inert.`);
    }, MonsterModelSystem.LOAD_TIMEOUT_MS);
    this.app.assets.loadFromUrl(assetUrl(definition.modelUrl), "container", (error, asset) => {
      if (settled) return;
      settled = true;
      clearTimeout(giveUp);
      const ready = performance.now();
      if (error || !asset?.resource) {
        this.failed.add(definition.id);
        // The stand-in stays hidden on failure too. The creature is then invisible and inert -
        // the awaken check wants a model - so this is an error, not a degradation.
        console.error(`[monsters] ${definition.id}: model failed to load; the creature is invisible and cannot awaken`, error);
        return;
      }
      const container = asset.resource as pc.ContainerResource;
      const model = container.instantiateRenderEntity();
      const instantiated = performance.now();
      this.applyMaterial(model, container, definition);
      const materialed = performance.now();
      model.name = `${definition.id}_model`;
      model.setLocalPosition(0, offsetY, 0);
      model.setLocalScale(definition.scale, definition.scale, definition.scale);
      // The imported body faces +Z; the rig convention is -Z, so every creature body is yawed
      // 180 here and modelYawDeg stays as an extra per-creature correction on top.
      model.setLocalEulerAngles(0, 180 + (definition.modelYawDeg ?? 0), 0);
      root.addChild(model);
      // A replacement body rarely arrives at the right size. Fitting by measured height
      // keeps a swap to one number in the definition instead of a guessing game.
      if (definition.targetHeight) {
        const measured = this.measureModelHeight(model);
        if (measured > 0.01) {
          const fit = definition.scale * (definition.targetHeight / measured);
          model.setLocalScale(fit, fit, fit);
          console.info(`[monsters] ${definition.id}: fitted to ${definition.targetHeight} m from ${measured.toFixed(2)} m`);
        } else {
          console.warn(`[monsters] ${definition.id}: could not measure the model to fit ${definition.targetHeight} m, keeping scale ${definition.scale}`);
        }
      }
      this.groundModel(model, definition);
      const fitted = performance.now();

      model.addComponent("anim", { activate: true });
      const anim = model.anim as pc.AnimComponent;
      const names: string[] = [];
      for (const clip of container.animations) {
        const track = clip.resource as pc.AnimTrack;
        // PlayCanvas reads an animation state name as a dot-separated path into its blend tree:
        // assignAnimation("Attack_Human.rig.001") walks three levels and calls getChild on a leaf
        // AnimNode, which has no such method. The TypeError is thrown inside this load callback,
        // and the asset system reports an exception from a callback as "Failed to load resource
        // [url-container]" - so the asset never becomes ready, this file's entry is never set,
        // and the primitive stand-in stays visible over a model that is already in the scene.
        // That is how a clean Blender export shipped as a greybox. Sanitise the name once, here,
        // so no exporter can reintroduce it by naming a clip after its own rig.
        const name = (track?.name || clip.name).replace(/[.\/:]/g, "_");
        anim.assignAnimation(name, track);
        names.push(name);
      }
      const animated = performance.now();
      // Already disabled at build time; kept as the one place that guarantees the stand-in is off
      // if anything ever turns it on.
      const fallback = this.fallbacks.get(definition.id);
      if (fallback) fallback.enabled = false;

      const ms = (from: number, to: number): string => `${Math.round(to - from)}`;
      console.info(`[monsters] ${definition.id} load cost: queued-to-ready ${ms(queued, ready)} ms, instantiate ${ms(ready, instantiated)}, material ${ms(instantiated, materialed)}, fit ${ms(materialed, fitted)}, anim ${ms(fitted, animated)}`);
      const entry: LoadedMonster = {
        anim,
        clips: names,
        model,
        head: (model.findByName("head") as pc.Entity | null) ?? undefined,
        pose: (POSE_OFFSETS[definition.id] ?? []).flatMap((offset) => {
          const bone = model.findByName(offset.bone) as pc.Entity | null;
          if (!bone) {
            console.warn(`[monsters] ${definition.id}: no bone "${offset.bone}" for its posture offset; that offset is skipped`);
            return [];
          }
          const notice = (NOTICE_OFFSETS[definition.id] ?? []).find((o) => o.bone === offset.bone)?.euler ?? offset.euler;
          return [{
            bone,
            euler: [offset.euler[0], offset.euler[1], offset.euler[2]] as [number, number, number],
            rest: [offset.euler[0], offset.euler[1], offset.euler[2]] as [number, number, number],
            notice: [notice[0], notice[1], notice[2]] as [number, number, number],
            lead: HEAD_LEAD_BONES.includes(offset.bone),
            written: [0, 0, 0] as [number, number, number]
          }];
        }),
        noticeBlend: 0,
        noticeTarget: 0,
        noticeSeconds: NOTICE_SECONDS,
        contactPhases: [],
        contactProgress: 0,
        contactsPending: 0,
        groundingElapsed: 0,
        groundingCorrections: 0,
        groundBaseY: model.getLocalPosition().y,
        gaitPhase: 0
      };
      this.loaded.set(definition.id, entry);
      const wanted = this.pending.get(definition.id) ?? "idle";
      this.pending.delete(definition.id);
      this.playClip(definition, entry, wanted);
      // Say out loud what each behaviour state will actually play. A replacement model
      // with foreign clip names is the most common silent failure, and it used to fall
      // through to "first clip" with no evidence anywhere.
      const mapping = (["idle", "move", "hunt", "scare"] as const).map((motion) => {
        const resolved = resolveClipName(names, this.wantedClip(definition, motion), definition.id);
        if (!resolved.clip) {
          console.warn(`[monsters] ${definition.id}: no "${motion}" clip in ${names.join(", ") || "an unanimated model"}; it will hold its pose for that state`);
        }
        return `${motion}=${resolved.clip ?? "MISSING"}`;
      });
      console.info(`[monsters] ${definition.id}: clips ${mapping.join(" ")}`);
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

  /** World-space vertical extent of the model, used to fit a replacement body. */
  private measureModelHeight(model: pc.Entity): number {
    let minY = Infinity;
    let maxY = -Infinity;
    const walk = (entity: pc.Entity): void => {
      if (entity.render?.meshInstances) {
        for (const instance of entity.render.meshInstances) {
          const box = instance.aabb;
          if (!box) continue;
          minY = Math.min(minY, box.getMin().y);
          maxY = Math.max(maxY, box.getMax().y);
        }
      }
      for (const child of entity.children) {
        if (child instanceof pc.Entity) walk(child);
      }
    };
    walk(model);
    return Number.isFinite(maxY - minY) ? maxY - minY : 0;
  }

  /**
   * Exact world-space lowest vertex of a skinned mesh, from the vertex data and the
   * current bone transforms.
   *
   * The engine's own bounds only refresh when the mesh is next drawn, so measuring a
   * pose with them reports the rest pose - which is how a creature that sinks through
   * the floor can measure a clean 0.000.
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
      indexSize === 1 ? view.getUint8(offset) : indexSize === 2 ? view.getUint16(offset, true) : view.getUint32(offset, true);

    let minY = Infinity;
    const count = vertexBuffer.numVertices;
    for (let vertex = 0; vertex < count; vertex++) {
      const base = vertex * stride;
      const x = view.getFloat32(base + position.offset, true);
      const y = view.getFloat32(base + position.offset + 4, true);
      const z = view.getFloat32(base + position.offset + 8, true);
      let skinnedY = 0;
      let total = 0;
      for (let slot = 0; slot < 4; slot++) {
        const weight = view.getFloat32(base + weights.offset + slot * 4, true);
        if (!weight) continue;
        const matrix = matrices[readIndex(base + indices.offset + slot * indexSize)];
        if (!matrix) continue;
        skinnedY += weight * (matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13]);
        total += weight;
      }
      if (!total) skinnedY = y;
      if (skinnedY < minY) minY = skinnedY;
    }
    return Number.isFinite(minY) ? minY : null;
  }

  /**
   * Put the model's feet on the floor by measuring, not by remembering a number.
   *
   * The merged scene showed five creatures sunk into the floor because the mounting
   * offset was a constant per call site while every model has its own origin. This
   * takes the world-space bounds of the loaded mesh and shifts the model so its lowest
   * point sits on the ground plane. A model swapped in later lands correctly with
   * nobody setting anything.
   */
  /**
   * The floor the creature is standing on, in world space.
   *
   * This used to be the literal 0 - the world's ground plane - which is right for anything on the
   * upper floor and wrong for everything in the undercroft. A creature placed in a dropped room
   * had its feet at -3.2 and was lifted by 3.2 m to reach "the ground", so it rendered, collided
   * and measured perfectly one storey above its own room: the warden in the control room, and
   * every creature on the lower storey with him. The same fault put three batteries at 3.25 m in
   * 0.16.0 and the lower-store door a storey above its doorway.
   *
   * The floor comes from the entity the director placed - the creature's host, which stands on the
   * room's floor - so a creature in a dropped room is right by construction rather than by luck.
   */
  private roomFloorY(model: pc.Entity): number {
    const host = model.parent;
    if (!host) return 0;
    return host.getWorldTransform().getTranslation(this.groundScratch).y;
  }

  private groundModel(model: pc.Entity, definition: MonsterDefinition): void {
    const minWorldY = this.measureMinWorldY(model);
    if (!isFinite(minWorldY)) return;
    const groundY = this.roomFloorY(model);
    const correction = groundY - minWorldY;
    if (Math.abs(correction) < 0.001) return;
    const position = model.getLocalPosition();
    model.setLocalPosition(position.x, position.y + correction, position.z);
    console.info(`[monsters] ${definition.id}: grounded by ${correction.toFixed(3)} m (mesh min y ${minWorldY.toFixed(3)}, ground ${groundY.toFixed(3)})`);
    // The guard, because a bare number instead of the floor a thing belongs to has now cost three
    // faults in two days: the batteries at 3.25 m, the lower-store door a storey above its own
    // doorway, and every creature on the dropped storey lifted 3.2 m by a hard-coded zero. A
    // creature more than 0.2 m off the floor of its own room is a fault, not a pose.
    const settled = this.measureMinWorldY(model);
    if (Number.isFinite(settled) && Math.abs(settled - groundY) > 0.2) {
      console.error(`[monsters] ${definition.id}: FLOOR FAULT - mesh sits ${(settled - groundY).toFixed(2)} m from its room floor ${groundY.toFixed(2)}`);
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
  private applyMaterial(model: pc.Entity, container: pc.ContainerResource, definition: MonsterDefinition): void {
    const instances = this.collectInstances(model);

    // THE WARDEN'S HOOD IS OFF, AND THE HEAD UNDER IT READS.
    //
    // NF_Hood is a 32 cm cap over the crown, not a hood over the head: it spans y 1.815 to 2.352
    // against a body that tops out at 2.303, which is why his face shows below its rim. Its diffuse
    // map is 768x768 with a mean of 9.1/7.4/6.4 out of 255 and a brightest texel of 25 - twenty-five
    // levels of range in the entire image - and at 8x it is soft blotches with no weave, seam or
    // crease. Lifting it the 12 to 19 times needed to reach a readable albedo gives a mottled brown
    // cap with nothing in it, which was measured and rejected. Hidden, the head underneath reads as
    // a pale skull with hair and a face against the worksuit collar, which is a thing the player can
    // be afraid of; a black box where a head should be is not.
    //
    // Hidden rather than deleted on purpose: the mesh stays in the file, so a proper hood can replace
    // a hidden surface without re-importing and re-hashing the glb.
    for (const instance of instances) {
      if (instance.material && instance.material.name === "NF_Hood") instance.visible = false;
    }

    // A model dropped in from an asset store arrives with its own PBR set - albedo, normal,
    // roughness and metalness, often an emissive. Replacing that with a flat tint is what makes
    // a downloaded creature look worse than the generated one, so the authored materials are
    // kept and only toned. The generated atlas models below have no authored material and take
    // the old path.
    // The opaque alpha pass, the same rule the player and the companion get. A creature arrives
    // declaring its materials BLEND, and a blended limb has no depth write, so the body behind it
    // can win the sort. Keyed on the declaration: only the three short garments and one ears sheet
    // in the roster carry any texel under alpha 128, and the ones that do are already cutouts.
    applyOpaqueAlphaPassTo(instances);
    const authored = instances.filter((instance) => {
      const material = instance.material;
      return material instanceof pc.StandardMaterial && Boolean(material.diffuseMap || material.normalMap);
    });
    if (authored.length > 0) {
      // TONE EVERY INSTANCE, NOT ONLY THE TEXTURED ONES.
      //
      // This used to tone only the instances that carry a diffuse or normal map, so on a model
      // built from a mix - the stalker is 6 textured of 15, the nurse 6 of 9 - the flat parts kept
      // the container's untinted colour while the textured parts were graded. Two halves of one
      // creature at different exposures, which nobody notices until two of them stand together.
      //
      // Idempotent by construction: the colour the container authored is recorded on the material
      // the first time, and the tone is recomputed from that base every time, so the three call
      // paths into load() cannot compound the grade.
      const tone = 0.95 * definition.tone;
      let textured = 0;
      let flat = 0;
      for (const instance of instances) {
        const material = instance.material;
        if (!(material instanceof pc.StandardMaterial)) continue;
        const store = material as pc.StandardMaterial & { __nfAuthoredDiffuse?: pc.Color };
        if (!store.__nfAuthoredDiffuse) store.__nfAuthoredDiffuse = material.diffuse.clone();
        const base = store.__nfAuthoredDiffuse;
        // In PlayCanvas the diffuse colour multiplies the albedo map: this grades the model
        // into the hospital's night without throwing a single texel away.
        material.diffuse = new pc.Color(base.r * tone, base.g * tone, base.b * tone);
        material.update();
        if (material.diffuseMap || material.normalMap) textured += 1;
        else flat += 1;
      }
      console.info(`[monsters] ${definition.id}: kept the model's own materials on ${authored.length} of ${instances.length} mesh instance(s); ` +
        `toned ${textured + flat} at ${tone.toFixed(2)} (${textured} textured, ${flat} flat)`);
      this.reportModelCost(definition, instances, container);
      return;
    }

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

    for (const instance of instances) instance.material = material;
    console.info(`[monsters] ${definition.id}: material applied to ${instances.length} mesh instance(s), texture ${texture ? "atlas" : "none"}`);
    this.reportModelCost(definition, instances, container);
  }

  private collectInstances(model: pc.Entity): pc.MeshInstance[] {
    const instances: pc.MeshInstance[] = [];
    const collect = (entity: pc.Entity): void => {
      if (entity.render?.meshInstances) instances.push(...entity.render.meshInstances);
      for (const child of entity.children) {
        if (child instanceof pc.Entity) collect(child);
      }
    };
    collect(model);
    return instances;
  }

  /**
   * What this model actually costs, logged at load.
   *
   * Triangle counts and texture sizes are the two numbers that decide whether a downloaded
   * creature can live in a browser scene, and neither is visible in the editor. Printing them
   * at load means a model that is too heavy says so before it is in the build.
   */
  private reportModelCost(definition: MonsterDefinition, instances: pc.MeshInstance[], container: pc.ContainerResource): void {
    let triangles = 0;
    for (const instance of instances) {
      const primitives = (instance.mesh as pc.Mesh | undefined)?.primitive ?? [];
      for (const primitive of primitives) triangles += Math.floor((primitive.count ?? 0) / 3);
    }
    const textures = (container.textures ?? []).map((asset) => {
      const resource = asset.resource as pc.Texture | undefined;
      return resource ? `${resource.width}x${resource.height}` : "?";
    });
    console.info(`[monsters] ${definition.id}: ${instances.length} mesh(es), ${triangles} triangles, textures ${textures.join(", ") || "none"}`);
    if (triangles > TRIANGLE_BUDGET) {
      console.warn(`[monsters] ${definition.id}: ${triangles} triangles is over the ${TRIANGLE_BUDGET} budget for this engine; expect frame drops on phones`);
    }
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

  /** Which clip the definition asks for in a given state. */
  private wantedClip(definition: MonsterDefinition, motion: MonsterMotion): string {
    const gait = definition.gait;
    return motion === "hunt" ? gait.huntClip
      : motion === "move" ? gait.moveClip
        : motion === "scare" ? gait.scareClip
          : gait.idleClip;
  }

  private playClip(definition: MonsterDefinition, entry: LoadedMonster, motion: MonsterMotion, speed = 1): void {
    // Resolve by meaning, so a swapped-in model keeps its behaviour without renaming
    // its clips to ours. An unmatched state falls back to idle rather than to whichever
    // clip happens to be first.
    const clipName = resolveClipName(entry.clips, this.wantedClip(definition, motion), definition.id).clip
      ?? resolveClipName(entry.clips, this.wantedClip(definition, "idle"), definition.id).clip;
    if (!clipName) return;
    // The clip plays at the rate the body is travelling, and Reduced Motion does not scale that.
    // It used to multiply by calm (0.22), which played a walking creature's cycle at a fifth of its
    // speed while the body kept covering ground: the same 72% slide the player rig had. What comfort
    // setting governs is motion on screen, so the creature's body rock is calmed in update() and its
    // stride stays matched to its feet.
    const rate = motion === "idle" ? 1 : speed;
    entry.anim.speed = rate;
    const layer = entry.anim.baseLayer;
    if (!layer) return;
    if (layer.activeState === clipName) return;
    if (layer.states.includes(clipName)) {
      layer.transition(clipName, 0.25);
    } else {
      layer.play(clipName);
    }
    // A new clip starts its own contact cycle. The phases come from this clip's measurement, and the
    // clock restarts, so the first contact after a change is the new clip's and not the old one's.
    const contacts = motion === "hunt" ? definition.gait.footContacts?.hunt
      : motion === "move" ? definition.gait.footContacts?.move
        : undefined;
    entry.contactPhases = contacts ? contacts.at.map((at) => at / contacts.cycle) : [];
    entry.contactProgress = 0;
    entry.contactsPending = 0;
  }

  /**
   * Foot contacts the animation has crossed since the last call.
   *
   * The gait owns the cadence, not a timer: the clip says when a foot is down, so a retimed clip, a
   * slowed body or a playback rate scaled by speed moves the sound with it. Only creatures whose
   * contacts were measured return anything; every other creature returns 0 and keeps the voice
   * scheduler's interval, which is the honest state of a gait nobody has measured.
   */
  takeContacts(id: string): number {
    const entry = this.loaded.get(id);
    if (!entry || !entry.contactPhases.length) return 0;
    const layer = entry.anim.baseLayer;
    if (!layer) return 0;
    const progress = layer.activeStateProgress;
    // A state that is not running reports -1: no clock, so no contacts to read.
    if (!(progress >= 0)) return 0;
    const previous = entry.contactProgress;
    for (const phase of entry.contactPhases) {
      // Between two reads the clip can wrap, so a contact counts if it sits after the old progress
      // or at or before the new one.
      if (progress >= previous
        ? phase > previous && phase <= progress
        : phase > previous || phase <= progress) {
        entry.contactsPending += 1;
      }
    }
    entry.contactProgress = progress;
    const pending = entry.contactsPending;
    entry.contactsPending = 0;
    return pending;
  }

  /**
   * Keep every loaded creature's animation rate honest and guard against animated
   * skin vertices dipping through the floor after the spawn-pose correction.
   *
   * The check is throttled to ~5.5 Hz: it is cheap enough for the five roaming
   * creatures, but avoids scanning every skinned vertex on every render frame.
   */
  /** Where every tracked head should be looking. Set once a frame by the game, never stored here. */
  private lookTarget: pc.Vec3 | null = null;
  private readonly headScratch = new pc.Vec3();
  private readonly groundScratch = new pc.Vec3();

  setLookTarget(target: pc.Vec3 | null): void {
    this.lookTarget = target;
  }

  update(dt: number): void {
    const calm = reducedMotion() ? 0.22 : 1;
    const elapsed = Math.min(Math.max(dt, 0), 0.25);
    for (const [id, entry] of this.loaded) {
      // The unfold advances here and is applied in applyPosture. It is a number the state machine
      // owns, not a timer: setNotice can drag it either way mid-transition, so a creature that is
      // hit or that lunges does not finish its animation politely.
      if (entry.noticeBlend !== entry.noticeTarget) {
        const step = elapsed / Math.max(NOTICE_SNAP_SECONDS, entry.noticeSeconds);
        entry.noticeBlend += Math.sign(entry.noticeTarget - entry.noticeBlend) * Math.min(step, Math.abs(entry.noticeTarget - entry.noticeBlend));
      }
      // A creature with no speed plays its idle at its own rate; comfort does not slow the cycle.
      if (entry.anim.speed === 0) entry.anim.speed = 1;
      // The body's own walk, on top of whatever clip it is playing.
      //
      // Six of the seven creatures share one 52-joint rig and the same four clips, so a crawler and a
      // warden are the same animation at different playback rates. That is the root of "they all
      // read as one family", and it is not fixable by tuning clip speed. What is fixable is the body
      // carrying the walk: how far it rocks, how far it tips, and how fast that cycle runs. A crawl
      // rocks 14 degrees and tips 24; a warden rocks 2 and tips 1; the presence does neither.
      const definition = this.definitions.find((d) => d.id === id);
      if (definition) {
        const gait = definition.gait;
        // The body's rock is where Reduce Motion still acts: it is on-screen motion, not a stride.
        entry.gaitPhase += elapsed * Math.max(0.2, entry.anim.speed) * gait.bobRate * calm;
        // The body's yaw is what the loader set, and it is a constant: the imported body faces +Z,
        // so it is yawed 180 to meet the rig's -Z convention, plus any per-creature correction.
        // It must NOT be read back off the node. getEulerAngles() is a decomposition, not a yaw:
        // a body at 180 reads back (180, 0, 180), so taking .y and writing it again turned the
        // body to 0 on the first frame and erased the load-time 180 - every creature faced +Z
        // again, which is the same backwards body the facing fix was meant to remove.
        const yaw = 180 + (definition.modelYawDeg ?? 0);
        const roll = Math.sin(entry.gaitPhase * Math.PI * 2) * gait.bodyRoll;
        const pitch = gait.bodyPitch + Math.sin(entry.gaitPhase * Math.PI * 4) * (gait.bodyRoll * 0.25);
        // LOCAL, not world. setEulerAngles sets the WORLD rotation on a child, so a constant 180
        // written here cancels the parent entity's turn every frame: measured with the entity yaw
        // driven 0/45/90/135/180/270, the model's world yaw read 0.0 at every one of them and its
        // front bearing read 180 - the body frozen in world space while the director turned the
        // entity under it. The read-back this replaced was a no-op that happened to preserve the
        // parent's turn, which is why the bug only appeared once the constant replaced it.
        entry.model.setLocalEulerAngles(pitch, yaw, roll);
      }
      // The head that keeps looking at the player. Yaw only: pitch comes from the clips and local Z
      // on this rig tilts the neck sideways rather than turning it.
      const track = HEAD_TRACK[id];
      if (track && entry.head && this.lookTarget) {
        entry.head.getWorldTransform().getTranslation(this.headScratch);
        trackHead(entry.head, entry.model, this.headScratch, this.lookTarget, track, elapsed);
      }
      entry.groundingElapsed += elapsed;
      if (entry.groundingElapsed < 0.18) continue;
      entry.groundingElapsed = 0;
      this.correctAnimatedGroundPenetration(id, entry);
    }
  }

  /**
   * Apply every creature's posture offsets. Called from a prerender hook, NOT from update().
   *
   * Measured, not assumed: with the offsets applied inside update() the presence's Spine2 read
   * [33.67, -2.19, -0.29] whether the system ran or not - the write was happening and then being
   * overwritten by the animation component, which updates after this system's update and before
   * the frame renders. The head tracker survives the same ordering only because the head bone is
   * not one of the channels these clips animate; the spine chain is, so everything written there
   * inside update() is lost in the same frame.
   *
   * THE OFFSET MUST BE RE-DERIVED FROM THE CLIP EVERY FRAME, NOT FROM WHAT WE WROTE LAST FRAME.
   * The old version subtracted the amount it had recorded as applied. That is correct for a bone the
   * clip does not touch, and wrong for every bone it does: the animation component rewrites an
   * animated bone from the clip before this hook runs, so `current` is already the clip value, and
   * `current - applied + euler` gives `clip - euler + euler` from the second frame onwards. The
   * offset was present in frame 1 and cancelled in every frame after it, which reads exactly like
   * "the posture system is not running".
   *
   * So each offset remembers the value it last WROTE, not the offset it applied. If the bone still
   * holds that value, nothing has rewritten it since (a silent channel) and the recorded value has
   * to come off before the clip value goes back on. If it holds anything else, the animation has
   * written it and the current value is the clip value. Either way the result is clip + offset, on
   * every frame, and a second call in the same frame cannot stack the offset twice.
   */
  applyPosture(): void {
    const EPSILON = 1e-3;
    const easeOut = (t: number): number => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
    for (const entry of this.loaded.values()) {
      // Two curves from one number. The torso takes the whole transition; the neck and head finish
      // at HEAD_LEAD_FRACTION, so at the midpoint the head is already up and turned at the player on
      // a body that is still folded. That frame is the scare; a single curve gives a man standing up.
      const torso = easeOut(entry.noticeBlend);
      const head = easeOut(entry.noticeBlend / HEAD_LEAD_FRACTION);
      for (const offset of entry.pose) {
        const f = offset.lead ? head : torso;
        offset.euler[0] = offset.rest[0] + (offset.notice[0] - offset.rest[0]) * f;
        offset.euler[1] = offset.rest[1] + (offset.notice[1] - offset.rest[1]) * f;
        offset.euler[2] = offset.rest[2] + (offset.notice[2] - offset.rest[2]) * f;
        const current = offset.bone.getLocalEulerAngles();
        const untouched =
          Math.abs(current.x - offset.written[0]) < EPSILON &&
          Math.abs(current.y - offset.written[1]) < EPSILON &&
          Math.abs(current.z - offset.written[2]) < EPSILON;
        const clipX = untouched ? current.x - offset.euler[0] : current.x;
        const clipY = untouched ? current.y - offset.euler[1] : current.y;
        const clipZ = untouched ? current.z - offset.euler[2] : current.z;
        const x = clipX + offset.euler[0];
        const y = clipY + offset.euler[1];
        const z = clipZ + offset.euler[2];
        offset.bone.setLocalEulerAngles(x, y, z);
        offset.written = [x, y, z];
      }
    }
  }

  /**
   * Drive a creature between its rest and notice poses. Called by whatever knows the creature has
   * seen the player; `seconds` is how long the transition should take, and passing a small number
   * snaps it (a lunge, a hit). Safe to call every frame with the same value.
   */
  setNotice(id: string, target: number, seconds = NOTICE_SECONDS): void {
    const entry = this.loaded.get(id);
    if (!entry) return;
    const clamped = Math.min(1, Math.max(0, target));
    if (entry.noticeTarget !== clamped) entry.noticeTarget = clamped;
    entry.noticeSeconds = Math.max(NOTICE_SNAP_SECONDS, seconds);
  }

  /**
   * The clip a creature is playing right now. An instrument that has to ASSERT a pose rather than
   * assume it needs this: a loaded model is not a still one, and a bound sampled mid-motion is a
   * different pose rather than a different body.
   */
  activeClipOf(id: string): string | null {
    const layer = this.loaded.get(id)?.anim.baseLayer as unknown as { activeState?: string } | undefined;
    return layer?.activeState ?? null;
  }

  /** How far a creature is between its rest and notice poses, for tests and frames. */
  noticeBlendOf(id: string): number {
    return this.loaded.get(id)?.noticeBlend ?? 0;
  }

  /**
   * Correct only real downward penetration. A foot that is lifted during a stride is
   * left alone, and a severely misplaced rig is not hidden by a large automatic offset.
   */
  private correctAnimatedGroundPenetration(id: string, entry: LoadedMonster): void {
    const position = entry.model.getLocalPosition();
    const base = entry.groundBaseY;

    // Measure from the load-time baseline, never from wherever the last correction left the
    // model. Adding to the current Y made the correction a ratchet: a pose that dipped once
    // left the creature hovering for the rest of the run, because nothing ever put it back.
    if (Math.abs(position.y - base) > 1e-4) {
      entry.model.setLocalPosition(position.x, base, position.z);
    }

    const minWorldY = this.measureMinWorldY(entry.model);
    if (!Number.isFinite(minWorldY)) return;

    const penetration = this.roomFloorY(entry.model) - minWorldY;
    // A 12 mm dead zone keeps numerical noise from moving the model. The upper bound is the
    // guard against a damaged or wrongly authored rig teleporting vertically; a real pose
    // dip on this cast is about 150 mm.
    if (penetration <= 0.012 || penetration > 0.25) return;

    entry.model.setLocalPosition(position.x, base + penetration, position.z);

    entry.groundingCorrections += 1;
    if (entry.groundingCorrections === 1) {
      console.info(
        `[monsters] ${id}: animated floor penetration corrected by ${penetration.toFixed(3)} m from the ${base.toFixed(3)} m baseline`
      );
    }
  }

  destroy(): void {
    this.loaded.clear();
    this.fallbacks.clear();
  }
}
