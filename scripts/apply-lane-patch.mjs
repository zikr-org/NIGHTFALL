#!/usr/bin/env node
/**
 * apply-lane-patch.mjs — refuse a lane's patch before it can waste a round trip.
 *
 * Twice tonight a lane cut a patch against the commit it STARTED from rather than the head, and
 * both times the patch was reported as "verified on a fresh clone at <old head>" - which was true
 * and was the wrong test. A verification that does not name the head it ran against verifies
 * nothing, and a delta against a file that no longer exists is not a delta, it is a guess.
 *
 * So: every patch carries the blob SHA of the file it expects to edit, on its `index` line. This
 * compares those against the blobs at HEAD before anything is applied, and refuses on mismatch
 * with both SHAs printed. `git apply --check` is the second gate, not the first.
 *
 *   node scripts/apply-lane-patch.mjs PATCH          check only
 *   node scripts/apply-lane-patch.mjs PATCH --apply  check, then apply
 *
 * Exit 0 clean, 1 the patch does not apply, 2 the patch was cut against a different tree.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const patch = process.argv[2];
const apply = process.argv.includes("--apply");
if (!patch) {
  console.error("usage: node scripts/apply-lane-patch.mjs PATCH [--apply]");
  process.exit(2);
}

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const head = git("rev-parse", "HEAD");
const text = readFileSync(patch, "utf8");

// Two shapes arrive from the lanes: a git-format patch (diff --git + index lines, which carry the
// blob SHAs) and a plain unified diff (--- a/ +++ b/ only, no SHAs). Both are accepted; only the
// first can be checked against HEAD before applying, and the tool says so rather than pretending.
const files = [];
const lines = text.split("\n");
for (let i = 0; i < lines.length; i += 1) {
  const g = /^diff --git a\/(.+?) b\/(.+)$/.exec(lines[i]);
  const u = /^--- a\/(.+)$/.exec(lines[i]);
  if (!g && !u) continue;
  const path = g ? g[2] : u[1];
  if (!g && files.length && files[files.length - 1].path === path) continue; // the --- line of a block we already have
  let expect = null;
  for (let j = i + 1; j < Math.min(i + 8, lines.length); j += 1) {
    const idx = /^index ([0-9a-f]+)\.\.([0-9a-f]+)(?: .*)?$/.exec(lines[j]);
    if (idx) { expect = idx[1]; break; }
    if (/^(diff --git |--- a\/)/.test(lines[j]) && j > i) break;
  }
  files.push({ path, expect });
}

if (!files.length) {
  console.error(`[apply] no file headers found in ${patch} - not a diff`);
  process.exit(2);
}
const blind = files.filter((f) => !f.expect);
if (blind.length) {
  console.log(`[apply] ${blind.length} file(s) carry no blob SHA (plain diff) - HEAD comparison impossible for them, git apply --check is the only gate`);
}

let mismatch = 0;
for (const f of files) {
  let actual = null;
  try { actual = git("rev-parse", `HEAD:${f.path}`); } catch { actual = null; }
  const short = actual ? actual.slice(0, f.expect ? f.expect.length : 8) : "(absent)";
  // A pre-image of all zeros is git's way of saying "this file is created by the patch". It is a
  // claim about HEAD, just as an ordinary blob SHA is: the file must NOT be there. Reading it as a
  // SHA that cannot match would refuse every patch that adds a file, which is how this bug was
  // found (the neck re-cut adds scripts/neck-restore.mjs).
  const creates = Boolean(f.expect && /^0+$/.test(f.expect));
  // No SHA in the patch means the lane sent a plain diff; that is not a claim about a new file,
  // it is silence, so it is reported and left to git apply --check rather than failed here.
  const ok = creates ? actual === null : f.expect ? Boolean(actual && actual.startsWith(f.expect)) : true;
  const want = creates ? "(creates it, absent at HEAD)" : f.expect ?? "(no SHA in patch)";
  console.log(`[apply] ${ok ? "ok  " : "MISMATCH"} ${f.path}  patch expects ${want}  HEAD has ${short}`);
  if (!ok) mismatch += 1;
}

if (mismatch) {
  console.error(`\n[apply] REFUSED: ${mismatch} of ${files.length} file(s) were cut against a different tree.`);
  console.error(`[apply] HEAD is ${head}. Ask the lane to re-cut against this SHA; do not hand-merge.`);
  process.exit(2);
}

try {
  execFileSync("git", ["apply", "--check", patch], { stdio: "pipe" });
  console.log(`[apply] git apply --check: clean on ${head.slice(0, 12)}`);
} catch (error) {
  console.error(`\n[apply] REFUSED: blobs match but the patch does not apply.`);
  console.error(String(error.stderr || error.message).trim());
  process.exit(1);
}

if (apply) {
  execFileSync("git", ["apply", patch], { stdio: "inherit" });
  console.log("[apply] applied");
}
