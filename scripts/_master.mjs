/** The one assertion the master patch is for: launch level and post-mute level are the same number.
 *  Everything after the page loads happens inside ONE evaluate: this page renders about one frame
 *  every second in software, and a round-trip per step queues behind the draw loop. */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve(process.argv[2] ?? "dist-harness"); const PORT = 4341;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const f = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(f); res.writeHead(200, { "content-type": types[path.extname(f)] ?? "application/octet-stream" }); res.end(b); } catch { res.writeHead(404); res.end("no"); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
try {
  const page = await browser.newPage();
  // A gain value has nothing to do with pixels: a small viewport keeps the software render loop
  // off the main thread's back so the page can answer at all.
  await page.setViewport({ width: 400, height: 225 });
  await page.goto(`http://127.0.0.1:${PORT}/?m=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await new Promise((r) => setTimeout(r, 5000));
  // The context is built on the first gesture (SoundscapeSystem.unlockOnGesture), and the game
  // installs that listener after the title tap, so the tap comes first and a second click lands
  // on the live listener.
  await page.mouse.click(436, 196);
  await new Promise((r) => setTimeout(r, 9000));
  await page.mouse.click(436, 196);
  await new Promise((r) => setTimeout(r, 4000));
  const out = await page.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const a = window.__nightfall && window.__nightfall.audio;
    if (!a) return { error: "no audio handle" };
    const read = () => ({ ctx: a.ctx ? a.ctx.state : "none", unlocked: !!a.unlockedValue, gain: a.master ? +a.master.gain.value.toFixed(4) : null, muted: a.isMuted });
    const launch = read();
    a.setMuted(true); await wait(1000); const during = read();
    a.setMuted(false); await wait(2500); const after = read();
    return { launch, during, after };
  });
  console.log("[master] " + JSON.stringify(out));
  if (out.launch && out.after) console.log("[master] same=" + (out.launch.gain === out.after.gain) + " both0.85=" + (out.launch.gain === 0.85 && out.after.gain === 0.85));
} finally { await browser.close(); server.close(); }
