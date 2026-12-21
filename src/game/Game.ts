import * as pc from "playcanvas";
import { GAME_CONFIG } from "./config";
import { createGrayboxLevel } from "./scenes/GrayboxLevel";
import { FlashlightSystem } from "./systems/FlashlightSystem";
import { HidingSystem } from "./systems/HidingSystem";
import { InteractionSystem } from "./systems/InteractionSystem";
import { PlayerController } from "./systems/PlayerController";
import { PlayerHealthSystem } from "./systems/PlayerHealthSystem";
import { SecurityPuzzleSystem } from "./systems/SecurityPuzzleSystem";
import { StalkerAISystem, type StalkerState } from "./systems/StalkerAISystem";
import { DhikrSystem } from "./systems/DhikrSystem";
import { ThirdPersonCamera } from "./systems/ThirdPersonCamera";
import { DefenseSystem } from "./systems/DefenseSystem";
import { CheckpointSystem } from "./systems/CheckpointSystem";
import { InventorySystem } from "./systems/InventorySystem";
import { ObjectiveSystem } from "./systems/ObjectiveSystem";
import { SoundscapeSystem } from "./systems/SoundscapeSystem";
import { HorrorAtmosphereSystem } from "./systems/HorrorAtmosphereSystem";
import { AccessibilitySettingsSystem } from "./systems/AccessibilitySettingsSystem";
import { HudSystem } from "./systems/HudSystem";
import { PerformanceMonitorSystem } from "./systems/PerformanceMonitorSystem";
import { CharacterRigSystem } from "./systems/CharacterRigSystem";



import { TouchControls } from "./systems/TouchControls";
import type { MonsterDirector } from "./systems/MonsterDirector";
import type { MonsterModelSystem, MonsterMotion } from "./systems/MonsterModelSystem";




