/**
 * Play-test capture harness for the integration pass.
 *
 * Usage: node scripts/capture.mjs desktop|phone
 *
 * Loads the dev build in headless Chrome with SwiftShader WebGL and drives the game
 * through window.__nightfall (the dev handle). Screenshots land in /downloads/shots,
 * and every reading is appended to /tmp/capture.log so a killed run still leaves
 * evidence behind.
 */
import puppeteer from "puppeteer-core";
import fs from "node:fs";

const PHASE = process.argv[2] ?? "desktop";
const OUT = "/downloads/shots";
const URL = "http://localhost:5173/";
const LOG = "/tmp/capture.log";
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(LOG, `--- ${PHASE} ---\n`);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (line) => {
  fs.appendFileSync(LOG, `${line}\n`);
  console.log(line);
};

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

const emulate =
  PHASE === "phone"
    ? {
        viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
        userAgent:
          "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
      }
    : null;

const page = await browser.newPage();
page.on("pageerror", (e) => say(`PAGEERROR ${e.message}`));
page.on("console", (m) => {
  if (m.type() === "error") say(`CONSOLE_ERROR ${m.text()}`);
});
page.on("response", (res) => {
  if (res.status() >= 400) say(`HTTP_${res.status()} ${res.url()}`);
});
if (emulate) await page.emulate(emulate);
else await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });

await page.goto(URL, { waitUntil: "domcontentloaded", timeout: 120000 });
await page.waitForFunction("Boolean(window.__nightfall && window.__nightfall.monsters)", { timeout: 90000 });
say("READY dev handle present");
await page
  .waitForFunction("window.__nightfall.monsters.status.filter((m) => m.modelLoaded).length >= 6", { timeout: 45000 })
  .catch(() => say("WARN not all six models loaded within 45s"));
await sleep(1200);

if (PHASE === "desktop") {
  const boot = await page.evaluate(() => {
    const nf = window.__nightfall;
    const gl = nf.app.graphicsDevice.gl;
    return {
      webgl2: Boolean(nf.app.graphicsDevice.isWebGL2),
      glVersion: gl.getParameter(gl.VERSION),
      monsters: nf.monsters.status,
      touchActive: nf.touch.isActive,
      status: document.querySelector("#status")?.textContent
    };
  });
  say(`BOOT ${JSON.stringify(boot)}`);

  await page.screenshot({ path: `${OUT}/01-desktop-corridor.png` });
  say("shot 01-desktop-corridor.png");

  const restHud = await page.evaluate(() => {
    const visible = (el) => {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && s.opacity !== "0";
    };
    const ids = [
      "objective", "objective-count", "threat-chip", "vitals", "interaction-prompt",
      "audio-action", "settings-action", "hud-controls", "inventory-panel", "voice-line"
    ];
    const out = {};
    for (const id of ids) out[id] = visible(document.getElementById(id));
    return out;
  });
  say(`HUD_REST ${JSON.stringify(restHud)}`);

  await page.keyboard.press("Tab");
  await sleep(600);
  const drawer = await page.evaluate(() => {
    const panel = document.getElementById("inventory-panel");
    const r = panel.getBoundingClientRect();
    return {
      open: !panel.hidden,
      width: Math.round(r.width),
      scrollHeight: panel.scrollHeight,
      clientHeight: panel.clientHeight,
      scrollable: panel.scrollHeight > panel.clientHeight
    };
  });
  say(`DRAWER ${JSON.stringify(drawer)}`);
  await page.screenshot({ path: `${OUT}/02-desktop-status-drawer.png` });
  say("shot 02-desktop-status-drawer.png");
  await page.keyboard.press("Tab");
  await sleep(400);

  // Two creatures framed in front of the player, wide enough to clear the body.
  const monsters = await page.evaluate(() => {
    const nf = window.__nightfall;
    const yaw = nf.followCamera.getYaw();
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const rx = fz;
    const rz = -fx;
    const p = nf.player.getPosition();
    const put = (id, dist, side) => {
      const entity = nf.monsters.entityFor(id);
      if (!entity) return;
      entity.setPosition(p.x + fx * dist + rx * side, 0, p.z + fz * dist + rz * side);
    };
    put("nurse", 7.5, 2.6);
    put("crawler", 8.5, -2.8);
    nf.monsters.freeze("nurse", "move");
    nf.monsters.freeze("crawler", "hunt");
    nf.step(1 / 60, 40);
    return { status: nf.monsters.status, player: [Number(p.x.toFixed(2)), Number(p.z.toFixed(2))] };
  });
  say(`MONSTERS ${JSON.stringify(monsters)}`);
  await sleep(1500);
  await page.screenshot({ path: `${OUT}/03-desktop-monsters.png` });
  say("shot 03-desktop-monsters.png");

  const a11y = await page.evaluate(() => {
    const nf = window.__nightfall;
    document.getElementById("setting-reduced-motion")?.click();
    document.getElementById("setting-high-contrast")?.click();
    nf.dhikr.notify("start");
    nf.step(1 / 60, 45);
    const line = document.getElementById("voice-line");
    const r = line?.getBoundingClientRect();
    const s = line ? getComputedStyle(line) : null;
    return {
      reducedMotion: document.documentElement.dataset.reducedMotion,
      highContrast: document.documentElement.dataset.highContrast,
      subtitleHidden: line?.hidden,
      subtitleText: line?.textContent?.trim(),
      subtitleBox: r ? [Math.round(r.width), Math.round(r.height)] : null,
      subtitleColor: s?.color,
      subtitleSize: s?.fontSize,
      dhikr: nf.dhikr.getDebugState()
    };
  });
  say(`A11Y ${JSON.stringify(a11y)}`);
  await sleep(800);
  await page.screenshot({ path: `${OUT}/04-desktop-reduced-motion-high-contrast.png` });
  say("shot 04-desktop-reduced-motion-high-contrast.png");

  const move = await page.evaluate(() => {
    const nf = window.__nightfall;
    const start = nf.player.getPosition().clone();
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW", key: "w", bubbles: true }));
    nf.step(1 / 60, 60);
    window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyW", key: "w", bubbles: true }));
    const end = nf.player.getPosition();
    return { travelledIn1s: Number(start.distance(end).toFixed(2)), speed: Number(nf.controller.speed.toFixed(2)) };
  });
  say(`MOVE ${JSON.stringify(move)}`);
}

