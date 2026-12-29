import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(process.argv[2] || "public/models/stalker.glb");
const root = doc.getRoot();
const mesh = root.listMeshes().find(m => m.getName() === "base.001");
for (const p of mesh.listPrimitives()) {
  const mat = p.getMaterial();
  const pos = p.getAttribute("POSITION");
  const n = pos.getCount();
  const a = pos.getArray();
  let mn = [1e9,1e9,1e9], mx = [-1e9,-1e9,-1e9];
  for (let i=0;i<n;i++) for (let k=0;k<3;k++){ const v=a[i*3+k]; if(v<mn[k])mn[k]=v; if(v>mx[k])mx[k]=v; }
  console.log(mat?.getName(), "verts", n, "tris", p.getIndices()?.getCount()/3,
    "min", mn.map(v=>v.toFixed(3)).join(","), "max", mx.map(v=>v.toFixed(3)).join(","));
  if (mat?.getName() === "NF_Stalker_HeadSkin") {
    // profile: for y slices, the z extent and x extent
    const H = mx[1]-mn[1];
    for (let s=0;s<10;s++){
      const y0 = mn[1] + H*s/10, y1 = mn[1] + H*(s+1)/10;
      let zmin=1e9,zmax=-1e9,xmax=0,cnt=0;
      for(let i=0;i<n;i++){ const y=a[i*3+1]; if(y<y0||y>=y1) continue; cnt++;
        zmin=Math.min(zmin,a[i*3+2]); zmax=Math.max(zmax,a[i*3+2]); xmax=Math.max(xmax,Math.abs(a[i*3])); }
      console.log(" slice", s, "y", y0.toFixed(3), y1.toFixed(3), "n", cnt,
        "z", zmin.toFixed(3), zmax.toFixed(3), "halfwidth", xmax.toFixed(3));
    }
  }
}
