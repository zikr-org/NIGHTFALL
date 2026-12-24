/** Where are the authored iris meshes, in the head bone's local space? */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4259;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?el=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 60000 });
  const info = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const models = nf.monsters.models; const id = "patient";
    const def = models.definitions.find((d) => d.id === id);
    const p = def.spawn ?? def.position ?? { x: 0, y: 0, z: 0 };
    nf.player.setPosition(p.x, (p.y ?? 0) + 0.9, (p.z ?? 0) + 3.46);
    for (let i = 0; i < 100; i += 1) { await wait(250); if (models.loaded.has(id)) break; }
    const entry = models.loaded.get(id);
    for (let i = 0; i < 20; i += 1) { nf.step(1 / 60, 2); await wait(25); }
    const head = entry.model.findByName("head");
    const mw = entry.model.getWorldTransform().clone();
    const hw = head.getWorldTransform().clone();
    const hInv = hw.clone().invert();
    const out = { eyeLocalRoster: def.eyeLocal, headWorld: hw.getTranslation(new pc.Vec3()).toArray().map((v) => +v.toFixed(3)), rows: [] };
    for (const name of ["NF_Eye_L", "NF_Eye_R", "NF_Eye_Iris_L", "NF_Eye_Iris_R"]) {
      const n = entry.model.findByName(name);
      if (!n) { out.rows.push({ name, missing: true }); continue; }
      const mi = n.render?.meshInstances?.[0];
      const bb = mi?.aabb;
      if (!bb) { out.rows.push({ name, noAabb: true }); continue; }
      const c = bb.center.clone();
      const inModel = c; // mesh space == model space for this rig
      const world = mw.transformPoint(inModel.clone());
      const local = hInv.transformPoint(world.clone());
      out.rows.push({ name, aabbCenter: c.toArray().map((v) => +v.toFixed(3)), world: world.toArray().map((v) => +v.toFixed(3)), headLocal: local.toArray().map((v) => +v.toFixed(3)) });
    }
    return out;
  });
  console.log(JSON.stringify(info, null, 1));
} finally { await browser.close(); server.close(); }
