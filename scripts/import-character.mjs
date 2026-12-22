#!/usr/bin/env node
/**
 * import-character.mjs — turn a downloaded GLB into a NIGHTFALL character.
 *
 * A model that arrives from outside the repo is not usable as it lands. It has its own
 * bone names, its own units, its own idea of which way is forward, one clip where the
 * game asks for four, and often ten times the triangles a browser scene can afford.
 * This script does that conversion once, offline, and writes a report saying exactly
 * what it changed, so the game only ever loads a model that already fits the contract
 * in `src/game/systems/MonsterRoster.ts` and `src/game/systems/clipNames.ts`.
 *
 * It never edits the source file, and it never guesses silently: every step that had to
 * decide something writes the decision into the report.
 *
 *   node scripts/import-character.mjs <input.glb> --id stalker [options]
 *
 *   --id <monsterId>     which character this becomes; sets the default triangle cap
 *   --out <path>         output GLB (default public/models/<id>.glb)
 *   --report <path>      report JSON (default reports/character-import/<id>.json)
 *   --budget <n>         triangle cap; default 40000 for the stalker, 25000 otherwise
 *   --height <m>         rescale to this height in metres
 *   --yaw <deg>          force the facing correction instead of detecting it
 *   --keep-clips         do not rename clips, only report them
 *   --dry-run            analyse and report, write no GLB
 *
 * Exit code is non-zero when a check fails, so it can gate a merge.
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";

import { Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, prune, simplify, weld } from "@gltf-transform/functions";
import { stripUndrivenJoints } from "./strip-bones.mjs";
import { MeshoptSimplifier } from "meshoptimizer";

import { findInUse, parseRegister, validateRegister } from "./check-register.mjs";

// ---------------------------------------------------------------------------
// The contract
// ---------------------------------------------------------------------------

/**
 * The skeleton every NIGHTFALL character shares. Read out of the shipped
 * public/models/stalker.glb, which is the rig the player and the Stalker already use:
 * 21 joints, hips at y=0.95 m, face on -Z, origin on the floor.
 */
const CANONICAL_BONES = [
  "root", "hips", "spine", "chest", "neck", "head", "jaw",
  "clav_l", "arm_l", "fore_l", "hand_l",
  "clav_r", "arm_r", "fore_r", "hand_r",
  "thigh_l", "shin_l", "foot_l",
  "thigh_r", "shin_r", "foot_r"
];

/** Bones without which the rig is not humanoid enough to dress a walking character. */
const REQUIRED_BONES = [
  "hips", "spine", "chest", "head",
  "arm_l", "arm_r", "thigh_l", "thigh_r", "shin_l", "shin_r"
];

/** The clip names the runtime asks for, per state. Mirrors clipNames.ts. */
const CANONICAL_CLIPS = { idle: "idle", move: "walk", hunt: "chase", scare: "scare" };

/** Fallback copy of the vocabulary in src/game/systems/clipNames.ts, used if parsing it fails. */
const FALLBACK_FAMILIES = {
  idle: ["idle", "stand", "breath", "breathe", "rest", "pose", "loop"],
  move: ["walk", "move", "crawl", "locomotion", "patrol", "stalk", "slither", "shamble"],
  hunt: ["chase", "hunt", "run", "pursue", "sprint", "charge", "lunge"],
  scare: ["scare", "scream", "shout", "roar", "strike", "grab", "kill", "hit", "attack"]
};

/** PlayCanvas and glTF are Y-up, but the game's characters face local -Z. */
const DEFAULT_HEIGHT_M = { stalker: 2.0, presence: 2.2, warden: 2.4, nurse: 1.7, patient: 1.65, crawler: 1.1 };

// ---------------------------------------------------------------------------
// Reading a GLB without gltf-transform, so the verification is independent
// ---------------------------------------------------------------------------

function readGlb(buffer) {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const magic = view.getUint32(0, true);
  if (magic !== 0x46546c67) throw new Error("not a GLB: bad magic");
  const total = view.getUint32(8, true);
  let offset = 12;
  let json = null;
  let bin = null;
  while (offset < total) {
    const length = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    offset += 8;
    const chunk = buffer.subarray(offset, offset + length);
    offset += length;
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(chunk));
    else if (type === 0x004e4942) bin = chunk;
  }
  if (!json) throw new Error("not a GLB: no JSON chunk");
  return { json, bin, byteLength: buffer.byteLength };
}

/** Triangles as the file actually stores them, not as any tool claims. */
function countTriangles(json) {
  let triangles = 0;
  for (const mesh of json.meshes ?? []) {
    for (const primitive of mesh.primitives ?? []) {
      const mode = primitive.mode ?? 4;
      const count = primitive.indices !== undefined
        ? json.accessors[primitive.indices].count
        : json.accessors[primitive.attributes.POSITION]?.count ?? 0;
      if (mode === 4) triangles += Math.floor(count / 3);
    }
  }
  return triangles;
}

/** Pixel size of an embedded PNG or JPEG, read from its own header. */
function imageSize(bytes) {
  if (!bytes || bytes.length < 24) return null;
  // PNG: 8-byte signature, then IHDR length/type, then width and height as big-endian u32.
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { mime: "image/png", width: view.getUint32(16), height: view.getUint32(20) };
  }
  // WebP: three container variants, each storing the size differently.
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
      && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
    const tag = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
    if (tag === "VP8 ") {
      return { mime: "image/webp", width: ((bytes[27] << 8) | bytes[26]) & 0x3fff, height: ((bytes[29] << 8) | bytes[28]) & 0x3fff };
    }
    if (tag === "VP8L") {
      const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
      return { mime: "image/webp", width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (tag === "VP8X") {
      const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
      const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
      return { mime: "image/webp", width, height };
    }
  }
  // JPEG: walk the markers to the first Start Of Frame, which carries the size.
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i < bytes.length - 9) {
      if (bytes[i] !== 0xff) { i += 1; continue; }
      const marker = bytes[i + 1];
      const length = (bytes[i + 2] << 8) | bytes[i + 3];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { mime: "image/jpeg", height: (bytes[i + 5] << 8) | bytes[i + 6], width: (bytes[i + 7] << 8) | bytes[i + 8] };
      }
      i += 2 + length;
    }
  }
  return null;
}

