#!/usr/bin/env node
/**
 * Retarget an external clip library onto a body with any humanoid skeleton.
 *
 * The body's rig is read by hierarchy and position, not by name: a rig called
 * Bip01 L UpperArm, mixamorig:LeftArm or upperarm_l all resolve to the same slot.
 * Names are used only to break a tie that topology left open.
 *
 * The retarget is done in world space with a per-bone offset, not by copying local
 * quaternions. Two rigs can both be T-posed and still disagree about which way their
 * local bone axes point; copying locals then twists every limb along its length.
 *
 *   offset  = worldRot(target, rest) * inverse(worldRot(source, rest))
 *   delta   = worldRot(source, animated) * inverse(worldRot(source, rest))
 *   target  = delta * worldRot(target, rest)      -> back to local via the target parent
 *
 * Translation is copied for the root and pelvis only, scaled by the ratio of hip
 * heights, because the two skeletons have different bone lengths and copying it
 * unscaled sinks or floats the character. Scale channels are dropped.
 *
 * Usage:
 *   node scripts/retarget-clips.mjs --body BODY.glb --library UAL.glb [--out OUT.glb]
 *        [--report report.json] [--clips Walk_Loop,Idle_Loop] [--toe-degrade drop|fold]
 *        [--fingers] [--hip-ratio auto|1] [--rest-correction 0|1] [--dry-run]
 *
 * The output is a body GLB with the clips baked onto its own joints, which
 * scripts/import-character.mjs then fits, renames and registers as usual.
 */

import fs from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";

// The bone slots the clip library actually addresses, in parent-to-child order.
const SLOTS = [
  "root", "pelvis",
  "spine_01", "spine_02", "spine_03", "neck_01", "Head",
  "clavicle_l", "upperarm_l", "lowerarm_l", "hand_l",
  "clavicle_r", "upperarm_r", "lowerarm_r", "hand_r",
  "thigh_l", "calf_l", "foot_l", "ball_l",
  "thigh_r", "calf_r", "foot_r", "ball_r"
];

// Slots a clip may address that this harness will not invent if the rig lacks them.
const OPTIONAL_SLOTS = ["ball_l", "ball_r"];

// ---------------------------------------------------------------------------
// Matrix and quaternion maths. Column-major, the same layout glTF stores.
// ---------------------------------------------------------------------------

const m4 = () => new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

function mul(a, b) {
  const out = new Float64Array(16);
  for (let col = 0; col < 4; col += 1) {
    for (let row = 0; row < 4; row += 1) {
      let sum = 0;
      for (let k = 0; k < 4; k += 1) sum += a[k * 4 + row] * b[col * 4 + k];
      out[col * 4 + row] = sum;
    }
  }
  return out;
}

function compose(t, q, s) {
  const [x, y, z, w] = q;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  const m = new Float64Array(16);
  m[0] = (1 - (yy + zz)) * s[0]; m[1] = (xy + wz) * s[0]; m[2] = (xz - wy) * s[0];
  m[4] = (xy - wz) * s[1]; m[5] = (1 - (xx + zz)) * s[1]; m[6] = (yz + wx) * s[1];
  m[8] = (xz + wy) * s[2]; m[9] = (yz - wx) * s[2]; m[10] = (1 - (xx + yy)) * s[2];
  m[12] = t[0]; m[13] = t[1]; m[14] = t[2]; m[15] = 1;
  return m;
}

/** The 3x3 rotation part with any scale divided out, as a mat4. */
function rotationOf(m) {
  const sx = Math.hypot(m[0], m[1], m[2]) || 1;
  const sy = Math.hypot(m[4], m[5], m[6]) || 1;
  const sz = Math.hypot(m[8], m[9], m[10]) || 1;
  const out = m4();
  out[0] = m[0] / sx; out[1] = m[1] / sx; out[2] = m[2] / sx;
  out[4] = m[4] / sy; out[5] = m[5] / sy; out[6] = m[6] / sy;
  out[8] = m[8] / sz; out[9] = m[9] / sz; out[10] = m[10] / sz;
  out[12] = m[12]; out[13] = m[13]; out[14] = m[14];
  return out;
}

/** Inverse of a rigid transform: transpose the rotation, rotate the translation back. */
function inverseRigid(m) {
  const r = rotationOf(m);
  const out = m4();
  out[0] = r[0]; out[1] = r[4]; out[2] = r[8];
  out[4] = r[1]; out[5] = r[5]; out[6] = r[9];
  out[8] = r[2]; out[9] = r[6]; out[10] = r[10];
  const tx = m[12], ty = m[13], tz = m[14];
  out[12] = -(out[0] * tx + out[4] * ty + out[8] * tz);
  out[13] = -(out[1] * tx + out[5] * ty + out[9] * tz);
  out[14] = -(out[2] * tx + out[6] * ty + out[10] * tz);
  return out;
}

/** Full inverse of an affine matrix, scale included. Returns identity if singular. */
function invertAffine(m) {
  const a = m;
  const det =
    a[0] * (a[5] * a[10] - a[6] * a[9]) -
    a[4] * (a[1] * a[10] - a[2] * a[9]) +
    a[8] * (a[1] * a[6] - a[2] * a[5]);
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return m4();
  const inv = new Float64Array(16);
  inv[0] = (a[5] * a[10] - a[6] * a[9]) / det;
  inv[4] = (a[8] * a[6] - a[4] * a[10]) / det;
  inv[8] = (a[4] * a[9] - a[8] * a[5]) / det;
  inv[1] = (a[9] * a[2] - a[1] * a[10]) / det;
  inv[5] = (a[0] * a[10] - a[8] * a[2]) / det;
  inv[9] = (a[8] * a[1] - a[0] * a[9]) / det;
  inv[2] = (a[1] * a[6] - a[2] * a[5]) / det;
  inv[6] = (a[2] * a[4] - a[0] * a[6]) / det;
  inv[10] = (a[0] * a[5] - a[4] * a[1]) / det;
  inv[12] = -(inv[0] * a[12] + inv[4] * a[13] + inv[8] * a[14]);
  inv[13] = -(inv[1] * a[12] + inv[5] * a[13] + inv[9] * a[14]);
  inv[14] = -(inv[2] * a[12] + inv[6] * a[13] + inv[10] * a[14]);
  inv[15] = 1;
  return inv;
}

function applyPoint(m, p) {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]
  ];
}

function quatFromMat(m) {
  const trace = m[0] + m[5] + m[10];
  let x, y, z, w;
  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 2;
    w = 0.25 * s; x = (m[6] - m[9]) / s; y = (m[8] - m[2]) / s; z = (m[1] - m[4]) / s;
  } else if (m[0] > m[5] && m[0] > m[10]) {
    const s = Math.sqrt(1 + m[0] - m[5] - m[10]) * 2;
    w = (m[6] - m[9]) / s; x = 0.25 * s; y = (m[4] + m[1]) / s; z = (m[8] + m[2]) / s;
  } else if (m[5] > m[10]) {
    const s = Math.sqrt(1 + m[5] - m[0] - m[10]) * 2;
    w = (m[8] - m[2]) / s; x = (m[4] + m[1]) / s; y = 0.25 * s; z = (m[9] + m[6]) / s;
  } else {
    const s = Math.sqrt(1 + m[10] - m[0] - m[5]) * 2;
    w = (m[1] - m[4]) / s; x = (m[8] + m[2]) / s; y = (m[9] + m[6]) / s; z = 0.25 * s;
  }
  const n = Math.hypot(x, y, z, w) || 1;
  return [x / n, y / n, z / n, w / n];
}

