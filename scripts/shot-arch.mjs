/**
 * Architecture shot harness.
 *
 * Usage: node scripts/shot-arch.mjs <name> [setup-js]
 *
 * Loads the dev build in headless Chrome with SwiftShader, runs the setup snippet against the
 * __nightfall dev handle (position the player, aim the camera), hides the HUD and writes
 * /downloads/shots/<name>.png. Same camera maths in every shot, so before/after line up.
 */
import puppeteer from "puppeteer-core";
import fs from "node:fs";

const NAME = process.argv[2] ?? "arch";
const SETUP = process.argv[3] ?? "";
const OUT = "/downloads/shots";
fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: [
    "--no-sandbox",
    "--disable-setuid-sandbox",
    "--disable-dev-shm-usage",
    "--enable-unsafe-swiftshader",
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--autoplay-policy=no-user-gesture-required",
    "--mute-audio"
  ]
});

const page = await browser.newPage();
page.on("pageerror", (e) => { fs.appendFileSync("/tmp/shot.log", `PAGEERROR ${e.message}\n`); });
page.on("console", (m) => {
  fs.appendFileSync("/tmp/shot.log", `C_${m.type().toUpperCase()} ${m.text()}\n`);
});
await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
await page.goto("http://localhost:5173/", { waitUntil: "domcontentloaded", timeout: 120000 });
fs.appendFileSync("/tmp/shot.log", "GOTO ok\n");
await page.waitForFunction("Boolean(window.__nightfall && window.__nightfall.monsters)", { timeout: 90000 });
fs.appendFileSync("/tmp/shot.log", "READY\n");
await sleep(1200);

if (SETUP) {
  const result = await page.evaluate((src) => {
    try {
      // eslint-disable-next-line no-new-func
      return String(new Function("nf", src)(window.__nightfall));
    } catch (error) {
      return `SETUP_ERROR ${error && error.message}`;
    }
  }, SETUP);
  console.log(`SETUP ${result}`);
}

await page.evaluate(() => {
  // The architecture is the subject: no HUD, and no player standing in front of the camera.
  for (const id of ["hud", "horror-vignette", "settings-panel", "inventory-panel", "voice-line", "story-overlay"]) {
    const el = document.getElementById(id);
    if (el) el.style.setProperty("display", "none", "important");
  }
  const nf = window.__nightfall;
  if (nf.playerRig && nf.playerRig.root) nf.playerRig.root.enabled = false;
  if (nf.companionRig && nf.companionRig.root) nf.companionRig.root.enabled = false;
});
await sleep(1400);
await page.screenshot({ path: `${OUT}/${NAME}.png` });
console.log(`SHOT ${OUT}/${NAME}.png`);
await browser.close();
