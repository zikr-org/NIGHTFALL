import * as pc from "playcanvas";
import { roomForNameOrNull } from "./systems/RoomLighting";

/**
 * The cinematic render pass.
 *
 * Before this existed the game rendered straight to the backbuffer with no post at all: flat
 * ambient, one 512px shadow map, and emissive panels that could not glow because nothing was
 * reading values above white. Everything below is the difference between "lit boxes" and a
 * photographed room:
 *
 *  - an HDR camera frame, so the tone mapper and the bloom have headroom to work with;
 *  - screen space ambient occlusion, which is what stops props reading as pasted on the floor;
 *  - bloom with a threshold, so only the practicals and the emissive cues bleed, not the walls;
 *  - ACES tone mapping, a cool grade and a little local contrast for a filmic image;
 *  - shadow casting on the practicals nearest the player, at a resolution you can actually see.
 *
 * The vignette is deliberately left to the DOM: the breath/fear vignette already owns the frame
 * edges, and a second one in the renderer would fight it.
 *
 * Quality is tiered and self-correcting. A phone starts one tier down; if frames run long the
 * pass drops a tier on its own rather than shipping a slideshow, and it only climbs back once
 * the frame budget has held for a while.
 */

export type RenderTier = "high" | "balanced" | "low";

interface TierSettings {
  ssao: boolean;
  ssaoSamples: number;
  bloom: boolean;
  fringing: boolean;
  renderScale: number;
  shadowAtlas: number;
  /** How many practicals may cast a shadow at this tier. Never zero: see below. */
  shadowCasters: number;
  ssaoRadius: number;
  ssaoScale: number;
}

/**
 * Tier settings.
 *
 * The low tier keeps one shadow-casting practical and a cheap SSAO on purpose. SSAO and every
 * shadow used to switch off together at low, and that is the tier where the room stops being a
 * room: contact shadows and the occlusion in the corners are most of what separates this look
 * from the greybox. A phone that has dropped to low is still a phone the game has to look like
 * itself on, so the last tier gives up bloom quality, resolution and shadow count before it
 * gives up the light entirely.
 */
/**
 * THE BALANCED TIER CARRIES TWO CASTERS, and the second one is the room's.
 *
 * At one caster the budget was spent on the player's torch before any fitting could win it, so on
 * a phone no room light cast a shadow at all - which is the flat-room complaint that survived four
 * passes of dressing the fittings.
 *
 * Measured on the ward build at 480x270, camera in a ward, torch off, tier forced and the caster
 * budget forced: at one caster the caster list is [PlayerFlashlightBeam] and nothing else; at two
 * it is [WardLight_Right, PlayerFlashlightBeam]. Draw calls read 823 total / 741 shadow at five
 * casters (the high tier), and 343 / 261 at two, which is about 120 shadow draw calls per caster -
 * the phone figure at 390x844 in applyShadows below says the same thing, 602 for five and 388 for
 * three. So the second caster at balanced costs roughly 130, and that is the trade: one room
 * shadow for about 16% more draw calls.
 *
 * What this harness could NOT isolate is the exact one-to-two delta on its own: it renders about
 * one frame every 1.7 s in software and paces shadow maps every third frame, so a single frame
 * either catches a map refresh or does not. Frame time from it means nothing and is not quoted.
 */
/**
 * RENDER SCALE, AND WHY BALANCED IS 1.0 NOW.
 *
 * balanced used to draw at 0.9. That number was a fill-rate saving - 19% of the scene target's
 * pixels - and it was paid for twice: the frame's CAS pass upscaled the scene target to the canvas
 * and the compositor upscaled the canvas to the panel, so every edge in the game crossed two
 * resamples, and the 0.35 sharpness below existed to hide the first one. A phone at a 1.5
 * devicePixelRatio cap was therefore drawing 24% of its panel and sharpening the result.
 *
 * At 1.0 the scene target is the canvas: one resample, the compositor's, and nothing left for a
 * sharpener to correct. The pixels it costs are in Game.ts's comment beside maxPixelRatio, with the
 * governor named as the instrument that will tell us if it was too many. Do not restore the 0.9 as
 * a performance fix without moving the cap with it - on its own it buys 19% of the scene pixels and
 * costs the whole image.
 */
const TIERS: Record<RenderTier, TierSettings> = {
  high: { ssao: true, ssaoSamples: 16, bloom: true, fringing: true, renderScale: 1, shadowAtlas: 2048, shadowCasters: 5, ssaoRadius: 2, ssaoScale: 1 },
  balanced: { ssao: true, ssaoSamples: 12, bloom: true, fringing: false, renderScale: 1, shadowAtlas: 1024, shadowCasters: 3, ssaoRadius: 2, ssaoScale: 1 },
  low: { ssao: true, ssaoSamples: 8, bloom: true, fringing: false, renderScale: 0.8, shadowAtlas: 512, shadowCasters: 1, ssaoRadius: 2, ssaoScale: 0.7 }
};

/**
 * One rule for "is this entity one of the building's fittings", used by both the shadow caster
 * list and the floor-bounce pass.
 *
 * It used to be two hand-maintained arrays of room names, and both had drifted the same way: the
 * bounce pass matched seven prefixes, so four rooms whose fittings are named after the room rather
 * than after the ceiling (ServicePassage_WellLight, Garage_CornerLight, LinenStore_DoorLight,
 * LowerStore_Lamp/BedLamp/DoorLight) got no bounce at all; the caster list was eight literal names,
 * so laundry, records, control, the vestibule and the lower store could not cast a shadow at any
 * tier, which is a room made of pasted-on boxes no matter what the grade does.
 *
 * A fitting is now anything whose name names a room, which is the same classifier that decides how
 * bright it should be - so adding a room is one row in ROOM_LIGHTS and nothing here. The two
 * exclusions are the lights this class adds itself: the camera fill (a point light that rides the
 * player, and would otherwise qualify by falling through the corridor default) and the bounce spots
 * (named after the fitting they belong to, so they would inherit its room).
 */
