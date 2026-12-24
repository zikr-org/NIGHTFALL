/**
 * One frame in game, rig visible, the game's own third-person camera.
 *
 * Everything in the doorway table hides the player's model, because a body in the frame is a body in
 * every frame. That makes the table blind to the one thing a camera-attached light can do that a
 * camera-attached beam cannot: light the player's own body from inside it.
 */
import puppeteer from "puppeteer-core";
import fs from "node:fs";
import { launchGuarded } from "./lib/browser-guard.mjs";

const OUT = process.env.SHOT_OUT ?? "/downloads/shots";
const PORT = process.env.SHOT_PORT ?? 5173;
const NAME = process.env.SHOT_NAME ?? "ingame";
const [px, pz] = (process.env.SHOT_AT ?? "0,-4").split(",").map(Number);
const log = (l) => fs.appendFileSync("/tmp/shot.log", `${new Date().toISOString()} ${l}\n`);

const browser = await launchGuarded({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox","--disable-setuid-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--autoplay-policy=no-user-gesture-required","--mute-audio"]
});
const page = await browser.newPage();
page.on("pageerror", (e) => log(`PAGEERROR ${e.message}`));
page.on("console", (m) => log(`C_${m.type().toUpperCase()} ${m.text()}`));
await page.setViewport({ width: 480, height: 270, deviceScaleFactor: 1 });
await page.setCacheEnabled(false);
await page.goto(`http://localhost:${PORT}/?ingame=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 120000 });
for (let i = 0; i < 90; i += 1) {
  const s = await page.evaluate(() => ({ h: Boolean(window.__nightfall), m: Boolean(window.__nightfall && window.__nightfall.monsters) }));
  if (s.h && s.m) break;
  await new Promise((r) => setTimeout(r, 1000));
}
await page.evaluate(({ px, pz }) => {
  for (const id of ["hud","horror-vignette","settings-panel","inventory-panel","voice-line","story-overlay"]) {
    const el = document.getElementById(id);
    if (el) el.style.setProperty("display", "none", "important");
  }
  const killCards = () => {
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line")) {
      el.style.setProperty("display", "none", "important");
      el.style.setProperty("visibility", "hidden", "important");
      if ("hidden" in el) el.hidden = true;
    }
  };
  killCards();
  setInterval(killCards, 100);
  const nf = window.__nightfall;
  // The rig stays visible and the follow camera keeps the transform: this is the frame the player sees.
  nf.player.setPosition(px, 0, pz);
  const fl = nf.flashlight;
  fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle();
}, { px, pz });
await new Promise((r) => setTimeout(r, 2500));
for (let attempt = 1; attempt <= 3; attempt += 1) {
  try { await page.screenshot({ path: `${OUT}/${NAME}.png`, captureBeyondViewport: false }); break; }
  catch (e) { log(`shot ${attempt} failed: ${e.message}`); await new Promise((r) => setTimeout(r, 1500)); }
}
log("done");
await browser.close();
