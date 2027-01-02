import * as pc from "playcanvas";
import { GAME_CONFIG } from "./config";
import { CONTROL, UNDERCROFT_FLOOR_Y, createGrayboxLevel, levelFloorAt } from "./scenes/GrayboxLevel";
import { placeYassin } from "./systems/YassinSeat";
import { BlackoutSystem } from "./systems/BlackoutSystem";
import { FlashlightSystem } from "./systems/FlashlightSystem";
import { HidingSystem } from "./systems/HidingSystem";
import { InteractionSystem } from "./systems/InteractionSystem";
import { PlayerController } from "./systems/PlayerController";
import { atTimeScale } from "./systems/MovementModel";
import { PlayerHealthSystem } from "./systems/PlayerHealthSystem";
import { SecurityPuzzleSystem } from "./systems/SecurityPuzzleSystem";
import { StalkerAISystem, type StalkerState } from "./systems/StalkerAISystem";
import { raycastBoxes } from "./systems/Collision";
import { DhikrSystem } from "./systems/DhikrSystem";
import { DhikrController } from "./systems/DhikrController";
import { ThirdPersonCamera } from "./systems/ThirdPersonCamera";
import { DefenseSystem } from "./systems/DefenseSystem";
import { CheckpointSystem } from "./systems/CheckpointSystem";
import { InventorySystem } from "./systems/InventorySystem";
import { ChapterSystem } from "./systems/ChapterSystem";
import { C12Call } from "./systems/C12Call";
import { ENDING_LINE, ENDING_LINE_ALONE } from "./content/storyBeats";
import {
  CRAWLER_CHUTE_SPAWN,
  PATIENT_WARD_DOOR_HOLD
} from "./content/creaturePlacements";
import { ObjectiveSystem } from "./systems/ObjectiveSystem";
import { WayfindingSystem, type Waypoint } from "./systems/WayfindingSystem";
import { SoundscapeSystem } from "./systems/SoundscapeSystem";
import { AudioEngine } from "./systems/AudioEngine";
import { FootstepSystem } from "./systems/FootstepSystem";
import { RoomAmbience } from "./systems/RoomAmbience";
import { VoicePlayer } from "./systems/VoicePlayer";
import { HorrorAtmosphereSystem } from "./systems/HorrorAtmosphereSystem";
import { AccessibilitySettingsSystem } from "./systems/AccessibilitySettingsSystem";
import { HudSystem } from "./systems/HudSystem";
import { MenuSystem } from "./systems/MenuSystem";
import { PerformanceMonitorSystem } from "./systems/PerformanceMonitorSystem";
import { CharacterRigSystem } from "./systems/CharacterRigSystem";
import { CompanionSystem, type CompanionOrder } from "./systems/CompanionSystem";
import { CompanionVoice } from "./systems/CompanionVoice";
import { applyHospitalLook, loadHospitalTextures } from "./HospitalLook";
import { nameMaterials } from "./systems/MaterialNaming";
import { dressHospital } from "./HospitalDressing";
import { batchStaticGeometry, dedupeMaterials } from "./systems/MaterialDedupe";
import { thinCeilingLights } from "./systems/CeilingThinning";
import { GLOW_ALLOWED, GLOW_AREA_LIMIT } from "./architecture/glowAllowlist";
import { installHospitalArchitecture } from "./architecture/HospitalArchitecture";
import { lightHospital } from "./HospitalLighting";
import { CinematicRender } from "./RenderQuality";
import { TouchControls } from "./systems/TouchControls";
import { MonsterDirector, type MonsterStatus } from "./systems/MonsterDirector";
import { CreatureLines } from "./systems/CreatureLines";
import { MonsterModelSystem, type MonsterMotion } from "./systems/MonsterModelSystem";
import { MONSTER_BY_ID, STALKER } from "./systems/MonsterRoster";
import { DEBUG_READOUTS } from "./debug";
import { PerfReadout } from "./systems/PerfReadout";
import { InjurySystem } from "./systems/InjurySystem";


/**
 * The stairwell landing, waiting for the environment agent's numbers.
 *
 * A landing is a view rather than a room: half a flight up, a sealed fire door at the top, and
 * the flight going down into the dark. What it needs is one answer from the bottom of that
 * flight, arriving late and from below, inside the tail of a vertical shaft.
 *
 * Fill these in when the geometry lands and nothing else in the audio changes:
 *   landing        - x, y (floor), z of the landing the player stands on
 *   descendsToward - the horizontal direction the flight goes down
 *   flightLength   - horizontal run of the flight, in metres
 *   drop           - how far below the landing the flight ends, in metres
 *   door           - the sealed fire door at the top
 */
/** The garage wind: the room and the corridor between the shutter and the laundry door. */
export const WIND_ZONE = { minX: -14.5, maxX: 2.0, minZ: -30.5, maxZ: -17.5 };

export const STAIRWELL = {
  // From the environment agent, 22 Dec: the landing is up at 1.40 m, the flight descends east
  // toward the service corridor in eight risers of 0.175 over treads of 0.28, and the sealed
  // fire door is on the landing's west wall - 2.1 m tall, centre 1.05 m above the landing, so
  // y 2.45. The climb is westward, so a player in the corridor looks up the flight and sees the
  // door without climbing it.
  //
  // The foot of the flight is open to the corridor: a 1.2 m opening in the service-passage wall
  // with no leaf of any kind. That sightline is the point of the room, so nothing in the audio
  // may treat the bottom of the stairs as a barrier - the fire door at the top is the only one.
  landing: { x: -5.4, y: 1.4, z: -35.8 },
  descendsToward: { x: 1, z: 0 },
  flightLength: 2.24,
  drop: 1.4,
  door: { x: -6.45, y: 2.45, z: -35.8 }
};

/** Where the answer comes from: the sealed door at the top of the flight. */
export function stairwellDoor(): { x: number; y: number; z: number } {
  return { x: STAIRWELL.door.x, y: STAIRWELL.door.y, z: STAIRWELL.door.z };
}

/** The foot of the flight, for anything that has to arrive from behind him as he climbs. */
export function stairwellBottom(): { x: number; y: number; z: number } {
  const length = Math.hypot(STAIRWELL.descendsToward.x, STAIRWELL.descendsToward.z) || 1;
  return {
    x: STAIRWELL.landing.x + (STAIRWELL.descendsToward.x / length) * STAIRWELL.flightLength,
    y: STAIRWELL.landing.y - STAIRWELL.drop,
    z: STAIRWELL.landing.z + (STAIRWELL.descendsToward.z / length) * STAIRWELL.flightLength
  };
}

/** The AI antagonist's states, mapped onto the generated model's clips. */
const STALKER_MOTION: Record<StalkerState, MonsterMotion> = {
  dormant: "idle",
  patrol: "move",
  investigate: "move",
  chase: "hunt",
  search: "move",
  stunned: "idle"
};

