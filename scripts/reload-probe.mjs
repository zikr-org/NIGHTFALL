/**
 * Does standing in the garage reload the game?
 *
 *   node scripts/reload-probe.mjs dir:/built-dir [x,y,z]
 *
 * The room background check dies on the garage pose with a detached frame, which means the page
 * navigated while a screenshot was being taken. A page that reloads when the player stands in the
 * room with the chase in it would lose his progress, so this asks the question directly and outside
 * that harness: load the bundle, count navigations, stand in the pose, step two seconds of game time,
 * and report every navigation, console error and WebGL context-lost event with the GPU string.
 */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const dir = process.argv[2].slice(4);
const pose = (process.argv[3] ?? "-8.1,-1.5,-22.5").split(",").map(Number);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".webp": "image/webp" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent(req.url.split("?")[0]);
  const file = path.join(dir, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end("no"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
const page = await browser.newPage();
await page.setViewport({ width: 256, height: 384, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const events = [];
let navigations = 0;
page.on("framenavigated", (frame) => { if (frame === page.mainFrame()) { navigations += 1; events.push(`navigation ${navigations} -> ${frame.url().slice(0, 80)}`); } });
page.on("console", (m) => { if (m.type() === "error" || /context|reload|crash|memory|restart/i.test(m.text())) events.push(`console.${m.type()}: ${m.text().slice(0, 160)}`); });
page.on("pageerror", (e) => events.push(`pageerror: ${e.message.slice(0, 160)}`));
await page.evaluateOnNewDocument(() => {
  window.__lost = 0;
  document.addEventListener("webglcontextlost", () => { window.__lost += 1; }, true);
});
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded", timeout: 40000 });
for (let i = 0; i < 200; i++) {
  if (await page.evaluate(() => Boolean(window.__nightfall?.interactions)).catch(() => false)) break;
  await new Promise((r) => setTimeout(r, 250));
}
await page.keyboard.press("Space");
const afterBoot = navigations;
const out = await page.evaluate(([x, y, z]) => {
  const nf = window.__nightfall;
  const gpu = (() => { try { const gl = nf.app.graphicsDevice.gl; const ext = gl.getExtension("WEBGL_debug_renderer_info"); return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); } catch (e) { return `unreadable: ${e.message}`; } })();
  nf.player.setPosition(x, y, z);
  nf.capture.hold(x, y + 3.2, z, x, y + 3.2, z - 6);
  let frames = 0;
  for (let i = 0; i < 120; i++) { nf.step(1 / 60, 2); frames += 2; }
  return { gpu, frames, lost: window.__lost ?? "no listener", player: nf.player.getPosition().toArray().map((v) => +v.toFixed(2)), alive: Boolean(window.__nightfall), health: nf.health?.current ?? nf.health?.value ?? "no reader" };
}, pose).catch((error) => ({ evaluateFailed: error.message.slice(0, 160) }));
await new Promise((r) => setTimeout(r, 2500));
const survived = await page.evaluate(() => Boolean(window.__nightfall)).catch(() => false);
console.log(`[reload] build ${dir} pose ${pose.join(",")}`);
console.log(`[reload] navigations: ${afterBoot} before the pose, ${navigations} after it`);
console.log(`[reload] ${JSON.stringify(out)}`);
console.log(`[reload] page still alive after the pose: ${survived}`);
console.log(`[reload] events ${JSON.stringify(events.slice(0, 8))}`);
await browser.close(); server.close();
