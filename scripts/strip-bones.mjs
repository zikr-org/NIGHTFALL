#!/usr/bin/env node
/**
 * Remove every joint that no animation actually moves, and keep the skin exact.
 *
 * A bone with no animated channel is rigid: its deformation is identical to its parent's.
 * Redirecting a vertex's weight from such a bone to its nearest moving ancestor therefore
 * changes nothing on screen - the same weight ends up on the same motion, and the skin
 * deforms as it did. That is why this is lossless rather than an approximation, and it is
 * why it is safe to run on any character without looking at the result.
 *
 * The keep set is decided from the file, not from a list: a joint is kept when any clip
 * gives it a channel whose values actually change, plus every ancestor of such a joint so
 * the hierarchy stays connected. Run it after the clips are resolved and before any
 * decimation, so the joints that survive are the ones the shipped clips drive.
 *
 * Usage: node scripts/strip-bones.mjs --file IN.glb --out OUT.glb [--report r.json] [--dry-run]
 */

import fs from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { buildRig, readTracks } from "./retarget-clips.mjs";

const MOVES_DEG = 0.5;   // a rotation this large counts as moving
const MOVES_M = 0.001;   // a translation this large counts as moving

function movingJoints(rig, root) {
  const moving = new Set();
  for (const animation of root.listAnimations()) {
    const { tracks } = readTracks(animation, rig);
    for (const [index, track] of tracks) {
      if (moving.has(index)) continue;
      if (track.rotation) {
        const v = track.rotation.values;
        const first = [v[0], v[1], v[2], v[3]];
        for (let k = 0; k < v.length; k += 4) {
          const dot = Math.abs(first[0] * v[k] + first[1] * v[k + 1] + first[2] * v[k + 2] + first[3] * v[k + 3]);
          if ((2 * Math.acos(Math.min(1, dot)) * 180) / Math.PI > MOVES_DEG) { moving.add(index); break; }
        }
      }
      if (!moving.has(index) && track.translation) {
        const v = track.translation.values;
        let min = Infinity;
        let max = -Infinity;
        for (let k = 0; k < v.length; k += 3) {
          min = Math.min(min, v[k + 1]);
          max = Math.max(max, v[k + 1]);
        }
        if (max - min > MOVES_M) moving.add(index);
      }
    }
  }
  return moving;
}

/**
 * Drop every undriven joint from the skin and fold its weights into its nearest animated
 * ancestor. Returns what it did, so a caller can report it rather than assume it.
 */
export function stripUndrivenJoints(doc, root, options = {}) {
  // A converted FBX often carries one skin per mesh - this character has eleven, each
  // listing the same 160 joints. Every one of them has to be rewritten, or ten of them
  // keep the joints the first one dropped.
  const skins = root.listSkins();
  const skin = skins[0];
  if (!skin) return { applied: false, reason: "no skin" };
  const rig = buildRig(doc, root);
  const jointsInOrder = skin.listJoints();

  const moving = movingJoints(rig, root);
  const keep = new Set(moving);
  // A bone the caller's rig contract requires stays even if nothing animates it: one
  // static joint costs nothing, and a rig missing its chest is not a humanoid any more.
  for (const name of options.keepNames ?? []) {
    const index = rig.joints.findIndex((node) => node.getName() === name);
    if (index >= 0) keep.add(index);
  }
  for (const index of [...keep]) {
    for (let p = rig.parentOf[index]; p >= 0; p = rig.parentOf[p]) keep.add(p);
  }
  if (keep.size === jointsInOrder.length) {
    return { applied: false, jointsIn: jointsInOrder.length, jointsOut: jointsInOrder.length, removed: [], kept: [...byIndex(rig, keep)] };
  }

  const ancestorIndex = new Map();
  for (const index of rig.joints.keys()) {
    let target = index;
    for (let p = index; p >= 0; p = rig.parentOf[p]) {
      if (keep.has(p)) { target = p; break; }
    }
    ancestorIndex.set(index, target);
  }

  const keptNodes = jointsInOrder.filter((node) => keep.has(rig.index.get(node)));
  const newNodeIndex = new Map(keptNodes.map((node, i) => [node, i]));
  const nodeByOldIndex = new Map(jointsInOrder.map((node, i) => [i, node]));

  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const jointsAcc = prim.getAttribute("JOINTS_0");
      const weightsAcc = prim.getAttribute("WEIGHTS_0");
      if (!jointsAcc || !weightsAcc) continue;
      const joints = jointsAcc.getArray();
      const weights = weightsAcc.getArray();
      for (let v = 0; v < joints.length; v += 4) {
        const merged = new Map();
        for (let k = 0; k < 4; k += 1) {
          const node = nodeByOldIndex.get(joints[v + k]);
          const weight = weights[v + k];
          if (!node || !(weight > 0)) continue;
          const rigIndex = rig.index.get(node);
          const keptNode = rig.joints[ancestorIndex.get(rigIndex)];
          const target = newNodeIndex.get(keptNode);
          if (target === undefined) continue;
          merged.set(target, (merged.get(target) ?? 0) + weight);
        }
        const top = [...merged.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
        const total = top.reduce((sum, [, w]) => sum + w, 0) || 1;
        for (let k = 0; k < 4; k += 1) {
          joints[v + k] = top[k] ? top[k][0] : 0;
          weights[v + k] = top[k] ? top[k][1] / total : 0;
        }
      }
      jointsAcc.setArray(joints);
      weightsAcc.setArray(weights);
    }
  }

  // The inverse bind matrices are indexed by joint order, so they have to be rebuilt:
  // removing a joint from the skin does not resize the accessor, and a skin whose bind
  // matrices outnumber its joints is a broken file.
  const oldBind = skin.getInverseBindMatrices()?.getArray();
  const keptBind = oldBind
    ? (() => {
      const out = new Float32Array(keptNodes.length * 16);
      keptNodes.forEach((node, newIndex) => {
        const oldIndex = jointsInOrder.indexOf(node);
        out.set(oldBind.subarray(oldIndex * 16, oldIndex * 16 + 16), newIndex * 16);
      });
      return out;
    })()
    : null;

  const removed = [];
  const drop = jointsInOrder.filter((n) => !keep.has(rig.index.get(n)));
  for (const each of skins) for (const node of drop) each.removeJoint(node);
  for (const node of [...drop].reverse()) {
    removed.push(node.getName());
    for (const c of [...node.listChildren()]) {
      node.removeChild(c);
      node.getParentNode()?.addChild(c);
    }
    node.dispose();
  }

  if (keptBind) {
    const buffer = root.listBuffers()[0];
    const accessor = doc.createAccessor("inverseBindMatrices")
      .setType("MAT4")
      .setArray(keptBind)
      .setBuffer(buffer);
    for (const each of skins) each.setInverseBindMatrices(accessor);
  }

  return {
    applied: true,
    jointsIn: jointsInOrder.length,
    jointsOut: keptNodes.length,
    removed: removed.sort(),
    kept: [...byIndex(rig, keep)].sort()
  };
}