/** The three fear thresholds that get a sound of their own. */
const FEAR_STEPS = [
  { at: 0.55, cue: "fear-warn" },
  { at: 0.75, cue: "fear-panic" },
  { at: 0.92, cue: "fear-critical" }
] as const;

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
  // HOW MANY PIXELS THE GAME ACTUALLY DRAWS. PlayCanvas sizes the canvas to its CSS size times
  // maxPixelRatio, and that defaults to min(1, devicePixelRatio) - so the canvas was one pixel per
  // CSS pixel and devicePixelRatio was never read anywhere in this tree. On a 2400x1080 panel that
  // is 873x393 of canvas, 33% of the panel's linear resolution and 11% of its pixels, with the
  // compositor upscaling the rest. Nobody chose that; it was an engine default under a tier system
  // tuned around it.
  //
  // THE CAP WAS 1.5, AND THE CAP WAS NEVER THE LEVER. That number was a JUDGEMENT, not a
  // measurement - the only frame-time curve we have came off a software rasteriser (Chrome here is
  // SwiftShader, see docs/VERIFICATION-NOTES.md) and cannot price fill on a real GPU - and it was
  // picked as one that could not hurt him: 0.77 M pixels a frame against 1.37 M at 2, in a game
  // where a dropped frame during a chase reads as a bug.
  //
  // What the image was actually losing was not here. The scene target was 0.9 of this canvas
  // (RenderQuality's renderScale), so 1.5 drew 1179x531 - 24% of a 2400x1080 panel - and then the
  // frame's CAS pass upscaled it to the canvas with sharpness 0.35 and the compositor upscaled that
  // to the panel. Two resamples and a sharpen correcting the first one is what "every edge is a
  // smear" is made of, and no devicePixelRatio fixes a resample that happens inside the renderer.
  //
  // 1.75, with renderScale at 1.0 in the same commit: 1528x688, 41% of the panel, one resample
  // (the compositor's) instead of two. The cost is +64% of the renderer's per-frame pixel work,
  // modelled at 1.3 to 1.7 ms on a Mali-G57 MC2 and NOT measured on a device. The instrument is the
  // tier governor: it already measures fps every second, already drops to low tier after three slow
  // windows, and already logs "[render] tier ..." when it does - so a build that cannot afford this
  // says so in the log instead of in his hands. If it drops, the cap comes back down to 1.5 before
  // the renderScale does: the resample is the thing worth paying for.
  //
  // ONE CAP, NOT ADAPTIVE. A ratio that drops when frames run long is a stutter at the exact moment
  // the player needs a stable frame, which is the moment a creature reaches them.
  app.graphicsDevice.maxPixelRatio = Math.min(window.devicePixelRatio, 1.75);
  app.setCanvasResolution(pc.RESOLUTION_AUTO);
  // THE CANVAS IS SIZED ONCE UNLESS SOMEBODY SIZES IT AGAIN. PlayCanvas 2.6 registers no window
  // resize listener of its own - there is no addEventListener("resize") anywhere in its bundle -
  // and nothing in this tree called app.resizeCanvas(), so the canvas kept the size it was given
  // at start for the rest of the run. Rotate the phone and the canvas stays at the old
  // orientation's size: a fixed-width block in an RTL document then sits at the inline start, so
  // the game shows as a panel in the top-right corner of the screen with the rest black. That is
  // what three lanes photographed tonight from three directions, and it is one cause.
  //
  // Debounced, because a rotation fires resize on every frame of the gesture and each call
  // reallocates the drawing buffer: on a Mali-G57 or an Adreno 610 a burst of allocations is a
  // stall, and a stall during a rotation is the same "the game broke" in a different costume. 150
  // ms after the last event is one resize per rotation.
  let resizeTimer = 0;
  const handleWindowResize = (): void => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => app.resizeCanvas(), 150);
  };
  window.addEventListener("resize", handleWindowResize);
  // AND THE FIRST FRAME CAN BE DRAWN BEFORE THE LAYOUT SETTLES. A canvas that is still at the HTML
  // default (300x150) when the first frame goes out renders the game at a third of the panel and
  // lets the compositor upscale it, and no resize event is guaranteed to follow - the window did
  // not change size, the layout just finished. The look lane found exactly that on a fresh clone:
  // 300x150 in an 873x393 viewport. So the first frame checks itself, says so out loud, and fixes
  // it rather than leaving a player to describe the result as "everything is weak".
  app.once("frameend", () => {
    const canvas = app.graphicsDevice.canvas;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (Math.abs(w - window.innerWidth) > 1 || Math.abs(h - window.innerHeight) > 1) {
      console.warn(`[canvas] first frame drawn at ${w}x${h} in a ${window.innerWidth}x${window.innerHeight} viewport - resizing`);
      app.resizeCanvas();
    }
  });
  // Let the engine hand over a real frame time up to a quarter of a second. The default cap is
  // 0.1 s, which is ten frames a second: below that the engine itself shortens the step, and the
  // fixed-step loop in updateGame cannot put back time it was never given. The loop still caps its
  // own catch-up, so this does not let a long frame run away.
  app.maxDeltaTime = 0.25;
  // Ambient is owned by RenderQuality (its AMBIENT constant, applied in gradeScene). Setting it
  // here as well meant two values in two files for one thing, and whichever ran last won: this one
  // is applied at app construction, then overwritten a moment later, so it was never the value in
  // use. Removed rather than kept in sync, because a second copy of a lighting value is a trap.
  app.scene.fog.type = pc.FOG_LINEAR;
  app.scene.fog.color = new pc.Color(0.018, 0.025, 0.035);
  app.scene.fog.start = GAME_CONFIG.fogStart;
  app.scene.fog.end = GAME_CONFIG.fogEnd;

  const level = createGrayboxLevel(app);
  // Ceiling fittings light their rooms; they do not need to cast into them. The corridor's fitting
  // casting its shadow map cost the first launch about five seconds, measured 47.3/45.9 with
  // against 40.7/37.8 without, and the frame is unchanged - floor identical to two decimals, upper
  // wall +0.5, frame +0.3. Ceiling lights sit above everything they would shadow.
  //
  // The selector is anchored: it reaches CeilingLight_* only. The ward lights, the undercroft light,
  // the generator room light and the torch all have their own names, and the one other place that
  // groups light families by name (RenderQuality's caster collection) lists them separately.
  app.root.forEach((node) => {
    const light = (node as unknown as { light?: { castShadows: boolean } }).light;
    if (/^CeilingLight_/.test(node.name) && light) light.castShadows = false;
  });
  const yassinSeat = placeYassin(app, UNDERCROFT_FLOOR_Y);
  // The lift is an interaction like any other, so there is no new UI and no new key: the reticle
  // finds him in the room, the prompt says what the verb is, and pressing it is the whole of it.
  // The main breaker, which until now was geometry with a name on it: the room's own comment
  // describes pulling the lever with the warden walking his circuit round you, and nothing in the
  // game could pull it. The panel is the level's own box, so the reticle ray meets the thing it is
  // aimed at rather than an invisible point in front of it.
  const breakerPanel = app.root.findByName("Control_BreakerPanel") as pc.Entity | null;
  let breakerTarget: import("./systems/InteractionSystem").PickupTarget | null = null;
  if (breakerPanel) {
    breakerTarget = {
      id: "control-breaker",
      entity: breakerPanel,
      prompt: "اسحب القاطع",
      radius: 1.3,
      kind: "interactive"
    };
    level.pickups.push(breakerTarget);
  } else {
    console.warn("[breaker] Control_BreakerPanel not found; the control room has no breaker to pull");
  }
  level.pickups.push({
    id: "yassin-carry",
    entity: yassinSeat.anchor,
    prompt: "شيله",
    radius: 1.2,
    kind: "interactive"
  });
  dressHospital(app, level);
  // The corridor shell: modular walls, door sets, ceiling grid and signage.
  // What this page is running, for any harness that needs to know it is shooting the working tree.
  (window as unknown as Record<string, unknown>).__buildStamp =
    document.querySelector("meta[name=build-stamp]")?.getAttribute("content") ?? "unstamped";
  // GLOW() IS NOT A WAY TO MAKE A SURFACE VISIBLE. It means "this is the part that lights up", and
  // it has been used for "this is the part you can see" - the corridor AED's whole face was one glow
  // material, 0.09 m2 of unlit green that reads from inside a ward across the corridor. Unlit means
  // it ignores distance and lighting, so a big enough glow is a beacon rather than a detail.
  //
  // The check: any object carrying a glow-like material (emissive above 0.5 with a near-black
  // diffuse) whose largest face is over GLOW_AREA_LIMIT is reported. 0.01 m2 = 100 cm2 was chosen so
  // that the AED's 0.34 x 0.26 m face (0.088 m2) fails it and its 0.02 x 0.06 m status window
  // (0.0012 m2) passes with room to spare. Genuinely lit surfaces are allowlisted with their reason,
  // because a diffuser is supposed to be the brightest thing on the ceiling.
  {
    const fails: Array<Record<string, unknown>> = [];
    app.root.forEach((node) => {
      const e = node as pc.Entity;
      const render = e.render;
      if (!render || render.enabled === false) return;
      for (const mi of render.meshInstances) {
        const mat = mi.material as pc.StandardMaterial;
        if (!mat || !mat.emissive) continue;
        const em = Math.max(mat.emissive.r, mat.emissive.g, mat.emissive.b);
        const df = mat.diffuse ? Math.max(mat.diffuse.r, mat.diffuse.g, mat.diffuse.b) : 0;
        if (!(em > 0.5 && df < 0.06)) continue;
        const sc = e.getLocalScale();
        const dims = [sc.x, sc.y, sc.z].sort((a, b) => b - a);
        const area = Math.round(dims[0] * dims[1] * 10000) / 10000;
        if (area <= GLOW_AREA_LIMIT) continue;
        if (GLOW_ALLOWED[e.name]) continue;
        fails.push({ name: e.name, area, dims: [Math.round(dims[0] * 1000) / 1000, Math.round(dims[1] * 1000) / 1000, Math.round(dims[2] * 1000) / 1000], material: mat.name });
        // Print what was counted, not just that the limit was passed: the number and the two
        // dimensions that produced it, so a person reading the warning can disagree with the
        // threshold instead of taking it on faith.
        console.warn(
          `[glow] ${e.name}: ${dims[0].toFixed(2)} x ${dims[1].toFixed(2)} m face = ${area} m2 of unlit emissive, limit ${GLOW_AREA_LIMIT} m2, material "${mat.name}"`
        );
      }
    });
    (window as unknown as Record<string, unknown>).__glowAreaFails = fails;
    if (fails.length) console.warn(`[glow] ${fails.length} object(s) use glow() as a visible surface`);
  }

  console.info("[arch] build start");
  try {
    installHospitalArchitecture(app, level, isMobile);
  } catch (error) {
    console.warn("[arch] build failed", error);
  }
  console.info("[arch] build done");
  const lighting = lightHospital(app);
  // The camera frame and the practicals' shadow and colour grade. Created before the atmosphere
  // so the flicker light remembers the intensity the grade leaves it at.
  const render = new CinematicRender(app, level.camera, isMobile);
  // One audio graph for the whole game: cues, breath, footsteps, room beds, creatures and
  // the spoken lines all share a master level, a limiter and the single mute.
  const audio = new AudioEngine();
  const soundscape = new SoundscapeSystem(audio);
  const voice = new VoicePlayer(audio);
  const footsteps = new FootstepSystem(audio);
  const ambience = new RoomAmbience(audio);
  const atmosphere = new HorrorAtmosphereSystem(level.horrorLight);
  const accessibility = new AccessibilitySettingsSystem();
  const hud = new HudSystem();
  // The creatures' own lines. The director has always dispatched them; nothing listened.
  const creatureLines = new CreatureLines();
  let paused = false;
  /** True once the roster has been parsed and control has been handed over. */
  let rosterAnnounced = false;
  /** The splash is hidden once, on the first frame the built world is actually on screen. */
  let worldShown = false;
  const menu = new MenuSystem((value) => { paused = value; });
  const performance = new PerformanceMonitorSystem();
  // The readout the phone screenshot is read off: see PerfReadout for why it is not a debug overlay.
  const perfReadout = new PerfReadout();
  const player = level.player;
  const camera = level.camera;
  const characterRigs = new CharacterRigSystem(level.playerRig);
  // Damage you can see on the body. Finds the imported body itself, so it is safe to build here,
  // before the model has loaded.
  const injuries = new InjurySystem(level.player);
  const companionVoice = new CompanionVoice(voice);
  let persistCheckpoint = (_id: string): boolean => false;
  const companion = new CompanionSystem(level.companion, level.companionRig, player, level.colliders, companionVoice, {
    onCue: (cue) => soundscape.playCue(cue),
    onRescued: () => {
      const warning = document.querySelector<HTMLElement>("#threat-warning");
      if (warning) {
        warning.hidden = false;
        warning.textContent = "ليليان معاك — بس مش بتجري";
      }
    },
    onDeath: () => {
      // Her death is durable: it saves immediately, so a later death of Layl reloads into a run without her.
      persistCheckpoint("companion-lost");
      const warning = document.querySelector<HTMLElement>("#threat-warning");
      // Two audiences, two lines. A player who met her is told he lost her; a player who never
      // opened the store has nobody to lose, and naming her would be the game knowing more than he
      // does. His line is a fact about the building - a door closing behind him while his hands are
      // full of the exit - and it pairs with the never-found body that says the door shut on what
      // was inside.
      // Only a player who met her is told he lost her. A player who never opened the store gets
      // his line at the insist instead, as a transition before the panel - a sound he cannot place,
      // then the fact that explains it - because a death warning would arrive after the panel had
      // already told him, and he has nobody to have lost.
      if (warning && companion.hasMet) {
        warning.hidden = false;
        warning.textContent = "ليليان ضاعت — انت لوحدك هنا";
      }
    }
  });
  // Walk the ending from a normal boot. Lilian starts trapped, so isPresent is false and the
  // lower-store door branch - the last thirty seconds of the game - cannot be reached from a
  // test. Dev only, and off unless asked for: ?debug&ending.
  if (DEBUG_READOUTS && new URLSearchParams(window.location.search).has("ending")) {
    companion.rescue();
    console.info("[debug] ending walk: companion forced present, the lower-store door branch can run");
  }
  const monsters = new MonsterDirector(app, player, camera, level.colliders, audio, voice, (_id, damage) => {
    if (health.takeDamage(damage)) {
      injuries.flinch();
      injuries.setHealth(health.currentHealth);
      soundscape.playCue("damage");
      atmosphere.triggerFlicker(0.75);
      dhikr.notify("hurt");
      refreshProgressHud();
    }
  });
  /**
   * The presence walks her own corridor.
   *
   * Her territory is 29 m of ward corridor and she stands at the south end of it, so she owned a
   * rectangle she never entered: a player coming in from the north was 27 m away, outside her
   * 14 m wake radius, and nothing happened there at all. She has a round now - end to end, at her
   * own patrol speed - so walking the corridor is what brings her into range. Her territory and
   * her wake radius are unchanged: the point is that she arrives, not that her reach grows. Hunt
   * and retreat are untouched, so the round is where she goes when nothing else is happening, not
   * a state that makes her blind.
   *
   * Why this cannot make the ward unwinnable: her scare fires only when the player is looking at
   * her (trait "gaze"), and no director creature damages health - only the stalker's own system
   * calls takeDamage. A patroller here can frighten a player who sees her; she cannot kill one who
   * does not, and she cannot camp a doorway the player has to pass through unseen.
   */
  const PRESENCE_CORRIDOR = [
    { x: 0, z: -14.2 },
    { x: 0, z: 14.2 }
  ];
  monsters.route("presence", PRESENCE_CORRIDOR, { loop: true });
  // There is one stalker: the antagonist the AI drives, wearing the generated model. It is
  // not one of the director's roaming creatures, so it is mounted here rather than spawned.
  // The entity's origin is at hip height for the AI, so the model sits 0.95 m lower inside it.
  const stalkerModel = new MonsterModelSystem(app, [STALKER]);
  stalkerModel.mount(STALKER, level.stalker, -0.95);
  const touch = new TouchControls();
  const cameraColliders = level.colliders.concat(level.cameraBlockers);
  const followCamera = new ThirdPersonCamera(app, camera, player, cameraColliders, touch);
  /**
   * While a capture holds the camera, the follow camera must not write at all. Setting a pose and
   * letting the follow camera run afterwards is exactly the failure that cost four frames: the
   * numbers said the camera was aimed at the plate and the render showed a wall, because the pose
   * had been overwritten on the next frame. Harness only; nothing sets this in play.
   */
  let captureHoldsCamera = false;
  const controller = new PlayerController(app, player, () => followCamera.getYaw(), level.colliders, touch);
  const flashlight = new FlashlightSystem(app, camera, (on) => {
    soundscape.playCue(on ? "torch-on" : "torch-off");
  });
  // The generator cut's blackout: every light but the torch, and every ceiling diffuser, out for
  // 1.5 s and back on its own. See BlackoutSystem for why it is the whole building and not the room.
  const blackout = new BlackoutSystem(app, "PlayerFlashlightBeam");
  const health = new PlayerHealthSystem();
  const dhikr = new DhikrSystem({
    // His lines are the generated performances, played untouched. The id is the file.
    startVoice: (lineId) => voice.play(lineId),
    stopVoice: (fadeSeconds) => voice.stop(fadeSeconds),
    // Lilian's presence damps his fear and losing her sharpens it; the dhikr system reads
    // her own getter rather than keeping a second opinion about whether she is there.
    fearMultiplier: () => companion.fearMultiplier
  });
  /**
   * THE DHIKR, WIRED. DhikrRecitation decides from the world and DhikrController owns the audio,
   * the subtitle and the three effects. Nothing below reads a button: he recites because of where
   * he is and what is near him, and any movement ends it.
   *
   * The three effects are the three the parent signed off: quieter, harder to notice, breathing
   * slower. The torch wander is deliberately absent - it is a change to how the torch feels for
   * every player and gets its own measurement and its own cut.
   */
  // The recitation uses the same subtitle the dhikr murmur uses: one line on screen at a time,
  // the existing element, no new HUD.
  const dhikrSubtitle = document.querySelector<HTMLElement>("#voice-text");
  const dhikrSubtitleLine = document.querySelector<HTMLElement>("#voice-line");
  let sinceScare: number | null = null;
  let sinceAnyEvent = 0;
  let previousNearestDistance: number | null = null;
  // The stalker's state is read inside the frame, so the world closure above needs a holder
  // that is declared before it and written every frame.
  let stalkerStateForDhikr: StalkerState = "dormant";
  const dhikrController = new DhikrController({
    world: () => {
      const playerPosition = player.getPosition();
      const forward = camera.forward;
      let nearest: MonsterStatus | null = null;
      for (const status of monsters.status) {
        if (!status.modelLoaded) continue;
        if (!nearest || status.distance < nearest.distance) nearest = status;
      }
      let visible = false;
      if (nearest) {
        const entity = monsters.entityFor(nearest.id);
        if (entity) {
          const position = entity.getPosition();
          const dx = position.x - playerPosition.x;
          const dz = position.z - playerPosition.z;
          const length = Math.hypot(dx, dz) || 1;
          // In front of him and close. There is no line-of-sight test in this layer, so a
          // creature behind a wall inside 14 m still counts as seen - which makes him recite
          // less often, never more. The error is in the safe direction.
          visible = nearest.distance <= 14 && (forward.x * dx + forward.z * dz) / length > 0.55;
        }
      }
      const moving = controller.isMoving || controller.isRunning;
      return {
        still: !moving,
        dark: !flashlight.isOn || flashlight.batteryPercent <= 15 || health.currentHealth <= 35,
        health: health.currentHealth / 100,
        input: moving || controller.sprintAmount > 0.05,
        nearestCreatureDistance: nearest ? nearest.distance : null,
        nearestCreatureVisible: visible,
        nearestCreatureAlerted: nearest
          ? nearest.state === "notice" || nearest.state === "hunt" || nearest.state === "scare"
          : false,
        inChase: stalkerStateForDhikr === "chase",
        inAttack: nearest ? nearest.state === "scare" : false,
        linePlaying: dhikr.isSpeaking,
        sinceScare,
        sinceAnyEvent
      };
    },
    applyEffects: (values) => {
      monsters.noticeScale = values.noticeScale;
      dhikr.setNoiseMultiplier(values.noise);
      atmosphere.breathRateScale = values.breathRate;
    },
    startClip: (clip) => audio.playRecitation(`/audio/dhikr/${clip.id}.ogg`, clip.gain),
    duckRoom: (factor, seconds) => audio.duck("ambience", factor, seconds),
    stopClip: (fadeSeconds) => audio.stopRecitation(fadeSeconds),
    showText: (line) => {
      if (dhikrSubtitle) dhikrSubtitle.textContent = line ? line.text : "";
      if (dhikrSubtitleLine) dhikrSubtitleLine.hidden = !line;
    }
  });

  let voiceStarted = false;
  /** The survivor's opening lines wait for control, not for the room. */
  let startBarkPlayed = false;
  /**
   * Bring the room up, and only the room.
   *
   * It used to happen inside simulate(), which never runs until monsters.rosterReady - so a slow
   * parse, or one that hangs, meant silence behind a loading screen for as long as it took. The
   * room does not depend on a single creature model: a building that is already breathing while
   * the last creature parses is strictly better than a silent one. The caller decides when the
   * player is ready for his own lines.
   *
   * Safe to call every frame and from two places: the flag makes a second start a no-op, and
   * ambience.start() itself reports false until the audio graph exists.
   */
  const startTheRoom = (): boolean => {
    if (voiceStarted || !soundscape.isReady) return false;
    if (!ambience.start()) return false;
    voiceStarted = true;
    void voice.preload();
    return true;
  };
  let previousStalkerVoiceState: StalkerState = "dormant";
  let lastProximity = -1;
  let previousFear = 0;
  let completedSteps = 0;
  let previousStalkerState: StalkerState = "dormant";
  let wasHidden = false;
  const progress = { hasUtilityKey: false, batteriesCollected: 0, hasGeneratorFuse: false, breakerThrown: false, substationOnline: false };

  const objectives = new ObjectiveSystem();
  /**
   * WHERE EACH STEP ACTUALLY IS.
   *
   * The objective list says what to do; these are the places it means, in level metres. Written
   * against the level's own constants where they exist (the corridor's half width, the undercroft's
   * drop) and against the coordinates the level builds its props at where they do not, so a probe
   * that walks to a waypoint and reads the player's feet back can disagree with this table.
   *
   * floor is the height of the floor the player has to be standing on, not the height of the prop:
   * the exit switch hangs at 1.15 m above a floor of 0, and a table built from the prop's own y
   * would tell a player at the foot of the flight that the exit is on his floor.
   */
  const WAYPOINTS: Record<string, Waypoint> = {
    // The torch, on the walking line at the near end of the ward corridor.
    flashlight: { x: 0.05, z: 9.1, floor: 0 },
    // The service key, on the nurses' station desk inside the right-hand ward at z 0.
    key: { x: 5.1, z: -0.2, floor: 0 },
    // The circuit panel: three switches on the west wall of the ward corridor, at z -12.4.
    power: { x: -1.68, z: -12.42, floor: 0 },
    // The security gate across the end of the corridor.
    gate: { x: 0, z: -14.82, floor: 0 },
    // The generator fuse, on the floor of the generator room, one storey down.
    fuse: { x: -3.6, z: -41.15, floor: -3.2 },
    // The main breaker in the control sublevel, east of the generator room.
    breaker: { x: 7.2, z: -48.55, floor: -3.2 },
    // The substation console in the generator room.
    substation: { x: 0.25, z: -40.1, floor: -3.2 },
    // The emergency exit switch at the top of the vestibule flight: grade, though he arrives from
    // the dropped floor, so the tape says "above" for the whole climb - which is the way out.
    escape: { x: 1.72, z: -54.36, floor: 0 },
    // The lower-store door beside the vestibule, opened from the undercroft side.
    yassin: { x: -2.52, z: -50.8, floor: -3.2 }
  };
  const wayfinding = new WayfindingSystem();
  const chapters = new ChapterSystem();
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
  let yassinFound = false;
  /**
   * What became of him, which is the room's whole outcome.
   *
   * "unmet" is before the door opens; "waiting" is a man sitting on the last bed while the player
   * decides; "carried" is the promise kept at a cost; "left" is the door closing on him. yassinFound
   * stays underneath as the flag the objective chain already reads - this is the part that says
   * what happened, and it is the only thing the closing line consults.
   */
  let yassinOutcome: "unmet" | "waiting" | "carried" | "left" = "unmet";
  /**
   * THE CARRY IS THE LOUDEST THING HE DOES, AND UNTIL NOW NOTHING KNEW IT.
   *
   * `isCarrying` was read by the controller and by nothing else, so a man carrying another man
   * through a hospital that has been listening to him all night changed his speed and nothing
   * else. The room's note promises three leave or nobody does; the price of keeping that promise
   * is that the building can hear it. This is the price, as a number the stalker already reads:
   * between a quiet walk (1) and a slammed door (3), because he is not being reckless, he is
   * being heavy.
   */
  const CARRY_NOISE = 1.8;
  let carryNoiseMultiplier = 1;
  /** The line fires once, on his first step under the weight - not at the lift. */
  let carryLineFired = false;
  let carryLineText = "";
  let carryLineTimer = 0;
  /** He has tried the exit and been told to open the lower-store door. */
  let yassinRequired = false;
  /**
   * WHAT THE MAN ON THE FLOOR SAYS, AND WHY IT IS THREE SHORT LINES AND NOT A SCENE.
   *
   * He is dying and he is about to be carried, so nothing he says is a speech: the first is the
   * state of his body, the second releases the player from the promise before the player has to
   * ask, and the third is the dhikr moment - the one still thing in the game, where the player
   * whispers and the dying man asks him to keep going. Nothing there is horror, nothing is
   * processed, and no creature is allowed inside it.
   */
  let yassinSeenLine = false;
  let yassinDhikrLine = false;
  let yassinLineText = "";
  const sayYassin = (text: string): void => {
    yassinLineText = text;
    companionVoice.sayAs("ياسين", text);
  };
  const updateYassinLines = (at: pc.Vec3): void => {
    if (!yassinFound) return;
    const seat = yassinSeat.anchor.getPosition();
    const distance = seat.distance(at);
    if (!yassinSeenLine && yassinOutcome === "waiting" && distance < 2.8) {
      yassinSeenLine = true;
      sayYassin("مش قادر أقوم. من إمبارح وأنا بحاول.");
      return;
    }
    if (!yassinDhikrLine && yassinOutcome === "waiting" && distance < 3.2 && dhikr.isSpeaking) {
      yassinDhikrLine = true;
      sayYassin("كمّل.");
    }
  };
  /** When the exit warning went up, so a second press can be told from a hurried double-tap. */
  let exitWarningAt = 0;
  /** Where the exit door is, remembered when the choice panel opens, for the ending's own cue. */
  let exitPosition: { x: number; y: number; z: number } | null = null;
  const EXIT_INSIST_MS = 1500;

  const storyPanel = document.querySelector<HTMLElement>("#story-note");
  const storyTitle = document.querySelector<HTMLElement>("#story-note-title");
  const storyBody = document.querySelector<HTMLElement>("#story-note-body");
  const closeStoryButton = document.querySelector<HTMLButtonElement>("#story-note-close");
  const closeStory = (): void => {
    if (storyPanel) storyPanel.hidden = true;
    soundscape.playCue("paper-close");
  };
  const showStoryNote = (title: string, body: string): void => {
    if (storyTitle) storyTitle.textContent = title;
    if (storyBody) storyBody.textContent = body;
    if (storyPanel) storyPanel.hidden = false;
    // Reading is a thing he does with his hands, so it gets a sound on the way in.
    soundscape.playCue("paper-open");
  };
  closeStoryButton?.addEventListener("click", closeStory);

  const refreshProgressHud = (): void => {
    const done = [flashlight.hasFlashlight, progress.hasUtilityKey, securityPuzzle?.powerRestored ?? false,
      securityPuzzle?.doorOpen ?? false, progress.hasGeneratorFuse, progress.substationOnline, escaped].filter(Boolean).length;
    if (done > completedSteps) soundscape.playCue("objective");
    completedSteps = done;
    objectives.update({
      flashlightFound: flashlight.hasFlashlight,
      utilityKeyFound: progress.hasUtilityKey,
      powerRestored: securityPuzzle?.powerRestored ?? false,
      gateOpen: securityPuzzle?.doorOpen ?? false,
      generatorFuseFound: progress.hasGeneratorFuse,
      breakerThrown: progress.breakerThrown,
      substationOnline: progress.substationOnline,
      escaped,
      yassinRequired,
      yassinOpened: yassinFound
    });

    if (inventorySummary) {
      const lightState = flashlight.hasFlashlight ? "الكشاف: معاك" : "الكشاف: —";
      const keyState = progress.hasUtilityKey ? "مفتاح الخدمة: لقيته" : "مفتاح الخدمة: —";
      const fuseState = progress.hasGeneratorFuse ? "فيوز المحطة: لقيته" : "فيوز المحطة: —";
      inventorySummary.textContent = "معاك: " + lightState + "  ·  " + keyState +
        "  ·  " + fuseState + "  ·  بطاريات: " + progress.batteriesCollected + "  ·  ومضات: " + (defense?.charges ?? 0);
    }
    if (puzzleHint) {
      puzzleHint.hidden = !progress.hasUtilityKey || Boolean(securityPuzzle?.powerRestored);
    }
    if (undercroftStatus) {
      undercroftStatus.textContent = progress.substationOnline ? "المحطة: شغالة" : progress.hasGeneratorFuse ? "المحطة: الفيوز جاهز" : "المحطة: مقفولة";
    }
    inventory?.refresh();
  };

  /**
   * The C-12 call. One state machine, one lit face, and the rule the ending depends on: the call
   * goes dead when the exit door opens, on every path, whether or not he ever touched it.
   */
  /**
   * The garage shutter, and the wind it lets in.
   *
   * Open, the wind masks in both directions: he is harder for the Stalker to hear, and the
   * creature is harder for him to hear. Closed, both are true again. Closing it is the release
   * latch, quick and only loud close by. Opening it is the crank, the loudest thing in the game,
   * because the shutter has to be lifted against gravity. That asymmetry is the whole trade: he
   * pays once to get in, and after that the lever is free to move.
   *
   * The half of it that lives here is the Stalker's hearing. The other half, the creature being
   * harder to hear, is a mix change and belongs to whoever owns the creature bus.
   */
  /**
   * The generator cut: the one supernatural event the whole night rests on.
   *
   * Two documents say it. The patient note says the generator stops every time someone speaks;
   * the maintenance tape says it cuts at a specific sound and not at load. Until now neither was
   * true in play, which made the building electrical rather than haunted.
   *
   * It fires once. The first thing he says after the substation is up, the power goes, the lights
   * dip for a second and a half, and it comes back. Never again, because a phenomenon that repeats
   * is a mechanic and this has to stay an event. It listens to the voice bus rather than a key,
   * so it is triggered by him actually speaking - the dhikr, a line, anything with words in it.
   */
  let powerCutFired = false;
  let powerCutRestore = 0;
  /**
   * How many times the cut has fired. A counter, not a flag: the probe that judged this beat was
   * reading a dip in a light that three other callers also produce, so the only honest observable
   * is the count of the thing itself. Harness reads it; nothing in play does.
   */
  let powerCutCount = 0;
  /**
   * Where the cut reads. A power dip in the control sublevel looks like the Warden's doing, and
   * the one supernatural event in the game cannot be spent on the wrong cause. So the trigger
   * holds until he is somewhere a light going out is his: the ward floor, or the laundry.
   */
  const inCutZone = (position: pc.Vec3): boolean =>
    (position.z >= -15.2 && position.z <= 15.2 && Math.abs(position.x) <= 8.8) ||
    (position.x >= -11.1 && position.x <= -2.1 && position.z >= -33.4 && position.z <= -26.6);

  /**
   * The fighter, and the noise that wakes him.
   *
   * The document is specific: the shutter is the loudest thing in the garage, and the noise is what
   * wakes him - not the player's presence. So he does not wake on distance at all (his awakenRadius
   * is 0 in the roster), and the only way he is ever on his feet is that the shutter moved while the
   * player was inside the room to hear it. A player who walks in, crosses to the breaker and leaves
   * without touching the door meets a room with a body standing in it, which is the trade: quiet is
   * safe, and the thing that saves him from the wind is the thing that wakes the man in the middle.
   *
   * He keeps the garage as his territory, so once he is up he stops at the line rather than
   * following the player through the building.
   */
  let fighterAwake = false;
  /**
   * The fighter's rise window: the one thing the player can do about him.
   *
   * He cannot be fought and he cannot be outrun inside the garage, so the answer the bible gives
   * is "not being in the room when it is upright" - which is only a verb if being upright takes
   * time. He gets up in stages, and this is the first of them: woken, on his feet, facing the
   * player, and not yet moving. Three and a half seconds at the original 3.2 m/s walk is enough to
   * cross the garage floor to the shutter and not enough to do anything else.
   *
   * The window is that crossing, so it is the baseline duration stretched by the walk-speed scale
   * rather than a number set by hand: at 1.45 m/s it is 7.72 s against a 10.5 m garage crossing of
   * 7.24 s, which is the same 6.6% margin the 6.6 s window held at 1.7.
   */
  const FIGHTER_RISE_SECONDS = atTimeScale(3.5);
  let fighterRiseRemaining = 0;
  const wakeFighter = (): void => {
    if (fighterAwake) return;
    fighterAwake = true;
    monsters.wake("zombie");
    monsters.freeze("zombie", "idle");
    fighterRiseRemaining = FIGHTER_RISE_SECONDS;
    soundscape.playCue("notice");
  };
  /** The garage, read from the creature's own territory so the box exists in one place only. */
  const inGarage = (position: pc.Vec3): boolean => {
    const box = MONSTER_BY_ID.zombie.territory;
    if (!box) return false;
    return position.x >= box.minX && position.x <= box.maxX && position.z >= box.minZ && position.z <= box.maxZ;
  };

  let shutterClosed = false;
  const shutterTarget = level.pickups.find((entry) => entry.id === "garage-shutter");
  const setShutter = (closed: boolean): void => {
    shutterClosed = closed;
    // Only the collider changes with the state, never the entity: an open shutter is rolled up into
    // its drum, still there to be looked at. Disabling the leaf made the raycast miss it, so the
    // shutter could not be selected at any distance and the wind never reached the garage.
    const leaf = level.garageShutter.getPosition();
    level.garageShutter.setPosition(
      leaf.x,
      closed ? level.garageShutterClosedY : level.garageShutterOpenY,
      leaf.z
    );
    level.garageShutter.setLocalScale(
      0.1,
      closed ? level.garageShutterClosedHeight : level.garageShutterOpenHeight,
      3.1
    );
    if (closed) {
      // Derived from the leaf, not written down: the first box sat near x 0, which is the corridor,
      // so the shutter shut and blocked nothing.
      level.garageShutterCollider.min.set(leaf.x - 0.06, level.garageShutterClosedY - level.garageShutterClosedHeight / 2, leaf.z - 1.55);
      level.garageShutterCollider.max.set(leaf.x + 0.06, level.garageShutterClosedY + level.garageShutterClosedHeight / 2, leaf.z + 1.55);
      soundscape.playCue("metal");
    } else {
      level.garageShutterCollider.min.set(0, -100, 0);
      level.garageShutterCollider.max.set(0, -99, 0);
      soundscape.playCue("hinge");
      soundscape.playCue("metal");
    }
    // The metal is the alarm. It only counts if he is in the room for it: a shutter moved from the
    // corridor is noise the garage does not answer.
    if (inGarage(player.getPosition())) wakeFighter();
    if (shutterTarget) shutterTarget.prompt = closed ? "افتح الباب الحديد" : "اقفل الباب الحديد";
  };
  // The Patient's answer: a door. He drags at it for twenty seconds of simulated time and then
  // comes through, so the player buys distance rather than safety, and he keeps knowing where the
  // player is throughout - not forgetting is what he is.
  const PATIENT_DOOR_SECONDS = 20;
  let wardDoorClosed = false;
  let patientDoorSeconds = 0;
  let slamNoiseRemaining = 0;
  const wardDoorTarget = level.pickups.find((entry) => entry.id === "ward-door");
  const setWardDoor = (closed: boolean): void => {
    wardDoorClosed = closed;
    level.wardDoorHinge.setLocalEulerAngles(0, closed ? 0 : -95, 0);
    const hinge = level.wardDoorHinge.getPosition();
    if (closed) {
      level.wardDoorCollider.min.set(hinge.x - 0.16, hinge.y, hinge.z);
      level.wardDoorCollider.max.set(hinge.x + 0.16, hinge.y + 2.4, hinge.z + 1.8);
      soundscape.playCue("door-slam");
      // Loud, and loud is the price: every creature within earshot turns at it. The door buys
      // distance from the Patient and pays for it with whatever else is awake to hear it.
      monsters.hearNoise(new pc.Vec3(hinge.x, hinge.y + 1.2, hinge.z + 0.9), 16);
      slamNoiseRemaining = 2.5;
    } else {
      level.wardDoorCollider.min.set(0, -100, 0);
      level.wardDoorCollider.max.set(0, -99, 0);
      soundscape.playCue("hinge");
    }
    if (wardDoorTarget) wardDoorTarget.prompt = closed ? "افتح باب العنبر" : "اقفل باب العنبر";
  };

  /**
   * The Patient at a shut door: he reaches it, drags at it, and comes through when his time is up.
   * He is held rather than blocked, because nothing in the director's steering reads a collider -
   * a shut door with no gate is a door he walks through while the player watches it stop him.
   */
  const holdPatientAtWardDoor = (dt: number): void => {
    if (!wardDoorClosed) {
      patientDoorSeconds = 0;
      return;
    }
    const patient = monsters.entityFor("patient");
    if (!patient) return;
    // Only a Patient who is actually after him drags at the door. A sleeping one used to open it
    // too - he was placed near the door and the countdown ran, so a shut door in an empty ward
    // came open on its own twenty seconds later.
    const patientState = monsters.status.find((entry) => entry.id === "patient")?.state ?? "asleep";
    if (patientState !== "hunt" && patientState !== "notice") {
      patientDoorSeconds = 0;
      return;
    }
    const hinge = level.wardDoorHinge.getPosition();
    const at = patient.getPosition();
    const doorZ = hinge.z + PATIENT_WARD_DOOR_HOLD.offsetZ;
    const onWardSide = at.x < hinge.x && at.x > hinge.x - 3.4 && Math.abs(at.z - doorZ) < 1.7;
    if (!onWardSide) {
      patientDoorSeconds = 0;
      return;
    }
    // Held AT THE DOOR, not at the wall beside it: clamping x alone let him stand 0.9 m north of
    // the opening, so when the gate opened he walked into a wall panel and stopped there.
    patient.setPosition(hinge.x + PATIENT_WARD_DOOR_HOLD.offsetX, at.y, doorZ);
    patientDoorSeconds += dt;
    if (patientDoorSeconds >= PATIENT_DOOR_SECONDS) {
      patientDoorSeconds = 0;
      setWardDoor(false);
    }
  };

  /** The garage and the corridor the wind reaches: the stretch between the shutter and laundry. */
  const inWind = (position: pc.Vec3): boolean =>
    !shutterClosed && position.x >= -14.5 && position.x <= 2.0 && position.z >= -30.5 && position.z <= -17.5;

  const c12Warning = document.querySelector<HTMLElement>("#threat-warning");
  /**
   * The nurse's round, and the first set-piece in the game that costs the player something.
   *
   * The documents say she answers the call: the panel is silenced, the light comes back on by
   * itself about eight seconds later, and she is already in the corridor walking the round that
   * ends at that panel. What she does after that is a round she keeps walking for the rest of the
   * run.
   *
   * The trigger is the RELIGHT, not the press, and the difference is measurable. On b49472c, with
   * the player parked away from the panel: silenced at 0, relit at 8.0 s, her first step at 8.25 s.
   * A round started by the press would put her in the ward before the light returned - a different
   * beat, and one that arrives while the player is still standing at the panel with his hand on it.
   * If this ever needs to move, move it in `onRelight` and nowhere else.
   *
   * The cost is the station. She ends her round at the panel with her back to the room, and her
   * cone covers the way in, so a player who wants the call silenced a second time, or the ledger
   * off the desk, has to read her round and take the moment she is out in the corridor. Miss it
   * and she hunts him out of the ward - and because the ward is her territory she does not follow
   * him past the door, which means the station is closed to him until she walks away from it.
   *
   * Her waypoints are the room as built: through the ward doorway at z 0, up the corridor and
   * back, then along the gap between the desk and the counter (desk to z 0.5, counter from 1.675)
   * to the panel at x 8.5. She has no cap and no mask in the loaded file, so nothing here leans on
   * either: the read is the walk, the cone and where she appears.
   */
  const NURSE_ROUND = [
    { x: 2.4, z: 0.0 },
    { x: 1.2, z: 0.0 },
    { x: 1.2, z: 3.6 },
    { x: 1.2, z: 0.0 },
    { x: 2.4, z: 0.0 },
    // 4.6 / 1.05 was a waypoint inside the chair that stands in the station gap (a box at
    // x 4.64..5.26, z 0.94..1.56, 0.46..0.58 m up). 4.25 / 1.0 is the measured clear cell beside it,
    // so the round no longer asks her to walk through furniture at the point it turns.
    { x: 4.25, z: 1.0 },
    { x: 6.8, z: 1.05 },
    { x: 7.9, z: 1.0 },
    { x: 6.8, z: 1.05 },
    { x: 4.25, z: 1.0 }
  ];
  /**
   * The patient, and the rule that keeps his rise fair.
   *
   * The chart on bed 2 is the trigger, because the player did something and something answered -
   * that is the contract. But the fear in the document is that he is still coming when the player
   * is two rooms away, so the rise itself must not be a performance he is guaranteed to watch.
   *
   * Two cases, and both are honest. If his camera is on the bed, he sees it: a player who watches
   * gets the information, and that is his to take. If it is not, the rise waits a beat and a half,
   * which is long enough for him to have turned and taken two steps, and it happens behind him.
   * Either way the patient is audible from the moment he is up - his own drag and moan are the
   * warning, and nothing here can kill him without one.
   */
  /**
   * The warden's room, and the round he walks in it.
   *
   * The document gives him the breaker: "he has to pull the lever with the Warden in the room,
   * which means going dark, which means finding the panel by memory while something heavy walks a
   * circle around him." So he is not a body parked at a spawn and woken by a trigger - he is
   * walking when the player arrives, and he keeps walking the room for as long as the player is in
   * it. His trait is the light: a lit torch anywhere in the sublevel pulls him off the round and
   * straight at it, which is what makes going dark the only way to work the breaker.
   *
   * The circuit is the room as built, inside the control sublevel's own bounds (x 5.1..13.1,
   * z -48.8..-41.5): north of the desk, down the east side clear of the CCTV bank, along the south
   * wall clear of the switchgear, and back up the west side.
   */
  const WARDEN_CIRCUIT = [
    { x: 6.4, z: -42.4 },
    { x: 12.2, z: -42.4 },
    { x: 12.2, z: -46.2 },
    { x: 6.4, z: -46.2 }
  ];
  let wardenRoundStarted = false;
  let wardenNoticeStarted = false;
  const inControlRoom = (position: pc.Vec3): boolean =>
    position.x >= CONTROL.minX && position.x <= CONTROL.maxX &&
    position.z >= CONTROL.minZ && position.z <= CONTROL.maxZ;
  // The round and the seven seconds are two different things.
  //
  // The round is a man doing his job: it starts when the undercroft chapter goes live, which is
  // when the player steps into the corridor above, and from then on the warden is somewhere on his
  // circuit at all times. He is not waiting for company - a man standing still until someone
  // arrives is a card with a model on it, and the player walking in on a round already in progress
  // is the event the room is built for.
  const startWardenRound = (): void => {
    if (wardenRoundStarted) return;
    wardenRoundStarted = true;
    monsters.route("warden", WARDEN_CIRCUIT, { loop: true, noticeGrace: 7 });
  };
  // The seven seconds are the notice delay, and they start when the player crosses the threshold -
  // "he has not noticed you yet", over a round that was already happening. Same grace, same snap,
  // only the clock that starts it moved. Seven is about one leg of the circuit at his patrol speed.
  // The seven seconds belong to the notice, not to the threshold: they start wherever he first
  // sees the player, and the doorway is only one of the places that can happen.
  const beginWardenNotice = (): void => {
    if (wardenNoticeStarted) return;
    wardenNoticeStarted = true;
    startWardenRound();
  };
  // One flicker with no consequence, early, so the generator cut is not the first time the player
  // learns the lights in this building can go. Nothing else happens: no blackout, no duck, no
  // creature moves. A dip and back is enough to make every later darkness a thing he is waiting for.
  let earlyFlickerFired = false;
  let patientUp = false;
  let patientRiseIn = -1;
  const risePatient = (): void => {
    if (patientUp) return;
    patientUp = true;
    patientRiseIn = -1;
    monsters.wake("patient");
  };
  /**
   * The chart wakes him, and the rise itself waits a beat and a half.
   *
   * It used to rise at once if the player happened to be looking at the patient when the chart was
   * read, and from where the paper is read that was the only branch that ever ran: the chart is read
   * on sight, and bed 2 and the patient stand on one line inside ward C, so the aim that reads the
   * chart has him dead centre. A beat written to be missed could not be missed. The delay now always
   * applies, and the note covers it - the note is a full-screen panel, so the player is reading, not
   * watching the bed, and the patient is up by the time it closes.
   */
  const beginPatientRise = (): void => {
    if (patientUp || patientRiseIn >= 0) return;
    patientRiseIn = 1.6;
  };
  let nurseRoundSent = false;
  const startNurseRound = (): void => {
    if (nurseRoundSent) return;
    nurseRoundSent = true;
    monsters.route("nurse", NURSE_ROUND, { loop: true });
  };
  const c12 = new C12Call(app, level.c12Panel, level.c12Face, {
    ring: () => soundscape.playCue("c12-call"),
    beepFirst: () => soundscape.playCue("c12-silence-first"),
    beepFinal: () => soundscape.playCue("c12-silence-final"),
    onRelit: () => {
      if (!c12Warning) return;
      c12Warning.hidden = false;
      c12Warning.textContent = "النداء رجع لوحده";
    },
    // Whether or not he is near enough to read the panel: she comes because the call came back.
    onRelight: () => startNurseRound(),
    isNear: () => player.getPosition().distance(level.c12Panel.getPosition()) < 9
  });

  const stalkerAI = new StalkerAISystem(
    player,
    camera,
    level.stalker,
    level.colliders,
    (damage) => {
      if (health.takeDamage(damage)) {
        injuries.flinch();
        injuries.setHealth(health.currentHealth);
        soundscape.playCue("damage");
        atmosphere.triggerFlicker(0.75);
        dhikr.notify("hurt");
        refreshProgressHud();
      }
    },
    (event) => {
      // His six moments come from where he is, with less tail and a wider pan than the building
      // gets: the room can keep its reverb, but his sting has to arrive from a direction the
      // player can act on. Measured with the shared send, the corridor's tail filled both ears
      // and pulled the pan back to the middle. The cost is about 11 dB less room on those six
      // sounds than everything else carries; 0.07 would put half of it back for about 5 dB of pan.
      soundscape.playCueAt(event, level.stalker.getPosition(), { send: 0.04, width: 1.8, creature: true });
      // The same moment again, from his own position. An unplaced cue tells the player that
      // something happened; a placed one tells him where to look, and the standing rule is that
      // nobody is killed by something he could not see or hear coming. The stalker's own
      // notice, hunt and scare recipes were written for these transitions and never fired,
      // because his moments were routed to the shared cue bus and nothing else.
      if (event === "chase") {
        monsters.voices.cue("stalker", "hunt");
      } else if (event === "attack-windup") {
        // The wind-up is a growl, not the hit: measured 150 ms before the attack, so if both
        // fired the scare the player would hear the same sting twice and the second one would
        // land on the damage.
        monsters.voices.cue("stalker", "hunt");
      } else if (event === "attack") {
        monsters.voices.cue("stalker", "scare");
      } else if (event === "investigate" || event === "search") {
        monsters.voices.cue("stalker", "notice");
      }
      if (event === "chase" || event === "stunned" || event === "attack-windup" || event === "attack") {
        atmosphere.triggerFlicker(event === "attack" ? 0.45 : 1.1);
      }
    }
  );
  defense = new DefenseSystem(app, () => stalkerAI.stunFrom(player.getPosition()));

  /** Forcing the linen store door is loud, and it is the moment Lilian joins the run. */
  const openLinenDoor = (): void => {
    if (!level.linenDoor.entity.enabled) return;
    level.linenDoor.entity.enabled = false;
    level.linenShelf.enabled = false;
    level.linenDoorLeaf.enabled = false;
    level.linenDoor.entity.setPosition(0, -40, 0);
    level.linenShelf.setPosition(0, -40, 0);
    level.linenDoorLeaf.setPosition(0, -40, 0);
    for (const collider of [level.linenDoorCollider, level.linenShelfCollider]) {
      collider.min.set(0, -100, 0);
      collider.max.set(0, -99, 0);
    }
    soundscape.playCueAt("metal", new pc.Vec3(0, 1.0, -30.7));
    atmosphere.triggerFlicker(1.3);
    companion.rescue();
    stalkerAI.disturb(new pc.Vec3(0, 0.95, -30.7));
  };

  /**
   * Chapter 2's first sighting: something crosses the far end of the service passage, once.
   *
   * The passage is 4.2 m wide and 7.9 m long and has no light of its own, which is the only thing
   * in this level built for a silhouette. The body walks across the far end at 1.6 m/s and does not
   * stop, turn, or notice the player - it is going somewhere, which is worse than a monster that
   * comes at you.
   *
   * Three rules, all of them from watching how this kind of beat fails:
   * - THE SOUND LEADS. Footsteps start a second and a half before the body enters, from the dark at
   *   the far end, which turns the player's head toward the passage at the moment it matters.
   * - A BEAT THAT CAN BE MISSED IS NOT SPENT. If the player is looking more than 60 degrees away
   *   when the moment comes, nothing crosses and the sighting stays armed for the next look. The
   *   footsteps still fire, so what he hears is something passing in the dark, not a retry.
   * - THE ANTAGONIST IS NEVER LOST. If he walks out of the passage without it playing, the AI
   *   starts anyway. A sighting that cancels the monster is worse than no sighting.
   */
  const CROSSING = { z: -22.4, fromX: -2.1, toX: 2.1, speed: 1.6, lead: 1.5 };
  let crossingPhase: "off" | "armed" | "lead" | "walk" | "done" = "off";
  let crossingClock = 0;
  const passageDirection = new pc.Vec3();
  const playerForward = new pc.Vec3();
  // THE SIGHTING IS THE ESCALATION, NOT THE FIRST WAKE. He woke on the torch, in the first minute,
  // because a threat the player cannot be hurt by until chapter 2 is not a threat. What the crossing
  // buys him is an escalation: harder chase, and he stops giving the floor back.
  const startStalker = (): void => {
    stalkerAI.escalate();
  };
  const updateFirstSighting = (dt: number, at: pc.Vec3): void => {
    if (crossingPhase === "off" || crossingPhase === "done") return;
    const inPassage = at.z <= -15.3 && at.z >= -23.2 && Math.abs(at.x) <= 2.1;
    if (crossingPhase === "armed") {
      if (!inPassage) {
        // He left without looking. The monster still exists.
        if (at.z > -15.0) {
          crossingPhase = "done";
          startStalker();
        }
        return;
      }
      playerForward.copy(player.forward);
      playerForward.y = 0;
      passageDirection.set(0 - at.x, 0, CROSSING.z - at.z).normalize();
      playerForward.normalize();
      const facing = playerForward.dot(passageDirection);
      if (facing < 0.5) {
        // More than 60 degrees off the passage. He is not looking; do not spend it.
        return;
      }
      crossingPhase = "lead";
      crossingClock = 0;
      for (let step = 0; step < 3; step += 1) {
        window.setTimeout(() => {
          soundscape.playCueAt("footstep", new pc.Vec3(CROSSING.fromX + step * 1.2, 0.05, CROSSING.z));
        }, step * 500);
      }
      return;
    }
    if (crossingPhase === "lead") {
      crossingClock += dt;
      if (crossingClock >= CROSSING.lead) {
        crossingPhase = "walk";
        crossingClock = 0;
        level.stalker.setPosition(CROSSING.fromX, levelFloorAt(CROSSING.fromX, CROSSING.z) + 0.95, CROSSING.z);
        const warning = document.querySelector<HTMLElement>("#threat-warning");
        if (warning) {
          warning.hidden = false;
          warning.textContent = "عدّى قدامي… ومشى في حاله.";
        }
      }
      return;
    }
    crossingClock += dt;
    const x = CROSSING.fromX + CROSSING.speed * crossingClock;
    level.stalker.setPosition(Math.min(x, CROSSING.toX), levelFloorAt(Math.min(x, CROSSING.toX), CROSSING.z) + 0.95, CROSSING.z);
    stalkerModel.setMotion(STALKER.id, "move");
    if (x >= CROSSING.toX) {
      crossingPhase = "done";
      startStalker();
    }
  };

  /**
   * C-12: the empty ward, and the one thing the room has to say.
   *
   * The room has been built since the beginning and deliberately empty - the kit draws the worn
   * rectangle where the beds stood - and nothing in it carried the number or marked the moment.
   * The line says only what he can see and what the transfer manifest already told him: the bed
   * that went down to the laundry stood here. Who moved it, why the call came back, and who
   * answered it from an empty room stay unexplained, which is what the ending is built on.
   */
  const C12_WARD = { minX: 2.4, maxX: 8.7, minZ: -14.6, maxZ: -5.4 };
  let c12RoomLineFired = false;
  let c12RoomLineText = "";
  let c12RoomLineTimer = 0;
  const updateC12Room = (dt: number, at: pc.Vec3): void => {
    if (c12RoomLineTimer > 0) {
      c12RoomLineTimer -= dt;
      const line = document.querySelector<HTMLElement>("#threat-warning");
      if (c12RoomLineTimer <= 0 && line && line.textContent === c12RoomLineText) line.hidden = true;
    }
    if (c12RoomLineFired) return;
    if (at.x < C12_WARD.minX || at.x > C12_WARD.maxX || at.z < C12_WARD.minZ || at.z > C12_WARD.maxZ) return;
    c12RoomLineFired = true;
    c12RoomLineText = "مكان السرير لسه باين في الأرض. C-12 نزل الغسيل.";
    c12RoomLineTimer = 4.5;
    const line = document.querySelector<HTMLElement>("#threat-warning");
    if (line) {
      line.hidden = false;
      line.textContent = c12RoomLineText;
    }
  };

  /**
   * Chapter 3 has a card, two documents and a generator, and nothing that happens.
   *
   * Every other chapter has an event: the sighting, the crawler, the isolation leaf, the call in
   * the ward. The undercroft - the one space every player walks through on the way to everything
   * else - had none, so the middle of the game was a corridor with a card at the top of it.
   *
   * This is not an explanation and not a mechanic: it is what he notices about the corridor, once,
   * and it is deliberately wrong in a way he cannot check. No creature, no Quran, nothing that
   * answers him.
   */
  const UNDERCROFT_CORRIDOR = { minX: -2.1, maxX: 2.1, minZ: -37.9, maxZ: -30.0 };
  let undercroftLineFired = false;
  let undercroftLineText = "";
  let undercroftLineTimer = 0;
  const updateUndercroftLine = (dt: number, at: pc.Vec3): void => {
    if (undercroftLineTimer > 0) {
      undercroftLineTimer -= dt;
      const line = document.querySelector<HTMLElement>("#threat-warning");
      if (undercroftLineTimer <= 0 && line && line.textContent === undercroftLineText) line.hidden = true;
    }
    if (undercroftLineFired) return;
    if (at.x < UNDERCROFT_CORRIDOR.minX || at.x > UNDERCROFT_CORRIDOR.maxX || at.z < UNDERCROFT_CORRIDOR.minZ || at.z > UNDERCROFT_CORRIDOR.maxZ) return;
    undercroftLineFired = true;
    undercroftLineText = "الممر ده أطول من اللي فوق، وأنا مشيت نفس المسافة.";
    undercroftLineTimer = 4.5;
    const line = document.querySelector<HTMLElement>("#threat-warning");
    if (line) {
      line.hidden = false;
      line.textContent = undercroftLineText;
    }
  };

  securityPuzzle = new SecurityPuzzleSystem(
    level.securityDoor,
    level.securityDoorCollider,
    level.colliders,
    level.switches,
    () => {
      soundscape.playCueAt("gate", level.securityDoor.getPosition());
      atmosphere.triggerFlicker(1.6);
      // The six in the roster cannot awaken without a model (the awaken check wants isModelLoaded),
      // but this one is started by the puzzle rather than by the director, so the same rule has to
      // be written here. A stalker still parsing is fine - his mesh arrives and the AI is already
      // running - but one whose parse FAILED would hunt the player invisibly, and nobody would
      // ever learn the level got easier. So a failed parse skips the sighting and says so.
      if (stalkerModel.hasFailed(STALKER.id)) {
        console.error("[stalker] model failed to parse; the first sighting is skipped rather than hunting invisibly");
      } else {
        // THE GATE ARMS THE SIGHTING; IT DOES NOT START THE HUNT.
        //
        // Chapter 2's own card says what is behind this gate, and until now what was behind it was
        // a creature that happened to be standing in the passage - which is not a reveal. The AI
        // starts when the crossing below has finished, or when the player has left the passage
        // without it, so a player who never looks down the corridor still gets his antagonist.
        crossingPhase = "armed";
      }
      dhikr.notify("first-sighting");
    },
    refreshProgressHud
  );
  hiding = new HidingSystem(app, player, flashlight, refreshProgressHud);

  /**
   * Lifting him is a choice with a price and no bar: he walks slower and cannot run, and his feet
   * land more often, which is the noise the crawler's threshold and the stalker's playerNoise
   * already listen to. The body leaves the bed because it is being carried.
   *
   * A named function rather than a block inside the interaction callback, so the capture harness
   * can drive it and read what the game does with it. Pressing E and calling this are the same
   * code path; the only thing a probe skips is the key press.
   */
  const liftYassin = (): void => {
    if (!yassinFound || yassinOutcome === "carried") return;
    yassinOutcome = "carried";
    if (yassinSeat.root) yassinSeat.root.enabled = false;
    yassinSeat.anchor.enabled = false;
    controller.setCarrying(true);
    footsteps.setStrideScale(0.5);
    sayYassin("لو تعبت، سيبني. أنا مش هزعل.");
  };

  interactions = new InteractionSystem(app, camera, player, level.pickups, (target) => {
    if (target.kind === "interactive") {
      if (target.id === "garage-shutter") {
        setShutter(!shutterClosed);
      } else if (target.id === "isolation-door") {
        // A door that will not open has to sound like a door that will not open. The handle moves,
        // the weight of it lands, and then it says why - the same two steps the security gate takes.
        soundscape.playCueAt("door-locked", target.entity.getPosition());
        sayIsolation("مش هيفتح. اللي قفله لسه برّه.");
      } else if (target.id === "ward-door") {
        setWardDoor(!wardDoorClosed);
      } else if (target.id === "c12-panel") {
        c12.silence();
      } else if (target.id === "linen-door") {
        openLinenDoor();
      } else if (target.id === "hide-wardrobe" || target.id === "hide-under-bed") {
        hiding?.toggle(target);
      } else if (
        target.id === "checkpoint-start" ||
        target.id === "checkpoint-security" ||
        target.id === "checkpoint-service" ||
        target.id === "checkpoint-undercroft"
      ) {
        const saved = persistCheckpoint(target.id);
        if (!saved) {
          const warning = document.querySelector<HTMLElement>("#threat-warning");
          if (warning) {
            warning.hidden = false;
            warning.textContent = "الحفظ فشل — كمّل بحرص";
          }
        }
      } else if (target.id === "control-breaker") {
        // One throw, and it stays thrown: the panel is a step the chain reads, not a toggle.
        if (!progress.breakerThrown) {
          progress.breakerThrown = true;
          const tip = app.root.findByName("Control_BreakerLever_Tip");
          if (tip) {
            const p = tip.getPosition();
            tip.setPosition(p.x, p.y - 0.14, p.z);
          }
          // Done, so the prompt stops offering a step that is behind him.
          if (breakerTarget) breakerTarget.done = true;
          soundscape.playCueAt("power", target.entity.getPosition());
          atmosphere.triggerFlicker(0.9);
          const warning = document.querySelector<HTMLElement>("#threat-warning");
          if (warning) { warning.hidden = false; warning.textContent = "القاطع اتسحب — المحطة بقت تستجيب"; }
          refreshProgressHud();
        } else {
          const warning = document.querySelector<HTMLElement>("#threat-warning");
          if (warning) { warning.hidden = false; warning.textContent = "القاطع مسحوب خلاص"; }
        }
      } else if (target.id === "yassin-carry") {
        liftYassin();
      } else if (target.id === "lower-store-door") {
        if (companion.isPresent) {
          yassinFound = true;
          yassinOutcome = "waiting";
          companionVoice.say("yassin");
          // THE DOOR OPENS. It used to be disabled, moved away and its collider parked outside
          // the level, so that nobody had to look at an empty room - and the room is not empty
          // any more. Every trigger above is unchanged: the line, the note, the flag.
          //
          // The leaf is a box centred on its own origin, so swinging it means moving that centre
          // round the hinge rather than rotating in place. Hinge is the far jamb at z -51.375.
          const hingeZ = -51.375;
          const swing = (-100 * Math.PI) / 180;
          const offsetZ = -50.8 - hingeZ;
          level.lowerStoreDoor.setPosition(
            -2.52 + offsetZ * Math.sin(swing),
            UNDERCROFT_FLOOR_Y + 1.2,
            hingeZ + offsetZ * Math.cos(swing)
          );
          level.lowerStoreDoor.setEulerAngles(0, -100, 0);
          // The collider is a plain {min, max} record in a static array: moving the entity does not
          // move the box the player is stopped by, so it is parked outside the level exactly as the
          // linen door's is. What changes is that the doorway itself is now walkable.
          level.lowerStoreDoorCollider.min.set(0, -100, 0);
          level.lowerStoreDoorCollider.max.set(0, -99, 0);
          showStoryNote(
            "المخزن التحتي // سرير ١",
            "الباب استجاب.\n\nياسين على طرف آخر سرير. صاحي، بس خفيف قوي ومش قادر يقف لوحده.\n\nليليان ما قالتش حاجة شوية. بعدين قالت اسمه، وبعدين سألته يقدر يمشي ولا لأ.\n\nتلاتة مننا يطلعوا من الأوضة دي، ولا حد يطلع."
          );
        } else {
          showStoryNote(
            "المخزن التحتي // الباب",
            "قولت اسم قريته على ورق بس.\n\nحاجة على الناحية التانية بطلت تتحرك. بعد شوية رد صوت، رفيع، ومن زمان ما اتكلمش.\n\nالباب ما فتحتوش."
          );
        }
      } else if (target.id === "records-ledger") {
        // Mission one: she reads the ledger, he cannot.
        if (companion.isPresent) {
          companionVoice.say("file");
          showStoryNote(
            "دفتر الدخول // عنبر C",
            "ياسين ح. — ٢٠ — اتسجل ١١/١٢، عنبر C، سرير ٤.\nاتنقل ١٤/١٢ للمخزن التحتي. باسم: س. فهمي.\nمفيش خروج مسجل. ومفيش شهادة وفاة.\n\nليليان قريت الشيفرة بصوت عالي مرتين. المرة التانية كانت أهدى من الأولى."
          );
        } else {
          showStoryNote(
            "دفتر الدخول // عنبر C",
            "ياسين ح. — ٢٠ — اتسجل ١١/١٢ … اتنقل ١٤/١٢ …\nالمكان والتوقيع مكتوبين بشيفرة مش بعرف أقراها. أخدت الورقة معايا."
          );
        }
      } else if (target.id === "generator-console") {
        if (!securityPuzzle?.doorOpen) {
          const warning = document.querySelector<HTMLElement>("#threat-warning");
          if (warning) { warning.hidden = false; warning.textContent = "المحطة مقفولة — افتح بوابة الأمن الأول"; }
        } else if (!progress.hasGeneratorFuse) {
          const warning = document.querySelector<HTMLElement>("#threat-warning");
          if (warning) { warning.hidden = false; warning.textContent = "الفيوز مش موجود — دوّر في غرفة المولّد"; }
        } else if (!progress.breakerThrown) {
          // The step has a slot in the chain and a line of its own, so a player who walks past the
          // control room is told what he has not done and where it is, instead of pressing a console
          // that silently does nothing.
          const warning = document.querySelector<HTMLElement>("#threat-warning");
          if (warning) { warning.hidden = false; warning.textContent = "القاطع لسه مرفوع — اسحبه في غرفة التحكم"; }
        } else {
          progress.substationOnline = true;
          soundscape.playCueAt("power", target.entity.getPosition());
          ambience.setPower(true);
          atmosphere.triggerFlicker(1.8);
          const warning = document.querySelector<HTMLElement>("#threat-warning");
          if (warning) { warning.hidden = false; warning.textContent = "المحطة شغالة — باب الطوارئ بقى شغال"; }
        }
      } else if (target.id === "hospital-exit") {
        if (progress.substationOnline) {
          // The door is conditional on her, so every branch below is one of the ways that
          // condition can be met or missed. None of them is silent: a gate the player cannot
          // read is the same as a wall.
          const warning = document.querySelector<HTMLElement>("#threat-warning");
          const say = (line: string): void => {
            if (!warning) return;
            warning.hidden = false;
            warning.textContent = line;
          };
          if (companion.isPresent && !yassinFound) {
            // Leaving her is an act, not a corridor. The first press explains and puts the step on
            // the list; a second press abandons her only after the warning has been up long enough
            // to read, so a hurried double-tap cannot lose her by accident.
            const insisted = yassinRequired && Date.now() - exitWarningAt >= EXIT_INSIST_MS;
            if (insisted) {
              companion.leave();
              if (!companion.hasMet) {
                // A player who never opened the store is not told he lost someone. He gets a sound
                // he cannot place, and then the panel gives him the fact that explains it - in that
                // order, which is the only order the pair works in.
                say("صوت باب بيتقفل ورايا. مش اللي في إيدي.");
                window.setTimeout(() => {
                  applyEnding(true, companion.hasMet);
                  escaped = true;
                  soundscape.playCueAt("escape", target.entity.getPosition());
                  refreshProgressHud();
                }, 1200);
              } else {
                applyEnding(true, companion.hasMet);
                escaped = true;
                soundscape.playCueAt("escape", target.entity.getPosition());
                refreshProgressHud();
              }
            } else {
              // Names the place, says a man is behind a door in it, and puts it on the list, so
              // the information cannot be missed even if the ledger was never read.
              yassinRequired = true;
              exitWarningAt = Date.now();
              say("المخزن التحتي جنب الباب. فيه راجل ورا باب مقفول. مش هخرج وأنا سايبه.");
            }
          } else if (companion.isPresent && !companion.isDead && companion.distanceToPlayer() >= 10) {
            // Alive and behind him: he walked too fast, which is not the same as losing her.
            say("ليليان لسه ورا. استناها تقرب");
          } else if (companion.isPresent) {
            exitPosition = { x: target.entity.getPosition().x, y: target.entity.getPosition().y, z: target.entity.getPosition().z };
            openExitChoice();
          } else {
            // Two ways to arrive here alone: she died, or the linen store was never opened. They
            // share the ending line - the C-12 call stopping is the same fact - but not the body,
            // because a run where he never met her must not tell him about someone who was never
            // with him. A player who never met her also gets a beat first: a sound he cannot place,
            // and then the panel that explains it. There is nobody for him to insist about, so the
            // line lives here rather than on a second press he will never make.
            if (!companion.hasMet) {
              say("صوت باب بيتقفل ورايا. مش اللي في إيدي.");
              window.setTimeout(() => {
                applyEnding(true, false);
                escaped = true;
                soundscape.playCueAt("escape", target.entity.getPosition());
                refreshProgressHud();
              }, 1200);
            } else {
              applyEnding(true, true);
              escaped = true;
              soundscape.playCueAt("escape", target.entity.getPosition());
              refreshProgressHud();
            }
          }
        } else {
          const warning = document.querySelector<HTMLElement>("#threat-warning");
          if (warning) {
            warning.hidden = false;
            warning.textContent = "الباب مقفول — رجّع كهربا المحطة الأول";
          }
        }
      } else {
        // A door that will not open has to sound like a door that will not open, not like a
        // dead input: the handle moves, the weight of it lands, and then it says what it needs.
        //
        // The gate used to do the first two and say nothing at all. A player who reached it before
        // finding the key pressed it and got an empty HUD - no line, no hint, no note - which reads
        // as a game that has stopped working rather than as a lock. The emergency exit already
        // names its requirement in the same situation («الباب مقفول — رجّع كهربا المحطة الأول»),
        // so this is that sentence for this door, and it names the key rather than the puzzle: the
        // order is the switches' business and they put it on screen themselves once he has the key.
        if (target.id === "security-door" && !progress.hasUtilityKey) {
          soundscape.playCueAt("door-locked", target.entity.getPosition());
          const warning = document.querySelector<HTMLElement>("#threat-warning");
          if (warning) {
            warning.hidden = false;
            warning.textContent = "الباب مقفول — محتاج مفتاح الخدمة من محطة التمريض";
          }
        }
        securityPuzzle?.interact(target.id, progress.hasUtilityKey);
      }
      refreshProgressHud();
      return;
    }

    soundscape.playCueAt("pickup", target.entity.getPosition());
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
      case "battery-gate":
      case "battery-generator":
      case "battery-records":
      case "battery-vestibule":
        progress.batteriesCollected += 1;
        flashlight.addCharge(32);
        break;
      case "flare":
        defense?.addCharges(2);
        break;
      case "medkit": {
        const restored = health.heal(40);
        // A kit that does nothing and says nothing is how a player decides the game is broken.
        // heal() returns what it actually restored, so a full-health press can say why.
        if (restored === 0) {
          const warning = document.querySelector<HTMLElement>("#threat-warning");
          if (warning) {
            warning.hidden = false;
            warning.textContent = "الصحة كاملة — مفيش حاجة تتصلح";
          }
        }
        break;
      }
      case "generator-fuse":
        progress.hasGeneratorFuse = true;
        dhikr.notify("found");
        break;
      case "patient-note":
        showStoryNote("ورقة مريض // عنبر A", "نقّلوا مرضى الليل تحت بعد ما النور بدأ يرد علينا. الطاقم بيقول مشكلة في الأسلاك. أنا سامع المولّد بيقف كل ما حد يتكلم.");
        break;
      case "incident-report":
        showStoryNote("تقرير حادثة // المحطة", "انقطاع الكهربا مش من العاصفة. القاطع الرئيسي اتفتح بالإيد من المحطة اللي تحت. دخول الطاقم ممنوع لحد ما شبكة الطوارئ ترجع.");
        break;
      case "night-shift-log":
        showStoryNote("سجل الوردية الليلية // محطة التمريض", "03:14 — نداء الغرفة C-12 اشتغل لوحده. الغرفة فاضية من ساعة ما نقلوا سريرها لتحت. فصلت النداء من اللوحة، لكنه رجع بعد دقايق. مع النداء التالت، حد رد عليه من جوه الأوضة، والمولد وقف في نفس اللحظة.\n\nملاحظة بخط اليد: محدش يفتح باب الخدمة قبل ما الأمن يرجع.");
        break;
      case "transfer-manifest":
        showStoryNote("سجل نقل // الغسيل", "نقلنا ١١ مريض من العنابر للدور اللي تحت في تلات ساعات. القايمة اللي كتبها السواق بتقول ١٤ سرير. سرير C-12 نزل الغسيل بدل ما ينزل معاهم، وفضل مركون جنب الغسالات لحد ما وردية الصبح جت. محدش عرف يقول مين شاله من العنبر.");
        break;
      case "isolation-card":
        showStoryNote("بطاقة عزل // الأرشيف", "الاسم: م. عبد الحميد. غرفة العزل. ملاحظة الطبيب: بيسمع حاجة في الليل، وبيقفل الباب على نفسه من جوه. مكتوب إنه خرج قبل الإخلاء بيومين. البطاقة لسه معلّقة على الباب، والسرير متسوّى، والقفل متقفل من جوه.");
        break;
      case "security-revision":
        showStoryNote("سجل أمن // غرفة التحكم", "الكاميرا ٤ اللي على باب الخدمة اتظبطت الساعة ٢:٤٠ تشوف ناحية السلم بدل الباب. اللي عدّل الجدول كتب اسمه، والاسم مش من وردية الليل. الكاميرا فضلت شغالة لحد ٣:٥٥، وبعد كده الشاشة بقت سودا ومحدش سجّل إنه صلّحها.");
        break;
      case "maintenance-audio":
        showStoryNote("تسجيل صيانة // المولّد", "تفريغ تسجيل من موبايل، مش من دفتر الصيانة. الراجل بيقول إن المولّد بيفصل مع الكلام، مش مع أي حمل. كل مرة كان حد يتكلم، النور كان بيقع في نفس اللحظة. بيقول إنه سجّل صوته هو قبل ما يمشي.");
        break;
      case "sluice-note":
        showStoryNote("ملاحظة عامل الغسيل // الغسيل", "الحاجة بتنزل من الشوت لوحدها بالليل. محدش فوق يبعت حاجة، وأنا سادد الشوت بقفل من جوه.\n\nالصبح لقيت القفل مفتوح، والبلاعة اللي في نص الأرض مليانة مية ووحل، وأثر بيتسحب من تحت الشوت لحد البلاعة.\n\nمش أثر جزمة. أوسع من كده، وأقرب للأرض.");
        break;
      case "shift-roster":
        showStoryNote("جدول الوردية // محطة التمريض", "وردية ليل ١١/١٢: س. فهمي، ن. عبد الله، م. رشدي.\nوردية ١٢/١٢: نفس التلاتة، ونفس التوقيع.\n١٣/١٢: الورقة اتعدلت بالقلم، والاسم الرابع مكتوب في خانة اللي بيغطي بدل حد.\n\nبعد الإخلاء بيومين، عربة الأدوية في محطة التمريض كانت مرتبة، والأدراج مفتوحة، والكميات مظبوطة زي ما الوردية بتسيبها.");
        break;
      case "observation-chart":
        beginPatientRise();
        showStoryNote("ورقة مراقبة // عنبر A، سرير ٢", "سرير ٢ بيعتذر كل مرة ينده على الوردية. النهاردة اعتذر تلات مرات على النداء اللي هو مش عامله.\n\nطلب الباب يفضل مفتوح شوية، وقال إنه بيسمع حد بيعدّي في الممر وبيرجع، ومش عايز يقفل عليه.\n\nالساعة ٠٢:٤٠، السرير فاضي، والشرشفة مطوية، والباب مفتوح زي ما هو طلبه.");
        break;
      case "garage-note":
        showStoryNote(
          "الجراج // القاطع",
          "القاطع هنا، على الحيطة، ومقبضه لسه في نص الفتحة. الإيد اللي سحبته ما رجّعتهوش، وسابت أثرها على المعدن. إيد صغيرة، ومش إيد حد شغال.\n\nوفوق، في آخر المطلع، باب الحريق متسند بحاجة من بره."
        );
        break;
      case "c12-handset":
        showStoryNote(
          "الغرفة C-12 // السماعة",
          "رفعت السماعة. سمعت الأوضة اللي أنا واقف فيها، نفس صوت النور اللي بيطن.\n\nوبعدين سمعت نفسي بيتنفس. بس متأخر خطوة، زي حد بيرد ورايا."
        );
        break;
      case "reception-log":
        showStoryNote("سجل مكالمات الاستقبال // محطة التمريض", "الخط الداخلي ٧ رن الساعة ٠٣:٠٥. الرقم ده في الممر، جنب العنابر، ومفيش عليه تليفون من سنة.\n\nرفعت السماعة، سمعت نفس. مفيش كلام، ومفيش صوت خلفية. النفس كان منتظم ومش متعب، وقريب من السماعة قوي، زي حد واقف جنبي مش في آخر الممر.\n\nبعدها بشوية كلمت واحد تاني في السماعة. لمبة الممر اللي عند الرقم ده خفت مع الكلام، ورجعت بعد ثانيتين.");
        break;
      default:
        break;
    }
    refreshProgressHud();
  }, level.colliders);

  // ---- Switching characters -------------------------------------------------
  let controllingCompanion = false;
  const statusLine = document.querySelector<HTMLElement>("#status");
  const loadingScreen = document.querySelector<HTMLElement>("#loading-screen");
  const switchButton = document.querySelector<HTMLButtonElement>("#companion-switch");
  const refreshSwitchButton = (): void => {
    if (!switchButton) return;
    switchButton.hidden = !companion.isPresent;
    switchButton.textContent = controllingCompanion ? "العب بليل" : "العب بليليان";
    switchButton.setAttribute("aria-pressed", String(controllingCompanion));
  };
  const canSwitch = (): boolean => {
    if (!companion.isPresent || companion.isDowned) return false;
    if (stalkerAI.currentState === "chase") return false;
    return controllingCompanion || companion.distanceToPlayer() < 3.4;
  };
  const setControl = (asCompanion: boolean): void => {
    if (asCompanion && !canSwitch()) return;
    controllingCompanion = asCompanion;
    const target = asCompanion ? level.companion : player;
    followCamera.setTarget(target);
    interactions?.setActor(target);
    companion.setPlayerControlled(asCompanion);
    if (statusLine) {
      statusLine.textContent = asCompanion
        ? "بتمشي بليليان — مش معاها كشاف ومش بتعرف تجري · ارجع بزرار التبديل"
        : "بتمشي بليل";
    }
    refreshSwitchButton();
  };
  const toggleControl = (): void => setControl(!controllingCompanion);

  /**
   * The survivor's verb: hold still and stop breathing.
   *
   * The bible gives the stalker one answer - held breath - and until now that verb belonged to
   * Lilian: it only armed while the player was controlling her. So the creature that hunts the
   * survivor, and the only one in the game that can kill him, had no answer attached to him at all.
   * The key now holds whichever body is being controlled: his breath by default, hers while she is
   * driven. Sight is not affected, only sound - the stalker hears him, and it does not see less.
   *
   * It is a short resource and not a toggle: about four and a half seconds, refilling in six. A
   * hold that costs nothing is a crouch button, and a hold you can keep for a whole room is a
   * switch that turns the stalker off.
   */
  const BREATH_HOLD_SECONDS = 4.5;
  const BREATH_REFILL_SECONDS = 6;
  let holdingBreath = false;
  let breathLeft = 1;
  const breathActive = (): boolean => holdingBreath && breathLeft > 0;
  /**
   * The one place the hold changes state, so the key and the dock button cannot drift apart.
   *
   * The lines are device-neutral on purpose: they used to say «سيب B», which is an instruction to
   * a device he is not holding. On his phone the only way to reach this verb is the button below,
   * and a line that names a key is a line that tells him the game was built for someone else.
   */
  const setHoldingBreath = (down: boolean): void => {
    holdingBreath = down;
    if (!statusLine) return;
    if (controllingCompanion) {
      statusLine.textContent = breathActive()
        ? "ماسكة نفسها — الصوت مش بيوصلها · سيبه وارجع خده"
        : "بتمشي بليليان — مش معاها كشاف ومش بتعرف تجري · ارجع بزرار التبديل";
    } else if (holdingBreath) {
      statusLine.textContent = breathActive()
        ? "حابس نفسك — الصوت مش بيوصله · سيبه وارجع خده"
        : "خلاص نفسك — سيبه وارجع خده";
    }
  };
  const breathKey = (down: boolean) => (event: KeyboardEvent): void => {
    if (event.code !== "KeyB") return;
    setHoldingBreath(down);
  };
  const handleBreathDown = breathKey(true);
  const handleBreathUp = breathKey(false);
  window.addEventListener("keydown", handleBreathDown);
  window.addEventListener("keyup", handleBreathUp);
  /**
   * The dock button for the breath, and it is a HOLD, not a tap.
   *
   * The verb is a hold: press and keep pressing, release to take the breath back. A tap that
   * toggled would be a different mechanic wearing the same name, and the dock already has a toggle
   * for the torch, so the difference would be invisible until it mattered. Pointer capture keeps
   * the release reliable when the thumb slides off the button mid-hold, which on a phone is how a
   * hold usually ends.
   */
  const breathButton = document.querySelector<HTMLButtonElement>("#breath-action");
  if (breathButton) {
    const pressBreath = (event: PointerEvent): void => {
      event.preventDefault();
      try {
        breathButton.setPointerCapture(event.pointerId);
      } catch {
        // A capture that fails still leaves the hold working; it only costs the slide-off release.
      }
      breathButton.dataset.holding = "true";
      setHoldingBreath(true);
    };
    const releaseBreath = (): void => {
      delete breathButton.dataset.holding;
      setHoldingBreath(false);
    };
    breathButton.addEventListener("pointerdown", pressBreath);
    breathButton.addEventListener("pointerup", releaseBreath);
    breathButton.addEventListener("pointercancel", releaseBreath);
    breathButton.addEventListener("lostpointercapture", releaseBreath);
    breathButton.addEventListener("contextmenu", (event) => event.preventDefault());
  }
  const handleSwitchKey = (event: KeyboardEvent): void => {
    if (event.code !== "Tab") return;
    event.preventDefault();
    toggleControl();
  };
  window.addEventListener("keydown", handleSwitchKey);
  switchButton?.addEventListener("click", toggleControl);
  refreshSwitchButton();

  inventory = new InventorySystem(app, () => ({
    hasFlashlight: flashlight.hasFlashlight,
    flashlightCharge: flashlight.batteryPercent,
    hasUtilityKey: progress.hasUtilityKey,
    batteriesCollected: progress.batteriesCollected,
    flashCharges: defense?.charges ?? 0,
    health: health.currentHealth
  }));

  checkpoints = new CheckpointSystem(player);
  persistCheckpoint = (id: string): boolean => checkpoints?.save(id, {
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
    breakerThrown: progress.breakerThrown,
    substationOnline: progress.substationOnline,
    // Met, not present and not dead: the walk-away death kills her before he ever sees her, so
    // deriving this from her state is how the ending came to tell him about someone he never met.
    companionMet: companion.hasMet,
    companionDead: companion.isDead
  }) === true;
  const savedRun = checkpoints.load();
  if (savedRun) {
    checkpoints.restorePlayer(savedRun);
    progress.hasUtilityKey = savedRun.hasUtilityKey;
    progress.batteriesCollected = savedRun.batteriesCollected;
    progress.hasGeneratorFuse = savedRun.hasGeneratorFuse ?? false;
    progress.breakerThrown = savedRun.breakerThrown ?? false;
    progress.substationOnline = savedRun.substationOnline ?? false;
    health.restoreHealth(savedRun.health);
    flashlight.restoreState(savedRun.flashlightOwned, savedRun.flashlightCharge);
    defense.restoreCharges(savedRun.flashCharges);
    interactions.restoreCollectedPickupIds(savedRun.collectedPickupIds);
    securityPuzzle.restoreProgress(savedRun.powerRestored, savedRun.doorOpen);
    // Met first, then dead: a restored death may belong to a companion still in the store, and
    // forcing it is what stops her coming back alive behind a door he can open again.
    if (savedRun.companionMet) companion.markMet();
    if (savedRun.companionDead) companion.markDead(true);
  }

  refreshProgressHud();

  // Two endings, and the panel says which one he got. A run that ends without her closes on a
  // different line and a different body: it is an ending that costs something, not a failure
  // screen, and nothing about the objectives changes.
  const victoryLine = document.querySelector<HTMLElement>("#victory-line");
  const victoryBody = document.querySelector<HTMLElement>("#victory-body");
  const VICTORY_BODY_WITH_HER = "باب الطوارئ اتفتح. المستشفى سكت وراك.";
  // The old line said he came out alone and then the next sentence said the two of them came out,
  // which is a contradiction rather than tension. It now says he came out without her, which is
  // what the ending is actually about.
  const VICTORY_BODY_ALONE = "باب الطوارئ اتفتح. طلعت من غيرها، واللي كان معايا فضل جوه.";
  const VICTORY_BODY_NEVER_FOUND = "باب الطوارئ اتفتح. طلعت من غيرها، والباب قفل على اللي جوه.";
  // What became of the man in the store. Never shown when the door was never opened: a player who
  // never met him is not told about him.
  const YASSIN_CARRIED = "شلت ياسين. مشيت بالراحة، وسمعوني، وطلعنا.";
  const YASSIN_LEFT = "ياسين فضل جوه. أنا اللي قفلت الباب.";
  /**
   * The closing body for one of the three endings, with his outcome appended.
   *
   * A pure function so the text can be read without ending the run - the harness checks the line
   * the player would be shown, which is the only part of the ending a probe can verify honestly.
   */
  function closingBody(alone: boolean, sheDied = false): string {
    const body = !alone
      ? VICTORY_BODY_WITH_HER
      : sheDied ? VICTORY_BODY_ALONE : VICTORY_BODY_NEVER_FOUND;
    // His outcome colours the close of whichever of the three the player reached; it is not a
    // fourth ending, so it is appended and never replaces the body.
    const yassin = yassinOutcome === "carried"
      ? YASSIN_CARRIED
      : yassinOutcome === "waiting" ? YASSIN_LEFT : "";
    return yassin ? `${body} ${yassin}` : body;
  }
  function applyEnding(alone: boolean, sheDied = false): void {
    if (victoryLine) victoryLine.textContent = alone ? ENDING_LINE_ALONE : ENDING_LINE;
    if (victoryBody) victoryBody.textContent = closingBody(alone, sheDied);
  }
  applyEnding(false);

  const newRunButton = document.querySelector<HTMLButtonElement>("#new-run");
  const handleNewRun = (): void => {
    checkpoints?.clear();
    window.location.reload();
  };
  newRunButton?.addEventListener("click", handleNewRun);

  // The simulation advances in fixed steps, not in whatever the last frame happened to take.
  //
  // PlayCanvas clamps dt to app.maxDeltaTime (0.1 s, ten frames a second) before it ever reaches
  // this function, so below ten fps the whole game advanced at half speed or worse: the character
  // covered less ground per second, the camera turned slower, and a phone that had dropped to six
  // frames a second was not dropping frames, it was playing the game in slow motion. That is the
  // difference between "choppy" and "slow", and he said slow. Sub-stepping keeps one second of
  // play one second long down to SUBSTEP resolution; the cap on catch-up is what stops a slow
  // frame from asking for more simulation than the next frame can afford.
  /**
   * Chapter 5's beat: the room that was locked from the inside.
   *
   * The bay's card says a man heard something at night, locked himself in, and was gone two days
   * before the evacuation. Every fact in it is delivered by paper today, in the one chapter of the
   * seven with no creature, no cue and nothing that happens. This is the same fact delivered by the
   * door: he walks in, the leaf shuts behind him, a bolt turns on the far side, and nine seconds
   * later it opens on its own onto an empty archive.
   *
   * It cannot trap him. The leaf opens on a timer whatever he does, because a lock a player can be
   * stuck behind is a soft-lock and this room's fact is not that the man was trapped - it is that
   * he locked himself in and it did not help. The swing also holds if he is standing in the door
   * band, so the leaf can never close on him.
   */
  const ISOLATION_BAY = {
    minX: 6.6, maxX: 10.1, minZ: -37.5, maxZ: -31.8,
    doorZ: -34.6, hingeX: 6.6, hingeZ: -34.025, reach: 0.575
  };
  const ISOLATION_SHUT_SECONDS = 1.1;
  const ISOLATION_LOCKED_SECONDS = 9.0;
  const ISOLATION_OPEN_SECONDS = 1.4;
  let isolationPhase: "idle" | "locking" | "locked" | "opening" | "done" = "idle";
  let isolationClock = 0;
  const isolationWarning = document.querySelector<HTMLElement>("#threat-warning");
  let isolationLineText = "";
  let isolationLineTimer = 0;
  const sayIsolation = (text: string): void => {
    if (!isolationWarning) return;
    isolationWarning.hidden = false;
    isolationWarning.textContent = text;
    isolationLineText = text;
    isolationLineTimer = 4.5;
  };
  const placeIsolationLeaf = (angle: number): void => {
    const rad = (angle * Math.PI) / 180;
    level.isolationLeaf.setPosition(
      ISOLATION_BAY.hingeX + ISOLATION_BAY.reach * Math.cos(rad),
      UNDERCROFT_FLOOR_Y + 1.2,
      ISOLATION_BAY.hingeZ - ISOLATION_BAY.reach * Math.sin(rad)
    );
    level.isolationLeaf.setEulerAngles(0, angle, 0);
  };
  const isolationCollider = (shut: boolean): void => {
    const box = level.isolationLeafCollider;
    if (shut) {
      box.min.set(ISOLATION_BAY.hingeX - 0.15, UNDERCROFT_FLOOR_Y, ISOLATION_BAY.doorZ - ISOLATION_BAY.reach);
      box.max.set(ISOLATION_BAY.hingeX + 0.15, UNDERCROFT_FLOOR_Y + 2.4, ISOLATION_BAY.doorZ + ISOLATION_BAY.reach);
    } else {
      box.min.set(0, -100, 0);
      box.max.set(0, -99, 0);
    }
  };
  isolationCollider(false);
  // THE REFUSAL IS PART OF THE BEAT, NOT AN EXTRA ON TOP OF IT.
  //
  // A leaf that will not open and does nothing when pressed reads as a dead input for the whole
  // nine seconds it is shut, and nine seconds is long enough to be sure it is broken. The press is
  // the moment he learns the door is held, and that it is held from the other side. One target,
  // one line, spoken through the same status line the beat already uses so it clears itself the
  // way the beat's own lines do: only if its own text is still up.
  const isolationTarget: import("./systems/InteractionSystem").PickupTarget = {
    id: "isolation-door",
    entity: level.isolationLeaf,
    prompt: "افتح باب العزل",
    radius: 2.6,
    kind: "interactive",
    done: true
  };
  level.pickups.push(isolationTarget);
  const updateIsolationBeat = (dt: number, at: pc.Vec3): void => {
    if (isolationLineTimer > 0) {
      isolationLineTimer -= dt;
      if (isolationLineTimer <= 0 && isolationWarning && isolationWarning.textContent === isolationLineText) {
        isolationWarning.hidden = true;
      }
    }
    if (isolationPhase === "done") return;
    const inBay = at.x > ISOLATION_BAY.minX && at.x < ISOLATION_BAY.maxX && at.z > ISOLATION_BAY.minZ && at.z < ISOLATION_BAY.maxZ;
    const inDoorBand = at.x > 6.2 && at.x < 7.05 && at.z > ISOLATION_BAY.doorZ - 0.9 && at.z < ISOLATION_BAY.doorZ + 0.9;
    if (isolationPhase === "idle") {
      // A player being hunted is not given a door shutting behind him: the beat is a fright, and
      // adding it to a chase is the one way it can kill him.
      const busy = monsters.status.some((entry) => entry.state === "hunt" || entry.state === "scare");
      if (inBay && !inDoorBand && !busy) {
        isolationPhase = "locking";
        isolationClock = 0;
        isolationTarget.done = false;
        soundscape.playCueAt("gate", level.isolationLeaf.getPosition());
      }
      return;
    }
    if (isolationPhase === "locking") {
      if (inDoorBand) return;
      isolationClock += dt;
      const t = Math.min(1, isolationClock / ISOLATION_SHUT_SECONDS);
      placeIsolationLeaf(90 * t);
      if (t >= 1) {
        isolationPhase = "locked";
        isolationClock = 0;
        isolationCollider(true);
        soundscape.playCueAt("metal", level.isolationLeaf.getPosition());
        sayIsolation("قفل الباب. من بره. وأنا اللي جوه.");
      }
      return;
    }
    if (isolationPhase === "locked") {
      isolationClock += dt;
      if (isolationClock >= ISOLATION_LOCKED_SECONDS) {
        isolationPhase = "opening";
        isolationClock = 0;
        isolationTarget.done = true;
        soundscape.playCueAt("metal", level.isolationLeaf.getPosition());
      }
      return;
    }
    isolationClock += dt;
    const t = Math.min(1, isolationClock / ISOLATION_OPEN_SECONDS);
    placeIsolationLeaf(90 * (1 - t));
    if (t >= 1) {
      isolationPhase = "done";
      isolationCollider(false);
      soundscape.playCueAt("gate", level.isolationLeaf.getPosition());
      sayIsolation("اتفتح لوحده. أنا مش قاعد هنا أستنى.");
    }
  };

  /**
   * Chapter 4's beat: the room that is not empty when you walk in.
   *
   * The laundry's own trace is in the sluice note - something comes down the chute, the drain was
   * full, and there is a drag mark from under the chute to the drain that is wider than a boot and
   * closer to the floor. The room has the chute, the drain and the C-12 bed; what it did not have
   * was a moment. The crawler was awake before the player reached the door, so the room's only
   * event was the generic loop.
   *
   * Now it is held under the chute. The player walks in to a room that reads empty, comes within
   * three metres of the bed - the chapter's own object, a hospital bed in a laundry - and hears
   * something come down a chute that has no upper floor. One and a half seconds later the thing
   * that makes the drag mark is on its feet. The rise is the fairness: at 5.7 m and 3.1 m/s it
   * needs 1.4 s to close on him and he needs 1.0 s to reach the bed.
   *
   * If he never goes near the bed, ten seconds in the room releases it anyway, so a player who
   * walks in and stands still does not leave a sleeping creature behind him for the rest of the run.
   *
   * POSITION-TRIGGERED, NOT SIGHT-TRIGGERED. Measured by the placement guard: from the chute his
   * eye sits 0.36 m above the undercroft floor and the washing machines block the line to the bed -
   * 0.45 m of clear line toward a trigger 2.7 m away. He does not see the player arrive and this
   * beat must never assume he did: the room releases him on the player's position, the sound comes
   * from the chute whatever he can see, and everything after the rise is driven by the director's
   * own hunt, not by this beat. The player's side of it is intact - from the door he is visible
   * under the chute before he moves, which is the rule this project actually keeps.
   */
  const LAUNDRY_BEAT = {
    bedX: -8.9, bedZ: -29.6, chuteX: CRAWLER_CHUTE_SPAWN.x, chuteZ: CRAWLER_CHUTE_SPAWN.z,
    minX: -11.1, maxX: -2.1, minZ: -33.4, maxZ: -26.6
  };
  const LAUNDRY_RISE_SECONDS = 1.5;
  const LAUNDRY_FALLBACK_SECONDS = 10;
  let laundryPhase: "idle" | "rise" | "done" = "idle";
  let laundryClock = 0;
  let laundryInside = 0;
  monsters.hold("crawler");
  const crawlerBody = monsters.entityFor("crawler");
  if (crawlerBody) {
    crawlerBody.setPosition(LAUNDRY_BEAT.chuteX, UNDERCROFT_FLOOR_Y, LAUNDRY_BEAT.chuteZ);
  }
  const updateLaundryBeat = (dt: number, at: pc.Vec3): void => {
    if (laundryPhase === "done") return;
    const inside = at.x > LAUNDRY_BEAT.minX && at.x < LAUNDRY_BEAT.maxX && at.z > LAUNDRY_BEAT.minZ && at.z < LAUNDRY_BEAT.maxZ;
    if (!inside) return;
    if (laundryPhase === "idle") {
      laundryInside += dt;
      const nearBed = Math.hypot(at.x - LAUNDRY_BEAT.bedX, at.z - LAUNDRY_BEAT.bedZ) <= 3.0;
      if (nearBed || laundryInside >= LAUNDRY_FALLBACK_SECONDS) {
        laundryPhase = "rise";
        laundryClock = 0;
        soundscape.playCueAt("metal", new pc.Vec3(LAUNDRY_BEAT.chuteX, UNDERCROFT_FLOOR_Y + 1.4, LAUNDRY_BEAT.chuteZ));
      }
      return;
    }
    laundryClock += dt;
    if (laundryClock >= LAUNDRY_RISE_SECONDS) {
      laundryPhase = "done";
      monsters.release("crawler", 3);
      const warning = document.querySelector<HTMLElement>("#threat-warning");
      if (warning) {
        warning.hidden = false;
        warning.textContent = "ده بيتسحب… مش هينفع أكون على الأرض معاه.";
      }
    }
  };

  /** The torch wakes the stalker once, on the first frame the player has light of his own. */
  let stalkerWokeOnTorch = false;

  const SUBSTEP = 1 / 60;
  const MAX_FRAME_SIM = 0.25;
  const simulate = (dt: number): void => {
    inventory?.update();
    health.update(dt);
    const playerHidden = hiding?.isHidden ?? false;
    const stalkerState = stalkerAI.currentState;
    stalkerStateForDhikr = stalkerState;
    const stalkerDistance = player.getPosition().distance(level.stalker.getPosition());

    // His voice is not an input: it starts once audio is live and then follows his state.
    // The room has to be up before he has control: a building that fades its own tone in ten
    // seconds into play is worse than one that was never silent. ambience.start() now reports
    // whether it actually built the beds, so this retries until it does instead of assuming once.
    if (voiceStarted && !startBarkPlayed) {
      startBarkPlayed = true;
      dhikr.notify("start");
    }
    if (playerHidden && !wasHidden) {
      dhikr.notify("hiding");
      soundscape.playCue("hiding");
    }
    wasHidden = playerHidden;
    if (!health.isDead && health.currentHealth <= 35) dhikr.notify("low-health");

    dhikr.update(dt, {
      stalkerState,
      stalkerDistance,
      hidden: playerHidden,
      health: health.currentHealth,
      canAct: !health.isDead && !objectives.isComplete
    });
    if (previousStalkerState === "chase" && stalkerState !== "chase") {
      dhikr.notify("safe");
      sinceScare = 0;
    }
    previousStalkerState = stalkerState;
    // Time since the last scare, and since anything at all happened. A creature crossing the
    // room, a state change or a cue all count as something happening.
    if (sinceScare !== null) sinceScare += dt;
    sinceAnyEvent += dt;
    if (previousNearestDistance !== null && dhikrController.nearestDistance !== null
      && Math.abs(dhikrController.nearestDistance - previousNearestDistance) > 0.5) {
      sinceAnyEvent = 0;
    }
    previousNearestDistance = dhikrController.nearestDistance;
    dhikrController.update(dt);

    // The held breath drains while it is held and refills while it is not. Once it is empty the
    // hold stops doing anything until he lets go and takes it back.
    const wasHolding = breathActive();
    if (holdingBreath && breathLeft > 0) breathLeft = Math.max(0, breathLeft - dt / BREATH_HOLD_SECONDS);
    else if (!holdingBreath) breathLeft = Math.min(1, breathLeft + dt / BREATH_REFILL_SECONDS);
    // Running out while the key is still down has to say so: the line written on keydown cannot know
    // that the meter emptied three seconds later, and a player holding a spent breath needs to be
    // told that it is spent rather than that it is working.
    if (wasHolding && !breathActive() && statusLine && !controllingCompanion) {
      statusLine.textContent = "خلاص نفسك — سيبه وارجع خده";
    }
    const breath = {
      stamina: controller.stamina,
      exhausted: controller.isExhausted,
      stumbling: controller.isStumbling,
      warning: controller.breathWarning,
      holding: breathActive()
    };
    const playerPosition = player.getPosition();
    chapters.update(dt, playerPosition.x, playerPosition.z);
    updateIsolationBeat(dt, playerPosition);
    updateLaundryBeat(dt, playerPosition);
    updateC12Room(dt, playerPosition);
    updateUndercroftLine(dt, playerPosition);
    updateFirstSighting(dt, playerPosition);
    updateYassinLines(playerPosition);
    soundscape.update(dt, stalkerState, playerHidden, controller.isRunning, dhikr.fearLevel, breath, player.getPosition());
    // The garage wind masks him, and masking works both ways: while it is blowing he hears less
    // of what is coming. The zone and the shutter state both come from `inWind` above, which the
    // interactive shutter already gates, so the mask follows the shutter leaf rather than a
    // constant. nf-wind-mask was cut against c1cffec, where the shutter was static geometry and
    // it carried SHUTTER_OPEN for this line; that constant is gone and this reads the real state.
    soundscape.setWindMasking(inWind(player.getPosition()));
    // Fear crossing a line is a sound event, not a HUD change: he hears it before he reads it.
    for (const step of FEAR_STEPS) {
      if (previousFear < step.at && dhikr.fearLevel >= step.at) soundscape.playCue(step.cue);
    }
    previousFear = dhikr.fearLevel;
    ambience.update(dt, player.getPosition());
    // The room responds to the light. Until the lighting lane exposes a real illuminance at the
    // player, the honest input available here is his own torch and the generator cut: a dark
    // stretch of corridor is one where nothing of his is lit. One line changes when a light
    // level exists.
    ambience.setDarkness(blackout.active ? 1 : flashlight.isOn ? 0 : 1);
    // The room he is standing in shapes everything else he hears. One call per frame is fine:
    // the engine ignores a room that has not changed and cross-fades the doorway.
    soundscape.setSpace(ambience.space);
    performance.update(dt);
    render.update(dt, performance.fps);
    perfReadout.update(dt, app);
    atmosphere.update(dt, stalkerState, playerHidden, dhikr.fearLevel, breath);
    companionVoice.update(dt);

    if (!health.isDead && !objectives.isComplete) {
      if (!hiding?.isHidden) controller.update(dt);
      else controller.halt();
      footsteps.update(dt, player.getPosition(), controller.speed, controller.sprintAmount, (hiding?.isHidden ?? false) || health.isDead);
      if (!captureHoldsCamera) followCamera.update(dt, controller.sprintAmount);
      characterRigs.setPlayerOpacity(followCamera.rigOpacity);
      // The companion walks beside the player, so a collapsed boom can pin the camera onto her
      // instead. Same rule, applied to every other body: fade by distance from the camera.
      if (level.companionRig) {
        const cameraPosition = camera.getPosition();
        const companionPosition = level.companionRig.root.getPosition();
        characterRigs.setRigOpacity(
          level.companionRig,
          followCamera.fadeFor(Math.hypot(
            cameraPosition.x - companionPosition.x,
            cameraPosition.y - companionPosition.y,
            cameraPosition.z - companionPosition.z
          ))
        );
      }
      level.playerBody.setOpacity(followCamera.rigOpacity);
      flashlight.update(dt);
      // THE STALKER WAKES ON THE TORCH. He has no light before it, and a thing that kills a player
      // who cannot see it coming breaks the one rule this game does not break. The torch is the
      // first objective, minutes away, and from that moment the player can see what hunts him.
      // AND ONLY WHILE THE PLAYER HAS CONTROL: if the torch's first frame lands during a beat where
      // he cannot act, the turn would happen behind his back and read as a cutscene.
      if (!stalkerWokeOnTorch && flashlight.isOn && !controllingCompanion && !health.isDead) {
        stalkerWokeOnTorch = true;
        stalkerAI.wakeWithTell();
      }
      if (!hiding?.isHidden) interactions?.update();
      hiding?.update();
      defense?.update(dt, hiding?.isHidden ?? false);
      securityPuzzle?.update(dt);
      // Held during the blackout. His rule: a lethal approach must be telegraphed, and a beat that
      // can kill you in a room you cannot see is a coin toss, not a beat. Nothing is retuned - the
      // AI simply does not tick for the 1.5 s, so on release it carries on toward where it was
      // going instead of standing where it was when the lights went.
      // A wall between the player and the stalker has to be audible: the panner carries
      // distance and bearing but knows nothing about geometry, so without this he sounds like
      // he is in the room when he is in the next one.
      {
        const from = player.getPosition().clone();
        from.y += 1.5;
        const to = level.stalker.getPosition().clone();
        to.y += 1.2;
        const dir = to.clone().sub(from);
        const span = dir.length();
        dir.normalize();
        const blocked = span > 0.6 && raycastBoxes(from, dir, span - 0.4, level.colliders) !== null;
        audio.setCreatureOcclusion(blocked ? 1 : 0);
      }
      // THE CARRY, AS THE BUILDING HEARS IT. Set before the stalker reads it, so the step that
      // lifted him is not the step that is quiet.
      carryNoiseMultiplier = controller.isCarrying ? CARRY_NOISE : 1;
      if (carryLineTimer > 0) {
        carryLineTimer -= dt;
        const line = document.querySelector<HTMLElement>("#threat-warning");
        if (carryLineTimer <= 0 && line && line.textContent === carryLineText) line.hidden = true;
      }
      if (controller.isCarrying && !carryLineFired && controller.isMoving) {
        // Once, on the first step under the weight. He recites, he remembers God, and he does not
        // get a quip: what he says is the mechanic, in his own voice, with nothing explained.
        carryLineFired = true;
        carryLineText = "شايله. وكل خطوة بقت صوتين.";
        carryLineTimer = 4.5;
        const line = document.querySelector<HTMLElement>("#threat-warning");
        if (line) {
          line.hidden = false;
          line.textContent = carryLineText;
        }
      }
      if (!blackout.active) stalkerAI.update(dt, {
        playerHidden: hiding?.isHidden ?? false,
        playerRunning: controller.isRunning,
        flashlightOn: flashlight.isOn,
        // Held breath is the answer to the stalker: the noise floor drops to the minimum the
        // stalker will ever act on, which is the same as being out of earshot while it lasts.
        // A slam is the loudest thing he can do, and it is loud for the two and a half seconds
        // after it: the door buys distance from the Patient and pays for it in noise.
        playerNoise: (breathActive() ? 0.05 : 1) * dhikr.noiseFactor * (inWind(player.getPosition()) ? 0.6 : 1) * (slamNoiseRemaining > 0 ? 3 : 1) * carryNoiseMultiplier
      });
      characterRigs.update(dt, controller.isMoving, controller.isRunning);
      // The body decides how the survivor looks: procedural pivots today, an imported
      // model's clips when PLAYER_MODEL_URL is set. The controller above does not change.
      level.playerBody.update(dt, controller.isMoving, controller.isRunning, controller.speed);
      injuries.update(dt);
      // The body's answer reaches the legs: below 30 health the walk and the sprint both cost more.
      controller.setInjured(injuries.speedScale);
      companion.update(dt, {
        stalkerState: stalkerAI.currentState,
        stalkerPosition: level.stalker.getPosition(),
        playerHidden: hiding?.isHidden ?? false,
        playerMoving: controller.isMoving
      });
      // The stalker is its own MonsterModelSystem, not one of the director's six, so it needs its own
      // look target: HEAD_TRACK["stalker"] is read by this system and nothing else sets it.
      stalkerModel.setLookTarget(player.getPosition());
      stalkerModel.setMotion(STALKER.id, STALKER_MOTION[stalkerAI.currentState]);
      // The Stalker is not one of the director's roaming cast, so its voice is handed in
      // here: the same six-family engine, keyed to its own state and stride.
      const stalkerPosition = level.stalker.getPosition();
      // Its own words, from its own position, when it commits or closes in. The procedural
      // layer carries the stride and the breath; these are the moments it speaks.
      if (stalkerState !== previousStalkerVoiceState) {
        if (stalkerState === "chase") {
          void voice.play("stalker-3", { position: stalkerPosition.clone(), volume: 1 });
        } else if (stalkerState === "investigate" || stalkerState === "search") {
          void voice.play(Math.random() < 0.5 ? "stalker-1" : "stalker-2", { position: stalkerPosition.clone(), volume: 0.85 });
        }
        previousStalkerVoiceState = stalkerState;
      }
      // The room gets out of the way as it closes: the thing you cannot see is louder than
      // the building, which is what makes hiding behind a door tense.
      const proximity = Math.max(0, Math.min(1, 1 - stalkerDistance / 12));
      if (Math.abs(proximity - lastProximity) > 0.06) {
        lastProximity = proximity;
        audio.duck("ambience", 1 - 0.5 * proximity, 0.7);
      }
      monsters.extraVoices[0] = {
        id: "stalker",
        position: stalkerPosition.clone(),
        motion: stalkerState === "chase" ? "hunt" : stalkerState === "dormant" || stalkerState === "stunned" ? "idle" : "move",
        footfallInterval: STALKER.gait.footfallInterval,
        // His cadence is the clip's, not the table's: measured contacts at 0.42/1.42 on the Shamble
        // and 0.25/0.75/1.583 on the Prowl, read off the animation's own clock.
        contacts: stalkerModel.takeContacts(STALKER.id),
        distance: stalkerDistance,
        active: stalkerState !== "dormant"
      };
      // The presence and the stalker keep their face on the player; nothing else about them moves.
      monsters.setLookTarget(player.getPosition());
      if (!blackout.active) {
        monsters.update(dt);
        holdPatientAtWardDoor(dt);
      }
      // The rise ends by itself, and it ends in the world rather than in a HUD line: the player
      // hears the roar, sees him stand, and has until then to be somewhere else.
      if (fighterRiseRemaining > 0) {
        fighterRiseRemaining -= dt;
        if (fighterRiseRemaining <= 0) monsters.unfreeze("zombie");
      }
      if (slamNoiseRemaining > 0) slamNoiseRemaining = Math.max(0, slamNoiseRemaining - dt);
    }
  };

  const updateGame = (dt: number): void => {
    // The room comes up as soon as the audio is unlocked, whether or not the roster is ready: it is
    // the one part of the first frame that has nothing to wait for. Built is not the same as heard,
    // though - the beds are built at zero and fade in from update() - so the room is also advanced
    // here while the gate is shut. Without this line the room exists and stays silent behind the
    // loading screen, which is the fault it was meant to fix.
    startTheRoom();
    if (voiceStarted) ambience.update(Math.min(dt, 0.25), player.getPosition());
    // The call ticks here rather than in the HUD refresh: it is time, not state, and the rule
    // that ends it is checked in the same place so no escape path can miss it.
    c12.update(dt);
    if (escaped) c12.kill();

    // The generator cut, once, on the first thing he says with the substation up.
    //
    // These are two states, not one value written twice, and ef9c8aa got that wrong: it mirrored
    // the security puzzle's powerRestored into substationOnline on the theory that they were the
    // same flag. They are not. powerRestored is the routing circuit - the three switches - and the
    // substation is the generator console, which only works once the security gate is open and the
    // fuse is in hand. With the mirror in place the cut armed on the third switch, so a player who
    // solved the routing and then spoke in the ward corridor got the blackout before he had been
    // anywhere near the generator. Measured: cut counter 1 with the console never pressed.
    // substationOnline is set by the console and read here; powerRestored stays the puzzle's own.
    if (!powerCutFired && progress.substationOnline && voice.isSpeaking && inCutZone(player.getPosition())) {
      powerCutFired = true;
      powerCutCount += 1;
      // A one-shot scripted beat is fine until the first playtest where it lands on a chase and the
      // player remembers a monster that froze in the corridor. The roster is held for the length of
      // the cut, so if anything was hunting or already scaring when it fired, say so here - once,
      // because the cut itself fires once - and turn a memory into a fact.
      const caught = monsters.status.filter((entry) => entry.state === "hunt" || entry.state === "scare");
      if (caught.length > 0) {
        console.warn(
          `[power-cut] the generator cut fired while ${caught.length} creature(s) were engaged: ` +
          caught.map((entry) => `${entry.id} (${entry.state})`).join(", ") +
          ". The roster is held for the length of the blackout, so they stop where they stand and resume after."
        );
      }
      powerCutRestore = 1.5;
      ambience.setPower(false);
      blackout.begin(1.5);
      atmosphere.triggerFlicker(1.6);
      soundscape.playCue("power");
    } else if (powerCutRestore > 0) {
      powerCutRestore -= dt;
      if (powerCutRestore <= 0) ambience.setPower(true);
    }
    // The blackout ticks here, after the atmosphere has written its own light, so the dark wins
    // the frame it is applied in rather than the one after.
    blackout.update(dt);
    // The warden follows the light. Lit, the torch is the loudest thing in the sublevel and he
    // walks to it; put out, it leaves him walking to where it was, so going dark only helps if he
    // also moves. This is the trade the control room is built around.
    if (flashlight.isOn) monsters.setLure(player.getPosition());
    // The crawler's short sight reads this: a lit player is visible to a floor reader at arm's
    // length, a dark one is not visible at all.
    monsters.setPlayerLit(flashlight.isOn);
    // He is walking his room before the player is in it, and the moment the player crosses the
    // threshold the round is his: no trigger, no wake, just a man already doing his job.
    if (chapters.hasSeen("chapter-03-undercroft")) startWardenRound();
    if (inControlRoom(player.getPosition())) beginWardenNotice();
    if (!earlyFlickerFired && chapters.hasSeen("chapter-01-ward-c")) {
      earlyFlickerFired = true;
      atmosphere.triggerFlicker(1.2);
    }
    if (patientRiseIn > 0) {
      patientRiseIn -= dt;
      if (patientRiseIn <= 0) risePatient();
    }
    hud.update();
    // After the HUD, so the tape and the objective line are always the same frame's answer.
    wayfinding.update(dt, objectives.nextId ? WAYPOINTS[objectives.nextId] ?? null : null,
      player.getPosition(), camera.forward, GAME_CONFIG.playerHeight);
    // After the HUD, so a line this system is holding for the lane can take it the moment it clears.
    creatureLines.update();
    // NOBODY IS IN THE BUILDING YET, SO THE PLAYER DOES NOT WALK INTO IT.
    //
    // A creature's presence is decided by its model parse, not by the level: the stand-in is built
    // hidden, and a creature cannot awaken without a model. The parse queue is one at a time, so a
    // room can be entered while its creature is still unparsed, and the creature then appears at
    // its anchor seconds later - measured on the box at 37.3 s for the nurse and 3.0-6.6 s for the
    // four behind her in the queue. That is the fault: a monster that materialises in a room the
    // player has already looked round.
    //
    // The queue runs from update(), which is inside the simulation, so this pumps it directly
    // while control is held. The gate costs the tail of the queue at the moment of the tap and
    // buys the one thing a horror room cannot be without: everything that should be in it is in it
    // on the first frame the player can move.
    // THE SPLASH GOES WHEN THE WORLD IS DRAWABLE, NOT WHEN THE ROSTER IS COMPLETE.
    //
    // It used to hide on the frame the roster gate opened, which on the phone is forty-eight seconds
    // - so he stared at a wordmark for the length of the whole creature load while the corridor had
    // been drawn behind it since the first second. The level is built synchronously during setup
    // (createGrayboxLevel at :217, installHospitalArchitecture at :305), so three drawn frames is
    // the point at which the world exists and is on screen. The creatures finish behind him, which
    // is what a roster gate is for, and the status line counts them while they do.
    if (!worldShown && app.frame >= 3) {
      worldShown = true;
      if (loadingScreen) loadingScreen.hidden = true;
    }
    if (!monsters.rosterReady) {
      monsters.pumpLoads();
      if (statusLine) {
        // A COUNT, NOT A WORD. The line said «بيحمّل…» for the whole gate, which on the phone is
        // forty-eight seconds while the corridor is drawn behind it and the story card is already
        // up - a HUD that says the game is loading while the player is looking at the game. The
        // honest statement is that the world is here and the creatures are still arriving, and it
        // also tells him the wait is finite.
        // The approved «بيحمّل…» with the count beside it, rather than a new sentence: the register
        // guards every Arabic literal that reaches a player, and a count is digits, not prose.
        const progress = monsters.rosterProgress;
        statusLine.textContent = "بيحمّل… " + progress.loaded + "/" + progress.total;
      }
      return;
    }
    if (!rosterAnnounced) {
      rosterAnnounced = true;
      if (statusLine) statusLine.textContent = "اللعبة جاهزة — دوس عشان تتحكم";
      // The splash is already gone by now - it goes when the world is drawable, above. What is left
      // here is the invitation to tap, which is the one thing that is only true once the roster is in.

    }
    // The pause menu stops the simulation but not the HUD or the renderer.
    if (paused) return;
    let remaining = Math.min(dt, MAX_FRAME_SIM);
    do {
      const step = Math.min(SUBSTEP, remaining);
      simulate(step);
      remaining -= step;
    } while (remaining > 1e-4);
  };
  app.on("update", updateGame);
  // Posture offsets go on after the animation has run and before the frame is drawn; inside
  // update() they were written and then overwritten by the anim component in the same frame.
  // The survivor's procedural locomotion layer runs here for the same reason, and here rather than
  // in the substep loop so a slow frame cannot apply it more than once.
  app.on("prerender", () => {
    monsters.applyPosture();
    level.playerBody.applyPosture(app.frame);
  });

  // Tuning hook: the objects a measurement harness needs, only when the page is opened with
  // ?debug or from a dev build. Same rule as DEBUG_READOUTS - a phone cannot reach this by
  // accident, and it is what lets a probe read the engine's own counters instead of guessing.
  if (DEBUG_READOUTS) {
    (window as unknown as { __nfDebug?: unknown }).__nfDebug = {
      app, render, controller, followCamera, touch, performance, level, player, camera, health, stalkerAI, soundscape
    };
  }

  const orderButtons: Array<[string, CompanionOrder]> = [
    ["#companion-follow", "follow"],
    ["#companion-wait", "wait"],
    ["#companion-guide", "guide"]
  ];
  const refreshOrderButtons = (active: CompanionOrder | null): void => {
    for (const [selector, order] of orderButtons) {
      document.querySelector<HTMLButtonElement>(selector)?.setAttribute("aria-pressed", String(order === active));
    }
  };
  const orderHandlers = orderButtons.map(([selector, order]) => {
    const button = document.querySelector<HTMLButtonElement>(selector);
    const handler = (): void => {
      companion.setOrder(order);
      refreshOrderButtons(order);
    };
    button?.addEventListener("click", handler);
    return { button, handler };
  });
  refreshOrderButtons(null);

  // The exit is the one place the game asks who gets through the door.
  const exitChoice = document.querySelector<HTMLElement>("#exit-choice");
  const exitHold = document.querySelector<HTMLButtonElement>("#exit-choice-hold");
  const exitAlone = document.querySelector<HTMLButtonElement>("#exit-choice-alone");
  const finishEscape = (): void => {
    escaped = true;
    // The choice panel has no target in scope, so the door's position is remembered from the
    // moment the panel was opened. No remembered position means no placement: a cue with a
    // wrong position is worse than a cue with none.
    if (exitPosition) soundscape.playCueAt("escape", exitPosition);
    else soundscape.playCue("escape");
    refreshProgressHud();
  };
  const openExitChoice = (): void => {
    if (exitChoice) exitChoice.hidden = false;
    companionVoice.whisper("stay");
  };
  const handleExitHold = (): void => {
    if (exitChoice) exitChoice.hidden = true;
    // Holding it costs him: the door takes its price out of his shoulder.
    health.takeDamage(15);
    atmosphere.triggerFlicker(0.6);
    companion.setOrder("follow");
    // The panel has to say which ending this was. The choice path never called this before, so
    // both buttons left the panel on the line it was given at startup - the one that assumes she
    // came out with him - and a player who left her behind was told the hospital went quiet behind
    // the two of them.
    applyEnding(false);
    finishEscape();
  };
  const handleExitAlone = (): void => {
    if (exitChoice) exitChoice.hidden = true;
    companion.sacrifice();
    applyEnding(true, true);
    finishEscape();
  };
  exitHold?.addEventListener("click", handleExitHold);
  exitAlone?.addEventListener("click", handleExitAlone);

  void loadHospitalTextures(app).then((textures) => {
    // THE LOOK PASS BUILDS THE WALLS AND IT IS ASYNC. `applyHospitalLook` adds the architecture kit,
    // and the static batch below runs on a frame counter that fires long before it resolves - so the
    // wall shell, the largest population in the level, was never offered to the batcher at all. Run
    // the batch again when the dressing has actually landed; the pass skips anything already batched,
    // so the second run only picks up what arrived late.
    if (textures) {
      void applyHospitalLook(app, level, textures).then(() => {
        batchStaticGeometry(app);
      });
    }
    // Names only, after the look pass has dressed everything: a material that cannot be named cannot
    // be measured, and 235 of them could not be named at e4f6e73.
    // Twice, not once: the level's own dressing and the creature rigs create materials after this
    // point, and the first pass left four of them unnamed - the floor and three creatures' eyes.
    // Names only, and idempotent, so running it again costs nothing and catches the late ones.
    nameMaterials(app);
    let namingPasses = 0;
    const nameLater = (): void => {
      if (namingPasses >= 3) return;
      namingPasses += 1;
      nameMaterials(app);
      // Every clone is a draw call that can never batch with its twin. Run after the naming passes
      // have settled, because a material that has no name cannot be told apart from a different one.
      if (namingPasses === 3) { dedupeMaterials(app); batchStaticGeometry(app); thinCeilingLights(app, player.getPosition()); }
      requestAnimationFrame(nameLater);
    };
    requestAnimationFrame(nameLater);
  });

  app.start();

  // The harness that lets a build be posed from a debugger: teleport the player, force a
  // render tier, step the simulation. It is stripped from a production bundle - `vite build`
  // evaluates MODE to "production" and the block falls out - but a build with
  // `--mode harness` keeps it in an otherwise production bundle, so a packaged app can be
  // verified in place instead of only in the dev server.
  const harnessEnabled = import.meta.env.DEV || import.meta.env.MODE === "harness";
  if (harnessEnabled) {
    if (import.meta.env.PROD) {
      console.warn("NIGHTFALL: debug harness build - the __nightfall handle is exposed. Not for release.");
    }
    Object.assign(window, {
      __nightfall: {
        pc, app, player, camera, followCamera, controller, touch, flashlight, health, hiding, defense, interactions,
        securityPuzzle, stalkerAI, checkpoints, inventory, objectives, wayfinding, waypoints: WAYPOINTS, chapters, soundscape, atmosphere, accessibility, performance, render,
        companion, companionVoice, companionRig: level.companionRig, linenDoor: level.linenDoor, openLinenDoor,
        stalkerRoot: level.stalker,
        characterRigs, injuries, playerRig: level.playerRig, stalkerModel, dhikr, hud, monsters, creatureLines, c12Call: c12, setShutter,
        /**
         * The store beat, for the capture harness: the same lift the reticle calls, the outcome it
         * leaves behind, and the closing body that outcome produces. A probe can drive this without
         * a key press, which is the one part of the interaction path it cannot reach.
         */
        carry: {
          noise: () => carryNoiseMultiplier,
          fired: () => carryLineFired,
          line: () => carryLineText,
          /** Harness only: the lift without a walk to the bed. */
          lift: () => liftYassin()
        },
        breath: {
          left: () => breathLeft,
          holding: breathActive,
          /** Harness only: set the hold without a key press. */
          set: (down: boolean) => { holdingBreath = down; },
          /** Harness only: put the meter where a probe needs it, so the empty branch is reachable. */
          setLeft: (value: number) => { breathLeft = Math.max(0, Math.min(1, value)); }
        },
        /** The chapter 2 sighting, for the capture harness: the phase, the arm, and the body. */
        sighting: {
          phase: () => crossingPhase,
          arm: () => { crossingPhase = "armed"; crossingClock = 0; },
          at: () => level.stalker.getPosition().toArray().map((v) => +v.toFixed(2))
        },
        yassinLines: {
          seen: () => yassinSeenLine,
          dhikr: () => yassinDhikrLine,
          text: () => yassinLineText,
          seat: () => yassinSeat.anchor.getPosition().toArray().map((v) => +v.toFixed(2)),
          box: () => {
            const box = document.querySelector<HTMLElement>("#companion-line");
            const text = document.querySelector<HTMLElement>("#companion-line-text");
            const tag = document.querySelector<HTMLElement>("#companion-line-tag");
            return { shown: box ? !box.hidden : null, text: text ? text.textContent : null, tag: tag ? tag.textContent : null };
          }
        },
        undercroftLine: {
          fired: () => undercroftLineFired,
          text: () => undercroftLineText,
          line: () => { const w = document.querySelector<HTMLElement>("#threat-warning"); return w && !w.hidden ? w.textContent : ""; }
        },
        c12RoomLine: {
          fired: () => c12RoomLineFired,
          text: () => c12RoomLineText,
          line: () => { const w = document.querySelector<HTMLElement>("#threat-warning"); return w && !w.hidden ? w.textContent : ""; }
        },
        yassin: {
          lift: liftYassin,
          outcome: () => yassinOutcome,
          /** Harness only: put the outcome back to a state the probe wants to read a line for. */
          setOutcome: (next: "unmet" | "waiting" | "carried" | "left") => { yassinOutcome = next; },
          found: () => yassinFound,
          setFound: (next: boolean) => { yassinFound = next; },
          closingBody
        },
        audio, footsteps, ambience, voice,
        /**
         * The C-12 call bell, for the panel at the nurses' station: ring() places it in the
         * ward so it can be walked towards, silence() has two voices because the second
         * silence is the one that stays off and the player has to hear the difference.
         */
        isolation: {
          phase: () => isolationPhase,
          line: () => isolationLineText,
          target: () => ({ done: isolationTarget.done, prompt: isolationTarget.prompt }),
          shut: () => { isolationPhase = "locked"; isolationClock = 0; isolationCollider(true); placeIsolationLeaf(90); isolationTarget.done = false; },
          open: () => { isolationPhase = "done"; isolationClock = 0; isolationCollider(false); placeIsolationLeaf(0); isolationTarget.done = true; }
        },
        stair: {
          // The landing above the stairs down. Placed below the gate, so it arrives from where
          // he would have to go. When the environment agent sends the coordinates, they go into
          // STAIRWELL and nothing else in the audio changes.
          // The flight ascends to a sealed door rather than descending into darkness, so the
          // sound belongs at the top of it, muffled by the door, not at the bottom of a shaft
          // that this geometry does not have.
          listen: (position = stairwellDoor()) => soundscape.playCueAt("stair-door", position),
          foot: (position = stairwellBottom()) => soundscape.playCueAt("stair-answer", position),
          space: "stairwell" as const,
          geometry: STAIRWELL
        },
        c12Room: {
          // C-12 from the inside, for when the builders land the door. The room has no bed:
          // these are the only things in it, and they attach to the zone with one line.
          pipe: () => soundscape.playCueAt("room-pipe", { x: 5.2, y: 2.4, z: -2.4 }),
          tile: () => soundscape.playCueAt("room-tile", { x: 3.4, y: 2.9, z: -3.1 }),
          space: "tile" as const
        },
        c12: {
          // Heard from inside the ward it is a bell in the room; heard from the corridor it comes
          // through the door, so it darkens with distance instead of only getting quieter.
          ring: () => soundscape.playCueAt("c12-call", { x: 4.2, y: 1.5, z: 0 }, { occludeBeyond: 6 }),
          silence: (first: boolean) => soundscape.playCue(first ? "c12-silence-first" : "c12-silence-final")
        },
        colliders: level.colliders, pickups: level.pickups, progress,
        /** How many times the generator cut has fired. One, ever, is the design. */
        powerCutCount: () => powerCutCount,
        /** True while the generator cut has the building dark, for probes and for the luma check. */
        blackoutActive: () => blackout.active,
        blackoutRemaining: () => blackout.remainingSeconds,
        /**
         * Hold the camera for a framed capture, and read back what the renderer actually used.
         *
         * hold() stops the follow camera writing, places the camera and aims it - position and
         * pitch both, because pitch was the half that stayed level and nobody noticed. read()
         * returns the world position and forward vector as they are AFTER a frame has rendered, so
         * a capture can prove what it pointed at instead of asserting it. release() gives the
         * camera back to the player.
         */
        capture: {
          hold: (x: number, y: number, z: number, tx: number, ty: number, tz: number) => {
            captureHoldsCamera = true;
            camera.setPosition(x, y, z);
            camera.lookAt(new pc.Vec3(tx, ty, tz));
            return { held: captureHoldsCamera };
          },
          read: (tx: number, ty: number, tz: number) => {
            const position = camera.getPosition();
            const forward = camera.forward;
            const to = new pc.Vec3(tx, ty, tz).sub(position);
            const distance = to.length();
            const dot = (forward.x * to.x + forward.y * to.y + forward.z * to.z) / (distance || 1);
            return {
              position: [+position.x.toFixed(2), +position.y.toFixed(2), +position.z.toFixed(2)],
              forward: [+forward.x.toFixed(2), +forward.y.toFixed(2), +forward.z.toFixed(2)],
              distance: +distance.toFixed(2),
              angleOffTargetDeg: +(Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI).toFixed(1)
            };
          },
          release: () => { captureHoldsCamera = false; return { held: captureHoldsCamera }; }
        },
        /** Dev-only: advance the simulation without waiting on the software renderer. */
        step: (dt = 1 / 60, steps = 1) => { for (let i = 0; i < steps; i += 1) updateGame(dt); }      }
    });
  }

  return {
    destroy() {
      window.removeEventListener("resize", handleWindowResize);
      window.clearTimeout(resizeTimer);
      newRunButton?.removeEventListener("click", handleNewRun);
      closeStoryButton?.removeEventListener("click", closeStory);
      interactions?.destroy();
      touch.destroy();
      lighting.destroy();
      inventory?.destroy();
      checkpoints?.destroy();
      objectives.destroy();
      wayfinding.destroy();
      chapters.destroy();
      accessibility.destroy();
      hud.destroy();
      creatureLines.destroy();
      menu.destroy();
      performance.destroy();
      dhikr.destroy();
      voice.stop(0.1);
      ambience.destroy();
      soundscape.destroy();
      audio.destroy();
      atmosphere.destroy();
      render.destroy();
      hiding?.destroy();
      defense?.destroy();
      flashlight.destroy();
      health.destroy();
      securityPuzzle?.destroy();
      stalkerAI.destroy();
      companion.destroy();
      companionVoice.destroy();
      for (const { button, handler } of orderHandlers) button?.removeEventListener("click", handler);
      stalkerModel.destroy();
      monsters.destroy();
      touch.destroy();
      app.destroy();
    }
  };
}