/**
 * Does the file still describe a working skin?
 *
 * Decimation is the step that can quietly break a character: if JOINTS_0 or WEIGHTS_0
 * are dropped, or a joint index ends up past the end of the skeleton, the mesh still
 * loads and simply tears apart on the first frame. This reads the accessors to catch it.
 */
function skinIntegrity(json, bin) {
  const skin = (json.skins ?? [])[0];
  if (!skin) return { ok: false, reason: "no skin", skinnedPrimitives: 0, unskinnedPrimitives: 0 };
  const jointCount = skin.joints.length;
  const ibm = skin.inverseBindMatrices !== undefined ? json.accessors[skin.inverseBindMatrices] : null;
  const ibmOk = !ibm || ibm.count === jointCount;

  let skinnedPrimitives = 0;
  let unskinnedPrimitives = 0;
  let maxJointIndex = -1;
  let decoded = true;

  for (const mesh of json.meshes ?? []) {
    for (const primitive of mesh.primitives ?? []) {
      const joints = primitive.attributes.JOINTS_0;
      const weights = primitive.attributes.WEIGHTS_0;
      if (joints === undefined || weights === undefined) { unskinnedPrimitives += 1; continue; }
      skinnedPrimitives += 1;
      const accessor = json.accessors[joints];
      const view = accessor.bufferView !== undefined ? json.bufferViews[accessor.bufferView] : null;
      if (!view || !bin) { decoded = false; continue; }
      const componentSize = accessor.componentType === 5121 ? 1 : accessor.componentType === 5123 ? 2 : 0;
      if (!componentSize) { decoded = false; continue; }
      // Exported meshes usually interleave the vertex attributes, so the stride belongs
      // to the vertex and the joint indices sit at the accessor's own byte offset.
      const stride = view.byteStride ?? componentSize * 4;
      const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
      for (let i = 0; i < accessor.count; i += 1) {
        const base = start + i * stride;
        for (let c = 0; c < 4; c += 1) {
          const offset = base + c * componentSize;
          if (offset + componentSize > bin.length) { decoded = false; break; }
          const value = componentSize === 1 ? bin[offset] : bin[offset] | (bin[offset + 1] << 8);
          if (value > maxJointIndex) maxJointIndex = value;
        }
      }
    }
  }

  const indexOk = !decoded || maxJointIndex < jointCount;
  return {
    ok: unskinnedPrimitives === 0 && ibmOk && indexOk,
    reason: unskinnedPrimitives > 0 ? `${unskinnedPrimitives} primitive(s) lost their skin`
      : !ibmOk ? `inverse bind matrices ${ibm?.count} vs ${jointCount} joints`
      : !indexOk ? `joint index ${maxJointIndex} is past the end of a ${jointCount} bone skeleton`
      : "skin intact",
    jointCount,
    skinnedPrimitives,
    unskinnedPrimitives,
    maxJointIndex,
    decodedIndices: decoded
  };
}

/** Everything the report says about a file, straight out of the file. */
function describe(buffer) {
  const { json, bin, byteLength } = readGlb(buffer);
  const textures = [];
  for (const image of json.images ?? []) {
    const view = image.bufferView !== undefined ? json.bufferViews[image.bufferView] : null;
    if (!view || !bin) { textures.push({ name: image.name ?? null, mime: image.mimeType ?? null, bytes: null }); continue; }
    const bytes = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    const size = imageSize(bytes);
    textures.push({ name: image.name ?? null, mime: size?.mime ?? image.mimeType ?? null, width: size?.width ?? null, height: size?.height ?? null, bytes: view.byteLength });
  }
  const skin = (json.skins ?? [])[0];
  return {
    triangles: countTriangles(json),
    bytes: byteLength,
    nodes: (json.nodes ?? []).length,
    meshes: (json.meshes ?? []).length,
    skins: (json.skins ?? []).length,
    joints: skin ? skin.joints.map((index) => json.nodes[index].name ?? `node${index}`) : [],
    clips: (json.animations ?? []).map((animation) => animation.name ?? "(unnamed)"),
    materials: (json.materials ?? []).map((material) => material.name ?? "(unnamed)"),
    textures,
    generator: json.asset?.generator ?? null,
    skin: skinIntegrity(json, bin),
    /** A channel pointing at a sampler that is not in its animation cannot be played. */
    animationChannelsWithoutSampler: (json.animations ?? []).reduce((sum, animation) => {
      const samplers = animation.samplers?.length ?? 0;
      return sum + (animation.channels ?? []).filter((channel) => channel.sampler === undefined || channel.sampler >= samplers).length;
    }, 0),
    /** Animation input accessors must carry min/max; this is the check for it. */
    animationInputsWithoutRange: (json.animations ?? []).flatMap((animation) =>
      animation.samplers.map((sampler) => json.accessors[sampler.input]).filter((accessor) => !accessor.min || !accessor.max).length
    ).reduce((sum, n) => sum + n, 0)
  };
}

// ---------------------------------------------------------------------------
// Skeleton mapping
// ---------------------------------------------------------------------------

const VENDOR_PREFIX = /^(mixamorig\d*|bip0?\d+|armature|rig|root|j_|def-|org-|mch-|bn_|bone_)/;

