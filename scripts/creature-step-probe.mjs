// Why does a creature not move? Ask the collision system, not the director.
//
// For a creature and a player position this prints: whether the creature is standing INSIDE a
// collider at its own radius and body band (which would freeze it completely), and every collider
// within the first 0.2 m step toward the player. That is the question the chase audit cannot answer.
//
// Usage: node scripts/creature-step-probe.mjs <id> <playerX> <playerZ>
import { execSync } from "node:child_process";
import puppeteer from "puppeteer-core";
const BUILD = execSync("git rev-parse --short HEAD").toString().trim();
const [id = "crawler", px = "-9.0", pz = "-27.4"] = process.argv.slice(2);
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
await page.setViewport({ width: 400, height: 260 });
await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded", timeout: 90000 });
await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 90000 });
const out = await page.evaluate((id, px, pz) => {
  const n = window.__nightfall;
  const body = n.monsters.entityFor(id);
  const def = { crawler: 0.42, presence: 2.1, nurse: 1.65, patient: 1.6, warden: 2.5, zombie: 1.7 }[id] ?? 1.7;
  const p = body.getPosition().clone();
  const eye = def;
  const band = { low: p.y + 0.2, high: p.y + eye };
  const r = 0.34;
  const inside = [];
  const near = [];
  const boxes = n.colliders;
  for (const b of boxes) {
    const overlapY = b.max.y > band.low && b.min.y < band.high;
    if (!overlapY) continue;
    const overlapXZ = p.x > b.min.x - r && p.x < b.max.x + r && p.z > b.min.z - r && p.z < b.max.z + r;
    if (overlapXZ) inside.push({ min: { x: b.min.x, y: Number(b.min.y.toFixed(2)), z: b.min.z }, max: { x: b.max.x, y: Number(b.max.y.toFixed(2)), z: b.max.z } });
    const target = new n.pc.Vec3(px, p.y, pz).sub(p); target.y = 0; target.normalize().mulScalar(0.2);
    const nx = p.x + target.x, nz = p.z + target.z;
    if (nx > b.min.x - r && nx < b.max.x + r && nz > b.min.z - r && nz < b.max.z + r) near.push({ min: { x: b.min.x, y: Number(b.min.y.toFixed(2)), z: b.min.z }, max: { x: b.max.x, y: Number(b.max.y.toFixed(2)), z: b.max.z } });
  }
  return { id, build: null, position: { x: Number(p.x.toFixed(2)), y: Number(p.y.toFixed(2)), z: Number(p.z.toFixed(2)) }, band: { low: Number(band.low.toFixed(2)), high: Number(band.high.toFixed(2)) }, insideColliders: inside, stepBlockers: near.slice(0, 4), colliderCount: boxes.length };
}, id, Number(px), Number(pz));
out.build = BUILD;
console.log(JSON.stringify(out, null, 1));
await browser.close();
