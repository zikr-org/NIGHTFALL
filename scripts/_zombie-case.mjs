// Why does the woken zombie not notice a player five metres away in its own room?
//
// Two wake paths, side by side, because they are not the same state:
//   A  monsters.wake(id)                          - what a probe reaches for
//   B  wake + freeze(idle) for 3.5 s + unfreeze    - what Game.ts's wakeFighter does (the shutter)
// Each row carries the state, the distance, and the line of sight from the creature's eye to the
// player's chest, computed with the same box set the game's own raycast uses.
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".glb": "model/gltf-binary" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--autoplay-policy=no-user-gesture-required"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 120000, polling: 500 });
  await page.mouse.click(120, 120);
  await new Promise((r) => setTimeout(r, 400));
  const out = await page.evaluate(async () => {
    const nf = window.__nightfall;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 600; i += 1) { nf.monsters.pumpLoads(); if (nf.monsters.rosterReady) break; await wait(100); }
    const host = nf.monsters.entityFor("zombie");
    const def = nf.monsters.models.definitions.find((d) => d.id === "zombie");
    // Segment vs the game's own box set, with the eye and the chest as the game uses them.
    const ray = (from, to) => {
      const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
      let best = null;
      for (const c of nf.colliders) {
        let t0 = 0, t1 = 1, ok = true;
        for (const ax of ["x", "y", "z"]) {
          const o = from[ax], dir = d[ax];
          if (Math.abs(dir) < 1e-9) { if (o < c.min[ax] || o > c.max[ax]) { ok = false; break; } continue; }
          let a = (c.min[ax] - o) / dir, b = (c.max[ax] - o) / dir;
          if (a > b) [a, b] = [b, a];
          t0 = Math.max(t0, a); t1 = Math.min(t1, b);
          if (t0 > t1) { ok = false; break; }
        }
        if (ok && t1 > 0.001 && t0 < 0.999 && (!best || t0 < best.t)) best = { t: +t0.toFixed(3), box: c.min.toArray().map((v) => +v.toFixed(2)).concat(c.max.toArray().map((v) => +v.toFixed(2))) };
      }
      return best;
    };
    const run = (path) => {
      host.setPosition(def.spawn.x, def.spawn.y, def.spawn.z);
      nf.monsters.force("zombie", "asleep");
      const p = host.getPosition().clone();
      nf.player.setPosition(p.x - 3.8, p.y + 0.9, p.z);
      nf.followCamera.update = () => {};
      nf.capture.hold(p.x - 3.8, p.y + 1.55, p.z, p.x, p.y + 1.0, p.z);
      nf.flashlight.acquire(); if (!nf.flashlight.isOn) nf.flashlight.cycle();
      for (let i = 0; i < 5; i += 1) nf.step(1 / 60, 1);
      const rows = [];
      const sample = (t) => {
        const st = nf.monsters.status.find((s) => s.id === "zombie");
        const eye = host.getPosition().clone(); eye.y += def.eyeHeight;
        const chest = nf.player.getPosition().clone(); chest.y += 0.9;
        rows.push({ t: +t.toFixed(1), state: st.state, d: +st.distance.toFixed(2), blockedAt: ray(eye, chest) });
      };
      nf.monsters.wake("zombie");
      if (path === "B") nf.monsters.freeze("zombie", "idle");
      for (let i = 0; i < 60 * 5; i += 1) {
        nf.step(1 / 60, 1);
        if (path === "B" && i === Math.round(3.5 * 60)) nf.monsters.unfreeze("zombie");
        if (i % 30 === 0) sample(i / 60);
      }
      return rows;
    };
    return { A: run("A"), B: run("B") };
  });
  console.log(JSON.stringify(out, null, 1));
} finally { await browser.close(); server.close(); }
