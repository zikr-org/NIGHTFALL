/**
 * Walk the route and say which beats fire.
 *
 *   node scripts/route-audit.mjs dir:/built-dir
 *
 * Not a frame and not a probe of one system: it drives the game's own interaction path for every
 * pickup in the level - move the player into range, then set the same flag the interact key sets -
 * and reads back what the player would see: the objective line, the step list, the inventory count
 * and the C-12 call. A beat that does not fire is named with its id and its prompt.
 */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const dir = process.argv[2].slice(4);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".webp": "image/webp" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent(req.url.split("?")[0]);
  const file = path.join(dir, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end("no"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
const page = await browser.newPage();
// Small viewport: the rasteriser is the clock in this rig, and this audit reads state, not pixels.
await page.setViewport({ width: 64, height: 96, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded", timeout: 40000 });
for (let i = 0; i < 60; i++) {
  const ok = await page.evaluate(() => Boolean(window.__nightfall?.app?.__shellReady)).catch(() => false);
  if (ok) break;
  await new Promise((r) => setTimeout(r, 1000));
}
const read = () => page.evaluate(() => {
  const nf = window.__nightfall;
  const text = (sel) => document.querySelector(sel)?.textContent?.trim() ?? "";
  const inv = nf.inventory;
  const items = inv?.items ? Object.keys(inv.items) : (Array.isArray(inv?.list) ? inv.list.map((i) => i.id ?? i) : []);
  return {
    objective: text("#objective"),
    steps: text("#objective-progress"),
    count: text("#objective-count"),
    prompt: text("#interaction-prompt"),
    inventory: items.length ? items.join(",") : "",
    escaped: Boolean(nf.objectives?.isComplete)
  };
});
const before = await read();
const pickups = await page.evaluate(() => {
  const list = window.__nightfall?.interactions?.pickups ?? [];
  return list.map((p) => ({
    id: p.id, prompt: p.prompt, radius: p.radius,
    pos: p.entity ? [p.entity.getPosition().x, p.entity.getPosition().y, p.entity.getPosition().z] : null
  }));
});
console.log(`[route] ${pickups.length} pickup(s) in the level`);
console.log(`[route] at spawn: objective "${before.objective}" | inventory "${before.inventory || "(empty)"}"`);
const results = [];
for (const p of pickups) {
  if (!p.pos) { results.push({ ...p, fired: "no entity" }); continue; }
  const stateBefore = await read();
  // Drive the game's own path, but in one step: the target is found from the camera's forward
  // vector, so putting the player in range is not enough - the camera has to be looking at it, and
  // the follow camera overwrites the camera every frame. So position the player, aim the camera at
  // the pickup, raise the same flag the interact key raises, and call the system's own update()
  // synchronously before any frame can move the camera again.
  await page.evaluate((pos) => {
    const nf = window.__nightfall;
    nf.player.setPosition(pos[0], pos[1], pos[2]);
    const target = new nf.pc.Vec3(pos[0], pos[1], pos[2]);
    const eye = new nf.pc.Vec3(pos[0], pos[1] + 1.6, pos[2] + 1.2);
    nf.camera.setPosition(eye);
    nf.camera.lookAt(target);
    nf.interactions.pendingInteraction = true;
    nf.interactions.update();
  }, p.pos).catch((error) => errors.push(`drive ${p.id}: ${error.message}`));
  await new Promise((r) => setTimeout(r, 250));
  const stateAfter = await read();
  const changed = stateAfter.objective !== stateBefore.objective || stateAfter.steps !== stateBefore.steps
    || stateAfter.inventory !== stateBefore.inventory || stateAfter.escaped !== stateBefore.escaped;
  results.push({ id: p.id, prompt: p.prompt, fired: changed ? "yes" : "NO", objective: stateAfter.objective, inventory: stateAfter.inventory });
}
for (const r of results) {
  console.log(`  ${r.fired === "yes" ? "fired" : "MISS "} ${r.id.padEnd(22)} "${r.prompt ?? ""}"${r.objective ? ` -> objective "${r.objective}"` : ""}`);
}
const after = await read();
console.log(`\n[route] final: objective "${after.objective}" | escaped ${after.escaped}`);
console.log(`[route] steps:\n${after.steps.split("\n").map((l) => `    ${l}`).join("\n")}`);
const misses = results.filter((r) => r.fired !== "yes");
console.log(`[route] ${results.length - misses.length}/${results.length} fired, ${misses.length} did not`);
if (errors.length) console.log(`[route] page errors: ${errors.slice(0, 3).join(" | ")}`);
await browser.close(); server.close();
if (misses.length) process.exit(1);