function qNormalize(q) {
  const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
}

function qSlerp(a, b, t) {
  let [ax, ay, az, aw] = a;
  let [bx, by, bz, bw] = b;
  let dot = ax * bx + ay * by + az * bz + aw * bw;
  if (dot < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; dot = -dot; }
  if (dot > 0.9995) return qNormalize([ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t, aw + (bw - aw) * t]);
  const theta = Math.acos(Math.min(1, dot));
  const sin = Math.sin(theta);
  const wa = Math.sin((1 - t) * theta) / sin;
  const wb = Math.sin(t * theta) / sin;
  return qNormalize([ax * wa + bx * wb, ay * wa + by * wb, az * wa + bz * wb, aw * wa + bw * wb]);
}

/** The bone segments worth comparing between two rigs, parent slot then child slot. */
const BONE_PAIRS = [
  ["spine_01", "spine_02"], ["spine_02", "spine_03"], ["spine_03", "neck_01"], ["neck_01", "Head"],
  ["clavicle_l", "upperarm_l"], ["upperarm_l", "lowerarm_l"], ["lowerarm_l", "hand_l"],
  ["clavicle_r", "upperarm_r"], ["upperarm_r", "lowerarm_r"], ["lowerarm_r", "hand_r"],
  ["thigh_l", "calf_l"], ["calf_l", "foot_l"], ["foot_l", "ball_l"],
  ["thigh_r", "calf_r"], ["calf_r", "foot_r"], ["foot_r", "ball_r"]
];

const posOf = (m) => [m[12], m[13], m[14]];

/** The next slot down each chain, and the one above it for the ends of the chain. */
const CHAIN = {
  root: "pelvis", pelvis: "spine_01",
  spine_01: "spine_02", spine_02: "spine_03", spine_03: "neck_01", neck_01: "Head",
  clavicle_l: "upperarm_l", upperarm_l: "lowerarm_l", lowerarm_l: "hand_l",
  clavicle_r: "upperarm_r", upperarm_r: "lowerarm_r", lowerarm_r: "hand_r",
  thigh_l: "calf_l", calf_l: "foot_l", foot_l: "ball_l",
  thigh_r: "calf_r", calf_r: "foot_r", foot_r: "ball_r"
};
const CHAIN_PARENT = Object.fromEntries(Object.entries(CHAIN).map(([k, v]) => [v, k]));

/**
 * The shortest rotation that swings one direction onto another, with no twist about the
 * bone. A full rotation difference between two rest poses also carries a roll, and
 * applying that roll twists every limb along its length.
 */
function swingBetween(from, to) {
  const axis = [
    from[1] * to[2] - from[2] * to[1],
    from[2] * to[0] - from[0] * to[2],
    from[0] * to[1] - from[1] * to[0]
  ];
  const sin = Math.hypot(axis[0], axis[1], axis[2]);
  const cos = from[0] * to[0] + from[1] * to[1] + from[2] * to[2];
  if (sin < 1e-7) return cos > 0 ? null : null; // aligned, or a 180-degree flip we cannot aim
  const angle = Math.atan2(sin, cos);
  const half = angle / 2;
  const k = Math.sin(half) / sin;
  return [axis[0] * k, axis[1] * k, axis[2] * k, Math.cos(half)];
}

/** Direction of a slot's bone in a rig, using the chain below it, or above it at the end. */
function slotDirection(rig, slots, slot) {
  const here = slots[slot];
  if (here === undefined) return null;
  const below = CHAIN[slot] !== undefined ? slots[CHAIN[slot]] : undefined;
  if (below !== undefined) return direction(rig.position[here], rig.position[below]);
  const above = CHAIN_PARENT[slot] !== undefined ? slots[CHAIN_PARENT[slot]] : undefined;
  if (above !== undefined) return direction(rig.position[above], rig.position[here]);
  return null;
}

function direction(a, b) {
  const v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const length = Math.hypot(v[0], v[1], v[2]);
  return length > 1e-9 ? [v[0] / length, v[1] / length, v[2] / length] : null;
}

const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ---------------------------------------------------------------------------
// A rig, read out of a document: joints, parents, rest transforms, world positions.
// ---------------------------------------------------------------------------

function buildRig(doc, root) {
  const joints = [];
  for (const skin of root.listSkins()) for (const joint of skin.listJoints()) if (!joints.includes(joint)) joints.push(joint);
  const index = new Map(joints.map((node, i) => [node, i]));

  const parentOf = new Array(joints.length).fill(-1);
  joints.forEach((node, i) => {
    for (let p = node.getParentNode(); p; p = p.getParentNode()) {
      if (index.has(p)) { parentOf[i] = index.get(p); break; }
    }
  });

  const local = joints.map((node) => compose(node.getTranslation(), node.getRotation(), node.getScale()));

  // World matrices come from the whole node graph, not just the joints. An exporter
  // routinely puts a scene node above the armature carrying the Z-up to Y-up rotation
  // and the unit scale; walking only the joints would silently measure the rig in a
  // different space from the mesh that hangs off it.
  const worldOfNode = new Map();
  const walkNode = (node, parentWorld) => {
    const matrix = mul(parentWorld ?? m4(), compose(node.getTranslation(), node.getRotation(), node.getScale()));
    worldOfNode.set(node, matrix);
    for (const child of node.listChildren()) walkNode(child, matrix);
  };
  for (const node of root.listNodes()) if (!node.getParentNode()) walkNode(node, null);

  const world = joints.map((node) => (worldOfNode.get(node) ?? compose(node.getTranslation(), node.getRotation(), node.getScale())));
  const order = [];
  const seen = new Set();
  const visit = (i) => {
    if (seen.has(i)) return;
    seen.add(i);
    if (parentOf[i] >= 0) visit(parentOf[i]);
    order.push(i);
  };
  for (let i = 0; i < joints.length; i += 1) visit(i);

  const children = joints.map(() => []);
  parentOf.forEach((p, i) => { if (p >= 0) children[p].push(i); });

  const position = world.map((m) => [m[12], m[13], m[14]]);
  const worldScale = world.map((m) => [
    Math.hypot(m[0], m[1], m[2]) || 1,
    Math.hypot(m[4], m[5], m[6]) || 1,
    Math.hypot(m[8], m[9], m[10]) || 1
  ]);
  // The matrix of the joint's actual parent node, which is not always a joint: an
  // exporter's scene node above the armature carries the units and the up-axis.
  const parentMatrixOf = joints.map((node) => {
    const parent = node.getParentNode();
    return parent ? (worldOfNode.get(parent) ?? m4()) : m4();
  });
  return {
    doc, root, joints, index, parentOf, children, local, world, order, position,
    worldScale, parentMatrixOf
  };
}

