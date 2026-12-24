/** One plain frame of the boot screen: no pose, no overlay hiding. For the menu, not the level. */
import puppeteer from "puppeteer-core";
import { launchGuarded } from "./lib/browser-guard.mjs";
const PORT = process.env.SHOT_PORT ?? 5173;
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox","--disable-setuid-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--autoplay-policy=no-user-gesture-required","--mute-audio"] });
const page = await browser.newPage();
await page.setViewport({ width: Number(process.env.BOOT_W ?? 480), height: Number(process.env.BOOT_H ?? 270), deviceScaleFactor: 1, hasTouch: process.env.BOOT_TOUCH === '1', isMobile: process.env.BOOT_TOUCH === '1' });
await page.goto(`http://localhost:${PORT}/?boot=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 120000 });
await new Promise((r) => setTimeout(r, Number(process.env.BOOT_WAIT ?? 12000)));
await page.screenshot({ path: `/downloads/shots/${process.env.BOOT_NAME ?? "boot"}.png` });
await browser.close();
console.log("boot frame written");
