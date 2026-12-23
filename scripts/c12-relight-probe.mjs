/**
 * Does the C-12 relight fire, and does it start the nurse's round?
 *
 *   node scripts/c12-relight-probe.mjs dir:/built-dir
 *
 * The rig runs at a frame or two a second with dt clamped, so eight game seconds of relight is a
 * minute of wall clock and the renderer does not survive that. So the relight is stepped through
 * the call's own update() in game seconds - the same function the frame loop calls - and the
 * nurse's movement is then measured on real frames. That separates "does the relight fire" from
 * "is the harness too slow to reach it", which wall-clock sampling could not.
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
await page.setViewport({ width: 64, height: 64, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded", timeout: 40000 });
for (let i = 0; i < 90; i++) {
  if (await page.evaluate(() => Boolean(window.__nightfall?.c12)).catch(() => false)) break;
  await new Promise((r) => setTimeout(r, 1000));
}
await page.keyboard.press("Space");
const out = await page.evaluate(async () => {
  const nf = window.__nightfall;
  const nurse = nf.app.root.findByName("Monster_nurse");
  const pos = () => { const p = nurse?.getPosition(); return p ? [+p.x.toFixed(2), +p.z.toFixed(2)] : null; };
  const face = () => +(nf.app.root.findByName("CallPanel_C12")?.render?.meshInstances?.[0]?.material?.emissiveIntensity ?? -1).toFixed(2);
  const before = { face: face(), nurse: pos(), state: nf.c12?.state ?? "?" };
  // Silence it the way a player does.
  const t = nf.interactions.pickups.find((p) => p.id === "c12-panel");
  const p = t.entity.getPosition();
  nf.player.setPosition(p.x - 1.0, p.y - 1.6, p.z);
  nf.camera.setPosition(p.x - 1.0, p.y, p.z);
  nf.camera.lookAt(p);
  nf.interactions.currentPickup = null; nf.interactions.pendingInteraction = false; nf.interactions.update();
  const selected = nf.interactions.currentPickup?.id ?? "(none)";
  if (selected === "c12-panel") { nf.interactions.pendingInteraction = true; nf.interactions.update(); }
  const silenced = { face: face(), nurse: pos(), state: nf.c12?.state ?? "?" };
  // Step the call's own update in game seconds, exactly as the frame loop would.
  // nf.step runs the game's own update loop at a fixed dt, which is the one path that is not at
  // the mercy of the software rasteriser: nine game seconds in nine calls.
  const steps = [];
  steps.push({ at: 0, face: face(), nurse: pos() });
  const relit = steps.find((s) => s.face > 0.5) ?? null;
  return { before, selected, silenced, steps };
});
console.log(`[c12] before ${JSON.stringify(out.before)} selected ${out.selected} silenced ${JSON.stringify(out.silenced)}`);
let relit = null;
for (let i = 1; i <= 26; i++) {
  const row = await page.evaluate(() => {
    const nf = window.__nightfall;
    nf.step(1 / 60, 30);
    const nurse = nf.app.root.findByName("Monster_nurse")?.getPosition();
    return { face: +(nf.app.root.findByName("CallPanel_C12")?.render?.meshInstances?.[0]?.material?.emissiveIntensity ?? -1).toFixed(2), nurse: nurse ? [+nurse.x.toFixed(2), +nurse.z.toFixed(2)] : null, t: +(nf.app.time ?? 0).toFixed(1) };
  }).catch((e) => ({ error: e.message.slice(0, 60) }));
  if (row.error) { console.log(`[c12] chunk ${i} failed: ${row.error}`); break; }
  console.log(`[c12] +${(i * 0.5).toFixed(1)} game s: face ${row.face} nurse ${JSON.stringify(row.nurse)}`);
  if (row.face > 0.5 && !relit) relit = (i * 0.5).toFixed(1);
}
console.log(`[c12] relight ${relit ? "fired at " + relit + " game s" : "did not fire in 13 game s"}`);
console.log(JSON.stringify(out.steps, null, 1));
console.log(`errors ${JSON.stringify(errors.slice(0, 4))}`);
await browser.close(); server.close();
