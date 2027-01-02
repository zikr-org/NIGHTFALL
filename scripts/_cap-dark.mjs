/** Why is the corridor floor flat black a few frames after boot? Measured through toDataURL, the
 *  only readback in this harness that has ever returned real pixels - drawImage hands back a
 *  cleared canvas and readPixels returns zeros, both proven here by sweeps that could not move.
 *  Method: measure the lit spawn frame, wait for the dark roster frame, then turn candidate lights
 *  back UP in the dark state and see which one the floor answers to. If none of them moves it, the
 *  floor is not receiving light at all and the fault is the surface or the batching, not a fitting. */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = Number(process.env.NF_PORT ?? 4527);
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
    for (let i = 0; i < 900 && !nf; i += 1) { nf = window.__nightfall; if (!nf) await wait(25); }
    if (!nf) return { error: "no app" };
    const app = nf.app;
    const canvas = app.graphicsDevice.canvas;
    const scratch = document.createElement("canvas");
    const luma = async () => {
      const was = app.autoRender; app.autoRender = false; app.render(); app.autoRender = was;
      const url = canvas.toDataURL("image/png");
      const img = new Image(); img.src = url; await img.decode();
      const w = 196, h = 425;
      scratch.width = w; scratch.height = h;
      const ctx = scratch.getContext("2d");
      ctx.drawImage(img, 0, 0, w, h);
      const y0 = Math.floor(h * 2 / 3);
      const px = ctx.getImageData(0, y0, w, h - y0).data;
      let s = 0, n = 0, mn = 999, mx = 0;
      for (let i = 0; i < px.length; i += 4) {
        const l = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
        s += l; n += 1; if (l < mn) mn = l; if (l > mx) mx = l;
      }
      return { mean: +(s / n).toFixed(1), min: +mn.toFixed(1), max: +mx.toFixed(1) };
    };
    const lights = () => {
      const p = nf.player.getPosition();
      return app.root.findComponents("light").map((c) => {
        const w = c.entity.getPosition();
        return { name: c.entity.name, i: +c.intensity.toFixed(3), lit: c.light ? c.light.enabled : null, d: +Math.hypot(w.x - p.x, w.y - p.y, w.z - p.z).toFixed(1) };
      }).filter((l) => l.d < 9).sort((a, b) => a.d - b.d).map((l) => `${l.name}@${l.d}m=${l.i}${l.lit ? "" : " OFF"}`);
    };
    const out = { size: [canvas.width, canvas.height] };
    out.spawn = { frame: app.frame, luma: await luma(), lights: lights() };

    // the dark state
    for (let i = 0; i < 4000; i += 1) { if (nf.monsters && nf.monsters.rosterReady) break; await wait(50); }
    out.roster = { frame: app.frame, luma: await luma(), lights: lights() };

    // in the dark state, drive each candidate up and see what the floor answers to
    const drive = async (name, value) => {
      const e = app.root.findByName(name);
      if (!e || !e.light) return { name, error: "no light" };
      const before = e.light.intensity; const wasEnabled = e.light.enabled;
      e.light.enabled = true; e.light.intensity = value;
      const m = await luma();
      e.light.intensity = before; e.light.enabled = wasEnabled;
      return { name, from: before, set: value, luma: m };
    };
    out.drive = [];
    for (const name of ["Corridor_Practical_12", "CeilingLight_9", "Camera_Fill", "Corridor_Practical_12_bounce"]) {
      out.drive.push(await drive(name, 4.0));
    }
    out.after = { luma: await luma(), lights: lights() };
    return out;
  });
  console.log(JSON.stringify(out, null, 1));
} finally { await browser.close(); server.close(); }
