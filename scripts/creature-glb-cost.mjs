/**
 * What each startup creature GLB is made of, from the file itself.
 *
 *   node scripts/creature-glb-cost.mjs
 *
 * Reads the GLB container, the JSON chunk and the binary chunk and reports where
 * the bytes go: image payloads with their real decoded dimensions and formats, the
 * vertex and index streams, the skin joint count and the animation set. No browser,
 * no engine, no guesses - this is the file, not a rendering of it.
 */
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const dir = "public/models";
const files = (await readdir(dir)).filter((f) => f.endsWith(".glb")).sort();

function pngSize(b) {
  if (b.length < 24 || b[0] !== 0x89 || b[1] !== 0x50) return null;
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), format: "png" };
}
function jpegSize(b) {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i < b.length - 9) {
    if (b[i] !== 0xff) { i += 1; continue; }
    const marker = b[i + 1];
    const len = b.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7), format: "jpeg" };
    }
    i += 2 + len;
  }
  return null;
}

const rows = [];
for (const file of files) {
  const buf = await readFile(path.join(dir, file));
  const magic = buf.readUInt32LE(0);
  if (magic !== 0x46546c67) { console.log(`${file}: not a GLB`); continue; }
  let at = 12;
  let json = null;
  let bin = null;
  while (at < buf.length) {
    const len = buf.readUInt32LE(at);
    const type = buf.readUInt32LE(at + 4);
    const chunk = buf.subarray(at + 8, at + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(chunk));
    if (type === 0x004e4942) bin = chunk;
    at += 8 + len + ((4 - (len % 4)) % 4);
  }
  const images = (json.images ?? []).map((img, i) => {
    let bytes = 0;
    let dims = null;
    if (img.bufferView !== undefined) {
      const bv = json.bufferViews[img.bufferView];
      const slice = bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength);
      bytes = bv.byteLength;
      dims = img.mimeType === "image/png" ? pngSize(slice) : jpegSize(slice);
    }
    return { i, mime: img.mimeType ?? "?", bytes, dims };
  });
  let vertices = 0;
  let triangles = 0;
  const accessors = json.accessors ?? [];
  for (const mesh of json.meshes ?? []) {
    for (const prim of mesh.primitives) {
      const pos = accessors[prim.attributes.POSITION];
      if (pos) vertices += pos.count;
      if (prim.indices !== undefined) triangles += accessors[prim.indices].count / 3;
    }
  }
  // Where the binary chunk actually goes: attribute streams and indices, skinning data, or
  // animation samplers. The three cost very different things at load time.
  const accBytes = (i) => {
    const a = accessors[i];
    if (!a) return 0;
    const comp = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }[a.componentType] ?? 4;
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type] ?? 1;
    return a.count * comp * n;
  };
  let attrBytes = 0;
  let indexBytes = 0;
  for (const mesh of json.meshes ?? []) {
    for (const prim of mesh.primitives) {
      for (const acc of Object.values(prim.attributes)) attrBytes += accBytes(acc);
      if (prim.indices !== undefined) indexBytes += accBytes(prim.indices);
    }
  }
  let animBytes = 0;
  for (const anim of json.animations ?? []) {
    for (const sampler of anim.samplers) animBytes += accBytes(sampler.input) + accBytes(sampler.output);
  }
  let ibmBytes = 0;
  for (const skin of json.skins ?? []) if (skin.inverseBindMatrices !== undefined) ibmBytes += accBytes(skin.inverseBindMatrices);
  const skins = (json.skins ?? []).map((s) => s.joints.length);
  const anims = (json.animations ?? []).map((a) => a.name ?? "(unnamed)");
  const imageBytes = images.reduce((n, im) => n + im.bytes, 0);
  const ext = json.extensionsRequired ?? [];
  rows.push({
    file, size: buf.length, bin: bin?.length ?? 0, imageBytes, images, vertices,
    triangles: Math.round(triangles), joints: skins, anims: anims.length, animNames: anims, ext,
    attrBytes, indexBytes, animBytes, ibmBytes
  });
}

for (const r of rows) {
  console.log(`\n${r.file}  ${r.size} B  bin ${r.bin} B  images ${r.imageBytes} B (${Math.round(100 * r.imageBytes / r.size)}%)`);
  console.log(`  geometry: ${r.vertices} vertices, ${r.triangles} triangles, ${r.joints.length} skin(s), joints ${r.joints.join("/")}`);
  console.log(`  bytes: attributes ${r.attrBytes}, indices ${r.indexBytes}, skin matrices ${r.ibmBytes}, animation samplers ${r.animBytes}, images ${r.imageBytes}, unaccounted ${r.size - r.attrBytes - r.indexBytes - r.ibmBytes - r.animBytes - r.imageBytes}`);
  console.log(`  animations: ${r.anims}${r.animNames.length ? ` [${r.animNames.join(", ")}]` : ""}`);
  console.log(`  extensions required: ${r.ext.length ? r.ext.join(", ") : "none"}`);
  for (const im of r.images) {
    console.log(`  image ${im.i}: ${im.mime}, ${im.bytes} B, ${im.dims ? `${im.dims.w}x${im.dims.h}` : "dimensions unread"}`);
  }
}
console.log(`\n[glb-cost] ${rows.length} model(s)`);
