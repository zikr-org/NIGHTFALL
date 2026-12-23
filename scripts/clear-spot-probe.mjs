// Where can a body of a given size stand in a room?
// Scans a grid inside a rectangle against the level's colliders at a creature's radius and body
// band, and prints the clear points with the largest clearance, so a spawn is chosen from
// measurement instead of from a comment.
// Usage: node scripts/clear-spot-probe.mjs <id> <minX> <maxX> <minZ> <maxZ>
import { execSync } from "node:child_process";
import puppeteer from "puppeteer-core";
const BUILD = execSync("git rev-parse --short HEAD").toString().trim();
const [id = "crawler", minX = "-13", maxX = "-2", minZ = "-34", maxZ = "-27"] = process.argv.slice(2);
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
await page.setViewport({ width: 300, height: 200 });
await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded", timeout: 90000 });
await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 90000 });
const out = await page.evaluate((id, minX, maxX, minZ, maxZ) => {
  const n = window.__nightfall;
  const body = n.monsters.entityFor(id);
  const y = body.getPosition().y;
  const eye = { crawler: 0.42, presence: 2.1, nurse: 1.65, patient: 1.6, warden: 2.5, zombie: 1.7 }[id] ?? 1.7;
  const low = y + 0.2, high = y + eye, r = 0.34;
  const blocked = (x, z) => n.colliders.some((b) => b.max.y > low && b.min.y < high && x > b.min.x - r && x < b.max.x + r && z > b.min.z - r && z < b.max.z + r);
  const clear = [];
  for (let x = Number(minX); x <= Number(maxX); x += 0.5) {
    for (let z = Number(minZ); z <= Number(maxZ); z += 0.5) {
      if (blocked(x, z)) continue;
      // clearance: distance to the nearest blocking neighbour on the same grid, as a rough measure
      let room = 4;
      for (let d = 0.5; d <= 2; d += 0.5) {
        if (blocked(x + d, z) || blocked(x - d, z) || blocked(x, z + d) || blocked(x, z - d)) { room = d; break; }
      }
      clear.push({ x: Number(x.toFixed(1)), z: Number(z.toFixed(1)), room });
    }
  }
  clear.sort((a, b) => b.room - a.room);
  return { id, build: null, y, clearCount: clear.length, best: clear.slice(0, 8) };
}, id, minX, maxX, minZ, maxZ);
out.build = BUILD;
console.log(JSON.stringify(out, null, 1));
await browser.close();
