/**
 * Does the stalker see through a wall?
 *
 *   node scripts/stalker-sight-audit.mjs dir:/built-dir
 *
 * He senses a player behind his own back, which is defensible for a thing that is not a man with
 * eyes. Seeing through a wall is not: it would turn every hiding place into a scripted exception
 * rather than a rule. So this puts a real wall from the level's own collider list between them at
 * a distance inside his sight range and reads his state. Chase means sight is not occluded and the
 * script fails; investigate or patrol means it is.
 */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const dir = process.argv[2].slice(4);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".glb": "model/gltf-binary", ".webp": "image/webp" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent(req.url.split("?")[0]);
  const file = path.join(dir, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end("no"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
const page = await browser.newPage();
await page.setViewport({ width: 64, height: 96, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded", timeout: 40000 });
for (let i = 0; i < 60; i++) { if (await page.evaluate(() => Boolean(window.__nightfall?.app?.__shellReady)).catch(() => false)) break; await new Promise((r) => setTimeout(r, 1000)); }
const drive = (wanted) => page.evaluate((wanted) => {
  const nf = window.__nightfall;
  const p = nf.interactions.pickups.find((t) => t.id === wanted);
  if (!p) return false;
  const pos = p.entity.getPosition();
  nf.player.setPosition(pos.x, pos.y, pos.z);
  const target = new nf.pc.Vec3(pos.x, pos.y, pos.z);
  for (const lift of [1.6, 0.9]) for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    nf.camera.setPosition(pos.x + Math.cos(a) * 1.2, pos.y + lift, pos.z + Math.sin(a) * 1.2);
    nf.camera.lookAt(target);
    nf.interactions.currentPickup = null; nf.interactions.pendingInteraction = false;
    nf.interactions.update();
    if (nf.interactions.currentPickup?.id !== wanted) continue;
    nf.interactions.pendingInteraction = true; nf.interactions.update();
    return true;
  }
  return false;
}, wanted);
for (const b of ["flashlight", "utility-key", "power-blue", "power-red", "power-green", "security-door"]) await drive(b);
const wall = await page.evaluate(() => {
  const list = window.__nightfall.interactions.colliders;
  const thinZ = list.filter((c) => (c.max.z - c.min.z) < 0.45 && (c.max.x - c.min.x) > 3 && (c.max.y - c.min.y) > 2);
  const thinX = list.filter((c) => (c.max.x - c.min.x) < 0.45 && (c.max.z - c.min.z) > 3 && (c.max.y - c.min.y) > 2);
  const pick = thinZ[0] ?? thinX[0];
  if (!pick) return null;
  const alongZ = (pick.max.z - pick.min.z) < 0.45;
  return { axis: alongZ ? "z" : "x", cx: (pick.min.x + pick.max.x) / 2, cz: (pick.min.z + pick.max.z) / 2,
    y: pick.min.y + 1, box: [pick.min.x, pick.min.y, pick.min.z, pick.max.x, pick.max.y, pick.max.z] };
});
if (!wall) { console.error("[sight] FAIL no wall found in the collider list to test with"); await browser.close(); server.close(); process.exit(2); }
console.log(`[sight] wall ${wall.box.map((v) => v.toFixed(2)).join(", ")} (min xyz, max xyz), axis ${wall.axis}`);
await page.evaluate((w) => {
  const nf = window.__nightfall;
  const off = 1.6;
  const s = w.axis === "z" ? [w.cx, w.y, w.cz - off] : [w.cx - off, w.y, w.cz];
  const p = w.axis === "z" ? [w.cx, w.y, w.cz + off] : [w.cx + off, w.y, w.cz];
  nf.stalkerRoot.setPosition(s[0], 0.95, s[2]);
  nf.player.setPosition(p[0], 0.9, p[2]);
}, wall);
const seen = [];
for (let i = 0; i < 12; i++) {
  await new Promise((r) => setTimeout(r, 700));
  const row = await page.evaluate(() => {
    const nf = window.__nightfall;
    const s = nf.stalkerRoot.getPosition();
    const p = nf.player.getPosition();
    return { state: nf.stalkerAI?.currentState, d: Number(s.distance(p).toFixed(1)), hp: Math.round(nf.health?.currentHealth ?? -1) };
  });
  if (!seen.length || seen[seen.length - 1].state !== row.state) seen.push(row);
}
for (const s of seen) console.log(`  ${s.state.padEnd(11)} d=${s.d} hp=${s.hp}`);
const chased = seen.some((s) => s.state === "chase");
await browser.close(); server.close();
if (chased) { console.error("[sight] FAIL he went to chase with a wall between them - sight is not occluded"); process.exit(1); }
console.log(`[sight] ok: a wall blocks his sight (states ${seen.map((s) => s.state).join("/")})`);