/** Strip the decoration exporters add, so 'mixamorig:LeftArm' and 'L_UpperArm' compare. */
function normalizeBoneName(raw) {
  return String(raw).toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Which side of the body a bone is on, if the name says. */
function sideOf(raw) {
  const name = String(raw).toLowerCase();
  if (/(^|[^a-z])(left)([^a-z]|$)/.test(name) || /left/.test(name)) return "l";
  if (/(^|[^a-z])(right)([^a-z]|$)/.test(name) || /right/.test(name)) return "r";
  if (/(^|[_.\s:])l([_.\s:]|$)/.test(name)) return "l";
  if (/(^|[_.\s:])r([_.\s:]|$)/.test(name)) return "r";
  if (/^l[_.]/.test(name)) return "l";
  if (/^r[_.]/.test(name)) return "r";
  return null;
}

/**
 * Role rules, in the order they are tested. Order matters: 'forearm' has to be read
 * before 'arm', and 'lowerleg' before 'leg', or every forearm becomes an upper arm.
 */
const ROLE_RULES = [
  ["jaw", ["jaw", "chin", "mandible"]],
  ["fore", ["forearm", "lowerarm", "elbow", "ulna"]],
  ["hand", ["hand", "wrist"]],
  ["shin", ["shin", "calf", "lowerleg", "knee", "tibia"]],
  ["foot", ["foot", "ankle", "heel"]],
  ["clav", ["clavicle", "collarbone", "shoulder"]],
  ["thigh", ["thigh", "upperleg", "upleg", "femur", "hip"]],
  ["arm", ["upperarm", "arm", "humerus"]],
  ["head", ["head"]],
  ["neck", ["neck"]],
  ["chest", ["chest", "upperchest", "thorax", "spine1", "spine2", "spine3"]],
  ["spine", ["spine", "abdomen", "waist", "torso"]],
  ["hips", ["hips", "pelvis", "hip", "root"]]
];

function roleOf(raw) {
  const normalized = normalizeBoneName(raw);
  const stripped = normalized.replace(VENDOR_PREFIX, "");
  const compact = stripped.length >= 3 ? stripped : normalized;
  if (/(end|tip|nub)$/.test(compact)) return null;
  for (const [role, words] of ROLE_RULES) {
    if (words.some((word) => compact === word)) return { role, exact: true };
  }
  for (const [role, words] of ROLE_RULES) {
    if (words.some((word) => compact.includes(word))) return { role, exact: false };
  }
  // Mixamo calls the lower leg "LeftLeg" and the upper arm "LeftArm"; by this point
  // those words have not matched anything, so the suffix decides.
  if (/leg$/.test(compact)) return { role: "shin", exact: false };
  if (/arm$/.test(compact)) return { role: "arm", exact: false };
  return null;
}

/**
 * Rename the source skeleton's joints onto the canonical names.
 *
 * Skinning weights and animation channels address joints by index, not by name, so
 * renaming a joint node cannot break the bind: nothing has to be re-weighted. A joint
 * that already carries a canonical name is never touched, which makes the script safe
 * to run over the repo's own models.
 */
function mapSkeleton(root) {
  const skin = root.listSkins()[0];
  if (!skin) return { mapped: {}, unmapped: [], missing: [...CANONICAL_BONES], humanoid: false };

  const joints = skin.listJoints();
  const used = new Set();
  const mapped = {};
  const unmapped = [];

  // Pass 1: already correct, leave alone.
  for (const joint of joints) {
    const name = joint.getName();
    if (CANONICAL_BONES.includes(name) && !used.has(name)) {
      used.add(name);
      mapped[name] = name;
    }
  }

  // Depth, so a deeper joint never takes a bone a shallower one should own.
  const depth = new Map();
  const walk = (node, d) => { depth.set(node, d); for (const child of node.listChildren()) walk(child, d + 1); };
  for (const node of root.listNodes().filter((n) => !n.getParentNode())) walk(node, 0);

  const candidates = joints
    .filter((joint) => !used.has(joint.getName()))
    .map((joint) => ({ joint, role: roleOf(joint.getName()), side: sideOf(joint.getName()), depth: depth.get(joint) ?? 0 }))
    .filter((candidate) => candidate.role)
    .sort((a, b) => a.depth - b.depth);

  for (const candidate of candidates) {
    const role = candidate.role.role;
    const sided = ["clav", "arm", "fore", "hand", "thigh", "shin", "foot"].includes(role);
    const canonical = sided ? `${role}_${candidate.side}` : role;
    if (sided && !candidate.side) { unmapped.push(candidate.joint.getName()); continue; }
    if (!CANONICAL_BONES.includes(canonical) || used.has(canonical)) {
      if (!CANONICAL_BONES.includes(canonical)) unmapped.push(candidate.joint.getName());
      continue;
    }
    used.add(canonical);
    mapped[canonical] = candidate.joint.getName();
    candidate.joint.setName(canonical);
  }

  // A simple rig's top joint is often called root and is really the pelvis.
  if (!used.has("hips")) {
    const fallback = joints
      .filter((joint) => /^(root|pelvis|hip|bip0\d*|armature)$/i.test(joint.getName().replace(/[^a-zA-Z0-9]/g, "")))
      .sort((a, b) => (depth.get(a) ?? 0) - (depth.get(b) ?? 0))[0];
    if (fallback) {
      used.add("hips");
      mapped.hips = fallback.getName();
      fallback.setName("hips");
    }
  }

  // The topmost joint above the hips is the armature root. A foreign rig names it
  // "Armature" or "Sketchfab_Scene" or leaves it as a bare node; call it root.
  if (!used.has("root") && mapped.hips) {
    const hips = joints.find((joint) => joint.getName() === "hips");
    let node = hips?.getParentNode() ?? null;
    let highest = null;
    while (node && joints.includes(node)) { highest = node; node = node.getParentNode(); }
    if (highest && !CANONICAL_BONES.includes(highest.getName())) {
      used.add("root");
      mapped.root = highest.getName();
      highest.setName("root");
    }
  }

  // A UE-style skeleton has spine_01, spine_02, spine_03: the first takes "spine", so the
  // upper ones are left over. The deepest remaining spine bone is the chest.
  if (!used.has("chest")) {
    const spare = joints
      .filter((joint) => !used.has(joint.getName()) && /spine|chest/i.test(normalizeBoneName(joint.getName())))
      .sort((a, b) => (depth.get(b) ?? 0) - (depth.get(a) ?? 0))[0];
    if (spare) {
      used.add("chest");
      mapped.chest = spare.getName();
      spare.setName("chest");
    }
  }

  const missing = CANONICAL_BONES.filter((bone) => !used.has(bone));
  const humanoid = REQUIRED_BONES.every((bone) => used.has(bone));
  return { mapped, unmapped: unmapped.filter((name) => !Object.values(mapped).includes(name)), missing, humanoid };
}

// ---------------------------------------------------------------------------
// Orientation and scale
// ---------------------------------------------------------------------------

/** Bounds of every mesh in the document, with node transforms applied. */
function worldBounds(root, skip = () => false) {
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh || skip(node)) continue;
    const m = node.getWorldMatrix();
    for (const primitive of mesh.listPrimitives()) {
      const position = primitive.getAttribute("POSITION");
      if (!position) continue;
      const lo = position.getMin([]);
      const hi = position.getMax([]);
      for (const x of [lo[0], hi[0]]) {
        for (const y of [lo[1], hi[1]]) {
          for (const z of [lo[2], hi[2]]) {
            const wx = m[0] * x + m[4] * y + m[8] * z + m[12];
            const wy = m[1] * x + m[5] * y + m[9] * z + m[13];
            const wz = m[2] * x + m[6] * y + m[10] * z + m[14];
            min = [Math.min(min[0], wx), Math.min(min[1], wy), Math.min(min[2], wz)];
            max = [Math.max(max[0], wx), Math.max(max[1], wy), Math.max(max[2], wz)];
          }
        }
      }
    }
  }
  return { min, max };
}

