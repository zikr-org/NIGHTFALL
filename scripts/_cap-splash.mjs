/** Does the splash go on a world that is actually drawn? Boots the harness, watches the loading
 *  screen's hidden flag, and the instant it flips captures the canvas underneath - plus luma
 *  statistics of that canvas so "drawn" is a number and not an opinion. Then samples again at
 *  20 s and at the ready line, so the corridor is shown still standing after the roster lands. */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = Number(process.env.NF_PORT ?? 4523);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"], protocolTimeout: 900000 });
const shots = [];
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 393, height: 851 });
  await page.goto(`http://127.0.0.1:${PORT}/?load=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 120000 });
  const out = await page.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const t0 = performance.now();
    const screen = document.querySelector("#loading-screen");
    if (!screen) return { error: "no loading screen" };
    // grab the canvas as a PNG plus a luma profile, with the engine's own loop paused for the grab
    const shoot = (label) => {
      const nf = window.__nightfall;
      if (!nf) return { label, error: "no app" };
      const app = nf.app;
      const wasAuto = app.autoRender;
      app.autoRender = false;
      try {
        if (typeof app.render === "function") app.render();
        else if (typeof nf.render === "function") nf.render();
        else return { label, error: "no render path", keys: Object.keys(nf).slice(0, 8).join(",") };
      } catch (e) { return { label, error: "render threw: " + (e && e.message) }; }
      app.autoRender = wasAuto;
      const canvas = app.graphicsDevice.canvas;
      const probe = document.createElement("canvas");
      probe.width = canvas.width; probe.height = canvas.height;
      const ctx = probe.getContext("2d");
      ctx.drawImage(canvas, 0, 0);
      const { width: w, height: h } = probe;
      const px = ctx.getImageData(0, 0, w, h).data;
      let sum = 0; const quad = [0, 0, 0, 0]; const qn = [0, 0, 0, 0];
      for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
        const i = (y * w + x) * 4;
        const l = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
        sum += l;
        const q = (y < h / 2 ? 0 : 2) + (x < w / 2 ? 0 : 1);
        quad[q] += l; qn[q] += 1;
      }
      const n = Math.ceil(h / 2) * Math.ceil(w / 2);
      const status = document.querySelector("#status");
      return {
        label,
        t: +((performance.now() - t0) / 1000).toFixed(2),
        frame: app.frame,
        hidden: screen.hidden,
        meanLuma: +(sum / n).toFixed(1),
        quadLuma: quad.map((v, i) => +(v / qn[i]).toFixed(1)),
        statusText: status ? (status.textContent || "").trim().slice(0, 40) : null,
        png: probe.toDataURL("image/png")
      };
    };
    // wait for the app, then poll for the flip
    let app = null;
    for (let i = 0; i < 800 && !app; i += 1) { app = window.__nightfall?.app ?? null; if (!app) await wait(25); }
    if (!app) return { error: "no __nightfall" };
    let flip = null;
    for (let i = 0; i < 4000; i += 1) {
      if (screen.hidden) { flip = shoot("splash-gone"); break; }
      await wait(10);
    }
    const marks = [];
    marks.push(flip ?? { label: "splash-never-hid", hidden: screen.hidden });
    // 20 s in: still drawn, roster still counting
    while ((performance.now() - t0) / 1000 < 20) await wait(200);
    marks.push(shoot("t20"));
    // the ready line: the roster gate opening
    for (let i = 0; i < 4000; i += 1) {
      const nf = window.__nightfall;
      if (nf.monsters && nf.monsters.rosterReady) break;
      await wait(25);
    }
    marks.push(shoot("roster-ready"));
    return { marks };
  });
  if (out.error) console.log("[error] " + out.error);
  for (const m of out.marks || []) {
    const { png, ...rest } = m;
    console.log("[splash] " + JSON.stringify(rest));
    if (png) { const f = `/downloads/splash-${m.label}.png`; await writeFile(f, Buffer.from(png.split(",")[1], "base64")); shots.push(f); }
  }
} finally { await browser.close(); server.close(); }
console.log("[files] " + shots.join(" "));
