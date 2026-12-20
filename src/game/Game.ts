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
import { CheckpointSystem } from "./systems/CheckpointSystem";
import { InventorySystem } from "./systems/InventorySystem";
import { ObjectiveSystem } from "./systems/ObjectiveSystem";
import { SoundscapeSystem } from "./systems/SoundscapeSystem";
import { HorrorAtmosphereSystem } from "./systems/HorrorAtmosphereSystem";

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
  const soundscape = new SoundscapeSystem();
  const atmosphere = new HorrorAtmosphereSystem(level.horrorLight);
  const player = level.player;
  const camera = level.camera;
  const followCamera = new ThirdPersonCamera(app, camera, player, level.colliders);
  const controller = new PlayerController(app, player, () => followCamera.getYaw(), level.colliders);
  const flashlight = new FlashlightSystem(app, camera);
  const health = new PlayerHealthSystem();
  const progress = { hasUtilityKey: false, batteriesCollected: 0 };

  const objectives = new ObjectiveSystem();
  const inventorySummary = document.querySelector<HTMLElement>("#inventory-status");
  const puzzleHint = document.querySelector<HTMLElement>("#puzzle-hint");
  let inventory: InventorySystem | null = null;
  let checkpoints: CheckpointSystem | null = null;
  let securityPuzzle: SecurityPuzzleSystem | null = null;
  let hiding: HidingSystem | null = null;
  let defense: DefenseSystem | null = null;
  let interactions: InteractionSystem | null = null;
  let escaped = false;

  const refreshProgressHud = (): void => {
    objectives.update({
      flashlightFound: flashlight.hasFlashlight,
      utilityKeyFound: progress.hasUtilityKey,
      powerRestored: securityPuzzle?.powerRestored ?? false,
      gateOpen: securityPuzzle?.doorOpen ?? false,
      escaped
    });

    if (inventorySummary) {
      const lightState = flashlight.hasFlashlight ? "FLASHLIGHT: CARRIED" : "FLASHLIGHT: —";
      const keyState = progress.hasUtilityKey ? "UTILITY KEY: FOUND" : "UTILITY KEY: —";
      inventorySummary.textContent = "INVENTORY: " + lightState + "  ·  " + keyState +
        "  ·  BATTERIES: " + progress.batteriesCollected + "  ·  FLASH BURSTS: " + (defense?.charges ?? 0);
    }
    if (puzzleHint) {
      puzzleHint.hidden = !progress.hasUtilityKey || Boolean(securityPuzzle?.powerRestored);
    }
    inventory?.refresh();
  };

  const stalkerAI = new StalkerAISystem(
    player,
    level.stalker,
    level.colliders,
    (damage) => {
      if (health.takeDamage(damage)) {
        soundscape.playCue("damage");
        atmosphere.triggerFlicker(0.75);
        refreshProgressHud();
      }
    },
    (event) => {
      soundscape.playCue(event);
      if (event === "chase" || event === "stunned" || event === "attack-windup" || event === "attack") {
        atmosphere.triggerFlicker(event === "attack" ? 0.45 : 1.1);
      }
    }
  );
  defense = new DefenseSystem(app, () => stalkerAI.stunFrom(player.getPosition()));

  securityPuzzle = new SecurityPuzzleSystem(
    level.securityDoor,
    level.securityDoorCollider,
    level.colliders,
    level.switches,
    () => {
      soundscape.playCue("gate");
      atmosphere.triggerFlicker(1.6);
      stalkerAI.start();
    },
    refreshProgressHud
  );
  hiding = new HidingSystem(app, player, flashlight, refreshProgressHud);

  interactions = new InteractionSystem(app, camera, player, level.pickups, (target) => {
    if (target.kind === "interactive") {
      if (target.id === "hide-wardrobe" || target.id === "hide-under-bed") {
        hiding?.toggle(target);
      } else if (
        target.id === "checkpoint-start" ||
        target.id === "checkpoint-security" ||
        target.id === "checkpoint-service"
      ) {
        const saved = checkpoints?.save(target.id, {
          health: health.currentHealth,
          hasUtilityKey: progress.hasUtilityKey,
          batteriesCollected: progress.batteriesCollected,
          flashlightOwned: flashlight.hasFlashlight,
          flashlightCharge: flashlight.batteryPercent,
          flashCharges: defense?.charges ?? 0,
          collectedPickupIds: interactions?.getCollectedPickupIds() ?? [],
          powerRestored: securityPuzzle?.powerRestored ?? false,
          doorOpen: securityPuzzle?.doorOpen ?? false
        });
        if (!saved) {
          const warning = document.querySelector<HTMLElement>("#threat-warning");
          if (warning) {
            warning.hidden = false;
            warning.textContent = "CHECKPOINT SAVE FAILED — KEEP MOVING CAREFULLY";
          }
        }
      } else if (target.id === "hospital-exit") {
        if (securityPuzzle?.doorOpen) {
          escaped = true;
          soundscape.playCue("escape");
          refreshProgressHud();
        } else {
          const warning = document.querySelector<HTMLElement>("#threat-warning");
          if (warning) {
            warning.hidden = false;
            warning.textContent = "EXIT SEALED — OPEN THE SECURITY GATE FIRST";
          }
        }
      } else {
        securityPuzzle?.interact(target.id, progress.hasUtilityKey);
      }
      refreshProgressHud();
      return;
    }

    soundscape.playCue("pickup");
    switch (target.id) {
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
      case "flare":
        defense?.addCharges(2);
        break;
      case "medkit":
        health.heal(40);
        break;
      default:
        break;
    }
    refreshProgressHud();
  }, level.colliders);

  inventory = new InventorySystem(app, () => ({
    hasFlashlight: flashlight.hasFlashlight,
    flashlightCharge: flashlight.batteryPercent,
    hasUtilityKey: progress.hasUtilityKey,
    batteriesCollected: progress.batteriesCollected,
    flashCharges: defense?.charges ?? 0,
    health: health.currentHealth
  }));

  checkpoints = new CheckpointSystem(player);
  const savedRun = checkpoints.load();
  if (savedRun) {
    checkpoints.restorePlayer(savedRun);
    progress.hasUtilityKey = savedRun.hasUtilityKey;
    progress.batteriesCollected = savedRun.batteriesCollected;
    health.restoreHealth(savedRun.health);
    flashlight.restoreState(savedRun.flashlightOwned, savedRun.flashlightCharge);
    defense.restoreCharges(savedRun.flashCharges);
    interactions.restoreCollectedPickupIds(savedRun.collectedPickupIds);
    securityPuzzle.restoreProgress(savedRun.powerRestored, savedRun.doorOpen);
  }

  refreshProgressHud();

  const newRunButton = document.querySelector<HTMLButtonElement>("#new-run");
  const handleNewRun = (): void => {
    checkpoints?.clear();
    window.location.reload();
  };
  newRunButton?.addEventListener("click", handleNewRun);

  app.on("update", (dt: number) => {
    inventory?.update();
    health.update(dt);
    const playerHidden = hiding?.isHidden ?? false;
    soundscape.update(dt, stalkerAI.currentState, playerHidden);
    atmosphere.update(dt, stalkerAI.currentState, playerHidden);

    if (!health.isDead && !objectives.isComplete) {
      if (!hiding?.isHidden) controller.update(dt);
      followCamera.update(dt);
      flashlight.update(dt);
      if (!hiding?.isHidden) interactions?.update();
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
      __nightfall: {
        app, player, camera, followCamera, flashlight, health, hiding, defense, interactions,
        securityPuzzle, stalkerAI, checkpoints, inventory, objectives, soundscape, atmosphere,
        colliders: level.colliders, pickups: level.pickups, progress
      }
    });
  }

  return {
    destroy() {
      newRunButton?.removeEventListener("click", handleNewRun);
      interactions?.destroy();
      inventory?.destroy();
      checkpoints?.destroy();
      objectives.destroy();
      soundscape.destroy();
      atmosphere.destroy();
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
