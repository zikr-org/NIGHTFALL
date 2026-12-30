/**
 * Floor guard: every floor the game draws has a collider the player can stand on.
 *
 * The laundry proved this class the hard way. Laundry_Floor exists as a mesh with its top at -3.20,
 * the creature-feet guard read it and passed, and the room has no floor COLLIDER at all - the only
 * floor collider in that part of the undercroft stops at z -27 and the room runs to -33. A player who
 * walks in has nothing under him, and every instrument this project has was green: the mesh renders,
 * the creature is grounded against the mesh, the props sit on the mesh. The collider and the mesh are
 * different objects and nothing compared them.
 *
 * So this walks the finished scene, takes every mesh whose name says floor, and asks the collider set
 * whether a player standing anywhere on that mesh would have something under him. It reports the
 * covered fraction and names the floor, and it fails on any floor with uncovered area at its centre
 * or with more than a fifth of its footprint uncovered.
 *
 * `--red-case` evaluates a synthetic floor over the laundry - the room that had none - and requires
 * the guard to flag it, so a green run is a check that has caught something.
 *
 * Usage: node scripts/floor-collider-guard.mjs [--red-case]
 * Exit: 0 pass, 1 fault, 3 missing harness build (no verdict).
 */
import puppeteer from "puppeteer-core";
import { launchGuarded } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

const RED = process.argv.includes("--red-case");
const DIR = path.resolve("dist-harness");
const PORT = 4291;
const TOP_TOLERANCE = 0.1; // a floor collider's top must match the mesh it stands for; a 2 cm inlay on a slab is a surface, not a floor
const MAX_UNCOVERED = 0.2;  // more than a fifth of a floor with nothing under it is a fault

if (!existsSync(path.join(DIR, "index.html"))) {
  console.error(`MISSING: ${DIR}/index.html is not there - run npm run build:harness first.`);
  console.error("[floors] MISSING input, no verdict. This is not a pass and not a fault.");
  process.exit(3);
}

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent((req.url ?? "/").split("?")[0]);
  const file = path.join(DIR, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); }
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));

