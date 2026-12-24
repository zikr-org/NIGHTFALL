/** What is actually drawn at the top-centre pixel, and with what style. */
import puppeteer from "puppeteer-core";
import { launchGuarded } from "./lib/browser-guard.mjs";
const PORT = process.env.SHOT_PORT ?? 5173;
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox","--disable-setuid-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--autoplay-policy=no-user-gesture-required","--mute-audio"] });
const page = await browser.newPage();
await page.setViewport({ width: 480, height: 270, deviceScaleFactor: 1 });
await page.goto(`http://localhost:${PORT}/?probe=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 120000 });
await new Promise((r) => setTimeout(r, 9000));
const out = await page.evaluate(() => {
  const rows = [];
  for (const el of document.querySelectorAll("*")) {
    const own = Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(" ").trim();
    if (!own) continue;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (r.y > 95) continue;   // the top band only
    rows.push({ tag: el.tagName.toLowerCase(), id: el.id || null, cls: el.className && String(el.className).slice(0, 36),
      own: own.slice(0, 34), rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      display: cs.display, position: cs.position, fontSize: cs.fontSize, visibility: cs.visibility, opacity: cs.opacity,
      parent: el.parentElement ? (el.parentElement.id || el.parentElement.className || el.parentElement.tagName) : null });
  }
  return rows;
});
console.log(JSON.stringify(out));
await browser.close();
