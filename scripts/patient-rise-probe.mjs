// Does the chart wake the patient, and does the rise stay fair?
//
// The chart on bed 2 is the trigger. The rise must be seen if he is looking at the bed, and happen
// behind him if he is not - so this runs it twice: once with the camera on the bed, once with it
// turned away, and reads the patient's state and position through the director.
import puppeteer from "puppeteer-core";

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--autoplay-policy=no-user-gesture-required"]
});
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
await page.setViewport({ width: 480, height: 300 });
await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded", timeout: 90000 });
await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 90000 });

const run = async (lookAtBed) => {
  // A fresh page per case: the first run leaves the patient up and hunting.
  await page.reload({ waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 90000 });
  return page.evaluate((lookAtBed) => {
  const n = window.__nightfall;
  const patient = () => n.monsters.status.find((s) => s.id === "patient");
  // Stand beside bed 2 where the chart is, and point the camera either at it or away from it.
  n.player.setPosition(new n.pc.Vec3(-6.9, 0, -7.2));
  const bed = new n.pc.Vec3(-6.9, 0.5, -8.6);
  n.camera.lookAt(lookAtBed ? bed : new n.pc.Vec3(-6.9, 0.5, 4.0));
  const before = patient();
  const samples = [];
  for (let frame = 0; frame < 240; frame += 1) {
    n.step(1 / 60, 1);
    if (frame % 15 === 0) {
      const s = patient();
      const p = n.monsters.entityFor("patient").getPosition();
      samples.push({ t: Number((frame / 60).toFixed(2)), state: s.state, x: Number(p.x.toFixed(2)), z: Number(p.z.toFixed(2)) });
    }
  }
  return { before: before.state, samples, after: patient().state, chartTaken: n.pickups.some((p) => p.id === "observation-chart" && p.entity.enabled === false) };
  }, lookAtBed);
};

const watched = await run(true);
const unwatched = await run(false);
console.log(JSON.stringify({ watched, unwatched }, null, 1));
await browser.close();
