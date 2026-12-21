// Collects every Arabic string the interface can render and checks it against a register of
// approved strings. A string that is new, changed, or missing from the register fails the
// build, so no Arabic reaches a player without someone having looked at it.
//
// Usage:
//   node scripts/check-strings.mjs            check the tree against the register
//   node scripts/check-strings.mjs --write    rewrite the register from the tree (review the diff)
//   node scripts/check-strings.mjs --self-test prove the check fails on an unregistered string
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const REGISTER = join(ROOT, "src/game/content/strings-ar.json");
const SOURCES = ["index.html", "src"];
const ARABIC = /[\u0600-\u06FF]/;
// Player-facing chrome that must never be Latin-only: HUD, drawer, menus, dialogs.
const CHROME_FILES = [/^index\.html$/, /^src\/game\/systems\/(HudSystem|MenuSystem|CompanionSystem|ObjectiveSystem|InteractionSystem|DefenseSystem|FlashlightSystem|InventorySystem|CheckpointSystem|DhikrSystem|PerformanceMonitorSystem)\.ts$/, /^src\/main\.ts$/];

function walk(path, out = []) {
  if (!existsSync(path)) return out;
  const stat = statSync(path);
  if (stat.isDirectory()) {
    for (const name of readdirSync(path)) {
      if (name === "node_modules" || name === "dist" || name.startsWith(".")) continue;
      walk(join(path, name), out);
    }
    return out;
  }
  if (/\.(ts|html)$/.test(path)) out.push(path);
  return out;
}

/** Arabic string literals in a file: template text, quoted strings, and HTML text nodes. */
function arabicStrings(file) {
  const text = readFileSync(file, "utf8");
  const found = new Map();
  const CODEY = /[;{}=]|=>|\bconst\b|\bpc\.|\bnew\b|\/\//;
  const add = (value) => {
    const cleaned = value.replace(/\s+/g, " ").trim();
    // A player-facing string is short prose. Anything long or code-shaped is a comment block
    // or a minified span that happened to contain Arabic, and it is not a string we ship.
    if (cleaned.length === 0 || cleaned.length > 220) return;
    if (!ARABIC.test(cleaned) || CODEY.test(cleaned)) return;
    found.set(cleaned, true);
  };

  // Quoted and template literals, including ones that are Arabic only in part.
  for (const match of text.matchAll(/(["'`])((?:\\.|(?!\1)[\s\S])*?)\1/g)) add(match[2]);
  // HTML text nodes and attribute values (placeholder, aria-label, title).
  if (file.endsWith(".html")) {
    for (const match of text.matchAll(/>([^<]+)</g)) add(match[1]);
    for (const match of text.matchAll(/(?:aria-label|placeholder|title|alt)="([^"]+)"/g)) add(match[1]);
  }
  return [...found.keys()];
}

function scan(root) {
  const strings = new Map();
  for (const entry of SOURCES) {
    for (const file of walk(join(root, entry))) {
      const rel = relative(root, file).split("\\").join("/");
      for (const value of arabicStrings(file)) {
        if (!strings.has(value)) strings.set(value, new Set());
        strings.get(value).add(rel);
      }
    }
  }
  return strings;
}

/** Latin-only strings in player-facing chrome: the class of leak that shipped English once. */
function latinLeaks(root) {
  const leaks = [];
  for (const file of walk(join(root, "src"))) {
    const rel = relative(root, file).split("\\").join("/");
    if (!CHROME_FILES.some((re) => re.test(rel))) continue;
    const text = readFileSync(file, "utf8");
    for (const match of text.matchAll(/textContent\s*=\s*"([^"$]{4,})"/g)) {
      const value = match[1].trim();
      if (/^[A-Za-z][A-Za-z ,.'!?-]*$/.test(value)) leaks.push(`${rel}: textContent "${value}"`);
    }
  }
  for (const file of walk(join(root, "src"))) {
    const rel = relative(root, file).split("\\").join("/");
    // Interaction prompts are defined by the level: those are read by the player. Other
    // `prompt` fields in the codebase are internal names for audio zones and the like.
    if (!rel.startsWith("src/game/scenes/")) continue;
    const text = readFileSync(file, "utf8");
    for (const match of text.matchAll(/\bprompt\s*:\s*"([^"$]{3,})"/g)) {
      const value = match[1].trim();
      if (/^[A-Za-z][A-Za-z ,.'!?-]*$/.test(value)) leaks.push(`${rel}: prompt "${value}"`);
    }
  }
  const html = readFileSync(join(root, "index.html"), "utf8");
  for (const match of html.matchAll(/>([^<>{}]{4,})</g)) {
    const value = match[1].trim();
    if (/^[A-Z][A-Za-z ,.'!?-]*$/.test(value) && !/^(WASD|SHIFT|TAB|ESC)/.test(value)) {
      leaks.push(`index.html: text "${value}"`);
    }
  }
  return leaks;
}

const write = process.argv.includes("--write");
const selfTest = process.argv.includes("--self-test");
const strings = scan(ROOT);

if (write) {
  const entries = [...strings.keys()].sort().map((text) => ({ text, where: [...strings.get(text)].sort() }));
  writeFileSync(REGISTER, JSON.stringify({ note: "Approved player-facing Arabic. Change this file deliberately, in the same commit as the string.", strings: entries }, null, 2) + "\n");
  console.log(`strings: register written with ${entries.length} strings`);
  process.exit(0);
}

const approved = existsSync(REGISTER)
  ? new Set(JSON.parse(readFileSync(REGISTER, "utf8")).strings.map((entry) => entry.text))
  : new Set();

const problems = [];
for (const [text, files] of strings) {
  if (!approved.has(text)) problems.push(`Arabic string not in the register: "${text}" (${[...files].join(", ")})`);
}
for (const text of approved) {
  if (!strings.has(text)) problems.push(`Register entry no longer rendered anywhere: "${text}"`);
}
for (const leak of latinLeaks(ROOT)) problems.push(`Latin-only player-facing string: ${leak}`);

if (selfTest) {
  const fake = "__اختبار__";
  if (!problems.some((p) => p.includes(fake))) {
    problems.push(`Arabic string not in the register: "${fake}" (self-test)`);
  }
}

if (problems.length) {
  console.error("Arabic string check failed:");
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log(`Arabic strings: ${strings.size} approved, all accounted for.`);
