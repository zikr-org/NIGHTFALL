// DIAGNOSTIC: where does the boot stall at 873x393 DPR 2.75? Heartbeat proves whether the
// main thread is blocked or the handle is simply late.
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";

const DIR = path.resolve("dist-harness");
const PORT = 4285;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent((req.url ?? "/").split("?")[0]);
  const file = path.join(DIR, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end("no"); }
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));

const t0 = Date.now();
const log = (...a) => console.log(`[diag ${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader",
    "--use-gl=angle", "--use-angle=swiftshader", "--autoplay-policy=no-user-gesture-required", "--mute-audio"]
});
const page = await browser.newPage();
await page.setViewport({ width: 873, height: 393, deviceScaleFactor: 2.75, hasTouch: true, isMobile: true });
await page.evaluateOnNewDocument(() => {
  window.__hb = 0; window.__hbt = [];
  setInterval(() => { window.__hb += 1; window.__hbt.push(Math.round(performance.now())); }, 250);
  window.__errs = [];
  window.addEventListener("error", (e) => window.__errs.push(String(e.message)));
  window.addEventListener("unhandledrejection", (e) => window.__errs.push("rej:" + String(e.reason)));
});
page.on("console", (m) => log("console:", m.text().slice(0, 200)));
page.on("pageerror", (e) => log("pageerror:", String(e).slice(0, 300)));
await page.goto(`http://127.0.0.1:${PORT}/?d=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
log("domcontentloaded");
for (let i = 0; i < 14; i += 1) {
  await new Promise((r) => setTimeout(r, 5000));
  try {
    const s = await page.evaluate(() => {
      const nf = window.__nightfall;
      const c = document.querySelector("canvas");
      return { hb: window.__hb, nf: !!nf, player: !!(nf && nf.player), frame: nf?.render?.frameIndex ?? null,
        monsters: nf?.monsters?.status?.length ?? 0, errs: window.__errs.slice(-3),
        canvas: [c?.width, c?.height, c?.clientWidth, c?.clientHeight],
        load: document.getElementById("loading-screen")?.style?.display ?? "?",
        status: document.getElementById("status")?.textContent?.slice(0, 40) };
    });
    log("poll:", JSON.stringify(s));
    if (s.player) break;
  } catch (e) { log("evaluate failed:", e.message.slice(0, 120)); }
}
await browser.close();
server.close();
