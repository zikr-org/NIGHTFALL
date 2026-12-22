import puppeteer from "puppeteer-core";
const log = (...a) => console.log(new Date().toISOString().slice(11,19), ...a);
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
await new Promise(r => setTimeout(r, 1200));
const db = (x) => (x > 0 ? Number((20 * Math.log10(x)).toFixed(1)) : -120);
const env = await page.evaluate(() => {
  const n = window.__nightfall;
  n.audio.setSpace("concrete");
  const sp = n.audio.spaces;
  const probe = (s) => {
    const b = s.node.buffer, d = b.getChannelData(0), r = b.sampleRate;
    const at = (t) => { const i = Math.floor(t * r); let p = 0; for (let k = i; k < Math.min(i + 4000, d.length); k++) p = Math.max(p, Math.abs(d[k])); return +p.toFixed(4); };
    return { dur: +b.duration.toFixed(2), gains: +s.gain.gain.value.toFixed(2), env: [0.02, 0.5, 1, 1.5, 2, 3].map(at) };
  };
  return sp.map(probe);
});
log("after setSpace(concrete):", JSON.stringify(env));
const L = await page.evaluate(() => { const l = window.__nightfall.audio.context.listener; return [l.positionX.value, l.positionY.value, l.positionZ.value]; });
const measure = (cue, pos) => page.evaluate(async (cue, pos) => {
  const n = window.__nightfall, ctx = n.audio.context;
  for (const name of ["voice", "ambience", "monsters", "footsteps"]) { const b = n.audio.bus(name); if (b) b.gain.value = 0; }
  const a = ctx.createAnalyser(); a.fftSize = 1024; n.audio.connectTap(a);
  const buf = new Float32Array(1024);
  n.soundscape.playCueAt(cue, pos);
  let peak = 0; const t0 = performance.now();
  while (performance.now() - t0 < 1400) { a.getFloatTimeDomainData(buf); for (const v of buf) peak = Math.max(peak, Math.abs(v)); await new Promise(r => setTimeout(r, 12)); }
  a.disconnect();
  return peak;
}, cue, pos);
for (const [label, pos] of [["at listener", { x: L[0], y: L[1], z: L[2] }], ["3 m ahead", { x: L[0], y: L[1], z: L[2] - 3 }],
                            ["8 m ahead", { x: L[0], y: L[1], z: L[2] - 8 }], ["21 m ahead", { x: L[0], y: L[1], z: L[2] - 21 }],
                            ["8 m left", { x: L[0] - 8, y: L[1], z: L[2] }], ["8 m right", { x: L[0] + 8, y: L[1], z: L[2] }]]) {
  log("placed", label.padEnd(12), db(await measure("stair-answer", pos)));
}
await browser.close();
