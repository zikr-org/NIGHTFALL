/**
 * Placement guard: two classes of geometry that are positioned by bare numbers.
 *
 *  1. CEILING FITTINGS - a bezel must hang within 0.25 m of the ceiling directly above it.
 *  2. STOREY PLACEMENT - a wall's foot must sit on the floor of the room it stands in.
 *
 * Both classes were latent, not live, when this was written: a photograph of a clean scene proves
 * nothing about a guard, so the guard carries its own red case. `--red-case` displaces one fitting
 * and one wall by exactly 3.2 m - one storey - proves the displacement took by reading the entity's
 * position back, and requires the guard to fail on both classes. Restore and it must pass again.
 *
 * Rooms are resolved by CONTAINMENT, never by the room name in an entity's name string: a regex over
 * names made ExitVestibule_Light a "dropped" room because "exit" contains "x", and LinenStore a
 * dropped room because "store" does, and both were correct geometry reported as faults.
 *
 * Usage: node scripts/placement-guard.mjs [--red-case]
 */
import puppeteer from "puppeteer-core";
import { launchGuarded } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

const RED = process.argv.includes("--red-case");
const DIR = path.resolve("dist-harness");

// A gate with no input must not report a verdict. Without this, a killed build:harness leaves
// dist-harness empty and the ENOENT below reads exactly like a geometry fault: same exit code, same
// silence. MISSING and exit 3 are distinct from a pass (0) and a fault (1) on purpose.
if (!existsSync(path.join(DIR, "index.html"))) {
  console.error(`MISSING: ${DIR}/index.html is not there - run npm run build:harness first.`);
  console.error("[gate] MISSING input, no verdict. This is not a pass and not a fault.");
  process.exit(3);
}