function isRoomFitting(name: string): boolean {
  if (name === "Camera_Fill" || name.endsWith("_bounce")) return false;
  return roomForNameOrNull(name) !== null;
}

/** Practicals that read as warm sodium rather than cold fluorescent. */
const WARM_LIGHTS = ["Undercroft_Light_One", "Undercroft_Light_Two", "Generator_Room_Light"];

// A neutral ambient, not the near-black one the grade started with. At 0.052/0.062/0.082 the
// only thing lighting a surface facing away from a practical was nothing, so every unlit face in
// the game was black and the corridor's contrast came from an absence of light rather than from
// its shape. This is the value the game sets before the grade touches it (Game.ts), kept here so
// the grade has one place to change it.
// Contrast, not brightness. The ambient was the brightest thing in a ward, so every surface sat at
// the same value and a normal map had no direction to respond to: the torch was a warm patch on an
// already-lit room. Dropping it lets the practicals and the beam own the frame. Exposure and the
// tone mapping are untouched, so this is a contrast change, not an exposure change.
// 0.1 -> 0.14, and the reason is a contrast ratio rather than a brightness: the control room's
// counter reads 55 luma on its top and 9 on its front face in the same object, a 6:1 edge that at
// 480 px the eye reads as a hole. Ambient is the one lever that narrows that ratio on every vertical
// face in the building at once. Measured cost is in the frame it was tested in, not asserted here.
// Neutral, not cool. Ambient stands in for bounced light and must not carry a hue: everything it
// touches gets the tint whatever the surface is, so a cool fill makes concrete, cloth, skin and the
// warden's suit all slightly blue. The cold belongs in the lamps. It also matters for fairness - a
// cool band of ceiling between two joists reads as daylight coming in, and it competes with the
// garage's real opening, which is the dark rectangle the room's fairness depends on.
const AMBIENT = new pc.Color(0.2, 0.2, 0.205);
const FOG = new pc.Color(0.016, 0.022, 0.03);

/**
 * Where the camera fill sits relative to the survivor, in metres.
 *
 * The fill used to ride the camera, so its distance to the player was whatever the boom happened
 * to be: 2.05 m at full boom, 0.81 m when the architecture kit put a prop behind the camera and
 * the boom collapsed at spawn. Inverse square turned that into about 6.4x the light on him at the
 * same intensity, and dark fabric lit that hard from 80 cm reads as skin. These numbers stop the
 * boom from being an exposure control: a fixed distance behind him, at chest height, with the
 * intensity set to the illuminance the fill gave at full boom.
 *
 * Chest height, not ankle height. At 0.5 m above his origin the light sat half a metre off the
 * floor with a 3.2 m range, so nearly all of its work landed on the terrazzo within a metre of
 * itself and the floor clipped to white in front of the player. Raised to 1.3 m its falloff
 * reaches the floor at a much shallower angle, further away.
 */
const FILL_DISTANCE = 1.4;
const FILL_HEIGHT = 1.3;

/**
 * The rim light: the second thing that has to be right about lighting the survivor.
 *
 * The fill above gives him form from the camera's side, and at 0.116 of illuminance against a 0.15
 * ambient it is 77% of the flat fill - a key-to-fill ratio of 1.77:1 on a body that needs about 3:1
 * before the eye reads a shape instead of a patch. That is why he reads as a cutout: not the model,
 * not the bag, a lit ratio. Measured on him from directly behind at play size (75 px tall, 28% of
 * frame height) the arms vanish into the torso for the same reason - every surface from shoulder to
 * knee is the same value because every surface is at the same angle to the same light.
 *
 * The fill cannot simply be turned up. Its comment records the measurement that stops it: at 0.23
 * it already puts a hotspot on plaster he stands 0.4 m from, 200.7 of 255 against 38.2 with the
 * light off. Doubling it doubles that, and the documented fix - a character-only render layer -
 * costs shadow maps rather than light.
 *
 * So this light does the other job: it sits 0.45 m BEYOND him along the camera axis, on the side he
 * is walking toward, at 1.6 m. From the camera that lights his far edge, which is the edge the eye
 * reads as shape, and the number that makes it safe rather than another lamp is the RANGE.
 *
 *   0.45 m from his body   0.07 / 0.45^2 = 0.35, which is 2.3x the ambient - a lit edge
 *   1.0 m away             0.07, which is BELOW the ambient - it has stopped being a light
 *   0.4 m off a wall       0.44, against the fill's 1.44 at the same distance
 *
 * A one metre range means the light reaches almost nothing that is not him: in a corridor the walls
 * are 1.9 m away and never see it, and the room behind him is untouched. The one case it can reach
 * is a wall he is walking INTO at under half a metre, which is a hotspot on a surface he is about to
 * be stopped by - and that is the trade recorded here rather than discovered later.
 *
 * Cool, not warm. The fill is warm and stands in for bounced light; a rim that is also warm just
 * brightens him. A cool edge against a warm room separates a body from its background, which is the
 * whole point of a rim.
 */
