// Does the crawler close on a player who is walking away in its own room, and if not, why?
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
    host.setPosition(def.spawn.x, def.spawn.y, def.spawn.z);
    nf.monsters.force("crawler", "asleep");
    const p = host.getPosition().clone();
    // In front of it: its own forward, 5 m out, inside the laundry.
    // Four metres east, inside the laundry (x -11.1..-2.1), and staying inside it: the room is
    // only 3.4 m deep either way, so a five-metre case along its axis is a case through a wall.
    const east = { x: 1, z: 0 };
    const base = { x: p.x + east.x * 4, z: p.z };
    nf.player.setPosition(base.x, p.y + 0.9, base.z);
    nf.followCamera.update = () => {};
    nf.capture.hold(base.x, p.y + 1.55, base.z, p.x, p.y + 0.3, p.z);
    nf.flashlight.acquire(); if (!nf.flashlight.isOn) nf.flashlight.cycle();
    for (let i = 0; i < 5; i += 1) nf.step(1 / 60, 1);
    nf.monsters.force("crawler", "present");
    const start = nf.player.getPosition().clone();
    const rows = [];
    let travelled = 0;
    let prev = host.getPosition().clone();
    for (let i = 0; i < 60 * 10; i += 1) {

      // Shuffling in place at walking pace: a floor reader hears movement, and the player stays in
      // the room instead of walking through its wall to make a number.
      // A circle of 0.5 m at 1.4 m/s: constant speed, so the floor reader never loses him at a
      // turning point, and he never leaves the room. The sinusoid before this stopped twice a
      // second and the crawler correctly lost him each time - that was the instrument oscillating,
      // not the creature.
      const omega = 1.4 / 0.5;
      const ang = omega * (i / 60);
      nf.player.setPosition(start.x + Math.cos(ang) * 0.5, start.y, start.z + Math.sin(ang) * 0.5);
      nf.step(1 / 60, 1);
      const w = host.getPosition();
      travelled += Math.hypot(w.x - prev.x, w.z - prev.z);
      prev = w.clone();
      if (i % 30 === 0) {
        const st = nf.monsters.status.find((s) => s.id === "crawler");
        rows.push({ t: +(i / 60).toFixed(1), state: st.state, d: +st.distance.toFixed(2), w: [+w.x.toFixed(2), +w.z.toFixed(2)], player: [+nf.player.getPosition().x.toFixed(2), +nf.player.getPosition().z.toFixed(2)] });
      }
    }
    return { travelled: +travelled.toFixed(2), rows };
  });
  console.log(JSON.stringify(out, null, 1));
} finally { await browser.close(); server.close(); }
