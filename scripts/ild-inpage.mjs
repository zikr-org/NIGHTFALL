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
  const pc = n.pc;
  const splitter = ctx.createChannelSplitter(2);
  n.audio.connectTap(splitter);
  const left = ctx.createAnalyser(); left.fftSize = 2048;
  const right = ctx.createAnalyser(); right.fftSize = 2048;
  splitter.connect(left, 0); splitter.connect(right, 1);
  const bl = new Float32Array(2048), br = new Float32Array(2048);
  window.__lr = { sumL: 0, sumR: 0, n: 0, channels: left.channelCount };
  window.__start = () => { window.__lr = { sumL: 0, sumR: 0, n: 0 }; window.__timer = setInterval(() => {
      left.getFloatTimeDomainData(bl); right.getFloatTimeDomainData(br);
      let a = 0, b = 0; for (let i = 0; i < bl.length; i += 1) { a += bl[i] * bl[i]; b += br[i] * br[i]; }
      window.__lr.sumL += a / bl.length; window.__lr.sumR += b / br.length; window.__lr.n += 1; }, 40); };
  window.__stop = () => { clearInterval(window.__timer); const l = Math.sqrt(window.__lr.sumL / Math.max(1, window.__lr.n)) + 1e-12;
    const r = Math.sqrt(window.__lr.sumR / Math.max(1, window.__lr.n)) + 1e-12;
    return { ild: 20 * Math.log10(l / r), level: 20 * Math.log10(Math.max(l, r)), frames: window.__lr.n }; };
  const original = n.monsters.update.bind(n.monsters);
  window.__fix = null;
  n.monsters.update = (dt) => { if (window.__fix) n.monsters.extraVoices[0] = { ...window.__fix, position: new pc.Vec3(window.__fix.x, 0.9, window.__fix.z) }; original(dt); };
});
const rows = [];
for (const distance of [3, 5, 8]) {
  for (const [label, angle] of [["left", 60], ["right", -60], ["front", 0]]) {
    const radians = angle * Math.PI / 180;
    const x = Math.sin(radians) * distance;
    const z = 6 - Math.cos(radians) * distance;
    await page.evaluate(({ x, z, d }) => { window.__fix = { id: "stalker", x, z, motion: "move", footfallInterval: 1.4, distance: d, active: true }; window.__start(); }, { x, z, d: distance });
    await new Promise(r => setTimeout(r, 5000));
    const result = await page.evaluate(() => window.__stop());
    rows.push({ distance, bearing: label, ildDb: Number(result.ild.toFixed(1)), levelDb: Number(result.level.toFixed(1)) });
    console.log(`${distance} m ${label.padEnd(5)} ILD ${result.ild.toFixed(1)} dB   level ${result.level.toFixed(1)} dB`);
  }
}
console.log(JSON.stringify(rows));
await browser.close();
