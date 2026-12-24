/**
 * The scene census: what the built world actually contains.
 *
 * Every gate in this project checks source text; none of them notices the world getting smaller.
 * This one walks a built harness bundle, counts entities and mesh instances, and records every
 * material name with its count - the full list, not a top-N, because the meshes that went missing
 * tonight were small counts among hundreds and would not have survived a cut.
 *
 *   node scripts/scene-census.mjs --dir <built-dir> --bless     write the baseline
 *   node scripts/scene-census.mjs --dir <built-dir>             compare against the baseline
 *
 * It fails loudly when it cannot find the tree or the scene handle. An empty result that reads as
 * a pass is the way this kind of check dies, so there is no path here that returns "ok" without
 * having counted something.
 */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile, writeFile, mkdir, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { launchGuarded } from "./lib/browser-guard.mjs";
import { measureDir } from "./model-geometry.mjs";

const args = process.argv.slice(2);
const dir = args[args.indexOf("--dir") + 1];
const bless = args.includes("--bless");
// The rasteriser is the clock in this harness, so the viewport is a speed control. Counts are
// entities, meshes and material names, which do not depend on pixels; a smaller viewport keeps a
// run inside a two-minute call, and a run at it is compared against the same baseline.
const viewportArg = args.includes("--viewport") ? args[args.indexOf("--viewport") + 1].split("x").map(Number) : [390, 844];
const timeoutArg = args.includes("--timeout") ? Number(args[args.indexOf("--timeout") + 1]) : 180;
const BASELINE = "data/scene-census-baseline.json";

if (!dir || dir.startsWith("--")) {
  console.error("[census] FAIL no --dir given. This check cannot count a tree it was not told about.");
  process.exit(2);
}
if (!existsSync(path.join(dir, "index.html"))) {
  console.error(`[census] FAIL ${dir} has no index.html. Build it before counting it.`);
  process.exit(2);
}

