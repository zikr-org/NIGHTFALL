import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { writeFileSync } from "node:fs";
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read("public/models/stalker.glb");
const mesh = doc.getRoot().listMeshes().find(m=>m.getName()==="base.001");
const body = mesh.listPrimitives().find(p=>p.getMaterial()?.getName()==="Human.body.001");
const tex = body.getMaterial().getBaseColorTexture();
if(!tex) throw new Error("no base colour texture");
const img = tex.getImage();
writeFileSync("/tmp/bodytex.png", img);
// dump the body primitive's UVs + positions + indices for the sampler
const pos = body.getAttribute("POSITION").getArray();
const uv = body.getAttribute("TEXCOORD_0").getArray();
const idx = body.getIndices();
const tris=[];
for(let t=0;t<idx.getCount()/3;t++){
  const a=idx.getScalar(t*3),b=idx.getScalar(t*3+1),c=idx.getScalar(t*3+2);
  tris.push({a,b,c,
    u:(uv[a*2]+uv[b*2]+uv[c*2])/3, v:(uv[a*2+1]+uv[b*2+1]+uv[c*2+1])/3,
    y:(pos[a*3+1]+pos[b*3+1]+pos[c*3+1])/3});
}
writeFileSync("/tmp/bodytris.json", JSON.stringify({count:tris.length, tris}));
console.log("texture bytes", img.byteLength, "tris", tris.length);
