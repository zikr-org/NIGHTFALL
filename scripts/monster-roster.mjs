/** What the director actually holds. node scripts/monster-roster.mjs dir:/built */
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
const out = await page.evaluate(() => {
  const nf = window.__nightfall;
  const ids = nf.monsters.status.map((m) => m.id);
  const sm = nf.stalkerModel;
  const head = sm && sm.findByName ? sm.findByName("head") : null;
  return {
    directorIds: ids,
    stalkerModel: sm ? { name: sm.name, enabled: sm.enabled,
      pos: [Number(sm.getPosition().x.toFixed(1)), Number(sm.getPosition().z.toFixed(1))],
      head: head ? { name: head.name, yawDeg: Math.round((head.getLocalEulerAngles().y * 180) / Math.PI * 10) / 10 } : null } : null,
    stalkerAI: Boolean(nf.stalkerAI),
    rows: ids.map((id) => {
      const e = nf.monsters.entityFor(id);
      const status = nf.monsters.status.find((m) => m.id === id);
      return { id, modelLoaded: status?.modelLoaded, entity: Boolean(e), enabled: e ? e.enabled : null,
        parent: e && e.parent ? e.parent.name : null,
        pos: e ? [Number(e.getPosition().x.toFixed(1)), Number(e.getPosition().y.toFixed(1)), Number(e.getPosition().z.toFixed(1))] : null };
    })
  };
});
console.log(JSON.stringify(out, null, 1));
await browser.close(); server.close();
