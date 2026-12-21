import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Reads the model licence register.
 *
 * The register lives in public/models/licences/*.csv, one file per source. The credits
 * panel and the build guard both read it through this module, so the interface and the
 * check can never disagree about what is in the table.
 *
 * Columns: role, in_game_role, model_title, author, author_url, licence, licence_url,
 * source_url, triangles, clips, planned_file, used_for, status, reason.
 *
 * `status` decides what a row is: `in_use` is credited on screen, `removed` is not in the
 * game and must not be credited, only explained. A row with no status column is treated as
 * in_use, which is what the project-generated register uses.
 */

const MODEL_FILE = /\.(glb|gltf|fbx|obj)$/i;

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 1; }
        else quoted = false;
      } else field += char;
      continue;
    }
    if (char === '"') { quoted = true; continue; }
    if (char === ",") { row.push(field); field = ""; continue; }
    if (char === "\n") { row.push(field); rows.push(row); row = []; field = ""; continue; }
    if (char === "\r") continue;
    field += char;
  }
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
  return rows.filter((cells) => cells.some((cell) => cell.trim().length > 0));
}

function rowsToObjects(rows) {
  if (rows.length < 2) return [];
  const header = rows[0].map((cell) => cell.trim());
  return rows.slice(1).map((cells) => {
    const out = {};
    for (const key of header) out[key] = (cells[header.indexOf(key)] ?? "").trim();
    return out;
  });
}

/** A licence that needs no attribution: CC0 and public-domain dedications. */
export function needsNoCredit(licence) {
  return /^(cc0|cc-0|public domain|cc zero)/i.test((licence || "").trim());
}

/** Models the project generated itself: no third-party licence, so nothing is owed to anyone. */
export function isProjectOwned(licence) {
  return /^project-owned$/i.test((licence || "").trim());
}

function groupFor(authorUrl, sourceUrl) {
  const url = authorUrl || sourceUrl || "";
  const host = /^https?:\/\/([^/]+)/i.exec(url)?.[1]?.replace(/^www\./, "").toLowerCase();
  if (!host) return "المشروع";
  if (host.endsWith("sketchfab.com")) return "Sketchfab";
  return host;
}

/** The credit line in the exact form the register specifies. */
export function creditLine(record) {
  const author = record.author ? ` by ${record.author}` : "";
  return `"${record.title}"${author} - ${record.licence} - ${record.sourceUrl}`;
}

function readRows(modelsDir) {
  const licencesDir = join(modelsDir, "licences");
  if (!existsSync(licencesDir)) return [];
  const rows = [];
  for (const name of readdirSync(licencesDir).filter((file) => file.toLowerCase().endsWith(".csv")).sort()) {
    for (const row of rowsToObjects(parseCsv(readFileSync(join(licencesDir, name), "utf8")))) {
      rows.push({ ...row, register: name, status: (row.status || "in_use").toLowerCase() });
    }
  }
  return rows;
}

/** Models that are in the game, and therefore must be credited. */
export function readRegister(modelsDir) {
  return readRows(modelsDir)
    .filter((row) => row.status === "in_use")
    .map((row) => {
      const record = {
        file: row.planned_file || row.file || "",
        title: row.model_title,
        author: row.author,
        authorUrl: row.author_url,
        licence: row.licence,
        licenceUrl: row.licence_url,
        sourceUrl: row.source_url,
        role: row.in_game_role,
        usedFor: row.used_for,
        register: row.register,
        group: groupFor(row.author_url, row.source_url),
        noCreditRequired: needsNoCredit(row.licence),
        projectOwned: isProjectOwned(row.licence)
      };
      // The canonical credit line, in the form the register specifies. The panel renders it
      // with links but carries this exact string as the row's accessible name, and the build
      // guard asserts the string is in the bundle.
      record.line = creditLine(record);
      return record;
    })
    .filter((record) => record.title);
}

/** Models that were reviewed and are not in the game. They must not be credited. */
export function readNotUsed(modelsDir) {
  return readRows(modelsDir)
    .filter((row) => row.status === "removed")
    .map((row) => ({ model: row.model_title, author: row.author, reason: row.reason }))
    .filter((row) => row.model);
}

/** Model files that are actually in the build. */
export function shippedModels(modelsDir) {
  if (!existsSync(modelsDir)) return [];
  return readdirSync(modelsDir).filter((name) => MODEL_FILE.test(name));
}

/** Problems that must fail the build, in the words the person adding a model needs. */
export function registerProblems(modelsDir) {
  const records = readRegister(modelsDir);
  const notUsed = readNotUsed(modelsDir);
  const models = shippedModels(modelsDir);
  const problems = [];

  const byFile = new Map();
  for (const record of records) {
    const key = record.file.toLowerCase();
    if (!key) { problems.push(`Licence row for ${record.title} has no file name.`); continue; }
    if (byFile.has(key)) problems.push(`Duplicate licence row for ${record.file}.`);
    byFile.set(key, record);
  }

  for (const model of models) {
    if (!byFile.has(model.toLowerCase())) {
      problems.push(`Model has no in_use licence row in public/models/licences: ${model}`);
    }
  }

  for (const record of records) {
    if (!record.title) problems.push(`Licence row for ${record.file} has no title.`);
    if (!record.licence) problems.push(`Licence row for ${record.file} has no licence.`);
    // CC0 asks for nothing, so a missing author there is not a licensing failure.
    if (!record.author && !record.noCreditRequired) {
      problems.push(`Licence row for ${record.file} has no author.`);
    }
    if (!record.sourceUrl) problems.push(`Licence row for ${record.file} has no source URL.`);
  }

  for (const row of notUsed) {
    if (!row.reason) problems.push(`Removed row for ${row.model} has no reason.`);
  }

  return { records, notUsed, models, problems };
}
