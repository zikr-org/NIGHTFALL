import puppeteer from "puppeteer-core";
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
await page.setViewport({ width: 844, height: 390 });
await page.goto("http://127.0.0.1:5173/", { waitUntil: "networkidle2", timeout: 90000 });
await page.waitForFunction("window.__nightfall && window.__nightfall.audio", { timeout: 90000 });
await page.mouse.click(420, 200);
await page.evaluate(async () => { await window.__nightfall.audio.unlock(); });
await page.waitForFunction("window.__nightfall.audio.isReady", { timeout: 20000 });
await new Promise(r => setTimeout(r, 2500));
await page.evaluate(() => {
  const v = window.__nightfall.voice;
  window.__played = [];
  const original = v.play.bind(v);
  v.play = (id, options) => { window.__played.push(id); return original(id, options); };
  window.__nightfall.stalkerAI.start();
  window.__nightfall.player.setPosition(0, 0.9, -19);
});
const log = [];
for (let i = 0; i < 8; i += 1) {
  await new Promise(r => setTimeout(r, 500));
  log.push(await page.evaluate(() => ({
    t: Date.now(),
    state: window.__nightfall.stalkerAI.currentState,
    played: window.__played.slice()
  })));
}
console.log(JSON.stringify(log.map((l) => ({ state: l.state, played: l.played })), null, 1));
await browser.close();
