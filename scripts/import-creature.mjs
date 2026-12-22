#!/usr/bin/env node
/**
 * Turns a sourced creature GLB into a body this game can load, mechanically.
 *
 * Dropping the file into public/models and pointing the roster at it is the only manual act.
 * Everything a hand-rename gets wrong at least once is done here instead, because every failure
 * in this step is invisible at runtime: a creature with no eyes still loads, animates, hunts and
 * scares, and the player never learns it was coming.
 *
 * What it does, in order:
 *
 *   1. Head bone. The loader finds the eyes' anchor with model.findByName("head"), an exact,
 *      case-sensitive compare. No sourced rig is authored with that name - four measured Mixamo
 *      zombies carry "mixamorig:Head", a Mixamo skeleton carries "mixamorig:Head" and
 *      "mixamorig:HeadTop_End", a Tripo spider carries three head-like bones and no single head.
 *      So: if exactly one node is already named "head", leave it alone. If none is, and exactly
 *      one node has a head-like name, rename that one. Anything else is refused with the names it
 *      found, because renaming two gives the eye spheres an ambiguous parent and renaming the
 *      wrong one puts them on the crown of the skull.
 *
 *   2. Origin on the floor. The loader assumes the model's origin is at its feet. If the lowest
 *      vertex is not at y=0, every root node is translated so it is.
 *
 *   3. Measurement, printed and optionally written as JSON: triangles, vertices, height in metres,
 *      clips, joints, bytes. Height is the number targetHeight wants, so it is set deliberately
 *      rather than by luck.
 *
 * It is idempotent: run it on a file it has already normalised and it changes nothing.
 *
 * Usage:
 *   node scripts/import-creature.mjs FILE.glb --out OUT.glb [--report FILE.json]
 *   node scripts/import-creature.mjs FILE.glb --in-place [--report FILE.json]
 *   node scripts/import-creature.mjs FILE.glb --dry-run          (report only, writes nothing)
 *
 * Exit 0 when the file is usable (whether or not it needed changing), 1 when it is refused,
 * 2 on a usage error.
 */

import { writeFileSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";

const io = new NodeIO()
  .registerExtensions([...ALL_EXTENSIONS, EXTMeshoptCompression])
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });

const HEAD = "head";
const FLOOR_EPSILON = 1e-4;

const args = process.argv.slice(2);
const flagValue = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] ?? null : null;
};
const takesValue = new Set(["--out", "--report"]);
const files = args.filter((arg, index) => !arg.startsWith("--") && !takesValue.has(args[index - 1]));

if (files.length !== 1 || (!args.includes("--dry-run") && !args.includes("--in-place") && !flagValue("--out"))) {
  console.error(
    "usage: node scripts/import-creature.mjs FILE.glb --out OUT.glb [--report FILE.json]\n"
    + "       node scripts/import-creature.mjs FILE.glb --in-place [--report FILE.json]\n"
    + "       node scripts/import-creature.mjs FILE.glb --dry-run"
  );
  process.exit(2);
}

const file = files[0];

/** Head-like: the name mentions a head, in any of the ways rigs spell it. */
const looksLikeHead = (name) => /head/i.test(name ?? "");

const doc = await io.read(file);
const root = doc.getRoot();
const nodes = root.listNodes();
const exactHeads = nodes.filter((node) => node.getName() === HEAD);
const headLike = nodes.filter((node) => looksLikeHead(node.getName()) && node.getName() !== HEAD);

let renamed = null;
let refusal = null;

if (exactHeads.length === 1) {
  // Already correct. A leftover "HeadTop_End" is fine: the loader's exact compare ignores it.
  renamed = null;
} else if (exactHeads.length > 1) {
  refusal = `${exactHeads.length} nodes are already named exactly "${HEAD}", so the eyes' parent would be `
    + "decided by file order. Leave one and rename the others away.";
} else if (headLike.length === 1) {
  const candidate = headLike[0];
  renamed = { from: candidate.getName(), to: HEAD };
  candidate.setName(HEAD);
} else if (headLike.length === 0) {
  refusal = "no node name contains \"head\" at all, so there is no bone to rename. Every node: "
    + `${nodes.map((node) => node.getName() || "(unnamed)").join(", ")}.`;
} else {
  refusal = `${headLike.length} head-like bones and none named exactly "${HEAD}": `
    + `${headLike.map((node) => node.getName()).join(", ")}. Renaming more than one gives the eye spheres an `
    + "ambiguous parent and renaming the wrong one puts them on the crown of the skull, so this needs a person "
    + "to say which is the head.";
}

if (refusal) {
  console.error(`REFUSED ${file}: ${refusal}`);
  process.exit(1);
}

