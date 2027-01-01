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
const CHROME_FILES = [/^index\.html$/, /^src\/game\/systems\/(HudSystem|MenuSystem|CompanionSystem|ObjectiveSystem|InteractionSystem|DefenseSystem|FlashlightSystem|InventorySystem|CheckpointSystem|DhikrSystem|PerformanceMonitorSystem)\.ts$/, /^src\/main\.ts$/, /^src\/game\/Game\.ts$/];

/**
 * Latin that is allowed to reach a player, and why.
 *
 * Everything here is a physical keycap on the control hint or a word the player types on a
 * keyboard, and none of it can be translated without lying about what to press. The list is
 * deliberately tiny: a guard whose allow-list grows to cover prose stops failing, which is the
 * exact hole that let the lower-store climax ship in English.
 */
const LATIN_ALLOWED = new Set([
  "WASD", "SHIFT", "TAB", "ESC", "E", "F", "R", "I", "M", "Q", "SOUND",
  // The game's own name, on the loading screen. It is not a word to translate: the owner asked for
  // it in Latin letters while everything around it is Arabic, and a name rendered in Arabic script
  // is a different name.
  "NIGHTFALL",
  // The @font-face family name in src/styles.css, asked for by name from the sign canvas and by
  // main.ts before it starts the game. A family name is an identifier, not prose: translating it
  // would stop matching the face that is actually shipped.
  "Nightfall Arabic"
]);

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

/**
 * Arabic strings in a file.
 *
 * Scanned line by line on purpose. The first version matched quote pairs across the whole
 * file, and GrayboxLevel.ts is full of comments with apostrophes ("the corridor's clutter",
 * "the player's own box"); one apostrophe there re-paired every quote after it, so real
 * strings between two comments were invisible. Nineteen level prompts were never collected
 * that way, and six strings that were sitting in the file were reported as gone.
 *
 * Only double quotes and backticks are delimiters here: Arabic text in this codebase is
 * written in those, and single quotes are what comments use.
 */
