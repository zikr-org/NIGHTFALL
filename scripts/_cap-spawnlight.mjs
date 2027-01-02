/** What actually lights the floor where he spawns? Enumerates every light component in the running
 *  scene with its world position, type, intensity and range, and measures each against the player's
 *  own position - so "the near floor is unlit" can be a list of lights and distances, not a guess. */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = Number(process.env.NF_PORT ?? 4524);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"], protocolTimeout: 900000 });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 393, height: 851 });
  await page.goto(`http://127.0.0.1:${PORT}/?load=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 120000 });
  const out = await page.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    let nf = null;
    for (let i = 0; i < 800 && !nf; i += 1) { nf = window.__nightfall; if (!nf) await wait(25); }
    if (!nf) return { error: "no app" };
    const app = nf.app; const pc = nf.pc;
    const p = nf.player.getPosition();
    const lights = app.root.findComponents("light").map((c) => {
      const e = c.entity; const w = e.getPosition();
      return {
        name: e.name,
        type: c.type,
        intensity: +c.intensity.toFixed(2),
        range: c.range ? +c.range.toFixed(1) : null,
        at: [+w.x.toFixed(1), +w.y.toFixed(1), +w.z.toFixed(1)],
        dist: +Math.hypot(w.x - p.x, w.y - p.y, w.z - p.z).toFixed(1)
      };
    }).sort((a, b) => a.dist - b.dist);
    // the corridor floor material, so the answer says what surface the light lands on
    const floor = nf.pc && app.root.findByName("CorridorFloor");
    return {
      player: [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)],
      frame: app.frame,
      torchOn: nf.flashlight ? (nf.flashlight.on ?? nf.flashlight.isOn ?? null) : null,
      count: lights.length,
      nearest: lights.slice(0, 8),
      pointWithin10: lights.filter((l) => l.type === "point" && l.dist < 10).map((l) => l.name + "@" + l.dist + "m r" + l.range + " i" + l.intensity),
      floorMat: floor && floor.render && floor.render.meshInstances[0] ? JSON.stringify(floor.render.meshInstances[0].material.diffuse) : null
    };
  });
  console.log(JSON.stringify(out, null, 1));
} finally { await browser.close(); server.close(); }
