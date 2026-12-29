/**
 * Move the head material's boundary up to the collar, so the join stops reading as torn flesh.
 *
 *   node scripts/stalker-collar.mjs --in public/models/stalker.glb --out /tmp/stalker-collar.glb
 *
 * The head was split out of the body by skin weight, and the weights are not a clean line at the
 * neck: head-weighted triangles ran down to y 1.67 while the suit's own collar rises to y 1.73, so
 * the two surfaces interleave for six centimetres and the pale skin pokes through the black collar
 * as a fringe of spikes, with pale patches over the upper chest and both shoulders.
 *
 * The fix is the boundary and not the face: every head triangle below the collar's top edge goes
 * back to the body material, so the pale surface starts above the collar and the suit reads
 * continuous into the neck. The face, the sockets and the mouth are untouched.
 *
 * The mouth also comes off the red: on a corpse-pale face a dark red mouth reads as lipstick. It
 * moves to a shadow colour, close to the sockets and slightly warmer.
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const IN = arg("--in", "public/models/stalker.glb");
const OUT = arg("--out", "/tmp/stalker-collar.glb");
const FLOOR = Number(arg("--floor", "1.74"));
const MOUTH = [0.030, 0.026, 0.025, 1];

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(IN);
const root = doc.getRoot();
const mesh = root.listMeshes().find((m) => m.getName() === "base.001");
const named = (...names) => mesh.listPrimitives().find((p) => names.includes(p.getMaterial()?.getName()));
const head = named("NF_Stalker_HeadSkin");
const body = named("Human.body.001");
const mouth = named("NF_Stalker_MouthLine");
if (!head || !body) throw new Error("need both head and body primitives");

const pos = head.getAttribute("POSITION").getArray();
const hi = head.getIndices();
const keep = [], moved = [];
for (let t = 0; t < hi.getCount() / 3; t += 1) {
  const a = hi.getScalar(t * 3), b = hi.getScalar(t * 3 + 1), c = hi.getScalar(t * 3 + 2);
  const y = (pos[a * 3 + 1] + pos[b * 3 + 1] + pos[c * 3 + 1]) / 3;
  (y >= FLOOR ? keep : moved).push(a, b, c);
}
if (moved.length === 0) throw new Error("nothing below the floor - wrong input or floor");
const buf = root.listBuffers()[0];
head.setIndices(doc.createAccessor().setType("SCALAR").setArray(new Uint32Array(keep)).setBuffer(buf));
const bi = body.getIndices();
const bodyIdx = new Uint32Array(bi.getCount() + moved.length);
for (let i = 0; i < bi.getCount(); i += 1) bodyIdx[i] = bi.getScalar(i);
bodyIdx.set(moved, bi.getCount());
body.setIndices(doc.createAccessor().setType("SCALAR").setArray(bodyIdx).setBuffer(buf));

if (mouth) mouth.getMaterial().setBaseColorFactor(MOUTH).setRoughnessFactor(0.95).setMetallicFactor(0);

await io.write(OUT, doc);
console.log(JSON.stringify({
  in: IN, out: OUT, floor: FLOOR,
  head: { kept: keep.length / 3, moved: moved.length / 3 },
  body: { now: bodyIdx.length / 3 },
  mouth: mouth ? MOUTH : "absent"
}, null, 1));
