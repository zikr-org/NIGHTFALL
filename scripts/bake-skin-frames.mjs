#!/usr/bin/env node
/**
 * Bake a skinned mesh node's transform into its own vertices.
 *
 * glTF is explicit about this and it is easy to miss: "Only the joint transforms are applied to
 * the skinned mesh; the transform of the skinned mesh node MUST be ignored." Exporters still write
 * the transform, because the source scene had it and the mesh was authored in that node's space.
 * A renderer that obeys the spec then draws the vertices in the wrong place, and every number
 * taken from the file - bounds, height, centring - agrees with the wrong picture, because those
 * numbers are computed with the node transform applied.
 *
 * That is what happened to the Arberry survival body: five meshes (the head, the eyes, the brows,
 * the lashes and the mouth) carried a -90 degree X rotation on their node, so 22,285 vertices
 * were drawn 1.8 m in front of and below the head at rest, and the depth of the character measured
 * 2.20 m against an authored 0.63 m. The head joint's vertices sat 2.512 m from it; after this
 * step they sit 0.264 m from it, which is the size of a head.
 *
 * The bake is the transform from the mesh node up to, but not including, the node that is the
 * common ancestor of the mesh and the skin's joints - the space the inverse bind matrices were
 * authored in. Baking the node's world matrix instead would fold in the importer's own wrapper
 * (a 180 degree yaw), and the character would come out mirrored.
 *
 * Usage:
 *   node scripts/bake-skin-frames.mjs --in BODY.glb --out FIXED.glb [--report report.json]
 */

import fs from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { transformMesh } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c += 1) {
    for (let r = 0; r < 4; r += 1) {
      let sum = 0;
      for (let k = 0; k < 4; k += 1) sum += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = sum;
    }
  }
  return out;
}

const apply = (m, v) => [
  m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12],
  m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13],
  m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]
];

const isIdentity = (m) => m.every((value, index) => Math.abs(value - IDENTITY[index]) < 1e-9);

/** Ancestors of a node, nearest first, not including the node itself. */
function ancestors(node) {
  const chain = [];
  let current = node.getParentNode();
  while (current) {
    chain.push(current);
    current = current.getParentNode();
  }
  return chain;
}

/** The deepest node that is an ancestor of every joint in the skin, and of the mesh node. */
function skinSpaceRoot(meshNode, joints) {
  const meshChain = ancestors(meshNode);
  const jointChains = joints.map((joint) => [joint, ...ancestors(joint)]);
  for (const candidate of meshChain) {
    if (jointChains.every((chain) => chain.includes(candidate))) return candidate;
  }
  return null;
}

/**
 * The transform from the mesh node up to (excluding) `stop`, in scene-root space, and the chain
 * of nodes it came from.
 *
 * The chain matters: the transform has to be cleared from every node it was read from, not just
 * the mesh node. A wrapper above the mesh - which is what an exporter writes - otherwise keeps its
 * rotation, and the authored bounds stay rotated while the vertices have already been baked, so
 * the model measures as broken in a different way.
 */
function transformTo(meshNode, stop) {
  let matrix = IDENTITY;
  const chain = [];
  let current = meshNode;
  while (current && current !== stop) {
    matrix = multiply(current.getMatrix(), matrix);
    chain.push(current);
    current = current.getParentNode();
  }
  return { matrix, chain };
}

/** Skinned vertex positions at rest: the picture the engine actually draws. */
function skinnedBounds(root) {
  const world = new Map();
  const walk = (node, parent) => {
    const local = node.getMatrix();
    world.set(node, parent ? multiply(parent, local) : local);
    for (const child of node.listChildren()) walk(child, world.get(node));
  };
  for (const scene of root.listScenes()) for (const node of scene.listChildren()) walk(node, null);

  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const perJoint = new Map();
  let vertices = 0;
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    const skin = node.getSkin();
    if (!mesh || !skin) continue;
    const joints = skin.listJoints();
    const ibm = skin.getInverseBindMatrices().getArray();
    const jointMatrix = joints.map((joint, index) =>
      multiply(world.get(joint) ?? IDENTITY, Array.from(ibm.slice(index * 16, index * 16 + 16)))
    );
    // A vertex bound to a joint should sit near that joint, so the distance worth reporting is to
    // the joint's own origin - the translation of its world matrix. Not to jointMatrix * 0, which
    // is where the mesh-space origin lands and is a different point entirely.
    const jointOrigin = joints.map((joint) => {
      const m = world.get(joint) ?? IDENTITY;
      return [m[12], m[13], m[14]];
    });
    for (const prim of mesh.listPrimitives()) {
      const position = prim.getAttribute("POSITION");
      const joint = prim.getAttribute("JOINTS_0");
      const weight = prim.getAttribute("WEIGHTS_0");
      if (!position || !joint || !weight) continue;
      const factor = position.getNormalized() ? 1 / 32767 : 1;
      const p = position.getArray();
      const j = joint.getArray();
      const w = weight.getArray();
      for (let v = 0; v < p.length; v += 3) {
        const index = v / 3;
        let point = [0, 0, 0];
        for (let k = 0; k < 4; k += 1) {
          const influence = w[index * 4 + k];
          if (!influence) continue;
          const moved = apply(jointMatrix[j[index * 4 + k]], [p[v] * factor, p[v + 1] * factor, p[v + 2] * factor]);
          point = [point[0] + moved[0] * influence, point[1] + moved[1] * influence, point[2] + moved[2] * influence];
        }
        vertices += 1;
        for (let axis = 0; axis < 3; axis += 1) {
          min[axis] = Math.min(min[axis], point[axis]);
          max[axis] = Math.max(max[axis], point[axis]);
        }
        let best = 0;
        for (let k = 1; k < 4; k += 1) if (w[index * 4 + k] > w[index * 4 + best]) best = k;
        const jointIndex = j[index * 4 + best];
        const origin = jointOrigin[jointIndex];
        const radius = Math.hypot(point[0] - origin[0], point[1] - origin[1], point[2] - origin[2]);
        const entry = perJoint.get(joints[jointIndex].getName()) ?? { vertices: 0, maxRadius: 0 };
        entry.vertices += 1;
        entry.maxRadius = Math.max(entry.maxRadius, radius);
        perJoint.set(joints[jointIndex].getName(), entry);
      }
    }
  }
  const worst = [...perJoint.entries()]
    .map(([name, entry]) => ({ joint: name, vertices: entry.vertices, maxRadius: Math.round(entry.maxRadius * 1000) / 1000 }))
    .sort((a, b) => b.maxRadius - a.maxRadius);
  return { vertices, min, max, extent: max.map((value, axis) => value - min[axis]), worst };
}

