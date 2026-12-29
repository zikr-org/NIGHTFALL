// Why two fairness cases cannot be authored: what is around the nurse, and what the zombie does.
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
    const near = (p, r) => nf.colliders.filter((c) => {
      const cx = Math.max(c.min.x, Math.min(p.x, c.max.x));
      const cz = Math.max(c.min.z, Math.min(p.z, c.max.z));
      return Math.hypot(p.x - cx, p.z - cz) < r;
    }).map((c) => ({ min: c.min.toArray().map((v) => +v.toFixed(2)), max: c.max.toArray().map((v) => +v.toFixed(2)) }));
    const report = {};
    for (const id of ["nurse", "zombie"]) {
      const host = nf.monsters.entityFor(id);
      const def = nf.monsters.models.definitions.find((d) => d.id === id);
      host.setPosition(def.spawn.x, def.spawn.y ?? 0, def.spawn.z);
      nf.monsters.force(id, "asleep");
      const p = host.getPosition();
      const blocked = nf.colliders.some((c) => {
        if (c.max.y <= p.y + 0.02 || c.min.y >= p.y + 1.75) return false;
        const nx = Math.max(c.min.x, Math.min(p.x, c.max.x));
        const nz = Math.max(c.min.z, Math.min(p.z, c.max.z));
        return (p.x - nx) ** 2 + (p.z - nz) ** 2 < 0.34 * 0.34 - 1e-4;
      });
      // A short walk-in-the-room probe: 24 bearings at 5 m, which of them are free.
      const free = [];
      for (let a = 0; a < 24; a += 1) {
        const ang = (a / 24) * Math.PI * 2;
        const x = +(p.x + Math.cos(ang) * 5).toFixed(2), z = +(p.z + Math.sin(ang) * 5).toFixed(2);
        const hit = nf.colliders.some((c) => {
          if (c.max.y <= p.y + 0.02 || c.min.y >= p.y + 1.75) return false;
          const nx = Math.max(c.min.x, Math.min(x, c.max.x));
          const nz = Math.max(c.min.z, Math.min(z, c.max.z));
          return (x - nx) ** 2 + (z - nz) ** 2 < 0.34 * 0.34 - 1e-4;
        });
        if (!hit) free.push([x, z]);
      }
      let afterWake = null;
      if (id === "zombie") {
        nf.monsters.wake(id);
        for (let i = 0; i < 60; i += 1) nf.step(1 / 60, 1);
        afterWake = nf.monsters.status.find((s) => s.id === id);
      }
      // For the nurse, which nearby cells are clear of every collider, so a spawn can be chosen
      // from numbers instead of moved until it looks right.
      const clearAround = id === "nurse"
        ? [[5, 1.2], [5, 1.0], [4.6, 1.5], [5.4, 1.5], [4.6, 1.0], [5.4, 1.0], [5, 0.9], [6.0, 1.5], [4.0, 1.5], [5, 2.6]]
          .map(([x, z]) => ({ x, z, blocked: nf.colliders.some((c) => {
            if (c.max.y <= 0.02 || c.min.y >= 1.75) return false;
            const nx = Math.max(c.min.x, Math.min(x, c.max.x));
            const nz = Math.max(c.min.z, Math.min(z, c.max.z));
            return (x - nx) ** 2 + (z - nz) ** 2 < 0.34 * 0.34 - 1e-4;
          }) }))
        : undefined;
      // For the zombie, put the player in its own room first, then wake it: a player 36 m away is
      // not a case, and the earlier "it never notices" was measured from the game's spawn point.
      let zombieCase = null;
      if (id === "zombie") {
        nf.player.setPosition(p.x + 5, p.y + 0.9, p.z);
        for (let i = 0; i < 5; i += 1) nf.step(1 / 60, 1);
        nf.monsters.wake(id);
        const rows = [];
        for (let i = 0; i < 60 * 4; i += 1) {
          nf.step(1 / 60, 1);
          if (i % 30 === 0) rows.push({ t: +(i / 60).toFixed(1), state: nf.monsters.status.find((s) => s.id === id).state, d: +nf.player.getPosition().distance(host.getPosition()).toFixed(2) });
        }
        zombieCase = rows;
      }
      report[id] = { spawn: [p.x, p.y, p.z], spawnBlocked: blocked, collidersWithin3m: near(p, 3).length, samples: near(p, 3).slice(0, 6), freeCellsAt5m: free.length, afterWake, clearAround, zombieCase };
    }
    return report;
  });
  console.log(JSON.stringify(out, null, 1));
} finally { await browser.close(); server.close(); }
