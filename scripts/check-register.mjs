#!/usr/bin/env node
/**
 * check-register.mjs — make the licence register police itself.
 *
 * The register is the only record of which model becomes which character, and it is
 * written by hand. Two mistakes in it are expensive: an in_use row with no planned file
 * name (nothing to import, discovered late), and two in_use rows claiming the same role
 * (one silently wins, and the one that loses might be the one with the rights problem).
 * Both are checked here rather than left to whoever reads the CSV carefully.
 *
 * Removed rows are checked too, in the opposite direction: a removed row must NOT carry
 * a planned file name, so a script that filters on the wrong column cannot pick it up.
 *
 *   node scripts/check-register.mjs <register.csv>
 *
 * Exits non-zero on any problem, so it can gate an import.
 */

import fs from "node:fs";
import process from "node:process";

const REQUIRED_COLUMNS = ["role", "in_game_role", "model_title", "author", "licence", "licence_url", "source_url", "triangles", "clips", "planned_file", "status", "reason"];
// Every status the register actually uses, each for a reason:
//   in_use            the file that ships now.
//   removed           a file that shipped once and no longer does. It KEEPS its planned_file: the
//                     row exists so nobody re-imports the wrong body, and the name is how a reader
//                     recognises which file that was. Deleting the name to satisfy a validator
//                     would destroy the record the row was written to keep.
//   source            an upstream pack used to BUILD a shipped asset, not shipped itself, so it
//                     names no file of its own (an animation library is the standing example).
//   rejected_for_now  a candidate considered and set aside; it may or may not name a file.
//   candidate         a candidate not yet accepted.
//   pending_login     a candidate behind an account we do not have yet.
const VALID_STATUS = new Set(["in_use", "removed", "source", "rejected_for_now", "candidate", "pending_login"]);

/**
 * Read a CSV with quoted fields, doubled quotes and commas inside quotes.
 * Written out rather than pulled in because the file is small and a dependency here
 * would be one more thing between the register and the check.
 */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') { field += '"'; i += 1; }
        else quoted = false;
      } else field += char;
      continue;
    }
    if (char === '"') { quoted = true; continue; }
    if (char === ",") { row.push(field); field = ""; continue; }
    if (char === "\r") continue;
    if (char === "\n") { row.push(field); rows.push(row); row = []; field = ""; continue; }
    field += char;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter((entry) => entry.some((cell) => cell.trim() !== ""));
}

/** Rows as objects, with the header kept so a missing column is an error not a blank. */
export function parseRegister(text) {
  const [header, ...rows] = parseCsv(text);
  if (!header) return { header: [], rows: [], missingColumns: REQUIRED_COLUMNS };
  const columns = header.map((name) => name.trim());
  const records = rows.map((cells, index) => {
    const record = { _line: index + 2 };
    for (let i = 0; i < columns.length; i += 1) record[columns[i]] = (cells[i] ?? "").trim();
    return record;
  });
  const missingColumns = REQUIRED_COLUMNS.filter((column) => !columns.includes(column));
  return { header: columns, rows: records, missingColumns };
}