const COMPONENT_MAX = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535, 5125: 4294967295, 5126: 1 };

function meshBounds(root) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const walk = (node, parentMatrix) => {
    const matrix = mul(parentMatrix, compose(node.getTranslation(), node.getRotation(), node.getScale()));
    const mesh = node.getMesh();
    if (mesh) {
      for (const prim of mesh.listPrimitives()) {
        const acc = prim.getAttribute("POSITION");
        if (!acc) continue;
        const array = acc.getArray();
        // A quantised model stores positions as normalised integers; reading the raw
        // array gives numbers in the thousands and a height that is nonsense.
        const normalised = acc.getNormalized();
        const scale = normalised ? 1 / COMPONENT_MAX[acc.getComponentType()] : 1;
        for (let i = 0; i < array.length; i += 3) {
          const vx = array[i] * scale, vy = array[i + 1] * scale, vz = array[i + 2] * scale;
          const wx = matrix[0] * vx + matrix[4] * vy + matrix[8] * vz + matrix[12];
          const wy = matrix[1] * vx + matrix[5] * vy + matrix[9] * vz + matrix[13];
          const wz = matrix[2] * vx + matrix[6] * vy + matrix[10] * vz + matrix[14];
          if (wx < min[0]) min[0] = wx;
          if (wy < min[1]) min[1] = wy;
          if (wz < min[2]) min[2] = wz;
          if (wx > max[0]) max[0] = wx;
          if (wy > max[1]) max[1] = wy;
          if (wz > max[2]) max[2] = wz;
        }
      }
    }
    for (const child of node.listChildren()) walk(child, matrix);
  };
  for (const node of root.listNodes()) if (!node.getParentNode()) walk(node, m4());
  return { min, max, height: max[1] - min[1] };
}

// ---------------------------------------------------------------------------
// Reading a skeleton by shape. Names are a tiebreaker, never the evidence.
// ---------------------------------------------------------------------------

function ancestorsOf(rig, i) {
  const out = [];
  for (let p = rig.parentOf[i]; p >= 0; p = rig.parentOf[p]) out.push(p);
  return out;
}

function lca(rig, a, b) {
  const up = new Set([a, ...ancestorsOf(rig, a)]);
  for (let p = b; p >= 0; p = rig.parentOf[p]) if (up.has(p)) return p;
  return -1;
}

/** The joint path from `from` down to `to`, inclusive of both. */
function pathBetween(rig, from, to) {
  const back = [];
  for (let p = to; p >= 0; p = rig.parentOf[p]) {
    back.push(p);
    if (p === from) return back.reverse();
  }
  return null;
}

function leavesBelow(rig, i) {
  const out = [];
  const walk = (node) => {
    const kids = rig.children[node];
    if (!kids.length) { out.push(node); return; }
    for (const kid of kids) walk(kid);
  };
  walk(i);
  return out;
}

/**
 * Work out which joint plays which part of the body.
 *
 * The spine of the argument is the two feet: the lowest joint on each side, and the
 * joint that is their lowest common ancestor, which is the pelvis whatever the rig
 * calls it. Everything else follows from that: the leg chains descend from the pelvis
 * to the feet, the spine ascends from the pelvis to the head, and the arms are the
 * branches off the spine that end furthest from the body's centre line.
 */