const RIM_DISTANCE = 0.45;
const RIM_HEIGHT = 1.6;
/** 0.07 at 0.45 m is 0.35 of illuminance: 2.3x the ambient, and below it by a metre. */
const RIM_INTENSITY = 0.07;
/** Short on purpose. This is the number that keeps the light on the man. */
const RIM_RANGE = 1;
/** The player's torch: the one caster that moves with the camera, and the one whose lag shows. */
const TORCH_NAME = "PlayerFlashlightBeam";
/**
 * Beyond this, a caster's map is frozen. Nothing it lights is close enough to the player for a
 * shadow to read, and the light itself is out of range long before here.
 */
const SHADOW_PACE_RANGE = 18;

type CasterEntry = { entity: pc.Entity; light: pc.LightComponent };

export class CinematicRender {
  readonly frame: pc.CameraFrame;
  private tier: RenderTier;
  private slowWindows = 0;
  private fastWindows = 0;
  private elapsed = 0;
  private casterBudget = 0;
  private shadowResolution = 512;
  private readonly casterLights: Array<{ entity: pc.Entity; light: pc.LightComponent }> = [];
  private readonly bounceLights: pc.Entity[] = [];
  private characterFill: pc.Entity | null = null;
  private rimLight: pc.Entity | null = null;
  private playerEntity: pc.Entity | null = null;
  private readonly fillPosition = new pc.Vec3();
  private readonly rimPosition = new pc.Vec3();
  private frameIndex = 0;
  /** Round-robin cursor over the casting practicals: one map per frame, in turn. */
  private shadowCursor = 0;
  /** Lights that have just started casting and need their first map before anything else. */
  private readonly shadowPending: string[] = [];
  /** Where the torch was when its map was last rendered: a torch that has not moved needs no map. */
  private readonly torchLastPosition = new pc.Vec3();
  private readonly torchLastDirection = new pc.Vec3(0, 0, -1);
  private torchPrimed = false;
  private readonly lightBase = new Map<string, { color: pc.Color; intensity: number; range: number }>();

  constructor(
    private readonly app: pc.Application,
    private readonly camera: pc.Entity,
    private readonly mobile: boolean
  ) {
    const component = camera.camera;
    if (!component) throw new Error("CinematicRender needs a camera component");
    this.frame = new pc.CameraFrame(app, component);
    this.tier = mobile ? "balanced" : "high";
    this.gradeScene();
    this.collectCasters();
    this.addCharacterFill();
    this.addCharacterRim();
    this.addBounceLighting();
    this.setTier(this.tier);
  }

  get currentTier(): RenderTier {
    return this.tier;
  }

  /** Ambient, fog and the practicals' colour temperature: the contrast the frame is built on. */
  private gradeScene(): void {
    const scene = this.app.scene;
    scene.ambientLight = AMBIENT;
    scene.fog.color = FOG;
    // Exposure: considered and rejected, with the measurement that rejects it.
    //
    // The frame's highlights are over the curve - the corridor wall in the beam reads 234/236/238 with
    // 89% of a 21x21 window at or above 254, and a 0.90 albedo card clips at 1.5, 2.5 and 4 m - and
    // the obvious lever is this line. It is the wrong one. The same wall patch with the torch off reads
    // 31/36/36, which is 0.015 display-linear: the room is already almost black without the torch.
    // Halving the global term would take it to roughly 15/18/18 and this game is built on being able to
    // see what is coming.
    //
    // The blowout is local: the beam takes a white surface past the top of the curve from four metres
    // while the room behind it sits at 0.015. That is a hot torch and a bloom that spreads it, so the
    // fixes are the beam intensity in FlashlightSystem and the bloom threshold below. Leave this at 1.0.
    scene.exposure = 1.0;

    this.app.root.forEach((node) => {
      const entity = node as pc.Entity & { light?: pc.LightComponent };
      const light = entity.light;
      if (!light) return;
      if (light.type === "directional") return;
      const name = entity.name;
      if (/^(CeilingLight_|WardLight_|Undercroft_Light_|Generator_Room_Light)/.test(name)) {
        this.lightBase.set(name, { color: light.color.clone(), intensity: light.intensity, range: light.range });
        if (WARM_LIGHTS.some((prefix) => name.startsWith(prefix))) {
          // Sodium in the basement, cold fluorescent upstairs: the colour split is what makes
          // the undercroft feel like a different, older part of the building.
          light.color = new pc.Color(1, 0.78, 0.52);
        } else if (name.startsWith("WardLight")) {
          light.color = new pc.Color(0.88, 0.95, 1);
        } else {
          light.color = new pc.Color(0.95, 0.97, 1); // same hue shift as the corridor practical, see HospitalArchitecture
        }
        light.falloffMode = pc.LIGHTFALLOFF_INVERSESQUARED;
      }
    });
  }

