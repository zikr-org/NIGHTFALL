/**
 * Is the stalker's body free to move, and does he actually travel when he chases?
 *
 *   node scripts/stalker-body-audit.mjs dir:/built-dir
 *
 * Two questions, because they have two different fixes: is he inside a collider at spawn (a
 * depenetration problem), and does he move at all (a movement problem). It opens the gate so he
 * arms, reports every collider overlapping his capsule, then traces his position with the player
 * three metres away and reports how far he actually travelled.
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
const spawn = await page.evaluate(() => {
  const nf = window.__nightfall;
  const list = nf.interactions.colliders ?? [];
  const s = nf.stalkerRoot.getPosition();
  const y0 = s.y - 0.9, y1 = s.y + 0.9;
  const overlapping = list.filter((c) => c.max.x > s.x - 0.32 && c.min.x < s.x + 0.32 && c.max.z > s.z - 0.32 && c.min.z < s.z + 0.32 && c.max.y > y0 && c.min.y < y1);
  return { total: list.length, at: [Number(s.x.toFixed(2)), Number(s.y.toFixed(2)), Number(s.z.toFixed(2))],
    overlapping: overlapping.map((c) => `x ${c.min.x.toFixed(1)}..${c.max.x.toFixed(1)} y ${c.min.y.toFixed(1)}..${c.max.y.toFixed(1)} z ${c.min.z.toFixed(1)}..${c.max.z.toFixed(1)}`) };
});
console.log(`[body] at ${spawn.at.join(", ")}: ${spawn.overlapping.length} of ${spawn.total} collider(s) overlap his capsule`);
for (const box of spawn.overlapping.slice(0, 6)) console.log(`  ${box}`);
await page.evaluate(() => {
  const nf = window.__nightfall;
  const s = nf.stalkerRoot.getPosition();
  nf.player.setPosition(s.x + 3, s.y, s.z);
});
let last = null, travelled = 0;
const states = new Set();
for (let i = 0; i < 12; i++) {
  await new Promise((r) => setTimeout(r, 350));
  const row = await page.evaluate(() => {
    const nf = window.__nightfall;
    const s = nf.stalkerRoot.getPosition();
    const p = nf.player.getPosition();
    return { x: s.x, y: s.y, z: s.z, d: Number(s.distance(p).toFixed(2)), state: nf.stalkerAI?.currentState, hp: Math.round(nf.health?.currentHealth ?? -1) };
  });
  states.add(row.state);
  if (last) travelled += Math.hypot(row.x - last.x, row.y - last.y, row.z - last.z);
  last = row;
}
console.log(`[body] travelled ${travelled.toFixed(2)} m in 4.2 s, states ${[...states].join("/")}, final distance ${last.d} m, health ${last.hp}`);
if (spawn.overlapping.length) console.log("[body] NOTE he starts inside geometry - depenetration at start() is the fix");
if (travelled < 0.1) console.log("[body] FAIL he did not move at all with the player 3 m away");
await browser.close(); server.close();
process.exit(travelled < 0.1 ? 1 : 0);
