// What can the fighter see from where he stands?
//
// Repeats the director's own test in the page: eye at position.y + eyeHeight, target at the player's
// y + 0.9, a ray against the level's collider list. Prints the first box that blocks it, so "he
// never notices" becomes a named collider instead of a theory.
import { execSync } from "node:child_process";
import puppeteer from "puppeteer-core";
const BUILD = execSync("git rev-parse --short HEAD").toString().trim();
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--autoplay-policy=no-user-gesture-required"] });
const id = process.argv[2] ?? "zombie";
const px = Number(process.argv[3] ?? -8.0);
const pz = Number(process.argv[4] ?? -20.6);
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
await page.setViewport({ width: 400, height: 260 });
await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded", timeout: 90000 });
await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 90000 });
const out = await page.evaluate((id, px, pz) => {
  const n = window.__nightfall;
  const body = n.monsters.entityFor(id);
  const ground = body.getPosition().y;
  n.player.setPosition(new n.pc.Vec3(px, ground, pz));
  const eye = body.getPosition().clone(); eye.y += 1.7;
  const target = n.player.getPosition().clone(); target.y += 0.9;
  const dir = target.clone().sub(eye);
  const distance = dir.length();
  dir.normalize();
  // Slab test, the same shape as a box raycast.
  const hit = (b, origin, d, maxT) => {
    let tmin = 0, tmax = maxT;
    for (const axis of ["x", "y", "z"]) {
      const o = origin[axis], dd = d[axis];
      if (Math.abs(dd) < 1e-8) { if (o < b.min[axis] || o > b.max[axis]) return null; continue; }
      let t1 = (b.min[axis] - o) / dd, t2 = (b.max[axis] - o) / dd;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
    return tmin;
  };
  const blockers = [];
  for (const b of n.colliders) {
    const t = hit(b, eye, dir, distance);
    if (t !== null) blockers.push({ t: Number(t.toFixed(2)), box: { min: { x: b.min.x, y: Number(b.min.y.toFixed(2)), z: b.min.z }, max: { x: b.max.x, y: Number(b.max.y.toFixed(2)), z: b.max.z } } });
  }
  blockers.sort((a, b) => a.t - b.t);
  return { id, build: null, eye: { x: eye.x, y: Number(eye.y.toFixed(2)), z: eye.z }, target: { x: target.x, y: Number(target.y.toFixed(2)), z: target.z }, distance: Number(distance.toFixed(2)), blockers: blockers.slice(0, 3), colliderCount: n.colliders.length };
}, id, px, pz);
out.build = BUILD;
console.log(JSON.stringify(out, null, 1));
await browser.close();
