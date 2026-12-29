/**
 * Put the exposed skin on the head's own material, so the pale thing is pale all the way down.
 *
 *   node scripts/stalker-skin.mjs --in public/models/stalker.glb --out /tmp/stalker-skin.glb
 *
 * The body mesh's chest and neck are painted from a flesh atlas - a mottled texture with red speckles
 * - and the garment leaves them open at the collar. Under a flat pale head that reads as a clean face
 * on a dirty neck with a blood streak, which is a broken model rather than a drained one.
 *
 * This moves every body triangle above the suit's neckline onto the head's material: no geometry, no
 * texture, one material assignment. The result is one continuous pale mass from the crown to the
 * collar, with the black suit around it, and the atlas is simply not sampled there any more - which
 * is also how the red speckle goes away without touching the texture.
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const IN = arg("--in", "public/models/stalker.glb");
const OUT = arg("--out", "/tmp/stalker-skin.glb");
const FLOOR = Number(arg("--floor", "1.42"));

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(IN);
const root = doc.getRoot();
const mesh = root.listMeshes().find((m) => m.getName() === "base.001");
const named = (...names) => mesh.listPrimitives().find((p) => names.includes(p.getMaterial()?.getName()));
const head = named("NF_Stalker_HeadSkin");
const body = named("Human.body.001");
if (!head || !body) throw new Error("need both head and body primitives");

const pos = body.getAttribute("POSITION").getArray();
const bi = body.getIndices();
const keep = [], moved = [];
for (let t = 0; t < bi.getCount() / 3; t += 1) {
  const a = bi.getScalar(t * 3), b = bi.getScalar(t * 3 + 1), c = bi.getScalar(t * 3 + 2);
  const y = (pos[a * 3 + 1] + pos[b * 3 + 1] + pos[c * 3 + 1]) / 3;
  (y >= FLOOR ? moved : keep).push(a, b, c);
}
if (moved.length === 0) throw new Error("nothing above the floor - wrong input or floor");
const buf = root.listBuffers()[0];
body.setIndices(doc.createAccessor().setType("SCALAR").setArray(new Uint32Array(keep)).setBuffer(buf));
const hi = head.getIndices();
const headIdx = new Uint32Array(hi.getCount() + moved.length);
for (let i = 0; i < hi.getCount(); i += 1) headIdx[i] = hi.getScalar(i);
headIdx.set(moved, hi.getCount());
head.setIndices(doc.createAccessor().setType("SCALAR").setArray(headIdx).setBuffer(buf));

await io.write(OUT, doc);
console.log(JSON.stringify({
  in: IN, out: OUT, floor: FLOOR,
  body: { kept: keep.length / 3, moved: moved.length / 3 },
  head: { now: headIdx.length / 3 }
}, null, 1));
