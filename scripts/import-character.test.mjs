#!/usr/bin/env node
/**
 * import-character.test.mjs — proves the importer actually converts a foreign model.
 *
 * The repo's own models already fit the contract, so importing them proves nothing.
 * This builds a file that looks like a real Sketchfab download and then checks what
 * came out the other side:
 *
 *   - Mixamo bone names instead of ours
 *   - centimetre units (a 197 m tall character)
 *   - the face on +Z instead of the game's -Z
 *   - one clip called "Armature|Walk" where the game asks for four
 *   - more triangles than the budget allows
 *
 * Run with `npm run test:import`. Exits non-zero if any expectation fails.
 */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";

import { CANONICAL_BONES, describe, readGlb, resolveClip } from "./import-character.mjs";

const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const work = "/tmp/nightfall-import-fixture";
const source = path.join(repoRoot, "public/models/stalker.glb");
const fixture = path.join(work, "foreign.glb");
const output = path.join(work, "foreign.imported.glb");
const reportPath = path.join(work, "foreign.report.json");

/** Mixamo's names for the same 21 joints. */
const MIXAMO = {
  root: "Armature",
  hips: "mixamorig:Hips",
  spine: "mixamorig:Spine",
  chest: "mixamorig:Spine1",
  neck: "mixamorig:Neck",
  head: "mixamorig:Head",
  jaw: "mixamorig:Jaw",
  clav_l: "mixamorig:LeftShoulder",
  arm_l: "mixamorig:LeftArm",
  fore_l: "mixamorig:LeftForeArm",
  hand_l: "mixamorig:LeftHand",
  clav_r: "mixamorig:RightShoulder",
  arm_r: "mixamorig:RightArm",
  fore_r: "mixamorig:RightForeArm",
  hand_r: "mixamorig:RightHand",
  thigh_l: "mixamorig:LeftUpLeg",
  shin_l: "mixamorig:LeftLeg",
  foot_l: "mixamorig:LeftFoot",
  thigh_r: "mixamorig:RightUpLeg",
  shin_r: "mixamorig:RightLeg",
  foot_r: "mixamorig:RightFoot"
};

async function buildFixture() {
  fs.mkdirSync(work, { recursive: true });
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(source);
  const root = doc.getRoot();

  for (const node of root.listNodes()) {
    const renamed = MIXAMO[node.getName()];
    if (renamed) node.setName(renamed);
  }

  // One clip, named the way an exporter names it.
  for (const animation of root.listAnimations()) {
    if (animation.getName() !== "walk") animation.dispose();
  }
  root.listAnimations()[0]?.setName("Armature|Walk");

  // A downloader's wrapper node: centimetres, and turned to face +Z.
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  const wrapper = doc.createNode("Sketchfab_Scene");
  for (const child of [...scene.listChildren()]) {
    scene.removeChild(child);
    wrapper.addChild(child);
  }
  scene.addChild(wrapper);
  wrapper.setScale([100, 100, 100]);
  wrapper.setRotation([0, 1, 0, 0]);

  fs.writeFileSync(fixture, Buffer.from(await io.writeBinary(doc)));
  return describe(fs.readFileSync(fixture));
}

function run() {
  execFileSync(process.execPath, [
    path.join(repoRoot, "scripts/import-character.mjs"),
    fixture,
    "--id", "stalker",
    "--budget", "6000",
    "--out", output,
    "--report", reportPath
  ], { stdio: "inherit", cwd: repoRoot });
}

