#!/usr/bin/env node
/**
 * Bounds of a skinned mesh with the skin actually applied.
 *
 * getBounds() transforms vertices by node matrices, which glTF says to ignore on a skinned
 * mesh - the joints place the vertices, not the node. So a quantised, skinned character
 * reports a nonsense height from any tool that does not skin it, and the only way to know
 * whether compression preserved the geometry is to compute the skin.
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";

const io = new NodeIO()
  .registerExtensions([...ALL_EXTENSIONS, EXTMeshoptCompression])
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });

function mul(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c += 1) for (let r = 0; r < 4; r += 1) {
    let s = 0; for (let k = 0; k < 4; k += 1) s += a[k * 4 + r] * b[c * 4 + k];
    out[c * 4 + r] = s;
  }
  return out;
}
const apply = (m, v) => [
  m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12],
  m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13],
  m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]
];

for (const file of process.argv.slice(2)) {
  const root = (await io.read(file)).getRoot();
  const world = new Map();
  const walk = (node, parent) => {
    const t = node.getTranslation(), r = node.getRotation(), s = node.getScale();
    const [x, y, z, w] = r;
    const m = [
      (1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
      2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
      2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0,
      t[0], t[1], t[2], 1
    ];
    const g = parent ? mul(parent, m) : m;
    world.set(node, g);
    for (const c of node.listChildren()) walk(c, g);
  };
  for (const scene of root.listScenes()) for (const node of scene.listChildren()) walk(node, null);

  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    const skin = node.getSkin();
    if (!mesh || !skin) continue;
    const joints = skin.listJoints();
    const ibm = skin.getInverseBindMatrices().getArray();
    const jointMatrices = joints.map((j, i) => mul(world.get(j) ?? new Array(16).fill(0), Array.from(ibm.slice(i * 16, i * 16 + 16))));
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute("POSITION");
      const jnt = prim.getAttribute("JOINTS_0");
      const wgt = prim.getAttribute("WEIGHTS_0");
      if (!pos || !jnt || !wgt) continue;
      const normalised = pos.getNormalized();
      const scale = normalised ? 1 / 32767 : 1;
      const p = pos.getArray(), j = jnt.getArray(), w = wgt.getArray();
      for (let v = 0; v < p.length; v += 3) {
        const vi = v / 3;
        let sx = 0, sy = 0, sz = 0;
        for (let k = 0; k < 4; k += 1) {
          const weight = w[vi * 4 + k];
          if (!weight) continue;
          const q = apply(jointMatrices[j[vi * 4 + k]], [p[v] * scale, p[v + 1] * scale, p[v + 2] * scale]);
          sx += q[0] * weight; sy += q[1] * weight; sz += q[2] * weight;
        }
        min[0] = Math.min(min[0], sx); max[0] = Math.max(max[0], sx);
        min[1] = Math.min(min[1], sy); max[1] = Math.max(max[1], sy);
        min[2] = Math.min(min[2], sz); max[2] = Math.max(max[2], sz);
      }
    }
  }
  // The authored height: the same vertices under their node matrices, which is what every tool
  // that does not skin a model reports. glTF says to ignore that transform on a skinned mesh, so
  // the two agreeing is the proof that the geometry survived, not just the counts.
  let restTop = -Infinity;
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const m = world.get(node) ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute("POSITION");
      if (!pos) continue;
      const scale = pos.getNormalized() ? 1 / 32767 : 1;
      const p = pos.getArray();
      for (let v = 0; v < p.length; v += 3) {
        const y = m[1] * p[v] * scale + m[5] * p[v + 1] * scale + m[9] * p[v + 2] * scale + m[13];
        if (y > restTop) restTop = y;
      }
    }
  }
  const skins = root.listSkins().length;
  console.log(`${file.split("/").pop()}  skins ${skins}  skinned min ${min.map((v) => v.toFixed(3))} max ${max.map((v) => v.toFixed(3))}  height ${(max[1] - min[1]).toFixed(3)}  top ${max[1].toFixed(3)}  restTop ${restTop.toFixed(3)}`);
}
