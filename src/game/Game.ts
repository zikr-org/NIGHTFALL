import * as pc from "playcanvas";
import { GAME_CONFIG } from "./config";
import { createGrayboxLevel } from "./scenes/GrayboxLevel";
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

  app.on("update", (dt: number) => {
    controller.update(dt);
    followCamera.update(dt);
  });

  app.start();

  if (import.meta.env.DEV) {
    Object.assign(window, { __nightfall: { app, player, camera, followCamera, colliders: level.colliders } });
  }

  return {
    destroy() {
      app.destroy();
    }
  };
}
