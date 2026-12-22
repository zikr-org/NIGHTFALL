#!/usr/bin/env node
/**
 * bake-skin-frames.test.mjs — proves the bake fixes the fault that shipped.
 *
 * The fixture is the shipped stalker with one of its skinned mesh nodes given a rotation, which
 * is exactly the shape of the Arberry body's fault: the exporter wrote a transform the spec says
 * to ignore, so the mesh is drawn in the node's local space instead of the skeleton's.
 *
 * The test asserts the fault is real before the fix (skinned bounds disagree with authored bounds
 * on a non-zero axis), that the fix clears it on every axis, that the node transform is gone
 * afterwards, and that running the bake twice changes nothing. A test that only checked the last
 * one would pass on a bake that did nothing at all.
 *
 * Run with `npm run test:bake`.
 */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";

const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const work = "/tmp/nightfall-bake-fixture";
const source = path.join(repoRoot, "public/models/stalker.glb");
const fixture = path.join(work, "rotated.glb");
const fixed = path.join(work, "rotated.fixed.glb");
const again = path.join(work, "rotated.fixed.twice.glb");

const io = new NodeIO()
  .registerExtensions([...ALL_EXTENSIONS, EXTMeshoptCompression])
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });

/** The check line skin-bounds prints, parsed, so the test reads the same numbers the build does. */
function bounds(file) {
  const output = execFileSync(process.execPath, [path.join(repoRoot, "scripts/skin-bounds.mjs"), file], {
    encoding: "utf8"
  });
  const parsed = output.match(
    /check  skins (\d+)  restDelta \[([-\d.,]+)\]  worstJointRadius ([-\d.]+)  worstJoint (\S+)  widestClipExtent ([-\d.]+)  restExtent ([-\d.]+)/
  );
  assert.ok(parsed, `no check line for ${file}: ${output}`);
  return {
    skins: Number(parsed[1]),
    deltas: parsed[2].split(",").map(Number),
    jointRadius: Number(parsed[3]),
    joint: parsed[4],
    restExtent: Number(parsed[6])
  };
}

function bake(input, output) {
  return execFileSync(process.execPath, [
    path.join(repoRoot, "scripts/bake-skin-frames.mjs"),
    "--in", input,
    "--out", output
  ], { encoding: "utf8", cwd: repoRoot });
}

async function buildFixture() {
  fs.mkdirSync(work, { recursive: true });
  const doc = await io.read(source);
  const root = doc.getRoot();
  const meshNode = root.listNodes().find((node) => node.getMesh() && node.getSkin());
  assert.ok(meshNode, "the fixture source has no skinned mesh node");
  // A -90 degree X rotation on a wrapper around the mesh node, which is the shape the Arberry
  // body had: an exporter-written transform above the mesh, with the joints beside it rather than
  // under it. Rotating the mesh node itself would only test a node the joints hang off.
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  const holder = meshNode.getParentNode() ?? scene;
  const wrapper = doc.createNode("exporter_wrapper");
  wrapper.setRotation([-Math.SQRT1_2, 0, 0, Math.SQRT1_2]);
  holder.removeChild(meshNode);
  wrapper.addChild(meshNode);
  holder.addChild(wrapper);
  fs.writeFileSync(fixture, Buffer.from(await io.writeBinary(doc)));
  return meshNode.getName();
}

const nodeName = await buildFixture();
console.log(`[test] fixture: ${nodeName} rotated -90 X in ${path.relative(repoRoot, fixture)}`);

const failures = [];
const check = (name, fn) => {
  try { fn(); console.log(`[test] ok   ${name}`); }
  catch (error) { failures.push(`${name}: ${error.message}`); console.error(`[test] FAIL ${name}: ${error.message}`); }
};

const before = bounds(fixture);
console.log(`[test] before: deltas [${before.deltas}] jointRadius ${before.jointRadius} (${before.joint})`);

check("the fixture really is broken", () => {
  assert.ok(before.skins > 0, "fixture has no skin, so the test proves nothing");
  assert.ok(
    Math.max(...before.deltas) > 0.2,
    `the rotated fixture should skin to bounds far from its authored ones, got [${before.deltas}]`
  );
});

const report = bake(fixture, fixed);
const after = bounds(fixed);
console.log(`[test] after: deltas [${after.deltas}] jointRadius ${after.jointRadius} (${after.joint})`);
console.log(report.trim().split("\n").slice(0, 3).join(" "));

check("the bake clears the disagreement on every axis", () => {
  assert.ok(
    Math.max(...after.deltas) <= 0.03,
    `skinned and authored bounds still differ by [${after.deltas}]`
  );
});

check("the bake reports what it baked", () => {
  const summary = JSON.parse(report);
  assert.equal(summary.bakedNodes, 1, `expected one baked node, got ${summary.bakedNodes}`);
  assert.ok(summary.bakedVertices > 0, "no vertices were baked");
});

check("the node transform is gone", async () => {
  const doc = await io.read(fixed);
  const node = doc.getRoot().listNodes().find((candidate) => candidate.getName() === nodeName);
  assert.ok(node, `node ${nodeName} is missing from the baked file`);
  const rotation = node.getRotation();
  assert.ok(
    Math.abs(rotation[3] - 1) < 1e-6 && Math.abs(rotation[0]) < 1e-6 && Math.abs(rotation[1]) < 1e-6 && Math.abs(rotation[2]) < 1e-6,
    `node still carries the rotation [${rotation}]`
  );
});

bake(fixed, again);
const twice = bounds(again);

check("the bake is idempotent", () => {
  assert.deepEqual(twice.deltas, after.deltas, `second bake changed the bounds: [${after.deltas}] -> [${twice.deltas}]`);
  assert.equal(twice.jointRadius.toFixed(3), after.jointRadius.toFixed(3), "second bake moved a vertex");
});

if (failures.length) {
  console.error(`[test] ${failures.length} failure(s)`);
  process.exit(1);
}
console.log("[test] all bake checks passed");