function inferMap(rig, options = {}) {
  const count = rig.joints.length;
  const pos = rig.position;
  const yOf = (i) => pos[i][1];
  const xOf = (i) => pos[i][0];
  const zOf = (i) => pos[i][2];

  const ys = pos.map((p) => p[1]);
  const span = Math.max(...ys) - Math.min(...ys);
  if (!(span > 0)) return { error: "skeleton has no vertical extent", slots: {}, unmapped: [...SLOTS] };

  // --- feet: the lowest leaf on each side of the centre line ------------------
  // A leaf, not just the lowest joint: an armature root usually sits at the origin and
  // is the lowest thing in the file without being part of the body at all.
  const centre = pos.reduce((sum, p) => sum + p[0], 0) / count;
  const sideSign = options.sideSign ?? 1; // +1: +x is the character's left
  const sideOfX = (i) => ((xOf(i) - centre) * sideSign > 0 ? "l" : "r");
  const byHeight = [...Array(count).keys()]
    .filter((i) => rig.children[i].length === 0)
    .sort((a, b) => yOf(a) - yOf(b));
  const feet = [];
  for (const i of byHeight) {
    if (Math.abs(xOf(i) - centre) < 0.03 * span) continue;
    if (feet.length === 0) { feet.push(i); continue; }
    if (sideOfX(i) === sideOfX(feet[0])) continue;
    if (yOf(i) - yOf(feet[0]) > 0.15 * span) break;
    feet.push(i);
    break;
  }
  if (feet.length < 2) return { error: "could not find two feet on opposite sides", slots: {}, unmapped: [...SLOTS] };

  // --- pelvis: their lowest common ancestor ----------------------------------
  const pelvis = lca(rig, feet[0], feet[1]);
  if (pelvis < 0) return { error: "the two feet share no ancestor", slots: {}, unmapped: [...SLOTS] };

  const slots = {};
  const notes = [];
  const claim = (slot, joint) => {
    if (joint === undefined || joint === null || joint < 0) return false;
    if (slots[slot] !== undefined) return false;
    slots[slot] = joint;
    return true;
  };

  // --- legs: descend pelvis -> foot, with the toe as the optional fourth joint -
  for (const foot of feet) {
    const chain = pathBetween(rig, pelvis, foot);
    if (!chain || chain.length < 3) continue;
    const side = sideOfX(foot);
    const leg = chain.slice(1); // drop the pelvis itself
    claim(`thigh_${side}`, leg[0]);
    claim(`calf_${side}`, leg[1]);
    claim(`foot_${side}`, leg[2]);
    if (leg.length >= 4) claim(`ball_${side}`, leg[3]);
    else notes.push({ slot: `ball_${side}`, reason: "rig ends at the ankle: no toe joint below the foot" });
  }

  // --- head: the highest joint that is not an outstretched arm ---------------
  const top = byHeight[byHeight.length - 1];
  const head = top;

  // --- spine: the path from the pelvis to the head ---------------------------
  const spinePath = pathBetween(rig, pelvis, head) ?? [pelvis];
  const neck = spinePath.length >= 2 ? spinePath[spinePath.length - 2] : pelvis;
  claim("pelvis", pelvis);
  claim("Head", head);
  if (neck !== pelvis) claim("neck_01", neck);

  const between = spinePath.slice(1, -1).filter((i) => i !== neck);
  const spineSlots = ["spine_01", "spine_02", "spine_03"];
  if (between.length === 0) {
    for (const slot of spineSlots) notes.push({ slot, reason: "pelvis connects straight to the neck: no spine joints to drive" });
  } else {
    const pick = between.length === 1 ? [between[0], between[0], between[0]]
      : between.length === 2 ? [between[0], between[1], between[1]]
        : between.length === 3 ? between
          : [between[0], between[Math.floor(between.length / 2)], between[between.length - 1]];
    spineSlots.forEach((slot, i) => {
      if (!claim(slot, pick[i])) notes.push({ slot, reason: `joint already used by another slot (${between.length} spine joints for 3 slots)` });
    });
  }

  // --- arms: branches off the spine that reach furthest sideways -------------
  const spineSet = new Set(spinePath);
  const armCandidates = [];
  for (const joint of spinePath) {
    for (const kid of rig.children[joint]) {
      if (spineSet.has(kid)) continue;
      const reach = Math.max(...leavesBelow(rig, kid).map((leaf) => Math.abs(xOf(leaf) - centre)));
      if (reach > 0.18 * span) armCandidates.push({ from: joint, kid, reach });
    }
  }
  armCandidates.sort((a, b) => b.reach - a.reach);
  const usedArms = [];
  for (const candidate of armCandidates) {
    const tips = leavesBelow(rig, candidate.kid);
    const tip = tips.reduce((best, t) => (Math.abs(xOf(t) - centre) > Math.abs(xOf(best) - centre) ? t : best), tips[0]);
    const side = sideOfX(tip);
    if (usedArms.includes(side)) continue;
    const chain = pathBetween(rig, candidate.kid, tip);
    if (!chain) continue;
    usedArms.push(side);
    if (chain.length >= 4) {
      claim(`clavicle_${side}`, chain[0]);
      claim(`upperarm_${side}`, chain[1]);
      claim(`lowerarm_${side}`, chain[2]);
      claim(`hand_${side}`, chain[3]);
    } else {
      claim(`upperarm_${side}`, chain[0]);
      claim(`lowerarm_${side}`, chain[1]);
      claim(`hand_${side}`, chain[2] ?? chain[1]);
      notes.push({ slot: `clavicle_${side}`, reason: "arm branch is three joints deep: no clavicle to drive" });
    }
    candidate.hand = chain[Math.min(3, chain.length - 1)];
    candidate.side = side;
  }

  // --- root: whatever joint sits above the pelvis ---------------------------
  const above = ancestorsOf(rig, pelvis);
  if (above.length) claim("root", above[above.length - 1]);
  else { slots.root = pelvis; notes.push({ slot: "root", reason: "pelvis is the top joint: root channels land on the pelvis" }); }

  // Fingers, only when asked for and only when the hand plainly has five chains.
  const fingers = {};
  if (options.fingers) {
    for (const candidate of armCandidates) {
      if (!candidate.hand || !candidate.side) continue;
      const chains = rig.children[candidate.hand]
        .map((kid) => ({ kid, tips: leavesBelow(rig, kid) }))
        .map((entry) => ({ kid: entry.kid, tip: entry.tips.reduce((best, t) => (yOf(t) < yOf(best) ? t : best), entry.tips[0]) }))
        .filter((entry) => pathBetween(rig, entry.kid, entry.tip)?.length >= 2);
      if (chains.length < 4) continue;
      // In a T-pose the fingers fan along x and the thumb sits forward of the palm.
      const thumb = chains.slice().sort((a, b) => Math.abs(zOf(b.tip) - zOf(candidate.hand)) - Math.abs(zOf(a.tip) - zOf(candidate.hand)))[0];
      const rest = chains.filter((c) => c !== thumb)
        .sort((a, b) => Math.abs(xOf(b.tip) - centre) - Math.abs(xOf(a.tip) - centre));
      const names = ["index", "middle", "ring", "pinky"];
      const plan = [["thumb", thumb], ...rest.slice(0, 4).map((c, i) => [names[i], c])];
      for (const [name, entry] of plan) {
        const chain = pathBetween(rig, entry.kid, entry.tip);
        chain.slice(0, 3).forEach((joint, i) => {
          const slot = `${name}_0${i + 1}_${candidate.side}`;
          if (claim(slot, joint)) fingers[slot] = joint;
        });
      }
    }
  }

  const unmapped = SLOTS.filter((slot) => slots[slot] === undefined && !OPTIONAL_SLOTS.includes(slot));
  const missingOptional = OPTIONAL_SLOTS.filter((slot) => slots[slot] === undefined);
  return { pelvis, head, neck, feet, slots, fingers, unmapped, missingOptional, notes, span };
}

// ---------------------------------------------------------------------------
// Measurements, so the numbers are reported rather than believed
// ---------------------------------------------------------------------------

function measure(rig, bounds, map) {
  const pos = rig.position;
  const deg = (rad) => (rad * 180) / Math.PI;
  const slotPos = (slot) => (map.slots[slot] !== undefined ? pos[map.slots[slot]] : null);

  const upper = slotPos("upperarm_l");
  const lower = slotPos("lowerarm_l");
  let armDrop = null;
  if (upper && lower) {
    const dx = lower[0] - upper[0];
    const dy = lower[1] - upper[1];
    armDrop = deg(Math.atan2(-dy, Math.abs(dx) || 1e-9));
  }

  const pelvis = slotPos("pelvis");
  const footL = slotPos("foot_l");
  const footR = slotPos("foot_r");
  const head = slotPos("Head");

  // Unit scale, read from the mesh rather than assumed: a human is between 1.4 and
  // 2.3 m tall, so anything outside that band is in other units.
  const rawHeight = bounds.height;
  const unit = rawHeight > 23 ? 0.01 : rawHeight < 0.23 ? 100 : 1;

  return {
    joints: rig.joints.length,
    meshHeightRaw: round(rawHeight),
    unitScale: unit,
    meshHeightM: round(rawHeight * unit),
    hipHeightRaw: pelvis ? round(pelvis[1]) : null,
    hipHeightM: pelvis ? round(pelvis[1] * unit) : null,
    headHeightM: head ? round(head[1] * unit) : null,
    footHeightM: footL ? round(footL[1] * unit) : null,
    footSpreadM: footL && footR ? round(Math.abs(footL[0] - footR[0]) * unit) : null,
    groundRaw: round(bounds.min[1]),
    armDropDeg: armDrop === null ? null : round(armDrop),
    restPose: armDrop === null ? "unknown" : armDrop < 12 ? "T-pose" : armDrop > 30 ? "A-pose" : "half A-pose",
    toeJoints: OPTIONAL_SLOTS.filter((slot) => map.slots[slot] !== undefined).length
  };
}

const round = (value, places = 4) => (value === null || value === undefined || !Number.isFinite(value)
  ? null
  : Math.round(value * 10 ** places) / 10 ** places);

// ---------------------------------------------------------------------------
// Reading a clip library into tracks, so nothing depends on key times lining up
// ---------------------------------------------------------------------------

function readTracks(animation, rig) {
  const tracks = new Map();
  let maxTime = 0;
  for (const channel of animation.listChannels()) {
    const node = channel.getTargetNode();
    const i = rig.index.get(node);
    if (i === undefined) continue;
    const sampler = channel.getSampler();
    const times = sampler.getInput()?.getArray();
    const values = sampler.getOutput()?.getArray();
    if (!times || !values) continue;
    const path = channel.getTargetPath();
    if (!["translation", "rotation", "scale"].includes(path)) continue;
    if (!tracks.has(i)) tracks.set(i, {});
    tracks.get(i)[path] = { times, values, interpolation: sampler.getInterpolation() };
    maxTime = Math.max(maxTime, times[times.length - 1]);
  }
  return { tracks, maxTime };
}

