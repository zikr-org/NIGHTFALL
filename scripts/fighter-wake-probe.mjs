// Does the shutter wake the fighter, and only when the player is in the room for it?
//
// Two cases on one page, each from a fresh load: the player in the garage with the shutter moved
// (he must rise and come), and the player out in the corridor with the shutter moved (he must stay
// where he is, because the noise is not his to answer).
import puppeteer from "puppeteer-core";
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
await page.setViewport({ width: 400, height: 260 });
await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded", timeout: 90000 });
await page.waitForFunction("window.__nightfall && window.__nightfall.setShutter", { timeout: 90000 });

const run = async (inRoom) => {
  await page.reload({ waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.setShutter", { timeout: 90000 });
  return page.evaluate((inRoom) => {
    const n = window.__nightfall;
    // Inside the garage, or out in the corridor east of the wall.
    n.player.setPosition(inRoom ? new n.pc.Vec3(-8.0, -3.2, -23.0) : new n.pc.Vec3(0, -3.2, -23.0));
    const fighter = () => n.monsters.status.find((s) => s.id === "zombie");
    const before = fighter().state;
    n.setShutter(true);
    const samples = [];
    for (let frame = 0; frame < 60 * 8; frame += 1) {
      n.step(1 / 60, 1);
      if (frame % 30 === 0) {
        const s = fighter();
        const p = n.monsters.entityFor("zombie").getPosition();
        samples.push({ t: Number((frame / 60).toFixed(1)), state: s.state, x: Number(p.x.toFixed(2)), z: Number(p.z.toFixed(2)) });
      }
    }
    return { before, samples, after: fighter().state };
  }, inRoom);
};

const inside = await run(true);
const outside = await run(false);
console.log(JSON.stringify({ inside, outside }, null, 1));
await browser.close();
