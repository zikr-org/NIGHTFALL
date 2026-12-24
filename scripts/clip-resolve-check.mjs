/**
 * Which clip each creature actually gets, for every state, read through the resolver.
 *
 * A resolver that prefers a substring will mis-resolve a newly landed clip as readily as
 * the one before it, and the failure is invisible: the creature loads, plays something,
 * and the wrong thing looks like broken AI. So after a clip lands this prints idle, move,
 * hunt and scare for ALL of them, not only the creature that changed.
 *
 * Exit 1 if any state resolves to nothing, or if a model cannot be read.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildSync } from "esbuild";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const out = path.join(os.tmpdir(), `nf-clip-resolve-${process.pid}.mjs`);

buildSync({
  stdin: {
    contents: `export { MONSTERS, STALKER } from "./src/game/systems/MonsterRoster";\nexport { resolveClipName } from "./src/game/systems/clipNames";`,
    resolveDir: ROOT,
    loader: "ts"
  },
  bundle: true,
  format: "esm",
  platform: "neutral",
  outfile: out,
  logLevel: "error"
});

const { MONSTERS, STALKER, resolveClipName } = await import(out);
const ALL = [STALKER, ...MONSTERS];
fs.rmSync(out, { force: true });

/** Clip names straight out of a GLB's JSON chunk. */
function clipsOf(file) {
  const d = fs.readFileSync(file);
  if (d.readUInt32LE(0) !== 0x46546c67) throw new Error(`${file}: not a GLB`);
  const jsonLength = d.readUInt32LE(12);
  const json = JSON.parse(d.subarray(20, 20 + jsonLength).toString("utf8"));
  return (json.animations ?? []).map((a) => a.name);
}

let bad = 0;
const rows = [];
for (const definition of ALL) {
  const file = path.join(ROOT, "public", definition.modelUrl.replace(/^\//, ""));
  let clips;
  try {
    clips = clipsOf(file);
  } catch (e) {
    bad++;
    rows.push([definition.id, "UNREADABLE", String(e.message).slice(0, 40), "", "", ""]);
    continue;
  }
  const gait = definition.gait;
  const cells = [
    ["idle", gait.idleClip],
    ["move", gait.moveClip],
    ["hunt", gait.huntClip],
    ["scare", gait.scareClip]
  ].map(([state, wanted]) => {
    const r = resolveClipName(clips, wanted, definition.id);
    if (!r.clip) bad++;
    return `${r.clip ?? "NONE"} (${r.via})`;
  });
  rows.push([definition.id, path.basename(file), ...cells]);
}

const widths = [0, 1, 2, 3, 4, 5].map((i) => Math.max(...rows.map((r) => String(r[i] ?? "").length)));
const line = (r) => r.map((c, i) => String(c ?? "").padEnd(widths[i])).join("  ");
console.log(line(["creature", "model", "idle", "move", "hunt", "scare"]));
for (const r of rows) console.log(line(r));
console.log(bad ? `FAIL - ${bad} state(s) unresolved or unreadable` : "ok: every state resolves for every creature");
process.exit(bad ? 1 : 0);
