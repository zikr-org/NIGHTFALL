/**
 * Give the stalker's head its own material, without regenerating the model.
 *
 *   node scripts/split-head.mjs --in public/models/stalker.glb --out /tmp/stalker-head.glb
 *
 * The shipped body is one MakeHuman mesh whose skin, face and scalp all share one textured
 * material, so "make the head pale" cannot be a material edit on its own: the only way to address
 * the head is to address its triangles. This splits the head's triangles out of the body primitive
 * into a second primitive in the same mesh, with its own material and the same vertex attributes -
 * the triangle count does not change, one material is added, and the split is by the skin weights
 * the file already carries (a triangle belongs to the head when its vertices are mostly weighted to
 * the head joint).
 *
 * The head material is a flat pale colour with no texture, on purpose: the brief for this creature
 * is a face that does NOT resolve - a pale shape rather than a legible man. Nothing here invents a
 * texture; if the flat head reads wrong, the frames will say so and the next step is a real one.
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const IN = arg("--in", "public/models/stalker.glb");
const OUT = arg("--out", "/tmp/stalker-head.glb");
const PALE = [0.62, 0.58, 0.53, 1];

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(IN);
const root = doc.getRoot();
const skin = root.listSkins()[0];
const joints = skin.listJoints();
const head = joints.findIndex((j) => j.getName() === "head");
const neck = joints.findIndex((j) => j.getName() === "mixamorig:Neck");
if (head < 0) throw new Error("no head joint in this skin");

const bodyMesh = root.listMeshes().find((m) => m.getName() === "base.001");
if (!bodyMesh) throw new Error("no base.001 mesh");
const prim = bodyMesh.listPrimitives()[0];
const jAcc = prim.getAttribute("JOINTS_0");
const wAcc = prim.getAttribute("WEIGHTS_0");
const idx = prim.getIndices();
const verts = jAcc.getCount();
const jArr = jAcc.getArray();
const wArr = wAcc.getArray();
const stride = jAcc.getElementSize();
const headWeight = new Float32Array(verts);
for (let v = 0; v < verts; v += 1) {
  let w = 0;
  for (let k = 0; k < stride; k += 1) {
    const j = jArr[v * stride + k];
    if (j === head || j === neck) w += wArr[v * stride + k];
  }
  headWeight[v] = w;
}
const tris = idx.getCount() / 3;
const headIdx = [], bodyIdx = [];
for (let t = 0; t < tris; t += 1) {
  const a = idx.getScalar(t * 3), b = idx.getScalar(t * 3 + 1), c = idx.getScalar(t * 3 + 2);
  const score = headWeight[a] + headWeight[b] + headWeight[c];
  (score > 1.9 ? headIdx : bodyIdx).push(a, b, c);
}
if (headIdx.length === 0) throw new Error("no head triangles found");

const headMat = doc.createMaterial("NF_Stalker_HeadSkin")
  .setBaseColorFactor(PALE)
  .setRoughnessFactor(0.85)
  .setMetallicFactor(0);

const headPrim = doc.createPrimitive();
for (const semantic of prim.listSemantics()) headPrim.setAttribute(semantic, prim.getAttribute(semantic));
headPrim.setIndices(doc.createAccessor().setType("SCALAR").setArray(new Uint32Array(headIdx)).setBuffer(doc.getRoot().listBuffers()[0]));
headPrim.setMaterial(headMat);
bodyMesh.addPrimitive(headPrim);

const bodyPrimIdx = doc.createAccessor().setType("SCALAR").setArray(new Uint32Array(bodyIdx)).setBuffer(doc.getRoot().listBuffers()[0]);
prim.setIndices(bodyPrimIdx);

await io.write(OUT, doc);
console.log(JSON.stringify({
  in: IN, out: OUT, headJoint: head, neckJoint: neck,
  triangles: { total: tris, head: headIdx.length / 3, body: bodyIdx.length / 3 },
  primitives: bodyMesh.listPrimitives().length
}, null, 1));
