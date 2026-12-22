/** Watch a built bundle for a delayed renderer crash. Usage: node scripts/crash-repro.mjs <url> <seconds> */
import puppeteer from "puppeteer-core";
import fs from "node:fs";
const TARGET = process.argv[2];
const SECS = Number(process.argv[3] ?? 180);
const LOG = process.env.CRASH_LOG ?? "/tmp/crash.log";
const say = (l) => { fs.appendFileSync(LOG, `${new Date().toISOString().slice(11, 19)} ${l}\n`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let URL = TARGET;
let server = null;
if (TARGET.startsWith("dir:")) {
  const root = TARGET.slice(4);
  const { createServer } = await import("node:http");
  const { readFile } = await import("node:fs/promises");
  const path = await import("node:path");
  const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav" };
  server = createServer(async (req, res) => {
    const rel = decodeURIComponent(req.url.split("?")[0]);
    const file = path.join(root, rel === "/" ? "index.html" : rel);
    try {
      const body = await readFile(file);
      res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
      res.end(body);
    } catch { res.writeHead(404); res.end("no"); }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  URL = `http://127.0.0.1:${server.address().port}/`;
}
say(`START ${URL} for ${SECS}s`);
const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage",
    "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader",
    "--autoplay-policy=no-user-gesture-required", "--mute-audio"]
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
page.on("pageerror", (e) => say(`PAGEERROR ${e.message}`));
page.on("error", (e) => say(`PAGE_CRASH ${e.message}`));
page.on("console", (m) => { if (m.type() === "error") say(`CONSOLE_ERROR ${m.text().slice(0, 300)}`); });
page.on("response", (r) => { if (r.status() >= 400) say(`HTTP_${r.status()} ${r.url()}`); });
const t0 = Date.now();
await page.evaluateOnNewDocument(() => { window.__frames = 0; const tick = () => { window.__frames++; requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
await page.goto(URL, { waitUntil: "domcontentloaded", timeout: 45000 });
say("GOTO_OK");
let dead = false; let strikes = 0;
while ((Date.now() - t0) / 1000 < SECS) {
  await sleep(5000);
  const t = ((Date.now() - t0) / 1000).toFixed(0);
  try {
    const m = await Promise.race([
      page.evaluate(() => {
        const nf = window.__nightfall;
        return { heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : -1,
                 calls: nf && nf.stats ? nf.stats.drawCalls : -1,
                 nodes: nf && nf.app && nf.app.root ? nf.app.root.getChildren().length : -1 };
      }),
      sleep(20000).then(() => { throw new Error("EVAL_TIMEOUT"); })
    ]);
    strikes = 0; say(`T+${t}s heap=${m.heap}MB drawCalls=${m.calls} raf=${m.frames}`);
  } catch (e) {
    say(`T+${t}s UNRESPONSIVE ${e.message}`);
    if (/EVAL_TIMEOUT/.test(e.message)) { if (++strikes >= 2) { dead = true; break; } }
    else strikes = 0;
  }
}
say(dead ? "VERDICT unresponsive/hung" : "VERDICT alive through window");
try { await browser.close(); } catch {}
if (server) server.close();
