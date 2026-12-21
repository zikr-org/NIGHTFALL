// Record the live mix through the game's own audio graph, so levels are measured on what
// a player hears rather than on a recipe.
import puppeteer from "puppeteer-core";
import fs from "node:fs";

fs.mkdirSync("/downloads/audio/live", { recursive: true });
const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome", headless: "shell",
  args: ["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader",
         "--autoplay-policy=no-user-gesture-required","--window-size=1280,720","--mute-audio"],
  defaultViewport: { width: 1280, height: 720 }
});
const page = await browser.newPage();
const logs = [];
page.on("pageerror", (e) => logs.push(`[pageerror] ${e.message}`));
await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 60000 });
await new Promise((r) => setTimeout(r, 3000));

const result = await page.evaluate(async () => {
  const nf = window.__nightfall;
  const voices = nf.monsters.voices;
  const engine = voices && voices.engine;
  if (!engine) return { error: "no audio engine on the monsters voices" };
  await engine.unlock().catch(() => {});
  const ctx = engine.context;
  if (!ctx) return { error: "audio engine has no context after unlock" };
  await ctx.resume().catch(() => {});
  const master = engine.master || ctx.destination;
  const dest = ctx.createMediaStreamDestination();
  master.connect(dest);

  const record = async (seconds) => {
    const chunks = [];
    const rec = new MediaRecorder(dest.stream, { mimeType: "audio/webm;codecs=opus" });
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const stopped = new Promise((r) => { rec.onstop = r; });
    rec.start();
    await new Promise((r) => setTimeout(r, seconds * 1000));
    rec.stop();
    await stopped;
    const blob = new Blob(chunks, { type: "audio/webm" });
    const buffer = await blob.arrayBuffer();
    let binary = "";
    const bytes = new Uint8Array(buffer);
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    return btoa(binary);
  };

  const setState = (id, active) => {
    const entity = nf.monsters.entityFor(id);
    if (!entity) return;
    if (active) {
      const p = nf.player.getPosition();
      entity.setPosition(p.x + 2.5, 0, p.z + 2.5);
      nf.monsters.force(id, "hunt");
    } else {
      entity.setPosition(0, 0, -200);
      nf.monsters.force(id, "asleep");
    }
  };

  // 1. bed only: every creature parked far away
  for (const id of ["crawler", "presence", "nurse", "patient", "warden"]) setState(id, false);
  await new Promise((r) => setTimeout(r, 600));
  const bed = await record(6);

  // 2. warden alone, hunting, 3.5 m from the player
  for (const id of ["crawler", "presence", "nurse", "patient", "warden"]) setState(id, false);
  setState("warden", true);
  await new Promise((r) => setTimeout(r, 600));
  const warden = await record(6);

  // 3. crawler alone, same distance, for the comparison the mix note needs
  setState("warden", false);
  setState("crawler", true);
  await new Promise((r) => setTimeout(r, 600));
  const crawler = await record(6);

  return { bed, warden, crawler, sampleRate: ctx.sampleRate, state: ctx.state, muted: engine.isMuted };
});

if (result.error) {
  console.log("ERROR", result.error);
} else {
  fs.writeFileSync("/downloads/audio/live/bed.webm", Buffer.from(result.bed, "base64"));
  fs.writeFileSync("/downloads/audio/live/warden.webm", Buffer.from(result.warden, "base64"));
  fs.writeFileSync("/downloads/audio/live/crawler.webm", Buffer.from(result.crawler, "base64"));
  console.log("LIVE", JSON.stringify({ sampleRate: result.sampleRate, state: result.state, muted: result.muted }));
}
console.log(logs.join("\n"));
await browser.close();
