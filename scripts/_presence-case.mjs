// The presence: with the camera off her she should glide in. Print the predicate's own inputs.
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
    const host = nf.monsters.entityFor("presence");
    const def = nf.monsters.models.definitions.find((d) => d.id === "presence");
    host.setPosition(def.spawn.x, def.spawn.y ?? 0, def.spawn.z);
    nf.monsters.force("presence", "asleep");
    const p = host.getPosition().clone();
    // Six metres north, inside her corridor (z -14.5..14.5), camera turned away from her.
    const px = p.x, pz = p.z + 6;
    nf.player.setPosition(px, p.y + 0.9, pz);
    nf.followCamera.update = () => {};
    nf.capture.hold(px, p.y + 1.55, pz, px, p.y + 1.0, pz + 10);
    if (nf.flashlight.isOn) nf.flashlight.cycle();
    for (let i = 0; i < 5; i += 1) nf.step(1 / 60, 1);
    nf.monsters.force("presence", "present");
    const rows = [];
    for (let i = 0; i < 60 * 8; i += 1) {
      nf.step(1 / 60, 1);
      if (i % 30 === 0) {
        const st = nf.monsters.status.find((s) => s.id === "presence");
        const c = nf.camera.getPosition();
        const f = nf.camera.forward;
        const to = host.getPosition().clone().sub(c);
        const dist = to.length();
        const dot = (f.x * to.x + f.y * to.y + f.z * to.z) / (dist || 1);
        const w = host.getPosition();
        rows.push({
          t: +(i / 60).toFixed(1), state: st.state, d: +st.distance.toFixed(2),
          dot: +dot.toFixed(2), looks: dot > 0.55 && dist > 0.5 && dist < 30,
          cam: [+c.x.toFixed(2), +c.z.toFixed(2)], fwd: [+f.x.toFixed(2), +f.z.toFixed(2)],
          w: [+w.x.toFixed(2), +w.z.toFixed(2)]
        });
      }
    }
    // She is now standing 1.8 m behind him, inside her scare radius and unable to close. The
    // scare needs his eyes: turn the camera onto her and see whether it fires.
    const c = nf.camera.getPosition();
    nf.capture.hold(c.x, c.y, c.z, host.getPosition().x, host.getPosition().y + 1.4, host.getPosition().z);
    const turn = [];
    for (let i = 0; i < 60 * 2; i += 1) {
      nf.step(1 / 60, 1);
      if (i % 15 === 0) {
        const st = nf.monsters.status.find((s) => s.id === "presence");
        turn.push({ t: +(i / 60).toFixed(2), state: st.state, d: +st.distance.toFixed(2) });
      }
    }
    return { rows, turn };
  });
  console.log(JSON.stringify(out, null, 1));
} finally { await browser.close(); server.close(); }
