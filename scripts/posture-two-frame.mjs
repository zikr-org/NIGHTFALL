/** Two-frame proof for the posture fix: the same clip, the offset present on frame 1 and still
 *  present on frame 2. Two passes from a fresh load with the same fixed-step sequence, one with the
 *  offset table live and one with it zeroed, so the difference at each frame index is the offset. */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4263;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
const page = await browser.newPage();
try {
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?pf=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 60000 });
  const out = await page.evaluate(async () => {
    const nf = window.__nightfall;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const models = nf.monsters.models;
    const def = models.definitions.find((d) => d.id === "patient");
    const id = def.id;
    const p = def.spawn ?? def.position ?? { x: 0, y: 0, z: 0 };
    nf.player.setPosition(p.x, (p.y ?? 0) + 0.9, (p.z ?? 0) + 3.46);
    for (let i = 0; i < 120; i += 1) { await wait(250); if (models.loaded.has(id)) break; }
    const entry = models.loaded.get(id);
    if (!entry) return { error: "stalker not loaded" };
    const read = () => entry.pose.map((o) => { const e = o.bone.getLocalEulerAngles(); return [+e.x.toFixed(2), +e.y.toFixed(2), +e.z.toFixed(2)]; });
    const frames = [];
    for (let f = 0; f < 6; f += 1) { nf.step(1 / 60, 1); await wait(20); frames.push(read()); }
    // Now take the offset off and step one more frame: what is left is the clip alone, and the
    // difference from the last live frame is the offset that was still on the bone at frame 6.
    for (const o of entry.pose) { const c = o.bone.getLocalEulerAngles(); o.euler = [0, 0, 0]; o.written = [c.x, c.y, c.z]; }
    nf.step(1 / 60, 1); await wait(20);
    const without = read();
    return { bones: entry.pose.map((o) => o.bone.name), frames, without };
  });
  console.log(JSON.stringify(out, null, 1));
} finally { await page.close(); await browser.close(); server.close(); }
