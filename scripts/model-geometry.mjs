/** Faces and triangles per creature, read off the shipped GLB rather than asserted from the source.
 *  The gown tube was 76 triangles on a garment and no entity or mesh count could ever have shown it;
 *  this line can. Usage: node scripts/model-geometry.mjs [--dir public/models] [--verbose patient] */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
};
const dir = path.resolve(arg("dir", "public/models"));
const verbose = arg("verbose", "");

const readGlb = (file) => {
  const buf = readFileSync(file);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error(`${file}: not a GLB`);
  let off = 12;
  let json = null;
  while (off < buf.length) {
    const len = buf.readUInt32LE(off);
    const type = buf.readUInt32LE(off + 4);
    if (type === 0x4e4f534a) json = JSON.parse(buf.subarray(off + 8, off + 8 + len).toString("utf8"));
    off += 8 + len + ((4 - (len % 4)) % 4);
  }
  if (!json) throw new Error(`${file}: no JSON chunk`);
  return json;
};

const count = (gltf, index) => {
  if (index === undefined) return 0;
  return gltf.accessors?.[index]?.count ?? 0;
};

const measure = (gltf) => {
  const meshes = [];
  let verts = 0;
  let tris = 0;
  let prims = 0;
  for (const mesh of gltf.meshes ?? []) {
    let mTris = 0;
    let mVerts = 0;
    for (const prim of mesh.primitives ?? []) {
      prims += 1;
      const mode = prim.mode ?? 4;
      const n = prim.indices !== undefined ? count(gltf, prim.indices) : count(gltf, prim.attributes?.POSITION);
      const t = mode === 4 ? Math.floor(n / 3) : 0;
      mTris += t;
      mVerts += count(gltf, prim.attributes?.POSITION);
    }
    verts += mVerts;
    tris += mTris;
    meshes.push({ name: mesh.name ?? "(unnamed)", tris: mTris, verts: mVerts });
  }
  return { meshes: meshes.length, prims, verts, tris, perMesh: meshes };
};

const files = readdirSync(dir).filter((f) => f.endsWith(".glb")).sort();
let bad = 0;
const rows = [];
for (const f of files) {
  const file = path.join(dir, f);
  try {
    const m = measure(readGlb(file));
    rows.push({ file: f, ...m });
  } catch (e) {
    bad += 1;
    console.error(`[geometry] FAIL ${f}: ${e.message}`);
  }
}
const w = (s, n) => String(s).padEnd(n);
console.log(`[geometry] ${path.relative(process.cwd(), dir)}: ${rows.length} GLB(s), ${bad} unreadable`);
console.log(`[geometry] ${w("model", 26)}${w("meshes", 8)}${w("prims", 7)}${w("verts", 9)}tris`);
for (const r of rows) {
  console.log(`[geometry] ${w(r.file, 26)}${w(r.meshes, 8)}${w(r.prims, 7)}${w(r.verts, 9)}${r.tris}`);
  if (verbose && r.file.includes(verbose)) {
    for (const m of r.perMesh.sort((a, b) => b.tris - a.tris)) {
      console.log(`[geometry]     ${w(m.name, 30)}${w(m.tris, 8)}${m.verts} verts`);
    }
  }
}
process.exit(bad === 0 ? 0 : 1);
