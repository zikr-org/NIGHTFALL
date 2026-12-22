#!/usr/bin/env node
/**
 * Build test rigs that are deliberately unlike ours, from a body we already have.
 *
 * The retarget harness must not depend on what a rig is called, how it is posed, what
 * units it is in, or whether it has toe bones. Each variant here breaks one of those
 * assumptions on a real skinned mesh with real bind matrices:
 *
 *   biped     Biped naming, T-pose, toes intact        the Rocketbox shape
 *   mixamo    Mixamo naming, A-pose, no toe joints,    the Arberry shape as predicted
 *             pelvis 8 cm higher
 *   cm        every joint renamed to bone_00..bone_NN, no semantic hints at all,
 *             root scaled 100                        the units-and-names case
 *
 * Usage: node scripts/retarget-fixtures.mjs --body BODY.glb --out DIR
 */

import fs from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import {
  buildRig, inferMap, mul, compose, rotationOf, inverseRigid, quatFromMat, qNormalize, m4
} from "./retarget-clips.mjs";

const BIPED = {
  root: "Bip01",
  pelvis: "Bip01 Pelvis",
  spine_01: "Bip01 Spine", spine_02: "Bip01 Spine1", spine_03: "Bip01 Spine2",
  neck_01: "Bip01 Neck", Head: "Bip01 Head",
  clavicle_l: "Bip01 L Clavicle", upperarm_l: "Bip01 L UpperArm", lowerarm_l: "Bip01 L Forearm", hand_l: "Bip01 L Hand",
  clavicle_r: "Bip01 R Clavicle", upperarm_r: "Bip01 R UpperArm", lowerarm_r: "Bip01 R Forearm", hand_r: "Bip01 R Hand",
  thigh_l: "Bip01 L Thigh", calf_l: "Bip01 L Calf", foot_l: "Bip01 L Foot", ball_l: "Bip01 L Toe0",
  thigh_r: "Bip01 R Thigh", calf_r: "Bip01 R Calf", foot_r: "Bip01 R Foot", ball_r: "Bip01 R Toe0"
};

const MIXAMO = {
  root: "Armature",
  pelvis: "mixamorig:Hips",
  spine_01: "mixamorig:Spine", spine_02: "mixamorig:Spine1", spine_03: "mixamorig:Spine2",
  neck_01: "mixamorig:Neck", Head: "mixamorig:Head",
  clavicle_l: "mixamorig:LeftShoulder", upperarm_l: "mixamorig:LeftArm", lowerarm_l: "mixamorig:LeftForeArm", hand_l: "mixamorig:LeftHand",
  clavicle_r: "mixamorig:RightShoulder", upperarm_r: "mixamorig:RightArm", lowerarm_r: "mixamorig:RightForeArm", hand_r: "mixamorig:RightHand",
  thigh_l: "mixamorig:LeftUpLeg", calf_l: "mixamorig:LeftLeg", foot_l: "mixamorig:LeftFoot",
  thigh_r: "mixamorig:RightUpLeg", calf_r: "mixamorig:RightLeg", foot_r: "mixamorig:RightFoot"
};

function rename(rig, slots, names) {
  for (const [slot, name] of Object.entries(names)) {
    const index = slots[slot];
    if (index !== undefined) rig.joints[index].setName(name);
  }
}

/** Rotate a bone about a world axis, keeping its children where the maths puts them. */
function rotateInWorld(rig, index, axis, degrees) {
  const node = rig.joints[index];
  const parent = rig.parentOf[index];
  const parentWorldRot = parent >= 0 ? rotationOf(rig.world[parent]) : m4();
  const angle = (degrees * Math.PI) / 180;
  const half = Math.sin(angle / 2);
  const worldDelta = compose([0, 0, 0], qNormalize([axis[0] * half, axis[1] * half, axis[2] * half, Math.cos(angle / 2)]), [1, 1, 1]);
  const localDelta = mul(inverseRigid(parentWorldRot), mul(worldDelta, parentWorldRot));
  const existing = compose(node.getTranslation(), node.getRotation(), node.getScale());
  const combined = mul(localDelta, existing);
  // The translation stays put: a local rotation turns the bone, it does not move where
  // the bone starts. Composing the full matrix and taking its translation back out moved
  // the arm half a metre off the shoulder, which then read as a retarget error.
  node.setRotation(quatFromMat(rotationOf(combined)));
}

/** Drop a joint from the skin, folding its weights into another bone. */
function dropJoint(doc, root, rig, jointIndex, foldInto) {
  const joint = rig.joints[jointIndex];
  const skin = root.listSkins().find((s) => s.listJoints().includes(joint));
  if (!skin) return false;
  const joints = skin.listJoints();
  const oldIndex = joints.indexOf(joint);
  const foldIndex = joints.indexOf(rig.joints[foldInto]);
  if (oldIndex < 0) return false;

  // Removing a joint shifts every later index, so the vertex indices are rewritten
  // before the removal, not after.
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    for (const prim of mesh.listPrimitives()) {
      const jointsAcc = prim.getAttribute("JOINTS_0");
      if (!jointsAcc) continue;
      const j = jointsAcc.getArray();
      for (let i = 0; i < j.length; i += 1) {
        if (j[i] === oldIndex) j[i] = foldIndex;
        else if (j[i] > oldIndex) j[i] -= 1;
      }
      jointsAcc.setArray(j);
    }
  }

  const parent = joint.getParentNode();
  for (const child of [...joint.listChildren()]) {
    joint.removeChild(child);
    if (parent) parent.addChild(child);
  }
  skin.removeJoint(joint);
  joint.dispose();
  return true;
}

