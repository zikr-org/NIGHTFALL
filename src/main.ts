import { createGame } from "./game/Game";
import "./styles.css";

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