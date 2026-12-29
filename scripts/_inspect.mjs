import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(process.argv[2]);
const root = doc.getRoot();
for (const node of root.listNodes()) {
  const t = node.getTranslation();
  const s = node.getScale();
  console.log([node.getName() || "(unnamed)", node.getMesh() ? "mesh:" + (node.getMesh().getName() || "?") : "", `t=[${t.map((v) => +v.toFixed(3)).join(",")}]`, s.some((v) => v !== 1) ? `s=[${s.map((v) => +v.toFixed(2)).join(",")}]` : "", node.getSkin() ? "skin" : ""].filter(Boolean).join(" "));
}
console.log("--- materials");
for (const m of root.listMaterials()) {
  const c = m.getBaseColorFactor();
  console.log(m.getName() || "(unnamed)", `base=[${c.map((v) => +v.toFixed(2)).join(",")}]`, "tex:", !!m.getBaseColorTexture());
}
console.log("--- meshes");
for (const mesh of root.listMeshes()) {
  console.log(mesh.getName() || "(unnamed)", mesh.listPrimitives().map((p) => `${p.getMaterial()?.getName() ?? "?"}/${p.getAttribute("POSITION").getCount()}v`).join(" "));
}