async function main() {
  const argv = process.argv.slice(2);
  const arg = (flag) => { const i = argv.indexOf(flag); return i >= 0 ? argv[i + 1] : null; };
  const bodyPath = arg("--body");
  const outDir = arg("--out");
  if (!bodyPath || !outDir) throw new Error("--body and --out are required");
  fs.mkdirSync(outDir, { recursive: true });

  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const written = [];

  // --- biped: naming only -----------------------------------------------------
  {
    const doc = await io.read(bodyPath);
    const root = doc.getRoot();
    const rig = buildRig(doc, root);
    const map = inferMap(rig, {});
    rename(rig, map.slots, BIPED);
    const out = path.join(outDir, "fixture-biped.glb");
    await io.write(out, doc);
    written.push({ variant: "biped", out, joints: rig.joints.length });
  }

  // --- mixamo: naming, A-pose, no toes, higher pelvis -------------------------
  {
    const doc = await io.read(bodyPath);
    const root = doc.getRoot();
    const rig = buildRig(doc, root);
    const map = inferMap(rig, {});
    rename(rig, map.slots, MIXAMO);

    for (const side of ["l", "r"]) {
      const upper = map.slots[`upperarm_${side}`];
      const lower = map.slots[`lowerarm_${side}`];
      if (upper === undefined || lower === undefined) continue;
      const a = rig.position[upper];
      const b = rig.position[lower];
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const len = Math.hypot(dx, dy, dz) || 1;
      // The axis that swings this arm down toward -Y: cross(direction, down).
      const axis = qNormalize([dz / len, 0, -dx / len]);
      if (Math.hypot(axis[0], axis[2]) < 1e-6) continue;
      rotateInWorld(rig, upper, axis, 45);
    }

    // No toe joints at all: both the ball and its nub fold into the foot, so the foot is
    // the end of the chain - the rig a character exported without toes actually has.
    // Indices shift on every removal, so the skeleton is re-read between passes.
    for (const side of ["l", "r"]) {
      for (let pass = 0; pass < 3; pass += 1) {
        const fresh = buildRig(doc, root);
        const freshMap = inferMap(fresh, {});
        const ball = freshMap.slots[`ball_${side}`];
        const foot = freshMap.slots[`foot_${side}`];
        if (ball === undefined || foot === undefined) break;
        dropJoint(doc, root, fresh, ball, foot);
      }
    }

    // A different hip height: 8 cm up, which is what floats a rotation-only retarget.
    // The offset is applied in world space and converted back, because a rig's local up
    // axis is not necessarily the world's - this one has a Z-up armature under a
    // Y-up scene node, so adding to the local Y would have moved it backwards.
    const pelvisIndex = map.slots.pelvis;
    const pelvis = rig.joints[pelvisIndex];
    const parentIndex = rig.parentOf[pelvisIndex];
    const inverseParent = inverseRigid(parentIndex >= 0 ? rig.world[parentIndex] : m4());
    const world = [rig.position[pelvisIndex][0], rig.position[pelvisIndex][1] + 0.08, rig.position[pelvisIndex][2]];
    pelvis.setTranslation([
      inverseParent[0] * world[0] + inverseParent[4] * world[1] + inverseParent[8] * world[2] + inverseParent[12],
      inverseParent[1] * world[0] + inverseParent[5] * world[1] + inverseParent[9] * world[2] + inverseParent[13],
      inverseParent[2] * world[0] + inverseParent[6] * world[1] + inverseParent[10] * world[2] + inverseParent[14]
    ]);

    // A higher pelvis on the same legs leaves the feet in the air, which is a broken rig
    // rather than a retarget problem. A taller character has longer legs as well, so the
    // thigh is lengthened by the same 8 cm and the ankles come back to the floor.
    for (const side of ["l", "r"]) {
      const calf = rig.joints[map.slots[`calf_${side}`]];
      if (!calf) continue;
      const t = calf.getTranslation();
      const length = Math.hypot(t[0], t[1], t[2]) || 1;
      const k = (length + 0.08) / length;
      calf.setTranslation([t[0] * k, t[1] * k, t[2] * k]);
    }

    const out = path.join(outDir, "fixture-mixamo.glb");
    await io.write(out, doc);
    written.push({ variant: "mixamo", out, joints: rig.joints.length });
  }

  // --- cm: no semantic names at all, and centimetre units ---------------------
  {
    const doc = await io.read(bodyPath);
    const root = doc.getRoot();
    const rig = buildRig(doc, root);
    rig.joints.forEach((node, i) => node.setName(`bone_${String(i).padStart(2, "0")}`));
    for (const node of root.listNodes()) {
      if (node.getParentNode()) continue;
      node.setScale([100, 100, 100]);
    }
    const out = path.join(outDir, "fixture-cm.glb");
    await io.write(out, doc);
    written.push({ variant: "cm", out, joints: rig.joints.length });
  }

  process.stdout.write(`${JSON.stringify({ written }, null, 2)}\n`);
}

main().catch((error) => { process.stderr.write(`fixtures: ${error.message}\n`); process.exit(1); });
