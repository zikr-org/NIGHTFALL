// Does the warden walk to the light, and does putting it out and moving lose him?
//
// Control sublevel, player with the torch lit: he must come to the player. Then the torch goes out
// and the player moves: he must walk to where the light was, find nobody, and go home.
import puppeteer from "puppeteer-core";
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
await page.setViewport({ width: 400, height: 260 });
await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded", timeout: 90000 });
await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 90000 });

const out = await page.evaluate(() => {
  const n = window.__nightfall;
  const warden = () => n.monsters.entityFor("warden").getPosition();
  const state = () => n.monsters.status.find((s) => s.id === "warden").state;
  const at = () => ({ x: Number(warden().x.toFixed(2)), z: Number(warden().z.toFixed(2)) });
  // Stand in the control room, 4 m from him, torch lit.
  n.player.setPosition(new n.pc.Vec3(9.4, -3.2, -43.4));
  n.flashlight.acquire?.();
  const lit = [];
  const start = at();
  for (let i = 0; i < 60 * 6; i += 1) {
    n.step(1 / 60, 1);
    if (i % 60 === 0) lit.push({ t: i / 60, state: state(), ...at() });
  }
  const closedDistance = Math.hypot(warden().x - 9.4, warden().z + 43.4);
  // Torch out, and walk away along the room.
  n.flashlight.toggle?.();
  n.player.setPosition(new n.pc.Vec3(6.0, -3.2, -47.0));
  const dark = [];
  for (let i = 0; i < 60 * 10; i += 1) {
    n.step(1 / 60, 1);
    if (i % 60 === 0) dark.push({ t: i / 60, state: state(), ...at() });
  }
  return { start, lit, closedDistance: Number(closedDistance.toFixed(2)), dark, torchOn: n.flashlight.isOn };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