function meshBounds(node) {
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];
  const visit = (current) => {
    const mesh = current.getMesh();
    if (mesh) {
      for (const primitive of mesh.listPrimitives()) {
        const position = primitive.getAttribute("POSITION");
        if (!position) continue;
        const lo = position.getMin([]);
        const hi = position.getMax([]);
        for (let i = 0; i < 3; i += 1) {
          min[i] = Math.min(min[i], lo[i]);
          max[i] = Math.max(max[i], hi[i]);
        }
      }
    }
    for (const child of current.listChildren()) visit(child);
  };
  visit(node);
  return { min, max };
}

/** Is the face on -Z (the game's forward) or on +Z (glTF's stated front)? */
function detectFacing(root) {
  const jaw = root.listNodes().find((node) => node.getName() === "jaw");
  const head = root.listNodes().find((node) => node.getName() === "head");
  if (jaw && head) {
    const z = jaw.getWorldTranslation()[2] - head.getWorldTranslation()[2];
    if (Math.abs(z) > 1e-4) return { yaw: z < 0 ? 0 : 180, via: "jaw offset" };
  }
  // A rig with no jaw still says which way it faces through its feet: the ball or toe
  // joint sits in front of the ankle.
  for (const side of ["l", "r"]) {
    const foot = root.listNodes().find((node) => node.getName() === `foot_${side}`);
    if (!foot) continue;
    const toe = foot.listChildren().find((child) => /ball|toe/i.test(child.getName()));
    if (!toe) continue;
    const z = toe.getWorldTranslation()[2] - foot.getWorldTranslation()[2];
    if (Math.abs(z) > 1e-4) return { yaw: z < 0 ? 0 : 180, via: `toe offset (foot_${side})` };
  }
  const head2 = root.listNodes().find((node) => node.getName() === "head");
  if (head2) {
    for (const child of head2.listChildren()) {
      const z = child.getWorldTranslation()[2] - head2.getWorldTranslation()[2];
      if (Math.abs(z) > 0.02) return { yaw: z < 0 ? 0 : 180, via: `head child ${child.getName()} offset` };
    }
  }
  return { yaw: null, via: "none" };
}

/**
 * Put the model in the game's frame: metres, origin between the feet, face on -Z.
 *
 * A wrapper node carries the correction, so the model's own nodes keep the transforms
 * the animation was authored against.
 */
function orientAndScale(doc, root, options) {
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  const meshNode = root.listNodes().find((node) => node.getMesh());
  if (!meshNode) throw new Error("model has no mesh node");

  const bounds = worldBounds(root);
  const rawHeight = bounds.max[1] - bounds.min[1];
  if (!Number.isFinite(rawHeight) || rawHeight <= 0) throw new Error("model has no measurable height");

  const facing = options.yaw !== undefined ? { yaw: options.yaw, via: "forced by --yaw" } : detectFacing(root);

  // A height outside a human range means the file is in centimetres or inches, not metres.
  let targetHeight = options.height ?? null;
  let reason = "as authored";
  if (targetHeight === null && (rawHeight < 0.25 || rawHeight > 4.5)) {
    targetHeight = DEFAULT_HEIGHT_M[options.id] ?? 1.8;
    reason = `units corrected: ${rawHeight.toFixed(2)} is outside a metre-scale character, rescaled to ${targetHeight} m`;
  }
  const scale = targetHeight ? targetHeight / rawHeight : 1;
  const yaw = facing.yaw ?? 0;

  const wrapper = doc.createNode(`${options.id}_import`);
  for (const child of [...scene.listChildren()]) {
    scene.removeChild(child);
    wrapper.addChild(child);
  }
  scene.addChild(wrapper);

  const radians = (yaw * Math.PI) / 180;
  wrapper.setRotation([0, Math.sin(radians / 2), 0, Math.cos(radians / 2)]);
  wrapper.setScale([scale, scale, scale]);

  // Centre on the origin in X/Z and stand the feet on y=0, after the rotation.
  const corners = [];
  for (const x of [bounds.min[0], bounds.max[0]]) {
    for (const y of [bounds.min[1], bounds.max[1]]) {
      for (const z of [bounds.min[2], bounds.max[2]]) {
        const rx = x * Math.cos(radians) + z * Math.sin(radians);
        const rz = -x * Math.sin(radians) + z * Math.cos(radians);
        corners.push([rx * scale, y * scale, rz * scale]);
      }
    }
  }
  const lo = [0, 1, 2].map((i) => Math.min(...corners.map((c) => c[i])));
  const hi = [0, 1, 2].map((i) => Math.max(...corners.map((c) => c[i])));
  wrapper.setTranslation([
    -(lo[0] + hi[0]) / 2,
    -lo[1],
    -(lo[2] + hi[2]) / 2
  ]);

  return {
    rawHeight,
    targetHeight: targetHeight ?? rawHeight * scale,
    scale,
    scaleReason: reason,
    facing: facing.via,
    yawDeg: yaw,
    bounds: { min: lo, max: hi }
  };
}

// ---------------------------------------------------------------------------
// Clips
// ---------------------------------------------------------------------------

/** Read the vocabulary out of the TypeScript, so the two cannot drift apart. */
function loadFamilies(repoRoot) {
  const file = path.join(repoRoot, "src/game/systems/clipNames.ts");
  try {
    const source = fs.readFileSync(file, "utf8");
    const block = source.match(/const FAMILIES[^=]*=\s*\{([\s\S]*?)\};/);
    if (!block) throw new Error("FAMILIES block not found");
    const families = {};
    for (const line of block[1].split("\n")) {
      const match = line.match(/(\w+):\s*\[([^\]]*)\]/);
      if (match) families[match[1]] = match[2].split(",").map((word) => word.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
    }
    if (!Object.keys(families).length) throw new Error("FAMILIES empty");
    return { families, source: file };
  } catch (error) {
    return { families: FALLBACK_FAMILIES, source: `built-in copy (could not read clipNames.ts: ${error.message})` };
  }
}

