#!/usr/bin/env node
/**
 * Objects in a creature GLB that nothing put there.
 *
 * The warden shipped with an 8-vertex Cube at z -1.00..1.00 and a 42-vertex Icosphere of
 * radius ~1 m, both unparented, both with no material, in every copy of the file. Neither
 * casts a shadow you notice in a render and neither has a name that means anything, so they
 * survived five passes over that model. An object nobody put there and nobody can see is the
 * thing that turns up at a creature's feet on a phone six weeks later.
 *
 * So this fails a file, per mesh, on three conditions:
 *   - a mesh with no material at all: it has no intended surface, so it is not part of the design;
 *   - a mesh with no skin and no material: nothing binds it and nothing shades it;
 *   - a mesh still carrying a default modelling name (Cube, Icosphere, Sphere, Cylinder, ...),
 *     which is the signature of a primitive that was left in the scene rather than authored.
 *
 * A mesh with no skin is legitimate: a mesh added to a skinned rig must be a ROOT node with an
 * identity transform, so it carries no skin and that is correct. It must still have a material
 * and a real name.
 *
 * Usage: node scripts/creature-objects.mjs FILE.glb [FILE.glb ...]
 * Exit 1 on any fault.
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
// The live files are meshopt-compressed, and without the decoder registered the reader throws on the
// first one rather than failing a mesh. meshoptimizer is already a dependency; it just has to be
// handed to the IO. Without this line the gate cannot run at all, which is worse than it failing.
import { MeshoptDecoder } from "meshoptimizer";

const DEFAULT_NAMES = /^(Cube|Icosphere|Sphere|Cylinder|Plane|Cone|Torus|Suzanne|Mesh|Object|Empty)(\.\d+)?$/;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
let faults = 0;
for (const file of process.argv.slice(2)) {
  const doc = await io.read(file);
  const root = doc.getRoot();
  const nodes = root.listNodes();
  const parents = new Map();
  for (const n of nodes) for (const c of n.listChildren()) parents.set(c, n);
  let meshes = 0;
  const rows = [];
  for (const n of nodes) {
    const mesh = n.getMesh();
    if (!mesh) continue;
    meshes++;
    const mats = new Set();
    let prims = 0;
    for (const p of mesh.listPrimitives()) { prims++; const m = p.getMaterial(); if (m) mats.add(m); }
    const hasSkin = !!n.getSkin();
    const name = n.getName() || "(unnamed)";
    const why = [];
    if (mats.size === 0) why.push("no material");
    if (!hasSkin && mats.size === 0) why.push("no skin and no material");
    if (DEFAULT_NAMES.test(name)) why.push("default primitive name");
    if (prims === 0) why.push("no primitives");
    if (why.length) faults++;
    rows.push(`  ${why.length ? "FAULT" : "ok   "} ${name.padEnd(30)} v=${String(mesh.listPrimitives().reduce((a,p)=>a+(p.getAttribute("POSITION")?.getCount()??0),0)).padStart(6)} mats=${mats.size} skin=${hasSkin ? "y" : "n"} root=${parents.has(n) ? "n" : "y"}${why.length ? "  <- " + why.join(", ") : ""}`);
  }
  // A mesh in the meshes array that no node references has no transform, no parent and no
  // place in the scene graph, so a node walk cannot see it - but a glTF importer will still
  // build an object for it, and it renders. That is how a 42-vertex Icosphere of radius 1 m
  // sat in six creatures and was found only by importing them into Blender.
  const used = new Set(nodes.map((n) => n.getMesh()).filter(Boolean));
  for (const m of root.listMeshes()) {
    if (used.has(m)) continue;
    faults++;
    rows.push(`  FAULT ${(m.getName() || "(unnamed)").padEnd(30)} ORPHAN MESH: in the meshes array, referenced by no node`);
  }
  console.log(`${file}: ${meshes} meshes`);
  for (const r of rows) console.log(r);
}
console.log(faults ? `\nFAIL: ${faults} fault(s)` : "\nclean: no stray objects");
process.exit(faults ? 1 : 0);