  /**
   * A weak light riding the camera.
   *
   * With the practicals overhead and behind the player, everything facing the camera fell to
   * pure black - the survivor read as a hole in the frame rather than a person. This is the
   * bounce a camera crew would add: short range, no shadows, warm enough to separate him from
   * the cold corridor, low enough that it lifts a silhouette without touching the mood. It sits
   * in front of the lens rather than behind it, because a point light at the camera's own origin
   * loses almost all of its output to inverse-square before it reaches a body four metres away.
   *
   * KNOWN LIMIT - the wall pool. This is a camera-space light and it sits approximately at the
   * player, so it lights any surface within about two metres of him. In a corridor that is
   * invisible. When he stands 0.4 m off a wall and faces it, it is a lamp on the plaster:
   * measured on the 844x390 wall pose against a fill-on/fill-off control, the pool peaked at
   * 200.7 of 255 where the same spot reads 38.2 with the fill off, +162 of hotspot, while every
   * wall sample away from the pool was identical (88.0/88.0, 39.3/39.3, 52.9/52.9).
   *
   * The fix is a character-only render layer, and it is not the one-line version. It needs the
   * fill moved onto its own layer, the camera rendering that layer, the survivor drawn in it
   * instead of World, and every practical added to that layer as well - without the last part
   * the fill becomes his only light and he goes black. Tagging his meshes with the fill's layer
   * while he is still drawn in World does nothing, because lighting is per rendered layer: that
   * attempt was built and measured, and the pool went to a 0.0 delta and so did the light on
   * him, torso 74.6 to 27.6, which is exactly the fill-off value.
   *
   * The open question on that fix is cost, not looks: a practical on two rendered layers may
   * render its shadow map twice. At balanced, shadowMapUpdates reads 18 (three casting point
   * lights x six cube faces), so a double shows as 36 - invisible on a harness, felt on a phone.
   * Measure it on a settled frame, polling the frame stats until they stop changing, not on a
   * fixed timeout: a timeout catches the scene mid-load and reports two different scenes as an
   * A/B (primitives 150660 against 35686 in samples 400 ms apart).
   */
  private addCharacterFill(): void {
    const fill = new pc.Entity("Camera_Fill");
    fill.addComponent("light", {
      type: "point",
      color: new pc.Color(0.92, 0.82, 0.7),
      // Measured at the spawn pose on the 844x390 frame packaging uses, region means 0-255,
      // torso / upper wall left. Fill off: 28 / 87.
      //   at the lens, 0.4, range 7 -> 47 / 108
      //   at the lens, 0.8, range 7 -> 74 / 154   (wall already pale - this is the haze)
      //   at the lens, 1.2, range 7 -> 93 / 193
      //   this light, 0.5, range 2.2, 2.4 m down the lens axis -> 75 / 92
      // The last row is the point: it buys the body separation of a 0.8 lens fill for a fifth of
      // the wall lift. Inverse square spends a lens-mounted light on the pale wall beside it
      // before it ever reaches a body four metres out; off his shoulder it lights him instead.
      // 0.23 at 1.4 m is the illuminance this light gave at full boom when it rode the camera:
      // 0.5 / 2.05^2. Same look on the survivor, without the boom being able to change it.
      intensity: 0.23,
      range: 3.2,
      castShadows: false,
      falloffMode: pc.LIGHTFALLOFF_INVERSESQUARED
    });
    this.app.root.addChild(fill);
    this.characterFill = fill;
    this.placeCharacterFill();
    this.placeCharacterRim();
  }

  /**
   * Puts the fill a fixed distance behind the survivor, on the camera's side of him.
   *
   * The distance is what matters: inverse square means a light whose range to the subject changes
   * with the camera boom is an exposure control nobody asked for. Placing it from the player each
   * frame keeps his exposure constant at any boom length, and it takes the light off the lens as
   * a side effect, so it no longer lands on the floor and the plaster in front of the camera.
   */
  private placeCharacterFill(): void {
    const fill = this.characterFill;
    if (!fill) return;
    const player = this.playerEntity ?? (this.playerEntity = this.app.root.findByName("Player") as unknown as pc.Entity);
    if (!player) return;
    const forward = this.camera.forward;
    const position = player.getPosition();
    this.fillPosition.set(
      position.x - forward.x * FILL_DISTANCE,
      position.y + FILL_HEIGHT,
      position.z - forward.z * FILL_DISTANCE
    );
    fill.setPosition(this.fillPosition);
  }

  /**
   * The rim: a short-range, cool point light on the far side of the survivor.
   *
   * Placed from the player every frame for the same reason the fill is - the camera boom must not be
   * able to change how he is lit - but on the opposite side, because the fill already owns the
   * camera side and the two together are what turns a flat cutout into a body: one light on the face
   * he shows the camera, one edge on the far shoulder.
   */
  private addCharacterRim(): void {
    const rim = new pc.Entity("Camera_Rim");
    rim.addComponent("light", {
      type: "point",
      color: new pc.Color(0.72, 0.82, 1),
      intensity: RIM_INTENSITY,
      range: RIM_RANGE,
      castShadows: false,
      falloffMode: pc.LIGHTFALLOFF_INVERSESQUARED
    });
    this.app.root.addChild(rim);
    this.rimLight = rim;
    this.placeCharacterRim();
  }

  /** Keeps the rim half a metre beyond the survivor, on the side he is walking toward. */
  private placeCharacterRim(): void {
    const rim = this.rimLight;
    if (!rim) return;
    const player = this.playerEntity ?? (this.playerEntity = this.app.root.findByName("Player") as unknown as pc.Entity);
    if (!player) return;
    const forward = this.camera.forward;
    const position = player.getPosition();
    this.rimPosition.set(
      position.x + forward.x * RIM_DISTANCE,
      position.y + RIM_HEIGHT,
      position.z + forward.z * RIM_DISTANCE
    );
    rim.setPosition(this.rimPosition);
  }

