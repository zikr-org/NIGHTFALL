import * as pc from "playcanvas";
import { GAME_CONFIG } from "./config";
import { createGrayboxLevel } from "./scenes/GrayboxLevel";
import { FlashlightSystem } from "./systems/FlashlightSystem";
import { HidingSystem } from "./systems/HidingSystem";
import { InteractionSystem } from "./systems/InteractionSystem";
import { PlayerController } from "./systems/PlayerController";
import { PlayerHealthSystem } from "./systems/PlayerHealthSystem";
import { SecurityPuzzleSystem } from "./systems/SecurityPuzzleSystem";
import { StalkerAISystem } from "./systems/StalkerAISystem";
import { ThirdPersonCamera } from "./systems/ThirdPersonCamera";
import { DefenseSystem } from "./systems/DefenseSystem";

export interface NightfallGame { destroy(): void; }

export function createGame(canvas: HTMLCanvasElement): NightfallGame {
  const isMobile = matchMedia("(pointer: coarse)").matches;
  const app = new pc.Application(canvas, {
    graphicsDeviceOptions: { antialias: !isMobile, powerPreference: "high-performance", deviceTypes: ["webgl2"] },
    mouse: new pc.Mouse(canvas),
    keyboard: new pc.Keyboard(window)
  });
  app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
  app.setCanvasResolution(pc.RESOLUTION_AUTO);
  app.scene.ambientLight = new pc.Color(0.18, 0.2, 0.24);
  app.scene.fog.type = pc.FOG_LINEAR;
  app.scene.fog.color = new pc.Color(0.018, 0.025, 0.035);
  app.scene.fog.start = GAME_CONFIG.fogStart;
  app.scene.fog.end = GAME_CONFIG.fogEnd;

  const level = createGrayboxLevel(app);
  const player = level.player;
  const camera = level.camera;
  const followCamera = new ThirdPersonCamera(app, camera, player, level.colliders);
  const controller = new PlayerController(app, player, () => followCamera.getYaw(), level.colliders);
  const flashlight = new FlashlightSystem(app, camera);
  const health = new PlayerHealthSystem();
  const progress = { hasUtilityKey: false, batteriesCollected: 0 };
  const objectiveElement = document.querySelector<HTMLElement>("#objective");
  const inventoryElement = document.querySelector<HTMLElement>("#inventory-status");
  const puzzleHintElement = document.querySelector<HTMLElement>("#puzzle-hint");

  let securityPuzzle: SecurityPuzzleSystem | null = null;
  let hiding: HidingSystem | null = null;
  let defense: DefenseSystem | null = null;

  const refreshProgressHud = (): void => {
    if (objectiveElement) {
      if (health.isDead) objectiveElement.textContent = "OBJECTIVE: YOU DID NOT SURVIVE";
      else if (hiding?.isHidden) objectiveElement.textContent = "OBJECTIVE: STAY QUIET UNTIL THE STALKER LEAVES";
      else if (securityPuzzle?.doorOpen) objectiveElement.textContent = "OBJECTIVE: ESCAPE THE STALKER — USE COVER";
      else if (securityPuzzle?.powerRestored) objectiveElement.textContent = "OBJECTIVE: OPEN THE SECURITY GATE";
      else if (progress.hasUtilityKey) objectiveElement.textContent = "OBJECTIVE: RESTORE POWER AT THE SECURITY PANEL";
      else if (flashlight.hasFlashlight) objectiveElement.textContent = "OBJECTIVE: SEARCH THE NURSES' STATION FOR THE KEY";
      else objectiveElement.textContent = "OBJECTIVE: FIND THE FLASHLIGHT";
    }
    if (inventoryElement) {
      const keyState = progress.hasUtilityKey ? "UTILITY KEY: FOUND" : "UTILITY KEY: —";
      const lightState = flashlight.hasFlashlight ? "FLASHLIGHT: CARRIED" : "FLASHLIGHT: —";
      inventoryElement.textContent = "INVENTORY: " + lightState + "  ·  " + keyState +
        "  ·  BATTERIES: " + progress.batteriesCollected + "  ·  FLASH BURSTS: " + (defense?.charges ?? 0);
    }
    if (puzzleHintElement) puzzleHintElement.hidden = !progress.hasUtilityKey || Boolean(securityPuzzle?.powerRestored);
  };

  const stalkerAI = new StalkerAISystem(player, level.stalker, level.colliders, (damage) => {
    if (health.takeDamage(damage)) refreshProgressHud();
  });
  defense = new DefenseSystem(app, () => stalkerAI.stunFrom(player.getPosition()));
  securityPuzzle = new SecurityPuzzleSystem(
    level.securityDoor, level.securityDoorCollider, level.colliders, level.switches,
    () => stalkerAI.start(), refreshProgressHud
  );
  hiding = new HidingSystem(app, player, flashlight, refreshProgressHud);

  const interactions = new InteractionSystem(app, camera, player, level.pickups, (target) => {
    if (target.kind === "interactive") {
      if (target.id === "hide-wardrobe" || target.id === "hide-under-bed") hiding?.toggle(target);
      else securityPuzzle?.interact(target.id, progress.hasUtilityKey);
      refreshProgressHud();
      return;
    }
    switch (target.id) {
      case "flashlight": flashlight.acquire(); break;
      case "utility-key": progress.hasUtilityKey = true; break;
      case "battery": progress.batteriesCollected += 1; flashlight.addCharge(32); break;
      case "flare": defense?.addCharges(2); break;
      case "medkit": health.heal(40); break;
      default: break;
    }
    refreshProgressHud();
  }, level.colliders);

  refreshProgressHud();
  app.on("update", (dt: number) => {
    health.update(dt);
    if (!health.isDead) {
      if (!hiding?.isHidden) controller.update(dt);
      followCamera.update(dt);
      flashlight.update(dt);
      if (!hiding?.isHidden) interactions.update();
      hiding?.update();
      defense?.update(dt, hiding?.isHidden ?? false);
      securityPuzzle?.update(dt);
      stalkerAI.update(dt, {
        playerHidden: hiding?.isHidden ?? false,
        playerRunning: controller.isRunning,
        flashlightOn: flashlight.isOn
      });
    }
  });
  app.start();

  if (import.meta.env.DEV) {
    Object.assign(window, {
      __nightfall: { app, player, camera, followCamera, flashlight, health, hiding, defense, interactions,
        securityPuzzle, stalkerAI, colliders: level.colliders, pickups: level.pickups, progress }
    });
  }
  return {
    destroy() {
      interactions.destroy();
      hiding?.destroy();
      defense?.destroy();
      flashlight.destroy();
      health.destroy();
      securityPuzzle?.destroy();
      stalkerAI.destroy();
      app.destroy();
    }
  };
}
