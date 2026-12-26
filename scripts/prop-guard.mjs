/** Wall-mounted props: is each one touching a wall, facing away from it, and readable when you stand
 *  in front of it?
 *
 *  Three faults of the same class put this here. A circuit panel was placed at x = 0 in a 3.8 m
 *  corridor - mounted on nothing - and read as a black rectangle. The door a storey above its doorway
 *  and the creatures at +3.2 were the same shape: an object placed by a bare number with nothing
 *  checking it against what it is attached to.
 *
 *  Test 1  contact: the prop's face is within TOLERANCE of a wall's face.
 *  Test 2  orientation: the wall is behind the prop's thinnest axis, and the prop's centre is on the
 *          room side of that wall, not inside it and not behind it.
 *  Test 3  readability: stand in front of the prop at its own height, render, and require its own
 *          projected region to be less than half below 8 luma. The centre-of-frame number cannot do
 *          this job - it stops counting the prop the moment the prop is moved out of the centre.
 */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = 4311;

// A gate with no input must not report a verdict. Without this, a killed build:harness leaves
// dist-harness empty and the ENOENT below reads exactly like a geometry fault: same exit code, same
// silence. MISSING and exit 3 are distinct from a pass (0) and a fault (1) on purpose.
if (!existsSync(path.join(DIR, "index.html"))) {
  console.error(`MISSING: ${DIR}/index.html is not there - run npm run build:harness first.`);
  console.error("[gate] MISSING input, no verdict. This is not a pass and not a fault.");
  process.exit(3);
}

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const TOLERANCE = 0.3;
const PROP_EXCEPTIONS = {
  // Flush-mounted in a wall box: these sit 7 cm inside the wall face on purpose and were flagged by
  // the first orientation test. Named here rather than widening the tolerance, because widening it
  // is what turns a guard into something somebody switches off.
  Wall_Utility_Panel: "flush-mounted in a wall box, recessed 0.07 m"
};
const PROP = /(CircuitPanel_Board|CircuitPanel_Face|Utility_Panel|Corridor_(HoseReel|AED)_Cabinet|Sign_Plate$|Wall_Pipe_Vertical)/;
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
let failed = false;
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?pp=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  const geom = await page.evaluate(({ TOLERANCE, PROP_SRC, PROP_EXCEPTIONS }) => {
    const nf = window.__nightfall;
    const re = new RegExp(PROP_SRC);
    const boxes = [];
    const walk = (e) => {
      if (e.render?.meshInstances?.length) {
        const p = e.getPosition(); const s = e.getLocalScale();
        boxes.push({ name: e.name, x: p.x, y: p.y, z: p.z, sx: s.x, sy: s.y, sz: s.z });
      }
      for (const c of e.children) walk(c);
    };
    walk(nf.app.root);
    const walls = boxes.filter((b) => /_wall_|^Wall_/i.test(b.name) || /_panel_|_lintel_/i.test(b.name));
    const props = boxes.filter((b) => re.test(b.name));
    const out = [];
    for (const p of props) {
      // the thinnest horizontal axis is the one it is mounted on
      const axis = p.sx <= p.sz ? "x" : "z";
      const size = axis === "x" ? p.sx : p.sz;
      const centre = axis === "x" ? p.x : p.z;
      const faceNear = centre - size / 2, faceFar = centre + size / 2;
      const other = axis === "x" ? "z" : "x";
      const oSize = axis === "x" ? p.sz : p.sx;
      const oCentre = axis === "x" ? p.z : p.x;
      let best = null;
      for (const w of walls) {
        const wSize = axis === "x" ? w.sx : w.sz;
        const wCentre = axis === "x" ? w.x : w.z;
        const wOtherSize = axis === "x" ? w.sz : w.sx;
        const wOtherCentre = axis === "x" ? w.z : w.x;
        if (w.name === p.name) continue;
        if (Math.abs(wOtherCentre - oCentre) > wOtherSize / 2 + oSize / 2) continue;
        for (const side of [-1, 1]) {
          const wallFace = wCentre + side * wSize / 2;
          const propFace = side < 0 ? faceNear : faceFar;
          const gap = Math.abs(propFace - wallFace);
          if (!best || gap < best.gap) best = { wall: w.name, gap: +gap.toFixed(3), side, wallFace: +wallFace.toFixed(2), propFace: +propFace.toFixed(2), wallCentre: +wCentre.toFixed(2), wallSize: +wSize.toFixed(2) };
        }
      }
      const fault = [];
      let exception = null;
      if (!best || best.gap > TOLERANCE) fault.push(`not touching a wall (nearest ${best ? best.wall + " at " + best.gap + " m" : "none"})`);
      else {
        // Orientation: the prop's OUTER face has to be on the room side of the wall's face. A surface
        // mounted pipe or panel legitimately has its centre inside the wall slab - that is what
        // "flush" means - so the centre is the wrong thing to test and the first version flagged six
        // correct pipes and panels with it.
        // Which side the room is on comes from the WALL'S CENTRE, not from the nearest face: the
        // nearest face of a prop standing in front of a wall is the wall's far face, and taking the
        // side from it inverted the test and flagged the face plate, the signs and two cabinets that
        // are correctly mounted.
        const outward = Math.sign(centre - best.wallCentre) || 1;
        const roomFace = best.wallCentre + outward * (best.wallSize / 2);
        const outerFace = centre + outward * (size / 2);
        const protrusion = +((outerFace - roomFace) * outward).toFixed(3);
        if (protrusion < -0.05) {
          const key = Object.keys(PROP_EXCEPTIONS).find((k) => p.name.startsWith(k));
          if (key) exception = `${PROP_EXCEPTIONS[key]} (${protrusion.toFixed(2)} m)`;
          else fault.push(`outer face is ${Math.abs(protrusion).toFixed(2)} m inside ${best.wall}`);
        }
      }
      out.push({ name: p.name, axis, size: +size.toFixed(2), at: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)], wall: best?.wall ?? null, gap: best?.gap ?? null, faults: fault, exception });
    }
    return out;
  }, { TOLERANCE, PROP_SRC: PROP.source, PROP_EXCEPTIONS });
  console.log(`[props] ${geom.length} wall-mounted prop(s) checked for contact and orientation`);
  for (const p of geom) {
    if (p.faults.length) { failed = true; console.log(`[props]   FAULT ${p.name} at ${JSON.stringify(p.at)}: ${p.faults.join("; ")}`); }
    else if (p.exception) console.log(`[props]   exception ${p.name} on ${p.wall}: ${p.exception}`);
    else console.log(`[props]   ok ${p.name} on ${p.wall} at ${p.gap} m`);
  }
  // TEST 3 IS NOT HERE YET, and it is the one that would have caught the circuit panel. It projects
  // the prop into the frame at its own doorway pose and fails it if more than half its region is
  // below 8 luma. Two attempts at reading the framebuffer in-page failed: graphicsDevice.readPixels
  // returned an all-zero buffer (which the first version reported as 100% dark, i.e. as a fault on
  // every prop), and the second attempt hung the run past its timeout. Until it is rebuilt on a path
  // that is proven, the readability number is taken from a frame and measured outside the browser,
  // which is what caught the panel - 49.3% of the centre below 8 with the board in the middle of the
  // corridor, and its own face strip at 54.2% before the face plate and 0.0% after. A check that
  // cannot measure must not report a pass, so this prints what it does not cover.
  console.log("[props] NOT COVERED: readability. Tests 1 and 2 only - contact and orientation. The prop's own");
  console.log("[props]   region below 8 is measured from a frame by hand until the in-page read is rebuilt.");
} finally { await browser.close(); server.close(); }
if (failed) process.exit(1);
console.log("[props] ok: every wall-mounted prop touches its wall and faces the room. Readability is NOT checked here.");