// Where the body actually sits.
//
// The floor is measured from the vertices, under each mesh node's full world transform, because a
// stored accessor bound is a claim about the data and this needs the data. Shifting a root node is
// then visible to the next run, which is what makes the step idempotent.
//
// The one case this does not model is a skinned mesh whose own node carries a transform: the
// renderer ignores it, so the body is not where this says. Such a rig has to be baked first (the
// survivor's importer does that) and skin-bounds.mjs fails the build if one gets through unbaked.
const identity = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const multiply = (a, b) => {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c += 1) for (let r = 0; r < 4; r += 1) {
    let sum = 0;
    for (let k = 0; k < 4; k += 1) sum += a[k * 4 + r] * b[c * 4 + k];
    out[c * 4 + r] = sum;
  }
  return out;
};
const applyMatrix = (m, v) => [
  m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12],
  m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13],
  m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]
];
const worldOf = (node) => (node ? multiply(node.getMatrix(), worldOf(node.getParentNode())) : identity());

let minY = Infinity;
let maxY = -Infinity;
let triangles = 0;
let vertices = 0;
const skinnedMeshes = new Set(root.listSkins().flatMap((skin) => skin.listJoints().map((joint) => joint)));
for (const node of root.listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  // The whole chain, including this node. A skinned mesh node's own transform is ignored by the
  // renderer, so a rig whose mesh node carries one has to be baked before it arrives here - the
  // survivor's importer does that, and skin-bounds.mjs fails the build if one gets through.
  const transform = worldOf(node);
  for (const primitive of mesh.listPrimitives()) {
    const position = primitive.getAttribute("POSITION");
    if (position) {
      vertices += position.getCount();
      // Measured from the vertices rather than from the accessor's stored min/max, because a stored
      // bound is a claim about the data and this needs the data.
      const scratch = [0, 0, 0];
      for (let i = 0; i < position.getCount(); i += 1) {
        const point = applyMatrix(transform, position.getElement(i, scratch));
        if (point[1] < minY) minY = point[1];
        if (point[1] > maxY) maxY = point[1];
      }
    }
    const indices = primitive.getIndices();
    if (indices) triangles += indices.getCount() / 3;
  }
}
void skinnedMeshes;

if (!Number.isFinite(minY) || !Number.isFinite(maxY)) {
  console.error(`REFUSED ${file}: the file carries no POSITION bounds, so its floor and height are unknown.`);
  process.exit(1);
}

const scene = root.getDefaultScene() ?? root.listScenes()[0] ?? null;
const roots = scene ? scene.listChildren() : root.listNodes().filter((node) => !node.getParentNode());
const shift = Math.abs(minY) > FLOOR_EPSILON ? -minY : 0;
if (shift !== 0) {
  for (const node of roots) {
    const [x, y, z] = node.getTranslation();
    node.setTranslation([x, y + shift, z]);
  }
}

const summary = {
  file,
  head: renamed ? `renamed ${renamed.from} -> ${HEAD}` : "already head",
  floorShift: Number(shift.toFixed(4)),
  height: Number((maxY - minY).toFixed(3)),
  triangles,
  vertices,
  clips: root.listAnimations().map((animation) => animation.getName()),
  joints: root.listSkins().reduce((count, skin) => count + skin.listJoints().length, 0),
  scenes: root.listScenes().length
};

console.log(
  `import  ${file}  head=${renamed ? `${renamed.from}->${HEAD}` : HEAD}  floorShift=${summary.floorShift}  `
  + `height=${summary.height}  tris=${triangles}  verts=${vertices}  clips=${summary.clips.length}  joints=${summary.joints}`
);

if (args.includes("--dry-run")) {
  if (flagValue("--report")) writeFileSync(flagValue("--report"), `${JSON.stringify(summary, null, 2)}\n`);
  console.log("dry run: nothing written");
} else {
  const out = args.includes("--in-place") ? file : flagValue("--out");
  const bytes = await io.writeBinary(doc);
  writeFileSync(out, bytes);
  summary.bytes = bytes.byteLength;
  if (flagValue("--report")) writeFileSync(flagValue("--report"), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(`wrote  ${out}  ${bytes.byteLength} bytes`);
}

// A last look at what was written, in the terms the loader uses, so a silent no-op cannot pass.
const written = args.includes("--dry-run")
  ? doc
  : await io.read(args.includes("--in-place") ? file : flagValue("--out"));
const writtenHeads = written.getRoot().listNodes().filter((node) => node.getName() === HEAD).length;
if (writtenHeads !== 1) {
  console.error(`FAILED ${file}: after import the file carries ${writtenHeads} nodes named "${HEAD}", not one.`);
  process.exit(1);
}
