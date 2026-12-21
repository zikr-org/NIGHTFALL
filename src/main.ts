import { createGame } from "./game/Game";
import "./styles.css";

// Inside the packaged app (Capacitor) the whole build already sits on the device, so a
// service worker buys nothing, and on iOS the capacitor:// scheme cannot register one.
// It stays for the browser and the home-screen PWA.
const nativeShell =
  (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.() === true ||
  window.location.protocol === "capacitor:";

if (import.meta.env.PROD && !nativeShell && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").catch((error: unknown) => {
      console.warn("NIGHTFALL: offline support could not be enabled.", error);
    });
  }, { once: true });
}

const canvas = document.querySelector<HTMLCanvasElement>("#application-canvas");
const status = document.querySelector<HTMLElement>("#status");

if (!canvas) {
  throw new Error("NIGHTFALL: game canvas was not found.");
}

try {
  const game = createGame(canvas);
  status!.textContent = "اللعبة جاهزة — دوس عشان تتحكم";
  window.addEventListener("beforeunload", () => game.destroy(), { once: true });
} catch (error) {
  console.error(error);
  if (status) status.textContent = "اللعبة مشتغلتش — شوف الكونسول";
}