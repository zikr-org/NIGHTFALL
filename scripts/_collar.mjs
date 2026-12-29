// Where does the head material actually end? Histogram of head-primitive triangle centroids in Y,
// and the same for the body primitive near the neck, so the boundary can be moved on evidence.
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(process.argv[2] || "public/models/stalker.glb");
const mesh = doc.getRoot().listMeshes().find(m=>m.getName()==="base.001");
for (const name of ["NF_Stalker_HeadSkin","Human.body.001"]) {
  const p = mesh.listPrimitives().find(q=>q.getMaterial()?.getName()===name);
  if(!p) continue;
  const pos=p.getAttribute("POSITION").getArray(), idx=p.getIndices();
  const buckets = new Map();
  let below=0;
  for(let t=0;t<idx.getCount()/3;t++){
    const a=idx.getScalar(t*3),b=idx.getScalar(t*3+1),c=idx.getScalar(t*3+2);
    const y=(pos[a*3+1]+pos[b*3+1]+pos[c*3+1])/3;
    const k=(Math.floor(y*100)/100).toFixed(2);
    buckets.set(k,(buckets.get(k)||0)+1);
  }
  console.log("==",name,"tris",idx.getCount()/3);
  [...buckets.entries()].sort((x,y)=>x[0]-y[0]).forEach(([k,v])=>{ if (Number(k)>=1.60 && Number(k)<=1.85) console.log("  y",k,v); });
}
