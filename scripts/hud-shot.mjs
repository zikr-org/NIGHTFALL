import puppeteer from "puppeteer-core";
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
await page.setViewport({ width: 844, height: 390, deviceScaleFactor: 2 });
await page.goto("http://127.0.0.1:5173/", { waitUntil: "networkidle2", timeout: 90000 });
await page.waitForFunction("window.__nightfall", { timeout: 60000 });
await new Promise(r => setTimeout(r, 2500));
await page.screenshot({ path: "/downloads/audio-check/hud-844x390-closed.png" });
await page.evaluate(() => { const p = document.querySelector("#inventory-panel"); if (p) p.hidden = false; });
await new Promise(r => setTimeout(r, 400));
await page.screenshot({ path: "/downloads/audio-check/hud-844x390-panel.png" });
const boxes = await page.evaluate(() => {
  const ids = ["audio-action","settings-action","audio-status","voice-status","threat-chip","vitals","hud-controls"];
  const out = {};
  for (const id of ids) { const el = document.getElementById(id); if (el) { const r = el.getBoundingClientRect(); out[id] = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; } }
  return out;
});
console.log(JSON.stringify(boxes, null, 1));
await browser.close();
