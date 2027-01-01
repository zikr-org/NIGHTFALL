import * as pc from "playcanvas";
import { clipPlaybackRate } from "./MovementModel";

import { createProceduralCharacter, type ProceduralCharacterRig } from "./CharacterRigSystem";
import { resolveClipName } from "./clipNames";
import { applyOpaqueAlphaPass } from "./alphaPass";
import { groundModelToFloor } from "./modelBounds";
import { createLocomotionLayer, type LocomotionLayer } from "./LocomotionLayer";
import { createTorchProp, type TorchProp } from "./TorchProp";
import { GAME_CONFIG } from "../config";
import { assetUrl } from "../assetUrl";

/**
 * The survivor's visible body, in one place.
 *
 * This is the player's equivalent of CompanionRig: the single file to change when a real
 * model arrives. Today it builds the procedural body the game already ships and animates
 * it procedurally. Point PLAYER_MODEL_URL at an imported GLB and the same body is
 * replaced by that model, with the same treatment the monsters get:
 *
 *   - the model's own materials are kept, never replaced with a flat tint;
 *   - it is fitted to a measured height and stood on the floor;
 *   - the clips are resolved by meaning through clipNames.ts, so a file that names its
 *     walk "Armature|Walk" still walks;
 *   - the primitive body stays as the fallback and is hidden only once the model is
 *     actually in the scene, so a broken or missing GLB degrades to the greybox survivor
 *     instead of an invisible player.
 *
 * Nothing else in the game changes: PlayerController, the camera and the collision stay
 * exactly as they are, because they act on the player entity, not on the body inside it.
 */

/**
 * Point this at an imported character to replace the survivor's body.
 *
 * The import pipeline in scripts/import-character.mjs writes the file; this line is the
 * whole swap. Left null, the procedural body is used, which is what ships today.
 */
export const PLAYER_MODEL_URL: string | null = "/models/survivor_backfix_v4-f6ed59cc.glb";

/** Height the body is fitted to, in metres, measured from the feet. */
export const PLAYER_MODEL_HEIGHT = 1.8;

/**
 * The player entity's origin sits at hip height, the same convention the Stalker uses,
 * while an imported model is authored with its origin on the floor. This is the offset
 * that puts the model's feet where the procedural boots are.
 */
const HIP_HEIGHT = 0.9;

export type PlayerMotion = "idle" | "move" | "run";

export interface PlayerBody {
  readonly root: pc.Entity;
  readonly rig: ProceduralCharacterRig;
  /** True once a replacement model is in the scene and the primitives are hidden. */
  isModelLoaded(): boolean;
  /** Which clip the body is playing, or null when the procedural fallback is driving it. */
  currentMotion(): PlayerMotion | null;
  /**
   * `speed` is the ground speed the controller is actually carrying, in m/s. The body plays its
   * clip at the rate that speed supports, so the feet plant instead of sliding.
   */
  update(dt: number, moving: boolean, running: boolean, speed?: number): void;
  /**
   * The procedural locomotion layer, run once per frame from the render pass rather than from the
   * simulation. Two reasons: the pose it modifies has to be the one the animation system wrote for
   * this frame, and a frame that runs several simulation substeps must not run the layer several
   * times. It is idempotent per frame either way - see LocomotionLayer - but the ordering is now
   * explicit instead of a property of where the call happened to sit.
   */
  applyPosture(frame: number): void;
  setOpacity(value: number): void;
}

/** Every mesh instance under an entity, for opacity and measuring. */
function meshInstancesOf(entity: pc.Entity): pc.MeshInstance[] {
  const instances: pc.MeshInstance[] = [];
  const walk = (node: pc.Entity): void => {
    if (node.render?.meshInstances) instances.push(...node.render.meshInstances);
    for (const child of node.children) walk(child as pc.Entity);
  };
  walk(entity);
  return instances;
}

/** Hair materials whose specular is dropped to 0.4; see the note in createPlayerBody. */
const HAIR_MATERIALS = new Set(["hair_gen", "human.short02", "human.long01", "nf_stalker_hair", "yassin_hair_m"]);

