/** Name every mesh on a creature: material, triangle count, world bbox. Then list pairs whose boxes
 *  coincide, which is what z-fighting looks like from the outside. */
import { launchGuarded } from "./lib/browser-guard.mjs";
import { sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = 4279;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?ma=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  const out = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const models = nf.monsters.models;
    const res = {};
    for (const id of ["patient", "nurse", "zombie"]) {
      const def = models.definitions.find((d) => d.id === id);
      const p = def.spawn ?? def.position ?? { x: 0, y: 0, z: 0 };
      nf.player.setPosition(p.x, (p.y ?? 0) + 0.9, (p.z ?? 0) + 3.46);
      for (let i = 0; i < 80; i += 1) { await wait(250); if (models.loaded.has(id)) break; }
      const entry = models.loaded.get(id);
      if (!entry) { res[id] = { error: "not loaded" }; continue; }
      for (let i = 0; i < 20; i += 1) { nf.step(1 / 60, 2); await wait(20); }
      const rows = [];
      entry.model.forEach((n) => {
        if (!n.render?.meshInstances) return;
        for (const mi of n.render.meshInstances) {
          const bb = mi.aabb; if (!bb) continue;
          const w = mi.node.getWorldTransform();
          const c = w.transformPoint(bb.center.clone());
          const mn = w.transformPoint(bb.getMin().clone());
          const mx = w.transformPoint(bb.getMax().clone());
          const prim = mi.mesh?.primitive?.[0];
          rows.push({ node: n.name, material: mi.material?.name ?? null, tris: prim ? Math.round((prim.count ?? 0) / 3) : null,
            centre: [+c.x.toFixed(2), +c.y.toFixed(2), +c.z.toFixed(2)],
            size: [+(mx.x - mn.x).toFixed(2), +(mx.y - mn.y).toFixed(2), +(mx.z - mn.z).toFixed(2)] });
        }
      });
      const dupes = [];
      for (let i = 0; i < rows.length; i += 1) for (let j = i + 1; j < rows.length; j += 1) {
        const a = rows[i], b = rows[j];
        const same = a.size.every((v, k) => Math.abs(v - b.size[k]) < 0.02) && a.centre.every((v, k) => Math.abs(v - b.centre[k]) < 0.02);
        if (same) dupes.push([a.node + "/" + a.material, b.node + "/" + b.material]);
      }
      res[id] = { rows, dupes };
    }
    return res;
  });
  console.log(JSON.stringify(out, null, 1));
} finally { await browser.close(); server.close(); }