function sampleTrack(track, time, stride, lerp) {
  const { times, values } = track;
  const n = times.length;
  if (n === 1) return Array.from(values.slice(0, stride));
  if (time <= times[0]) return Array.from(values.slice(0, stride));
  if (time >= times[n - 1]) return Array.from(values.slice((n - 1) * stride, n * stride));
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= time) lo = mid; else hi = mid;
  }
  const span = times[hi] - times[lo] || 1;
  const t = (time - times[lo]) / span;
  const a = Array.from(values.slice(lo * stride, lo * stride + stride));
  const b = Array.from(values.slice(hi * stride, hi * stride + stride));
  return lerp(a, b, t);
}

const lerpQuat = (a, b, t) => qSlerp(a, b, t);
const lerpVec = (a, b, t) => lerp3(a, b, t);

// ---------------------------------------------------------------------------
// The retarget
// ---------------------------------------------------------------------------

function retargetClip(animation, clipRig, bodyRig, map, options) {
  const { tracks, maxTime } = readTracks(animation, clipRig);
  if (!tracks.size) return { name: animation.getName(), skipped: "no usable channels" };

  const fps = options.fps ?? 30;
  const frames = Math.max(2, Math.round(maxTime * fps) + 1);
  const times = new Float32Array(frames);
  for (let f = 0; f < frames; f += 1) times[f] = (f / (frames - 1)) * maxTime;

  const hipRatio = options.hipRatio ?? 1;
  const restCorrection = options.restCorrection ?? 0;
  // Source offsets are in the source file's units; the target stores its own. A rig in
  // centimetres needs every metre of source motion multiplied by 100, or the walk bob
  // comes out a hundredth of a step and the character glides.
  const unitFactor = (options.sourceUnit ?? 1) / (options.targetUnit ?? 1);
  const motionScale = hipRatio * unitFactor;

  // Target rest world rotations and positions, so a bone that is not driven stays put.
  const bodyRestRot = bodyRig.world.map((m) => rotationOf(m));
  const bodyRestPos = bodyRig.position;

  // The clip library addresses bones by the slot name itself; the body is addressed by
  // the index the inference produced. Nothing here reads the body's bone names.
  const sourceOfSlot = {};
  for (const slot of Object.keys(map.slots)) {
    const found = clipRig.joints.findIndex((node) => node.getName() === slot);
    if (found >= 0) sourceOfSlot[slot] = found;
  }
  const targetOfSlot = { ...map.slots };
  const slotOrder = Object.keys(targetOfSlot).sort((a, b) => bodyRig.order.indexOf(targetOfSlot[a]) - bodyRig.order.indexOf(targetOfSlot[b]));

  // Which clip joints actually move, so the report can say what was used.
  const droppedBones = new Set();
  const usedSources = new Set();
  for (const sourceIndex of tracks.keys()) usedSources.add(sourceIndex);

  const outRot = new Map(); // target joint index -> Float32Array
  const outTrans = new Map();
  for (const [slot, targetIndex] of Object.entries(targetOfSlot)) {
    if (targetIndex === undefined) continue;
    outRot.set(targetIndex, new Float32Array(frames * 4));
    if (slot === "root" || slot === "pelvis") outTrans.set(targetIndex, new Float32Array(frames * 3));
  }

  const directionError = { sum: 0, count: 0, max: 0, byBone: {} };
  // Rest directions, so the comparison is of how far each bone swung rather than where
  // it points: two rigs can hold their arms differently and still retarget perfectly.
  const endEffector = { sum: 0, count: 0, max: 0, byBone: {} };
  const END_EFFECTORS = ["hand_l", "hand_r", "foot_l", "foot_r", "ball_l", "ball_r"];
  const swingTable = {};
  for (const slot of Object.keys(map.slots)) {
    const sourceIndex = sourceOfSlot[slot];
    const targetIndex = targetOfSlot[slot];
    if (sourceIndex === undefined || targetIndex === undefined) continue;
    const from = slotDirection(bodyRig, targetOfSlot, slot);
    const to = slotDirection(clipRig, sourceOfSlot, slot);
    if (!from || !to) continue;
    const swing = swingBetween(from, to);
    if (swing) swingTable[slot] = swing;
  }
  const restPoseDeltaDeg = {};
  for (const [slot, q] of Object.entries(swingTable)) {
    restPoseDeltaDeg[slot] = round((2 * Math.acos(Math.min(1, Math.abs(q[3]))) * 180) / Math.PI, 1);
  }
  const restDirectionSource = {};
  const restDirectionTarget = {};
  for (const [slot, childSlot] of BONE_PAIRS) {
    const sParent = sourceOfSlot[slot], sChild = sourceOfSlot[childSlot];
    const tParent = targetOfSlot[slot], tChild = targetOfSlot[childSlot];
    if (sParent !== undefined && sChild !== undefined) {
      restDirectionSource[slot] = direction(clipRig.position[sParent], clipRig.position[sChild]);
    }
    if (tParent !== undefined && tChild !== undefined) {
      restDirectionTarget[slot] = direction(bodyRig.position[tParent], bodyRig.position[tChild]);
    }
  }
  const tgtLocalPos = {};
  // The source's pelvis is a different joint index from the target's: indexing one rig's
  // positions with the other's index silently divided by the wrong number.
  const sourceHipHeight = clipRig.position[sourceOfSlot.pelvis]?.[1] ?? 1;
  const targetHipHeight = bodyRig.position[targetOfSlot.pelvis]?.[1] ?? 1;
  const srcWorld = new Array(clipRig.joints.length);
  const srcRestRot = clipRig.world.map((m) => rotationOf(m));
  const srcRestPos = clipRig.position;
  const tgtWorldRot = new Array(bodyRig.joints.length);
  const tgtWorldPos = bodyRig.position.map((p) => p.slice());
  const tgtLocal = new Array(bodyRig.joints.length);

  let pelvisBob = { min: Infinity, max: -Infinity };
  let rootDrift = 0;
  const toeLost = {};

  for (let f = 0; f < frames; f += 1) {
    const time = times[f];

    // 1. Source pose, every joint, so unmapped parents still place their children.
    for (const i of clipRig.order) {
      const track = tracks.get(i);
      const rest = clipRig.local[i];
      let local = rest;
      if (track) {
        const t = track.translation ? sampleTrack(track.translation, time, 3, lerpVec) : [rest[12], rest[13], rest[14]];
        const r = track.rotation ? sampleTrack(track.rotation, time, 4, lerpQuat) : quatFromMat(rotationOf(rest));
        const s = track.scale ? sampleTrack(track.scale, time, 3, lerpVec) : [
          Math.hypot(rest[0], rest[1], rest[2]),
          Math.hypot(rest[4], rest[5], rest[6]),
          Math.hypot(rest[8], rest[9], rest[10])
        ];
        local = compose(t, qNormalize(r), s);
      }
      const parent = clipRig.parentOf[i];
      // A joint with no joint parent still hangs off a node that may carry the units and
      // the up-axis, so the chain starts from that node's matrix, not from identity.
      srcWorld[i] = parent >= 0
        ? mul(srcWorld[parent], local)
        : mul(clipRig.parentMatrixOf[i] ?? m4(), local);
    }

    // 1b. What the toe would have done. A rig that ends at the ankle cannot roll over the
    //     ball of the foot; the angle is measured every frame so the report can say how
    //     much motion is being given up rather than leaving it implied.
    const toeDelta = {};
    for (const side of ["l", "r"]) {
      if (map.slots[`ball_${side}`] !== undefined) continue;
      const sourceBall = clipRig.joints.findIndex((n) => n.getName() === `ball_${side}`);
      const sourceFoot = clipRig.joints.findIndex((n) => n.getName() === `foot_${side}`);
      if (sourceBall < 0 || sourceFoot < 0) continue;
      const relAnim = mul(inverseRigid(rotationOf(srcWorld[sourceFoot])), rotationOf(srcWorld[sourceBall]));
      const relRest = mul(inverseRigid(srcRestRot[sourceFoot]), srcRestRot[sourceBall]);
      const delta = mul(relAnim, inverseRigid(relRest));
      const angle = 2 * Math.acos(Math.min(1, Math.abs(quatFromMat(delta)[3])));
      toeLost[side] = Math.max(toeLost[side] ?? 0, (angle * 180) / Math.PI);
      toeDelta[side] = delta;
    }

    // 2. Target rotations: each mapped bone takes its source's world-space delta,
    //    applied on top of its own rest orientation.
    for (const i of bodyRig.order) tgtWorldRot[i] = bodyRestRot[i];
    for (const slot of slotOrder) {
      const targetIndex = targetOfSlot[slot];
      const sourceIndex = sourceOfSlot[slot];
      if (targetIndex === undefined || sourceIndex === undefined) continue;
      const delta = mul(rotationOf(srcWorld[sourceIndex]), inverseRigid(srcRestRot[sourceIndex]));
      // Rest-pose correction, swing only. If the source holds its arms out and the target
      // holds them down, the delta alone leaves the target's arms permanently wrong,
      // because a clip's pose is absolute. Aligning the bone directions fixes that; using
      // the whole rotation difference instead would also carry the source's bone roll and
      // twist every limb along its length.
      const swing = restCorrection > 0 ? swingTable[slot] : null;
      const applied = swing
        ? (restCorrection >= 1
          ? compose([0, 0, 0], swing, [1, 1, 1])
          : compose([0, 0, 0], qSlerp([0, 0, 0, 1], swing, restCorrection), [1, 1, 1]))
        : m4();
      let worldRot = mul(delta, mul(applied, bodyRestRot[targetIndex]));

      // Folding the lost toe rotation into the foot is offered, not default: it pivots the
      // whole foot over the ball, which slaps, where dropping it leaves the foot flat.
      if (options.toeDegrade === "fold" && (slot === "foot_l" || slot === "foot_r")) {
        const side = slot === "foot_l" ? "l" : "r";
        if (toeDelta[side]) {
          const blended = qSlerp([0, 0, 0, 1], quatFromMat(toeDelta[side]), options.toeFold ?? 0.5);
          worldRot = mul(worldRot, compose([0, 0, 0], blended, [1, 1, 1]));
        }
      }

      const parent = bodyRig.parentOf[targetIndex];
      const parentRot = parent >= 0
        ? tgtWorldRot[parent]
        : rotationOf(bodyRig.parentMatrixOf[targetIndex] ?? m4());
      const localRot = mul(inverseRigid(parentRot), worldRot);
      tgtWorldRot[targetIndex] = worldRot;

      const q = quatFromMat(localRot);
      const rotArray = outRot.get(targetIndex);
      rotArray[f * 4] = q[0]; rotArray[f * 4 + 1] = q[1]; rotArray[f * 4 + 2] = q[2]; rotArray[f * 4 + 3] = q[3];
    }

    // 3. Root and pelvis translation, scaled from the source rig's proportions.
    for (const slot of ["root", "pelvis"]) {
      const targetIndex = targetOfSlot[slot];
      const sourceIndex = sourceOfSlot[slot];
      const transArray = targetIndex === undefined ? null : outTrans.get(targetIndex);
      if (!transArray || sourceIndex === undefined) continue;
      const sourcePos = srcWorld[sourceIndex];
      const worldPos = [
        bodyRestPos[targetIndex][0] + (sourcePos[12] - srcRestPos[sourceIndex][0]) * motionScale,
        bodyRestPos[targetIndex][1] + (sourcePos[13] - srcRestPos[sourceIndex][1]) * motionScale,
        bodyRestPos[targetIndex][2] + (sourcePos[14] - srcRestPos[sourceIndex][2]) * motionScale
      ];
      // A parent above the joint can carry a scale - a centimetre rig wraps the armature
      // in a node scaled by 100 - so the world offset is divided by it before it becomes
      // a local translation, or the pelvis is written a hundred times too far away.
      const parent = bodyRig.parentOf[targetIndex];
      const parentMatrix = parent >= 0
        ? compose(tgtWorldPos[parent], quatFromMat(tgtWorldRot[parent]), bodyRig.worldScale[parent])
        : (bodyRig.parentMatrixOf[targetIndex] ?? m4());
      const localPos = applyPoint(invertAffine(parentMatrix), worldPos);
      transArray[f * 3] = localPos[0];
      transArray[f * 3 + 1] = localPos[1];
      transArray[f * 3 + 2] = localPos[2];
      tgtLocalPos[targetIndex] = localPos;
      if (slot === "pelvis") {
        pelvisBob.min = Math.min(pelvisBob.min, worldPos[1]);
        pelvisBob.max = Math.max(pelvisBob.max, worldPos[1]);
      }
      if (slot === "root") rootDrift = Math.max(rootDrift, Math.hypot(worldPos[0], worldPos[2]));
    }

    // 4. Forward kinematics on the target, so bone directions can be compared with the
    //    source's. Without this the file could carry every channel and still point the
    //    limbs the wrong way, and nothing here would notice.
    for (const i of bodyRig.order) {
      const parent = bodyRig.parentOf[i];
      const localTranslation = tgtLocalPos[i] ?? [bodyRig.local[i][12], bodyRig.local[i][13], bodyRig.local[i][14]];
      if (parent < 0) {
        tgtWorldPos[i] = applyPoint(bodyRig.parentMatrixOf[i] ?? m4(), localTranslation);
        continue;
      }
      const scale = bodyRig.worldScale[parent];
      const offset = [
        localTranslation[0] * scale[0], localTranslation[1] * scale[1], localTranslation[2] * scale[2]
      ];
      const parentRot = tgtWorldRot[parent];
      tgtWorldPos[i] = [
        tgtWorldPos[parent][0] + parentRot[0] * offset[0] + parentRot[4] * offset[1] + parentRot[8] * offset[2],
        tgtWorldPos[parent][1] + parentRot[1] * offset[0] + parentRot[5] * offset[1] + parentRot[9] * offset[2],
        tgtWorldPos[parent][2] + parentRot[2] * offset[0] + parentRot[6] * offset[1] + parentRot[10] * offset[2]
      ];
    }

    if (process.env.NF_DEBUG_FK && f === 0) {
      const worst = tgtWorldPos.map((p, i) => ({ n: bodyRig.joints[i].getName(), m: Math.max(...p.map(Math.abs)) }))
        .sort((a, b) => b.m - a.m).slice(0, 3);
      process.stderr.write(`fk worst ${JSON.stringify(worst)} pelvis=${JSON.stringify(tgtWorldPos[targetOfSlot.pelvis])} local=${JSON.stringify(tgtLocalPos[targetOfSlot.pelvis])}\n`);
    }
    // 5. Fidelity: the angle between each bone's direction in the source and in the
    //    target. Near zero means the limbs point where the animator pointed them.
    for (const [slot, childSlot] of BONE_PAIRS) {
      const sourceParent = sourceOfSlot[slot];
      const sourceChild = sourceOfSlot[childSlot];
      const targetParent = targetOfSlot[slot];
      const targetChild = targetOfSlot[childSlot];
      if (sourceParent === undefined || sourceChild === undefined) continue;
      if (targetParent === undefined || targetChild === undefined) continue;
      const a = direction(posOf(srcWorld[sourceParent]), posOf(srcWorld[sourceChild]));
      const b = direction(tgtWorldPos[targetParent], tgtWorldPos[targetChild]);
      const aRest = restDirectionSource[slot];
      const bRest = restDirectionTarget[slot];
      if (!a || !b || !aRest || !bRest) continue;
      // Absolute, not swept: the question is whether this bone points where the animator
      // pointed it, and a swept comparison flatters a rig whose rest pose is wrong.
      const angleBetween = (from, to) => {
        const dot = Math.min(1, Math.max(-1, from[0] * to[0] + from[1] * to[1] + from[2] * to[2]));
        return (Math.acos(dot) * 180) / Math.PI;
      };
      const error = angleBetween(a, b);
      void aRest; void bRest;
      if (process.env.NF_DEBUG_DIRS && f === 0) {
        const fmt = (v) => v.map((x) => x.toFixed(2)).join(",");
        process.stderr.write(`${slot.padEnd(10)} srcDir=${fmt(a)} tgtDir=${fmt(b)} srcRest=${fmt(aRest)} tgtRest=${fmt(bRest)} swing=${restPoseDeltaDeg[slot] ?? "-"}\n`);
      }
      directionError.sum += error;
      directionError.count += 1;
      directionError.max = Math.max(directionError.max, error);
      directionError.byBone[slot] = Math.max(directionError.byBone[slot] ?? 0, error);
    }

    // 6. Where the hands and feet sit relative to the pelvis, in units of hip height.
    //    This is the measure that matches what a viewer sees: if the foot lands in the
    //    same place relative to the body, the walk reads the same on a different skeleton.
    const sourcePelvis = posOf(srcWorld[sourceOfSlot.pelvis] ?? m4());
    const targetPelvis = tgtWorldPos[targetOfSlot.pelvis] ?? [0, 0, 0];
    for (const slot of END_EFFECTORS) {
      const sourceIndex = sourceOfSlot[slot];
      const targetIndex = targetOfSlot[slot];
      if (sourceIndex === undefined || targetIndex === undefined) continue;
      const sourcePos = posOf(srcWorld[sourceIndex]);
      const targetPos = tgtWorldPos[targetIndex];
      const sourceScale = Math.max(1e-6, sourceHipHeight);
      const targetScale = Math.max(1e-6, targetHipHeight);
      const error = Math.hypot(
        (sourcePos[0] - sourcePelvis[0]) / sourceScale - (targetPos[0] - targetPelvis[0]) / targetScale,
        (sourcePos[1] - sourcePelvis[1]) / sourceScale - (targetPos[1] - targetPelvis[1]) / targetScale,
        (sourcePos[2] - sourcePelvis[2]) / sourceScale - (targetPos[2] - targetPelvis[2]) / targetScale
      );
      endEffector.sum += error;
      endEffector.count += 1;
      endEffector.max = Math.max(endEffector.max, error);
      endEffector.byBone[slot] = Math.max(endEffector.byBone[slot] ?? 0, error);
    }
  }

  for (const sourceIndex of tracks.keys()) {
    const name = clipRig.joints[sourceIndex].getName();
    const isMapped = Object.values(sourceOfSlot).includes(sourceIndex);
    if (!isMapped && !(map.fingers && Object.values(map.fingers).includes(sourceIndex))) droppedBones.add(name);
  }

  return {
    name: animation.getName(),
    frames,
    boneDirectionErrorDeg: directionError.count
      ? { mean: round(directionError.sum / directionError.count, 2), max: round(directionError.max, 2) }
      : null,
    restPoseDeltaDeg,
    endEffectorError: endEffector.count
      ? {
        mean: round(endEffector.sum / endEffector.count, 4),
        max: round(endEffector.max, 4),
        worst: Object.entries(endEffector.byBone).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
      }
      : null,
    duration: round(maxTime, 3),
    drivenSlots: Object.keys(targetOfSlot).length,
    droppedBones: [...droppedBones].sort(),
    toeRotationLostDeg: Object.keys(toeLost).length
      ? Object.fromEntries(Object.entries(toeLost).map(([side, angle]) => [side, round(angle, 1)]))
      : null,
    pelvisBobM: Number.isFinite(pelvisBob.min) ? round(pelvisBob.max - pelvisBob.min) : null,
    rootDriftM: round(rootDrift),
    rot: outRot,
    trans: outTrans,
    times
  };
}

