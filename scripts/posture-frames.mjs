/** The posture offset must be on the bone on EVERY rendered frame, not just the first.
 *  Samples the bone after render (posture runs at prerender) with the offset table live, then with
 *  it zeroed, and compares the means. A cancelled-after-one-frame offset makes the two means equal. */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4265;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?po=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 60000 });
  const out = await page.evaluate(async () => {
    const nf = window.__nightfall;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const models = nf.monsters.models; const id = "patient";
    const def = models.definitions.find((d) => d.id === id);
    const p = def.spawn ?? def.position ?? { x: 0, y: 0, z: 0 };
    nf.player.setPosition(p.x, (p.y ?? 0) + 0.9, (p.z ?? 0) + 3.46);
    for (let i = 0; i < 120; i += 1) { await wait(250); if (models.loaded.has(id)) break; }
    const entry = models.loaded.get(id);
    if (!entry) return { error: "not loaded" };
    const sample = (n) => new Promise((resolve) => {
      const rows = [];
      const done = () => { nf.app.off("postrender", handler); clearTimeout(timer); resolve(rows); };
      const handler = () => {
        rows.push(entry.pose.map((o) => { const e = o.bone.getLocalEulerAngles(); return [+e.x.toFixed(2), +e.y.toFixed(2), +e.z.toFixed(2)]; }));
        if (rows.length >= n) done();
      };
      const timer = setTimeout(done, 6000);
      nf.app.on("postrender", handler);
    });
    const live = await sample(40);
    for (const o of entry.pose) { const c = o.bone.getLocalEulerAngles(); o.euler = [0, 0, 0]; o.written = [c.x, c.y, c.z]; }
    const zero = await sample(40);
    return { bones: entry.pose.map((o) => o.bone.name), live, zero };
  });
  if (out.error) { console.log(JSON.stringify(out)); } else {
    const mean = (rows, b, a) => rows.reduce((s, r) => s + r[b][a], 0) / rows.length;
    const report = out.bones.map((bone, b) => ({
      bone,
      liveMean: [0, 1, 2].map((a) => +mean(out.live, b, a).toFixed(2)),
      zeroMean: [0, 1, 2].map((a) => +mean(out.zero, b, a).toFixed(2)),
      delta: [0, 1, 2].map((a) => +(mean(out.live, b, a) - mean(out.zero, b, a)).toFixed(2)),
      liveFrames: out.live.length, zeroFrames: out.zero.length
    }));
    console.log(JSON.stringify(report, null, 1));
  }
} finally { await browser.close(); server.close(); }
