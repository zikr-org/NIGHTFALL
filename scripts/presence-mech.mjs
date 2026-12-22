import puppeteer from "puppeteer-core";
const log = (...a) => console.log(...a);
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
page.on("pageerror", (e) => log("PAGE ERROR:", e.message));
await page.setViewport({ width: 320, height: 200 });
await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded", timeout: 90000 });
await page.waitForFunction("window.__nightfall && window.__nightfall.audio", { timeout: 60000 });
await page.mouse.click(300, 190);
await page.evaluate(async () => { await window.__nightfall.audio.unlock(); });
await page.waitForFunction("window.__nightfall.audio.isReady", { timeout: 20000 });
await page.waitForFunction("window.__nightfall.monsters && window.__nightfall.monsters.voices", { timeout: 20000 });
await new Promise(r => setTimeout(r, 1500));
const out = await page.evaluate(async () => {
  const n = window.__nightfall, ctx = n.audio.context;
  for (const name of ["voice", "ambience", "footsteps", "cues"]) { const b = n.audio.bus(name); if (b) b.gain.value = 0; }
  const l = ctx.listener;
  const L = { x: l.positionX.value, y: l.positionY.value, z: l.positionZ.value };
  const a = ctx.createAnalyser(); a.fftSize = 2048; n.audio.connectTap(a);
  const buf = new Float32Array(2048);
  const state = (motion) => ({ id: "presence", position: new n.pc.Vec3(L.x, L.y, L.z - 4), motion, footfallInterval: 2.6, distance: 4, active: true });
  const rms = async (ms, motion, pump) => {
    let sum = 0, count = 0;
    const t0 = performance.now();
    if (pump) n.monsters.voices.update(0.016, [state(motion)]);
    while (performance.now() - t0 < ms) {
      if (pump) n.monsters.voices.update(0.016, [state(motion)]);
      a.getFloatTimeDomainData(buf);
      for (const v of buf) { sum += v * v; count += 1; }
      await new Promise(r => setTimeout(r, 20));
    }
    return Math.sqrt(sum / Math.max(1, count));
  };
  // warm the drone up while it is moving, then hold it still: watched, it must go quiet
  const moving = await rms(2500, "move", true);
  const still = await rms(3000, "idle", true);
  n.monsters.voices.update(0.016, [{ ...state("idle"), active: false }]);
  a.disconnect();
  const channel = n.monsters.voices.channels.get("presence");
  const gains = channel ? { drone: channel.drone ? +channel.drone.gain.gain.value.toFixed(3) : null,
                            makeup: +channel.gain.gain.value.toFixed(3) } : null;
  return { moving, still, gains };
});
const db = (x) => (x > 0 ? Number((20 * Math.log10(x)).toFixed(1)) : -120);
log("presence moving:", db(out.moving), "dBFS   standing still (watched):", db(out.still), "dBFS   difference:", (db(out.still) - db(out.moving)).toFixed(1), "dB   gains:", JSON.stringify(out.gains));
await browser.close();