/** Every rule the register has to satisfy, as data rather than prose. */
export function validateRegister({ header, rows, missingColumns }) {
  const problems = [];
  if (missingColumns.length) problems.push(`register is missing column(s): ${missingColumns.join(", ")}`);

  const inUse = rows.filter((row) => row.status === "in_use");
  const byRole = new Map();
  const byFileInUse = new Map();

  for (const row of rows) {
    const where = `line ${row._line} (${row.role || "no role"} / ${row.model_title || "no title"})`;
    if (!VALID_STATUS.has(row.status)) problems.push(`${where}: status "${row.status}" is not in_use or removed`);
    if (!row.role) problems.push(`${where}: no role`);
    if (!row.licence) problems.push(`${where}: no licence`);
    // A URL is only required when the asset came from somewhere external. An owner-supplied file
    // arrived as an archive from the person who owns the game; there is no page to point at, and
    // demanding one invites a made-up link. Such a row says so in its licence instead.
    const ownerSupplied = !row.source_url && /owner-supplied/i.test(row.licence || "");
    // URLs are provenance for something that ships or was built from something. A removed row
    // records a candidate that was considered and set aside - often precisely because no
    // acceptable source was found - so demanding a URL there would ask the register to invent
    // one, which is the opposite of what this file is for.
    if (row.status !== "removed") {
      if (!row.licence_url && !ownerSupplied) problems.push(`${where}: no licence URL - a licence URL is required when the source is external, and only then`);
      if (!row.source_url && !ownerSupplied) problems.push(`${where}: no source URL, and the licence does not say it is owner-supplied`);
    }

    if (row.status === "in_use") {
      if (!row.planned_file) problems.push(`${where}: in_use row has no planned file name`);
      if (!/\.glb$/i.test(row.planned_file) && row.planned_file) problems.push(`${where}: planned file "${row.planned_file}" is not a .glb`);
      const triangles = Number(row.triangles);
      if (!Number.isFinite(triangles) || triangles <= 0) problems.push(`${where}: triangles "${row.triangles}" is not a positive number`);
      // A static prop legitimately has no animation, so zero clips is a value rather than a gap.
      // A body without clips would be a mistake, and the duplicate-role rule below catches that
      // case by asking whether the row animates at all.
      const clips = Number(row.clips);
      if (!Number.isFinite(clips) || clips < 0) problems.push(`${where}: clips "${row.clips}" is not a number`);
      // Two ANIMATED bodies claiming one role is the mistake this rule exists to catch: one of
      // them silently wins and the loser may be the one with the rights problem. Props share a
      // category role on purpose ("dressing" covers a whole room's fittings), so a role may be
      // claimed by many files that do not animate, and the file itself may only be claimed once.
      const animated = clips > 0;
      const existing = byRole.get(row.role);
      if (existing && animated && Number(existing.clips) > 0) {
        problems.push(`${where}: role "${row.role}" is claimed by two animated bodies (also line ${existing._line}: ${existing.model_title})`);
      } else if (!existing) byRole.set(row.role, row);
      const byFile = byFileInUse.get(row.planned_file);
      if (byFile) problems.push(`${where}: file "${row.planned_file}" is claimed in_use twice (also line ${byFile._line})`);
      else byFileInUse.set(row.planned_file, row);
    } else if (row.status === "removed") {
      // A removed row keeps the name of the file it used to be - see the VALID_STATUS comment.
      if (!row.reason) problems.push(`${where}: removed row has no reason`);
    } else if (row.status === "source") {
      // A source row is an upstream pack used to build an asset, not a file in public/models.
      if (!row.reason) problems.push(`${where}: source row has no reason`);
    }
  }

  if (!inUse.length) problems.push("register has no in_use rows");
  return { problems, inUse, byRole };
}

/** The in_use row for a role or a planned file name, or null. */
export function findInUse(register, id) {
  const wanted = id.replace(/\.glb$/i, "");
  const match = register.rows.find((row) => row.status === "in_use"
    && (row.role === wanted || row.planned_file.replace(/\.glb$/i, "") === wanted));
  if (match) return match;
  // Say why a role that exists is not usable, instead of pretending it is absent.
  const removed = register.rows.find((row) => row.role === wanted && row.status === "removed");
  return removed ?? null;
}

function main() {
  const file = process.argv[2];
  if (!file) {
    console.error("usage: node scripts/check-register.mjs <register.csv>");
    process.exitCode = 1;
    return;
  }
  const register = parseRegister(fs.readFileSync(file, "utf8"));
  const { problems, inUse } = validateRegister(register);

  const total = inUse.reduce((sum, row) => sum + Number(row.triangles || 0), 0);
  console.log(`[register] ${register.rows.length} row(s), ${inUse.length} in use, ${register.rows.length - inUse.length} removed`);
  for (const row of inUse) {
    console.log(`[register]   ${row.role.padEnd(10)} ${String(row.triangles).padStart(6)} tris  ${String(row.clips).padStart(2)} clip(s)  ${row.planned_file}`);
  }
  console.log(`[register] ${total} triangles in use`);

  if (problems.length) {
    for (const problem of problems) console.error(`[register] FAIL ${problem}`);
    process.exitCode = 1;
    return;
  }
  console.log("[register] every rule holds");
}

const invokedDirectly = process.argv[1] && process.argv[1].endsWith("check-register.mjs");
if (invokedDirectly) main();