/** The AI antagonist's states, mapped onto the generated model's clips. */
const STALKER_MOTION: Record<StalkerState, MonsterMotion> = {
  dormant: "idle",
  patrol: "move",
  investigate: "search",
  chase: "hunt",
  search: "search",
  stunned: "stun"
};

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
  // Heavy visual dressing and roaming-creature systems are deferred until after the
  // first frame. The graybox scene and procedural character bodies remain valid fallbacks.
  let lighting: { destroy(): void } | null = null;
  let monsters: MonsterDirector | null = null;
  let stalkerModel: MonsterModelSystem | null = null;
  let destroyed = false;
  let debugHandle: Record<string, unknown> | null = null;
  const soundscape = new SoundscapeSystem();
  const atmosphere = new HorrorAtmosphereSystem(level.horrorLight);
  const accessibility = new AccessibilitySettingsSystem();
  const hud = new HudSystem();
  const performance = new PerformanceMonitorSystem();
  const player = level.player;
  const camera = level.camera;
  const characterRigs = new CharacterRigSystem(level.playerRig);
  const touch = new TouchControls();
  const followCamera = new ThirdPersonCamera(app, camera, player, level.colliders, touch);
  const controller = new PlayerController(app, player, () => followCamera.getYaw(), level.colliders, touch);
  const flashlight = new FlashlightSystem(app, camera);
  const health = new PlayerHealthSystem();
  const dhikr = new DhikrSystem({
    startVoice: (line) => soundscape.startVoice(line),
    stopVoice: (fadeSeconds) => soundscape.stopVoice(fadeSeconds)
  });
  let voiceStarted = false;
  let previousStalkerState: StalkerState = "dormant";
  // Overlay the authored attack clip during the AI's wind-up and impact.
  let stalkerActionOverride: "attack" | null = null;
  let stalkerActionRemaining = 0;
  let wasHidden = false;
  const progress = { hasUtilityKey: false, batteriesCollected: 0, hasGeneratorFuse: false, substationOnline: false };

  const objectives = new ObjectiveSystem();
  const inventorySummary = document.querySelector<HTMLElement>("#inventory-status");
  const puzzleHint = document.querySelector<HTMLElement>("#puzzle-hint");
  const undercroftStatus = document.querySelector<HTMLElement>("#undercroft-status");
  let inventory: InventorySystem | null = null;
  let checkpoints: CheckpointSystem | null = null;
  let securityPuzzle: SecurityPuzzleSystem | null = null;
  let hiding: HidingSystem | null = null;
  let defense: DefenseSystem | null = null;
  let interactions: InteractionSystem | null = null;
  let escaped = false;

  const storyPanel = document.querySelector<HTMLElement>("#story-note");
  const storyTitle = document.querySelector<HTMLElement>("#story-note-title");
  const storyBody = document.querySelector<HTMLElement>("#story-note-body");
  const closeStoryButton = document.querySelector<HTMLButtonElement>("#story-note-close");
  const closeStory = (): void => { if (storyPanel) storyPanel.hidden = true; };
  const showStoryNote = (title: string, body: string): void => {
    if (storyTitle) storyTitle.textContent = title;
    if (storyBody) storyBody.textContent = body;
    if (storyPanel) storyPanel.hidden = false;
  };
  closeStoryButton?.addEventListener("click", closeStory);

  const refreshProgressHud = (): void => {
    objectives.update({
      flashlightFound: flashlight.hasFlashlight,
      utilityKeyFound: progress.hasUtilityKey,
      powerRestored: securityPuzzle?.powerRestored ?? false,
      gateOpen: securityPuzzle?.doorOpen ?? false,
      generatorFuseFound: progress.hasGeneratorFuse,
      substationOnline: progress.substationOnline,
      escaped
    });

    if (inventorySummary) {
      const lightState = flashlight.hasFlashlight ? "الكشاف: معاك" : "الكشاف: —";
      const keyState = progress.hasUtilityKey ? "مفتاح الخدمة: لقيته" : "مفتاح الخدمة: —";
      const fuseState = progress.hasGeneratorFuse ? "فيوز المحطة: لقيته" : "فيوز المحطة: —";
      inventorySummary.textContent = "معاك: " + lightState + "  ·  " + keyState +
        "  ·  " + fuseState + "  ·  BATTERIES: " + progress.batteriesCollected + "  ·  FLASH BURSTS: " + (defense?.charges ?? 0);
    }
    if (puzzleHint) {
      puzzleHint.hidden = !progress.hasUtilityKey || Boolean(securityPuzzle?.powerRestored);
    }
    if (undercroftStatus) {
      undercroftStatus.textContent = progress.substationOnline ? "المحطة: شغالة" : progress.hasGeneratorFuse ? "المحطة: الفيوز جاهز" : "المحطة: مقفولة";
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
        dhikr.notify("hurt");
        refreshProgressHud();
      }
    },
    (event) => {
      soundscape.playCue(event);
      if (event === "attack-windup") {
        stalkerActionOverride = "attack";
        stalkerActionRemaining = 0.92;
      } else if (event === "chase" || event === "investigate" || event === "search" || event === "stunned") {
        stalkerActionOverride = null;
        stalkerActionRemaining = 0;
      }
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
      dhikr.notify("first-sighting");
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
        target.id === "checkpoint-service" ||
        target.id === "checkpoint-undercroft"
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
          doorOpen: securityPuzzle?.doorOpen ?? false,
          hasGeneratorFuse: progress.hasGeneratorFuse,
          substationOnline: progress.substationOnline
        });
        if (!saved) {
          const warning = document.querySelector<HTMLElement>("#threat-warning");
          if (warning) {
            warning.hidden = false;
            warning.textContent = "الحفظ فشل — كمّل بحرص";
          }
        }
      } else if (target.id === "generator-console") {
        if (!securityPuzzle?.doorOpen) {
          const warning = document.querySelector<HTMLElement>("#threat-warning");
          if (warning) { warning.hidden = false; warning.textContent = "المحطة مقفولة — افتح بوابة الأمن الأول"; }
        } else if (!progress.hasGeneratorFuse) {
          const warning = document.querySelector<HTMLElement>("#threat-warning");
          if (warning) { warning.hidden = false; warning.textContent = "الفيوز مش موجود — دوّر في غرفة المولّد"; }
        } else {
          progress.substationOnline = true;
          soundscape.playCue("gate");
          atmosphere.triggerFlicker(1.8);
          const warning = document.querySelector<HTMLElement>("#threat-warning");
          if (warning) { warning.hidden = false; warning.textContent = "المحطة شغالة — باب الطوارئ بقى شغال"; }
        }
      } else if (target.id === "hospital-exit") {
        if (progress.substationOnline) {
          escaped = true;
          soundscape.playCue("escape");
          refreshProgressHud();
        } else {
          const warning = document.querySelector<HTMLElement>("#threat-warning");
          if (warning) {
            warning.hidden = false;
            warning.textContent = "الباب مقفول — رجّع كهربا المحطة الأول";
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
        dhikr.notify("found");
        break;
      case "utility-key":
        progress.hasUtilityKey = true;
        dhikr.notify("found");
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
      case "generator-fuse":
        progress.hasGeneratorFuse = true;
        dhikr.notify("found");
        break;
      case "patient-note":
        showStoryNote("ورقة مريض // عنبر C", "نقّلوا مرضى الليل تحت بعد ما النور بدأ يرد علينا. الطاقم بيقول مشكلة في الأسلاك. أنا سامع المولّد بيقف كل ما حد يتكلم.");
        break;
      case "incident-report":
        showStoryNote("تقرير حادثة // المحطة", "انقطاع الكهربا مش من العاصفة. القاطع الرئيسي اتفتح بقصد من الجراج اللي تحت. دخول الطاقم ممنوع لحد ما شبكة الطوارئ ترجع.");
        break;
      case "night-shift-log":
        showStoryNote("سجل الوردية الليلية // محطة التمريض", "03:14 — نداء الغرفة C-12 اشتغل لوحده. الغرفة فاضية من ساعة ما نقلوا سريرها لتحت. فصلت النداء من اللوحة، لكنه رجع بعد دقايق. مع النداء التالت، المولد وقف تاني.\n\nملاحظة بخط اليد: محدش يفتح باب الخدمة قبل ما الأمن يرجع.");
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
    progress.hasGeneratorFuse = savedRun.hasGeneratorFuse ?? false;
    progress.substationOnline = savedRun.substationOnline ?? false;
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

  const updateGame = (dt: number): void => {
    hud.update();
    inventory?.update();
    health.update(dt);
    const playerHidden = hiding?.isHidden ?? false;
    const stalkerState = stalkerAI.currentState;
    const stalkerDistance = player.getPosition().distance(level.stalker.getPosition());

    // His voice is not an input: it starts once audio is live and then follows his state.
    if (!voiceStarted && soundscape.isReady) {
      voiceStarted = true;
      dhikr.notify("start");
    }
    if (playerHidden && !wasHidden) dhikr.notify("hiding");
    wasHidden = playerHidden;
    if (!health.isDead && health.currentHealth <= 35) dhikr.notify("low-health");

    dhikr.update(dt, {
      stalkerState,
      stalkerDistance,
      hidden: playerHidden,
      health: health.currentHealth,
      canAct: !health.isDead && !objectives.isComplete
    });
    if (previousStalkerState === "chase" && stalkerState !== "chase") dhikr.notify("safe");
    previousStalkerState = stalkerState;

    const breath = {
      stamina: controller.stamina,
      exhausted: controller.isExhausted,
      stumbling: controller.isStumbling,
      warning: controller.breathWarning
    };
    soundscape.update(dt, stalkerState, playerHidden, controller.isRunning, dhikr.fearLevel, breath);
    performance.update(dt);
    atmosphere.update(dt, stalkerState, playerHidden, dhikr.fearLevel, breath);

    if (!health.isDead && !objectives.isComplete) {
      if (!hiding?.isHidden) controller.update(dt);
      else controller.halt();
      followCamera.update(dt, controller.sprintAmount);
      flashlight.update(dt);
      if (!hiding?.isHidden) interactions?.update();
      hiding?.update();
      defense?.update(dt, hiding?.isHidden ?? false);
      securityPuzzle?.update(dt);
      stalkerAI.update(dt, {
        playerHidden: hiding?.isHidden ?? false,
        playerRunning: controller.isRunning,
        flashlightOn: flashlight.isOn,
        playerNoise: dhikr.noiseFactor
      });
      characterRigs.update(dt, controller.isMoving, controller.isRunning);
      if (stalkerActionRemaining > 0) {
        stalkerActionRemaining = Math.max(0, stalkerActionRemaining - dt);
        if (stalkerAI.currentState !== "chase" || stalkerActionRemaining <= 0) {
          stalkerActionOverride = null;
          stalkerActionRemaining = 0;
        }
      }
      stalkerModel?.setMotion(
        "stalker",
        stalkerActionOverride ?? STALKER_MOTION[stalkerAI.currentState]
      );
      // Keep the separately mounted Stalker model grounded during its own animated clips.
      stalkerModel?.update(dt);
      monsters?.update(dt, {
        playerHidden: hiding?.isHidden ?? false,
        playerRunning: controller.isRunning,
        flashlightOn: flashlight.isOn
      });
    }
  };
  app.on("update", updateGame);
  app.start();

  if (import.meta.env.DEV) {
    debugHandle = {
      app, player, camera, followCamera, controller, touch, flashlight, health, hiding, defense, interactions,
      securityPuzzle, stalkerAI, checkpoints, inventory, objectives, soundscape, atmosphere, accessibility, performance,
      characterRigs, playerRig: level.playerRig, stalkerModel, dhikr, hud, monsters,
      colliders: level.colliders, pickups: level.pickups, progress,
      /** Dev-only: advance the simulation without waiting on the software renderer. */
      step: (dt = 1 / 60, steps = 1) => { for (let i = 0; i < steps; i += 1) updateGame(dt); }
    };
    Object.assign(window, { __nightfall: debugHandle });
  }

  const loadHospitalEnhancements = async (): Promise<void> => {
    const [dressingModule, lightingModule, lookModule] = await Promise.all([
      import("./HospitalDressing"),
      import("./HospitalLighting"),
      import("./HospitalLook")
    ]);
    if (destroyed) return;
    dressingModule.dressHospital(app, level);
    lighting = lightingModule.lightHospital(app);
    const textures = await lookModule.loadHospitalTextures(app);
    if (destroyed) return;
    if (textures) lookModule.applyHospitalLook(app, level, textures);
  };

  const loadCreatureEnhancements = async (): Promise<void> => {
    const [directorModule, modelModule, rosterModule] = await Promise.all([
      import("./systems/MonsterDirector"),
      import("./systems/MonsterModelSystem"),
      import("./systems/MonsterRoster")
    ]);
    if (destroyed) return;

    // There is one Stalker: the primary AI drives its existing scene entity. The generated
    // model is mounted as an enhancement; the procedural body remains available as fallback.
    stalkerModel = new modelModule.MonsterModelSystem(app, [rosterModule.STALKER]);
    stalkerModel.mount(rosterModule.STALKER, level.stalker, -0.95);
    monsters = new directorModule.MonsterDirector(app, player, camera, level.colliders);

    if (debugHandle) {
      debugHandle.stalkerModel = stalkerModel;
      debugHandle.monsters = monsters;
    }
  };

  void loadHospitalEnhancements().catch((error: unknown) => {
    console.warn("NIGHTFALL: hospital visual enhancements failed; flat materials remain active.", error);
  });
  void loadCreatureEnhancements().catch((error: unknown) => {
    console.warn("NIGHTFALL: creature enhancements failed; the primary procedural Stalker remains active.", error);
  });

  return {
    destroy() {
      destroyed = true;
      newRunButton?.removeEventListener("click", handleNewRun);
      closeStoryButton?.removeEventListener("click", closeStory);
      interactions?.destroy();
      touch.destroy();
      lighting?.destroy();
      inventory?.destroy();
      checkpoints?.destroy();
      objectives.destroy();
      accessibility.destroy();
      hud.destroy();
      performance.destroy();
      dhikr.destroy();
      soundscape.destroy();
      atmosphere.destroy();
      hiding?.destroy();
      defense?.destroy();
      flashlight.destroy();
      health.destroy();
      securityPuzzle?.destroy();
      stalkerAI.destroy();
      stalkerModel?.destroy();
      monsters?.destroy();
      app.destroy();
    }
  };
}
