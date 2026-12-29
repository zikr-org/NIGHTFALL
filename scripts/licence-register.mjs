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
 * `status` decides what a row is. The register uses five: in_use and in_use_placeholder are
 * credited (a placeholder is marked as placeholder art), removed and rejected_for_now are
 * not credited and are explained with their reason, and pending_login is a model we have not
 * got yet, so it is neither credited nor explained and must not fail the build. A row with no
 * status column is treated as in_use, which is what the project-generated register uses.
 */

const MODEL_FILE = /\.(glb|gltf|fbx|obj)$/i;

/**
 * The identity of a model in the register: its filename, without the folder it sits in.
 *
 * Rows name files, not folders - the register was written for a flat public/models and the props
 * arrived later under public/models/props - so two rows can describe one asset, and one asset must
 * still resolve to one row.
 */
function fileKey(file) {
  return (file || "").trim().toLowerCase().split("/").pop();
}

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
  // An owner-supplied body has no page to link to and nobody to credit but the person who
  // already owns the game. Crediting him to himself in his own credits screen reads oddly, so
  // the line says where the file came from instead of pretending it has an author and a URL.
  if (!record.sourceUrl && !record.licenceUrl) return `${record.title} - supplied by the project owner`;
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

/**
 * The six statuses the register uses.
 *
 * credited: the model ships, so it is on the credits screen. A placeholder ships too, but the
 * panel says it is placeholder art.
 * source: the file is not in the build, but its content is - a clip library the animations were
 * authored from, hair merged into a body, a body recorded ahead of the swap. It is credited,
 * because the credit is owed for what is on screen, and the reason says what it built.
 * explained: not in the game, so it is never credited - only explained, with its reason.
 * pending_login: a model we have not got, behind a login we cannot pass. It is neither
 * credited nor explained, and it must not fail the build.
 */
export const STATUSES = {
  in_use: "credited",
  in_use_placeholder: "credited",
  source: "credited",
  pending_login: "pending",
  rejected_for_now: "explained",
  removed: "explained"
};

/** Models that are in the game, and therefore must be credited. */
export function readRegister(modelsDir) {
  const credited = readRows(modelsDir)
    .filter((row) => STATUSES[row.status] === "credited")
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
        projectOwned: isProjectOwned(row.licence),
        // Placeholder art ships, so it is credited, but the panel says what it is.
        placeholder: row.status === "in_use_placeholder",
        status: row.status
      };
      // The canonical credit line, in the form the register specifies. The panel renders it
      // with links but carries this exact string as the row's accessible name, and the build
      // guard asserts the string is in the bundle.
      record.line = creditLine(record);
      return record;
    })
    .filter((record) => record.title);

  // Two registers may both list the same asset: the props carry a row in register-r4 and were
  // also delivered as their own CSV. One asset is one credit line, so the first register
  // alphabetically wins here and registerProblems() reports the duplicate only if the two rows
  // disagree about the licence. Rendering the same asset twice would be a worse outcome than
  // picking one, and stopping the build over two rows that agree with each other is worse than
  // both.
  const byKey = new Map();
  const unique = [];
  for (const record of credited) {
    const key = fileKey(record.file);
    if (key) {
      if (byKey.has(key)) continue;
      byKey.set(key, record);
    }
    unique.push(record);
  }
  return unique;
}

/**
 * Models that were reviewed and are not in the game: removed, or rejected for now. They must
 * not be credited, and their reason is shown so the decision is on the record.
 */
export function readNotUsed(modelsDir) {
  return readRows(modelsDir)
    .filter((row) => STATUSES[row.status] === "explained")
    .map((row) => ({ model: row.model_title, author: row.author, reason: row.reason, status: row.status }))
    .filter((row) => row.model);
}

/** Rows for models we do not have yet. They are neither credited nor explained. */
export function readPending(modelsDir) {
  return readRows(modelsDir).filter((row) => STATUSES[row.status] === "pending");
}

/**
 * Model files that are actually in the build, at any depth under the models directory.
 *
 * This used to read the top level only, so an entire subfolder could ship with no licence row
 * while the guard reported zero problems on a folder it never opened. A guard that cannot see a
 * directory is worse than no guard, because it produces the sentence "0 problems" about work it
 * did not do.
 */
export function shippedModels(modelsDir) {
  if (!existsSync(modelsDir)) return [];
  const found = [];
  const walk = (dir, prefix) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        // The register itself lives under the models directory and is not a model.
        if (entry.name.toLowerCase() === "licences") continue;
        walk(join(dir, entry.name), `${prefix}${entry.name}/`);
        continue;
      }
      if (MODEL_FILE.test(entry.name)) found.push(`${prefix}${entry.name}`);
    }
  };
  walk(modelsDir, "");
  return found.sort();
}

