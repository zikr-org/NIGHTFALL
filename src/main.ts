import { createGame } from "./game/Game";
import "./styles.css";

if (import.meta.env.PROD && "serviceWorker" in navigator) {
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
  status!.textContent = "ENVIRONMENT READY — CLICK TO CAPTURE MOUSE";
  window.addEventListener("beforeunload", () => game.destroy(), { once: true });
} catch (error) {
  console.error(error);
  if (status) status.textContent = "FAILED TO INITIALIZE — CHECK CONSOLE";
}