import * as pc from "playcanvas";
import { GAME_CONFIG } from "./config";
import { createGrayboxLevel } from "./scenes/GrayboxLevel";
import { FlashlightSystem } from "./systems/FlashlightSystem";
import { InteractionSystem } from "./systems/InteractionSystem";
import { PlayerController } from "./systems/PlayerController";
import { ThirdPersonCamera } from "./systems/ThirdPersonCamera";

export interface NightfallGame {
  destroy(): void;
}

export function createGame(canvas: HTMLCanvasElement): NightfallGame {
  const isMobile = matchMedia("(pointer: coarse)").matches;
  const app = new pc.Application(canvas, {
    graphicsDeviceOptions: {
      antialias: !isMobile,
      powerPreference: "high-performance",
      deviceTypes: ["webgl2"]
    },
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
  const progress = { hasUtilityKey: false, batteriesCollected: 0 };

  const objectiveElement = document.querySelector<HTMLElement>("#objective");
  const inventoryElement = document.querySelector<HTMLElement>("#inventory-status");

  const refreshProgressHud = (): void => {
    if (objectiveElement) {
      if (progress.hasUtilityKey) {
        objectiveElement.textContent = "OBJECTIVE: UTILITY KEY ACQUIRED — EXPLORE THE WARD";
      } else if (flashlight.hasFlashlight) {
        objectiveElement.textContent = "OBJECTIVE: SEARCH THE NURSES' STATION FOR THE KEY";
      } else {
        objectiveElement.textContent = "OBJECTIVE: FIND THE FLASHLIGHT";
      }
    }

    if (inventoryElement) {
      const keyState = progress.hasUtilityKey ? "UTILITY KEY: FOUND" : "UTILITY KEY: —";
      const lightState = flashlight.hasFlashlight ? "FLASHLIGHT: CARRIED" : "FLASHLIGHT: —";
      inventoryElement.textContent = `INVENTORY: ${lightState}  ·  ${keyState}  ·  BATTERIES: ${progress.batteriesCollected}`;
    }
  };

  const interactions = new InteractionSystem(app, camera, player, level.pickups, (pickup) => {
    switch (pickup.id) {
      case "flashlight":
        flashlight.acquire();
        break;
      case "utility-key":
        progress.hasUtilityKey = true;
        break;
      case "battery":
        progress.batteriesCollected += 1;
        flashlight.addCharge(32);
        break;
    }
    refreshProgressHud();
  });

  refreshProgressHud();

  app.on("update", (dt: number) => {
    controller.update(dt);
    followCamera.update(dt);
    flashlight.update(dt);
    interactions.update();
  });

  app.start();

  if (import.meta.env.DEV) {
    Object.assign(window, {
      __nightfall: {
        app,
        player,
        camera,
        followCamera,
        flashlight,
        interactions,
        colliders: level.colliders,
        pickups: level.pickups,
        progress
      }
    });
  }

  return {
    destroy() {
      interactions.destroy();
      flashlight.destroy();
      app.destroy();
    }
  };
}