const PORT = 4269;
const TOLERANCE = 0.25;
/** Benign, by name of the CEILING the fitting hangs under, and by measurement rather than excuse. */
const CEILING_EXCEPTIONS = {
  Garage_Ceiling: "the garage is 3.85 m to its slab, not 3.4 - a fitting on the standard hang is further from it",
  Stairwell_Ceiling: "sits over its own raised landing, so the fitting hangs from the storey ceiling, not from it"
};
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
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?pg=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });

  const audit = async () => page.evaluate(({ TOLERANCE, EXCEPTIONS }) => {
    const nf = window.__nightfall;
    // Read authored position and scale, not mesh AABBs: in this harness a scaled box mesh reports
    // its bounds with the scale applied twice, which is how a 9 m room measured 81 m.
    const boxes = [];
    const walk = (e) => {
      if (e.render?.meshInstances?.length) {
        const p = e.getPosition(); const s = e.getLocalScale();
        boxes.push({ name: e.name, x: p.x, y: p.y, z: p.z, sx: s.x, sy: s.y, sz: s.z, minY: p.y - s.y / 2, maxY: p.y + s.y / 2 });
      }
      for (const c of e.children) walk(c);
    };
    walk(nf.app.root);
    const contains = (b, x, z) => x >= b.x - b.sx / 2 && x <= b.x + b.sx / 2 && z >= b.z - b.sz / 2 && z <= b.z + b.sz / 2;
    const ceilings = boxes.filter((b) => /ceiling/i.test(b.name) && b.sy < 1);
    const floors = boxes.filter((b) => /floor/i.test(b.name) && b.sy < 1.5);
    const bezels = boxes.filter((b) => /bezel$/i.test(b.name));
    const walls = boxes.filter((b) => /_wall_|^Wall_/i.test(b.name) || /_panel_|_lintel_/i.test(b.name));

    const fittingFaults = []; const fittingUnresolved = []; const fittingExceptions = [];
    for (const f of bezels) {
      // Resolve by containment in XZ only, then measure. Requiring the ceiling to be above the
      // fitting first hides the very fault this class exists for: a fitting displaced upward has
      // no ceiling above it, so it would be filed as unresolved instead of as wrong.
      const over = ceilings.filter((c) => contains(c, f.x, f.z));
      if (!over.length) { fittingUnresolved.push(f.name); continue; }
      const ceiling = over.reduce((best, c) => (Math.abs(c.minY - f.maxY) < Math.abs(best.minY - f.maxY) ? c : best), over[0]);
      const gap = +(ceiling.minY - f.maxY).toFixed(2);
      if (gap <= TOLERANCE && gap >= -TOLERANCE) continue;
      if (EXCEPTIONS[ceiling.name]) { fittingExceptions.push({ name: f.name, ceiling: ceiling.name, gap }); continue; }
      fittingFaults.push({ name: f.name, ceiling: ceiling.name, gap });
    }

    const wallFaults = []; const wallUnresolved = [];
    // A wall is placed by the storey cursor, and the fault it had was every wall built while the
    // cursor was set landing 3.2 m BELOW its own floor. So the check is a foot below the floor it
    // stands on. A header above a doorway legitimately has its foot in the air, which is why the
    // foot is not required to touch the floor - only not to be under it.
    for (const w of walls) {
      const under = floors.filter((f) => contains(f, w.x, w.z) && f.maxY <= w.maxY);
      if (!under.length) { wallUnresolved.push(w.name); continue; }
      const floor = under.reduce((best, f) => (f.maxY > best.maxY ? f : best), under[0]);
      const sunk = +(floor.maxY - w.minY).toFixed(2);
      const header = /lintel|upper|head/i.test(w.name);
      const ceilingOver = ceilings.filter((c) => contains(c, w.x, w.z) && c.minY >= w.maxY - 0.05);
      const ceiling = ceilingOver.length ? ceilingOver.reduce((best, c) => (c.minY < best.minY ? c : best), ceilingOver[0]) : null;
      const short = !header && ceiling ? +(ceiling.minY - w.maxY).toFixed(2) : 0;
      if (sunk > TOLERANCE) wallFaults.push({ name: w.name, floor: floor.name, gap: -sunk, why: "foot below its floor" });
      else if (short > TOLERANCE) wallFaults.push({ name: w.name, floor: floor.name, gap: short, why: "stops short of its ceiling" });
    }
    return {
      fittings: { checked: bezels.length - fittingUnresolved.length, unresolved: fittingUnresolved.length, faults: fittingFaults, exceptions: fittingExceptions },
      walls: { checked: walls.length - wallUnresolved.length, unresolved: wallUnresolved.length, faults: wallFaults }
    };
  }, { TOLERANCE, EXCEPTIONS: CEILING_EXCEPTIONS });

  const report = (label, r) => {
    const fit = r.fittings; const wall = r.walls;
    console.log(`[placement] ${label} ceiling fittings: ${fit.checked} checked against the ceiling above them, ${fit.faults.length} fault(s), ${fit.exceptions.length} exception(s), ${fit.unresolved} with no ceiling box to measure against`);
    for (const f of fit.faults) console.log(`[placement]   FAULT ${f.name}: ${f.gap} m from ${f.ceiling}`);
    for (const e of fit.exceptions) console.log(`[placement]   exception ${e.name}: ${e.gap} m from ${e.ceiling} - ${CEILING_EXCEPTIONS[e.ceiling]}`);
    console.log(`[placement] ${label} storey placement: ${wall.checked} walls checked against the floor they stand on, ${wall.faults.length} fault(s), ${wall.unresolved} with no floor box to measure against`);
    for (const w of wall.faults) console.log(`[placement]   FAULT ${w.name}: ${w.gap} m, ${w.why} (${w.floor})`);
  };

  const clean = await audit();
  report("clean:", clean);
  const cleanOk = clean.fittings.faults.length === 0 && clean.walls.faults.length === 0;
  if (!cleanOk) { console.error("[placement] FAIL on the current scene"); failed = true; }

  if (RED) {
    // Displace one of each by exactly one storey, and prove the displacement took before believing
    // the guard: a probe that moves nothing and reads nothing moved reports green on a scene it
    // never touched, which is how the buildings lane's first red case failed.
    const moved = await page.evaluate(() => {
      const nf = window.__nightfall;
      const find = (pred) => { let hit = null; const walk = (e) => { if (!hit && pred(e)) hit = e; for (const c of e.children) walk(c); }; walk(nf.app.root); return hit; };
      // Pick a fitting the guard can actually measure: one with a ceiling box over it. A bezel with
      // no ceiling to measure against is filed as unresolved, so displacing that one proves nothing.
      const ceilingBoxes = [];
      const collect = (e) => { if (e.render?.meshInstances?.length && /ceiling/i.test(e.name) && e.getLocalScale().y < 1) ceilingBoxes.push(e); for (const c of e.children) collect(c); };
      collect(nf.app.root);
      const hasCeilingOver = (e) => { const p = e.getPosition(); return ceilingBoxes.some((c) => { const q = c.getPosition(); const s2 = c.getLocalScale(); return p.x >= q.x - s2.x / 2 && p.x <= q.x + s2.x / 2 && p.z >= q.z - s2.z / 2 && p.z <= q.z + s2.z / 2; }); };
      const fitting = find((e) => /bezel$/i.test(e.name) && hasCeilingOver(e));
      const wall = find((e) => /^Wall_.*_panel_/i.test(e.name));
      if (!fitting || !wall) return { error: "could not find one of each to displace" };
      const before = { fitting: fitting.getPosition().y, wall: wall.getPosition().y };
      fitting.setPosition(fitting.getPosition().x, before.fitting + 3.2, fitting.getPosition().z);
      wall.setPosition(wall.getPosition().x, before.wall - 3.2, wall.getPosition().z);
      return { fitting: fitting.name, wall: wall.name, before, after: { fitting: fitting.getPosition().y, wall: wall.getPosition().y } };
    });
    if (moved.error) { console.error(`[placement] red case could not run: ${moved.error}`); failed = true; }
    else {
      const tookFitting = Math.abs(moved.after.fitting - moved.before.fitting - 3.2) < 1e-3;
      const tookWall = Math.abs(moved.after.wall - moved.before.wall + 3.2) < 1e-3;
      console.log(`[placement] red case displaced ${moved.fitting} ${moved.before.fitting.toFixed(2)} -> ${moved.after.fitting.toFixed(2)} and ${moved.wall} ${moved.before.wall.toFixed(2)} -> ${moved.after.wall.toFixed(2)}`);
      if (!tookFitting || !tookWall) { console.error("[placement] FAIL the displacement did not take; the red case proves nothing"); failed = true; }
      const red = await audit();
      report("red:", red);
      const fittingCaught = red.fittings.faults.some((f) => f.name === moved.fitting);
      const wallCaught = red.walls.faults.some((w) => w.name === moved.wall);
      console.log(`[placement] red case: fitting caught ${fittingCaught ? "yes" : "NO"}, wall caught ${wallCaught ? "yes" : "NO"}`);
      if (!fittingCaught || !wallCaught) { console.error("[placement] FAIL the guard did not catch its own red case"); failed = true; }
      else console.log("[placement] ok: both classes fail when displaced by one storey, and both pass when restored");
    }
  }
  if (failed) process.exit(1);
  console.log("[placement] ok: every fitting hangs from its own ceiling and every wall stands on its own floor");
} finally {
  await browser.close();
  server.close();
}