// The engine identity, asserted rather than reported. PlayCanvas ships a debug build whose internal
// asserts are stripped from the production one; a harness resolving the debug entry renders a
// different engine from the one the player gets, and every number it produces looks fine. One
// debug-only string is enough to tell them apart.
const assetDir = path.join(dir, "assets");
const jsAssets = (await readdir(assetDir).catch(() => [])).filter((f) => f.endsWith(".js"));
if (!jsAssets.length) {
  console.error(`[census] FAIL no JavaScript assets under ${assetDir}. Nothing to count and no engine to identify.`);
  process.exit(2);
}
let debugEngine = false;
for (const file of jsAssets) {
  const text = await readFile(path.join(assetDir, file), "utf8");
  if (text.includes("does not match already set streams")) debugEngine = true;
}
if (debugEngine) {
  console.error("[census] FAIL the bundle under test carries PlayCanvas's DEBUG engine - its asserts are not in the shipped engine, so anything measured here is measured on a different engine from the player's.");
  process.exit(6);
}
console.log(`[census] engine: production playcanvas (${jsAssets.length} js asset(s), no debug-only assert present)`);

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent(req.url.split("?")[0]);
  const file = path.join(dir, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end("no"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}/`;

const browser = await launchGuarded({
  executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"]
});
const page = await browser.newPage();
await page.setViewport({ width: viewportArg[0], height: viewportArg[1], deviceScaleFactor: viewportArg[0] < 200 ? 1 : 2, isMobile: true, hasTouch: true });
let crashed = null;
page.on("pageerror", (e) => { crashed = e.message; });
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });

let ready = false;
for (let i = 0; i < 45; i++) {
  ready = await page.evaluate(() => Boolean(window.__nightfall && window.__nightfall.app)).catch(() => false);
  if (ready) break;
  await new Promise((r) => setTimeout(r, 2000));
}
if (!ready) {
  console.error(`[census] FAIL no scene handle after 90 s${crashed ? ` (page error: ${crashed})` : ""}. A harness bundle is required; a production bundle strips the handle.`);
  await browser.close(); server.close();
  process.exit(3);
}
// Count when the scene says it is finished, not at a second: the prop bake merges six meshes into
// the shell and a fixed wait landed inside it, reporting them missing. The timeout is a backstop
// and its message says so.
let finished = false;
const deadline = Date.now() + timeoutArg * 1000;
while (Date.now() < deadline) {
  finished = await page.evaluate(() => Boolean(window.__nightfall?.app?.__shellReady)).catch(() => false);
  if (finished) break;
  await new Promise((r) => setTimeout(r, 1000));
}
if (!finished) {
  console.error(`[census] FAIL the shell never reported ready within ${timeoutArg} s (timeout backstop, not the completion signal). Counting now would be counting a half-built scene.`);
  await browser.close(); server.close();
  process.exit(5);
}
console.log("[census] shell ready");

// Count with every creature loaded. Deferred models add their own hierarchies when they arrive,
// so a count taken at spawn measures where the player is standing rather than what the build is.
await page.evaluate(() => { window.__nightfall?.monsters?.loadAll?.(); }).catch(() => {});

// Wait for the count to settle rather than for a fixed number of seconds. loadAll only starts
// the loads and each model finishes on its own callback, so a fixed wait counts a scene that is
// still growing - it produced 13 phantom changes on one run and passed on the next. Two identical
// reads 2.5 s apart, with a floor so the first read is never taken before the models have begun.
const settleFloor = Date.now() + 8000;
let previous = null;
let stable = 0;
let settledAt = 0;
while (Date.now() < deadline) {
  const reading = await page.evaluate(() => {
    const app = window.__nightfall?.app;
    if (!app) return null;
    let entities = 0;
    let meshes = 0;
    const walk = (n) => {
      entities += 1;
      const mi = n.render?.meshInstances;
      if (mi) meshes += mi.length;
      for (const c of n.getChildren()) walk(c);
    };
    walk(app.root);
    return `${entities}/${meshes}`;
  }).catch(() => null);
  if (reading && reading === previous && Date.now() > settleFloor) {
    stable += 1;
    if (stable >= 2) { settledAt = Date.now(); break; }
  } else {
    stable = 0;
  }
  previous = reading;
  await new Promise((r) => setTimeout(r, 2000));
}
if (!settledAt) {
  console.error(`[census] FAIL the scene never settled within ${timeoutArg} s. Counting a scene that is still growing is how this check reports phantom changes.`);
  await browser.close(); server.close();
  process.exit(7);
}
console.log(`[census] settled at ${previous} (entity/mesh) after ${Math.round((Date.now() - settleFloor + 8000) / 100) / 10} s`);

// Triangles, read off the shipped GLBs. A census that counts entities and meshes but not triangles
// would have passed a 76-triangle garment without a murmur, which is exactly what happened.
const modelsDir = path.join(dir, "models");
const geo = existsSync(modelsDir) ? measureDir(modelsDir) : { rows: [], bad: [] };
let geoTotal = 0;
for (const g of geo.rows) {
  geoTotal += g.tris;
  console.log(`[census] geometry: ${g.file} ${g.tris} tris, ${g.verts} verts, ${g.meshes} meshes`);
}
console.log(`[census] geometry: ${geo.rows.length} model(s), ${geoTotal} triangles in total`);
const geoFaults = [...geo.bad.map((b) => `${b.file} unreadable: ${b.message}`), ...geo.rows.filter((g) => g.tris === 0).map((g) => `${g.file} has 0 triangles`)];
if (geoFaults.length) {
  console.error(`[census] FAIL ${geoFaults.length} geometry fault(s):`);
  for (const f of geoFaults) console.error(`  ${f}`);
  process.exit(8);
}

const census = await page.evaluate(() => {
  const app = window.__nightfall.app;
  const all = [];
  const walk = (n) => { all.push(n); for (const c of n.getChildren()) walk(c); };
  walk(app.root);
  let meshes = 0;
  const materials = {};
  for (const n of all) {
    const mi = n.render?.meshInstances;
    if (!mi) continue;
    for (const m of mi) {
      meshes++;
      const name = m.material?.name || "(unnamed)";
      materials[name] = (materials[name] ?? 0) + 1;
    }
  }
  return { entities: all.length, meshes, materials };
});
await browser.close(); server.close();

if (!census.entities || !census.meshes) {
  console.error(`[census] FAIL counted ${census.entities} entities and ${census.meshes} meshes. An empty scene is a failure, not a pass.`);
  process.exit(4);
}
const sorted = Object.fromEntries(Object.entries(census.materials).sort((a, b) => (a[0] < b[0] ? -1 : 1)));
const out = { entities: census.entities, meshes: census.meshes, materials: sorted, names: Object.keys(sorted).length };

if (bless) {
  await mkdir(path.dirname(BASELINE), { recursive: true });
  await writeFile(BASELINE, `${JSON.stringify(out, null, 2)}\n`);
  console.log(`[census] blessed ${BASELINE}: ${out.entities} entities, ${out.meshes} meshes, ${out.names} material names`);
  process.exit(0);
}

if (!existsSync(BASELINE)) {
  console.error(`[census] FAIL no baseline at ${BASELINE}. Bless one deliberately: node scripts/scene-census.mjs --dir ${dir} --bless`);
  process.exit(2);
}
const base = JSON.parse(await readFile(BASELINE, "utf8"));
const problems = [];
for (const [name, count] of Object.entries(base.materials)) {
  const now = sorted[name] ?? 0;
  if (now < count) problems.push(`material "${name}": ${count} -> ${now}`);
}
for (const name of Object.keys(sorted)) {
  if (!(name in base.materials)) problems.push(`material "${name}": new, ${sorted[name]} instance(s)`);
}
if (out.meshes < base.meshes) problems.push(`mesh instances: ${base.meshes} -> ${out.meshes}`);
if (out.entities < base.entities) problems.push(`entities: ${base.entities} -> ${out.entities}`);
if (out.meshes > base.meshes) problems.push(`mesh instances: ${base.meshes} -> ${out.meshes} (scene grew; re-bless deliberately if intended)`);
if (out.entities > base.entities) problems.push(`entities: ${base.entities} -> ${out.entities} (scene grew; re-bless deliberately if intended)`);

if (problems.length) {
  console.error(`[census] FAIL ${problems.length} change(s) against ${BASELINE}:`);
  for (const p of problems.slice(0, 40)) console.error(`  ${p}`);
  console.error(`[census] A drop is a fault until a person says otherwise. If the change is intended, re-bless: node scripts/scene-census.mjs --dir ${dir} --bless, and review the baseline diff in the commit.`);
  process.exit(1);
}
console.log(`[census] ok: ${out.entities} entities, ${out.meshes} meshes, ${out.names} material names, matching ${BASELINE}`);