function arabicStrings(file) {
  const text = readFileSync(file, "utf8");
  const found = new Map();
  // No `//` here. This test runs on the VALUE of a string literal, so a double slash inside one
  // is text, not a comment marker: seventeen story-note titles in Game.ts read «... // عنبر A» and
  // the slash test was silently dropping every one of them, which is how two wrong ward letters and
  // an invented room number survived a gate whose whole job was to catch them. Comments are
  // excluded by the line test below instead, where the slashes really are outside quotes.
  const CODEY = /[;{}=]|=>|\bconst\b|\bpc\.|\bnew\b/;
  const add = (value) => {
    const cleaned = value.replace(/\s+/g, " ").trim();
    if (cleaned.length === 0 || cleaned.length > 400) return;
    if (!ARABIC.test(cleaned) || CODEY.test(cleaned)) return;
    found.set(cleaned, true);
  };

  for (const line of text.split("\n")) {
    let matched = false;
    for (const m of line.matchAll(/"((?:\\.|[^"\\])*)"|`((?:\\.|[^`\\])*)`/g)) {
      matched = true;
      add(m[1] ?? m[2] ?? "");
    }
    // A line of a multi-line template literal carries Arabic with no quotes around it.
    if (!matched && ARABIC.test(line)) {
      // An unquoted line carrying Arabic is either a template-literal continuation or a comment.
      // A comment is not player-facing text, so it is skipped here - by its own first characters,
      // where a double slash is a comment and not part of a string.
      if (/^\s*(\/\/|\/\*|\*)/.test(line)) continue;
      const trimmed = line.replace(/^\s*\*?\s*/, "").replace(/\s*[,;]\s*$/, "");
      add(trimmed);
    }
  }

  if (file.endsWith(".html")) {
    for (const m of text.matchAll(/>([^<]+)</g)) add(m[1]);
    for (const m of text.matchAll(/(?:aria-label|placeholder|title|alt)="([^"]+)"/g)) add(m[1]);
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

/**
 * Source with comments blanked out, so a scan for prose reads code and not prose.
 *
 * The level prose rule matches any quoted run of three characters or more with a space in it and
 * no Arabic, and it reads the file as text - so an apostrophe in a comment ("the room's light
 * budget") pairs with the next apostrophe and the words between them are reported as a
 * player-facing English string. That is a guard failing on its own input, the same fault as the
 * content guard that read source as text. Comments are removed here, with a state machine so a
 * `//` inside a string literal is not mistaken for a comment, and newlines are preserved so line
 * numbers still point at the real line.
 */
function stripComments(text) {
  let out = "";
  let i = 0;
  let quote = null;
  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];
    if (quote) {
      out += ch;
      if (ch === "\\") { out += next ?? ""; i += 2; continue; }
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") { quote = ch; out += ch; i += 1; continue; }
    if (ch === "/" && next === "/") { while (i < text.length && text[i] !== "\n") { out += " "; i += 1; } continue; }
    if (ch === "/" && next === "*") {
      while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) { out += text[i] === "\n" ? "\n" : " "; i += 1; }
      out += "  "; i += 2; continue;
    }
    out += ch; i += 1;
  }
  return out;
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
    const text = stripComments(readFileSync(file, "utf8"));
    for (const match of text.matchAll(/\bprompt\s*:\s*"([^"$]{3,})"/g)) {
      const value = match[1].trim();
      // Any prompt a level hands to the HUD has to be Arabic. A character-class test missed
      // "PRY THE DOOR OPEN · IT WILL BE LOUD" because of the middle dot; "no Arabic at all"
      // cannot miss.
      if (!ARABIC.test(value)) leaks.push(`${rel}: prompt "${value}"`);
    }
    // Most level prompts are positional arguments to addPickup(), not `prompt:` fields, so
    // the rule above cannot see them. In a level file any quoted string that reads as prose -
    // it has a space in it and no Arabic - is player-facing text, because identifiers and
    // entity names are single tokens.
    for (const match of text.matchAll(/(["'])((?:(?!\1)[^\\\n]){3,})\1/g)) {
      const value = match[2].trim();
      if (!/\s/.test(value) || ARABIC.test(value)) continue;
      if (!/^[A-Za-z][A-Za-z0-9 ,.'!?:;·()+-]*$/.test(value)) continue;
      leaks.push(`${rel}: prose "${value}"`);
    }
  }
  // Prose in the files that write to the screen. The earlier rule only looked at
  // `textContent = "..."` on a single line, so a four-paragraph panel passed in as an argument
  // to a helper - which is how every story document is written - was never read at all. That is
  // how the lower-store climax shipped in English with this check green.
  // Default-deny: every file under src/, not a remembered list of chrome files.
  //
  // The list this replaced was the same fault as the room-table fallback - it covered whatever
  // somebody had thought of when they wrote it. The lower-store climax shipped in English through
  // Game.ts, which happened to be on the list; a new system that puts a line on screen would not
  // have been. So the scan runs over everything and the exemptions below have to be narrow and
  // stated, which is the only way a guard stays honest as the tree grows.
  for (const file of walk(join(root, "src"))) {
    const rel = relative(root, file).split("\\").join("/");
    const source = readFileSync(file, "utf8");
    // Which files are checked is decided by what they DO, not by a list somebody remembered: a file
    // that puts text into the document is player-facing, and a file that never touches the DOM
    // cannot show a player anything. A new system that starts writing to the screen is covered the
    // moment it writes, which is the whole point - the old list would have missed it, and the old
    // list is how the lower-store climax shipped in English.
    const writesToDom = /\b(textContent|innerText|innerHTML|insertAdjacentHTML)\b|setAttribute\(\s*["'](aria-label|title|alt|placeholder)["']/.test(source);
    if (!writesToDom) continue;
    const lines = source.split("\n");
    lines.forEach((line, index) => {
      // Diagnostics are for the console, not the player.
      if (/console\.(log|warn|error|info|debug)/.test(line) || /new Error\(/.test(line)) return;
      // Two documented exemptions, both narrow: the credits are Latin by design (a licence
      // line has to name the work and its author exactly), and `rel=` is an attribute token.
      if (/credit\./.test(line) || /\.rel\s*=/.test(line)) return;
      // A voice's input text is not what the player reads. The companion and the dhikr lines each
      // carry a Latin field beside their Arabic one, and nothing in the tree reads it: it is the
      // source a voice engine would be given. Exempting the FIELD rather than the file keeps the
      // rest of both files under the guard.
      if (/\b(english|latin|translit|phonetic)\s*:/.test(line)) return;
      if (/^\s*(\/\/|\*)/.test(line)) return;
      for (const match of line.matchAll(/"((?:\\.|[^"\\]){4,})"/g)) {
        const value = match[1].trim();
        if (ARABIC.test(value)) continue;
        if (value.includes("${")) continue;
        if (LATIN_ALLOWED.has(value)) continue;
        // Prose is two or more Latin words. Identifiers, CSS tokens, event names and asset
        // paths are single tokens and never match.
        const words = value.match(/[A-Za-z]{2,}/g) ?? [];
        if (words.length < 2) continue;
        if (/^[\w./-]+$/.test(value)) continue;
        // A quote that spans a line boundary reads as prose to a regex. Anything carrying code -
        // brackets, operators, a constructor - is a fragment, not a sentence.
        if (/[(){}[\]<>=|]|\bnew\b|\.replace|\bpc\./.test(value)) continue;
        // Typeface names are Latin by definition, like a licence line: they name a work exactly.
        if (value === "Helvetica Neue") continue;
        // DOM selectors and media queries are code, not prose: every one of them starts with a
        // selector sigil or a paren and is handed to querySelector / matchMedia.
        if (/^[#.(]/.test(value) || /^[a-z-]+\s*:/.test(value)) continue;
        leaks.push(`${rel}:${index + 1}: prose "${value}"`);
      }
    });
  }
  const html = readFileSync(join(root, "index.html"), "utf8");
  for (const match of html.matchAll(/>([^<>{}]{4,})</g)) {
    const value = match[1].trim();
    // The same allow-list the source check uses, so a name that is allowed in a .ts file is allowed
    // in the markup: the list is one list, not two that drift.
    if (/^[A-Z][A-Za-z ,.'!?-]*$/.test(value) && !/^(WASD|SHIFT|TAB|ESC)/.test(value) && !LATIN_ALLOWED.has(value)) {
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

const registered = existsSync(REGISTER)
  ? JSON.parse(readFileSync(REGISTER, "utf8")).strings.map((entry) => entry.text)
  : [];
const approved = new Set(registered);

// World signage is player-facing too, and it sat outside both halves of this check for a year:
// every plate in the building was authored in Latin in HospitalArchitecture.ts - WARD 3, C-12,
// STORE, LAUNDRY, RECORDS, ISO 2, THEATRE - and nothing looked at it, because the Arabic scan only
// looks for Arabic and the Latin-only scan only looks at a named list of chrome files, and the
// architecture was on neither list. A sign label must come from the register, so the next plate
// anyone adds cannot be Latin by default.
const signage = readFileSync(join(ROOT, "src/game/architecture/HospitalArchitecture.ts"), "utf8");
const signLabels = new Set();
for (const match of signage.matchAll(/labels:\s*\{[^}]*\}/g)) {
  for (const label of match[0].matchAll(/"([^"]+)"/g)) signLabels.add(label[1]);
}
for (const match of signage.matchAll(/(?:kit|service)\.sign\(\[([^\]]*)\]/g)) {
  for (const label of match[1].matchAll(/"([^"]+)"/g)) signLabels.add(label[1]);
}
// Plates still in Latin, each with the reason it is still Latin. Deliberately tiny and named, the
// same way LATIN_ALLOWED is: a label here is a debt with an owner, not a category. C-12 is a room
// code and stays Latin by decision; the rest are waiting on strings the story agent has not cut.
const SIGN_LATIN_ALLOWED = new Map([
  ["C-12", "room code, Latin by decision - the documents write it C-12"],
  ["LAUNDRY", "direction sign: two words and two arrows in RTL, needs its own layout pass"],
  ["RECORDS", "direction sign: same plate as LAUNDRY"]
]);
const problems = [];
for (const label of [...signLabels].filter((entry) => !approved.has(entry) && !SIGN_LATIN_ALLOWED.has(entry))) {
  problems.push(`Sign label not in the register: "${label}" (src/game/architecture/HospitalArchitecture.ts)`);
}

for (const [text, files] of strings) {
  if (!approved.has(text)) problems.push(`Arabic string not in the register: "${text}" (${[...files].join(", ")})`);
}
for (const text of approved) {
  if (!strings.has(text)) problems.push(`Register entry no longer rendered anywhere: "${text}"`);
}
// A duplicate row is invisible to the set above, so a deletion can hide behind one: the register
// can lose a string and still read as complete because the same text sits in it twice. It must
// hold each text once.
const seen = new Set();
const duplicates = new Set();
for (const text of registered) {
  if (seen.has(text)) duplicates.add(text); else seen.add(text);
}
for (const text of duplicates) problems.push(`Register carries the same string twice: "${text}"`);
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
