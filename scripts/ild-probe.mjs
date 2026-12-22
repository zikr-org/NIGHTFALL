/**
 * Interaural level difference for one creature at a known bearing and distance.
 *
 * The creature's voice state is injected straight into the director's extraVoices so the
 * bearing is fixed for the whole window, the room and the spoken lines are muted at the bus,
 * and the master is recorded in stereo. ILD is the level difference between the channels in
 * the loudest part of the window, which is the cue a player would use to turn towards it.
 */
import puppeteer from "puppeteer-core";
import fs from "node:fs";
fs.mkdirSync("/downloads/audio-check", { recursive: true });
const creature = process.argv[2] ?? "stalker";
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
  // Hold one creature's voice state fixed: real synthesis, real panner, known bearing.
  const original = n.monsters.update.bind(n.monsters);
  window.__fix = null;
  n.monsters.update = (dt) => { if (window.__fix) n.monsters.extraVoices[0] = { ...window.__fix, position: new pc.Vec3(window.__fix.x, 0.9, window.__fix.z) }; original(dt); };
  window.__r = { chunks: [], start() { const dest = ctx.createMediaStreamDestination(); dest.channelCount = 2;
      n.audio.connectTap(dest); this.dest = dest; this.chunks = [];
      this.rec = new MediaRecorder(dest.stream, { mimeType: "audio/webm;codecs=opus", audioBitsPerSecond: 192000 });
      this.rec.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data); }; this.rec.start(100); },
    async stop() { const chunks = this.chunks; await new Promise((res) => { this.rec.onstop = () => res(); this.rec.stop(); });
      const bytes = new Uint8Array(await new Blob(chunks, { type: "audio/webm" }).arrayBuffer()); try { this.dest.disconnect(); } catch {} return Array.from(bytes); } };
});
for (const distance of [3, 5, 8]) {
  for (const [label, angle] of [["left", 60], ["right", -60], ["front", 0]]) {
    const radians = angle * Math.PI / 180;
    const x = Math.sin(radians) * distance;
    const z = 6 - Math.cos(radians) * distance;
    await page.evaluate(({ id, x, z, d }) => {
      window.__fix = { id, x, z, motion: "move", footfallInterval: 1.6, distance: d, active: true };
      window.__r.start();
    }, { id: creature, x, z, d: distance });
    await new Promise(r => setTimeout(r, 5000));
    const bytes = await page.evaluate(() => window.__r.stop());
    fs.writeFileSync(`/downloads/audio-check/ild-${creature}-${distance}m-${label}.webm`, Buffer.from(bytes));
    console.log("captured", creature, distance, label);
  }
}
await browser.close();