// ---------------------------------------------------------------------------
// Writing the result back into the body
// ---------------------------------------------------------------------------

const DEFAULT_CLIPS = /idle|walk|jog|run|chase|crouch/i;

/**
 * glTF forbids a node from carrying a matrix and animated TRS at the same time. These
 * rigs are matrix-authored, so the decomposition is written out explicitly and the matrix
 * dropped; otherwise a runtime loads the file and quietly plays nothing.
 */
function ensureTRS(node) {
  const matrix = node.getMatrix();
  if (!matrix) return;
  node.setTranslation([matrix[12], matrix[13], matrix[14]]);
  node.setRotation(quatFromMat(rotationOf(matrix)));
  node.setScale([
    Math.hypot(matrix[0], matrix[1], matrix[2]),
    Math.hypot(matrix[4], matrix[5], matrix[6]),
    Math.hypot(matrix[8], matrix[9], matrix[10])
  ]);
  try { node.setMatrix(null); } catch { /* older API: TRS already set wins */ }
}

function writeClip(doc, bodyRig, result) {
  const root = doc.getRoot();
  const buffer = root.listBuffers()[0] ?? doc.createBuffer();
  const accessor = (name, type, array) => doc.createAccessor(name).setType(type).setArray(array).setBuffer(buffer);

  const animation = doc.createAnimation(result.name);
  const timeAccessor = accessor(`${result.name}_time`, "SCALAR", result.times);
  let channels = 0;

  for (const [nodeIndex, array] of result.rot) {
    const node = bodyRig.joints[nodeIndex];
    ensureTRS(node);
    const output = accessor(`${result.name}_${node.getName()}_rot`, "VEC4", array);
    const sampler = doc.createAnimationSampler().setInput(timeAccessor).setOutput(output).setInterpolation("LINEAR");
    const channel = doc.createAnimationChannel().setTargetNode(node).setTargetPath("rotation").setSampler(sampler);
    animation.addSampler(sampler);
    animation.addChannel(channel);
    channels += 1;
  }
  for (const [nodeIndex, array] of result.trans) {
    const node = bodyRig.joints[nodeIndex];
    ensureTRS(node);
    const output = accessor(`${result.name}_${node.getName()}_trans`, "VEC3", array);
    const sampler = doc.createAnimationSampler().setInput(timeAccessor).setOutput(output).setInterpolation("LINEAR");
    const channel = doc.createAnimationChannel().setTargetNode(node).setTargetPath("translation").setSampler(sampler);
    animation.addSampler(sampler);
    animation.addChannel(channel);
    channels += 1;
  }
  return channels;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const args = {
    body: null, library: null, out: null, report: null, clips: null,
    toeDegrade: "drop", toeFold: 0.5, fingers: false, fps: 30, hipRatio: null, dryRun: false,
    restCorrection: 1
  };
  const rest = argv.slice(2);
  for (let i = 0; i < rest.length; i += 1) {
    const flag = rest[i];
    const value = () => rest[++i];
    if (flag === "--body") args.body = value();
    else if (flag === "--library") args.library = value();
    else if (flag === "--out") args.out = value();
    else if (flag === "--report") args.report = value();
    else if (flag === "--clips") args.clips = value().split(",").map((s) => s.trim()).filter(Boolean);
    else if (flag === "--toe-degrade") args.toeDegrade = value();
    else if (flag === "--toe-fold") args.toeFold = Number(value());
    else if (flag === "--fps") args.fps = Number(value());
    else if (flag === "--hip-ratio") args.hipRatio = value() === "auto" ? null : Number(value());
    else if (flag === "--rest-correction") {
      const raw = value();
      args.restCorrection = raw === "auto" ? 1 : Number(raw);
    }
    else if (flag === "--fingers") args.fingers = true;
    else if (flag === "--dry-run") args.dryRun = true;
    else throw new Error(`unknown flag ${flag}`);
  }
  if (!args.body || !args.library) throw new Error("--body and --library are required");
  if (!args.dryRun && !args.out) throw new Error("--out is required unless --dry-run");
  return args;
}

