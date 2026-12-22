/** Does the stalker's head turn? node scripts/stalker-turn-probe.mjs dir:/built */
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
  const root = nf.stalkerRoot;
  // The head the system cached is the one the eyes hang from: buildEyes parents them to it.
  let head = null;
  const eye = root ? root.findByName("stalker_eye_-1") : null;
  if (eye && eye.parent) head = eye.parent;
  if (!head) head = root ? root.findByName("head") : null;
  if (!head) return { error: "no head bone" };
  const allHeads = [];
  const walk = (n) => { if (String(n.name) === "head") allHeads.push({ name: n.name, parent: n.parent ? n.parent.name : null }); for (const c of n.getChildren()) walk(c); };
  if (root) walk(root);
  const deg = (r) => Math.round((r * 180) / Math.PI * 10) / 10;
  const rows = [];
  for (const bearing of [0, 90, 180]) {
    const rad = (bearing * Math.PI) / 180;
    const target = new nf.pc.Vec3(Math.sin(rad) * 4, 1.4, Math.cos(rad) * 4);
    nf.stalkerModel.setLookTarget(target);
    for (let i = 0; i < 120; i++) nf.stalkerModel.update(1 / 60);
    rows.push({ bearing, headYaw: deg(head.getLocalEulerAngles().y) });
  }
  return { rows, headName: head.name, headParent: head.parent ? head.parent.name : null, allHeads };
});
console.log(JSON.stringify(out));
await browser.close(); server.close();
