import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(process.argv[2]);
const root = doc.getRoot();
const skin = root.listSkins()[0];
const joints = skin.listJoints().map((j) => j.getName());
console.log("joints", joints.length, joints.map((n, i) => `${i}:${n}`).filter((s) => /head|neck|Head|Neck/.test(s)).join(" "));
for (const mesh of root.listMeshes()) {
  for (const [i, p] of mesh.listPrimitives().entries()) {
    const pos = p.getAttribute("POSITION");
    const idx = p.getIndices();
    console.log(mesh.getName(), "prim", i, "verts", pos.getCount(), "tris", idx ? idx.getCount() / 3 : pos.getCount() / 3,
      "attrs", p.listSemantics().join(","), "mat", p.getMaterial()?.getName() ?? "none");
  }
}
console.log("materials", root.listMaterials().map((m) => `${m.getName()} tex:${!!m.getBaseColorTexture()} base:${m.getBaseColorFactor().map((v) => +v.toFixed(2))}`).join(" | "));
