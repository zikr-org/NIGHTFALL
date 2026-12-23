/**
 * Does the fighter stop at the garage threshold?
 *
 *   node scripts/threshold-probe.mjs dir:/built-dir
 *
 * Wakes him the way the game does (the shutter moves while the player is in the garage), then walks
 * the player out towards the corridor in steps and reads his position and the player's at each one.
 * "Stops at the line" means his distance to the player stops falling while the player keeps moving.
 * Prints the build and the player position with the result.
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
  if (await page.evaluate(() => Boolean(window.__nightfall?.interactions)).catch(() => false)) break;
  await new Promise((r) => setTimeout(r, 1000));
}
await page.keyboard.press("Space");
const out = await page.evaluate(async () => {
  const nf = window.__nightfall;
  const fighter = nf.app.root.findByName("Monster_zombie");
  const pos = () => { const p = fighter?.getPosition(); return p ? [+p.x.toFixed(2), +p.z.toFixed(2)] : null; };
  // monsters.status is the director's own read-out: id, state and distance per creature. It was
  // there all along; the probe was reading a handle that does not exist.
  const state = () => (nf.monsters?.status ?? []).find((c) => c.id === "zombie")?.state ?? "?";
  // Stand in the garage and move the shutter, which is what wakes him.
  nf.player.setPosition(-6.0, -3.05, -22.0);
  const t = nf.interactions.pickups.find((p) => p.id === "garage-shutter");
  const lp = t.entity.getPosition();
  // Inside the garage, not in the doorway: the wake is gated on the player being in the room.
  nf.player.setPosition(lp.x - 1.0, lp.y - 1.6, lp.z);
  nf.camera.setPosition(lp.x - 1.0, lp.y + 0.3, lp.z);
  nf.camera.lookAt(lp);
  nf.interactions.currentPickup = null; nf.interactions.pendingInteraction = false; nf.interactions.update();
  const sel = nf.interactions.currentPickup?.id ?? "(none)";
  if (sel === "garage-shutter") { nf.interactions.pendingInteraction = true; nf.interactions.update(); }
  const woke = { selected: sel, state: state(), fighter: pos() };
  // Step game time and walk the player out through the opening towards the corridor.
  const rows = [];
  // Let an update run while the player is still inside the garage, so the wake condition is true
  // on a frame and not only in the instant of the press. Then walk out in 0.35 m steps, each with
  // its own half second of game time, so a creature that is being asked to move has the chance.
  nf.step(1 / 60, 30);
  rows.push({ x: -3.24, fx: pos()?.[0] ?? null, fz: pos()?.[1] ?? null, d: null, state: state() });
  for (let i = 0; i < 24; i++) {
    const z = -24.9, x = -3.24 + i * 0.35;
    nf.player.setPosition(x, -3.05, z);
    nf.step(1 / 60, 30);
    const f = pos(); const p = nf.player.getPosition();
    rows.push({ x: +p.x.toFixed(2), fx: f?.[0] ?? null, fz: f?.[1] ?? null, d: f ? +Math.hypot(f[0] - p.x, f[1] - p.z).toFixed(2) : null, state: state() });
  }
  return { woke, rows };
});
console.log(`[threshold] build ${dir}`);
console.log(`[threshold] woke: ${JSON.stringify(out.woke)}`);
for (const r of out.rows.filter((_, i) => i % 3 === 0)) console.log(`[threshold] player x ${r.x} | fighter ${r.fx},${r.fz} | d ${r.d} | ${r.state}`);
const ds = out.rows.map((r) => r.d).filter((d) => d !== null);
console.log(`[threshold] distance first ${ds[0]} last ${ds[ds.length - 1]}`);
console.log(`errors ${JSON.stringify(errors.slice(0, 4))}`);
await browser.close(); server.close();
