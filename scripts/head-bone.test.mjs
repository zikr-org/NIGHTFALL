#!/usr/bin/env node
/**
 * Proves the head-bone guard fails on the defect it exists for.
 *
 * A guard that has never been watched failing is a guard that might only be printing. The six
 * shipped creatures all carry a bone named exactly "head", so running the guard on the repository
 * proves nothing about whether it would stop a sourced model that does not - and a sourced model
 * that does not is the whole reason the guard exists.
 *
 * So this renames the bone in a copy of a real creature, three ways, and requires the guard to
 * refuse each one:
 *
 *   mixamorig:Head  a Mixamo rig, the exact shape the sourcing agent found in all six candidates
 *   Head            a case difference, which an exact compare must not forgive
 *   skull_top       no name containing "head" at all, so the message has to stand on its own
 *
 * and then requires it to pass the six files that ship.
 *
 * Usage: node scripts/head-bone.test.mjs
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

const OUT = "/tmp/nightfall-head-bone-test";
mkdirSync(OUT, { recursive: true });

const guard = (files) => spawnSync(process.execPath, ["scripts/head-bone.mjs", ...files], { encoding: "utf8" });

/** A copy of a shipped creature with its head bone renamed. */
const renamed = async (from, to) => {
  const doc = await io.read("public/models/crawler.glb");
  const head = doc.getRoot().listNodes().find((node) => node.getName() === "head");
  assert.ok(head, "The fixture is built from crawler.glb, which must carry a node named head.");
  head.setName(to);
  const path = `${OUT}/${to.replace(/[^a-z0-9]+/gi, "_")}.glb`;
  writeFileSync(path, await io.writeBinary(doc));
  return path;
};

for (const [name, expected] of [
  ["mixamorig:Head", /mixamorig:Head/],
  ["Head", /\bHead\b/],
  ["skull_top", /No node name contains "head" at all/]
]) {
  const path = await renamed("head", name);
  const result = guard([path]);
  assert.strictEqual(result.status, 1, `The guard accepted a model whose head bone is named ${name}.`);
  assert.match(result.stderr, /no node named exactly "head"/, `The guard failed on ${name} without saying why.`);
  assert.match(result.stderr, expected, `The guard failed on ${name} without naming what it found instead.`);
  assert.match(result.stderr, new RegExp(path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), `The guard did not name the file for ${name}.`);
  console.log(`[test] ok   refuses a head bone named ${name}`);
}

// Two heads is as much a failure as none: the loader takes whichever the walk reaches first, so a
// rig that renamed both the head and its end cap gets eyes on the crown of the skull.
{
  const doc = await io.read("public/models/crawler.glb");
  const head = doc.getRoot().listNodes().find((node) => node.getName() === "head");
  const second = doc.createNode("head");
  head.getParentNode().addChild(second);
  const path = `${OUT}/two_heads.glb`;
  writeFileSync(path, await io.writeBinary(doc));
  const result = guard([path]);
  assert.strictEqual(result.status, 1, "The guard accepted a model with two nodes named head.");
  assert.match(result.stderr, /2 nodes are named exactly "head"/, "The guard refused two heads without saying there were two.");
  console.log("[test] ok   refuses a model with two nodes named head");
}

// A head that exists but is not in the instantiated scene is a head the loader never finds, so a
// name-only check would pass it while the creature ships blind.
{
  const doc = await io.read("public/models/crawler.glb");
  const head = doc.getRoot().listNodes().find((node) => node.getName() === "head");
  doc.createScene("elsewhere").addChild(head);
  const path = `${OUT}/unreachable_head.glb`;
  writeFileSync(path, await io.writeBinary(doc));
  const result = guard([path]);
  assert.strictEqual(result.status, 1, "The guard accepted a head node the loader's walk cannot reach.");
  assert.match(result.stderr, /the depth-first walk from the default scene does not reach it/, "The guard refused an unreachable head without saying why.");
  console.log("[test] ok   refuses a head node outside the instantiated scene");
}

const shipped = ["crawler", "presence", "nurse", "patient", "warden", "stalker"]
  .map((id) => `public/models/${id}.glb`);
const green = guard(shipped);
assert.strictEqual(green.status, 0, `The guard failed a shipped creature:\n${green.stderr}`);
const checked = green.stdout.split("\n").filter((line) => line.startsWith("check "));
assert.strictEqual(checked.length, shipped.length, `The guard checked ${checked.length} of ${shipped.length} creatures.`);
for (const line of checked) assert.match(line, /head=1/, `A shipped creature reported no head bone: ${line}`);
console.log(`[test] ok   passes all ${shipped.length} shipped creatures, and checks every one of them`);

console.log("[test] all head-bone checks passed");