/** Problems that must fail the build, in the words the person adding a model needs. */
export function registerProblems(modelsDir) {
  const records = readRegister(modelsDir);
  const notUsed = readNotUsed(modelsDir);
  const models = shippedModels(modelsDir);
  const problems = [];

  // One model file, one row. A role is a category here (many rows share "dressing"), so the
  // file is the thing that has to be unique, and it is unique by filename rather than by path
  // because a row may name a file without the folder it sits in.
  const byFile = new Map();
  for (const record of records) {
    const key = fileKey(record.file);
    // A "source" row is an upstream pack we BUILD from - an animation library, for instance - and
    // it ships no file of its own, so it has no name to be unique by. It still needs its licence
    // and its URL, which the checks below enforce; what it does not need is a file in public/models.
    if (!key) {
      if (record.status === "source") continue;
      problems.push(`Licence row for ${record.title} has no file name.`);
      continue;
    }
    byFile.set(key, record);
  }

  // A second row for the same file is only a problem when it says something different. Two
  // registers listing one asset is a normal state - it happened tonight with the props - and a
  // guard that stops the build over two rows that agree with each other is worse than no guard,
  // because the person it stops has to work around it to find out whether anything else is wrong.
  // When they disagree, the disagreement is named field by field rather than resolved silently.
  const firstRow = new Map();
  for (const row of readRows(modelsDir)) {
    const key = fileKey(row.planned_file || row.file || "");
    if (!key) continue;
    const facts = {
      licence: (row.licence || "").trim().toLowerCase(),
      author: (row.author || "").trim().toLowerCase(),
      status: (row.status || "in_use").toLowerCase()
    };
    const first = firstRow.get(key);
    if (!first) { firstRow.set(key, { row, facts }); continue; }
    const differing = Object.keys(facts).filter((field) => facts[field] !== first.facts[field]);
    if (differing.length === 0) continue;
    const describe = (entry) => differing
      .map((field) => `${field} ${entry.row[field] || "(blank)"}`)
      .join(", ");
    problems.push(`Two licence rows for ${key} disagree: ${first.row.register} says ${describe(first)}, ${row.register} says ${describe({ row })}.`);
  }

  // Both registers are read here, so a delivered file never fails because its row lives in a
  // different CSV from the one someone expected.
  //
  // A row names the file, not the folder it sits in: the register was written for a flat
  // public/models and the props arrived later in public/models/props. So a model matches a row by
  // its path under public/models or by its bare filename. If two models share a filename, the row
  // can only be describing one of them, and that is reported rather than silently credited twice.
  const baseCounts = new Map();
  for (const model of models) {
    const base = model.toLowerCase().split("/").pop();
    baseCounts.set(base, (baseCounts.get(base) || 0) + 1);
  }
  for (const model of models) {
    const key = model.toLowerCase();
    const base = key.split("/").pop();
    if (baseCounts.get(base) > 1) {
      problems.push(`Two model files share the filename ${base}, so one licence row cannot describe both: ${model}`);
      continue;
    }
    if (!byFile.has(key) && !byFile.has(base)) {
      problems.push(`Model has no in_use licence row in public/models/licences: ${model}`);
    }
  }
  for (const row of readRows(modelsDir)) {
    if (!STATUSES[row.status]) {
      problems.push(`Licence row for ${row.model_title || row.planned_file} has an unknown status: ${row.status}`);
    }
  }

  for (const record of records) {
    if (!record.title) problems.push(`Licence row for ${record.file} has no title.`);
    if (!record.licence) problems.push(`Licence row for ${record.file} has no licence.`);
    // An owner-supplied file arrived as an archive from the person who owns the game: there is no
    // author page and no source page to point at, so neither is missing, and demanding one invites
    // a made-up link. What such a row must carry instead is the fact that it is owner-supplied,
    // which its licence text says.
    const ownerSupplied = !record.sourceUrl && !record.licenceUrl && /owner-supplied/i.test(record.licence || "");
    // CC0 asks for nothing, so a missing author there is not a licensing failure.
    if (!record.author && !record.noCreditRequired && !ownerSupplied) {
      problems.push(`Licence row for ${record.file} has no author.`);
    }
    if (!record.sourceUrl && !ownerSupplied) problems.push(`Licence row for ${record.file} has no source URL.`);
  }

  for (const row of notUsed) {
    if (!row.reason) problems.push(`Row marked ${row.status} for ${row.model} has no reason.`);
  }

  return { records, notUsed, models, problems };
}
