import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(process.argv[2] || "public/models/stalker.glb");
const root = doc.getRoot();
const mesh = root.listMeshes().find(m => m.getName() === "base.001");
for (const p of mesh.listPrimitives()) {
  const mat = p.getMaterial();
  const pos = p.getAttribute("POSITION");
  const idx = p.getIndices();
  const a = pos.getArray();
  const seen = new Set();
  const n = idx.getCount();
  let mn=[1e9,1e9,1e9], mx=[-1e9,-1e9,-1e9];
  for (let i=0;i<n;i++){ const v=idx.getScalar(i); if(seen.has(v))continue; seen.add(v);
    for(let k=0;k<3;k++){const x=a[v*3+k]; if(x<mn[k])mn[k]=x; if(x>mx[k])mx[k]=x;} }
  const base = mat?.getBaseColorFactor();
  console.log(mat?.getName(), "tris", n/3,
    "bbox", mn.map(v=>v.toFixed(3)).join(","), "->", mx.map(v=>v.toFixed(3)).join(","),
    "base", base ? base.map(v=>v.toFixed(2)).join(",") : "none",
    "tex", mat?.getBaseColorTexture() ? "yes" : "no",
    "rough", mat?.getRoughnessFactor(), "metal", mat?.getMetallicFactor(),
    "alphaMode", mat?.getAlphaMode(), "doubleSided", mat?.getDoubleSided());
}