  /**
   * Bounce light, faked.
   *
   * There is no global illumination here: every surface is lit by the practicals directly, so the
   * ceiling between two fixtures is black and a corner is as dark as a hole. In a real corridor
   * the floor throws a good part of that light back up. This puts a wide, weak spot on each
   * practical aimed at the ceiling, plus a very dim directional from below to lift undersides -
   * the same cheat every cheap engine uses, and the one that stops a lit room reading as a set of
   * black slabs above the lights.
   */
  private addBounceLighting(): void {
    const bounce = new pc.Entity("Bounce_Fill");
    bounce.addComponent("light", {
      type: "directional",
      color: new pc.Color(0.5, 0.55, 0.62),
      intensity: 0.09,
      castShadows: false
    });
    // A directional light travels along its entity's -Z, so +90 about X aims it straight up:
    // this is the floor's contribution arriving from below.
    bounce.setEulerAngles(90, 0, 0);
    this.app.root.addChild(bounce);

    this.app.root.forEach((node) => {
      const entity = node as pc.Entity & { light?: pc.LightComponent };
      const light = entity.light;
      if (!light || light.type !== "point") return;
      if (!isRoomFitting(entity.name)) return;
      const position = entity.getPosition();
      const up = new pc.Entity(`${entity.name}_bounce`);
      up.addComponent("light", {
        type: "spot",
        color: light.color.clone(),
        // Left as it was: measured at the wedge pose, widening this and dropping it below the
        // ceiling moved the ceiling band by 2.3 of 255 and nothing else, so the haze was never
        // this light. It stays narrow and near the ceiling until something needs it changed.
        // 1.6 lit the ceiling hard enough that the ward read as a lit room with a torch in it:
        // measured torch-off at the ward doorway, the bounce spots carried 27 of 128 mean luma
        // (ambient carried 1). The torch has to be the brightest thing in the room, so the fake
        // bounce comes down to a suggestion of a floor.
        // A fraction of the practical it belongs to, not a constant. 0.55 is the value that was
        // measured as right on a 0.6 practical, so the fraction is 0.55/0.6 and a practical that
        // comes down takes its bounce with it. As a constant it did not: when the corridor's
        // CeilingLight_* went to 0.45 the bounce stayed at 0.55 and ended up brighter than the
        // fitting it was pretending to be light from, which is free light in the ceiling and is why
        // that cut bought less than the numbers predicted. The corridor's kit practicals
        // (Corridor_Practical_*) have no bounce at all - they do not match the name filter above -
        // and adding one would put light back, so they are left without.
        intensity: Math.max(0.02, light.intensity * (0.55 / 0.6)),
        range: 5.2,
        innerConeAngle: 70,
        outerConeAngle: 100,
        castShadows: false,
        falloffMode: pc.LIGHTFALLOFF_INVERSESQUARED
      });
      up.setPosition(position.x, position.y + 0.1, position.z);
      up.setEulerAngles(90, 0, 0);
      this.app.root.addChild(up);
      this.bounceLights.push(up);
    });
  }

  /**
   * A bounce light only matters while the player is near it: each one is another light in the
   * forward pass. Radius rather than a nearest-N list, because the nearest lights are usually
   * behind the camera and the ceiling the player is looking at is the one ahead.
   */
  private updateBounceBudget(): void {
    const radius = this.tier === "high" ? 20 : this.tier === "balanced" ? 16 : 12;
    const origin = this.camera.getPosition();
    let enabled = 0;
    const ranked = this.bounceLights
      .map((entity) => ({ entity, distance: entity.getPosition().distance(origin) }))
      .sort((a, b) => a.distance - b.distance);
    for (const item of ranked) {
      const wanted = item.distance <= radius && enabled < 10;
      if (wanted) enabled += 1;
      if (item.entity.enabled !== wanted) item.entity.enabled = wanted;
    }
  }

  private setTier(tier: RenderTier): void {
    this.tier = tier;
    const settings = TIERS[tier];
    const frame = this.frame;

    // HDR scene target: the practicals and the panel emissives can exceed white here, which is
    // exactly what the tone mapper and the bloom need.
    frame.rendering.toneMapping = pc.TONEMAP_ACES;
    frame.rendering.samples = tier === "high" ? 4 : 1;
    frame.rendering.renderTargetScale = settings.renderScale;
    // CAS sharpening. It exists to correct the upscale, so its strength follows the tier's
    // renderScale and not the tier's name: balanced now draws at 1.0 and has no upscale to correct,
    // and 0.35 there is a halo generator rather than a sharpener - the edge rings read as detail at
    // first glance and as a filter at second. High draws at 1.0 too and keeps a light 0.2 for the
    // compositor's own upscale.
    //
    // Low is the tier that does upscale (0.8), and the earlier value here was the strongest in the
    // table, 0.35 - so the device that already loses resolution was handed the hardest sharpening
    // on top of it, which is the double resample this file's own comment above says was removed.
    // Sharpening a frame that has just been upscaled amplifies the upscale's own edges rather than
    // correcting them. The strength is now derived from renderScale, so no tier can sharpen harder
    // than the amount of upscaling it is compensating for: low lands at 0.15 x 0.8 = 0.12, which is
    // the mildest value in the table and the one that matches the smallest render.
    // NOT MEASURED on a device: this is arithmetic from the rule, and the phone's own frame is the
    // instrument that would set the final number.
    const sharpnessAtFullScale = tier === "high" ? 0.2 : 0.15;
    frame.rendering.sharpness = sharpnessAtFullScale * Math.min(1, settings.renderScale);

    frame.ssao.type = settings.ssao ? pc.SSAOTYPE_COMBINE : pc.SSAOTYPE_NONE;
    frame.ssao.samples = settings.ssaoSamples;
    // 22 metres is not an occlusion radius, it is the width of the building: at that size the pass
    // can only produce broad soft darkening, so a wall meeting a floor had no contact shadow and a
    // dado band had no lip. Two metres is the scale of a corner. The tap count goes up with it,
    // because at a small radius the same taps go noisy rather than crisp, and the fix for noise is
    // samples rather than radius.
    frame.ssao.radius = settings.ssaoRadius;
    frame.ssao.intensity = 0.9;
    frame.ssao.power = 3.2;
    frame.ssao.minAngle = 6;
    frame.ssao.blurEnabled = true;
    frame.ssao.randomize = true;
    frame.ssao.scale = settings.ssaoScale;

    frame.bloom.enabled = settings.bloom;
    frame.bloom.intensity = 0.55;
    // The threshold is a highlight cut, not a look: at 0.85 a lit wall was over it, so the wall itself
    // bloomed and the bloom was what carried 213/249/255 across 3,824 pixels of the C-12 doorway.
    // Above the wall's own level, only the practicals and the emissive panels bleed.
    frame.bloom.threshold = 1.15;
    frame.bloom.blurLevel = 8;
    frame.bloom.highQuality = false;

    frame.grading.enabled = true;
    frame.grading.brightness = 0.99;
    frame.grading.contrast = 1.16;
    frame.grading.saturation = 0.88;
    frame.grading.tint = new pc.Color(0.95, 0.99, 1.05);

    frame.colorEnhance.enabled = true;
    frame.colorEnhance.shadows = -0.16;
    frame.colorEnhance.highlights = 0.06;
    frame.colorEnhance.midtones = 0.04;
    frame.colorEnhance.vibrance = -0.1;
    frame.colorEnhance.dehaze = 0.1;

    frame.fringing.enabled = settings.fringing;
    frame.fringing.intensity = 0.12;

    // The DOM breath vignette owns the frame edges; a renderer vignette would double it.
    frame.vignette.enabled = false;
    frame.taa.enabled = false;
    frame.dof.enabled = false;
    frame.volumetricFog.enabled = false;

    this.applyShadows(settings.shadowAtlas, settings.shadowCasters);
    this.updateBounceBudget();
    console.info(`[render] tier ${tier}: ssao ${settings.ssao ? settings.ssaoSamples + " taps @" + settings.ssaoRadius + "m" : "off"}, ` +
      `bloom on, scale ${settings.renderScale}, ${settings.shadowCasters} shadow caster(s) at ${this.shadowResolution}px`);
  }