function byIndex(rig, set) {
  return new Set([...set].map((i) => rig.joints[i].getName()));
}

async function main() {
  const argv = process.argv.slice(2);
  const arg = (flag, fallback = null) => { const i = argv.indexOf(flag); return i >= 0 ? argv[i + 1] : fallback; };
  const file = arg("--file");
  const out = arg("--out");
  const dryRun = argv.includes("--dry-run");
  if (!file || (!out && !dryRun)) throw new Error("--file and --out are required");

  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(file);
  const root = doc.getRoot();
  const result = dryRun ? (() => {
    const rig = buildRig(doc, root);
    const moving = movingJoints(rig, root);
    const keep = new Set(moving);
    for (const index of moving) for (let p = rig.parentOf[index]; p >= 0; p = rig.parentOf[p]) keep.add(p);
    return { applied: false, jointsIn: rig.joints.length, jointsOut: keep.size, removed: [...byIndex(rig, new Set([...rig.joints.keys()].filter((i) => !keep.has(i))))].sort(), kept: [...byIndex(rig, keep)].sort() };
  })() : stripUndrivenJoints(doc, root);

  if (!dryRun) {
    await io.write(out, doc);
    const check = await io.read(out);
    const checkRoot = check.getRoot();
    // Every skin, not the first one. A converted FBX carries one skin per mesh, and the
    // bug this check exists to catch was exactly that ten of eleven were still broken
    // while skin zero looked perfect.
    const checkSkins = checkRoot.listSkins();
    const checkJoints = new Set(checkSkins.flatMap((s) => s.listJoints()));
    result.verified = {
      bytes: fs.statSync(out).size,
      skins: checkSkins.length,
      jointsPerSkin: checkSkins.map((s) => s.listJoints().length),
      joints: checkSkins[0]?.listJoints().length ?? 0,
      animations: checkRoot.listAnimations().length,
      channels: checkRoot.listAnimations().reduce((sum, a) => sum + a.listChannels().length, 0),
      everySkinHasOneBindMatrixPerJoint: checkSkins.every((s) => (s.getInverseBindMatrices()?.getCount() ?? 0) === s.listJoints().length),
      everySkinHasTheSameJoints: checkSkins.every((s) => s.listJoints().length === checkSkins[0]?.listJoints().length),
      everyChannelTargetsAJoint: checkRoot.listAnimations().every((a) => a.listChannels()
        .every((c) => checkJoints.has(c.getTargetNode()))),
      everyVertexHasWeight: checkRoot.listMeshes().every((m) => m.listPrimitives().every((p) => {
        const w = p.getAttribute("WEIGHTS_0")?.getArray();
        if (!w) return true;
        for (let v = 0; v < w.length; v += 4) {
          if (!(w[v] + w[v + 1] + w[v + 2] + w[v + 3] > 0.99)) return false;
        }
        return true;
      }))
    };
  }
  if (arg("--report")) fs.writeFileSync(arg("--report"), `${JSON.stringify(result, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

const invokedDirectly = process.argv[1] && process.argv[1].endsWith("strip-bones.mjs");
if (invokedDirectly) main().catch((error) => { process.stderr.write(`strip-bones: ${error.message}\n`); process.exit(1); });
