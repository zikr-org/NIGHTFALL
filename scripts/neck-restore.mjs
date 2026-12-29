/**
 * Bring the stalker's neck back toward a human proportion, on the shipped file.
 *
 *   node scripts/neck-restore.mjs --in public/models/stalker.glb --out /tmp/stalker-neck.glb
 *
 * The creature was lengthened with restretch-creature.mjs at Neck 1.55 and head 1.5 - and the neck
 * was the wrong part to stretch. At 1.4 m it reads as three human necks, which is a giraffe rather
 * than a tall thing, and the arms and hands were what made him read as too long in the first place.
 *
 * This cannot be a re-run of that script at a smaller number: the shipped file has already been
 * stretched once and the material splits sit on top of it, so a re-run would compound the stretch.
 * It is the inverse on the current file - 1.22 / 1.55 = 0.787 - applied to the two joints that carry
 * the neck's length, with every clip's translation keys scaled by the same factor, because the clips
 * key translation on every joint and would otherwise put the long neck back on the first frame.
 *
 * Arms and hands are untouched: 1.3 and 1.25 stay.
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const IN = arg("--in", "public/models/stalker.glb");
const OUT = arg("--out", "/tmp/stalker-neck.glb");
const FACTOR = Number(arg("--factor", String(1.22 / 1.55)));
const JOINTS = ["mixamorig:Neck", "head"];

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(IN);
const root = doc.getRoot();
const changed = [];
for (const node of root.listNodes()) {
  if (!JOINTS.includes(node.getName())) continue;
  const t = node.getTranslation();
  node.setTranslation([t[0], t[1] * FACTOR, t[2]]);
  changed.push({ joint: node.getName(), from: +t[1].toFixed(4), to: +(t[1] * FACTOR).toFixed(4) });
}
let keys = 0;
for (const anim of root.listAnimations()) {
  for (const channel of anim.listChannels()) {
    const node = channel.getTargetNode();
    if (!node || channel.getTargetPath() !== "translation") continue;
    if (!JOINTS.includes(node.getName())) continue;
    const sampler = channel.getSampler();
    const output = sampler?.getOutput();
    if (!output) continue;
    const values = output.getArray().slice();
    for (let i = 0; i < values.length; i += 3) values[i + 1] *= FACTOR;
    output.setArray(values);
    keys += values.length / 3;
  }
}
if (changed.length !== JOINTS.length) throw new Error(`expected ${JOINTS.length} joints, changed ${changed.length}`);
await io.write(OUT, doc);
console.log(JSON.stringify({ in: IN, out: OUT, factor: +FACTOR.toFixed(4), joints: changed, translationKeysScaled: keys }, null, 1));
