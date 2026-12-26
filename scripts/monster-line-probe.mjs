// Does a creature's written line actually reach the player?
//
// The director has always dispatched nightfall:monster-notice and nightfall:monster-scare with a
// line, and until CreatureLines nothing listened. This drives the real path - player near the
// crawler, the director's own state machine deciding to notice and then to scare - and reads the
// alert lane afterwards, so a green result means the line was on screen, not that a listener
// exists.
import puppeteer from "puppeteer-core";

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--autoplay-policy=no-user-gesture-required"]
});
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
await page.setViewport({ width: 873, height: 393 });
await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded", timeout: 90000 });
await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 90000 });

const lane = () => page.evaluate(() => {
  const el = document.querySelector("#threat-warning");
  return el ? { text: el.textContent ?? "", hidden: el.hidden, kind: el.dataset.creatureLine ?? "" } : null;
});

const park = async (id, x, y, z, steps = 240) => page.evaluate((id, x, y, z, steps) => {
  const n = window.__nightfall;
  n.player.setPosition(new n.pc.Vec3(x, y, z));
  n.monsters.force(id, "present");
  for (let i = 0; i < steps; i += 1) n.step(1 / 60, 1);
}, id, x, y, z, steps);

const clearLane = () => page.evaluate(() => {
  const el = document.querySelector("#threat-warning");
  if (el) { el.hidden = true; el.textContent = ""; delete el.dataset.creatureLine; }
});

// The crawler stands at (-9.0, -3.2, -31.0) in the laundry. 2.5 m away is inside its 9 m notice.
await clearLane();
await park("crawler", -9.0, -3.2, -28.5);
const notice = await lane();

// Then close to inside a scare radius, so a creature commits and scares. The presence stands in
// the open ward corridor, which is clear floor, so a blocked line of sight cannot be the reason.
await clearLane();
await park("presence", -6.6, 0, -11.4, 300);
const scare = await lane();
const presenceState = await page.evaluate(() => window.__nightfall.monsters.status.find((s) => s.id === "presence"));

const state = await page.evaluate(() => window.__nightfall.monsters.status.find((s) => s.id === "crawler"));
console.log(JSON.stringify({ notice, scare, crawlerState: state, presenceState }, null, 1));
await browser.close();
