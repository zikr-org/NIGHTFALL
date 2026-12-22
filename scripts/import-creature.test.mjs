#!/usr/bin/env node
/**
 * Proves the creature import step does the right thing on the rigs it will actually meet.
 *
 * The six creatures already in the repository are the control: the step must not want to rename
 * anything in them. If it does, the step is wrong, not the models.
 *
 * The rest are the shapes the sourcing agent measured in real sourced files, built here by
 * editing copies of a shipped creature:
 *
 *   mixamorig:Head                          one head-like candidate, no exact head -> renamed
 *   mixamorig:Head + mixamorig:HeadTop_End  two candidates -> refused, both named
 *   skull_top                               no head-like name -> refused
 *   two nodes named exactly head            ambiguous -> refused
 *   the whole body 0.4 m below the floor    moved to the floor, height unchanged
 *
 * and the output of a successful import has to pass scripts/head-bone.mjs, because "renamed" and
 * "the loader now finds it" are different claims.
 *
 * Usage: node scripts/import-creature.test.mjs
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";

const io = new NodeIO()
  .registerExtensions([...ALL_EXTENSIONS, EXTMeshoptCompression])
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });

const OUT = "/tmp/nightfall-import-creature-test";
mkdirSync(OUT, { recursive: true });

const run = (...args) => spawnSync(process.execPath, ["scripts/import-creature.mjs", ...args], { encoding: "utf8" });
const guard = (...files) => spawnSync(process.execPath, ["scripts/head-bone.mjs", ...files], { encoding: "utf8" });

const write = async (doc, name) => {
  const path = `${OUT}/${name}`;
  writeFileSync(path, await io.writeBinary(doc));
  return path;
};

// The control: nothing in the six shipped creatures needs renaming.
const shipped = ["crawler", "presence", "nurse", "patient", "warden", "stalker"];
for (const id of shipped) {
  const result = run(`public/models/${id}.glb`, "--dry-run");
  assert.strictEqual(result.status, 0, `The import step refused a shipped creature: ${id}\n${result.stderr}`);
  assert.match(result.stdout, /head=head /, `The import step wants to rename something in ${id}, so the step is wrong: ${result.stdout}`);
  assert.match(result.stdout, /tris=\d+/, `The import step did not measure ${id}.`);
}
console.log(`[test] ok   the ${shipped.length} shipped creatures need no rename and are measured`);

// One head-like candidate, no exact head: the Mixamo case, and the one this exists for.
{
  const doc = await io.read("public/models/crawler.glb");
  doc.getRoot().listNodes().find((node) => node.getName() === "head").setName("mixamorig:Head");
  const input = await write(doc, "mixamo.glb");
  const output = `${OUT}/mixamo.imported.glb`;

  const result = run(input, "--out", output);
  assert.strictEqual(result.status, 0, `The import step refused a one-candidate Mixamo rig:\n${result.stderr}`);
  assert.match(result.stdout, /head=mixamorig:Head->head/, `The import step did not report the rename: ${result.stdout}`);

  const check = guard(output);
  assert.strictEqual(check.status, 0, `The imported file still fails the head-bone guard:\n${check.stderr}`);
  assert.match(check.stdout, /head=1 {2}attach=head/, `The imported file does not expose head to the loader: ${check.stdout}`);

  const again = run(output, "--dry-run");
  assert.strictEqual(again.status, 0, `The import step refused its own output:\n${again.stderr}`);
  assert.match(again.stdout, /head=head {2}floorShift=0/, `The import step is not idempotent: ${again.stdout}`);
  console.log("[test] ok   renames one Mixamo candidate, the loader finds it, and a second run changes nothing");
}

// Two candidates is as much a failure as none.
{
  const doc = await io.read("public/models/crawler.glb");
  const nodes = doc.getRoot().listNodes();
  nodes.find((node) => node.getName() === "head").setName("mixamorig:Head");
  nodes.find((node) => node.getName() === "neck").setName("mixamorig:HeadTop_End");
  const input = await write(doc, "two_candidates.glb");
  const result = run(input, "--out", `${OUT}/two_candidates.imported.glb`);
  assert.strictEqual(result.status, 1, "The import step accepted a rig with two head-like bones.");
  assert.match(result.stderr, /2 head-like bones/, `The refusal did not say how many it found: ${result.stderr}`);
  assert.match(result.stderr, /mixamorig:HeadTop_End/, `The refusal did not name the candidates: ${result.stderr}`);
  console.log("[test] ok   refuses a rig with two head-like bones and names both");
}

// Nothing head-like at all.
{
  const doc = await io.read("public/models/crawler.glb");
  doc.getRoot().listNodes().find((node) => node.getName() === "head").setName("skull_top");
  const input = await write(doc, "no_head.glb");
  const result = run(input, "--out", `${OUT}/no_head.imported.glb`);
  assert.strictEqual(result.status, 1, "The import step accepted a rig with no head-like bone.");
  assert.match(result.stderr, /no node name contains "head" at all/, `The refusal did not say what was missing: ${result.stderr}`);
  console.log("[test] ok   refuses a rig with no head-like bone");
}

// Two nodes already named exactly head: renaming is not the fix, a person is.
{
  const doc = await io.read("public/models/crawler.glb");
  const nodes = doc.getRoot().listNodes();
  const second = doc.createNode("head");
  nodes.find((node) => node.getName() === "head").getParentNode().addChild(second);
  const input = await write(doc, "two_exact_heads.glb");
  const result = run(input, "--out", `${OUT}/two_exact_heads.imported.glb`);
  assert.strictEqual(result.status, 1, "The import step accepted two nodes named exactly head.");
  assert.match(result.stderr, /2 nodes are already named exactly "head"/, `The refusal did not say why: ${result.stderr}`);
  console.log("[test] ok   refuses a rig that already has two nodes named head");
}

// A body authored below the floor is moved onto it, and its height does not change.
//
// The fixture moves the vertices, not a node: a skinned mesh is placed by its joints and its own
// node transform is ignored, so moving the node would be a test of something the runtime does not
// do. Sinking the geometry is what a rig authored below the origin actually looks like.
{
  const doc = await io.read("public/models/nurse.glb");
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      const position = primitive.getAttribute("POSITION");
      if (!position) continue;
      for (let i = 0; i < position.getCount(); i += 1) {
        const [x, y, z] = position.getElement(i, []);
        position.setElement(i, [x, y - 0.4, z]);
      }
    }
  }
  const input = await write(doc, "sunken.glb");
  const output = `${OUT}/sunken.imported.glb`;
  const result = run(input, "--out", output);
  assert.strictEqual(result.status, 0, `The import step refused a body below the floor:\n${result.stderr}`);
  assert.match(result.stdout, /floorShift=0\.4/, `The import step did not report the floor shift: ${result.stdout}`);
  assert.match(result.stdout, /height=1\.894/, `The floor shift changed the height: ${result.stdout}`);

  const again = run(output, "--dry-run");
  assert.match(again.stdout, /floorShift=0 /, `The body is still not on the floor after import: ${again.stdout}`);
  console.log("[test] ok   moves a body below the floor onto it, height unchanged, and stays put on a second run");
}

console.log("[test] all creature import checks passed");
