/**
 * The opening minute: what a stranger sees, is told, and has happen to him.
 *
 *   node scripts/first-minute.mjs dir:/built-dir [wall-seconds]
 *
 * Nothing is driven. The page is loaded and left alone, and the script records what changes on
 * screen and what the game says, in order, with timestamps: the overlay, the objective line, the
 * step list, the interaction prompt, any story note, any warning, and every console cue the game
 * emits. It also counts game frames, because in this rig wall clock and game time are not the same
 * thing and a minute of wall clock can be a few seconds of game.
 */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const dir = process.argv[2].slice(4);
const seconds = Number(process.argv[3] || 45);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".webp": "image/webp" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent(req.url.split("?")[0]);
  const file = path.join(dir, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end("no"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio", "--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
await page.setViewport({ width: 96, height: 144, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const t0 = Date.now();
const cues = [];
page.on("console", (m) => {
  const text = m.text();
  if (/\[(shell|arch|props|monsters|audio|cue|story|dhikr)\]/.test(text)) cues.push({ at: (Date.now() - t0) / 1000, text: text.slice(0, 110) });
});
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded", timeout: 40000 });
const read = () => page.evaluate(() => {
  const text = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return "";
    return el.hidden ? "" : (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
  };
  return {
    overlay: text("#loading") || text("#overlay") || text("#start-overlay"),
    objective: text("#objective"),
    steps: text("#objective-progress").split("•").length - 1,
    prompt: text("#interaction-prompt"),
    note: text("#story-note-title"),
    warning: text("#threat-warning"),
    subtitle: text("#subtitle"),
    dhikr: text("#dhikr") || text("#dhikr-line"),
    chapter: text("#chapter-card"),
    health: document.querySelector("#health")?.textContent?.trim() ?? ""
  };
});
const timeline = [];
let previous = null;
const deadline = Date.now() + seconds * 1000;
while (Date.now() < deadline) {
  const state = await read().catch(() => null);
  if (state) {
    const changed = previous ? Object.keys(state).filter((k) => state[k] !== previous[k] && state[k] !== "") : Object.keys(state).filter((k) => state[k] !== "");
    if (changed.length) timeline.push({ at: Number(((Date.now() - t0) / 1000).toFixed(1)), changed, state });
    previous = state;
  }
  await new Promise((r) => setTimeout(r, 400));
}
const frames = await page.evaluate(() => window.__nightfall?.app?.stats?.frame?.frame ?? null).catch(() => null);
await page.setViewport({ width: 320, height: 480, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await new Promise((r) => setTimeout(r, 2500));
const shot = "/downloads/nightfall-first-minute.png";
await page.screenshot({ path: shot });
console.log(`[minute] ran ${seconds} s of wall clock${frames !== null ? `, ${frames} game frames` : ""}`);
for (const row of timeline) {
  const brief = row.changed.map((k) => `${k}="${String(row.state[k]).slice(0, 70)}"`).join(" | ");
  console.log(`  ${String(row.at).padStart(5)}s ${brief}`);
}
console.log(`[minute] cues:`);
for (const c of cues.slice(0, 18)) console.log(`  ${c.at.toFixed(1).padStart(5)}s ${c.text}`);
console.log(`[minute] screenshot ${shot}`);
await browser.close(); server.close();
