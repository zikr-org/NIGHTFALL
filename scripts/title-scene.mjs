import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { framePreflight } from "./lib/frame-preflight.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = 4308;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?ab=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });

  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  await page.evaluate(async () => { const nf = window.__nightfall; for (let i = 0; i < 30; i += 1) { nf.step(1 / 60, 2); await new Promise((r) => setTimeout(r, 20)); } });
  const out = await page.evaluate(() => {
    const nf = window.__nightfall;
    const pc = nf.pc;
    const player = nf.player.getPosition();
    const rows = [];
    const walk = (e) => {
      if (e.render?.meshInstances?.length) {
        const p = e.getPosition();
        const d = Math.hypot(p.x - player.x, p.y - player.y, p.z - player.z);
        if (d < 16) rows.push({ name: e.name, at: [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)], d: +d.toFixed(1), enabled: e.enabled, inst: e.render.meshInstances.length });
      }
      for (const c of e.children) walk(c);
    };
    walk(nf.app.root);
    rows.sort((a, b) => a.d - b.d);
    const monsters = [];
    for (const [id, entry] of nf.monsters.models.loaded) {
      const p = entry.model.getPosition();
      const d = Math.hypot(p.x - player.x, p.y - player.y, p.z - player.z);
      monsters.push({ id, at: [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)], d: +d.toFixed(1), enabled: entry.model.enabled, url: nf.monsters.models.definitions.find((x) => x.id === id)?.modelUrl });
    }
    return { player: [+player.x.toFixed(1), +player.y.toFixed(1), +player.z.toFixed(1)], near: rows.slice(0, 14), monsters };
  });
  console.log(`[title] player ${JSON.stringify(out.player)}`);
  for (const r of out.near) console.log(`[title] ${String(r.d).padStart(5)} m  ${r.name.slice(0, 34).padEnd(34)} at ${JSON.stringify(r.at)} enabled ${r.enabled} inst ${r.inst}`);
  for (const m of out.monsters) console.log(`[title] monster ${m.id.padEnd(9)} ${String(m.d).padStart(5)} m at ${JSON.stringify(m.at)} enabled ${m.enabled} ${m.url}`);
} finally { await browser.close(); server.close(); }
