/**
 * Play-test the sound layer in a real browser, with the sound on.
 *
 * Loads the dev build in headless Chrome (SwiftShader WebGL, audio NOT muted), unlocks the
 * audio the way a player does - with a click - and then records what the game actually
 * outputs while it is played: footsteps on each surface, every room's bed, each of the six
 * creatures at 15 m, the stings, the spoken lines, and the mute.
 *
 * Every scenario is captured twice: a float meter after the limiter for exact peak and RMS,
 * and an Opus recording for spectral and rhythm analysis. Files land in /downloads/audio-check
 * and the readings in /downloads/audio-check/meter.json.
 *
 * Usage: node scripts/audio-check.mjs
 */
import puppeteer from "puppeteer-core";
import fs from "node:fs";

const URL = "http://127.0.0.1:5173/";
const OUT = "/downloads/audio-check";
fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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
    "--autoplay-policy=no-user-gesture-required"
  ]
});
const page = await browser.newPage();
await page.setViewport({ width: 844, height: 390 });
page.on("console", (message) => {
  if (message.type() === "error") console.log("console error:", message.text());
});
page.on("pageerror", (error) => console.log("page error:", error.message));

await page.goto(URL, { waitUntil: "networkidle2", timeout: 90000 });
await page.waitForFunction("window.__nightfall && window.__nightfall.audio", { timeout: 90000 });

// A player's first click: this is what unlocks audio in a browser.
await page.mouse.click(420, 200);
await page.evaluate(async () => { await window.__nightfall.audio.unlock(); });
await page.waitForFunction("window.__nightfall.audio.isReady", { timeout: 20000 });

await page.evaluate(() => {
  const audio = window.__nightfall.audio;
  const ctx = audio.context;
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  audio.connectTap(analyser);
  const buffer = new Float32Array(analyser.fftSize);
  window.__meter = {
    analyser,
    samples: [],
    timer: null,
    start() {
      this.samples = [];
      const tick = () => {
        analyser.getFloatTimeDomainData(buffer);
        let peak = 0;
        let sum = 0;
        for (let i = 0; i < buffer.length; i += 1) {
          const value = buffer[i];
          const magnitude = Math.abs(value);
          if (magnitude > peak) peak = magnitude;
          sum += value * value;
        }
        this.samples.push([peak, Math.sqrt(sum / buffer.length)]);
      };
      this.timer = setInterval(tick, 25);
    },
    stop() {
      clearInterval(this.timer);
      this.timer = null;
      return this.samples;
    }
  };
  window.__rec = {
    rec: null,
    chunks: [],
    dest: null,
    start() {
      const destination = ctx.createMediaStreamDestination();
      audio.connectTap(destination);
      this.dest = destination;
      this.chunks = [];
      this.rec = new MediaRecorder(destination.stream, { mimeType: "audio/webm;codecs=opus", audioBitsPerSecond: 160000 });
      this.rec.ondataavailable = (event) => { if (event.data.size) this.chunks.push(event.data); };
      this.rec.start(100);
    },
    async stop() {
      const chunks = this.chunks;
      const recorder = this.rec;
      await new Promise((resolve) => {
        recorder.onstop = () => resolve();
        recorder.stop();
      });
      const blob = new Blob(chunks, { type: "audio/webm" });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      try { this.dest.disconnect(); } catch { /* already gone */ }
      return Array.from(bytes);
    }
  };
});

const group = process.argv[2] ?? "all";
const want = (name) => group === "all" || group === name;
const results = {};

async function capture(name, setup, seconds) {
  await page.evaluate(() => { window.__rec.start(); window.__meter.start(); });
  await setup();
  await sleep(seconds * 1000);
  const samples = await page.evaluate(() => window.__meter.stop());
  const bytes = await page.evaluate(() => window.__rec.stop());
  fs.writeFileSync(`${OUT}/${name}.webm`, Buffer.from(bytes));
  let peak = 0;
  let sum = 0;
  for (const [p, r] of samples) {
    if (p > peak) peak = p;
    sum += r * r;
  }
  const rms = Math.sqrt(sum / Math.max(1, samples.length));
  const db = (value) => (value > 0 ? 20 * Math.log10(value) : -120);
  results[name] = { frames: samples.length, peak, peakDb: db(peak), rms, rmsDb: db(rms), bytes: bytes.length };
  console.log(name.padEnd(22), "peak", db(peak).toFixed(1), "dBFS  rms", db(rms).toFixed(1), "dBFS");
  return samples;
}

const teleport = (x, z) => page.evaluate(({ x, z }) => {
  window.__nightfall.player.setPosition(x, 0.9, z);
  window.__nightfall.footsteps.reset();
}, { x, z });

const holdKey = async (key, seconds) => {
  await page.keyboard.down(key);
  await sleep(seconds * 1000);
  await page.keyboard.up(key);
};

