#!/usr/bin/env node
/**
 * The head bone, by the exact name the loader asks for, and by the node the eyes will hang from.
 *
 * Every creature's threat cue is two emissive spheres parented to `model.findByName("head")`
 * (MonsterModelSystem.buildEyes). That lookup is an exact, case-sensitive string compare -
 * playcanvas findByName is findOne("name", value), and createTest compares `node[attr] === value` -
 * and it returns the first match in a depth-first walk of the instantiated hierarchy. When it
 * finds nothing, buildEyes returns an empty array and says nothing: the creature loads, animates,
 * hunts and scares, and the player never sees the eyes that tell them it is coming. No other check
 * in the build notices.
 *
 * Two claims, and they are different claims:
 *
 *   1. exactly one node in the file is named exactly "head". Zero is the obvious failure. More
 *      than one is also a failure: the loader takes whichever the walk reaches first, so which
 *      head the eyes hang from is decided by file order, and a rig that renamed both the head and
 *      its end cap gets eyes on the crown of the skull - a bug nobody can explain later.
 *   2. the node that walk actually returns is that one, and it is the joint that carries the head.
 *      A name that exists but sits outside the instantiated scene, or on a node that does not
 *      deform with the mesh, passes a name-only check and still puts the eyes nowhere.
 *
 * The six generated creatures carry a bone named exactly "head" and pass. Sourced rigs do not: a
 * Mixamo skeleton names it "mixamorig:Head" and also carries "mixamorig:HeadTop_End", so there are
 * two head-shaped candidates and one of them is the top of the skull. That is why this prints every
 * head-like name it found rather than only the one it wanted.
 *
 * Usage: node scripts/head-bone.mjs FILE.glb [FILE.glb ...]
 *
 * Prints one line per file:
 *   check  <file>  head=1  attach=head  joint=true  nodes=25  near=none
 *
 * Exits non-zero if any file has zero or more than one node named exactly "head", or if the node
 * the loader's walk would return is not that one.
 */

import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";

const io = new NodeIO()
  .registerExtensions([...ALL_EXTENSIONS, EXTMeshoptCompression])
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });

const WANTED = "head";

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error("usage: node scripts/head-bone.mjs FILE.glb [FILE.glb ...]");
  process.exit(2);
}

/**
 * The node the loader's findByName would return: the first node named `wanted` in a depth-first
 * walk of the scene the game instantiates. This is deliberately the same traversal the engine does,
 * because "a node with that name exists in the file" and "the loader finds it" are the two claims
 * this check exists to keep apart.
 */
function findByWalk(root, wanted) {
  const scene = root.getDefaultScene() ?? root.listScenes()[0] ?? null;
  const starts = scene ? scene.listChildren() : root.listNodes().filter((node) => !node.getParentNode());
  const walk = (node) => {
    if (node.getName() === wanted) return node;
    for (const child of node.listChildren()) {
      const found = walk(child);
      if (found) return found;
    }
    return null;
  };
  for (const start of starts) {
    const found = walk(start);
    if (found) return found;
  }
  return null;
}

let failures = 0;

for (const file of files) {
  const doc = await io.read(file);
  const root = doc.getRoot();
  const nodes = root.listNodes();
  const names = nodes.map((node) => node.getName() ?? "");
  const exact = names.filter((name) => name === WANTED);
  const near = names.filter((name) => name !== WANTED && /head/i.test(name));
  const reached = findByWalk(root, WANTED);
  const joints = new Set(root.listSkins().flatMap((skin) => skin.listJoints()));
  const isJoint = reached ? joints.has(reached) : false;
  const inScene = reached !== null;

  console.log(
    `check  ${file}  head=${exact.length}  attach=${reached ? (reached.getName() || "(unnamed)") : "MISSING"}`
    + `  joint=${isJoint}  nodes=${names.length}  near=${near.join("|") || "none"}`
  );

  if (exact.length === 0) {
    failures += 1;
    const listed = near.length > 0
      ? `Names that contain "head" but are not it: ${near.join(", ")}.`
      : "No node name contains \"head\" at all.";
    console.error(
      `FAIL ${file}: no node named exactly "${WANTED}", so buildEyes() returns [] and the creature `
      + `has no eyes and no hunt or scare glow, silently. ${listed} Every node in the file: `
      + `${names.map((name) => name || "(unnamed)").join(", ")}.`
    );
  } else if (exact.length > 1) {
    failures += 1;
    console.error(
      `FAIL ${file}: ${exact.length} nodes are named exactly "${WANTED}", so findByName returns whichever the `
      + "walk reaches first and the eyes' parent is decided by file order. Rename the one that is the head and "
      + "rename the others away: a Mixamo skeleton carries both mixamorig:Head and mixamorig:HeadTop_End, and "
      + "renaming both puts the eyes on the crown of the skull."
    );
  } else if (!reached) {
    failures += 1;
    console.error(
      `FAIL ${file}: a node named "${WANTED}" exists but the depth-first walk from the default scene does not `
      + "reach it, so the loader will not find it either and the creature ships without eyes."
    );
  } else if (!isJoint) {
    // A warning, not a failure: a node parented under the head joint still carries the eyes
    // correctly. Worth saying, because it usually means the rig was not what it looked like.
    console.warn(
      `[head] ${file}: "${WANTED}" is the node the loader reaches, but it is not a joint of the skin, so it does `
      + "not deform with the mesh. The eyes will follow whatever it is parented to; check that it is the head."
    );
  }
}

process.exit(failures === 0 ? 0 : 1);
