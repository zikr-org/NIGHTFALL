import * as pc from "playcanvas";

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

// The survivor's body is meshopt compressed. A compressed model with no decoder registered
// does not degrade: it fails to load, and the procedural body quietly takes its place. The
// decoder is the meshoptimizer module served from public/wasm, it carries its own wasm, and
// the URL is imported the first time a compressed file loads - so this call has to happen
// before the first model load, which is why it is here and not in the level.
pc.meshoptInitialize({ url: "/wasm/meshopt_decoder.module.js" });

/**
 * THE CANVAS DRAWS SYNCHRONOUSLY. `document.fonts.check()` reports whether a face is loaded at the
 * moment you ask; it does not make `fillText` wait. Every sign plate is painted on a canvas during
 * the level build, so without this await the first plate can be drawn before the Arabic webfont has
 * arrived - the one remaining path to a tofu sign, and a race that would show on a slow phone and
 * never on a fast one. The face is self-hosted (public/fonts, @font-face in styles.css) and the HUD
 * has already been using it, so this resolves in milliseconds. If it cannot load, the game still
 * starts and the signage pass says so out loud rather than drawing marks on a wall.
 */
async function boot(): Promise<void> {
  // THE GATE IS RACED, BECAUSE A GATE THAT CANNOT BE RELEASED IS A HANG.
  //
  // The await is here for a real reason - a text metric measured before the face arrives is measured
  // in the fallback and the plate is laid out for a face that is not there. But document.fonts.load
  // returns a promise that need never settle: a face that is blocked, corrupt, or simply never
  // requested on a device where the font pipeline stalls leaves it pending for ever, and the game
  // then sits on the loading screen. That is the worst failure this build could ship, on the one
  // thing the owner has already complained about.
  //
  // Three seconds is generous for a bundled face and short enough that a failure costs nothing
  // visible: past it, the game starts and the signage pass says the face is missing.
  try {
    if (document.fonts?.load) {
      await Promise.race([
        document.fonts.load('bold 64px "Nightfall Arabic"'),
        new Promise<void>((resolve) => { setTimeout(resolve, 3000); })
      ]);
    }
  } catch (error) {
    console.warn("NIGHTFALL: the Arabic face did not preload; sign plates may draw with a fallback.", error);
  }
  try {
    const game = createGame(canvas!);
    status!.textContent = "اللعبة جاهزة — دوس عشان تتحكم";
    window.addEventListener("beforeunload", () => game.destroy(), { once: true });
  } catch (error) {
    console.error(error);
    if (status) status.textContent = "اللعبة مشتغلتش — شوف الكونسول";
  }
}

void boot();