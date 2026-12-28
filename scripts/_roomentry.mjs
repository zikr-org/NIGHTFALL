// What is in the room on the frame the player walks into it?
//
//   node scripts/_roomentry.mjs <built-dir> <creature-id> [delayMs] [samples]
//
// The player is parked in the corridor outside the creature's room, the camera is held looking
// into the room, and then the player is set down inside the room's own territory - the box the
// director uses to decide he is in that room. From that instant a sample is taken on every frame:
// whether the creature's model is in the scene, what its state is, where its host stands, and the
// screen rect its meshes project to. The game's own preload lines are collected too, because they
// carry the arrival timestamp and the ready timestamp side by side.
//
// Every position used is flood-filled from the player's spawn first: a teleported player is not a
// player, and a probe position the game's own player cannot walk to measures nothing.
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";

const DIR = path.resolve(process.argv[2] ?? "dist-harness");
const ID = (process.argv[3] ?? "nurse").toLowerCase();
const DELAY_MS = Number(process.argv[4] ?? 0);
const SAMPLE_MS = Number(process.argv[5] ?? 12000);
const SHOTS = process.env.SHOTS ?? "/downloads";
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent((req.url ?? "/").split("?")[0]);
  const file = path.join(DIR, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end("no"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio", "--autoplay-policy=no-user-gesture-required"]
});
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
const lines = [];
page.on("console", (m) => {
  const t = m.text();
  if (/\[preload\]|\[monsters\]|\[props\] baked|\[architecture\]|\[shell\]/.test(t)) lines.push(t);
});
await page.setViewport({ width: 480, height: 270, deviceScaleFactor: 1 });
const t0 = Date.now();
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded", timeout: 120000 });
await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 120000 });
const bootedAt = Date.now() - t0;
console.error('[probe] booted at', bootedAt, 'ms');

// Where the player stands, and where he steps in. The room is the creature's own territory, the
// box the director tests; the corridor cell is one the flood fill reaches from the spawn.
const spots = await page.evaluate(({ id }) => {
  const n = window.__nightfall;
  const def = n.monsters.models.definitions.find((d) => d.id === id);
  const t = def.territory;
  const spawn = n.player.getPosition();
  const radius = 0.34;
  // The floor the room is on: the creature's own spawn, so the fill runs on the storey the room
  // belongs to and not on the storey the player happens to start on.
  const origin = { x: def.spawn.x, z: def.spawn.z };
  const feet = (def.spawn.y ?? 0);
  const head = feet + 1.75;
  const blocked = (x, z) => n.colliders.some((c) => {
    if (c.max.y <= feet + 0.02 || c.min.y >= head) return false;
    const nx = Math.max(c.min.x, Math.min(x, c.max.x));
    const nz = Math.max(c.min.z, Math.min(z, c.max.z));
    const dx = x - nx, dz = z - nz;
    return dx * dx + dz * dz < radius * radius - 1e-4;
  });
  // Flood fill the floor at 0.1 m from the spawn.
  const step = 0.15;
  const lo = { x: Math.min(t.minX, origin.x) - 8, hiX: Math.max(t.maxX, origin.x) + 8, z: Math.min(t.minZ, origin.z) - 8, hiZ: Math.max(t.maxZ, origin.z) + 8 };
  const key = (x, z) => `${Math.round(x / step)},${Math.round(z / step)}`;
  const seen = new Set([key(origin.x, origin.z)]);
  const queue = [[origin.x, origin.z]];
  while (queue.length) {
    const [x, z] = queue.pop();
    for (const [dx, dz] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
      const nx = +(x + dx).toFixed(2), nz = +(z + dz).toFixed(2);
      const k = key(nx, nz);
      if (seen.has(k)) continue;
      if (nx < lo.x || nx > lo.hiX || nz < lo.z || nz > lo.hiZ) continue;
      seen.add(k);
      if (blocked(nx, nz)) continue;
      queue.push([nx, nz]);
    }
  }
  const reachable = (x, z) => seen.has(key(x, z));
  // The nearest reachable cell inside the territory, and the nearest reachable cell outside it.
  let inside = null, outside = null;
  for (let x = t.minX; x <= t.maxX; x += step) {
    for (let z = t.minZ; z <= t.maxZ; z += step) {
      const rx = +x.toFixed(2), rz = +z.toFixed(2);
      if (!reachable(rx, rz)) continue;
      const d = Math.hypot(rx - def.spawn.x, rz - def.spawn.z);
      if (!inside || d > inside.d) inside = { x: rx, z: rz, d: +d.toFixed(2) };
    }
  }
  for (let x = t.minX - 6; x <= t.maxX + 6; x += step) {
    for (let z = t.minZ - 6; z <= t.maxZ + 6; z += step) {
      const rx = +x.toFixed(2), rz = +z.toFixed(2);
      const isIn = rx >= t.minX && rx <= t.maxX && rz >= t.minZ && rz <= t.maxZ;
      if (isIn || !reachable(rx, rz)) continue;
      const d = Math.hypot(rx - t.minX, rz - t.minZ);
      if (!outside || d < outside.d) outside = { x: rx, z: rz, d: +d.toFixed(2) };
    }
  }
  return {
    creature: id,
    territory: t,
    spawn: [+spawn.x.toFixed(2), +spawn.y.toFixed(2), +spawn.z.toFixed(2)],
    cells: seen.size,
    floodFrom: [origin.x, feet, origin.z],
    inside, outside,
    anchor: [+def.spawn.x.toFixed(2), +(def.spawn.y ?? 0).toFixed(2), +def.spawn.z.toFixed(2)],
    awakenRadius: def.behavior.awakenRadius,
    deferred: n.monsters.models.deferred.size
  };
}, { id: ID });