  /**
   * The lights that are allowed to cast a shadow, whichever tier is active.
   *
   * This is a rule, not a snapshot. It used to run once in the constructor against a fixed list of
   * names, which meant two things could go wrong silently: a light created after the constructor -
   * anything the game adds at runtime - was never in it, and a practical that was in the scene but
   * not in the list was never in it either. Neither failure announces itself: the light simply
   * casts nothing, and a scene with one shadow too few looks like a scene with a soft light.
   *
   * A light qualifies if it is a point light and either it is one of the named practicals or it has
   * asked for shadows itself. That way the list is derived from the scene every time it is built,
   * and refreshCasters() rebuilds it as the scene changes.
   */
  private collectCasters(): void {
    this.casterLights.length = 0;
    this.app.root.forEach((node) => {
      const entity = node as pc.Entity & { light?: pc.LightComponent };
      const light = entity.light;
      if (!light) return;
      // Spots as well as points: the player's torch is a spot, and a torch that cannot cast a
      // shadow is a torch whose light passes through walls.
      if (light.type !== "point" && light.type !== "spot") return;
      if (!isRoomFitting(entity.name) && !light.castShadows) return;
      this.casterLights.push({ entity, light });
    });
  }

  /**
   * Rebuilds the caster list as the scene changes, and re-runs the budget if the set moved.
   *
   * Called on a slow tick rather than once, so a light added at any point in the game's life is
   * picked up. Comparing the signature rather than the length catches a light being swapped for
   * another in the same frame.
   */
  private refreshCasters(): void {
    const before = this.casterLights.map((entry) => entry.entity.name).join("|");
    this.collectCasters();
    const after = this.casterLights.map((entry) => entry.entity.name).join("|");
    if (before !== after) {
      console.info(`[render] shadow casters changed: ${before || "none"} -> ${after || "none"}`);
      this.selectCasters(true);
    }
  }

  private applyShadows(atlasResolution: number, casters: number): void {
    // The shadow atlas only ever grows: setting lightTextureAtlas.shadowAtlasResolution to 512
    // reads back 2048, so the tier cannot shrink the atlas. What it can shrink is the map each
    // casting light gets, 1024 at high and 512 at balanced and low, which is the number that
    // actually shows on a phone.
    //
    // Every shadow-casting practical costs a full depth pass over the room: measured at 390x844,
    // five casters are 602 shadow draw calls, three are 388, one is 131, none is 0, against 286
    // forward. The tier decides how many lights are worth that; which lights is decided by where
    // the player is.
    //
    // THE FIGURES ABOVE ARE NOT REPRODUCIBLE AT THE CORRIDOR POSE AND SHOULD NOT BE USED TO PRICE A
    // CASTER. Measured 31 Dec on b77d615, corridor pose (0.9, 1.6, -4.6, yaw 0, pitch -6), 320x180,
    // torch acquired, four consecutive settled frames after the static-batch line:
    //   shadowCasters 5 (the high tier)   414 total / 298 forward / 115 shadow
    //   shadowCasters 4                   414 / 298 / 115
    //   shadowCasters 3                   414 / 298 / 115
    // The caster set really did change between those runs - at budget 3 the casting lights were the
    // beam, Corridor_Practical_0, CeilingLight_0 and Station_Records, and Corridor_Practical_-6 and
    // _6 had given up their maps - and the shadow draw count did not move by a single call. So at
    // this pose the shadow pass is not caster-count-bound, and dropping a caster there costs light
    // and saves nothing. The 602/388/131 figures were taken at 390x844 at some other pose or build;
    // they are kept rather than deleted so nobody re-derives them, but they do not describe this one.
    this.casterBudget = casters;
    this.shadowResolution = atlasResolution >= 2048 ? 1024 : 512;
    // The player's torch casts a shadow at every tier but the lowest. It is the one light in the
    // game whose shadows are not decoration - without them the beam goes through walls - but it is
    // also the light that moves every frame, so it is the first thing to give up when the frame
    // budget is tight. Low tier is where the frame budget is tight.
    const beam = this.app.root.findByName("PlayerFlashlightBeam") as pc.Entity | null;
    // The torch casts at every tier. It is the only light the player owns, and its shadow is how he
    // reads depth, distance and whether something is standing between him and the wall - a low tier
    // that switches it off makes the corridor go flat on exactly the phones that can least afford to
    // look bad. Low pays for it out of the caster budget instead: the beam sits at the camera, so it
    // is the nearest caster and it wins the single slot on its own.
    if (beam?.light) beam.light.castShadows = true;
    this.refreshCasters();
    this.selectCasters(true);
  }

