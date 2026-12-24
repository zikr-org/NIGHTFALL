import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { framePreflight } from "./lib/frame-preflight.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = 4297;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?ab=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });

  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  await page.evaluate(async () => {
    const nf = window.__nightfall; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const models = nf.monsters.models;
    for (const id of ["patient", "presence"]) {
      const def = models.definitions.find((d) => d.id === id);
      const p = def.spawn ?? def.position ?? { x: 0, y: 0, z: 0 };
      nf.player.setPosition(p.x, (p.y ?? 0) + 0.9, (p.z ?? 0) + 3.46);
      for (let i = 0; i < 40; i += 1) { await wait(250); if (models.loaded.has(id)) break; }
    }
    for (let i = 0; i < 16; i += 1) { nf.step(1 / 60, 2); await wait(20); }
    for (const id of ["patient", "presence"]) { try { nf.monsters.wake(id); } catch (e) {} }
    for (let i = 0; i < 8; i += 1) { nf.step(1 / 60, 2); await wait(20); }
  });

  const preflight = await framePreflight(page, { targets: ["patient", "presence"] });
  console.log(`[feet] preflight ${JSON.stringify(preflight.readings)}`);

  for (const id of ["patient", "presence"]) {
    const read = await page.evaluate(async (id) => {
      const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const entry = nf.monsters.models.loaded.get(id);
      if (!entry) return { id, error: "not loaded" };
      if (entry.anim) { try { entry.anim.playing = false; } catch (e) {} }
      nf.step(1 / 60, 2); await wait(20);
      const model = entry.model;
      const at = model.getPosition();
      const insts = []; const walk = (e) => { if (e.render?.meshInstances) insts.push(...e.render.meshInstances); for (const c of e.children) walk(c); }; walk(model);
      let minY = Infinity; let maxY = -Infinity;
      for (const mi of insts) {
        if (!mi.aabb) continue;
        const m = mi.node.getWorldTransform();
        for (let i = 0; i < 8; i += 1) {
          const v = new pc.Vec3(i & 1 ? mi.aabb.halfExtents.x : -mi.aabb.halfExtents.x, i & 2 ? mi.aabb.halfExtents.y : -mi.aabb.halfExtents.y, i & 4 ? mi.aabb.halfExtents.z : -mi.aabb.halfExtents.z);
          m.transformPoint(v, v);
          minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y);
        }
      }
      let floorTop = null; let floorName = null;
      const consider = (e) => {
        if (/floor|slab|ground/i.test(e.name) && e.render?.meshInstances?.length) {
          const box = new pc.BoundingBox();
          try { box.setFromMeshInstances(e.render.meshInstances, false); } catch (err) {}
          if (Number.isFinite(box.getMin().x) && at.x >= box.getMin().x - 0.01 && at.x <= box.getMax().x + 0.01 && at.z >= box.getMin().z - 0.01 && at.z <= box.getMax().z + 0.01) {
            if (floorTop === null || box.getMax().y > floorTop) { floorTop = box.getMax().y; floorName = e.name; }
          }
        }
        for (const c of e.children) consider(c);
      };
      consider(nf.app.root);
      const base = floorTop ?? at.y;
      const floorNames = [];
      const listFloors = (e) => { if (/floor|slab|ground/i.test(e.name)) floorNames.push(e.name); for (const c of e.children) listFloors(c); };
      listFloors(nf.app.root);
      window.__floorNames = floorNames.slice(0, 12);
      const target = new pc.Vec3(at.x, base + 0.22, at.z);
      // the camera has to stand INSIDE the room: the corridor is 3.8 m wide, so a 2.1 m diagonal
      // offset put it in a wall and the presence frame came back masonry
      const off = id === "presence" ? [0, 2.6] : [2.1, 2.1];
      const camAt = new pc.Vec3(at.x + off[0], base + 1.15, at.z + off[1]);
      try { if (nf.camera.setFov) nf.camera.setFov(40); } catch (e) {}
      for (let i = 0; i < 3; i += 1) {
        nf.camera.setPosition(camAt.x, camAt.y, camAt.z);
        nf.camera.lookAt(target);
        if (nf.flashlight?.light) nf.flashlight.light.intensity = 2.2;
        nf.step(1 / 60, 2); await wait(25);
      }
      return {
        id, entityAt: [+at.x.toFixed(2), +at.y.toFixed(2), +at.z.toFixed(2)],
        boxMinY: +minY.toFixed(2), boxMaxY: +maxY.toFixed(2),
        floor: floorTop === null ? null : [+floorTop.toFixed(2), floorName],
        gap: floorTop === null ? null : +(minY - floorTop).toFixed(2),
        floorCandidates: window.__floorNames
      };
    }, id);
    console.log(`[feet] ${JSON.stringify(read)}`);
    if (read.error) continue;
    await page.screenshot({ path: `/downloads/feet-${id}.png` });
    console.log(`[feet] shot feet-${id}`);
  }
} finally { await browser.close(); server.close(); }
