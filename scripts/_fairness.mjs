// The fairness question, per creature: how long does the player have between hearing it and
// being touched by it?
//
//   node scripts/_fairness.mjs <dir> [--only id,id] [--dist 6]
//
// Three cases, because a cue that only works when you are already looking at the thing is not a
// warning:
//   standing  - the player stands still, torch on, facing the creature
//   backing   - the player walks backwards, still facing it, torch on (the real input path: S)
//   unaware   - the player stands still with the torch off and the camera turned away
//
// The player is set down on a cell the flood fill reaches from the creature's own spawn, so every
// position is one the game's own player could stand on. The clock is game time (1/60 steps).
// "Cue" means an authored cue the game asks the audio system to play for this creature:
// soundscape.playCue, MonsterVoices.cue and VoicePlayer.play. Footfalls are continuous approach
// texture, not a cue, and are not counted - the number reported is the first authored cue.
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { sweepStaleChrome } from "./lib/browser-guard.mjs";

sweepStaleChrome({ quiet: true });
const DIR = path.resolve(process.argv[2] ?? "dist-harness");
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const ONLY = arg("--only", null)?.split(",") ?? null;
const DIST = Number(arg("--dist", "6"));
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent((req.url ?? "/").split("?")[0]);
  const file = path.join(DIR, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio", "--autoplay-policy=no-user-gesture-required"]
});
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${server.address().port}/?fair=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 150000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  await page.evaluate(async () => {
    const nf = window.__nightfall;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 600; i += 1) { nf.monsters.pumpLoads(); if (nf.monsters.rosterReady) break; await wait(100); }
  });
  const ids = ONLY ?? await page.evaluate(() => window.__nightfall.monsters.models.definitions.map((d) => d.id));
  const out = {};
  // The table carries its own ruler. Every number below is in seconds of game time, and the player's
  // walk speed is what those seconds are measured against: when the survivor lane changes it, a table
  // that does not say which scale it was taken on cannot be compared with the last one.
  //
  // The game does not expose the tuning constant to the harness, so this measures it - one game second
  // of the same KeyW input the cases use, from rest. If the measurement fails the header says so in
  // words rather than printing null, because a null in a fairness table reads as a measurement of zero.
  const huntSpeed = await page.evaluate(() => {
    const nf = window.__nightfall;
    return Object.fromEntries(nf.monsters.models.definitions.map((d) => [d.id, d.gait?.huntSpeed ?? null]));
  });
  await page.keyboard.down("KeyW");
  const walked = await page.evaluate(() => {
    const nf = window.__nightfall;
    const from = nf.player.getPosition().clone();
    nf.step(1 / 60, 60);
    return { metres: from.distance(nf.player.getPosition()) };
  });
  await page.keyboard.up("KeyW");
  out.__scale = {
    walkSpeed: walked.metres > 0.05 ? +walked.metres.toFixed(3) : `not measurable: the player moved ${walked.metres.toFixed(3)} m in one game second of KeyW`,
    walkSpeedSource: "measured: one game second of KeyW from rest, so it includes the acceleration ramp and is the speed the player crosses a room at, not the tuning constant",
    huntSpeed
  };
  for (const id of ids) {
    for (const mode of ["standing", "backing", "unaware"]) {
      if (mode === "backing") await page.keyboard.down("KeyS");
      const result = await page.evaluate(async ({ id, mode, dist }) => {
        const nf = window.__nightfall;
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const isStalker = id === "stalker";
        const system = isStalker ? nf.stalkerModel : nf.monsters.models;
        const entry = system.loaded.get(id);
        if (!entry) return { error: "not loaded" };
        const host = isStalker ? nf.stalkerRoot : entry.model.parent;
        const h = host.getWorldTransform().getTranslation(new nf.pc.Vec3());
        const def = isStalker ? null : nf.monsters.models.definitions.find((d) => d.id === id);
        // Flood fill the creature's own floor and take the reachable cell nearest `dist` metres.
        const radius = 0.34, feet = h.y, head = feet + 1.75;
        const blocked = (x, z) => nf.colliders.some((c) => {
          if (c.max.y <= feet + 0.02 || c.min.y >= head) return false;
          const nx = Math.max(c.min.x, Math.min(x, c.max.x));
          const nz = Math.max(c.min.z, Math.min(z, c.max.z));
          const dx = x - nx, dz = z - nz;
          return dx * dx + dz * dz < radius * radius - 1e-4;
        });
        const step = 0.15;
        const key = (x, z) => `${Math.round(x / step)},${Math.round(z / step)}`;
        const seen = new Set([key(h.x, h.z)]);
        const queue = [[h.x, h.z]];
        // Line of sight, by the same body test: a player behind a wall is not a player the
        // creature can warn, and a reading taken through a wall measures nothing.
        const sees = (x, z) => {
          for (let i = 1; i < 16; i += 1) {
            const t = i / 16;
            if (blocked(h.x + (x - h.x) * t, h.z + (z - h.z) * t)) return false;
          }
          return true;
        };
        // Inside the room it owns, when it owns one: a player six metres away through a doorway is
        // outside the creature's territory, and a creature that stops at its own threshold is being
        // correct - that reading would be of the leash, not of the approach. And in front of it:
        // a case placed behind a 140-degree cone measures its back.
        const box = def?.territory;
        let best = null;
        while (queue.length) {
          const [x, z] = queue.pop();
          const d = Math.hypot(x - h.x, z - h.z);
          const inside = !box || (x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ);
          if (inside && d >= Math.max(1.6, dist - 2.5) && d <= dist + 2.5 && !blocked(x, z) && sees(x, z)) {
            const fwd = host.forward;
            const facing = (fwd.x * (x - h.x) + fwd.z * (z - h.z)) / (d || 1);
            const score = Math.abs(d - dist) + (facing < 0.2 ? 10 : 0);
            if (!best || score < best.score) best = { x: +x.toFixed(2), z: +z.toFixed(2), d: +d.toFixed(2), score, facing: +facing.toFixed(2) };
          }
          for (const [dx, dz] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
            const nx = +(x + dx).toFixed(2), nz = +(z + dz).toFixed(2);
            const k = key(nx, nz);
            if (seen.has(k)) continue;
            if (Math.hypot(nx - h.x, nz - h.z) > dist + 4) continue;
            seen.add(k);
            if (blocked(nx, nz)) continue;
            queue.push([nx, nz]);
          }
        }
        if (!best) return { error: "no reachable cell at that distance" };
        nf.player.setPosition(best.x, feet + 0.9, best.z);
        nf.followCamera.update = () => {};
        if (mode === "unaware") {
          // Facing away from the creature, torch off.
          nf.capture.hold(best.x, feet + 1.55, best.z, h.x * 2 - best.x, feet + 1.0, h.z * 2 - best.z);
          if (nf.flashlight.isOn) nf.flashlight.cycle();
        } else {
          nf.capture.hold(best.x, feet + 1.55, best.z, h.x, feet + 1.0, h.z);
          nf.flashlight.acquire();
          if (!nf.flashlight.isOn) nf.flashlight.cycle();
        }
        if (isStalker) nf.stalkerAI.start(); else nf.monsters.force(id, "present");
        // The audio engine is NOT ready in this harness (measured: nf.audio.isReady false, context
        // null), so every playCue is a silent no-op here and an audio-cue reading would be a
        // reading of the harness. What is measured instead is what the player sees: the director's
        // own notice/scare events and the threat line, which are DOM-side and engine-independent.
        const cues = [];
        let clock = 0;
        const onNotice = (e) => cues.push({ t: +clock.toFixed(2), kind: "notice", id: e.detail?.id ?? "?" });
        const onScare = (e) => cues.push({ t: +clock.toFixed(2), kind: "scare", id: e.detail?.id ?? "?" });
        window.addEventListener("nightfall:monster-notice", onNotice);
        window.addEventListener("nightfall:monster-scare", onScare);
        const threatEl = document.querySelector("#threat-warning");
        let lastThreat = threatEl?.textContent ?? "";
        const mine = () => cues.filter((c) => (isStalker ? true : c.id === id));
        const reach = isStalker ? 1.6 : def.behavior.scareRadius;
        let contactAt = null;
        for (let frame = 0; frame < 60 * 30; frame += 1) {
          nf.step(1 / 60, 1);
          clock = frame / 60;
          const d = nf.player.getPosition().distance(host.getPosition());
          const threatNow = threatEl?.textContent ?? "";
          if (threatNow && threatNow !== lastThreat) {
            cues.push({ t: +clock.toFixed(2), kind: "threat", id: threatNow.slice(0, 40) });
            lastThreat = threatNow;
          }
          if (d <= reach) { contactAt = +clock.toFixed(2); break; }
        }
        return {
          mode,
          startDistance: best.d,
          cell: [best.x, best.z],
          reach,
          contactAt,
          firstCue: mine().length ? mine()[0].t : null,
          lead: mine().length && contactAt !== null ? +(contactAt - mine()[0].t).toFixed(2) : null,
          cues: mine().slice(0, 8)
        };
      }, { id, mode, dist: DIST });
      out[`${id}:${mode}`] = result;
      if (mode === "backing") await page.keyboard.up("KeyS");
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  console.log(JSON.stringify(out, null, 1));
} finally {
  await browser.close();
  server.close();
}
