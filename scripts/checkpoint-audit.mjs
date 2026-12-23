/**
 * Do the checkpoints save, and is a save ever restored?
 *
 *   node scripts/checkpoint-audit.mjs dir:/built-dir
 *
 * Presses all four checkpoints and reads what actually landed in localStorage, then reloads
 * the page and reads the run back. A checkpoint that writes but never reads is the same to a
 * player as one that never wrote, so both halves are checked. Exits non-zero on either.
 */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const dir = process.argv[2].slice(4);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".glb": "model/gltf-binary", ".webp": "image/webp" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent(req.url.split("?")[0]);
  const file = path.join(dir, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end("no"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
const page = await browser.newPage();
await page.setViewport({ width: 64, height: 96, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const ready = async () => { for (let i = 0; i < 60; i++) { if (await page.evaluate(() => Boolean(window.__nightfall?.app?.__shellReady)).catch(() => false)) return true; await new Promise((r) => setTimeout(r, 1000)); } return false; };
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded", timeout: 40000 });
if (!await ready()) { console.error("[checkpoint] FAIL the shell never reported ready"); await browser.close(); server.close(); process.exit(2); }

const drive = (wanted) => page.evaluate((wanted) => {
  const nf = window.__nightfall;
  const p = nf.interactions.pickups.find((t) => t.id === wanted);
  if (!p) return false;
  const pos = p.entity.getPosition();
  nf.player.setPosition(pos.x, pos.y, pos.z);
  const target = new nf.pc.Vec3(pos.x, pos.y, pos.z);
  for (const lift of [1.6, 0.9]) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      nf.camera.setPosition(pos.x + Math.cos(a) * 1.2, pos.y + lift, pos.z + Math.sin(a) * 1.2);
      nf.camera.lookAt(target);
      nf.interactions.currentPickup = null;
      nf.interactions.pendingInteraction = false;
      nf.interactions.update();
      if (nf.interactions.currentPickup?.id !== wanted) continue;
      nf.interactions.pendingInteraction = true;
      nf.interactions.update();
      return true;
    }
  }
  return false;
}, wanted);

const readRecord = () => page.evaluate(() => {
  const text = (s) => document.querySelector(s)?.textContent?.trim() ?? "";
  try {
    const raw = window.localStorage.getItem("nightfall.checkpoint.v1");
    const record = raw ? JSON.parse(raw) : null;
    return { id: record?.checkpointId ?? "", savedAt: record?.savedAt ?? 0, status: text("#save-status") };
  } catch (error) {
    return { id: `THROWS ${error.message}`, savedAt: 0, status: text("#save-status") };
  }
});

const problems = [];
for (const id of ["checkpoint-start", "checkpoint-security", "checkpoint-service", "checkpoint-undercroft"]) {
  const pressed = await drive(id);
  const record = await readRecord();
  const landed = record.id === id && record.savedAt > 0;
  console.log(`  ${landed ? "saved" : "NOT SAVED"} ${id.padEnd(22)} stored "${record.id}" status "${record.status}"`);
  if (!pressed) problems.push(`${id} could not be selected at all`);
  else if (!landed) problems.push(`${id} did not land in localStorage`);
}
const before = await readRecord();
await page.reload({ waitUntil: "domcontentloaded", timeout: 40000 });
if (!await ready()) { console.error("[checkpoint] FAIL the shell never reported ready after reload"); await browser.close(); server.close(); process.exit(2); }
const after = await page.evaluate(() => {
  const text = (s) => document.querySelector(s)?.textContent?.trim() ?? "";
  const nf = window.__nightfall;
  const p = nf.player.getPosition();
  return { status: text("#save-status"), player: [Number(p.x.toFixed(2)), Number(p.y.toFixed(2)), Number(p.z.toFixed(2))] };
});
const restored = after.status.includes("رجعت للحفظ");
console.log(`  ${restored ? "restored" : "NOT RESTORED"} after reload: status "${after.status}", player ${after.player.join(", ")} (saved at "${before.id}")`);
if (!restored) problems.push("the save was not restored on reload");
await browser.close(); server.close();
if (problems.length) { console.error(`[checkpoint] FAIL ${problems.join("; ")}`); process.exit(1); }
console.log("[checkpoint] ok: all four save, and the run comes back after a reload");