if (PHASE === "phone") {
  const state = await page.evaluate(() => {
    const nf = window.__nightfall;
    const root = document.getElementById("nf-touch");
    const buttons = document.getElementById("touch-controls");
    return {
      coarsePointer: window.matchMedia("(pointer: coarse)").matches,
      touchActive: nf.touch.isActive,
      touchRoot: Boolean(root),
      zones: root ? root.querySelectorAll(".nf-touch__zone").length : 0,
      buttonStripHeight: buttons ? Math.round(buttons.getBoundingClientRect().height) : null,
      buttonStripTop: buttons ? Math.round(buttons.getBoundingClientRect().top) : null
    };
  });
  say(`PHONE ${JSON.stringify(state)}`);
  await page.screenshot({ path: `${OUT}/05-phone-hud.png` });
  say("shot 05-phone-hud.png");

  await page.touchscreen.touchStart(96, 700);
  await sleep(150);
  await page.touchscreen.touchMove(96, 692);
  await sleep(80);
  await page.touchscreen.touchMove(58, 640);
  await sleep(500);
  const stick = await page.evaluate(() => {
    const el = document.querySelector(".nf-touch__stick");
    const r = el?.getBoundingClientRect();
    return {
      classes: el?.className,
      opacity: el ? getComputedStyle(el).opacity : null,
      box: r ? [Math.round(r.left), Math.round(r.top)] : null,
      move: window.__nightfall.touch.moveInput,
      speed: Number(window.__nightfall.controller.speed.toFixed(2))
    };
  });
  say(`STICK ${JSON.stringify(stick)}`);
  await page.screenshot({ path: `${OUT}/06-phone-thumbstick.png` });
  say("shot 06-phone-thumbstick.png");
  await page.touchscreen.touchEnd();
  await sleep(300);
  const after = await page.evaluate(() => {
    const nf = window.__nightfall;
    const p = nf.player.getPosition();
    return { x: Number(p.x.toFixed(2)), z: Number(p.z.toFixed(2)), move: nf.touch.moveInput };
  });
  say(`PHONE_AFTER ${JSON.stringify(after)}`);
}

if (PHASE === "monsters") {
  const stage = async (label, dist, side, turn) => {
    const info = await page.evaluate(
      ({ dist, side, turn }) => {
        const nf = window.__nightfall;
        if (turn) nf.followCamera.addLook(turn, 0);
        nf.step(1 / 60, 20);
        const yaw = nf.followCamera.getYaw();
        const fx = -Math.sin(yaw);
        const fz = -Math.cos(yaw);
        const rx = fz;
        const rz = -fx;
        const p = nf.player.getPosition();
        const place = (id, d, s) => {
          const entity = nf.monsters.entityFor(id);
          if (!entity) return;
          entity.setPosition(p.x + fx * d + rx * s, 0, p.z + fz * d + rz * s);
          nf.monsters.freeze(id, id === "crawler" ? "hunt" : "move");
        };
        place("nurse", dist, side);
        place("crawler", dist + 1.2, -side);
        nf.step(1 / 60, 30);
        const screen = (id) => {
          const entity = nf.monsters.entityFor(id);
          const eye = entity.getPosition().clone();
          eye.y += 1.2;
          const sp = nf.camera.camera.worldToScreen(eye);
          return sp ? [Math.round(sp.x), Math.round(sp.y)] : null;
        };
        return {
          yaw: Number(yaw.toFixed(2)),
          nurse: screen("nurse"),
          crawler: screen("crawler"),
          viewport: [window.innerWidth, window.innerHeight]
        };
      },
      { dist, side, turn }
    );
    say(`STAGE_${label} ${JSON.stringify(info)}`);
    await sleep(900);
    await page.screenshot({ path: `${OUT}/07-monsters-${label}.png` });
    say(`shot 07-monsters-${label}.png`);
  };
  await stage("a", 3.4, 1.5, 0);
  await stage("b", 6.0, 2.2, 0.35);
  await stage("c", 2.6, 1.2, -0.9);
}

await page.close();
await browser.close();
say("DONE");