  /**
   * Puts the shadow budget on the practicals nearest the player.
   *
   * The level is longer than any shadow range, so a fixed list leaves the player walking through
   * the far half of it in unshadowed light. Switching re-renders the shadow maps for that frame,
   * so it only happens when an incoming light is meaningfully closer than the farthest light that
   * is casting now.
   *
   * Anything A/B testing shadow casters must move `casterBudget` or change this code, and must not
   * set a light's `castShadows` at runtime: this runs every update and rewrites the flag from
   * `ranked.slice(0, budget)` (the write is below), so the measurement depends on where the frame
   * lands relative to the rewrite - a caster turned off by hand reads as on one frame later.
   */
  private selectCasters(force = false): void {
    if (this.casterLights.length === 0) return;
    const origin = this.camera.getPosition();
    const ranked = this.casterLights
      .map((entry) => ({ entry, distance: entry.entity.getPosition().distance(origin) }))
      .sort((a, b) => a.distance - b.distance);
    const budget = Math.max(0, Math.min(this.casterBudget, ranked.length));
    let wanted = ranked.slice(0, budget).map((item) => item.entry.entity);
    // ONE SLOT BELONGS TO THE ROOM THE PLAYER IS STANDING IN.
    //
    // Ranked purely by metres, the torch takes the nearest slot - it sits at the camera - and every
    // other fitting in the level competes for what is left on distance alone. Measured from inside
    // the left ward cell on 31 Dec: the fitting 1.5 m overhead was not casting, while a corridor
    // light 12.8 m away was, so the room the player was standing in had no shadow in it at all and
    // the corridor he had left had one. A fitting whose range actually reaches him is by definition
    // the light of the room he is in, so it takes a slot ahead of anything further away.
    //
    // Same number of maps, not one more: this decides which light gets the budget, not how big it is.
    // BALANCED AND ABOVE ONLY, and the reason is the weakest device rather than the look. At low
    // tier the budget is ONE map and the torch already owns it, so reserving a slot for the room
    // there would cost a second depth pass on exactly the phone that cannot afford one. So the
    // reservation only applies when there are at least two slots: on balanced (3) the torch keeps
    // one and the room takes one, which is the same count as before - a different light, not an
    // extra map. On low, the room keeps no shadow and the torch keeps its single map, unchanged.
    const inside = budget >= 2
      ? ranked.find((item) => item.entry.entity.name !== "PlayerFlashlightBeam"
        && item.entry.light.range > item.distance)
      : undefined;
    if (inside && !wanted.includes(inside.entry.entity)) {
      wanted = [inside.entry.entity, ...wanted.slice(0, budget - 1)];
    }

    if (!force) {
      const casting = this.casterLights.filter((entry) => entry.light.castShadows);
      const same = casting.length === wanted.length && wanted.every((entity) => casting.some((entry) => entry.entity === entity));
      if (same) return;

      // Hysteresis. The comparison is between the light that would come in and the farthest light
      // that is casting now - comparing against the nearest one always reads as "not worth it",
      // because the incoming light is by definition farther than it.
      const castingRanked = ranked.filter((item) => casting.some((entry) => entry.entity === item.entry.entity));
      const farthestCasting = castingRanked[castingRanked.length - 1];
      const incoming = ranked.find((item) => !casting.some((entry) => entry.entity === item.entry.entity));
      if (incoming && farthestCasting && incoming.distance > farthestCasting.distance - 3) return;
    }

    for (const { entity, light } of this.casterLights) {
      const cast = wanted.includes(entity);
      if (light.castShadows !== cast) {
        light.castShadows = cast;
        // A light that has just been given a slot has no map yet. Without this it waits its turn in
        // the round-robin - up to a whole rotation of frames with a shadow that is simply missing.
        if (cast) this.notePendingShadow(entity.name);
      }
      if (!cast) continue;
      light.shadowResolution = this.shadowResolution;
      light.shadowDistance = 13;
      light.shadowType = pc.SHADOW_PCF5_32F;
      light.shadowBias = 0.05;
      light.normalOffsetBias = 0.03;
    }
  }

  /** A light that has just started casting has no map yet; give it the next frame's slot. */
  private notePendingShadow(name: string): void {
    if (!this.shadowPending.includes(name)) this.shadowPending.push(name);
  }

