#!/usr/bin/env node
/**
 * Give a body with no textures a material it can be seen in.
 *
 * The Arberry survival body arrived without any: the file carries eight materials, five of them
 * authored baseColorFactor [1, 1, 0, 0.498] - yellow, and half transparent - and exactly one
 * embedded image, which is a 1x1 PNG standing in for a normal map. There is nothing to sample, so
 * "keep the model's own materials" renders a yellow mannequin and a flat grey one is not better.
 *
 * The body is, however, already cut into named parts: Jacket, Backpack, Gloves, Jeans, Shoes, Hair,
 * Eyebrows, Eyeleash, Eye, Mouth1 and Body3 (head, neck and bare arms). That is the same information
 * a texture would carry, one level coarser, and it is enough to tell a person from a mannequin at
 * the three to five metres the third-person camera sits. Each part gets its own material: an albedo
 * colour, a roughness and no metalness.
 *
 * This is a decision, not a placeholder: it is what the character ships with until real maps exist.
 * The palette is the swap point - when the texture pack arrives, this table is replaced by texture
 * assignment, and nothing else about the pipeline changes.
 *
 * Usage:
 *   node scripts/character-material.mjs --in BODY.glb --out BODY.glb [--report report.json]
 */

import fs from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";

/** sRGB hex, roughness, metalness. Keyed by mesh name, then by the material the part arrived with. */
const PALETTE = {
  Jacket: { byMaterial: { Jacket1: ["#4a4438", 0.88, 0] } },
  Backpack: { byMaterial: { Jacket1: ["#3b4032", 0.92, 0] } },
  Gloves: { byMaterial: { Jacket1: ["#3a2c22", 0.62, 0] } },
  Jeans: { byMaterial: { Jacket1: ["#2f3a4d", 0.9, 0] } },
  Shoes: { byMaterial: { Jacket1: ["#1d1a18", 0.55, 0] } },
  Hair: { byMaterial: { Hair3: ["#241a14", 0.72, 0] } },
  Eyebrows: { byMaterial: { Brows_Leashes: ["#1e1611", 0.8, 0] } },
  Eyeleash: { byMaterial: { Brows_Leashes: ["#1e1611", 0.8, 0] } },
  Eye: { byMaterial: { "Body_Arkit:Eye": ["#141210", 0.16, 0] } },
  Mouth1: { byMaterial: { Mouth: ["#6a3a32", 0.55, 0] } },
  Body3: {
    byMaterial: {
      Head: ["#a9765a", 0.56, 0],
      Body2: ["#a37054", 0.56, 0],
      Arms: ["#9c6c50", 0.58, 0]
    }
  }
};

/** glTF baseColorFactor is linear; a hex colour read off a screen is sRGB. */
function srgbToLinear(channel) {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function parseHex(hex) {
  const value = hex.replace("#", "");
  return [0, 2, 4].map((offset) => srgbToLinear(parseInt(value.slice(offset, offset + 2), 16)));
}

async function main() {
  const argv = process.argv.slice(2);
  const arg = (flag, fallback = null) => {
    const index = argv.indexOf(flag);
    return index >= 0 ? argv[index + 1] : fallback;
  };
  const input = arg("--in");
  const output = arg("--out");
  const reportPath = arg("--report");
  if (!input || !output) throw new Error("--in and --out are required");

  const io = new NodeIO()
    .registerExtensions([...ALL_EXTENSIONS, EXTMeshoptCompression])
    .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
  const doc = await io.read(input);
  const root = doc.getRoot();

  const written = [];
  const unhandled = [];
  for (const mesh of root.listMeshes()) {
    const entry = PALETTE[mesh.getName()];
    if (!entry) {
      unhandled.push(mesh.getName());
      continue;
    }
    for (const prim of mesh.listPrimitives()) {
      const previous = prim.getMaterial();
      const previousName = previous?.getName() ?? "";
      const recipe = entry.byMaterial[previousName];
      if (!recipe) {
        unhandled.push(`${mesh.getName()}/${previousName}`);
        continue;
      }
      const [hex, roughness, metallic] = recipe;
      const material = doc.createMaterial(`${mesh.getName()}_gen`);
      const [r, g, b] = parseHex(hex);
      material
        .setBaseColorFactor([r, g, b, 1])
        .setRoughnessFactor(roughness)
        .setMetallicFactor(metallic)
        .setAlphaMode("OPAQUE");
      // The one image in the file is a 1x1 PNG, so it adds nothing but a texture bind.
      prim.setMaterial(material);
      written.push({ mesh: mesh.getName(), from: previousName, hex, roughness, metallic });
    }
  }
  // Materials nothing points at any more are dead weight in a file that ships.
  for (const material of root.listMaterials()) {
    if (material.listParents().every((parent) => parent.propertyType === "Root")) material.dispose();
  }

  if (reportPath) fs.writeFileSync(reportPath, `${JSON.stringify({ written, unhandled }, null, 2)}\n`);
  await io.write(output, doc);
  process.stdout.write(`${JSON.stringify({
    file: output.split("/").pop(),
    bytes: fs.statSync(output).size,
    materials: root.listMaterials().length,
    parts: written.length,
    unhandled
  }, null, 2)}\n`);
}

main().catch((error) => {
  process.stderr.write(`character-material: ${error.message}\n`);
  process.exit(1);
});
