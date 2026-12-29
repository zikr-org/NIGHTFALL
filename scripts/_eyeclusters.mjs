import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read("public/models/stalker.glb");
const mesh = doc.getRoot().listMeshes().find(m=>m.getName()==="base.001");
const eyeP = mesh.listPrimitives().find(p=>p.getMaterial()?.getName()==="NF_Stalker_EyePit");
const headP = mesh.listPrimitives().find(p=>p.getMaterial()?.getName()==="NF_Stalker_HeadSkin");
const ea = eyeP.getAttribute("POSITION").getArray(), ei = eyeP.getIndices();
const seen=new Set();
for(let i=0;i<ei.getCount();i++) seen.add(ei.getScalar(i));
const xs=[...seen].map(v=>ea[v*3]);
xs.sort((a,b)=>a-b);
console.log("eye x range", xs[0].toFixed(4), xs[xs.length-1].toFixed(4), "verts", xs.length);
// two clusters by split at median gap
let gapAt=0,gap=-1;
for(let i=1;i<xs.length;i++){ const g=xs[i]-xs[i-1]; if(g>gap){gap=g;gapAt=i;} }
const left=xs.slice(0,gapAt), right=xs.slice(gapAt);
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
console.log("gap", gap.toFixed(4), "left centre x", mean(left).toFixed(4), "n", left.length, "right centre x", mean(right).toFixed(4), "n", right.length);
// head triangles near each centre, forward-facing
const hp=headP.getAttribute("POSITION").getArray(), hn=headP.getAttribute("NORMAL").getArray(), hi=headP.getIndices();
const hc=[mean(left), 1.7762], hc2=[mean(right), 1.7762];
for (const r of [0.008,0.012,0.016,0.020]) {
  let n=0;
  for(let t=0;t<hi.getCount()/3;t++){
    const a=hi.getScalar(t*3),b=hi.getScalar(t*3+1),c=hi.getScalar(t*3+2);
    const cx=(hp[a*3]+hp[b*3]+hp[c*3])/3, cy=(hp[a*3+1]+hp[b*3+1]+hp[c*3+1])/3, cz=(hp[a*3+2]+hp[b*3+2]+hp[c*3+2])/3;
    const nz=(hn[a*3+2]+hn[b*3+2]+hn[c*3+2])/3;
    if(nz<0.25) continue;
    for(const [ex,ey] of [hc,hc2]) if(Math.hypot(cx-ex,cy-ey)<r && cz>0.10){ n++; break; }
  }
  console.log("radius", r, "head tris selected", n);
}
