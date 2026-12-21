import puppeteer from "puppeteer-core";
import fs from "node:fs";
fs.mkdirSync("/downloads/audio-check", { recursive: true });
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
  const ctx = window.__nightfall.audio.context;
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  window.__nightfall.audio.connectTap(analyser);
  window.__r = { rec: null, chunks: [], dest: null,
    start() { const dest = ctx.createMediaStreamDestination(); window.__nightfall.audio.connectTap(dest);
      this.dest = dest; this.chunks = []; this.rec = new MediaRecorder(dest.stream, { mimeType: "audio/webm;codecs=opus", audioBitsPerSecond: 160000 });
      this.rec.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data); }; this.rec.start(100); },
    async stop() { const chunks = this.chunks; await new Promise((res) => { this.rec.onstop = () => res(); this.rec.stop(); });
      const bytes = new Uint8Array(await new Blob(chunks, { type: "audio/webm" }).arrayBuffer()); try { this.dest.disconnect(); } catch {} return Array.from(bytes); } };
  window.__probe = { analyser, buf: new Float32Array(analyser.fftSize), peaks: [],
    run(ms) { this.peaks = []; return new Promise((resolve) => { const t0 = performance.now();
      const tick = () => { analyser.getFloatTimeDomainData(this.buf); let p = 0; for (const v of this.buf) { const a = Math.abs(v); if (a > p) p = a; } this.peaks.push(p);
        if (performance.now() - t0 < ms) setTimeout(tick, 25); else resolve(this.peaks); }; tick(); }); } };
});
const db = (v) => (v > 0 ? 20 * Math.log10(v) : -120);
const ids = process.argv.slice(2).filter((a) => !/^\d+$/.test(a));
const durationMs = Number(process.argv.slice(2).find((a) => /^\d+$/.test(a)) ?? 8000);
await page.evaluate((ms) => { window.__durationMs = ms; }, durationMs);
for (const id of (ids.length ? ids : ["crawler", "presence", "nurse", "patient", "warden"])) {
  await page.evaluate((id) => {
    const n = window.__nightfall;
    n.player.setPosition(0, 0.9, 10);
    // Silence the bed and the spoken lines at the bus, not the duck stage: the voice
    // player restores the duck when a line ends, which would put the bed back mid-window.
    if (n.audio.bus("ambience")) n.audio.bus("ambience").gain.value = 0;
    if (n.audio.bus("voice")) n.audio.bus("voice").gain.value = 0;
    n.monsters.entityFor(id).setPosition(0, 0.9, -5);
    n.monsters.force(id, "hunt");
  }, id);
  await page.evaluate(() => window.__r.start());
  const peaks = await page.evaluate(() => window.__probe.run(window.__durationMs));
  const bytes = await page.evaluate(() => window.__r.stop());
  fs.writeFileSync(`/downloads/audio-check/probe-${id}.webm`, Buffer.from(bytes));
  const status = await page.evaluate((id) => window.__nightfall.monsters.status.find((s) => s.id === id), id);
  console.log(id, "max peak", db(Math.max(...peaks)).toFixed(1), "dBFS  non-silent frames",
    peaks.filter((p) => p > 0.002).length, "/", peaks.length, " state", status && status.state, " distance", status && status.distance.toFixed(1));
  await page.evaluate((id) => { const n = window.__nightfall; n.monsters.entityFor(id).setPosition(0, 0.9, -43); n.monsters.force(id, "asleep"); }, id);
  await new Promise(r => setTimeout(r, 500));
}
await browser.close();