async function main() {
  const argv = process.argv.slice(2);
  const arg = (flag, fallback = null) => {
    const index = argv.indexOf(flag);
    return index >= 0 ? argv[index + 1] : fallback;
  };
  const input = arg("--in");
  const output = arg("--out");
  const reportPath = arg("--report");
  if (!input || !output) throw new Error("--in and --out are required");

  const io = new NodeIO()
    .registerExtensions([...ALL_EXTENSIONS, EXTMeshoptCompression])
    .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
  const doc = await io.read(input);
  const root = doc.getRoot();

  const before = skinnedBounds(root);
  const baked = [];
  const skipped = [];
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    const skin = node.getSkin();
    if (!mesh || !skin) continue;
    // If a joint hangs off the mesh node, the node's transform is already part of every joint's
    // world matrix, so the vertices are in the same space as the bind matrices and there is
    // nothing to bake. Baking there would apply the transform twice - once to the vertices, once
    // through the joints - and the model would come out rotated twice as far as it was.
    const ancestorOfJoint = skin.listJoints().some((joint) => {
      let current = joint.getParentNode();
      while (current) {
        if (current === node) return true;
        current = current.getParentNode();
      }
      return false;
    });
    if (ancestorOfJoint) {
      skipped.push({ node: node.getName(), reason: "the mesh node is an ancestor of the skin's joints" });
      continue;
    }
    const stop = skinSpaceRoot(node, skin.listJoints());
    const { matrix, chain } = transformTo(node, stop);
    if (isIdentity(matrix)) continue;
    transformMesh(mesh, matrix);
    // The transform now lives in the vertices. Leaving it on any node in the chain would apply it
    // twice in a renderer that honours the spec for a rigid mesh, and once-in-the-wrong-place in
    // one that ignores the transform for a skinned mesh.
    for (const entry of chain) entry.setMatrix(IDENTITY);
    baked.push({
      node: node.getName(),
      mesh: mesh.getName(),
      matrix: matrix.map((value) => Math.round(value * 10000) / 10000),
      cleared: chain.map((entry) => entry.getName()),
      vertices: mesh.listPrimitives().reduce((sum, prim) => sum + (prim.getAttribute("POSITION")?.getCount() ?? 0), 0)
    });
  }
  const after = skinnedBounds(root);

  if (reportPath) {
    const report = {
      input: input.split("/").pop(),
      output: output.split("/").pop(),
      baked,
      skipped,
      before: { extent: before.extent.map((v) => Math.round(v * 1000) / 1000), worstJoints: before.worst.slice(0, 5) },
      after: { extent: after.extent.map((v) => Math.round(v * 1000) / 1000), worstJoints: after.worst.slice(0, 5) }
    };
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  }

  await io.write(output, doc);
  const summary = {
    file: output.split("/").pop(),
    bytes: fs.statSync(output).size,
    bakedNodes: baked.length,
    skipped: skipped.length,
    bakedVertices: baked.reduce((sum, entry) => sum + entry.vertices, 0),
    before: { extent: before.extent.map((v) => Math.round(v * 1000) / 1000), worst: before.worst[0] },
    after: { extent: after.extent.map((v) => Math.round(v * 1000) / 1000), worst: after.worst[0] }
  };
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
}

main().catch((error) => {
  process.stderr.write(`bake-skin-frames: ${error.message}\n`);
  process.exit(1);
});