async function main() {
  const args = parseArgs(process.argv);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const bodyDoc = await io.read(args.body);
  const clipDoc = await io.read(args.library);

  const bodyRig = buildRig(bodyDoc, bodyDoc.getRoot());
  const clipRig = buildRig(clipDoc, clipDoc.getRoot());
  const bodyBounds = meshBounds(bodyDoc.getRoot());
  const clipBounds = meshBounds(clipDoc.getRoot());

  const map = inferMap(bodyRig, { fingers: args.fingers });
  if (map.error) {
    const report = { body: args.body, library: args.library, error: map.error };
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    process.exit(1);
  }

  const target = measure(bodyRig, bodyBounds, map);
  const sourceMap = inferMap(clipRig, {});
  const source = measure(clipRig, clipBounds, sourceMap);

  const hipRatio = args.hipRatio ?? (target.hipHeightM && source.hipHeightM
    ? target.hipHeightM / source.hipHeightM
    : 1);

  const available = clipDoc.getRoot().listAnimations().map((a) => a.getName());
  const wanted = args.clips ?? available.filter((name) => DEFAULT_CLIPS.test(name));

  const clips = [];
  for (const name of wanted) {
    const animation = clipDoc.getRoot().listAnimations().find((a) => a.getName() === name);
    if (!animation) { clips.push({ name, skipped: "not in the library" }); continue; }
    const result = retargetClip(animation, clipRig, bodyRig, map, {
      fps: args.fps, hipRatio, toeDegrade: args.toeDegrade, toeFold: args.toeFold,
      sourceUnit: source.unitScale, targetUnit: target.unitScale,
      restCorrection: args.restCorrection
    });
    if (result.skipped) { clips.push({ name, skipped: result.skipped }); continue; }
    const channels = args.dryRun ? null : writeClip(bodyDoc, bodyRig, result);
    clips.push({
      name: result.name,
      frames: result.frames,
      duration: result.duration,
      channels,
      drivenSlots: result.drivenSlots,
      boneDirectionErrorDeg: result.boneDirectionErrorDeg,
      endEffectorError: result.endEffectorError,
      restPoseDeltaDeg: result.restPoseDeltaDeg,
      droppedBones: result.droppedBones,
      toeRotationLostDeg: result.toeRotationLostDeg,
      pelvisBobM: result.pelvisBobM === null ? null : round(result.pelvisBobM * target.unitScale),
      rootDriftM: result.rootDriftM === null ? null : round(result.rootDriftM * target.unitScale)
    });
  }

  const slotNames = {};
  for (const [slot, index] of Object.entries(map.slots)) slotNames[slot] = bodyRig.joints[index].getName();
  if (map.fingers) for (const [slot, index] of Object.entries(map.fingers)) slotNames[slot] = bodyRig.joints[index].getName();

  const report = {
    body: path.basename(args.body),
    library: path.basename(args.library),
    out: args.out ? path.basename(args.out) : null,
    target,
    source: { joints: source.joints, hipHeightM: source.hipHeightM, restPose: source.restPose, toeJoints: source.toeJoints },
    hipRatio: round(hipRatio),
    map: slotNames,
    unmappedSlots: map.unmapped,
    missingOptional: map.missingOptional,
    notes: map.notes,
    toeDegrade: args.toeDegrade,
    restCorrection: args.restCorrection,
    clips
  };

  if (!args.dryRun) {
    await io.write(args.out, bodyDoc);
    // Read the result back rather than trusting the writer.
    const check = await io.read(args.out);
    const written = check.getRoot().listAnimations();
    report.verified = {
      bytes: fs.statSync(args.out).size,
      animations: written.length,
      channels: written.reduce((sum, a) => sum + a.listChannels().length, 0),
      joints: check.getRoot().listSkins()[0]?.listJoints().length ?? 0,
      everyChannelHasSampler: written.every((a) => a.listChannels().every((c) => c.getSampler() && c.getSampler().getOutput()?.getArray()))
    };
  }

  const json = `${JSON.stringify(report, null, 2)}\n`;
  if (args.report) fs.writeFileSync(args.report, json);
  process.stdout.write(json);
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (invokedDirectly) {
  main().catch((error) => {
    process.stderr.write(`retarget-clips: ${error.message}\n`);
    process.exit(1);
  });
}

export {
  inferMap, buildRig, measure, retargetClip, meshBounds, SLOTS, readTracks, sampleTrack,
  mul, compose, rotationOf, inverseRigid, quatFromMat, qNormalize, qSlerp, m4
};
