/** What is the black rectangle at the corridor pose, and does a material edit reach the drawn instance?
 *  Identification is by ray against mesh AABBs, then proved by hiding the candidate and re-shooting.
 *  The material question is answered by tinting twice - the entity's own instance, then every instance
 *  that shares its material name including any batch - and comparing pixels, not by reading the source. */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = 4295;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?id=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  const setup = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    nf.followCamera.update = () => {};
    nf.player.setPosition(0, -60, 0);
    nf.camera.setPosition(0, 1.6, -14);
    nf.camera.lookAt(new pc.Vec3(0, 1.5, -26));
    const fl = nf.flashlight;
    if (fl) { fl.acquire(); fl.setSuppressed(true); if (fl.isOn) fl.cycle(); }
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    for (let i = 0; i < 10; i += 1) {
      nf.camera.setPosition(0, 1.6, -14);
      nf.camera.lookAt(new pc.Vec3(0, 1.5, -26));
      nf.step(1 / 60, 2);
      await wait(25);
    }
    return { cam: nf.camera.getPosition().toArray().map((v) => +v.toFixed(2)) };
  });
  console.log(`[id] ${JSON.stringify(setup)}`);
  await page.screenshot({ path: "/downloads/id-black.png" });
  const pick = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc;
    const cam = nf.camera;
    const origin = cam.getPosition().clone();
    const fwd = cam.forward.clone().normalize();
    const hits = [];
    const walk = (e) => {
      const mi = e.render?.meshInstances;
      if (mi) {
        for (const m of mi) {
          const bb = m.aabb;
          if (!bb) continue;
          // slab test in world space
          const inv = { x: 1 / fwd.x, y: 1 / fwd.y, z: 1 / fwd.z };
          let t0 = (bb.getMin?.().x ?? -1e9) , t1 = 1e9;
          let tmin = -Infinity, tmax = Infinity;
          for (const ax of ["x", "y", "z"]) {
            const mn = bb.getMin()[ax], mx = bb.getMax()[ax];
            let ta = (mn - origin[ax]) * inv[ax];
            let tb = (mx - origin[ax]) * inv[ax];
            if (ta > tb) { const s = ta; ta = tb; tb = s; }
            tmin = Math.max(tmin, ta); tmax = Math.min(tmax, tb);
          }
          if (tmax >= Math.max(tmin, 0)) hits.push({ name: e.name, material: m.material?.name ?? "(unnamed)", dist: +tmin.toFixed(2), mesh: m.mesh?.name ?? "" });
        }
      }
      for (const ch of e.children) walk(ch);
    };
    walk(nf.app.root);
    hits.sort((a, b) => a.dist - b.dist);
    return hits.slice(0, 8);
  });
  console.log(`[id] hits ${JSON.stringify(pick)}`);
  const hide = await page.evaluate(async (name) => {
    const nf = window.__nightfall; const pc = nf.pc;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    let target = null;
    const walk = (e) => { if (!target && e.name === name) target = e; for (const ch of e.children) walk(ch); };
    walk(nf.app.root);
    if (!target) return { error: "not found" };
    window.__hidden = target;
    target.enabled = false;
    for (let i = 0; i < 6; i += 1) { nf.camera.setPosition(0, 1.6, -14); nf.camera.lookAt(new pc.Vec3(0, 1.5, -26)); nf.step(1 / 60, 2); await wait(25); }
    return { hidden: name };
  }, pick[0]?.name ?? "");
  console.log(`[id] ${JSON.stringify(hide)}`);
  await page.screenshot({ path: "/downloads/id-black-hidden.png" });
  // restore, then the material question
  const mat = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    if (window.__hidden) window.__hidden.enabled = true;
    // a corridor wall to tint
    let wall = null;
    const walk = (e) => { if (!wall && /Corridor/i.test(e.name) && e.render?.meshInstances?.length) wall = e; for (const ch of e.children) walk(ch); };
    walk(nf.app.root);
    if (!wall) return { error: "no corridor wall" };
    const name = wall.render.meshInstances[0].material?.name ?? "(unnamed)";
    const tint = (m) => { if (!m) return; m.diffuse = new pc.Color(1, 0, 0); if (m.emissive) m.emissive = new pc.Color(0, 0, 0); m.update(); };
    // (1) the entity's own instance only
    tint(wall.render.meshInstances[0].material);
    for (let i = 0; i < 4; i += 1) { nf.camera.setPosition(0, 1.6, -14); nf.camera.lookAt(new pc.Vec3(0, 1.5, -26)); nf.step(1 / 60, 2); await wait(20); }
    return { wall: wall.name, material: name, instances: wall.render.meshInstances.length };
  });
  console.log(`[mat] ${JSON.stringify(mat)}`);
  await page.screenshot({ path: "/downloads/mat-entity.png" });
  const mat2 = await page.evaluate(async (name) => {
    const nf = window.__nightfall; const pc = nf.pc;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const tint = (m) => { if (!m) return; m.diffuse = new pc.Color(1, 0, 0); if (m.emissive) m.emissive = new pc.Color(0, 0, 0); m.update(); };
    let touched = 0;
    const walk = (e) => {
      const mi = e.render?.meshInstances;
      if (mi) for (const m of mi) { if ((m.material?.name ?? "(unnamed)") === name) { tint(m.material); touched += 1; } }
      for (const ch of e.children) walk(ch);
    };
    walk(nf.app.root);
    // and every batch instance the renderer holds
    let batched = 0;
    const r = nf.app.renderer;
    const batches = r?.batches ?? nf.app.batches ?? [];
    for (const b of batches) for (const m of (b.meshInstances ?? [])) { if ((m.material?.name ?? "(unnamed)") === name) { tint(m.material); batched += 1; } }
    for (let i = 0; i < 4; i += 1) { nf.camera.setPosition(0, 1.6, -14); nf.camera.lookAt(new pc.Vec3(0, 1.5, -26)); nf.step(1 / 60, 2); await wait(20); }
    return { touched, batched, batchCount: batches.length };
  }, mat.material ?? "");
  console.log(`[mat] all-instances ${JSON.stringify(mat2)}`);
  await page.screenshot({ path: "/downloads/mat-all.png" });
} finally { await browser.close(); server.close(); }