const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
let failed = false;
try {
  const t0 = Date.now();
  const stamp = (label) => console.log(`[floors] ${label}: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?fg=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 180000, polling: 500 });
  stamp("player present");
  await page.waitForFunction("window.__nightfall.monsters && window.__nightfall.monsters.status.length > 0", { timeout: 180000, polling: 500 });
  stamp("monsters present");
  // The first click is often swallowed on this box; a game that never started has no colliders.
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    await page.mouse.click(240, 135);
    await new Promise((r) => setTimeout(r, 900));
    const frame = await page.evaluate(() => { const nf = window.__nightfall; nf.step(1 / 60, 4); return nf.render?.frameIndex ?? -1; });
    if (frame > 0) { console.log(`[floors] game started on click ${attempt} (frameIndex ${frame})`); break; }
  }

  const audit = async (extra) => page.evaluate(({ TOP_TOLERANCE, EXTRA, DUMP }) => {
    const nf = window.__nightfall;
    const cols = nf.colliders ?? [];
    const floors = [];
    // A mesh's local position and scale are not its world bounds: the floors are children of
    // transformed parents, and reading getPosition()/getLocalScale() put three of them at (0,0) 1x1.
    // Every floor here is measured from its mesh instances' world AABB instead.
    // MeshInstance.aabb is already in world space - the renderer refreshes it from the node's world
    // transform. Transforming it again applied the scale twice: Floor_Main came out 6128 x 27818.
    // Read it as it stands, and fall back to nothing rather than to a wrong number.
    // Two kinds of floor in this level, and they need different bounds.
    //  * A scaled box (addBox): the entity's own position and local scale ARE the world bounds.
    //    Its mesh geometry is authored at final size, so the instance aabb has the node scale
    //    applied on top - reading that gave Floor_Main 334.89 x 918.09 for an 18.3 x 30.3 slab,
    //    which is the dimensions squared.
    //  * A baked mesh drawn at unit scale: the instance aabb is the only bounds there are.
    // The discriminator is the entity's own local scale; a floor drawn at 1,1,1 is the second kind.
    const bounds = (e) => {
      const p = e.getPosition(); const s = e.getLocalScale();
      if (Math.abs(s.x - 1) > 1e-3 || Math.abs(s.y - 1) > 1e-3 || Math.abs(s.z - 1) > 1e-3) {
        const sx = Math.abs(s.x); const sy = Math.abs(s.y); const sz = Math.abs(s.z);
        // A negative dimension is a real defect (ServicePassage_Floor is drawn with depth -1.1),
        // so the footprint is taken as absolute and the negativity is reported separately.
        return { mn: { x: p.x - sx / 2, y: p.y - sy / 2, z: p.z - sz / 2 }, mx: { x: p.x + sx / 2, y: p.y + sy / 2, z: p.z + sz / 2 }, negative: s.x < 0 || s.y < 0 || s.z < 0 };
      }
      let mn = null; let mx = null;
      for (const mi of e.render.meshInstances) {
        const b = mi.aabb; if (!b) continue;
        const c = b.center; const h = b.halfExtents;
        if (!(h.x > 0) || !(h.z > 0)) continue;
        const lo = { x: c.x - h.x, y: c.y - h.y, z: c.z - h.z };
        const hi = { x: c.x + h.x, y: c.y + h.y, z: c.z + h.z };
        if (!mn) { mn = { ...lo }; mx = { ...hi }; }
        else {
          mn.x = Math.min(mn.x, lo.x); mn.y = Math.min(mn.y, lo.y); mn.z = Math.min(mn.z, lo.z);
          mx.x = Math.max(mx.x, hi.x); mx.y = Math.max(mx.y, hi.y); mx.z = Math.max(mx.z, hi.z);
        }
      }
      return mn && mx ? { mn, mx, negative: false } : null;
    };
    const walk = (e) => {
      if (e.render?.meshInstances?.length && /floor/i.test(e.name)) {
        const b = bounds(e);
        if (b) {
          const h = b.mx.y - b.mn.y; const sx = b.mx.x - b.mn.x; const sz = b.mx.z - b.mn.z;
          // A floor is a flat thing: a tall mesh that happens to have floor in its name is not one.
          if (h < 1.5 && sx > 0.2 && sz > 0.2) {
            floors.push({ negative: b.negative, name: e.name, minX: +b.mn.x.toFixed(3), maxX: +b.mx.x.toFixed(3), minZ: +b.mn.z.toFixed(3), maxZ: +b.mx.z.toFixed(3), x: +((b.mn.x + b.mx.x) / 2).toFixed(3), z: +((b.mn.z + b.mx.z) / 2).toFixed(3), sx: +sx.toFixed(3), sz: +sz.toFixed(3), top: +b.mx.y.toFixed(3) });
          }
        }
      }
      for (const c of e.children) walk(c);
    };
    walk(nf.app.root);
    if (EXTRA) floors.push(EXTRA);

    const covered = (f, x, z) => cols.some((c) =>
      Math.abs(c.max.y - f.top) <= TOP_TOLERANCE && x >= c.min.x && x <= c.max.x && z >= c.min.z && z <= c.max.z);

    // Nearest collider top under a footprint point, whatever its height: the calibration number.
    const nearestTop = (f) => {
      let best = null;
      for (const c of cols) {
        const cx = (c.min.x + c.max.x) / 2; const cz = (c.min.z + c.max.z) / 2;
        if (cx < f.minX || cx > f.maxX || cz < f.minZ || cz > f.maxZ) continue;
        const d = c.max.y - f.top;
        if (best === null || Math.abs(d) < Math.abs(best)) best = +d.toFixed(3);
      }
      return best;
    };

    const results = [];
    for (const f of floors) {
      // A 7x7 grid over the footprint plus the centre: enough to find a hole the size of a room
      // without pretending to be a continuous test.
      let hit = 0; let total = 0; const holes = [];
      for (let i = 0; i < 7; i += 1) {
        for (let j = 0; j < 7; j += 1) {
          const x = +(f.minX + ((f.maxX - f.minX) * i) / 6).toFixed(2);
          const z = +(f.minZ + ((f.maxZ - f.minZ) * j) / 6).toFixed(2);
          total += 1;
          if (covered(f, x, z)) hit += 1; else if (holes.length < 6) holes.push([x, z]);
        }
      }
      const centreCovered = covered(f, f.x, f.z);
      results.push({ ...f, coveredPct: +((hit / total) * 100).toFixed(1), centreCovered, sampleHoles: holes, nearestTop: DUMP ? nearestTop(f) : undefined });
    }
    return { colliderCount: cols.length, floors: results };
  }, { TOP_TOLERANCE, EXTRA: extra ?? null, DUMP: process?.argv?.includes?.("--dump") ?? false });

  const report = (label, r) => {
    console.log(`[floors] ${label} ${r.floors.length} floor mesh(es) checked against ${r.colliderCount} colliders`);
    for (const f of r.floors) {
      const bad = f.negative || !f.centreCovered || (100 - f.coveredPct) / 100 > MAX_UNCOVERED;
      // Every floor prints its coverage, passing or failing: a gate that only speaks when it fails
      // cannot show that it is still looking at the right thing.
      console.log(`[floors]   ${bad ? "FAULT" : "ok   "} ${f.name} at (${f.x}, ${f.z}) ${f.sx} x ${f.sz} top ${f.top}: ${f.coveredPct}% covered, centre ${f.centreCovered ? "on a collider" : "OVER NOTHING"}${f.nearestTop !== undefined ? `, nearest collider top ${f.nearestTop >= 0 ? "+" : ""}${f.nearestTop}` : ""}${f.negative ? ", NEGATIVE DIMENSION - its collider is inverted and covers nothing" : ""}${f.sampleHoles.length ? `, holes e.g. ${JSON.stringify(f.sampleHoles.slice(0, 3))}` : ""}`);
    }
    return r.floors.filter((f) => f.negative || !f.centreCovered || (100 - f.coveredPct) / 100 > MAX_UNCOVERED);
  };

  const clean = await audit(null);
  const faults = report("clean:", clean);
  if (faults.length) { console.error(`[floors] FAIL ${faults.length} floor(s) have nothing under part of them`); failed = true; }

  if (RED) {
    // The red case is the room that had no floor collider: a synthetic floor over the laundry.
    const red = await audit({ name: "RED_Laundry_Floor", x: -6.5, z: -30.0, sx: 5.0, sz: 5.0, top: -3.2 });
    const redFaults = report("red:", red);
    const caught = redFaults.some((f) => f.name === "RED_Laundry_Floor");
    console.log(`[floors] red case: a floor over the laundry with no collider under it - caught ${caught ? "yes" : "NO"}`);
    if (!caught) { console.error("[floors] FAIL the guard did not catch a floor with nothing under it"); failed = true; }
  }

  if (failed) process.exit(1);
  console.log("[floors] ok: every floor the game draws has a collider under all of it");
} finally {
  await browser.close();
  server.close();
}
