#!/usr/bin/env node
/**
 * Compress a model's geometry and animation with meshopt, and say what it cost.
 *
 * The characters are uncompressed 32-bit floats and 16-bit indices, which is where all the
 * weight is: positions, normals, weights, joints, UVs and indices, none of which need to be
 * stored at full precision. meshopt quantises them and re-encodes the buffers, typically to
 * a fifth of the size, and the result is what the runtime decodes at load.
 *
 * The attributes are left exactly as authored. gltf-transform's meshopt() transform also
 * quantises them, which is smaller and wrong for a skinned mesh: the vertices are divided
 * by 32767 and the inverse bind matrices are not, so the character skins to 549 m. Buffer
 * compression alone is lossless and still halves the file.
 *
 * This does not decide whether the game can decode it - that has to be tested in a real
 * build with the decoder registered, because a model the runtime cannot decode is a model
 * that does not load at all.
 *
 * Usage: node scripts/compress-model.mjs --file IN.glb --out OUT.glb [--level medium]
 */

import fs from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { meshopt } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";

async function main() {
  const argv = process.argv.slice(2);
  const arg = (flag, fallback = null) => { const i = argv.indexOf(flag); return i >= 0 ? argv[i + 1] : fallback; };
  const file = arg("--file");
  const out = arg("--out");
  const level = arg("--level", "medium");
  if (!file || !out) throw new Error("--file and --out are required");

  // The writer needs the encoder as a registered dependency, not just as an option to the
  // transform: without it the extension is created but has nothing to encode the buffers
  // with, and the write fails on encodeGltfBuffer.
  const io = new NodeIO()
    .registerExtensions([...ALL_EXTENSIONS, EXTMeshoptCompression])
    .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
  const before = fs.statSync(file).size;
  const doc = await io.read(file);

  await MeshoptEncoder.ready;
  // Not the meshopt() transform. That one quantises POSITION, and a quantised position on
  // a skinned mesh is broken: the vertices are divided by 32767 while the inverse bind
  // matrices are not, so the character skins to a height of 549 m instead of 1.88. Buffer
  // compression alone leaves every attribute as authored and still halves the file.
  void meshopt;
  doc.createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });

  await io.write(out, doc);

  const after = fs.statSync(out).size;
  // Read it back and decode, so "compressed" is not the same word as "unreadable".
  const check = await new NodeIO()
    .registerExtensions([...ALL_EXTENSIONS, EXTMeshoptCompression])
    .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder })
    .read(out);
  const checkRoot = check.getRoot();
  let triangles = 0;
  let vertices = 0;
  for (const mesh of checkRoot.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const position = prim.getAttribute("POSITION");
      vertices += position?.getCount() ?? 0;
      triangles += (prim.getIndices()?.getCount() ?? 0) / 3;
    }
  }
  const report = {
    file: file.split("/").pop(),
    out: out.split("/").pop(),
    bytesBefore: before,
    bytesAfter: after,
    ratio: Math.round((after / before) * 1000) / 1000,
    megabytesBefore: Math.round((before / 1048576) * 100) / 100,
    megabytesAfter: Math.round((after / 1048576) * 100) / 100,
    extensionsUsed: checkRoot.listExtensionsUsed().map((e) => e.extensionName),
    decoded: {
      meshes: checkRoot.listMeshes().length,
      triangles: Math.round(triangles),
      vertices,
      animations: checkRoot.listAnimations().length,
      channels: checkRoot.listAnimations().reduce((sum, a) => sum + a.listChannels().length, 0),
      joints: checkRoot.listSkins()[0]?.listJoints().length ?? 0
    }
  };
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

main().catch((error) => { process.stderr.write(`compress-model: ${error.message}\n`); process.exit(1); });
