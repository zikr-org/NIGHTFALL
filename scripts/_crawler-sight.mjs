// The crawler's two senses: a still player, torch on, at 2.5 m must be noticed and reached; the
// same player in the dark must be invisible. Same pose, one variable.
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
    const host = nf.monsters.entityFor("crawler");
    const def = nf.monsters.models.definitions.find((d) => d.id === "crawler");
    const run = (lit) => {
      host.setPosition(def.spawn.x, def.spawn.y, def.spawn.z);
      nf.monsters.force("crawler", "asleep");
      const p = host.getPosition().clone();
      // 2.5 m east, inside the laundry, in front of it.
      nf.player.setPosition(p.x + 2.5, p.y + 0.9, p.z);
      nf.followCamera.update = () => {};
      nf.capture.hold(p.x + 2.5, p.y + 1.55, p.z, p.x, p.y + 0.3, p.z);
      nf.flashlight.acquire();
      // cycle() walks off -> narrow -> wide -> off, so one press from on is not off.
      for (let i = 0; i < 3 && nf.flashlight.isOn !== lit; i += 1) nf.flashlight.cycle();
      nf.monsters.setPlayerLit(nf.flashlight.isOn);
      for (let i = 0; i < 5; i += 1) nf.step(1 / 60, 1);
      nf.monsters.force("crawler", "present");
      const rows = [];
      let travelled = 0, prev = host.getPosition().clone(), contact = null;
      for (let i = 0; i < 60 * 8; i += 1) {
        nf.player.setPosition(p.x + 2.5, p.y + 0.9, p.z);
        nf.step(1 / 60, 1);
        const w = host.getPosition();
        travelled += Math.hypot(w.x - prev.x, w.z - prev.z); prev = w.clone();
        const st = nf.monsters.status.find((s) => s.id === "crawler");
        if (contact === null && st.distance <= def.behavior.scareRadius) contact = +(i / 60).toFixed(2);
        if (i % 30 === 0) rows.push({ t: +(i / 60).toFixed(1), state: st.state, d: +st.distance.toFixed(2) });
      }
      return { lit: nf.flashlight.isOn, travelled: +travelled.toFixed(2), contact, rows: rows.slice(0, 10) };
    };
    return { on: run(true), off: run(false) };
  });
  console.log(JSON.stringify(out, null, 1));
} finally { await browser.close(); server.close(); }
