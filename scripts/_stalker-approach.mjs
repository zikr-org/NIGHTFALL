// Does the stalker actually come? Two phases, because "he never came near me" has two causes.
//
//   node scripts/_stalker-approach.mjs
//
// Phase A  the state the game ships: he is started by the security puzzle, not by the player
//          entering his corridor. The player stands 5 m from him with the torch on for 15 s.
// Phase B  the same position and the same player, after calling the AI's own start() - the call the
//          puzzle makes. If A is dead and B closes, the gate is the fault. If both are dead, it is
//          the approach. If B closes but stops short, the number says where.
//
// Every row is game time. `moved` is how far he travelled in the last interval, which is what tells
// a body pressed against a wall from one that has simply not been told to walk.
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { sweepStaleChrome } from "./lib/browser-guard.mjs";

sweepStaleChrome({ quiet: true });
const DIR = path.resolve(process.argv[2] ?? "dist-harness");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent((req.url ?? "/").split("?")[0]);
  const file = path.join(DIR, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--autoplay-policy=no-user-gesture-required"]
});
const out = {};
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
  await page.setViewport({ width: 320, height: 180, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${server.address().port}/?approach=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 150000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  await page.mouse.click(160, 90);
  out.setup = await page.evaluate(async () => {
    const nf = window.__nightfall;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 400; i += 1) { nf.monsters.pumpLoads(); if (nf.monsters.rosterReady) break; await wait(50); }
    for (let i = 0; i < 120; i += 1) { if (nf.stalkerModel.loaded.has("stalker")) break; await wait(100); }
    const h = nf.stalkerRoot.getWorldTransform().getTranslation(new nf.pc.Vec3());
    // Five metres south of him, on the corridor axis, with the torch lit.
    nf.player.setPosition(h.x, h.y + 0.9, h.z + 5);
    const fl = nf.flashlight;
    if (fl) { fl.acquire(); if (!fl.isOn) fl.cycle(); }
    nf.followCamera.update = () => {};
    nf.step(1 / 60, 2);
    return {
      stalkerAt: { x: +h.x.toFixed(2), y: +h.y.toFixed(2), z: +h.z.toFixed(2) },
      playerAt: (() => { const p = nf.player.getPosition(); return { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) }; })(),
      started: nf.stalkerAI.state ?? null,
      enabled: nf.stalkerRoot.enabled,
      torch: fl?.isOn ?? null
    };
  });
  const phase = async (label, start) => {
    return page.evaluate(async ({ label, start }) => {
      const nf = window.__nightfall;
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      if (start) nf.stalkerAI.start();
      const rows = [];
      let prev = nf.stalkerRoot.getPosition().clone();
      for (let i = 0; i < 60; i += 1) {
        nf.step(1 / 60, 4);
        await wait(10);
        const s = nf.stalkerRoot.getPosition();
        const p = nf.player.getPosition();
        rows.push({
          t: +(i * 4 / 60).toFixed(2),
          d: +s.distance(p).toFixed(2),
          moved: +prev.distance(s).toFixed(2),
          s: nf.stalkerAI.state ?? null,
          en: nf.stalkerRoot.enabled
        });
        prev = s.clone();
      }
      return { label, rows };
    }, { label, start });
  };
  out.phaseA = await phase("A shipped gate", false);
  out.phaseB = await phase("B after start()", true);
  // Phase C: the player runs off behind geometry, making noise, so the stalker keeps a fresh target
  // it can hear but cannot see. A straight-line mover with a slide fallback has to get round a wall
  // to keep closing; if the curve flattens here, that is the "he never comes into the room" shape.
  await page.keyboard.down("KeyW");
  out.phaseC = await page.evaluate(async () => {
    const nf = window.__nightfall;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const s0 = nf.stalkerRoot.getPosition();
    // A point 7 m to his side with the sight line broken, chosen from what the game itself reports.
    let best = null;
    for (let a = 0; a < 24; a += 1) {
      const ang = (a / 24) * Math.PI * 2;
      for (const r of [6, 7, 8, 9]) {
        const x = s0.x + Math.cos(ang) * r, z = s0.z + Math.sin(ang) * r;
        nf.player.setPosition(x, 1.85, z);
        nf.step(1 / 60, 1);
        const seen = nf.stalkerAI.hasLineOfSight();
        if (!seen) { best = { x, z, r, seen }; break; }
      }
      if (best) break;
    }
    if (!best) return { error: "no blind point found" };
    nf.player.setPosition(best.x, 1.85, best.z);
    nf.step(1 / 60, 2);
    const rows = [];
    let prev = nf.stalkerRoot.getPosition().clone();
    for (let i = 0; i < 90; i += 1) {
      nf.step(1 / 60, 4);
      await wait(8);
      const s = nf.stalkerRoot.getPosition();
      const p = nf.player.getPosition();
      rows.push({ t: +(i * 4 / 60).toFixed(2), d: +s.distance(p).toFixed(2), moved: +prev.distance(s).toFixed(2), s: nf.stalkerAI.state ?? null });
      prev = s.clone();
    }
    return { blindPoint: best, rows };
  });
  await page.keyboard.up("KeyW");
  // Phase D: the same blind point, but now he is allowed to arrive somewhere else. A jump in the
  // curve is a re-place; the distance it lands at is rule 3, and it should never be below nine.
  out.phaseD = await page.evaluate(async () => {
    const nf = window.__nightfall;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    // The player is not looking at him: the camera is turned to face away, which is the state a
    // player is in when he has walked into a ward and is looking at the room in front of him.
    const cam = nf.camera.getPosition().clone();
    const toHim = nf.stalkerRoot.getPosition().clone().sub(cam);
    toHim.y = 0;
    toHim.normalize();
    const away = cam.clone().add(toHim.mulScalar(-20));
    nf.camera.lookAt(away.x, cam.y, away.z);
    const rows = [];
    let prev = nf.stalkerRoot.getPosition().clone();
    for (let i = 0; i < 150; i += 1) {
      nf.step(1 / 60, 4);
      await wait(8);
      const s = nf.stalkerRoot.getPosition();
      const p = nf.player.getPosition();
      const moved = prev.distance(s);
      rows.push({
        t: +(i * 4 / 60).toFixed(2),
        d: +s.distance(p).toFixed(2),
        moved: +moved.toFixed(2),
        jump: moved > 1,
        s: nf.stalkerAI.state ?? null
      });
      prev = s.clone();
    }
    return { rows };
  });
  const fmt = (ph) => ph.rows.map((r) => `${String(r.t).padStart(5)}s d=${String(r.d).padStart(5)} moved=${String(r.moved).padStart(4)} ${r.s}${r.en ? "" : " DISABLED"}`).join("\n");
  console.log(JSON.stringify({ setup: out.setup, A: out.phaseA.rows, B: out.phaseB.rows, C: out.phaseC, D: out.phaseD }, null, 1));
  console.error("A shipped gate\n" + fmt(out.phaseA));
  console.error("B after start()\n" + fmt(out.phaseB));
  if (out.phaseC?.rows) console.error("C player behind geometry\nblind " + JSON.stringify(out.phaseC.blindPoint) + "\n" + out.phaseC.rows.map((r) => `${String(r.t).padStart(5)}s d=${String(r.d).padStart(5)} moved=${String(r.moved).padStart(4)} ${r.s}`).join("\n"));
} finally {
  await browser.close();
  server.close();
}
