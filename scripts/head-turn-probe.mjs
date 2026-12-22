/** Four bearings, one head. node scripts/head-turn-probe.mjs dir:/built */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const dir = process.argv[2].slice(4);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent(req.url.split("?")[0]);
  const file = path.join(dir, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end("no"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
for (let i = 0; i < 50; i++) {
  const ok = await page.evaluate(() => Boolean(window.__nightfall?.app?.__shellReady)).catch(() => false);
  if (ok) break;
  await new Promise((r) => setTimeout(r, 2000));
}
const rows = await page.evaluate(() => {
  const nf = window.__nightfall;
  const out = [];
  for (const id of ["presence", "stalker"]) {
    const entity = nf.monsters.entityFor(id);
    if (!entity) { out.push({ id, error: "no entity" }); continue; }
    const head = entity.findByName("head");
    if (!head) { out.push({ id, error: "no head bone" }); continue; }
    entity.setEulerAngles(0, 0, 0);
    entity.setPosition(0, 0, 0);
    for (const bearing of [0, 90, 180, 270]) {
      const rad = (bearing * Math.PI) / 180;
      const target = new nf.pc.Vec3(Math.sin(rad) * 4, 1.4, Math.cos(rad) * 4);
      nf.monsters.setLookTarget(target);
      // Call the update the game calls, rather than the harness step: step does not appear to run
      // MonsterModelSystem.update, which is what made the first version of this probe report a
      // constant angle for four different bearings.
      for (let i = 0; i < 120; i++) nf.monsters.update(1 / 60);
      const y = (head.getLocalEulerAngles().y * 180) / Math.PI;
      out.push({ id, bearing, headYaw: Math.round(y * 10) / 10 });
    }
  }
  return out;
});
console.log(JSON.stringify(rows, null, 1));
await browser.close(); server.close();