// Park the player outside, hold the camera looking into the room, then step him in.
const armed = await page.evaluate(({ spots, id }) => {
  const n = window.__nightfall;
  const y = spots.anchor[1] + 0.9;
  n.player.setPosition(new n.pc.Vec3(spots.outside.x, y, spots.outside.z));
  const a = spots.anchor;
  // Camera at the player's eye, aimed at the creature's anchor: what the door shows him.
  n.capture.hold(spots.outside.x, y + 0.65, spots.outside.z, a[0], a[1] + 1.0, a[2]);
  window.__samples = [];
  window.__entryAt = null;
  window.__sample = () => {
    const now = performance.now();
    const model = n.monsters.models.loaded.get(id);
    const host = n.monsters.entityFor(id);
    const status = n.monsters.status.find((s) => s.id === id);
    let rect = null, instances = 0;
    if (model) {
      let minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9, any = false;
      model.model.forEach((node) => {
        if (!node.render?.meshInstances) return;
        for (const mi of node.render.meshInstances) {
          instances += 1;
          const box = mi.aabb;
          if (!box) continue;
          const wt = mi.node.getWorldTransform();
          for (const sx of [0, 1]) for (const sy of [0, 1]) for (const sz of [0, 1]) {
            const p = new n.pc.Vec3(
              sx ? box.getMax().x : box.getMin().x,
              sy ? box.getMax().y : box.getMin().y,
              sz ? box.getMax().z : box.getMin().z
            );
            wt.transformPoint(p, p);
            const s = n.camera.camera.worldToScreen(p, new n.pc.Vec3());
            if (!Number.isFinite(s.x) || !Number.isFinite(s.y) || Math.abs(s.x) > 1e5 || Math.abs(s.y) > 1e5) continue;
            any = true;
            minx = Math.min(minx, s.x); maxx = Math.max(maxx, s.x);
            miny = Math.min(miny, s.y); maxy = Math.max(maxy, s.y);
          }
        }
      });
      rect = any ? [Math.round(minx), Math.round(miny), Math.round(maxx - minx), Math.round(maxy - miny)] : null;
    }
    const hostPos = host?.getPosition();
    const playerPos = n.player.getPosition();
    return {
      t: Math.round(now),
      entry: window.__entryAt === null ? null : Math.round(now - window.__entryAt),
      player: [+playerPos.x.toFixed(2), +playerPos.z.toFixed(2)],
      state: status?.state ?? null,
      distance: status ? +status.distance.toFixed(2) : null,
      loaded: !!model,
      rosterReady: n.monsters.rosterReady,
      instances,
      host: hostPos ? [+hostPos.x.toFixed(2), +hostPos.y.toFixed(2), +hostPos.z.toFixed(2)] : null,
      rect
    };
  };
  window.__armTick = () => {
    if (window.__entryAt !== null) return;
    window.__entryAt = performance.now();
    n.player.setPosition(new n.pc.Vec3(spots.inside.x, y, spots.inside.z));
  };
  return { parked: [spots.outside.x, spots.outside.z], inside: [spots.inside.x, spots.inside.z], deferred: n.monsters.models.deferred.size };
}, { spots, id: ID });

console.error('[probe] spots', JSON.stringify(spots));
if (DELAY_MS > 0) await new Promise((r) => setTimeout(r, DELAY_MS));
// Start the series and step him in on the next frame boundary.
await page.evaluate(() => {
  const tick = () => {
    window.__samples.push(window.__sample());
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
if (process.env.AFTER_ROSTER === "1") {
  await page.waitForFunction("window.__nightfall.monsters.rosterReady === true", { timeout: 180000 });
  console.error("[probe] roster ready at", Date.now() - t0, "ms");
}
await new Promise((r) => setTimeout(r, 250));
await page.evaluate(() => window.__armTick());

const shots = [];
const shotAt = [200, 1500, 4000];
let elapsed = 0;
for (const at of shotAt) {
  const wait = at - elapsed;
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  elapsed = at;
  if (elapsed > SAMPLE_MS) break;
  const file = `${SHOTS}/roomentry-${ID}-${String(at).padStart(4, "0")}ms.png`;
  await page.screenshot({ path: file });
  shots.push({ at, file });
}
const samples = await page.evaluate(() => window.__samples);
const tail = await page.evaluate(({ id }) => {
  const n = window.__nightfall;
  const model = n.monsters.models.loaded.get(id);
  return {
    deferredLeft: n.monsters.models.deferred.size,
    loaded: !!model,
    status: n.monsters.status.find((s) => s.id === id),
    now: Math.round(performance.now())
  };
}, { id: ID });
console.log(JSON.stringify({ build: DIR, bootedAt, spots, armed, tail, shots, lines, samples }, null, 1));
await browser.close();
server.close();