  /**
   * Shadow maps are paced one per frame, round-robin, never all of them on the same frame.
   *
   * This used to refresh every casting map on the same frame, one frame in three (`frameIndex % 3`),
   * and that is a square wave rather than a throttle. Measured 1 Jan on 4d28b46 at the spawn pose,
   * 873x393, tier high, ten settled frames: the frames that refreshed read 1091 draw calls total /
   * 712 shadow, the frames that did not read 324 / 0. A 3.4x spike every third frame, forever. On a
   * phone that is a frame-time hitch that comes and goes while the player walks, which is what he
   * reported, and no average over the window shows it.
   *
   * A hitch is worse than a slow frame. The same six maps spread one per frame cost about one map's
   * depth pass on every frame (roughly 119 draw calls at this pose) instead of 712 on one frame and
   * zero on the next two. The total stops swinging and the shadows stay where the player can see
   * them, which is the trade this makes.
   *
   * One slot per frame, in this order:
   *  1. a light that has just started casting, so its first map is not a hole (see notePendingShadow);
   *  2. the player's torch, on alternate frames, while it is actually moving;
   *  3. the next casting practical in rotation.
   * The torch takes every other frame rather than every frame on purpose: a torch that refreshes on
   * every frame it moves puts the whole spike back on the frame a practical also comes due. At 60 fps
   * a torch map one frame old is 16 ms of lag on the shadow of the doorframe in front of him.
   *
   * What this gives up, stated honestly because the first version of this comment understated it: the
   * torch takes every other slot while it moves, so a practical refreshes once per 2 x (casting
   * practicals) frames - 10 frames with five practicals, against every 3 frames before. A creature
   * walking under a room light therefore trails its shadow by 2 x practicals frames: about 166 ms at
   * 60 fps, and 300-400 ms on a phone running at 25-30 fps. A static corridor does not show it; a
   * moving creature under a practical does, and if that is reported the answer is the slot ORDER, not
   * undoing the pacing - give the slot to the nearest casting light so the lag lands where the player
   * is not looking. That keeps the one-map-per-frame property and is a tie-break change.
   */
  private paceShadows(): void {
    const origin = this.camera.getPosition();
    const casting: CasterEntry[] = [];

    for (const entry of this.casterLights) {
      const { entity, light } = entry;
      if (!light.castShadows || entity.getPosition().distance(origin) > SHADOW_PACE_RANGE) {
        if (light.shadowUpdateMode !== pc.SHADOWUPDATE_NONE) light.shadowUpdateMode = pc.SHADOWUPDATE_NONE;
        continue;
      }
      casting.push(entry);
    }
    if (casting.length === 0) return;

    const torch = casting.find((entry) => entry.entity.name === TORCH_NAME);
    const practicals = casting.filter((entry) => entry !== torch);

    // A still torch needs no new map: the room, the geometry and his own shadow are all where they
    // were. This is what makes standing still cheaper than walking, which is the right way round.
    let torchMoved = true;
    if (torch && this.torchPrimed) {
      torchMoved = torch.entity.getPosition().distanceSq(this.torchLastPosition) > 0.0004
        || torch.entity.forward.dot(this.torchLastDirection) < 0.99999;
    }

    let chosen: CasterEntry | undefined;
    // 1. A light that has just started casting gets the next free frame, ahead of everything else:
    // it has no map at all yet, and a caster with no map reads as a light that casts nothing.
    while (this.shadowPending.length > 0 && !chosen) {
      const name = this.shadowPending.shift();
      if (name !== undefined) chosen = casting.find((entry) => entry.entity.name === name);
    }
    // 2. The torch, every other frame, while it is moving.
    if (!chosen && torch && torchMoved && this.frameIndex % 2 === 0) chosen = torch;
    // 3. The next practical in rotation.
    if (!chosen && practicals.length > 0) {
      chosen = practicals[this.shadowCursor % practicals.length];
      this.shadowCursor = (this.shadowCursor + 1) % practicals.length;
    }
    if (!chosen) chosen = torch ?? casting[0];

    for (const entry of casting) {
      const want = entry === chosen ? pc.SHADOWUPDATE_THISFRAME : pc.SHADOWUPDATE_NONE;
      if (entry.light.shadowUpdateMode !== want) entry.light.shadowUpdateMode = want;
    }

    if (torch && chosen === torch) {
      this.torchLastPosition.copy(torch.entity.getPosition());
      this.torchLastDirection.copy(torch.entity.forward);
      this.torchPrimed = true;
    }
  }

  /**
   * Feeds the frame budget back into the tier. Two seconds of slow frames drops a tier; a long
   * stretch of comfortable ones earns one back, but never above the tier the device started on.
   */
  update(dt: number, fps: number): void {
    // Per-frame work first: the fps guard below only lets the tier logic run twice a second.
    this.frameIndex = (this.frameIndex + 1) % 600;
    if (this.frameIndex % 120 === 0) this.refreshCasters();
    this.placeCharacterFill();
    this.placeCharacterRim();
    this.paceShadows();

    if (!Number.isFinite(fps) || fps <= 0) return;
    this.elapsed += dt;
    if (this.elapsed < 2) return;
    this.elapsed = 0;

    // The player moves; the shadow budget follows, at most once per window.
    this.selectCasters();
    this.updateBounceBudget();

    if (fps < 42) {
      this.slowWindows += 1;
      this.fastWindows = 0;
    } else if (fps > 57) {
      this.fastWindows += 1;
      this.slowWindows = 0;
    } else {
      this.slowWindows = 0;
      this.fastWindows = 0;
    }

    const order: RenderTier[] = this.mobile ? ["balanced", "low"] : ["high", "balanced", "low"];
    const index = order.indexOf(this.tier);
    if (this.slowWindows >= 3 && index < order.length - 1) {
      this.slowWindows = 0;
      this.setTier(order[index + 1]);
    } else if (this.fastWindows >= 15 && index > 0) {
      this.fastWindows = 0;
      this.setTier(order[index - 1]);
    }
  }

  destroy(): void {
    this.frame.destroy();
  }
}
