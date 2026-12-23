// Does the crawler hear the floor, and does standing still lose it?
//
// Two cases on fresh pages, same room, same distance. Walking: it must notice and close. Standing
// still: it must lose him and go home, because a creature that reads footsteps cannot hear a man
// who is not making any - and that is the only defence the player has against it.
import { execSync } from "node:child_process";
import puppeteer from "puppeteer-core";
const BUILD = execSync("git rev-parse --short HEAD").toString().trim();
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
await page.setViewport({ width: 360, height: 240 });

const run = async (walk) => {
  await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 90000 });
  return page.evaluate((walk) => {
    const n = window.__nightfall;
    const body = n.monsters.entityFor("crawler");
    const start = body.getPosition().clone();
    // Five metres north of him in the laundry, then either walk on the spot or stand still.
    let z = -25.0;
    n.player.setPosition(new n.pc.Vec3(-4.0, -3.2, z));
    const samples = [];
    for (let i = 0; i < 60; i += 1) {
      for (let s = 0; s < 15; s += 1) {
        // The player has to move EVERY frame or the director sees a man standing still: one
        // teleport followed by fourteen still frames is a player who stops fourteen times a second.
        if (walk) { z -= 0.023; n.player.setPosition(new n.pc.Vec3(-4.0, -3.2, z)); }
        n.step(1 / 60, 1);
      }
      if (i % 4 === 0) {
        const state = n.monsters.status.find((e) => e.id === "crawler");
        const p = body.getPosition();
        samples.push({ t: (i + 1) * 0.25, state: state.state, travelled: Number(p.distance(start).toFixed(2)), distance: Number(p.distance(n.player.getPosition()).toFixed(2)) });
      }
    }
    return { walk, samples, states: [...new Set(samples.map((s) => s.state))], travelled: samples[samples.length - 1].travelled };
  }, walk);
};

const walking = await run(true);
const still = await run(false);
console.log(JSON.stringify({ build: BUILD, walking: { states: walking.states, travelled: walking.travelled, samples: walking.samples.slice(0, 8) }, still: { states: still.states, travelled: still.travelled, samples: still.samples.slice(0, 8) } }, null, 1));
console.log(`walking: states ${walking.states.join("/")}, travelled ${walking.travelled} m`);
console.log(`standing still: states ${still.states.join("/")}, travelled ${still.travelled} m`);
await browser.close();
