#!/usr/bin/env node
/**
 * Proves the retarget harness on rigs that are not ours.
 *
 * The fixtures are the same skinned body re-rigged three ways: Biped names, Mixamo names
 * in an A-pose with no toe joints and longer legs, and no names at all in centimetres.
 * A harness that passes all three does not depend on what a rig is called, how it is
 * posed, what units it is in, or whether it has toes.
 *
 * Run: node scripts/retarget-clips.test.mjs
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { buildRig, inferMap, measure, meshBounds } from "./retarget-clips.mjs";

const BODY = "/downloads/nf_survivor_quaternius_male_webp-2dca9de3.glb";
const LIBRARY = "/downloads/UAL1_Standard-fb19ae77.glb";
const CLIP = "Walk_Loop";

const checks = [];
const check = (name, pass, detail) => {
  checks.push({ name, pass, detail });
  process.stdout.write(`${pass ? "ok  " : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}\n`);
};

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nf-retarget-"));

async function rigOf(file) {
  const doc = await io.read(file);
  const root = doc.getRoot();
  const rig = buildRig(doc, root);
  const bounds = meshBounds(root);
  const map = inferMap(rig, {});
  return { rig, bounds, map, measured: measure(rig, bounds, map) };
}

// --- 1. the clip library's own rig reads correctly from position alone -------
{
  const { rig, map } = await rigOf(LIBRARY);
  const wrong = Object.entries(map.slots).filter(([slot, index]) => rig.joints[index].getName() !== slot);
  check("inference names all 23 slots on the library rig from geometry", wrong.length === 0,
    `${Object.keys(map.slots).length} slots, ${wrong.length} wrong`);
  check("inference reports no missing slot", map.unmapped.length === 0, map.unmapped.join(",") || "none");
}

// --- 2. build the three fixtures --------------------------------------------
const fixtureDir = path.join(tmp, "fixtures");
execFileSync("node", ["scripts/retarget-fixtures.mjs", "--body", BODY, "--out", fixtureDir], { stdio: "pipe" });

const expected = {
  biped: { hip: 0.949, pose: "T-pose", joints: 65, toes: 2 },
  mixamo: { hip: 1.029, pose: "A-pose", joints: 61, toes: 0 },
  cm: { hip: 0.949, pose: "T-pose", joints: 65, toes: 2 }
};

for (const [variant, want] of Object.entries(expected)) {
  const file = path.join(fixtureDir, `fixture-${variant}.glb`);
  const { map, measured } = await rigOf(file);

  check(`${variant}: all 23 slots inferred without using names`, map.unmapped.length === 0,
    map.unmapped.join(",") || "none");
  check(`${variant}: hip height ${want.hip} m after unit correction`,
    Math.abs(measured.hipHeightM - want.hip) < 0.002, `${measured.hipHeightM}`);
  check(`${variant}: rest pose reads as ${want.pose}`, measured.restPose === want.pose,
    `${measured.restPose} at ${measured.armDropDeg} deg`);
  check(`${variant}: ${want.joints} joints`, measured.joints === want.joints, `${measured.joints}`);
  check(`${variant}: ${want.toes} toe joints`, measured.toeJoints === want.toes, `${measured.toeJoints}`);
}

// --- 3. retarget each fixture and read the result back ----------------------
const reports = {};
for (const variant of Object.keys(expected)) {
  const body = path.join(fixtureDir, `fixture-${variant}.glb`);
  const out = path.join(tmp, `out-${variant}.glb`);
  const report = path.join(tmp, `report-${variant}.json`);
  let failed = null;
  try {
    execFileSync("node", ["scripts/retarget-clips.mjs", "--body", body, "--library", LIBRARY,
      "--clips", CLIP, "--out", out, "--report", report], { stdio: "pipe" });
  } catch (error) {
    failed = error.stderr?.toString().slice(0, 300) ?? error.message;
  }
  check(`${variant}: retarget runs`, failed === null, failed ?? "");
  if (failed) continue;

  const json = JSON.parse(fs.readFileSync(report, "utf8"));
  reports[variant] = json;

  const clip = json.clips[0];
  const wantedSlots = variant === "mixamo" ? 21 : 23; // a rig with no toe joint cannot drive one
  check(`${variant}: every slot the rig has drives a channel`, clip.drivenSlots === wantedSlots,
    `${clip.drivenSlots} of ${wantedSlots}`);
  check(`${variant}: channels carry a sampler and an output`, json.verified.everyChannelHasSampler === true,
    `${json.verified.channels} channels`);
  check(`${variant}: output keeps the rig's joint count`, json.verified.joints === expected[variant].joints,
    `${json.verified.joints}`);
  check(`${variant}: every bone points exactly where the source points it`,
    clip.boneDirectionErrorDeg.max < 0.01, `${clip.boneDirectionErrorDeg.mean} deg mean, ${clip.boneDirectionErrorDeg.max} max`);
  check(`${variant}: hands and feet land within 10% of hip height of the source`,
    clip.endEffectorError.mean < 0.1, `${clip.endEffectorError.mean}`);

  // Feet on the floor: read the written file and sample it.
  const verify = execFileSync("node", ["scripts/verify-retarget.mjs", "--file", out], { encoding: "utf8" });
  const sampled = JSON.parse(verify);
  const restFoot = sampled.restFootM;
  const minFoot = sampled.clips[0].footY.l.min;
  check(`${variant}: the stance foot stays on the floor`, Math.abs(minFoot - restFoot) < 0.01,
    `lowest ${minFoot} m against rest ${restFoot} m`);
  check(`${variant}: the walk travels a stride`, sampled.clips[0].strideM > 0.3, `${sampled.clips[0].strideM} m`);
}

// --- 3b. the rest-pose correction earns its default ------------------------
for (const variant of Object.keys(expected)) {
  const body = path.join(fixtureDir, `fixture-${variant}.glb`);
  const off = path.join(tmp, `off-${variant}.json`);
  execFileSync("node", ["scripts/retarget-clips.mjs", "--body", body, "--library", LIBRARY,
    "--clips", CLIP, "--rest-correction", "0", "--dry-run", "--report", off], { stdio: "pipe" });
  const without = JSON.parse(fs.readFileSync(off, "utf8")).clips[0];
  const withCorrection = reports[variant].clips[0];
  check(`${variant}: turning the correction off is measurably worse or equal`,
    without.boneDirectionErrorDeg.mean >= withCorrection.boneDirectionErrorDeg.mean,
    `${without.boneDirectionErrorDeg.mean} deg without, ${withCorrection.boneDirectionErrorDeg.mean} with`);
}

// --- 4. the toe degradation is explicit, not silent -------------------------
{
  const mixamo = reports.mixamo?.clips[0];
  const biped = reports.biped?.clips[0];
  check("a rig without toes still retargets", Boolean(mixamo), mixamo ? "ok" : "missing");
  check("the missing toe is reported rather than dropped quietly",
    Boolean(mixamo?.droppedBones?.includes("ball_l") && mixamo?.droppedBones?.includes("ball_r")),
    mixamo ? mixamo.droppedBones.filter((b) => b.startsWith("ball")).join(",") || "not reported" : "");
  check("a rig with toes keeps them",
    !biped?.droppedBones?.includes("ball_l"), biped ? `${biped.droppedBones.length} dropped` : "");
  check("the rest-pose difference is reported in degrees",
    reports.mixamo?.clips[0]?.restPoseDeltaDeg?.upperarm_l > 40,
    `${reports.mixamo?.clips[0]?.restPoseDeltaDeg?.upperarm_l} deg against ${reports.biped?.clips[0]?.restPoseDeltaDeg?.upperarm_l} deg`);
}

const failed = checks.filter((c) => !c.pass);
process.stdout.write(`\n${checks.length - failed.length}/${checks.length} checks passed\n`);
if (failed.length) {
  process.stdout.write(`failed: ${failed.map((c) => c.name).join("; ")}\n`);
  process.exit(1);
}
