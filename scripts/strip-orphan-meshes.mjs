#!/usr/bin/env node
/**
 * Remove meshes that no node references, and the accessors only they used.
 *
 * A mesh in the meshes array with no node pointing at it has no transform, no parent and no
 * place in the scene - so every node walk over the file misses it, and every glTF importer
 * still builds an object for it. That is how the warden carried Cube and Cube.001 through
 * five passes and six renders without anyone seeing them.
 *
 * Usage: node scripts/strip-orphan-meshes.mjs IN.glb OUT.glb [IN OUT ...]
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { prune } from "@gltf-transform/functions";

const args = process.argv.slice(2);
if (!args.length || args.length % 2) { console.error("usage: IN.glb OUT.glb [IN OUT ...]"); process.exit(2); }
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
let removed = 0;
for (let i = 0; i < args.length; i += 2) {
  const doc = await io.read(args[i]);
  const root = doc.getRoot();
  const used = new Set(root.listNodes().map((n) => n.getMesh()).filter(Boolean));
  const orphans = root.listMeshes().filter((m) => !used.has(m));
  for (const m of orphans) { console.log(`  strip ${args[i]}: ${m.getName() || "(unnamed)"}`); m.dispose(); removed++; }
  await doc.transform(prune());
  await io.write(args[i + 1], doc);
}
console.log(removed ? `removed ${removed} orphan mesh(es)` : "no orphan meshes");