async function main() {
  console.log("[test] building a foreign fixture from the shipped stalker");
  const before = await buildFixture();
  console.log(`[test] fixture: ${before.triangles} tris, joints ${before.joints.slice(0, 3).join(",")}..., clips ${before.clips.join(",")}`);
  assert.ok(before.joints.some((joint) => joint.startsWith("mixamorig:")), "fixture should carry Mixamo bone names");
  assert.equal(before.clips.length, 1, "fixture should carry exactly one clip");
  assert.ok(before.triangles > 6000, "fixture must be over the budget for decimation to be exercised");

  console.log("[test] running the importer");
  run();

  const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
  const after = describe(fs.readFileSync(output));

  const failures = [];
  const check = (name, fn) => {
    try { fn(); console.log(`[test] ok   ${name}`); }
    catch (error) { failures.push(`${name}: ${error.message}`); console.error(`[test] FAIL ${name}: ${error.message}`); }
  };

  check("every canonical bone is present", () => {
    const missing = CANONICAL_BONES.filter((bone) => !after.joints.includes(bone));
    assert.deepEqual(missing, [], `missing ${missing.join(",")}`);
  });

  check("no Mixamo name survived", () => {
    assert.ok(!after.joints.some((joint) => joint.startsWith("mixamorig:")), "a source bone name leaked into the output");
  });

  check("triangles are under the budget", () => {
    assert.ok(after.triangles <= 6000, `${after.triangles} > 6000`);
    assert.ok(report.decimation.applied, "report should record that decimation ran");
  });

  check("height is back in metres", () => {
    const height = report.checks.find((c) => c.name === "height matches target");
    assert.ok(height?.ok, height?.detail ?? "no height check in report");
    assert.ok(report.transform.scaleReason.startsWith("units corrected"), `expected unit correction, got ${report.transform.scaleReason}`);
  });

  check("facing is corrected to the game's -Z", () => {
    assert.equal(report.transform.yawDeg, 180, `expected a 180 deg correction, got ${report.transform.yawDeg}`);
  });

  check("one clip became four", () => {
    const resolved = report.clips.resolved;
    for (const state of ["idle", "move", "hunt"]) {
      assert.ok(resolved[state] && !resolved[state].startsWith("MISSING"), `${state} unresolved: ${resolved[state]}`);
    }
    assert.ok(report.clips.derived.length >= 2, "idle and chase should be derived from the single clip");
  });

  check("derived clips say they are derived", () => {
    for (const derived of report.clips.derived) {
      assert.ok(derived.from && derived.factor !== undefined, "a derived clip must record its source and factor");
    }
  });

  check("materials and textures survived", () => {
    assert.equal(after.materials.length, before.materials.length, "material count changed");
    assert.equal(after.textures.length, before.textures.length, "texture count changed");
    assert.ok(after.textures.every((texture) => texture.width), "texture dimensions unreadable after import");
  });

  check("animation samplers carry min/max", () => {
    assert.equal(after.animationInputsWithoutRange, 0, "an animation input accessor has no min/max");
  });

  check("the file is small enough to ship", () => {
    assert.ok(after.bytes < before.bytes * 1.2, `${(after.bytes / 1024).toFixed(0)} kB is bigger than the ${(before.bytes / 1024).toFixed(0)} kB input`);
  });

  check("clip resolution matches clipNames.ts", () => {
    const families = { idle: ["idle", "stand"], move: ["walk", "move"], hunt: ["chase", "run"], scare: ["scare", "attack"] };
    assert.equal(resolveClip(["Armature|Walk"], "walk", families).clip, "Armature|Walk");
    assert.equal(resolveClip(["Chase_01"], "chase", families).via, "partial");
  });

  // The report has to be readable by a person, not just by this test.
  assert.ok(fs.readFileSync(reportPath, "utf8").length > 400, "report is suspiciously empty");

  if (failures.length) {
    console.error(`\n[test] ${failures.length} check(s) failed`);
    process.exitCode = 1;
    return;
  }
  console.log(`\n[test] all checks passed. Output: ${output} (${(after.bytes / 1024).toFixed(0)} kB, ${after.triangles} tris, ${after.clips.join(",")})`);
}

main().catch((error) => {
  console.error(`[test] ${error.stack ?? error.message}`);
  process.exitCode = 1;
});
