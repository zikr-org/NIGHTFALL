/** Can the player walk down the service-passage flight, or does a plane stop him at -0.150?
 *  Places him at the head of the flight and steps; reports his y against the tread tops. */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4209;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage(); await page.setViewport({ width: 320, height: 180 });
  await page.goto(`http://127.0.0.1:${PORT}/?fp=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 60000 });
  console.log(JSON.stringify(await page.evaluate(() => {
    const nf = window.__nightfall;
    const out = { colliders: [], drops: [], ray: [] };
    // 1. what colliders exist on the floor plane and the steps
    let floorEntity = null;
    nf.app.root.forEach((e) => {
      if (/^Floor_Main$|^SP_Floor$|ServicePassage_Step_0$|ServicePassage_Floor$/.test(e.name ?? "")) {
        out.colliders.push({ name: e.name, pos: e.getPosition().toArray().map((v) => +v.toFixed(2)), hasCollision: !!e.collision, hasRigid: !!e.rigidbody, hasStatic: !!e.collision?.type, enabled: e.enabled });
        if (e.name === "Floor_Main") floorEntity = e;
      }
    });
    // 2. drop the player at five points down the flight and let gravity/physics run
    for (const z of [-15.6, -16.6, -17.4, -19.0, -21.0]) {
      nf.player.setPosition(0, 0.9, z);
      for (let i = 0; i < 120; i += 1) nf.step(1 / 60, 2);
      const p = nf.player.getPosition();
      out.drops.push({ z, after: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)] });
    }
    // 3. ray casts down from just above the plane at the same points
    const world = nf.app.scene.layers.getLayerByName("World");
    for (const z of [-15.6, -16.6, -19.0, -21.0]) {
      const from = new nf.pc.Vec3(0, 3.0, z);
      const to = new nf.pc.Vec3(0, -5.0, z);
      const hits = nf.app.systems.rigidbody?.raycastFirst(from, to, { filterCollisionMask: 1, allSearch: true }) ?? null;
      const result = nf.app.systems.rigidbody?.raycastAll ? nf.app.systems.rigidbody.raycastAll(from, to, { allSearch: true }) : null;
      out.ray.push({ z, first: hits ? { entity: hits.entity?.name ?? null, y: +hits.point.y.toFixed(3) } : null, all: result ? result.slice(0, 4).map((h) => ({ entity: h.entity?.name ?? null, y: +h.point.y.toFixed(3) })) : null });
    }
    return out;
  }), null, 2));
} finally { await browser.close(); server.close(); }
