/** Which local axis yaws the stalker's head? node scripts/stalker-axis-probe.mjs dir:/built */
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
  const head = root ? root.findByName("head") : null;
  if (!head) return { error: "no head" };
  const forward = () => {
    const q = new nf.pc.Quat().setFromMat4(head.getWorldTransform());
    const v = new nf.pc.Vec3(0, 0, 1);
    q.transformVector(v, v);
    return (Math.atan2(v.x, v.z) * 180) / Math.PI;
  };
  const e0 = head.getLocalEulerAngles();
  const base = { x: e0.x, y: e0.y, z: e0.z };
  const rows = [];
  for (const axis of ["x", "y", "z"]) {
    head.setLocalEulerAngles(base.x, base.y, base.z);
    head.syncHierarchy();
    const before = forward();
    const next = { x: base.x, y: base.y, z: base.z };
    next[axis] = base[axis] + 0.5;
    head.setLocalEulerAngles(next.x, next.y, next.z);
    head.syncHierarchy();
    const after = forward();
    let delta = after - before;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    rows.push({ axis, horizontalDegrees: Math.round(delta * 10) / 10 });
  }
  head.setLocalEulerAngles(base.x, base.y, base.z);
  return { rows };
});
console.log(JSON.stringify(out));
await browser.close(); server.close();
