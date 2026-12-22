import puppeteer from "puppeteer-core";
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
await page.setViewport({ width: 844, height: 390 });
await page.goto("http://127.0.0.1:5173/", { waitUntil: "networkidle2", timeout: 90000 });
await page.waitForFunction("window.__nightfall && window.__nightfall.audio", { timeout: 90000 });
await page.mouse.click(420, 200);
await page.evaluate(async () => { await window.__nightfall.audio.unlock(); });
await page.waitForFunction("window.__nightfall.audio.isReady", { timeout: 20000 });
await new Promise(r => setTimeout(r, 2500));
await page.evaluate(() => {
  const n = window.__nightfall;
  const ctx = n.audio.context;
  for (const name of ["voice", "ambience", "cues", "footsteps"]) { const b = n.audio.bus(name); if (b) b.gain.value = 0; }
  n.player.setPosition(0, 0.9, 6);
  const analyser = ctx.createAnalyser(); analyser.fftSize = 2048;
  n.audio.connectTap(analyser);
  const buf = new Float32Array(2048);
  window.__peak = (ms) => new Promise((resolve) => { let peak = 0; const t0 = performance.now();
    const tick = () => { analyser.getFloatTimeDomainData(buf); for (const v of buf) { const a = Math.abs(v); if (a > peak) peak = a; }
      if (performance.now() - t0 < ms) setTimeout(tick, 25); else resolve(peak); }; tick(); });
  const pc = n.pc;
  const original = n.monsters.update.bind(n.monsters);
  window.__fix = null;
  n.monsters.update = (dt) => { if (window.__fix) n.monsters.extraVoices[0] = { ...window.__fix, position: new pc.Vec3(window.__fix.x, 0.9, window.__fix.z) }; original(dt); };
});
const db = (v) => (v > 0 ? 20 * Math.log10(v) : -120);
const out = {};
for (const [label, motion, distance] of [["approach 8 m", "move", 8], ["hunt 5 m", "hunt", 5], ["idle 3 m", "idle", 3]]) {
  await page.evaluate(({ motion, distance }) => { window.__fix = { id: "awake", x: 0, z: 6 - distance, motion, footfallInterval: 1.4, distance, active: true }; }, { motion, distance });
  out[label] = db(await page.evaluate(() => window.__peak(6000)));
}
await page.evaluate(() => { window.__fix = null; });
for (const cue of ["notice", "hunt", "scare"]) {
  const peak = await page.evaluate((cue) => { window.__nightfall.monsters.voices.cue("awake", cue); return window.__peak(2200); }, cue);
  out[`cue ${cue}`] = db(peak);
}
console.log(JSON.stringify(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, Number(v.toFixed(1))])), null, 1));
await browser.close();
