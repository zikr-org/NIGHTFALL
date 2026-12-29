/**
 * Make a shipped creature longer than a man, without regenerating it.
 *
 *   node scripts/restretch-creature.mjs --in public/models/stalker.glb --out /tmp/stalker.glb
 *
 * The generator in this repo does not reproduce the shipped models (it builds a 13,094-triangle
 * stalker; the tree holds a 1,067,088-byte MakeHuman body), so a proportion change cannot come
 * from regenerating. This edits the shipped file instead, and the diff in the asset is then exactly
 * the change: the same meshes, the same triangles, the same materials, the same clips, with the
 * neck and the arms lengthened.
 *
 * A skinned limb is not geometry you can move: the vertices follow the bones, so a longer bone
 * stretches the mesh between its joints. That is the effect wanted here - the elbow and the knee
 * stretch, and the outline is wrong in the way a person's outline never is.
 *
 * Every clip in this file keys translation, rotation and scale on every joint, so editing the node
 * translations alone would be overwritten by the animation on the first frame. The translation
 * keys are scaled by the same ratio, which is what keeps the longer bone in place while it moves.
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const IN = arg("--in", "public/models/stalker.glb");
const OUT = arg("--out", "/tmp/stalker-longer.glb");

/** Per joint, how much longer it gets. y is the bone's own axis on this rig. */
const STRETCH = {
  "mixamorig:Neck": 1.55,
  head: 1.5,
  "mixamorig:LeftArm": 1.3,
  "mixamorig:RightArm": 1.3,
  "mixamorig:LeftForeArm": 1.3,
  "mixamorig:RightForeArm": 1.3,
  "mixamorig:LeftHand": 1.25,
  "mixamorig:RightHand": 1.25
};

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(IN);
const root = doc.getRoot();
const changed = [];
for (const node of root.listNodes()) {
  const ratio = STRETCH[node.getName()];
  if (!ratio) continue;
  const t = node.getTranslation();
  node.setTranslation([t[0], t[1] * ratio, t[2]]);
  changed.push({ joint: node.getName(), from: +t[1].toFixed(3), to: +(t[1] * ratio).toFixed(3) });
}
let keys = 0;
for (const anim of root.listAnimations()) {
  for (const channel of anim.listChannels()) {
    const node = channel.getTargetNode();
    if (!node || channel.getTargetPath() !== "translation") continue;
    const ratio = STRETCH[node.getName()];
    if (!ratio) continue;
    const sampler = channel.getSampler();
    const output = sampler.getOutput();
    const values = output.getArray().slice();
    for (let i = 1; i < values.length; i += 3) values[i] *= ratio;
    output.setArray(values);
    keys += 1;
  }
}
const primitives = root.listMeshes().flatMap((m) => m.listPrimitives());
const tris = primitives.reduce((n, p) => n + (p.getIndices()?.getCount() ?? p.getAttribute("POSITION").getCount()) / 3, 0);
await io.write(OUT, doc);
console.log(JSON.stringify({ in: IN, out: OUT, joints: changed, channelsScaled: keys, triangles: Math.round(tris) }, null, 1));
