#!/usr/bin/env node
/**
 * A clip name may not be a path.
 *
 * PlayCanvas reads an animation state name as a dot-separated path into its anim component's
 * blend tree: assignAnimation("Attack_Human.rig.001") walks three levels and calls getChild on a
 * leaf AnimNode, which has no such method. The TypeError is thrown inside the container's load
 * callback, the asset system reports it as "Failed to load resource [url-container]", the model's
 * entry is never set, and the primitive stand-in stays on screen over a model that is already in
 * the scene. A clean Blender export shipped as a greybox that way, twice, and cost two nights.
 *
 * MonsterModelSystem sanitises the name where it assigns it, so a dotted clip no longer breaks a
 * load. This is the second half: a name that has to be rewritten to be usable is a name nothing
 * else in the pipeline can be trusted with - the resolver, the logs, the per-clip tables. Fail the
 * build and make the exporter name its clips.
 *
 * Exit 1 on any dot, slash or colon in any animation name, in any model under public/models.
 * Pass --warn to report and exit 0, for landing this before the four files that carry dotted names
 * today have been renamed: a gate that fails every build on its first day gets switched off.
 */
import fs from "node:fs";
import path from "node:path";

const DIR = path.resolve("public/models");
const BAD = /[.\/:]/;
let failures = 0;
let checked = 0;

for (const name of fs.readdirSync(DIR).filter((f) => f.endsWith(".glb")).sort()) {
  const file = path.join(DIR, name);
  const data = fs.readFileSync(file);
  if (data.readUInt32LE(0) !== 0x46546c67) {
    console.error(`[clips] ${name}: not a GLB`);
    failures += 1;
    continue;
  }
  const jsonLength = data.readUInt32LE(12);
  const json = JSON.parse(data.subarray(20, 20 + jsonLength).toString("utf8"));
  const clips = (json.animations ?? []).map((animation) => animation.name ?? "");
  checked += clips.length;
  const bad = clips.filter((clip) => BAD.test(clip));
  if (bad.length) {
    failures += 1;
    console.error(
      `[clips] ${name}: ${bad.length} of ${clips.length} clip names are not usable as a name: `
      + `${bad.join(", ")}. A dot is read as a path by the anim component and the load fails. `
      + `Name the action without the rig: "Attack", not "Attack_Human.rig.001".`
    );
  }
}

if (failures) {
  const warn = process.argv.includes("--warn");
  console.error(`[clips] ${failures} model(s) carry unusable clip names${warn ? " (warning only, --warn)" : ""}.`);
  process.exit(warn ? 0 : 1);
}
console.log(`[clips] ok: ${checked} clip names across ${fs.readdirSync(DIR).filter((f) => f.endsWith(".glb")).length} models, none with a dot, slash or colon`);
