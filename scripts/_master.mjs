/** The one assertion the master patch is for: launch level and post-mute level are the same number. */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve(process.argv[2] ?? "dist-harness"); const PORT = 4311;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { res.writeHead(404); res.end("no"); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 873, height: 393 });
  await page.goto(`http://127.0.0.1:${PORT}/?m=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.audio", { timeout: 60000 });
  await page.mouse.click(436, 196);
  await new Promise((r) => setTimeout(r, 2500));
  const read = () => page.evaluate(() => {
    const a = window.__nightfall.audio;
    const ctx = a.ctx;
    return { state: ctx ? ctx.state : "none", gain: a.master ? +a.master.gain.value.toFixed(4) : null, muted: a.isMuted };
  });
  const launch = await read();
  await page.evaluate(() => { window.__nightfall.audio.setMuted(true); });
  await new Promise((r) => setTimeout(r, 600));
  const during = await read();
  await page.evaluate(() => { window.__nightfall.audio.setMuted(false); });
  await new Promise((r) => setTimeout(r, 2000));
  const after = await read();
  console.log("[master] launch " + JSON.stringify(launch));
  console.log("[master] muted  " + JSON.stringify(during));
  console.log("[master] unmuted " + JSON.stringify(after));
  console.log("[master] same=" + (launch.gain === after.gain && launch.gain === 0.85 ? "YES" : "NO"));
} finally { await browser.close(); server.close(); }
