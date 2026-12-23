// The presence arrives while you are not looking and scares you when you turn round.
//
// Its voice is 18-19 dB down on a phone speaker, so its scare has to be delivered by sight. This
// measures the two halves: with the camera away it closes; with the camera on it, once it is inside
// its scare radius, the scare fires.
import { execSync } from "node:child_process";
import puppeteer from "puppeteer-core";
const BUILD = execSync("git rev-parse --short HEAD").toString().trim();
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
await page.setViewport({ width: 360, height: 240 });
await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded", timeout: 90000 });
await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 90000 });
const out = await page.evaluate(() => {
  const n = window.__nightfall;
  const body = n.monsters.entityFor("presence");
  const state = () => n.monsters.status.find((e) => e.id === "presence");
  const start = body.getPosition().clone();
  // Stand in the corridor four metres south of it, looking away down the corridor.
  n.player.setPosition(new n.pc.Vec3(0, 0, -9.0));
  n.followCamera.addLook(Math.PI, 0);
  const unseen = [];
  for (let i = 0; i < 100; i += 1) {
    for (let s = 0; s < 15; s += 1) n.step(1 / 60, 1);
    if (i % 4 === 0) unseen.push({ t: (i + 1) * 0.25, state: state().state, d: Number(body.getPosition().distance(n.player.getPosition()).toFixed(2)), travelled: Number(body.getPosition().distance(start).toFixed(2)) });
  }
  // Now turn round and look at it.
  const beforeTurn = { state: state().state, d: Number(body.getPosition().distance(n.player.getPosition()).toFixed(2)) };
  n.followCamera.addLook(Math.PI, 0);
  const seen = [];
  for (let i = 0; i < 40; i += 1) {
    for (let s = 0; s < 15; s += 1) n.step(1 / 60, 1);
    if (i % 4 === 0) seen.push({ t: (i + 1) * 0.25, state: state().state, d: Number(body.getPosition().distance(n.player.getPosition()).toFixed(2)) });
  }
  return { build: null, unseen: { last: unseen[unseen.length - 1], states: [...new Set(unseen.map((u) => u.state))] }, beforeTurn, seen: { states: [...new Set(seen.map((s) => s.state))], first: seen[0], last: seen[seen.length - 1] } };
});
out.build = BUILD;
console.log(JSON.stringify(out, null, 1));
console.log(`unseen: travelled to ${out.unseen.last.travelled} m, ${out.unseen.last.d} m away, states ${out.unseen.states.join("/")}`);
console.log(`turned round at ${out.beforeTurn.d} m: states ${out.seen.states.join("/")}`);
await browser.close();