export function createPlayerBody(
  root: pc.Entity,
  // `app` is here only so a held object can be built: a prop needs a graphics device to make its
  // meshes, and a rig that reaches for `pc.Application.getApplication()` cannot be built twice in
  // one page or tested without one. The caller (GrayboxLevel) already has the app in scope.
  options: { modelUrl?: string | null; targetHeight?: number; app?: pc.Application } = {}
): PlayerBody {
  const rig = createProceduralCharacter(root, "player");
  // Everything the procedural body added, so it can be hidden in one move.
  const primitives = [...root.children] as pc.Entity[];
  const materials = new Set<pc.StandardMaterial>();
  for (const part of primitives) {
    for (const instance of meshInstancesOf(part)) {
      if (instance.material instanceof pc.StandardMaterial) materials.add(instance.material);
    }
  }

  const modelUrl = options.modelUrl === undefined ? PLAYER_MODEL_URL : options.modelUrl;
  const targetHeight = options.targetHeight ?? PLAYER_MODEL_HEIGHT;

  let model: pc.Entity | null = null;
  let anim: pc.AnimComponent | null = null;
  let locomotion: LocomotionLayer | null = null;
  let torch: TorchProp | null = null;
  /** Printed once, on the first frame after the model loads. */
  let torchAngleReported = false;
  /** The last simulation step's inputs, so the render pass can apply the layer without them. */
  let lastMotion = { dt: 0, speed: 0, moving: false, running: false };
  let motion: PlayerMotion | null = null;
  let modelClips: string[] = [];
  let modelMaterials: pc.StandardMaterial[] = [];
  let opacity = 1;
  let elapsed = 0;
  /** Bind-pose head-bone height and crown, captured before the anim component exists. */
  let bindHeadY: number | null = null;
  let bindCrown = 0;
  let bindBodyHeight = 0;
  let standingReported = false;

  const app = pc.Application.getApplication() as pc.Application | null;

  /**
   * The ground speed each clip was authored for, in m/s: the distance its feet travel relative to
   * the hips over one cycle divided by the cycle's duration. Measured off the file by
   * scripts/clip-stride.py, not guessed:
   *
   *   Walk_Loop  1.295 m / 1.333 s = 0.971 m/s
   *   chase      2.723 m / 0.933 s = 2.918 m/s
   *
   * THE CREATURES HAVE ALWAYS DONE THIS and the survivor never did. MonsterDirector:618 plays every
   * creature's clip at speed / clipSpeedReference, which is exactly this sum, so their feet have
   * been planted since the first build. The survivor's playback was pinned at 1 while the body ran
   * at 3.2 m/s over a clip authored for 0.97, which is why his feet have slid from the start and why
   * he read as flying even when the clip was playing.
   */
  // KEYED BY MODEL, THEN BY CLIP - the second level is load-bearing. Two bodies can both call a
  // clip "Walk_Loop" and mean different distances per cycle: the Arberry body's walk covers 1.295 m
  // in 1.333 s (0.971 m/s) and the Mixamo-rigged MPFB body's covers 1.360 m in 1.333 s (1.020 m/s).
  // A name-keyed table carries the old number onto a new body and slides its feet by 5% with nobody
  // able to see it, so a body swap adds its own row here. scripts/clip-stride.py prints the numbers.
  const CLIP_GROUND_SPEED: Record<string, Record<string, number>> = {
    // Current survivor: the same MPFB2 body with its clips retargeted from the Quaternius
    // Universal Animation Library, which is where the walk already came from. The run is now that
    // library's Jog_Fwd_Loop rather than the sprint it used to carry: the sprint's own pose pitched
    // the torso 35 degrees with the head down, which reads as a dive rather than a run.
    "/models/survivor_ual-c1a1d5af.glb": {
      Walk_Loop: 1.360 / 1.3333,   // 1.020 m/s
      Jog_Fwd_Loop: 2.937           // scripts/clip-stride.py, calibrated on Walk_Loop below
    },
    // The c19 body: the c15 build with the jacket sleeve split into its own material and the
    // shoulder weights moved off the arm bones. The instrument reads it identically to c15 and c16 -
    // Walk_Loop stride 0.689 m over 1.3333 s, Run_Loop 1.2159 m over 0.9167 s, the same numbers to
    // four decimals - which is what the pipeline predicts: the clips and the vertex count are
    // untouched, so the body covers the same ground per cycle. It takes c15's calibrated row rather
    // than a number of its own; the 2.182x calibration is the one recorded in the licence register.
    "/models/survivor_c19-0fc694d1.glb": {
      Walk_Loop: 1.128,
      Run_Loop: 2.895
    },
    // backfix v4: the same c19 rig, skin and clips with the jacket's back masses pulled in, the
    // collar lowered and the waist tapered. Garment geometry only - no vertex on a leg moved and no
    // clip changed - so the c19 row above is the calibration and this row states it rather than
    // leaving the body to fall through to the 1.0 m/s fallback, which would slide his feet.
    "/models/survivor_backfix_v4-f6ed59cc.glb": {
      Walk_Loop: 1.128,
      Run_Loop: 2.895
    },
    // The c15 body, same rig and same clips retargeted again, with the bag weighted to the spine. The clip names are the loader's, so
    // the run is Run_Loop rather than Jog_Fwd_Loop, and its cycle is 0.9167 s against 0.9333.
    // Measured with scripts/clip-stride.py on the file and scaled by the factor that reproduces the
    // documented 1.020 m/s walk on the body above (the instrument reads these MPFB2 bodies at about
    // 0.46 of the documented figure - see VERIFICATION-NOTES): walk 1.128 m/s, run 2.895 m/s.
    // The run is within 1.5% of the Jog it replaces, so the sprint multiplier stays where it is.
    "/models/survivor_c15-9b53fd1a.glb": {
      Walk_Loop: 1.128,
      Run_Loop: 2.895
    },
    // The body it replaced, kept so a swap back cannot silently reuse the wrong stride.
    "/models/survivor_final-aa817203.glb": {
      Walk_Loop: 1.360 / 1.3333,   // 1.020 m/s
      Run_Loop: 2.582 / 0.9167     // 2.816 m/s
    },
    // The Arberry body it replaced, kept so a swap back cannot silently reuse the wrong stride.
    "/models/nf_survivor_arberry.glb": {
      Walk_Loop: 1.295 / 1.3333,   // 0.971 m/s
      chase: 2.723 / 0.9333        // 2.918 m/s
    }
  };
  /** A body with no row above: assume a human walk and let the frame judge it. */
  const FALLBACK_GROUND_SPEED = 1.0;

  let currentClip: string | null = null;

  const play = (wanted: PlayerMotion): void => {
    if (!anim) return;
    const chase = resolveClipName(modelClips, "chase").clip;
    const name = wanted === "run" ? chase ?? resolveClipName(modelClips, "walk").clip
      : wanted === "move" ? resolveClipName(modelClips, "walk").clip
        : resolveClipName(modelClips, "idle").clip;
    if (!name) return;
    if (motion !== wanted) {
      motion = wanted;
      currentClip = name;
      anim.baseLayer?.play(name);
    }
    if (!currentClip) currentClip = name;
  };

  /**
   * THE HEIGHT FIT WAS MEASURING THE ANIMATED BOUNDS AND SHRINKING HIM FOR THEM.
   *
   * The union of the skinned mesh AABBs at load reads 1.905 m on a body whose bind-pose bounds are
   * exactly 1.800, so a 1.80 m target produced a scale of 0.9447 and put a 1.70 m man in a corridor
   * built for a taller one. A skinned instance's AABB follows the pose it was last drawn in, and at
   * load that pose is not the bind pose; the authored mesh AABB is the body as it was built, which
   * is what a height fit has to divide by. Both are printed so the number can be checked rather
   * than believed.
   */
  const fitAndGround = (entity: pc.Entity): void => {
    const before = meshInstancesOf(entity);
    let bindMinY = Infinity;
    let bindMaxY = -Infinity;
    let posedMinY = Infinity;
    let posedMaxY = -Infinity;
    for (const instance of before) {
      const authored = instance.mesh?.aabb;
      if (authored) {
        bindMinY = Math.min(bindMinY, authored.getMin().y);
        bindMaxY = Math.max(bindMaxY, authored.getMax().y);
      }
      const box = instance.aabb;
      if (!box) continue;
      posedMinY = Math.min(posedMinY, box.getMin().y);
      posedMaxY = Math.max(posedMaxY, box.getMax().y);
    }
    const bindHeight = bindMaxY - bindMinY;
    bindBodyHeight = bindHeight;
    // THE HEAD BONE IS STILL IN ITS BIND POSE HERE, because the anim component is added after this
    // call. That is the only moment the bind head height can be read, and it is what turns the
    // authored crown into the driven one once the clips start moving the skeleton.
    const headNode = entity.findOne((node) => node.name === "mixamorig:Head" || node.name === "Head") as pc.Entity | null;
    if (headNode) {
      // Measured against the model's own origin, so the two numbers are in the same space: the
      // authored crown is a mesh-local bound and the bone is read in world space while the model
      // has not been grounded yet.
      bindHeadY = headNode.getPosition().y - entity.getPosition().y;
      bindCrown = bindMaxY;
    } else {
      console.warn(`[player] no head bone on ${entity.name}; the standing height cannot be measured`);
    }
    const posedHeight = posedMaxY - posedMinY;
    const haveBind = Number.isFinite(bindHeight) && bindHeight > 0.01;
    const minY = haveBind ? bindMinY : posedMinY;
    const height = haveBind ? bindHeight : posedHeight;
    if (!Number.isFinite(height) || height < 0.01) return;
    const scale = targetHeight / height;
    console.info(
      `[player] height fit: bind ${bindHeight.toFixed(3)} m, posed ${Number.isFinite(posedHeight) ? posedHeight.toFixed(3) : "n/a"} m, target ${targetHeight.toFixed(3)} m, scale ${scale.toFixed(4)}`
    );
    entity.setLocalScale(scale, scale, scale);
    // The old line spent a world-space AABB minimum as a local offset, the same fault the
    // companion had: it left the body a hip height above the floor. Scaling happens about the
    // entity's origin, so the world minimum after scaling is rootY + scale * (minY - rootY),
    // and the offset that puts it on the ground is its negative. The driven pose is corrected
    // and checked after the animation starts; this only lands the rest pose.
    const rootY = entity.getWorldTransform().getTranslation(new pc.Vec3()).y;
    entity.setLocalPosition(0, -(rootY + scale * (minY - rootY)), 0);
  };

  const hidePrimitives = (): void => {
    for (const part of primitives) part.enabled = false;
  };

  if (modelUrl && app) {
    app.assets.loadFromUrl(assetUrl(modelUrl), "container", (error, asset) => {
      if (error || !asset?.resource) {
        // Keeping the primitive body is the whole point of the fallback, but a fallback that
        // says nothing is how a character that skins to 549 metres and a decoder that was never
        // registered both pass for a working build: a greybox survivor in a screenshot looks
        // exactly like a build. So this is loud, and it is recorded where a packaged build can
        // be asked about it instead of being judged by eye.
        // PlayCanvas declares this callback's error as a string or null, so an instanceof on it
        // does not typecheck - and the branch that reports the failure must compile, because it is
        // the only thing that tells a greybox survivor apart from a working build. Read a message
        // off an Error if one arrives, otherwise use the string, otherwise say there was no
        // resource at all.
        const reason = (error as { message?: string } | null)?.message ?? (error ? String(error) : "no resource");
        console.error(`[player] ${modelUrl} failed to load, keeping the procedural body: ${reason}`);
        (window as unknown as { __nfPlayerModel?: unknown }).__nfPlayerModel = {
          url: modelUrl, loaded: false, reason
        };
        return;
      }
      const container = asset.resource as pc.ContainerResource;
      const loaded = container.instantiateRenderEntity();
      loaded.name = "Player_Model";
      // Keep the model's own materials. A flat tint was the old behaviour and it throws
      // away the only surface detail a scanned or generated body has.
      for (const instance of meshInstancesOf(loaded)) {
        // NOTHING IN THIS GAME CAST A SHADOW. castShadows was set in fourteen places and every one
        // was a light or a plane; MeshInstance.castShadow defaults to false, so the survivor was
        // lit and never blocked light - no shadow under his feet, none across his own chest, none
        // on the floor beside him. That is what "pasted into the scene" looks like: he does not
        // change the light he stands in. The player is the body the player looks at for the whole
        // game, so he casts always; the creature set is gated by distance in MonsterModelSystem.
        instance.castShadow = true;
        instance.receiveShadow = true;
        if (instance.material instanceof pc.StandardMaterial) {
          const material = instance.material;
          const materialName0 = material.name.toLowerCase();
          // THE HAIR'S SPECULAR IS WHAT MAKES THE BACK OF THE HEAD A GREY MASS.
          //
          // Measured at 3.46 m behind the rig, torch on, 480x270, one value changed between frames:
          // specular (1,1,1) reads as a pale grey patch brighter than the jacket collar under it;
          // specular (0.4,0.4,0.4) drops the mass and leaves a sheen along the top edge where the light
          // catches it, 543 pixels changed; specular (0,0,0) kills the sheen entirely, 485 pixels.
          // 0.4 is the middle, and a real hair fibre's F0 is about 0.02-0.05, so under 1 is the
          // physically defensible direction rather than a taste call. Gloss stays at 0.72 - moving it
          // to 0.45 was already tried and bought glitter on the crown.
          // The name is not Hair_gen: no shipped model has that material, so the original test
          // matched nothing and the fix applied to nothing. The hair materials that exist are
          // listed explicitly, and a hair-like name that is not in the list warns in development
          // rather than being skipped in silence.
          if (HAIR_MATERIALS.has(materialName0)) {
            material.specular = new pc.Color(0.4, 0.4, 0.4);
            material.update();
          } else if (/hair/i.test(materialName0) && import.meta.env.DEV) {
            console.warn(`[player] hair-like material "${material.name}" is not in HAIR_MATERIALS; its specular is untouched`);
          }
          // MAKEHUMAN EXPORTS EVERY MATERIAL AS BLEND AND DOUBLE-SIDED.
          //
          // That is wrong for a body made of opaque cloth and skin, and it is not cosmetic: a
          // garment drawn in the transparent pass has no depth write, so the skin behind it can win
          // the sort and show through. Measured on survivor_final as a pale patch across the upper
          // back with the shoulders reading as bare skin. Opaque parts are opaque; the shorts carry
          // real alpha (their map averages 127 of 255), and an alpha cutout cannot sort wrong the
          // way a blend can, so that one is a cutout rather than a blend.
          //
          // This is keyed on the material name because it is the MakeHuman naming that carries the
          // information; any MPFB export we load again gets the same treatment.
          // AND FORCING BLEND_NONE ON EVERYTHING ELSE DISCARDED THE ALPHA THAT MATTERS.
          //
          // The survivor's eyes are two concentric shells on one material: the iris, and a cornea
          // 1.4 mm in front of it that samples a pale corner of brown_eye at alpha 25. With
          // alphaTest 0 and BLEND_NONE that corner drew OPAQUE - two near-white dots in front of
          // the iris, in every frame, under every light, and no gloss value or exposure could
          // bring the iris back because the iris was never drawn. Measured on 1 Jan: the map
          // decodes correctly (brown_eye-1, 1024x1024, mean 153/147/141, 0% white, 1.3%
          // transparent), the eye region went dark with all 132 lights disabled (max 50), and
          // halving the exposure left the dots the brightest thing on the face.
          //
          // So every part is an alpha CUTOUT rather than an opaque draw: alpha 1 passes, a
          // transparent texel is discarded, and the material stays in the opaque pass where it
          // keeps its depth write. That is what "short" already did for the shorts; it was simply
          // never applied to anything else. A cutout on a fully opaque map changes nothing.
          const materialName = material.name.toLowerCase();
          applyOpaqueAlphaPass(material);
          // THE JACKET IS CHARCOAL AND THE CORRIDOR IS AT 0.48.
          //
          // male_casualsuit05's diffuse map averages 30/255 across the whole sheet, so at the
          // corridor's fitting it renders as a void and the only thing that reads on the body is
          // skin at 199/156/130 - which is why he looked bare-shouldered. A diffuse tint cannot fix
          // that: diffuse multiplies the map, so every tint makes a 30 darker rather than lighter.
          // A small emissive lift is the lever that works with no light and no new texture, the same
          // trick the corridor's architrave band already uses.
          if (materialName.includes("casualsuit")) {
            // THE SLEEVES SIT UNDER THE JACKET BODY, because from behind at play size they do not
            // exist. At 75 px tall the arm and the torso are one continuous tan mass and he reads
            // as a sack with a head; a rim light edges him against the room but cannot separate two
            // surfaces that face the same way under the same light, and SSAO is tuned at a 2 m
            // radius for corners, so a 10 cm arm-to-torso gap is below it. The split is therefore a
            // value: the sleeve material the garment is split into (male_casualsuit05_sleeve) sits
            // at 0.60 of the body in LINEAR light, which is a 20-22% drop once the frame is encoded
            // to sRGB - 60/255 on the torso down to about 47, a 13 level break, which survives the
            // grade's 1.16 contrast at the four pixels an arm is wide at that size. 0.78 linear
            // would have been the same number applied in the wrong space: it is only an 11% drop
            // on screen, and would have been invisible and reported as a failed fix.
            //
            // It is applied to the emissive as well as the albedo, and the emissive is the half
            // that matters: this jacket is mostly self-lit because its map averages 30/255, so
            // scaling albedo alone would barely move the picture. The blue is lifted relative to
            // the body so the sleeve also reads slightly cooler, which is what separates cloth
            // from cloth when the light cannot.
            const sleeve = materialName.includes("_sleeve");
            // THE PADS AND SLEEVES READ AS GREY PLASTIC ON AN OLIVE JACKET.
            //
            // Both materials sample the same map (`garment_baked-male_casualsuit05_diffuse`, mean
            // 26/30/30 - nearly black and slightly cool), so the map is not what separates them. Two
            // things in the material were: the sleeve's baseColorFactor is [0.6, 0.61, 0.67], a COOL
            // near-neutral multiplier, and its gloss is 0.9, a plastic sheen rather than a leather one.
            // Against the jacket's warm emissive lift that read as a separate pale object resting on
            // him rather than the same garment.
            //
            // Leather, on this body, is warm rather than neutral, darker than the vest rather than
            // lighter, and glossy at about half the value. The diffuse is warm and low so the map's
            // near-black is not multiplied by a cool 0.6; the emissive stays just under the vest's
            // 0.16/0.14/0.09 so the arm still separates from the torso at play size - the reason the
            // split exists at all - but it separates by VALUE now, not by being a different colour.
            if (sleeve) {
              material.diffuse = new pc.Color(0.42, 0.34, 0.26);
              material.emissive = new pc.Color(0.14, 0.12, 0.082);
              material.gloss = 0.42;
              material.metalness = 0.05;
            } else {
              material.emissive = new pc.Color(0.16, 0.14, 0.09);
            }
            material.emissiveIntensity = 1;
          }
          material.update();
          modelMaterials.push(material);
        }
      }
      root.addChild(loaded);
      // The imported body faces +Z; the rig convention is -Z (MovementModel turns -Z onto the
      // velocity), so the model is reconciled here rather than the convention being changed.
      loaded.setLocalEulerAngles(0, 180, 0);
      fitAndGround(loaded);

      loaded.addComponent("anim", { activate: true });
      anim = loaded.anim as pc.AnimComponent;
      locomotion = createLocomotionLayer(pc, loaded, anim);
      // The torch in his hand. The beam stays on the camera; this only makes the object exist and
      // point where the beam goes. The hand bone is the one the skeleton actually animates.
      const hand = loaded.findByName("mixamorig:RightHand") as pc.GraphNode | null;
      if (hand && options.app) {
        // Outward from the body's own centre line, so the prop hangs beside the hip and not inside it.
        const hp = hand.getPosition();
        const mp = loaded.getPosition();
        const outward = new pc.Vec3(hp.x - mp.x, 0, hp.z - mp.z);
        if (outward.lengthSq() < 1e-6) outward.set(0, 0, 0); else outward.normalize();
        torch = createTorchProp(options.app.graphicsDevice, hand, root.forward.clone(), outward);
      }
      for (const clip of container.animations) {
        const track = clip.resource as pc.AnimTrack;
        const name = track?.name || clip.name;
        anim.assignAnimation(name, track);
        modelClips.push(name);
      }

      const mapping = (["idle", "move", "run"] as const)
        .map((state) => `${state}=${resolveClipName(modelClips, state === "move" ? "walk" : state === "run" ? "chase" : "idle").clip ?? "MISSING"}`)
        .join(" ");
      console.info(`[player] model ${modelUrl}: clips ${mapping}`);

      model = loaded;
      hidePrimitives();
      setOpacity(opacity);
      // No Reduced Motion branch here: update() re-enables the component on the next frame, so a
      // disable at load was a no-op that read like a policy. Locomotion is never frozen for comfort.
      play("idle");
      if (app) {
        groundModelToFloor(app, loaded, "player", () =>
          root.getWorldTransform().getTranslation(new pc.Vec3()).y - HIP_HEIGHT);
      }
      (window as unknown as { __nfPlayerModel?: unknown }).__nfPlayerModel = {
        url: modelUrl, loaded: true, clips: modelClips.length
      };
    });
  }

  function setOpacity(value: number): void {
    const clamped = Math.max(0, Math.min(1, value));
    if (Math.abs(clamped - opacity) < 0.01) return;
    opacity = clamped;
    const solid = clamped >= 0.995;
    for (const material of materials) {
      material.opacity = clamped;
      material.blendType = solid ? pc.BLEND_NONE : pc.BLEND_NORMAL;
      material.depthWrite = solid;
      material.update();
    }
    for (const material of modelMaterials) {
      material.opacity = clamped;
      material.blendType = solid ? pc.BLEND_NONE : pc.BLEND_NORMAL;
      material.depthWrite = solid;
      material.update();
    }
    // The torch fades with the hand that holds it, or it hangs solid in a hand that is not drawn.
    for (const material of torch?.materials ?? []) {
      material.opacity = clamped;
      material.blendType = solid ? pc.BLEND_NONE : pc.BLEND_NORMAL;
      material.depthWrite = solid;
      material.update();
    }
    root.enabled = clamped > 0.02;
  }

  /**
   * The game believes the body, not the design intent.
   *
   * Runs once, after the clips have had half a second to move the skeleton. The crown is the head
   * bone plus the skull above it, taken from the authored bounds and the bind head height captured
   * before the anim component existed. The skinned AABB is deliberately not used: that is the
   * measurement that produced the 1.905 m overshoot the height fit had to be fixed for.
   */
  function reportStandingHeight(): boolean {
    if (!model || bindHeadY === null || bindCrown <= 0) return false;
    const head = model.findOne((node) => node.name === "mixamorig:Head" || node.name === "Head") as pc.Entity | null;
    if (!head) return false;
    const scale = model.getLocalScale().y;
    const crown = head.getPosition().y + (bindCrown - bindHeadY) * scale;
    const floor = root.getPosition().y - GAME_CONFIG.playerHeight * 0.5;
    const standing = crown - floor;
    if (!Number.isFinite(standing) || standing < 0.5) return false;
    const before = GAME_CONFIG.playerHeight;
    const oldHalf = before * 0.5;
    if (Math.abs(standing - before) > 0.005) {
      GAME_CONFIG.playerHeight = standing;
      // The entity origin sits half a body above the floor, so a shorter body stands lower. The
      // model's own offset grows by the same amount or his feet go through the floor.
      model.setLocalPosition(0, model.getPosition().y + (oldHalf - standing * 0.5), 0);
    }
    console.info(
      `[player] standing height ${standing.toFixed(3)} m (bind ${bindBodyHeight.toFixed(3)} m, scale ${scale.toFixed(4)}); playerHeight ${before.toFixed(3)} -> ${GAME_CONFIG.playerHeight.toFixed(3)}`
    );
    return true;
  }

  function update(dt: number, moving: boolean, running: boolean, speed = 0): void {
    elapsed += dt;
    // The flag is only set when the measurement SUCCEEDS. Setting it first is how a silent early
    // return becomes a permanent one: the line never prints and nothing says why.
    if (!standingReported && model && anim && elapsed > 0.5) {
      standingReported = reportStandingHeight();
    }

    if (model) {
      // Reduced Motion does NOT touch the locomotion playback rate.
      //
      // It used to multiply it by calm (0.22 with the setting on), which played the walk clip at
      // 0.28x while the body still travelled at 1.45 m/s: his feet moved at about a fifth of the
      // ground speed, a 72% slide, in the one configuration where the setting is on - for the people
      // who turned on an accessibility setting. Reduce Motion is about motion on screen: camera,
      // shake, bob, UI. A stride match is not a preference to be multiplied. If the character is ever
      // meant to move less for comfort, his MOVEMENT slows, which is visible and honest, rather than
      // his legs playing at a fifth rate under a body that does not.
      //
      // The animation is still not disabled: that was the older fault, a pose held while the body
      // translated, which is the same slide with nothing moving at all.
      if (anim && !anim.enabled) anim.enabled = true;
      play(!moving ? "idle" : running ? "run" : "move");
      if (anim) {
        // Stride-matched playback: the clip runs at the rate the ground is going past. A stand is
        // not travelling anywhere, so it plays at its own rate.
        const clipTable = CLIP_GROUND_SPEED[modelUrl ?? ""] ?? {};
        const authored = (currentClip ? clipTable[currentClip] : undefined) ?? FALLBACK_GROUND_SPEED;
        anim.speed = clipPlaybackRate(speed, authored, moving && speed > 0.05);
      }
      // The locomotion layer is not applied here. It runs once per frame from the prerender pass
      // in Game.ts, after the animation system has written the pose; this is where its inputs are
      // recorded, because this is where the ground speed lives.
      lastMotion = { dt, speed, moving, running };
      return;
    }

    // Procedural fallback: the same swing the shipped body has always used. It used to hold the
    // pose under Reduce Motion, which is the same slide in the one body nobody looks at - it only
    // shows when no model loaded, which is exactly when nobody is watching for it.
    const phase = elapsed * (running ? 10.5 : 6.5);
    const stride = moving ? Math.sin(phase) * (running ? 0.62 : 0.34) : 0;
    rig.leftLeg.setLocalEulerAngles(stride * 48, 0, 0);
    rig.rightLeg.setLocalEulerAngles(-stride * 48, 0, 0);
    rig.leftArm.setLocalEulerAngles(-stride * 0.84 * 44, 0, 0);
    rig.rightArm.setLocalEulerAngles(stride * 0.84 * 44, 0, 0);
    rig.head.setLocalEulerAngles(Math.sin(elapsed * 1.1) * 1.2, Math.sin(elapsed * 0.7) * 1.8, 0);
  }

  /**
   * The check that turns "the torch points the right way" from a hope into a reading: the angle
   * between the barrel's world direction and the camera's forward, printed once after load. Near
   * zero is right; anything else means the alignment at load did not hold.
   */
  function reportTorchAngle(): void {
    if (torchAngleReported || !torch || !options.app) return;
    const camera = options.app.root.findByName("ThirdPersonCamera");
    if (!camera) return;
    torchAngleReported = true;
    const barrel = torch.barrelDirection(new pc.Vec3());
    const beam = camera.forward.clone().normalize();
    const dot = Math.max(-1, Math.min(1, barrel.dot(beam)));
    const degrees = (Math.acos(dot) * 180) / Math.PI;
    console.info(`[player] torch barrel ${degrees.toFixed(1)}° off the camera forward`);
  }

  function applyPosture(frame: number): void {
    reportTorchAngle();
    locomotion?.apply(frame, lastMotion.dt, lastMotion.speed, lastMotion.moving, lastMotion.running);
  }

  return {
    root,
    rig,
    isModelLoaded: () => model !== null,
    currentMotion: () => motion,
    update,
    applyPosture,
    setOpacity
  };
}
