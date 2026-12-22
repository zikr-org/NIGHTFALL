/** Does a write to the head bone survive one animation step? node scripts/head-write-probe.mjs dir:/built */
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
  const entity = nf.monsters.entityFor("presence");
  const head = entity ? entity.findByName("head") : null;
  if (!head) return { error: "no head" };
  const deg = (r) => Math.round((r * 180) / Math.PI * 10) / 10;
  const before = deg(head.getLocalEulerAngles().y);
  head.setLocalEulerAngles(head.getLocalEulerAngles().x, 0.5, head.getLocalEulerAngles().z);
  const rightAfter = deg(head.getLocalEulerAngles().y);
  nf.step(1 / 60, 1);
  const afterOneFrame = deg(head.getLocalEulerAngles().y);
  nf.step(1 / 60, 30);
  const afterThirty = deg(head.getLocalEulerAngles().y);
  return { before, wrote: 28.6, rightAfter, afterOneFrame, afterThirty };
});
console.log(JSON.stringify(out));
await browser.close(); server.close();
