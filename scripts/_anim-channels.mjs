import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(process.argv[2]);
const root = doc.getRoot();
const names = new Set(["mixamorig:Neck", "head", "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand"]);
for (const anim of root.listAnimations()) {
  const counts = {};
  for (const ch of anim.listChannels()) {
    const node = ch.getTargetNode();
    if (!node || !names.has(node.getName())) continue;
    const path = ch.getTargetPath();
    counts[`${node.getName()}:${path}`] = (counts[`${node.getName()}:${path}`] ?? 0) + 1;
  }
  console.log(anim.getName(), JSON.stringify(counts));
}
console.log("clips:", root.listAnimations().map((a) => a.getName()).join(", "));
