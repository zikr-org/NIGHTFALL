/**
 * Does the nurse's round start on the C-12 relight, or on its own?
 *
 *   node scripts/nurse-round-probe.mjs dir:/built-dir
 *
 * Reads the panel's face and the nurse's own position every half second: first with nobody having
 * touched the panel, which must leave her where she stands, then after silencing it, which must
 * relight eight seconds later and start the round. Movement is measured in metres travelled, not
 * read off a flag.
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
const read = () => page.evaluate(() => {
  const nf = window.__nightfall;
  const nurse = nf.app.root.findByName("Monster_nurse");
  const p = nurse?.getPosition();
  const panel = nf.app.root.findByName("CallPanel_C12")?.render?.meshInstances?.[0]?.material;
  return {
    nurse: p ? [+p.x.toFixed(2), +p.z.toFixed(2)] : null,
    emissive: panel ? +panel.emissiveIntensity.toFixed(2) : null,
    ringing: typeof nf.c12?.isRinging === "function" ? nf.c12.isRinging() : null,
    state: nf.monsters?.stateOf?.("nurse") ?? nf.director?.stateOf?.("nurse") ?? "?",
    // Wall clock is not game time in this rig: the software rasteriser runs at a frame or two a
    // second and dt is clamped, so eight seconds of game time can be a minute of wall clock.
    gameTime: +(nf.app.time ?? 0).toFixed(2)
  };
});
const samples = [];
samples.push({ t: 0, ...(await read()) });
for (let i = 1; i <= 6; i++) { await new Promise((r) => setTimeout(r, 700)); samples.push({ t: i * 0.7, ...(await read()) }); }
const beforeMove = (() => {
  const pts = samples.map((s) => s.nurse).filter(Boolean);
  let d = 0; for (let i = 1; i < pts.length; i++) d += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return +d.toFixed(2);
})();
console.log(`[nurse] before touching the panel: travelled ${beforeMove} m, ringing ${samples[0].ringing}, emissive ${samples[0].emissive}`);
// Silence the panel the way a player does.
const pressed = await page.evaluate(() => {
  const nf = window.__nightfall;
  const t = nf.interactions.pickups.find((p) => p.id === "c12-panel");
  const p = t.entity.getPosition();
  nf.player.setPosition(p.x - 1.0, p.y - 1.6, p.z);
  nf.camera.setPosition(p.x - 1.0, p.y, p.z);
  nf.camera.lookAt(p);
  nf.interactions.currentPickup = null; nf.interactions.pendingInteraction = false; nf.interactions.update();
  if (nf.interactions.currentPickup?.id !== "c12-panel") return `not selectable (${nf.interactions.currentPickup?.id ?? "none"})`;
  nf.interactions.pendingInteraction = true; nf.interactions.update();
  return "pressed";
});
console.log(`[nurse] panel: ${pressed}`);
const trace = await page.evaluate(async () => {
  const nf = window.__nightfall;
  const nurse = nf.app.root.findByName("Monster_nurse");
  const panel = () => nf.app.root.findByName("CallPanel_C12")?.render?.meshInstances?.[0]?.material;
  const t0 = nf.app.time;
  const rows = [];
  // One loop inside the page: a game-second is many wall seconds here, and a CDP round trip per
  // sample was outlasting the renderer. This samples every frame until 13 game seconds have passed.
  await new Promise((resolve) => {
    const tick = () => {
      const p = nurse?.getPosition();
      rows.push({ t: +(nf.app.time - t0).toFixed(2), x: p ? +p.x.toFixed(2) : null, z: p ? +p.z.toFixed(2) : null, e: +(panel()?.emissiveIntensity ?? -1).toFixed(2) });
      if (nf.app.time - t0 > 13 || rows.length > 4000) return resolve();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  return rows;
});
const relit = trace.find((r) => r.e > 0.5);
let travelled = 0;
for (let i = 1; i < trace.length; i++) if (trace[i].x !== null && trace[i - 1].x !== null) travelled += Math.hypot(trace[i].x - trace[i - 1].x, trace[i].z - trace[i - 1].z);
const after = trace;
console.log(`[nurse] after silencing, on game time: relit at ${relit ? relit.t + " s" : "never"} (game s), travelled ${travelled.toFixed(2)} m over ${trace.length} frames up to ${trace[trace.length-1].t} game s`);
console.log(`[nurse] emissive trace ${trace.filter((r,i)=>i%Math.max(1,Math.floor(trace.length/12))===0).map((r)=>`${r.t}s:e${r.e}@${r.x},${r.z}`).join(" ")}`);
console.log(`errors ${JSON.stringify(errors.slice(0, 4))}`);
await browser.close(); server.close();
