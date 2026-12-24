/** One frame per creature, same distance, same key light, each on its own storey.
 *
 *  The bearing is CHOSEN BY THE FRAME, not by geometry: eight bearings at 3 m, and at each one a
 *  render with the creature and a render without him. The bearing whose frame changes most is the
 *  one he is actually in. Four hand-placed cameras before this produced a wall, the survivor's back,
 *  his backpack and a wall again - a hand-placed camera is not a camera.
 */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { sweepStaleChrome } from "./lib/browser-guard.mjs";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = 4275;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
const out = {};
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?six=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  const all = await page.evaluate(() => window.__nightfall.monsters.models.definitions.map((d) => d.id));
  const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1].split(",") : null;
  const ids = only ? all.filter((id) => only.includes(id)) : all;
  // One bearing at a time so a run fits inside a tool timeout: the bearings were chosen by
  // hide-and-show and are known, so re-searching them every run is waste.
  const bearingArg = process.argv.includes("--bearing") ? Number(process.argv[process.argv.indexOf("--bearing") + 1]) : null;
  console.log("shooting:", ids.join(", "));
  for (const id of ids) {
    const setup = await page.evaluate(async ({ id }) => {
      const nf = window.__nightfall; const pc = nf.pc;
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const models = nf.monsters.models;
      const def = models.definitions.find((d) => d.id === id);
      const p = def.spawn ?? def.position ?? { x: 0, y: 0, z: 0 };
      nf.player.setPosition(p.x, (p.y ?? 0) + 0.9, (p.z ?? 0) + 3.46);
      for (let i = 0; i < 80; i += 1) { await wait(250); if (models.loaded.has(id)) break; }
      const entry = models.loaded.get(id);
      if (!entry) return { error: "not loaded" };
      for (let i = 0; i < 24; i += 1) { nf.step(1 / 60, 2); await wait(20); }
      try { nf.monsters.wake(id); } catch (e) {}
      for (let i = 0; i < 4; i += 1) { nf.step(1 / 60, 2); await wait(20); }
      const host = entry.model.parent;
      const h = host ? host.getWorldTransform().getTranslation(new pc.Vec3()) : entry.model.getWorldTransform().getTranslation(new pc.Vec3());
      const fwd = entry.model.getWorldTransform().getZ().clone().normalize();
      nf.followCamera.update = () => {};
      nf.player.setPosition(0, -60, 0);
      const fl = nf.flashlight;
      if (fl) { fl.acquire(); fl.setSuppressed(true); if (fl.isOn) fl.cycle(); }
      for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
        el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
      }
      window.__six = { id, h: [h.x, h.y, h.z], fwd: [fwd.x, fwd.z], entry };
      const state = (() => { const r = nf.monsters.runtime?.find?.((x) => (x.definition?.id ?? x.id) === id); return r ? (r.state ?? r.ai?.state ?? null) : null; })();
      return { state, floor: +h.y.toFixed(2) };
    }, { id });
    if (setup.error) { out[id] = setup; continue; }
    for (let a = 0; a < 4; a += 1) {
      if (bearingArg !== null && a !== bearingArg) continue;
      await page.evaluate(async ({ a }) => {
        const nf = window.__nightfall; const pc = nf.pc;
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const s = window.__six;
        const h = new pc.Vec3(s.h[0], s.h[1], s.h[2]);
        const ang = (a * Math.PI) / 2 + Math.atan2(s.fwd[0], s.fwd[1]);
        const c = new pc.Vec3(h.x + Math.sin(ang) * 3.0, h.y + 1.55, h.z + Math.cos(ang) * 3.0);
        nf.camera.setPosition(c.x, c.y, c.z);
        nf.camera.lookAt(new pc.Vec3(h.x, h.y + 0.9, h.z));
        if (window.__sixKey) window.__sixKey.destroy();
        const key = new pc.Entity(`six_key_${a}`);
        key.addComponent("light", { type: "point", color: new pc.Color(1, 0.94, 0.86), intensity: 1.6, range: 7, castShadows: false });
        key.setPosition((c.x + h.x) / 2, h.y + 2.2, (c.z + h.z) / 2);
        nf.app.root.addChild(key);
        window.__sixKey = key;
        s.entry.model.enabled = true;
        for (let i = 0; i < 4; i += 1) { nf.step(1 / 60, 2); await wait(20); }
      }, { a });
      await page.screenshot({ path: `/downloads/six-${id}-b${a}-with.png` });
      await page.evaluate(async () => { const nf = window.__nightfall; window.__six.entry.model.enabled = false; for (let i = 0; i < 2; i += 1) nf.step(1 / 60, 2); });
      await page.screenshot({ path: `/downloads/six-${id}-b${a}-without.png` });
      await page.evaluate(() => { window.__six.entry.model.enabled = true; });
    }
    out[id] = { ...setup, bearings: 8 };
  }
  const merged = { ...(await readFile("/tmp/six.json", "utf8").then((t) => JSON.parse(t)).catch(() => ({}))), ...out };
  await writeFile("/tmp/six.json", JSON.stringify(merged, null, 1));
  console.log(JSON.stringify(out, null, 1));
} finally { await browser.close(); server.close(); }
