/**
 * The frames the checks need, written to /downloads.
 *
 *   node scripts/visual-checks.mjs dir:/built-dir
 *
 * One boot, several poses. Each step is caught so a failure names itself instead of taking the
 * rest of the run down with it.
 */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const dir = process.argv[2].slice(4);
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
await page.setViewport({ width: 320, height: 480, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded", timeout: 40000 });
for (let i = 0; i < 90; i++) {
  if (await page.evaluate(() => Boolean(window.__nightfall?.interactions)).catch(() => false)) break;
  await new Promise((r) => setTimeout(r, 1000));
}
const step = async (name, fn) => { try { const r = await fn(); console.log(`[check] ${name}: ${typeof r === "string" ? r : JSON.stringify(r)}`); } catch (e) { console.log(`[check] ${name} FAILED: ${e.message}`); } };
const settle = async (n = 3) => { for (let i = 0; i < n; i++) { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null)))).catch(() => {}); await new Promise((r) => setTimeout(r, 300)); } };
const shot = async (file, clip) => { await page.screenshot({ path: `/downloads/${file}`, ...(clip ? { clip } : {}) }); return file; };
const pose = (cam, look) => page.evaluate((cam, look) => {
  const nf = window.__nightfall;
  nf.player.setPosition(cam[0], cam[1] - 1.6, cam[2]);
  nf.camera.setPosition(cam[0], cam[1], cam[2]);
  nf.camera.lookAt(new nf.pc.Vec3(look[0], look[1], look[2]));
}, cam, look);
const state = () => page.evaluate(() => {
  const nf = window.__nightfall;
  const leaf = nf.level?.garageShutter;
  const c = nf.level?.garageShutterCollider;
  const t = nf.interactions?.pickups?.find((p) => p.id === "garage-shutter");
  const m = nf.monsters?.list?.() ?? nf.monsters ?? null;
  return {
    leaf: leaf ? (leaf.enabled ? "drawn" : "up") : "?",
    box: c ? [c.min.y, c.max.y].map((n) => Number(n.toFixed(2))).join("..") : "?",
    prompt: t?.prompt ?? "",
    selected: nf.interactions?.currentPickup?.id ?? "(none)",
    fighter: (() => {
      const f = nf.app.root.findByName("Monster_Fighter") ?? nf.app.root.findByName("Fighter");
      const p = f?.getPosition(); const q = nf.player.getPosition();
      return p ? `${p.x.toFixed(1)},${p.z.toFixed(1)} (${p.distance(q).toFixed(1)} m)` : "?";
    })()
  };
});
const pressShutter = () => page.evaluate(() => {
  const nf = window.__nightfall;
  const t = nf.interactions?.pickups?.find((p) => p.id === "garage-shutter");
  if (!t) return "no target";
  const p = t.entity.getPosition();
  nf.player.setPosition(p.x + 1.7, p.y - 1.4, p.z);
  nf.camera.setPosition(p.x + 1.7, p.y + 0.1, p.z);
  nf.camera.lookAt(p);
  nf.interactions.currentPickup = null;
  nf.interactions.pendingInteraction = false;
  nf.interactions.update();
  const sel = nf.interactions.currentPickup?.id ?? "(none)";
  if (sel !== "garage-shutter") return `not selectable (selected ${sel})`;
  nf.interactions.pendingInteraction = true;
  nf.interactions.update();
  return "pressed";
});

await step("dismiss intro", async () => { await page.keyboard.press("Space"); await settle(3); return await page.evaluate(() => document.querySelector("#intro")?.hidden === true || document.querySelector("#intro")?.classList.contains("is-gone")); });
await step("HUD after bidi", async () => {
  const t = await page.evaluate(() => ({ count: document.querySelector("#objective-count")?.textContent, objective: document.querySelector("#objective")?.textContent, health: document.querySelector("#vitals")?.textContent?.replace(/\s+/g, " ").slice(0, 80) }));
  await shot("nightfall-check-hud.png", { x: 0, y: 0, width: 320, height: 240 });
  return t;
});
await step("garage pose", async () => { await pose([-12.6, 1.75, -19.6], [-3.0, 1.0, -24.4]); await settle(4); return await state(); });
await step("garage frame (shutter up)", () => shot("nightfall-garage-shutter-open.png"));
await step("press 1", async () => { const r = await pressShutter(); await settle(3); return `${r} -> ${JSON.stringify(await state())}`; });
await step("garage frame (shutter drawn)", async () => { await pose([-12.6, 1.75, -19.6], [-3.0, 1.0, -24.4]); await settle(4); return await shot("nightfall-garage-shutter-drawn.png"); });
await step("press 2 (reopen)", async () => { const r = await pressShutter(); await settle(3); return `${r} -> ${JSON.stringify(await state())}`; });
await step("garage frame (reopened)", async () => { await pose([-12.6, 1.75, -19.6], [-3.0, 1.0, -24.4]); await settle(4); return await shot("nightfall-garage-shutter-reopened.png"); });
await step("C-12 plate", async () => { await pose([1.72, 1.62, -7.2], [1.72, 2.55, -9.28]); await settle(4); return await shot("nightfall-check-c12-plate.png", { x: 40, y: 100, width: 240, height: 260 }); });
await step("C-12 panel", async () => { await pose([-0.4, 1.6, -9.6], [1.2, 1.35, -11.6]); await settle(4); return await shot("nightfall-check-c12-panel.png"); });
await step("page errors", async () => JSON.stringify(errors.slice(0, 5)));
await browser.close(); server.close();
