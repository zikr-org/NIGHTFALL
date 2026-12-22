#!/usr/bin/env node
/**
 * Read a retargeted body back and measure what the animation actually does to it.
 *
 * A channel count proves nothing: a clip can be attached to every bone and still leave
 * the character sliding on its heels. This samples the written file frame by frame and
 * reports the things a viewer would notice - which bones move and by how much, how high
 * the hips sit, whether the feet reach the floor, and how far a foot travels.
 *
 * Usage: node scripts/verify-retarget.mjs --file OUT.glb [--clip NAME] [--json]
 */

import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";
import {
  buildRig, inferMap, meshBounds, readTracks, sampleTrack,
  mul, compose, rotationOf, inverseRigid, quatFromMat, qNormalize, qSlerp, m4
} from "./retarget-clips.mjs";

const round = (v, p = 3) => (Number.isFinite(v) ? Math.round(v * 10 ** p) / 10 ** p : null);
const lerpQ = (a, b, t) => qSlerp(a, b, t);
const lerpV = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function angleBetween(a, b) {
  const dot = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]);
  return (2 * Math.acos(Math.min(1, dot)) * 180) / Math.PI;
}

async function main() {
  const argv = process.argv.slice(2);
  const arg = (flag, fallback = null) => { const i = argv.indexOf(flag); return i >= 0 ? argv[i + 1] : fallback; };
  const file = arg("--file");
  if (!file) throw new Error("--file is required");
  const only = arg("--clip");

  // The shipped model is meshopt compressed, so reading it back needs the decoder or this
  // tool refuses the exact file it exists to check.
  const io = new NodeIO()
    .registerExtensions([...ALL_EXTENSIONS, EXTMeshoptCompression])
    .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
  const doc = await io.read(file);
  const root = doc.getRoot();
  const rig = buildRig(doc, root);
  const bounds = meshBounds(root);
  const map = inferMap(rig, {});
  const unit = bounds.height > 23 ? 0.01 : bounds.height < 0.23 ? 100 : 1;
  const restRot = rig.world.map((m) => rotationOf(m));

  const animations = root.listAnimations().filter((a) => !only || a.getName() === only);
  const out = [];

  for (const animation of animations) {
    const { tracks, maxTime } = readTracks(animation, rig);
    const fps = 30;
    const frames = Math.max(2, Math.round(maxTime * fps) + 1);
    const srcWorld = new Array(rig.joints.length);
    const perBone = new Map();
    const pelvisY = [];
    const footY = { l: [], r: [] };
    const footZ = { l: [], r: [] };
    let worst = { slot: null, degrees: 0 };

    for (let f = 0; f < frames; f += 1) {
      const time = (f / (frames - 1)) * maxTime;
      for (const i of rig.order) {
        const track = tracks.get(i);
        const rest = rig.local[i];
        let local = rest;
        if (track) {
          const t = track.translation ? sampleTrack(track.translation, time, 3, lerpV) : [rest[12], rest[13], rest[14]];
          const r = track.rotation ? sampleTrack(track.rotation, time, 4, lerpQ) : quatFromMat(rotationOf(rest));
          const s = track.scale ? sampleTrack(track.scale, time, 3, lerpV) : [1, 1, 1];
          local = compose(t, qNormalize(r), s);
        }
        const parent = rig.parentOf[i];
        srcWorld[i] = parent >= 0
          ? mul(srcWorld[parent], local)
          : mul(rig.parentMatrixOf[i] ?? m4(), local);
        // Local, not world: a finger that never gets a channel still swings 100 degrees
        // through the world because its parent hand does. Only the local delta says
        // whether this file actually drives the bone.
        const delta = angleBetween(quatFromMat(rotationOf(local)), quatFromMat(rotationOf(rig.local[i])));
        const name = rig.joints[i].getName();
        perBone.set(name, Math.max(perBone.get(name) ?? 0, delta));
      }
      if (map.slots.pelvis !== undefined) pelvisY.push(srcWorld[map.slots.pelvis][13]);
      for (const side of ["l", "r"]) {
        const index = map.slots[`foot_${side}`];
        if (index === undefined) continue;
        footY[side].push(srcWorld[index][13]);
        footZ[side].push(srcWorld[index][14]);
      }
    }

    for (const [name, degrees] of perBone) {
      if (degrees > worst.degrees) worst = { slot: name, degrees };
    }

    const moving = [...perBone.entries()].filter(([, d]) => d > 2).map(([n]) => n);
    const still = [...perBone.entries()].filter(([, d]) => d <= 2).map(([n]) => n);

    out.push({
      clip: animation.getName(),
      frames,
      duration: round(maxTime),
      channels: animation.listChannels().length,
      bonesMovingOver2deg: moving.length,
      bonesStill: still.length,
      largestBone: worst.slot,
      largestDeg: round(worst.degrees, 1),
      pelvisY: pelvisY.length ? { min: round(Math.min(...pelvisY) * unit), max: round(Math.max(...pelvisY) * unit) } : null,
      footY: {
        l: footY.l.length ? { min: round(Math.min(...footY.l) * unit), max: round(Math.max(...footY.l) * unit) } : null,
        r: footY.r.length ? { min: round(Math.min(...footY.r) * unit), max: round(Math.max(...footY.r) * unit) } : null
      },
      strideM: footZ.l.length ? round((Math.max(...footZ.l) - Math.min(...footZ.l)) * unit) : null,
      stridePerLegLength: footZ.l.length
        ? round((Math.max(...footZ.l) - Math.min(...footZ.l)) * unit /
          Math.max(0.001, (rig.position[map.slots.pelvis][1] - rig.position[map.slots.foot_l][1]) * unit))
        : null,
      groundM: round(bounds.min[1] * unit)
    });
  }

  const report = {
    file,
    heightM: round(bounds.height * unit),
    restHipM: round(rig.position[map.slots.pelvis]?.[1] * unit),
    restFootM: round(rig.position[map.slots.foot_l]?.[1] * unit),
    clips: out
  };
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

main().catch((error) => { process.stderr.write(`verify-retarget: ${error.message}\n`); process.exit(1); });