const compact = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** The same resolution order clipNames.ts uses: exact, normalized, synonym, partial. */
function resolveClip(available, wanted, families) {
  if (!available.length) return { clip: null, via: "none" };
  if (available.includes(wanted)) return { clip: wanted, via: "exact" };
  const target = compact(wanted);
  const same = available.find((clip) => compact(clip) === target);
  if (same) return { clip: same, via: "normalized" };
  const family = Object.entries(families).find(([state, words]) => state === target || words.includes(target))?.[1] ?? [];
  for (const word of family) {
    const hit = available.find((clip) => compact(clip) === word);
    if (hit) return { clip: hit, via: "synonym" };
  }
  for (const word of family) {
    const hit = available.find((clip) => compact(clip).includes(word));
    if (hit) return { clip: hit, via: "partial" };
  }
  return { clip: null, via: "none" };
}

/** A copy of a clip played at a different tempo, for models that ship one clip only. */
function deriveClip(doc, source, name, factor) {
  const animation = doc.createAnimation(name);
  for (const channel of source.listChannels()) {
    const sampler = channel.getSampler();
    const input = sampler.getInput();
    const times = input.getArray();
    if (!times) continue;
    const scaled = new Float32Array(times.length);
    for (let i = 0; i < times.length; i += 1) scaled[i] = times[i] * factor;
    const accessor = doc.createAccessor(`${name}_time`)
      .setType("SCALAR")
      .setArray(scaled);
    const copy = doc.createAnimationSampler()
      .setInput(accessor)
      .setOutput(sampler.getOutput())
      .setInterpolation(sampler.getInterpolation());
    const target = doc.createAnimationChannel()
      .setTargetNode(channel.getTargetNode())
      .setTargetPath(channel.getTargetPath())
      .setSampler(copy);
    // The sampler has to belong to this animation as well as the channel, or it is an
    // orphan: prune deletes it and the channel is written with no sampler at all, which
    // PlayCanvas rejects at load with "reading 'paths'". This was a real bug, caught by
    // loading the output in the game rather than by the offline report.
    animation.addSampler(copy);
    animation.addChannel(target);
  }
  return animation;
}

/**
 * Give the model the four clips the runtime asks for.
 *
 * Renaming is preferred to retiming, and retiming is labelled as such in the report:
 * a slowed walk is a placeholder for an idle, not an idle, and the log has to say so.
 */
function normalizeClips(doc, root, families, keep) {
  const animations = root.listAnimations();
  // A T-pose rigged mesh with no animation library yet is a real deliverable: the body
  // stands in the world holding its bind pose. Nothing to resolve, nothing to derive.
  if (!animations.length) {
    return { renames: {}, derived: [], unresolved: [], available: [], static: true };
  }
  const names = animations.map((animation) => animation.getName());
  const renames = {};
  const derived = [];
  const unresolved = [];

  if (keep) return { renames, derived, unresolved, available: names };

  for (const [state, wanted] of Object.entries(CANONICAL_CLIPS)) {
    const found = resolveClip(names.filter((name) => !Object.values(renames).includes(name)), wanted, families);
    if (found.clip) {
      // A clip whose own name is already vocabulary for this state is left alone: the
      // runtime resolves by meaning, and renaming a shipped model's "approach" to
      // "chase" would churn a file that already works for no gain.
      const alreadyVocabulary = (families[state] ?? []).includes(compact(found.clip));
      if (found.clip !== wanted && !alreadyVocabulary) {
        const animation = animations.find((a) => a.getName() === found.clip);
        if (animation) { animation.setName(wanted); renames[found.clip] = wanted; }
      }
      continue;
    }
    unresolved.push(state);
  }

  // One clip and four states: keep the original as the locomotion clip and retime copies.
  const base = root.listAnimations().find((animation) => animation.getName() === CANONICAL_CLIPS.move)
    ?? root.listAnimations()[0];
  if (base) {
    // Derive only the states that nothing resolved to. Checking for a clip literally
    // named "chase" is not the same thing: a model whose hunt clip is called "approach"
    // is already covered, and deriving a second one leaves a clip nothing plays.
    if (unresolved.includes("idle")) {
      deriveClip(doc, base, CANONICAL_CLIPS.idle, 1.7);
      derived.push({ clip: CANONICAL_CLIPS.idle, from: base.getName(), factor: 1.7 });
    }
    if (unresolved.includes("hunt")) {
      deriveClip(doc, base, CANONICAL_CLIPS.hunt, 0.62);
      derived.push({ clip: CANONICAL_CLIPS.hunt, from: base.getName(), factor: 0.62 });
    }
  }
  return { renames, derived, unresolved, available: root.listAnimations().map((a) => a.getName()) };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const args = { input: null, keepClips: false, dryRun: false };
  const rest = argv.slice(2);
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (!arg.startsWith("--")) { args.input = arg; continue; }
    const key = arg.slice(2);
    const next = rest[i + 1];
    switch (key) {
      case "id": args.id = next; i += 1; break;
      case "out": args.out = next; i += 1; break;
      case "report": args.report = next; i += 1; break;
      case "budget": args.budget = Number(next); i += 1; break;
      case "height": args.height = Number(next); i += 1; break;
      case "yaw": args.yaw = Number(next); i += 1; break;
      case "expect-triangles": args.expectTriangles = Number(next); i += 1; break;
      case "max-bytes": args.maxBytes = Number(next); i += 1; break;
      case "max-texture": args.maxTexture = Number(next); i += 1; break;
      case "register": args.register = next; i += 1; break;
      case "clips-from": args.clipsFrom = next; i += 1; break;
      case "clips": args.clips = next.split(",").map((n) => n.trim()).filter(Boolean); i += 1; break;
      case "recolour": args.recolour = true; break;
      case "hair": args.hair = (args.hair ?? []).concat(next.split(",").map((n) => n.trim()).filter(Boolean)); i += 1; break;
      case "keep-clips": args.keepClips = true; break;
      case "dry-run": args.dryRun = true; break;
      default: throw new Error(`unknown option --${key}`);
    }
  }
  if (!args.input) throw new Error("usage: import-character.mjs <input.glb> --id <monsterId>");
  return args;
}