// ---------------------------------------------------------------- footsteps
if (want("foot")) {
const surfaces = [
  ["foot-tile", 0, -6],
  ["foot-concrete", -5, 0],
  ["foot-carpet", 5, -34],
  ["foot-wet-tile", -6, -30],
  ["foot-grating", 0, -43]
];
for (const [name, x, z] of surfaces) {
  await teleport(x, z);
  await sleep(1200);
  await capture(name, () => holdKey("KeyW", 2.6), 3);
}
// Sprint on tile, for the cadence and the level difference.
await teleport(0, 8);
await sleep(1200);
await capture("foot-tile-sprint", async () => {
  await page.keyboard.down("ShiftLeft");
  await holdKey("KeyW", 2.6);
  await page.keyboard.up("ShiftLeft");
}, 3);

}
// ---------------------------------------------------------------- room tone
if (want("rooms")) {
const rooms = [
  ["amb-corridor", 0, 0],
  ["amb-ward", -5, 0],
  ["amb-service", 0, -19],
  ["amb-undercroft", 0, -30],
  ["amb-laundry", -6, -30],
  ["amb-records", 5, -34],
  ["amb-control", 8, -45],
  ["amb-generator", 0, -43],
  ["amb-vestibule", 0, -52]
];
for (const [name, x, z] of rooms.slice(Number(process.env.RS || 0), Number(process.env.RE || rooms.length))) {
  await teleport(x, z);
  await sleep(2200);
  await capture(name, async () => { await sleep(200); }, 3);
}

}
// ---------------------------------------------------------------- creatures
if (want("creatures")) {
const creatures = ["crawler", "presence", "nurse", "patient", "warden"];
// A warm-up capture, discarded: the very first meter window after page load is short while
// the renderer compiles, which is a harness artefact and not a quiet room.
await teleport(0, 0);
await sleep(2000);
await capture("warmup", async () => { await sleep(100); }, 1);
await teleport(0, 10);
await sleep(800);
for (const id of creatures) {
  // "present" at 15 m is the state the director actually holds at that distance: forcing
  // hunt trips its retreat rule immediately and measures a creature walking away.
  await page.evaluate((id) => {
    const monsters = window.__nightfall.monsters;
    const entity = monsters.entityFor(id);
    entity.setPosition(0, 0.9, -5);
    monsters.force(id, "notice");
  }, id);
  await capture(`mon-${id}`, async () => { await sleep(300); }, 10);
  await page.evaluate((id) => {
    const monsters = window.__nightfall.monsters;
    monsters.entityFor(id).setPosition(0, 0.9, -43);
    monsters.force(id, "asleep");
  }, id);
  await sleep(600);
}

}
// ---------------------------------------------------------------- stings
if (want("misc")) {
const cues = ["fear-warn", "fear-panic", "fear-critical", "notice", "objective", "gate", "escape", "hiding", "pickup"];
for (const cue of cues) {
  await capture(`cue-${cue}`, async () => {
    await page.evaluate((cue) => window.__nightfall.soundscape.playCue(cue), cue);
  }, 1.6);
}

// ---------------------------------------------------------------- spoken lines
await capture("voice-survivor", async () => {
  await page.evaluate(() => { void window.__nightfall.voice.play("bark-start-1"); });
}, 3.6);
await capture("voice-dhikr", async () => {
  await page.evaluate(() => { void window.__nightfall.voice.play("dhikr-istiaadha"); });
}, 4.2);
await capture("voice-monster", async () => {
  await page.evaluate(() => { void window.__nightfall.voice.play("stalker-1", { position: { x: 0, y: 1.6, z: -5 } }); });
}, 5);

// ---------------------------------------------------------------- ducking
if (want("duck") || want("misc")) {
  await teleport(0, 0);
  await sleep(2500);
  const samples = await capture("duck-line", async () => {
    await sleep(1200);
    await page.evaluate(() => { void window.__nightfall.voice.play("bark-start-3"); });
  }, 3.4);
  const levels = await page.evaluate(() => window.__nightfall.audio.duckLevel("ambience"));
  const rms = (from, to) => {
    let sum = 0;
    let count = 0;
    for (let i = from; i < Math.min(to, samples.length); i += 1) { sum += samples[i][1] * samples[i][1]; count += 1; }
    return count ? Math.sqrt(sum / count) : 0;
  };
  const dbOf = (value) => (value > 0 ? 20 * Math.log10(value) : -120);
  const baseline = rms(8, 44);
  const during = rms(52, samples.length - 4);
  results["duck-measured"] = {
    baselineRmsDb: dbOf(baseline),
    duringRmsDb: dbOf(during),
    dropDb: dbOf(during) - dbOf(baseline),
    duckLevelAfter: levels,
    frames: samples.length
  };
  console.log("duck: baseline", dbOf(baseline).toFixed(1), "during", dbOf(during).toFixed(1), "drop", (dbOf(during) - dbOf(baseline)).toFixed(1), "dB");
}

// ---------------------------------------------------------------- the mute
await page.evaluate(() => window.__nightfall.audio.setMuted(true));
await sleep(300);
await capture("mute-on", async () => {
  await page.evaluate(() => {
    window.__nightfall.soundscape.playCue("attack");
    void window.__nightfall.voice.play("bark-hurt-1");
  });
}, 2);
await page.evaluate(() => window.__nightfall.audio.setMuted(false));
await sleep(400);
await capture("mute-off", async () => {
  await page.evaluate(() => window.__nightfall.soundscape.playCue("attack"));
}, 2);

}
// ---------------------------------------------------------------- report
const meterPath = group === "all" ? `${OUT}/meter.json` : `${OUT}/meter-${group}.json`;
fs.writeFileSync(meterPath, JSON.stringify(results, null, 2));
await browser.close();
console.log("done", Object.keys(results).length, "captures");
