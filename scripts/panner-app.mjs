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
await new Promise(r => setTimeout(r, 1500));
const info = await page.evaluate(() => {
  const n = window.__nightfall, ctx = n.audio.context, l = ctx.listener;
  const pos = (node) => node.positionX ? [node.positionX.value, node.positionY.value, node.positionZ.value].map(v => +v.toFixed(2)) : "legacy";
  return { listener: pos(l), player: n.player ? [n.player.getPosition().x, n.player.getPosition().y, n.player.getPosition().z].map(v => +v.toFixed(2)) : null,
           state: ctx.state, rate: ctx.sampleRate };
});
log("listener/player:", JSON.stringify(info));
const db = (v) => (v > 0 ? Number((20 * Math.log10(v)).toFixed(1)) : -120);
for (const [label, pos] of [["at listener", null], ["4 m", { x: 0, y: 1.5, z: 4 }], ["21 m", { x: 0, y: 1.5, z: 21 }]]) {
  const peak = await page.evaluate(async (pos) => {
    const n = window.__nightfall, ctx = n.audio.context;
    const analyser = ctx.createAnalyser(); analyser.fftSize = 1024;
    n.audio.connectTap(analyser);
    const buf = new Float32Array(1024);
    const target = pos ?? { x: ctx.listener.positionX.value, y: ctx.listener.positionY.value, z: ctx.listener.positionZ.value };
    n.soundscape.playCueAt("stair-answer", target);
    let peak = 0; const t0 = performance.now();
    while (performance.now() - t0 < 1200) { analyser.getFloatTimeDomainData(buf); for (const v of buf) peak = Math.max(peak, Math.abs(v)); await new Promise(r => setTimeout(r, 12)); }
    analyser.disconnect();
    return peak;
  }, pos);
  log("stair-answer at", label, db(peak));
}
await browser.close();
