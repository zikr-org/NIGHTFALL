/**
 * Room table check: every room the level builds must have its own row in RoomLighting.
 *
 * The garage spent a whole morning lit to the corridor's values because roomForName() falls through
 * to "corridor" for anything it does not recognise, and nothing said so. A fall-through is the one
 * fault in this project that leaves no trace: no error, no diff, no frame that looks wrong - just a
 * room lit by a decision nobody made.
 *
 * So this reads the matcher out of RoomLighting.ts rather than restating it (a copy would drift),
 * reads the light names out of GrayboxLevel.ts rather than restating those either, and fails if any
 * room light resolves to the fallback.
 *
 * Usage: node scripts/room-table-check.mjs   (exit 0 clean, 1 on a fall-through)
 */
import { readFileSync } from "node:fs";

const roomLighting = readFileSync("src/game/systems/RoomLighting.ts", "utf8");
const level = readFileSync("src/game/scenes/GrayboxLevel.ts", "utf8");

const matcher = roomLighting.slice(roomLighting.indexOf("export function roomForName"));
const fallback = [...matcher.matchAll(/return\s+"([a-z]+)";/g)].pop()?.[1];
const branches = [...matcher.matchAll(/key\.includes\("([^"]+)"\)\)\s*return\s+"([a-z]+)"/g)].map((m) => ({ needle: m[1], room: m[2] }));

if (!fallback || branches.length === 0) {
  console.error("[rooms] could not read roomForName out of RoomLighting.ts - the check is not running, which is a failure, not a pass.");
  process.exit(1);
}

const rows = [...roomLighting.matchAll(/^\s{2}([a-z]+):\s*\{\s*lit:/gm)].map((m) => m[1]);
const names = [...new Set([...level.matchAll(/"([A-Za-z_]*_Light[A-Za-z_]*)"/g)].map((m) => m[1]))].sort();

const resolve = (name) => {
  const key = name.toLowerCase();
  for (const branch of branches) if (key.includes(branch.needle)) return branch.room;
  return fallback;
};
const matched = (name) => {
  const key = name.toLowerCase();
  return branches.some((branch) => key.includes(branch.needle));
};

const problems = [];
for (const name of names) {
  const room = resolve(name);
  if (!matched(name)) problems.push(`${name} -> ${fallback} (no row matches; it inherits the corridor)`);
  else if (!rows.includes(room)) problems.push(`${name} -> ${room}, but ROOM_LIGHTS has no ${room} row`);
}
// The matcher and the table must agree in both directions, or a row can exist that nothing reaches.
for (const room of rows) {
  // The fallback room is reached by falling through, so it does not need its own branch.
  if (room === fallback) continue;
  if (!branches.some((b) => b.room === room)) problems.push(`ROOM_LIGHTS has a ${room} row, but roomForName has no branch that returns it`);
}

console.log(`[rooms] ${names.length} room lights, ${rows.length} rows, ${branches.length} branches, fallback "${fallback}"`);
for (const name of names) console.log(`[rooms] ${name} -> ${resolve(name)}`);

if (problems.length > 0) {
  console.error(`[rooms] FAIL ${problems.length} problem(s):`);
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
console.log("[rooms] ok: every room light resolves to its own row");
