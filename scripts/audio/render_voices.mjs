// Render each creature's procedural voice offline and write a WAV a human can play.
//
// The synthesis helpers schedule against AudioContext.currentTime, which only advances
// during rendering. So each event is rendered in its own OfflineAudioContext starting at
// zero, then the events are stitched together with silence between them in the order a
// player would meet them: steps, a breath, then notice, hunt and scare.
import puppeteer from "puppeteer-core";
import fs from "node:fs";

const OUT = "/downloads/audio";
fs.mkdirSync(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome", headless: "shell",
  args: ["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--window-size=1280,720","--mute-audio"],
  defaultViewport: { width: 1280, height: 720 }
});
const page = await browser.newPage();
const logs = [];
page.on("pageerror", (e) => logs.push(`[pageerror] ${e.message}`));
page.on("console", (m) => { if (m.type() === "error") logs.push(`[error] ${m.text()}`); });
await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForFunction("window.__nightfall", { timeout: 60000 });
await new Promise((r) => setTimeout(r, 2500));

const result = await page.evaluate(async () => {
  const mod = await import("/src/game/systems/MonsterVoices.ts");
  const engineMod = await import("/src/game/systems/AudioEngine.ts");
  const RATE = 24000;
  const SECONDS = 3;

  const encodeWav = (samples, rate) => {
    const bytes = new Uint8Array(44 + samples.length * 2);
    const view = new DataView(bytes.buffer);
    const writeStr = (offset, s) => { for (let i = 0; i < s.length; i += 1) view.setUint8(offset + i, s.charCodeAt(i)); };
    writeStr(0, "RIFF");
    view.setUint32(4, 36 + samples.length * 2, true);
    writeStr(8, "WAVEfmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, rate, true);
    view.setUint32(28, rate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i += 1) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    return btoa(binary);
  };

  const renderOne = async (id, kind) => {
    const ctx = new OfflineAudioContext(1, RATE * SECONDS, RATE);
    const Original = window.AudioContext;
    window.AudioContext = function Patched() { return ctx; };
    try {
      const engine = new engineMod.AudioEngine();
      await engine.unlock();
      // unlock() cannot succeed on an offline context (it never reports "running"), and the
      // master gain stays at zero until it does. Open it by hand so the graph passes sound.
      if (engine.master) engine.master.gain.value = 1;
      const voices = new mod.MonsterVoices(engine);
      // The class gates every sound on a running context; an offline one is suspended
      // until startRendering, which is exactly when we want it to count as running.
      Object.defineProperty(voices, "isRunning", { get: () => true });
      const channel = voices.channelFor(id);
      const state = { id, position: { x: 0, y: 0, z: 0 }, motion: kind === "hunt" ? "hunt" : "idle", footfallInterval: 1.2, distance: 8, active: true };
      if (kind === "step") voices.step(state, channel);
      else if (kind === "breath") voices.breath(state, channel);
      else voices.cue(id, kind, channel);
      const buffer = await ctx.startRendering();
      return buffer.getChannelData(0);
    } finally {
      window.AudioContext = Original;
    }
  };

  const ids = ["crawler", "presence", "nurse", "patient", "warden", "stalker"];
  const spacing = { crawler: 0.62, presence: 1.5, nurse: 0.9, patient: 1.2, warden: 1.4, stalker: 1.15 };
  const out = {};
  for (const id of ids) {
    const gap = spacing[id];
    const segments = [];
    const push = (samples, silenceAfter) => {
      segments.push(samples);
      segments.push(new Float32Array(Math.round(RATE * silenceAfter)));
    };
    // three footfalls at the creature's own interval
    for (let i = 0; i < 3; i += 1) push(await renderOne(id, "step"), gap);
    push(await renderOne(id, "breath"), 0.9);
    push(await renderOne(id, "notice"), 0.9);
    push(await renderOne(id, "hunt"), 0.9);
    push(await renderOne(id, "scare"), 0.4);
    const total = segments.reduce((n, s) => n + s.length, 0);
    const joined = new Float32Array(total);
    let at = 0;
    for (const s of segments) { joined.set(s, at); at += s.length; }
    out[id] = { wav: encodeWav(joined, RATE), seconds: Number((total / RATE).toFixed(2)) };
  }
  return out;
});

for (const [id, data] of Object.entries(result)) {
  const path = `${OUT}/${id}-procedural.wav`;
  fs.writeFileSync(path, Buffer.from(data.wav, "base64"));
  console.log("WROTE", path, data.seconds, "s");
}
console.log(logs.join("\n"));
await browser.close();