async function main() {
  const args = parseArgs(process.argv);
  const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
  const id = args.id ?? path.basename(args.input, ".glb");
  // The licence register names files nf_monster_stalker.glb; the role is the part that
  // decides the budget, so the planned file name is safe to pass as the id.
  const roleId = id.replace(/^nf_(monster_)?/, "");
  const budget = args.budget ?? (roleId === "stalker" ? 40000 : 25000);
  const outPath = path.resolve(repoRoot, args.out ?? `public/models/${id}.glb`);
  const reportPath = path.resolve(repoRoot, args.report ?? `reports/character-import/${id}.json`);

  const inputBytes = fs.readFileSync(path.resolve(args.input));
  const before = describe(inputBytes);

  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.readBinary(inputBytes);
  const root = doc.getRoot();

  const rig = mapSkeleton(root);
  // The register is checked before the file is touched: a file that is not in use, or a
  // register that contradicts itself, stops here rather than becoming a shipped asset.
  let registerRow = null;
  if (args.register) {
    const register = parseRegister(fs.readFileSync(path.resolve(args.register), "utf8"));
    const { problems } = validateRegister(register);
    if (problems.length) throw new Error(`register has ${problems.length} problem(s): ${problems.join("; ")}`);
    const row = findInUse(register, roleId) ?? findInUse(register, id);
    if (!row) throw new Error(`${roleId} is not in the register`);
    if (row.status !== "in_use") throw new Error(`${roleId} is marked removed in the register: ${row.reason || "no reason given"}`);
    registerRow = row;
    if (args.expectTriangles === undefined) args.expectTriangles = Number(row.triangles);
  }

  const transform = orientAndScale(doc, root, { id: roleId, height: args.height, yaw: args.yaw });
  // A separate animation library is the normal case for these packs: the body ships
  // rigged and bare, the clips ship in their own file. Copy the clips across by node
  // name, which is what makes them land on the right bones.
  let borrowed = null;
  if (args.clipsFrom) {
    const library = await io.readBinary(fs.readFileSync(path.resolve(args.clipsFrom)));
    const nodesByName = new Map(root.listNodes().map((node) => [node.getName(), node]));
    // The skeleton was already renamed onto the canonical rig, so a clip library authored
    // against the original names (pelvis, spine_01, Head) would find nothing. Map the old
    // names back onto the renamed joints, or the clip lands on fingers and feet only and
    // the body stands in its bind pose looking exactly like a broken import.
    for (const [canonical, original] of Object.entries(rig.mapped)) {
      const node = nodesByName.get(canonical);
      if (node && original && !nodesByName.has(original)) nodesByName.set(original, node);
    }
    const copyAccessor = (accessor, suffix) => {
      const array = accessor.getArray();
      if (!array) return null;
      return doc.createAccessor(`${accessor.getName() || "lib"}_${suffix}`)
        .setType(accessor.getType())
        .setArray(array.slice());
    };
    borrowed = { from: path.resolve(args.clipsFrom), copied: [], skipped: [], missingBones: new Set() };
    for (const animation of library.getRoot().listAnimations()) {
      const name = animation.getName();
      if (args.clips && !args.clips.includes(name)) continue;
      const target = doc.createAnimation(name);
      let channels = 0;
      for (const channel of animation.listChannels()) {
        const sourceNode = channel.getTargetNode();
        const node = nodesByName.get(sourceNode?.getName());
        if (!node) { if (sourceNode) borrowed.missingBones.add(sourceNode.getName()); continue; }
        const sampler = channel.getSampler();
        const input = copyAccessor(sampler.getInput(), "time");
        const output = copyAccessor(sampler.getOutput(), "value");
        if (!input || !output) continue;
        const copy = doc.createAnimationSampler().setInput(input).setOutput(output).setInterpolation(sampler.getInterpolation());
        target.addSampler(copy);
        target.addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(channel.getTargetPath()).setSampler(copy));
        channels += 1;
      }
      if (channels) borrowed.copied.push({ clip: name, channels });
      else borrowed.skipped.push(name);
    }
    borrowed.missingBones = [...borrowed.missingBones];
  }

  // Hair ships as separate rigged files carrying their own copy of the same 65-joint
  // skeleton. Because the joint order is identical, the body's skin can drive the hair
  // mesh directly: copy the geometry, reuse the body's skin, and match the material by
  // name so the shared hair texture the body already has is reused rather than duplicated.
  let hairMerged = null;
  if (args.hair?.length) {
    const bodySkin = root.listSkins()[0];
    hairMerged = [];
    for (const hairPath of args.hair) {
      const hairDoc = await io.readBinary(fs.readFileSync(path.resolve(hairPath)));
      const hairRoot = hairDoc.getRoot();
      const hairSkin = hairRoot.listSkins()[0];
      // The body's joints were renamed onto the canonical rig before this runs, so compare
      // the hair against the names the body was authored with, not the ones we gave it.
      const originalOf = (name) => Object.entries(rig.mapped).find(([canonical]) => canonical === name)?.[1] ?? name;
      const bodyJoints = bodySkin.listJoints().map((joint) => originalOf(joint.getName()));
      const hairJoints = hairSkin ? hairSkin.listJoints().map((joint) => joint.getName()) : [];
      if (hairJoints.join() !== bodyJoints.join()) {
        hairMerged.push({ file: path.basename(hairPath), merged: false, reason: "skeleton does not match the body, not merged" });
        continue;
      }
      let added = 0;
      const skippedMaterials = new Set();
      for (const node of hairRoot.listNodes()) {
        const mesh = node.getMesh();
        if (!mesh) continue;
        const target = doc.createMesh(`Hair_${mesh.getName() || added}`);
        for (const primitive of mesh.listPrimitives()) {
          const copy = doc.createPrimitive();
          for (const semantic of primitive.listSemantics()) {
            const accessor = primitive.getAttribute(semantic);
            const array = accessor.getArray();
            if (!array) continue;
            copy.setAttribute(semantic, doc.createAccessor(semantic)
              .setType(accessor.getType())
              .setArray(array.slice())
              .setNormalized(accessor.getNormalized()));
          }
          const indices = primitive.getIndices();
          if (indices?.getArray()) copy.setIndices(doc.createAccessor("indices").setType("SCALAR").setArray(indices.getArray().slice()));
          const materialName = primitive.getMaterial()?.getName();
          const material = root.listMaterials().find((candidate) => candidate.getName() === materialName);
          if (material) copy.setMaterial(material);
          else if (materialName) skippedMaterials.add(materialName);
          target.addPrimitive(copy);
        }
        const hairNode = doc.createNode(`Hair_${path.basename(hairPath, ".glb")}`);
        hairNode.setMesh(target);
        hairNode.setSkin(bodySkin);
        (root.getDefaultScene() ?? root.listScenes()[0]).addChild(hairNode);
        added += 1;
      }
      hairMerged.push({
        file: path.basename(hairPath),
        merged: added > 0,
        meshes: added,
        reason: added ? "merged onto the body's skin" : "no mesh found",
        materialsMissingOnBody: [...skippedMaterials]
      });
    }
  }

  // Clothing, the cheap way that still keeps a face. Body, head and hands share one mesh
  // and one material on these packs, so tinting the material darkens the face too. A
  // vertex colour mask costs one attribute instead of a material split: dark fabric on
  // the body, untouched skin above the neck and around the hands. glTF multiplies COLOR_0
  // into the base colour, so the material and the textures are not touched at all.
  let recolour = null;
  if (args.recolour) {
    const skinNodes = ["head", "neck", "hand_l", "hand_r"]
      .map((name) => root.listNodes().find((node) => node.getName() === name))
      .filter(Boolean);
    const skinPoints = skinNodes.map((node) => node.getWorldTranslation());
    const neckY = root.listNodes().find((node) => node.getName() === "neck")?.getWorldTranslation()[1] ?? null;
    const handRadius = 0.16;
    const fabric = [0.135, 0.15, 0.175];
    let painted = 0;
    let skinned = 0;
    const candidates = root.listNodes().filter((node) => node.getMesh())
      .map((node) => ({ node, tris: node.getMesh().listPrimitives().reduce((sum, p) => sum + (p.getIndices()?.getCount() ?? 0) / 3, 0) }))
      .sort((a, b) => b.tris - a.tris);
    const body = candidates[0]?.node;
    if (body && neckY !== null) {
      const matrix = body.getWorldMatrix();
      for (const primitive of body.getMesh().listPrimitives()) {
        const position = primitive.getAttribute("POSITION");
        const array = position?.getArray();
        if (!array) continue;
        const colours = new Float32Array((array.length / 3) * 4);
        for (let i = 0; i < array.length / 3; i += 1) {
          const x = array[i * 3];
          const y = array[i * 3 + 1];
          const z = array[i * 3 + 2];
          const wx = matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12];
          const wy = matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13];
          const wz = matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14];
          let isSkin = wy > neckY;
          if (!isSkin) {
            for (const point of skinPoints) {
              const dx = wx - point[0];
              const dy = wy - point[1];
              const dz = wz - point[2];
              if (dx * dx + dy * dy + dz * dz < handRadius * handRadius) { isSkin = true; break; }
            }
          }
          const tone = isSkin ? [1, 1, 1] : fabric;
          colours[i * 4] = tone[0];
          colours[i * 4 + 1] = tone[1];
          colours[i * 4 + 2] = tone[2];
          colours[i * 4 + 3] = 1;
          if (isSkin) skinned += 1; else painted += 1;
        }
        primitive.setAttribute("COLOR_0", doc.createAccessor("COLOR_0").setType("VEC4").setArray(colours));
      }
      recolour = { bodyMesh: body.getName(), fabric, verticesFabric: painted, verticesSkin: skinned, neckY };
    }
  }

  const families = loadFamilies(repoRoot);
  const clips = normalizeClips(doc, root, families.families, args.keepClips);

  // Every joint no shipped clip moves comes out here, before decimation, so the joints
  // that survive are the ones the clips the runtime asks for actually drive. A bone with
  // no animated channel deforms exactly like its parent, so its weights are folded into
  // that parent and the skin is unchanged - this is a deletion, not a reduction.
  const stripped = stripUndrivenJoints(doc, root, { keepNames: REQUIRED_BONES });

  // Decimation runs last, after the skeleton is renamed, so nothing can rename a
  // simplified joint out from under the weights.
  let decimation = { applied: false, trianglesBefore: before.triangles, trianglesAfter: before.triangles, budget, ratio: null };
  if (before.triangles > budget) {
    await MeshoptSimplifier.ready;
    const ratio = Math.max(0.02, budget / before.triangles);
    await doc.transform(weld(), dedup(), simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.005, lockBorder: false }), prune());
    decimation = { applied: true, trianglesBefore: before.triangles, budget, ratio };
  } else {
    await doc.transform(dedup(), prune());
  }

  const outputBytes = args.dryRun ? null : Buffer.from(await io.writeBinary(doc));
  const after = outputBytes ? describe(outputBytes) : null;
  if (decimation.applied && after) decimation.trianglesAfter = after.triangles;

  // Checks are made against the written file, not against the in-memory document.
  const checks = [];
  const observed = after ?? describe(Buffer.from(await io.writeBinary(doc)));

  // Height is measured on the written file, not taken on trust from the in-memory document.
  let measuredHeight = null;
  if (outputBytes) {
    try {
      const checkDoc = await io.readBinary(outputBytes);
      // Hair rides above the skull, so measure the body itself or the check reports the
      // haircut as a scale error.
      const bounds = worldBounds(checkDoc.getRoot(), (node) => node.getName().startsWith("Hair_"));
      measuredHeight = bounds.max[1] - bounds.min[1];
    } catch { /* reported as a failed check below */ }
  }
  checks.push({
    name: "height matches target",
    ok: measuredHeight !== null && Math.abs(measuredHeight - transform.targetHeight) <= 0.02,
    detail: measuredHeight === null ? "could not measure the written file" : `${measuredHeight.toFixed(3)} m vs ${transform.targetHeight.toFixed(3)} m target`
  });
  checks.push({ name: "triangles within budget", ok: observed.triangles <= budget, detail: `${observed.triangles} <= ${budget}` });
  checks.push({ name: "skeleton preserved", ok: observed.joints.length >= REQUIRED_BONES.length, detail: `${observed.joints.length} joints` });
  const missingRequired = REQUIRED_BONES.filter((bone) => !observed.joints.includes(bone));
  checks.push({ name: "humanoid bones present", ok: missingRequired.length === 0, detail: missingRequired.length ? `missing ${missingRequired.join(", ")}` : "all required bones mapped" });
  const resolved = Object.fromEntries(Object.entries(CANONICAL_CLIPS).map(([state, wanted]) => [state, resolveClip(observed.clips, wanted, families.families)]));
  // idle, walk and chase are what the AI asks for every frame; a missing scare clip
  // degrades to the previous clip, which is survivable, so it is reported not enforced.
  const isStatic = observed.clips.length === 0;
  checks.push({
    name: "idle/walk/chase resolvable",
    ok: isStatic || ["idle", "move", "hunt"].every((state) => resolved[state].clip),
    detail: isStatic ? "static mesh, no clips: the body holds its bind pose" : Object.entries(resolved).map(([k, v]) => `${k}=${v.clip ?? "MISSING"}`).join(" ")
  });
  checks.push({ name: "skin intact after decimation", ok: observed.skin.ok, detail: observed.skin.reason });
  checks.push({ name: "animation times carry min/max", ok: observed.animationInputsWithoutRange === 0, detail: `${observed.animationInputsWithoutRange} accessors without range` });
  checks.push({ name: "every animation channel has its sampler", ok: observed.animationChannelsWithoutSampler === 0, detail: `${observed.animationChannelsWithoutSampler} dangling channel(s)` });
  // The register states a triangle count, a size cap and a texture cap. Check the file
  // against all three, so a disagreement is caught here rather than trusted later.
  const maxBytes = args.maxBytes ?? 8 * 1024 * 1024;
  const maxTexture = args.maxTexture ?? 2048;
  if (args.expectTriangles !== undefined && Number.isFinite(args.expectTriangles)) {
    checks.push({
      name: "triangle count matches the register",
      ok: observed.triangles === args.expectTriangles,
      detail: `register ${args.expectTriangles}, measured ${observed.triangles}`
    });
  }
  checks.push({ name: `GLB under ${(maxBytes / (1024 * 1024)).toFixed(0)} MB`, ok: observed.bytes <= maxBytes, detail: `${(observed.bytes / (1024 * 1024)).toFixed(2)} MB` });
  const oversized = observed.textures.filter((texture) => (texture.width ?? 0) > maxTexture || (texture.height ?? 0) > maxTexture);
  checks.push({ name: `textures at or under ${maxTexture}px`, ok: oversized.length === 0, detail: observed.textures.map((t) => `${t.width ?? "?"}x${t.height ?? "?"}`).join(" ") || "no textures" });

  checks.push({ name: "materials kept", ok: observed.materials.length >= before.materials.length || before.materials.length === 0, detail: `${before.materials.length} in, ${observed.materials.length} out` });
  checks.push({ name: "textures kept", ok: observed.textures.length >= before.textures.length, detail: `${before.textures.length} in, ${observed.textures.length} out` });

  const report = {
    id,
    generatedAt: new Date().toISOString(),
    source: path.resolve(args.input),
    output: args.dryRun ? null : outPath,
    before,
    after: observed,
    rig: {
      canonicalBones: CANONICAL_BONES.length,
      mapped: Object.keys(rig.mapped).length,
      mapping: rig.mapped,
      missing: rig.missing,
      unmappedSourceBones: rig.unmapped,
      humanoid: rig.humanoid
    },
    transform,
    register: registerRow ? {
      role: registerRow.role,
      title: registerRow.model_title,
      author: registerRow.author,
      licence: registerRow.licence,
      licenceUrl: registerRow.licence_url,
      sourceUrl: registerRow.source_url,
      expectedTriangles: Number(registerRow.triangles),
      expectedClips: Number(registerRow.clips),
      // Exactly what the credits panel has to show on screen for this model.
      creditLine: `${registerRow.model_title} by ${registerRow.author}, ${registerRow.licence}, ${registerRow.licence_url}`
    } : null,
    hair: hairMerged,
    recolour,
    borrowedClips: borrowed ? { from: borrowed.from, copied: borrowed.copied, skipped: borrowed.skipped, bonesWithNoMatch: borrowed.missingBones } : null,
    decimation,
    stripped: { applied: stripped.applied, jointsIn: stripped.jointsIn, jointsOut: stripped.jointsOut, removedCount: stripped.removed?.length ?? 0 },
    clips: {
      vocabulary: families.source,
      renamed: clips.renames,
      derived: clips.derived,
      unresolved: clips.unresolved,
      available: observed.clips,
      resolved: Object.fromEntries(Object.entries(resolved).map(([state, value]) => [state, `${value.clip ?? "MISSING"} (${value.via})`]))
    },
    checks
  };

  if (!args.dryRun) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, outputBytes);
  }
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

  const failed = checks.filter((check) => !check.ok);
  console.log(`[import] ${id}: ${before.triangles} -> ${observed.triangles} tris, ${(before.bytes / 1024).toFixed(0)} -> ${(observed.bytes / 1024).toFixed(0)} kB`);
  console.log(`[import] rig ${Object.keys(rig.mapped).length}/${CANONICAL_BONES.length} mapped, ${observed.joints.length} joints; ${missingRequired.length ? `missing ${missingRequired.join(",")}` : "humanoid ok"}`);
  console.log(`[import] facing ${transform.facing} -> ${transform.yawDeg} deg; height ${transform.rawHeight.toFixed(2)} -> ${transform.targetHeight.toFixed(2)} m (${transform.scaleReason})`);
  console.log(`[import] clips ${observed.clips.length ? observed.clips.join(", ") : "none (static mesh, bind pose)"}${clips.derived.length ? ` (derived ${clips.derived.map((d) => d.clip).join(",")})` : ""}`);
  console.log(`[import] textures ${observed.textures.map((t) => `${t.width ?? "?"}x${t.height ?? "?"}`).join(" ") || "none"}`);
  console.log(`[import] report ${path.relative(repoRoot, reportPath)}`);
  if (failed.length) {
    for (const check of failed) console.error(`[import] FAIL ${check.name}: ${check.detail}`);
    process.exitCode = 1;
  } else {
    console.log("[import] all checks passed");
  }
}

export { CANONICAL_BONES, REQUIRED_BONES, describe, readGlb, resolveClip };

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (invokedDirectly) {
  main().catch((error) => {
    console.error(`[import] ${error.message}`);
    process.exitCode = 1;
  });
}
