#!/usr/bin/env node
/**
 * verify-character.mjs — check a character in a running build, not in a report.
 *
 * The importer's report says what the file contains. This says what the game did with
 * it: whether the GLB loaded, whether the skeleton and clips came through, and what the
 * runtime resolved each animation state to. A file can pass every offline check and
 * still fail to appear, which is the failure this catches.
 *
 * Usage: node scripts/verify-character.mjs [monsterId ...] [--url http://localhost:5173/]
 *
 * Needs the dev server already running (`npm run dev`). Exits non-zero if a model did
 * not load or if a required clip did not resolve.
 */

import fs from "node:fs";
import process from "node:process";
import puppeteer from "puppeteer-core";

const args = process.argv.slice(2);
const urlIndex = args.indexOf("--url");
const url = urlIndex >= 0 ? args[urlIndex + 1] : "http://localhost:5173/";
const ids = args.filter((arg, index) => !arg.startsWith("--") && index !== urlIndex + 1);
const wanted = ids.length ? ids : ["stalker"];
const OUT = "/tmp/nightfall-verify";
fs.mkdirSync(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: [
    "--no-sandbox",
    "--disable-setuid-sandbox",
    "--disable-dev-shm-usage",
    "--enable-unsafe-swiftshader",
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--autoplay-policy=no-user-gesture-required",
    "--mute-audio"
  ]
});

const problems = [];
const monsterLines = [];
const page = await browser.newPage();
page.on("pageerror", (error) => problems.push(`PAGEERROR ${error.message}`));
page.on("console", (message) => {
  const text = message.text();
  if (text.includes("[monsters]")) { monsterLines.push(text); console.log(`  console: ${text}`); }
  if (message.type() === "error") problems.push(`CONSOLE_ERROR ${text}`);
});
page.on("response", (response) => {
  if (response.status() >= 400) problems.push(`HTTP_${response.status()} ${response.url()}`);
});

await page.setViewport({ width: 1280, height: 720 });
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 120000 });
await page.waitForFunction("Boolean(window.__nightfall && window.__nightfall.monsters)", { timeout: 90000 });

await page
  .waitForFunction(
    `window.__nightfall.monsters.status.filter((m) => m.modelLoaded).length >= ${wanted.length}`,
    { timeout: 60000 }
  )
  .catch(() => problems.push(`only ${"some"} models loaded within 60s`));

await new Promise((resolve) => setTimeout(resolve, 1500));
const status = await page.evaluate(() => window.__nightfall.monsters.status);
await page.screenshot({ path: `${OUT}/characters.png` });
await browser.close();

console.log(JSON.stringify(status, null, 2));

for (const id of wanted) {
  const entry = status.find((monster) => monster.id === id);
  // The Stalker is mounted by StalkerAISystem rather than spawned from the roster, so a
  // missing roster entry is not a failure; the console line below is the evidence.
  if (entry && !entry.modelLoaded) problems.push(`${id}: model did not load`);
  // The runtime logs what each behaviour state resolved to; that log is the evidence
  // that the clip names survived the import, so read it rather than trusting the file.
  const line = monsterLines.find((text) => text.startsWith(`[monsters] ${id}: clips`));
  if (!line) { problems.push(`${id}: the runtime never logged its clip mapping`); continue; }
  for (const state of ["idle", "move", "hunt"]) {
    const match = line.match(new RegExp(`${state}=(\\S+)`));
    if (!match || match[1] === "MISSING") problems.push(`${id}: ${state} unresolved (${line})`);
  }
}

console.log(`\nscreenshot: ${OUT}/characters.png`);
if (problems.length) {
  console.error(`\n${problems.length} problem(s):`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exitCode = 1;
} else {
  console.log("all requested characters loaded with their clips");
}
