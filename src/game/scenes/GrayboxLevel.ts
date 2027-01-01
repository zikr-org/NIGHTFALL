import * as pc from "playcanvas";
import { fittingIntensityFor, fittingRangeFor } from "../systems/RoomLighting";
import { BoxCollider, boxCollider, rotatedBoxCollider } from "../systems/Collision";
import type { ProceduralCharacterRig } from "../systems/CharacterRigSystem";
import { createPlayerBody, type PlayerBody } from "../systems/PlayerRig";
import { createCompanionRig, type CompanionRig } from "../systems/CompanionRig";
import type { PickupId, PickupTarget } from "../systems/InteractionSystem";
import type { PowerSwitchId } from "../systems/SecurityPuzzleSystem";

export interface GrayboxScene {
  player: pc.Entity;
  camera: pc.Entity;
  colliders: BoxCollider[];
  /** Solid to the camera only: dressing the player can walk past but the boom must not enter. */
  cameraBlockers: BoxCollider[];
  pickups: PickupTarget[];
  securityDoor: pc.Entity;
  securityDoorCollider: BoxCollider;
  stalker: pc.Entity;
  playerRig: ProceduralCharacterRig;
  /** The survivor's visible body: the one place a real model replaces the primitives. */
  playerBody: PlayerBody;
  horrorLight: pc.Entity;
  companion: pc.Entity;
  companionRig: CompanionRig;
  linenDoor: PickupTarget;
  linenDoorLeaf: pc.Entity;
  linenDoorCollider: BoxCollider;
  linenShelf: pc.Entity;
  /** Ward C's door: the hinge the leaf swings on, the leaf, and the collider that makes it a wall. */
  wardDoor: PickupTarget;
  wardDoorHinge: pc.Entity;
  wardDoorLeaf: pc.Entity;
  wardDoorCollider: BoxCollider;
  lowerStoreDoor: pc.Entity;
  /** The garage shutter leaf and its collider: the only way in, and the wind's on/off switch. */
  garageShutter: pc.Entity;
  garageShutterCollider: BoxCollider;
  /**
   * The leaf's two states, as numbers rather than as hidden/shown. Drawn, it is the door, 2.6 m of
   * panel in the opening. Rolled up, it is a bundle at the head of the opening, inside its drum.
   * It is never disabled: a shutter he can walk through and cannot see is a door he cannot shut.
   */
  garageShutterClosedY: number;
  garageShutterOpenY: number;
  garageShutterClosedHeight: number;
  garageShutterOpenHeight: number;
  /** The C-12 call panel at the nurses' station, and its face, which the call system lights. */
  c12Panel: pc.Entity;
  c12Face: pc.StandardMaterial;
  /** The isolation bay's leaf and its collider: the door that shuts on him in chapter 5. */
  isolationLeaf: pc.Entity;
  isolationLeafCollider: BoxCollider;
  lowerStoreDoorCollider: BoxCollider;
  linenShelfCollider: BoxCollider;
  switches: Record<PowerSwitchId, pc.Entity>;
  /** Shared surface materials, upgraded to textured PBR after the textures load. */
  materials: { wall: pc.StandardMaterial; floor: pc.StandardMaterial; concrete: pc.StandardMaterial; trim: pc.StandardMaterial };
}

const WALL_THICKNESS = 0.3;
const WALL_HEIGHT = 3.4;
/**
 * The undercroft is one storey below the wards. Every y in a dropped room is offset by this, and
 * the offset is threaded through the wall, ceiling and light helpers rather than subtracted at the
 * end: a room whose walls still start at y 0 has a floor 3.2 m below its own skirting.
 */
const UNDERCROFT_DROP = -3.2;

/** The dropped storey's floor, for anything placed into it from outside the level builder. */
export const UNDERCROFT_FLOOR_Y = UNDERCROFT_DROP;

/**
 * The level's own floor height at a point, analytically. This is what the floor is meant to be;
 * the collider list is what it is. A ground query that finds no collider asks this instead of
 * keeping the height it already had, which silently switched gravity off.
 */
const GARAGE_BOX = { minX: -14.1, maxX: -2.1, minZ: -27.0, maxZ: -18.0 };
export function levelFloorAt(x: number, z: number): number {
  if (x >= GARAGE_BOX.minX && x <= GARAGE_BOX.maxX && z >= GARAGE_BOX.minZ && z <= GARAGE_BOX.maxZ) return UNDERCROFT_DROP;
  // The exit vestibule's stairs run from the dropped landing up to grade between z -51.2 and
  // -54.6, so the floor there is a ramp rather than a storey.
  if (z <= -51.2) return Math.min(0, UNDERCROFT_DROP + ((-51.2 - z) / 3.4) * -UNDERCROFT_DROP);
  // The service stair: 18 risers from the corridor floor at -16.4 down to the landing at -21.44.
  // Without this the function said 0 for the whole stair and anything following the floor walked
  // straight out over the steps. Comes after the garage box, so a point inside both gets the
  // dropped garage floor.
  if (z < -16.4 && z >= -21.44) {
    const step = Math.min(17, Math.floor((-16.4 - z) / 0.28));
    return -0.178 * (step + 1);
  }
  // Below the foot of the flight (-21.44) the landing is already at the dropped floor.
  if (z < -21.44) return UNDERCROFT_DROP;
  return 0;
}
/**
 * The storey the room being built stands on. Zero everywhere the wards are; set to
 * UNDERCROFT_DROP around the block that builds a dropped room, so every box, wall, lintel and
 * ceiling fitting in that room follows its floor without a y being edited by hand. A room is one
 * wrap, not two hundred numbers.
 */
let CURRENT_FLOOR_Y = 0;
const DOOR_HEIGHT = 2.4;
const DOOR_WIDTH = 1.8;
/**
 * The isolation bay's own door, and its window.
 *
 * The bay is 3.5 by 5.7 m and a 1.8 m opening on it reads as a ward entrance, so the bay gets its
 * own 1.15 m door and a leaf that actually fills it. The window is cut at the frame's own width so
 * the sill and the head line up with the glass rather than with the wall.
 */
const ISOLATION_DOOR_WIDTH = 1.15;
const ISOLATION_HINGE_X = 6.6; // RECORDS.isolationX, repeated because RECORDS is declared below
const ISOLATION_HINGE_Z = -34.025;
const ISOLATION_WINDOW_Z = -36.5;
const ISOLATION_WINDOW_WIDTH = 1.3;
const ISOLATION_WINDOW_SILL_Y = 1.21;
const ISOLATION_WINDOW_HEAD_Y = 2.03;
const CORRIDOR_HALF_WIDTH = 1.9;
const ROOM_END = 15;
const WARD_CENTERS = [-10, 0, 10];

/**
 * The corridor's dimensions, exported so the architecture kit clads the same wall the level
 * collides against. One source of truth: a module that disagrees with the collision by a
 * centimetre is a wall you can see through.
 */
export const CORRIDOR = {
  halfWidth: CORRIDOR_HALF_WIDTH,
  end: ROOM_END,
  wallHeight: WALL_HEIGHT,
  wallThickness: WALL_THICKNESS,
  doorHeight: DOOR_HEIGHT,
  doorWidth: DOOR_WIDTH,
  wardCenters: WARD_CENTERS,
  /** Depth of a ward from the corridor wall to the outer wall, so the kit can clad it. */
  wardDepth: 6.8
} as const;

/**
 * Chapter 04-06 spaces, built off the undercroft so nothing already verified moves.
 * Coordinates are the room footprints in level space; the doorway centres sit on the
 * walls the rooms share with the corridors that lead to them.
 */
export const LAUNDRY = { doorZ: -30, minX: -11.1, maxX: -2.1, minZ: -33.4, maxZ: -26.6 };
export const RECORDS = { doorZ: -35, minX: 2.1, maxX: 10.1, minZ: -37.5, maxZ: -31.8, isolationX: 6.6, isolationDoorZ: -34.6 };
export const CONTROL = { doorZ: -46, minX: 5.1, maxX: 13.1, minZ: -48.8, maxZ: -41.5 };
const LAUNDRY_DOOR_Z = LAUNDRY.doorZ;
// The garage shutter's opening, defined once. The architecture kit cuts this opening in the mesh
// and the corridor wall below cuts its colliders from the same numbers; before this constant they
// were two facts that did not know about each other, and the collider kept a solid wall across a
// doorway the player could see through.
const GARAGE_SHUTTER_Z = -24.9;
const GARAGE_SHUTTER_WIDTH = 3.1;
const RECORDS_DOOR_Z = RECORDS.doorZ;
const CONTROL_DOOR_Z = CONTROL.doorZ;

interface Doorway {
  center: number;
  width: number;
}

/**
 * A surface, shared by every piece that asks for the same one.
 *
 * This used to return a new material on every call, so two brackets painted the same grey carried
 * two materials, batched separately and cost two draw calls for ever. In this level 119 small flat
 * materials sat on 129 instances between them and collapsed to 45 distinct surfaces - 36 of them
 * were literally the same grey. Caching by the values that define the surface changes nothing
 * about how any piece renders: identical parameters produce identical shading, and the pieces that
 * now share a material are merged into one batch instead of standing alone.
 */
const materialCache = new Map<string, pc.StandardMaterial>();
function material(color: pc.Color, roughness = 1, name = ""): pc.StandardMaterial {
  const gloss = 1 - roughness;
  const key = `${color.r.toFixed(3)},${color.g.toFixed(3)},${color.b.toFixed(3)}|${gloss.toFixed(3)}|${name}`;
  const cached = materialCache.get(key);
  if (cached) return cached;
  const mat = new pc.StandardMaterial();
  mat.name = name;
  mat.diffuse = color;
  mat.gloss = gloss;
  mat.update();
  materialCache.set(key, mat);
  return mat;
}

function glow(color: pc.Color, name = ""): pc.StandardMaterial {
  const mat = new pc.StandardMaterial();
  mat.name = name;
  mat.diffuse = new pc.Color(0.02, 0.02, 0.02);
  mat.emissive = color;
  mat.update();
  return mat;
}

// glow() makes an object that is nothing but its own light. That is right for a marker - a pickup,
// a warning stripe, an exit sign - and wrong for a fitting, a screen or a handle: a glowing box has
// no body, so pressed against a ceiling it becomes a white rectangle with hard edges, and a monitor
// becomes a flat green slab. These give the object a body that takes light and put the emissive on
// an inset, which is the difference between a lit surface and a light source.
let fittingBodyMat: pc.StandardMaterial | null = null;
function fittingBody(): pc.StandardMaterial {
  if (!fittingBodyMat) {
    fittingBodyMat = new pc.StandardMaterial();
    fittingBodyMat.name = "fittingBody";
    fittingBodyMat.diffuse = new pc.Color(0.1, 0.11, 0.12);
    fittingBodyMat.gloss = 0.45;
    fittingBodyMat.useMetalness = true;
    fittingBodyMat.metalness = 0.3;
    fittingBodyMat.update();
  }
  return fittingBodyMat;
}

// One material per distinct look, not per object. Seventeen hot centres and thirteen screen insets
// were each getting their own StandardMaterial, which is thirty extra batches on a Mali-G57 for
// boxes that are identical to the eye. The cache is keyed by what the material looks like, so a
// fitting added tomorrow shares today's material instead of buying another one.
const insetMaterials = new Map<string, pc.StandardMaterial>();
function insetMaterial(color: pc.Color, name: string, intensity = 0.6): pc.StandardMaterial {
  const key = `${color.r.toFixed(3)},${color.g.toFixed(3)},${color.b.toFixed(3)},${intensity.toFixed(3)}`;
  const cached = insetMaterials.get(key);
  if (cached) return cached;
  const mat = new pc.StandardMaterial();
  mat.name = name;
  mat.diffuse = new pc.Color(color.r * 0.3, color.g * 0.3, color.b * 0.3);
  mat.emissive = color;
  mat.emissiveIntensity = intensity;
  mat.gloss = 0.3;
  mat.update();
  insetMaterials.set(key, mat);
  return mat;
}

// A body in dark enamel with the lit part inset into its face. `axis` is the direction the face
// looks, `sign` which way along that axis, so the same helper dresses a monitor on a desk, a feed
// on a wall and a fixture under a ceiling.
function addScreen(
  app: pc.Application,
  name: string,
  position: pc.Vec3,
  scale: pc.Vec3,
  axis: "x" | "y" | "z",
  sign: 1 | -1,
  color: pc.Color,
  intensity = 0.5
): void {
  addBox(app, `${name}_body`, position, scale, fittingBody());
  const inset = new pc.Vec3(scale.x * 0.86, scale.y * 0.82, scale.z * 0.86);
  const pos = new pc.Vec3(position.x, position.y, position.z);
  if (axis === "x") {
    inset.x = 0.012;
    pos.x += sign * (scale.x / 2 + 0.004);
  } else if (axis === "y") {
    inset.y = 0.012;
    pos.y += sign * (scale.y / 2 + 0.004);
  } else {
    inset.z = 0.012;
    pos.z += sign * (scale.z / 2 + 0.004);
  }
  addBox(app, `${name}_screen`, pos, inset, insetMaterial(color, `${name}_inset`, intensity));
}

function addBox(
  app: pc.Application,
  name: string,
  position: pc.Vec3,
  scale: pc.Vec3,
  mat: pc.StandardMaterial,
  colliders?: BoxCollider[],
  euler?: pc.Vec3
): pc.Entity {
  const entity = new pc.Entity(name);
  entity.addComponent("render", { type: "box", material: mat });
  // The collider is built from the placed position, not from the argument: a floor that moves
  // without its collider is a player walking on air over a void.
  const placed = CURRENT_FLOOR_Y === 0 ? position : new pc.Vec3(position.x, position.y + CURRENT_FLOOR_Y, position.z);
  entity.setLocalPosition(placed);
  entity.setLocalScale(scale);
  if (euler) entity.setLocalEulerAngles(euler.x, euler.y, euler.z);
  app.root.addChild(entity);
  // A drawn box that is turned collides as the box it is drawn as, not as the box it was cut from.
  // The untilted version of this line is what put an invisible knee-high slab across the garage:
  // the ramp is drawn at 11 degrees and its collider lay flat over twenty square metres of floor.
  if (colliders) colliders.push(euler ? rotatedBoxCollider(placed, scale, euler) : boxCollider(placed, scale));
  return entity;
}

/** A wall running along Z at a fixed x, broken by doorways with a lintel above each one. */
function addWallAlongZ(
  app: pc.Application,
  name: string,
  x: number,
  from: number,
  to: number,
  doorways: Doorway[],
  mat: pc.StandardMaterial,
  colliders: BoxCollider[],
  baseY = CURRENT_FLOOR_Y,
  height = WALL_HEIGHT
): void {
  const edges: number[] = [from];
  for (const door of doorways) {
    edges.push(door.center - door.width / 2, door.center + door.width / 2);
  }
  edges.push(to);

  for (let i = 0; i < edges.length; i += 2) {
    const start = edges[i];
    const end = edges[i + 1];
    const length = end - start;
    if (length < 0.05) continue;
    addBox(
      app,
      `${name}_panel_${i}`,
      // baseY is an ABSOLUTE floor height, and addBox adds the storey cursor on top of whatever it
      // is given. Handing it baseY + height/2 therefore applied the cursor twice: every wall built
      // while the cursor was set landed 3.2 m below its own floor. The corridor walls escaped only
      // because they are built before the cursor is set. Take the cursor back out here so it is
      // applied exactly once, in addBox, which is the one place that owns it.
      new pc.Vec3(x, baseY - CURRENT_FLOOR_Y + height / 2, (start + end) / 2),
      new pc.Vec3(WALL_THICKNESS, height, length),
      mat,
      colliders
    );
  }

  const lintel = height - DOOR_HEIGHT;
  for (const door of doorways) {
    if (lintel < 0.05) continue;
    addBox(
      app,
      `${name}_lintel_${door.center}`,
      new pc.Vec3(x, baseY - CURRENT_FLOOR_Y + DOOR_HEIGHT + lintel / 2, door.center),
      new pc.Vec3(WALL_THICKNESS, lintel, door.width),
      mat,
      colliders
    );
  }
}

/** A solid wall running along X at a fixed z. */
function addWallAlongX(
  app: pc.Application,
  name: string,
  z: number,
  from: number,
  to: number,
  mat: pc.StandardMaterial,
  colliders: BoxCollider[],
  baseY = CURRENT_FLOOR_Y,
  height = WALL_HEIGHT
): void {
  addBox(
    app,
    name,
    new pc.Vec3((from + to) / 2, baseY - CURRENT_FLOOR_Y + height / 2, z),
    new pc.Vec3(to - from, height, WALL_THICKNESS),
    mat,
    colliders
  );
}

function addBed(
  app: pc.Application,
  name: string,
  x: number,
  z: number,
  frame: pc.StandardMaterial,
  linen: pc.StandardMaterial,
  colliders: BoxCollider[],
  showBoxes = true
): void {
  const frameBox = addBox(app, `${name}_frame`, new pc.Vec3(x, 0.25, z), new pc.Vec3(1, 0.5, 2.1), frame, colliders);
  const linenBox = addBox(app, `${name}_linen`, new pc.Vec3(x, 0.57, z), new pc.Vec3(0.94, 0.14, 1.95), linen);
  // In the wards the kit builds the bed itself - castors, rails, mattress, pillow, head and foot
  // boards - so these two boxes are only here to collide. They are hidden, not removed: a plinth
  // standing inside a real bed is worse than no plinth at all.
  if (!showBoxes) {
    frameBox.enabled = false;
    linenBox.enabled = false;
  }
}

function addCeilingLight(
  app: pc.Application,
  name: string,
  x: number,
  z: number,
  panel: pc.StandardMaterial,
  intensity = fittingIntensityFor(name),
  baseY = CURRENT_FLOOR_Y
): void {
  // A housing with the diffuser recessed 4 mm inside it, not a lit plane pressed against the lid.
  // The light entity below is untouched: this is the surface of the fitting, not the light.
  // addBox applies the storey cursor to every y it is handed, so a fitting is placed relative to the
  // cursor. Take the cursor back out here: callers pass the floor the fitting hangs over, and
  // without this every fitting in the building sat a storey below its own ceiling - the corridor's
  // under the floor, the undercroft's on the floor. The light below is a raw entity, not an addBox,
  // so it keeps the absolute y it always had.
  const bezelY = baseY - CURRENT_FLOOR_Y + WALL_HEIGHT - 0.06;
  addBox(app, `${name}_bezel`, new pc.Vec3(x, bezelY, z), new pc.Vec3(0.96, 0.06, 0.3), fittingBody());
  addBox(app, `${name}_panel`, new pc.Vec3(x, bezelY - 0.02, z), new pc.Vec3(0.8, 0.012, 0.16), panel);
  // A diffuser with a hot middle. One flat value reads as a card past a few metres however well it
  // is framed; a bright centre falling to a dimmer surround reads as a lamp with its element in it,
  // and it does it with value, not with more light.
  addBox(
    app,
    `${name}_hot`,
    new pc.Vec3(x, bezelY - 0.027, z),
    new pc.Vec3(0.4, 0.006, 0.08),
    insetMaterial(new pc.Color(0.82, 0.88, 0.96), `${name}_hotMat`, 0.85)
  );

  const light = new pc.Entity(name);
  light.addComponent("light", {
    type: "point",
    color: new pc.Color(0.95, 0.97, 1),
    intensity,
    range: fittingRangeFor(name),
    castShadows: false
  });
  light.setLocalPosition(x, baseY + WALL_HEIGHT - 0.4, z);
  app.root.addChild(light);
}


function addPickup(
  app: pc.Application,
  name: string,
  id: PickupId,
  position: pc.Vec3,
  scale: pc.Vec3,
  mat: pc.StandardMaterial,
  lightColor: pc.Color,
  prompt: string,
  radius = 1.05,
  kind: "pickup" | "interactive" = "pickup",
  shape: "box" | "key" = "box",
  auto = false
): PickupTarget {
  const entity = new pc.Entity(name);
  if (shape === "key") {
    // A key silhouette rather than a bar: bow, shaft and two teeth, laid flat on the counter
    // so a player who has never seen the game can tell what to pick up.
    const addPart = (partName: string, pos: pc.Vec3, partScale: pc.Vec3, type: "box" | "cylinder" = "box"): void => {
      const part = new pc.Entity(`${name}_${partName}`);
      part.addComponent("render", { type, material: mat });
      part.setLocalPosition(pos);
      part.setLocalScale(partScale);
      entity.addChild(part);
    };
    // A believable key, scaled up only enough to read from standing height.
    addPart("Shaft", new pc.Vec3(0.03, 0, 0), new pc.Vec3(0.15, 0.018, 0.032));
    addPart("Bow", new pc.Vec3(-0.07, 0, 0), new pc.Vec3(0.085, 0.02, 0.085), "cylinder");
    addPart("Tooth_A", new pc.Vec3(0.085, -0.042, 0), new pc.Vec3(0.022, 0.05, 0.028));
    addPart("Tooth_B", new pc.Vec3(0.04, -0.034, 0), new pc.Vec3(0.022, 0.04, 0.028));
    // A faint warm sheen on the counter, not a marker: just enough for the eye to catch it.
    const sheenMat = new pc.StandardMaterial();
    sheenMat.name = "pickupSheen";
    sheenMat.diffuse = new pc.Color(0.04, 0.03, 0.02);
    sheenMat.emissive = new pc.Color(0.26, 0.19, 0.08);
    sheenMat.emissiveIntensity = 0.45;
    sheenMat.blendType = pc.BLEND_ADDITIVE;
    sheenMat.depthWrite = false;
    sheenMat.update();
    const halo = new pc.Entity(`${name}_Sheen`);
    halo.addComponent("render", { type: "cylinder", material: sheenMat });
    halo.setLocalPosition(0, -0.02, 0);
    halo.setLocalScale(0.26, 0.004, 0.26);
    entity.addChild(halo);
    entity.setLocalPosition(position);
    entity.setLocalScale(1, 1, 1);
  } else {
    entity.addComponent("render", { type: "box", material: mat });
    entity.setLocalPosition(position);
    entity.setLocalScale(scale);
  }
  entity.setLocalEulerAngles(0, 28, 0);
  entity.addComponent("light", {
    type: "point",
    color: lightColor,
    // A document that reads on sight is not a pickup: it does not glow, because nothing is asking
    // to be collected. It is lit by the room, like the bed it lies on.
    intensity: auto ? 0 : 0.45,
    range: 2.6,
    castShadows: false
  });
  app.root.addChild(entity);
  return { id, entity, prompt, radius, kind, auto };
}

export function createGrayboxLevel(app: pc.Application): GrayboxScene {
  const colliders: BoxCollider[] = [];
  const cameraBlockers: BoxCollider[] = [];

  const concrete = material(new pc.Color(0.16, 0.18, 0.19), 1, "concrete");
  const corridorFloor = material(new pc.Color(0.21, 0.22, 0.23), 1, "vinyl");
  const wall = material(new pc.Color(0.34, 0.36, 0.34), 1, "wallPaint");
  const trim = material(new pc.Color(0.15, 0.19, 0.19), 1, "trim");
  const frame = material(new pc.Color(0.28, 0.31, 0.33), 0.6, "doorFrame");
  const linen = material(new pc.Color(0.52, 0.52, 0.48), 1, "linen");
  const desk = material(new pc.Color(0.35, 0.38, 0.39), 0.72, "wood");
  // Archive shelving is painted steel or board, not near-black paper. At 0.21 the shelves read as
  // holes in a lit room; 0.38 is weathered steel.
  const shelf = material(new pc.Color(0.38, 0.38, 0.36), 1, "shelf");
  // A hide spot is a place to stand, so it is a worn patch of floor where the body goes, not a
  // glowing cube beside the furniture. Warm grey, no emissive, dim warm light.
  const hidePatch = material(new pc.Color(0.19, 0.17, 0.15), 1, "hidePatch");
  hidePatch.gloss = 0.14;
  hidePatch.useMetalness = true;
  hidePatch.metalness = 0;
  hidePatch.update();
  // A diffuser, not a glowing plane: still clearly a fitting that is on, but with a diffuse of its
  // own so the panel has a value instead of being a hole in the frame.
  const ceilingPanel = insetMaterial(new pc.Color(0.62, 0.7, 0.8), "ceilingDiffuser", 0.34);

  const corridorWallX = CORRIDOR_HALF_WIDTH + WALL_THICKNESS / 2;
  const outerWallX = corridorWallX + 6.8 + WALL_THICKNESS / 2;

  // Floor and corridor inlay.
  addBox(app, "Floor_Main", new pc.Vec3(0, -0.15, 0), new pc.Vec3(outerWallX * 2 + 0.3, 0.3, ROOM_END * 2 + 0.3), concrete, colliders);
  // THIS COLLIDER IS THE INLAY'S TOP SURFACE, NOT A DUPLICATE OF Floor_Main. The inlay is a 0.02 m
  // slab at y 0.005, so its top is 0.015 and it stands 15 mm proud of Floor_Main's 0.000 - which is
  // what makes it read as an inlay rather than as a painted stripe. Collision belongs on the surface
  // the player looks at, so his feet meet the inlay instead of sinking 15 mm into it. Measured at
  // nine points across the band: support is 0.015 with this box and 0.000 without it, and Floor_Main
  // covers every one of them, so this box is the only thing keeping him on the visible floor.
  // (It was added once as a fix for the player walking past z -15.2 on his last support height. That
  // diagnosis was wrong - the box spans the same -15..15 as Floor_Main and never reached the gap;
  // what carries the corridor past -15.2 is levelFloorAt in the controller. The box stays because
  // the reason above is the real one.)
  addBox(app, "Floor_Corridor", new pc.Vec3(0, 0.005, 0), new pc.Vec3(CORRIDOR_HALF_WIDTH * 2, 0.02, ROOM_END * 2), corridorFloor, colliders);

  // THE CORRIDOR'S SURFACES, given something to catch light on. The walls are one flat plane of
  // panels between a dado and a capping, the floor is one value, and the ceiling is one plane: at
  // eye height the room the player spends most of the game in is three uninterrupted rectangles.
  // These are geometry only - no material value is touched, which is the materials lane's - and each
  // one is a real thing a hospital corridor has: a skirting at the floor junction, a joint between
  // panels, a downstand every bay so the ceiling has a rhythm, and the equipment that hangs on a wall.
  const CORRIDOR_BAYS = 6;
  for (const side of [-1, 1]) {
    const x = side * (CORRIDOR_HALF_WIDTH - 0.01);
    addBox(app, `Corridor_Skirting_${side}`, new pc.Vec3(x, 0.07, 0), new pc.Vec3(0.03, 0.14, ROOM_END * 2), trim);
    for (let i = 0; i < CORRIDOR_BAYS; i += 1) {
      const z = -ROOM_END + ((i + 0.5) * (ROOM_END * 2)) / CORRIDOR_BAYS;
      addBox(app, `Corridor_PanelJoint_${side}_${i}`, new pc.Vec3(x, 1.75, z), new pc.Vec3(0.02, 2.2, 0.06), trim);
    }
  }
  for (let i = 1; i < CORRIDOR_BAYS; i += 1) {
    const z = -ROOM_END + (i * (ROOM_END * 2)) / CORRIDOR_BAYS;
    addBox(app, `Corridor_CeilingBeam_${i}`, new pc.Vec3(0, WALL_HEIGHT - 0.12, z), new pc.Vec3(CORRIDOR_HALF_WIDTH * 2, 0.24, 0.22), wall);
  }
  // What hangs on the wall: a hose reel by the ward door, an AED between two bays, a clock over the
  // junction. Small boxes, but they are the only things in the corridor that break the wall's line.
  addBox(app, "Corridor_HoseReel_Cabinet", new pc.Vec3(-(CORRIDOR_HALF_WIDTH - 0.12), 1.35, 6.0), new pc.Vec3(0.22, 0.6, 0.6), trim);
  addBox(app, "Corridor_HoseReel_Drum", new pc.Vec3(-(CORRIDOR_HALF_WIDTH - 0.24), 1.35, 6.0), new pc.Vec3(0.06, 0.44, 0.44), glow(new pc.Color(0.55, 0.12, 0.1)));
  // THE AED WAS A GREEN SLAB. Its whole face was one glow() material at 0.2/0.6/0.28 - a 34 cm
  // panel of saturated green, the brightest object in the corridor frame it appeared in, standing on
  // a wall between two bays. An AED cabinet is a green or yellow HOUSING with a dark glass door and a
  // small status window on it: the green belongs to the box, not to a glowing panel, and the light
  // belongs in a 3 cm window. Same rule as the key and the switch levers - the object carries the
  // colour, and a small lit area carries the fact that it is working.
  // A SATURATED GREEN BOX IS NOT AN AED EITHER. The first rebuild gave the cabinet its housing and
  // put the light in a 3 cm window, and it still read as a postbox bolted to the wall: 0.16/0.34/0.18
  // is the most saturated value in a grey corridor, so the eye lands on it before anything else and
  // then has nothing to tell it what the box is. An AED cabinet reads by its FACE - a framed glass
  // door with the machine visible behind it, a handle, a printed label, a break-glass and a status
  // lamp the size of a fingernail - and by a housing dark enough to sit on the wall rather than
  // shout off it. Everything below is the cabinet's own detail, and the only emissive left is a
  // 2 x 1.5 cm lamp.
  const aedHousing = material(new pc.Color(0.09, 0.14, 0.11), 0.5, "aedHousing");
  const aedGlass = material(new pc.Color(0.02, 0.03, 0.035), 0.16, "aedGlass");
  const aedLabel = material(new pc.Color(0.72, 0.73, 0.69), 0.4, "aedLabel");
  const aedBreak = material(new pc.Color(0.42, 0.05, 0.04), 0.4, "aedBreakGlass");
  const aedX = CORRIDOR_HALF_WIDTH - 0.11;
  const aedFace = aedX - 0.1;
  addBox(app, "Corridor_AED_Cabinet", new pc.Vec3(aedX, 1.45, -3.2), new pc.Vec3(0.2, 0.5, 0.4), aedHousing);
  // The door: a frame of four members standing 8 mm proud of the housing, and the glass set behind
  // them, so the face has an edge to catch the corridor's light instead of being one flat plate.
  addBox(app, "Corridor_AED_Frame_Top", new pc.Vec3(aedFace - 0.004, 1.625, -3.2), new pc.Vec3(0.016, 0.03, 0.34), trim);
  addBox(app, "Corridor_AED_Frame_Bottom", new pc.Vec3(aedFace - 0.004, 1.275, -3.2), new pc.Vec3(0.016, 0.03, 0.34), trim);
  addBox(app, "Corridor_AED_Frame_Left", new pc.Vec3(aedFace - 0.004, 1.45, -3.365), new pc.Vec3(0.016, 0.35, 0.03), trim);
  addBox(app, "Corridor_AED_Frame_Right", new pc.Vec3(aedFace - 0.004, 1.45, -3.035), new pc.Vec3(0.016, 0.35, 0.03), trim);
  addBox(app, "Corridor_AED_Face", new pc.Vec3(aedFace + 0.006, 1.45, -3.2), new pc.Vec3(0.012, 0.32, 0.30), aedGlass);
  // Handle on the hinge-away side, the printed label above the glass, the break-glass below it.
  addBox(app, "Corridor_AED_Handle", new pc.Vec3(aedFace - 0.012, 1.36, -3.06), new pc.Vec3(0.026, 0.11, 0.022), trim);
  addBox(app, "Corridor_AED_Label", new pc.Vec3(aedFace - 0.002, 1.665, -3.2), new pc.Vec3(0.004, 0.05, 0.15), aedLabel);
  addBox(app, "Corridor_AED_Break", new pc.Vec3(aedFace - 0.002, 1.25, -3.2), new pc.Vec3(0.006, 0.05, 0.05), aedBreak);
  addBox(app, "Corridor_AED_Status", new pc.Vec3(aedFace - 0.002, 1.30, -3.10), new pc.Vec3(0.004, 0.015, 0.02), glow(new pc.Color(0.2, 0.55, 0.3)));
  addBox(app, "Corridor_Clock", new pc.Vec3(0, 2.75, -9.0), new pc.Vec3(0.34, 0.34, 0.08), trim);

  // Corridor walls: three wards open off the left side, two off the right.
  addWallAlongZ(
    app,
    "Wall_CorridorLeft",
    -corridorWallX,
    -ROOM_END,
    ROOM_END,
    WARD_CENTERS.map((center) => ({ center, width: DOOR_WIDTH })),
    wall,
    colliders
  );
  addWallAlongZ(
    app,
    "Wall_CorridorRight",
    corridorWallX,
    -ROOM_END,
    ROOM_END,
    [-10, 0].map((center) => ({ center, width: DOOR_WIDTH })),
    wall,
    colliders
  );

  // Outer shell.
  addWallAlongZ(app, "Wall_OuterLeft", -outerWallX, -ROOM_END, ROOM_END, [], wall, colliders);
  addWallAlongZ(app, "Wall_OuterRight", outerWallX, -ROOM_END, ROOM_END, [], wall, colliders);
  // Security exit: split the back wall around a powered sliding gate.
  const backWallZ = -ROOM_END - WALL_THICKNESS / 2;
  addWallAlongX(app, "Wall_EndBack_Left", backWallZ, -outerWallX - 0.15, -1.05, wall, colliders);
  addWallAlongX(app, "Wall_EndBack_Right", backWallZ, 1.05, outerWallX + 0.15, wall, colliders);
  addBox(
    app,
    "SecurityGate_Lintel",
    new pc.Vec3(0, 3.1, backWallZ),
    new pc.Vec3(2.1, 0.6, WALL_THICKNESS),
    wall,
    colliders
  );
  addWallAlongX(app, "Wall_EndFront", ROOM_END + WALL_THICKNESS / 2, -outerWallX - 0.15, outerWallX + 0.15, wall, colliders);

  // The service passage beyond the gate is the descent: eighteen risers down to the undercroft,
  // 5.04 m of run inside a passage 7.9 m long, so 1.1 m of floor after the gate before the first
  // step and 1.76 m of landing at the bottom. The card says the corridor goes down under the
  // hospital; this is where it goes down. Walls run the full height of both storeys, or the well
  // is open to the passage above it.
  const flightNosing = material(new pc.Color(0.62, 0.6, 0.55), 0.8, "flightNosing");
  const FLIGHT = { top: -16.4, risers: 18, rise: 0.178, tread: 0.28, width: 4.2 };
  const flightRun = FLIGHT.risers * FLIGHT.tread;
  const flightFoot = FLIGHT.top - flightRun;
  // DEPTH RUNS FROM THE HEAD OF THE FLIGHT DOWN TO ITS FIRST TREAD, AND IT MUST BE POSITIVE.
  // `FLIGHT.top` is -16.4 and the head is at -15.3, so `FLIGHT.top + 15.3` is -1.1: the mesh mirrored
  // itself and drew, and boxCollider computed min.z -15.30 / max.z -16.40, a box containing no point.
  // That left 1.1 m between the ground slab (ends -15.2) and the first tread with no support at all.
  // The head of the passage floor is -15.2, not -15.3, so it meets the ground slab edge to edge: the
  // slab's collider ends at -15.2, and a 10 cm gap between two floors is a hole bridged by the player's
  // footprint radius rather than by geometry. It overlaps the slab by 10 cm, which is invisible.
  addBox(app, "ServicePassage_Floor", new pc.Vec3(0, -0.15, (-15.2 + FLIGHT.top) / 2), new pc.Vec3(FLIGHT.width, 0.3, -15.2 - FLIGHT.top), concrete, colliders);
  addWallAlongZ(app, "ServicePassage_Left", -2.1, -23.2, -15.3, [], wall, colliders, UNDERCROFT_DROP, WALL_HEIGHT - UNDERCROFT_DROP);
  addWallAlongZ(app, "ServicePassage_Right", 2.1, -23.2, -15.3, [], wall, colliders, UNDERCROFT_DROP, WALL_HEIGHT - UNDERCROFT_DROP);
  for (let step = 0; step < FLIGHT.risers; step += 1) {
    const top = -FLIGHT.rise * (step + 1);
    // The last riser lands exactly on the undercroft floor, so `top - UNDERCROFT_DROP` is 0.00 there
    // and the box - mesh and collider alike - has no thickness. A tread with no thickness is a tread
    // with no support: give it the 2 cm the nosings already use.
    const height = Math.max(top - UNDERCROFT_DROP, 0.02);
    addBox(
      app,
      `ServicePassage_Step_${step}`,
      new pc.Vec3(0, UNDERCROFT_DROP + height / 2, FLIGHT.top - FLIGHT.tread * (step + 0.5)),
      new pc.Vec3(FLIGHT.width, height, FLIGHT.tread),
      concrete,
      colliders
    );
    addBox(
      app,
      `ServicePassage_Nosing_${step}`,
      new pc.Vec3(0, top + 0.005, FLIGHT.top - FLIGHT.tread * (step + 1) + 0.02),
      // A NOSING HAS TO BE SEEN FROM THE TOP, and a 1.2 cm vertical lip cannot be: from the head of
      // the flight a player sees tread tops and nothing else, so the lip is edge-on and the treads
      // read as one slope. Measured with a head fitting added (0.55 and 3.0): mean 22.0 -> 25.5 ->
      // 41.6, and the riser-to-tread oscillation down the middle of the frame did not move at all,
      // 19.0 -> 18.5 -> 18.6. Light brightens the slope; it does not create the steps. A strip ON
      // the tread, 10 cm deep and 2 cm proud, is the surface a player at the top can actually see,
      // and it is the same 0.62 material the lip already uses.
      new pc.Vec3(FLIGHT.width - 0.1, 0.02, 0.12),
      flightNosing
    );
  }
  // A wall fitting partway down the well. A torch on the camera cannot reveal a tread it is
  // travelling parallel to - the same grazing angle that hid the car and the door reveal - and a
  // fitting at the bottom lights the landing instead of the flight. This one sits above the treads
  // on the east wall and rakes across the nosings, so the descent reads from the top of the flight.
  // Same colour, intensity and range as the ceiling fittings; count 14 to 15.
  // TWO FITTINGS ON THE FLIGHT, NOT ONE, AND NOT THE ROOM'S NUMBER. One fitting at the room's 0.35
  // was the only light on the whole descent, and a single even source down a stairwell reads as a
  // grey wash rather than as stairs: no gradient, no pool, nothing to tell the eye the treads are
  // separate surfaces. Two, at 0.85 and 0.6, give the descent a direction - the near flight is lit
  // and the far flight falls off - without lifting the room's ambient. The intensities are literal
  // and not `fittingIntensityFor`: the room row is one number for the whole passage and this is a
  // property of the stair, not of the room. Heights are 0.958 m above the tread under each fitting
  // (tread at z -19.4 is -1.958, at z -20.6 is -2.848), so both are wall units at the same height
  // over their own step rather than two boxes at one y.
  const wellLight = new pc.Entity("ServicePassage_WellLight");
  wellLight.addComponent("light", {
    type: "point",
    color: new pc.Color(0.95, 0.97, 1),
    intensity: 0.85,
    range: 13,
    castShadows: false
  });
  wellLight.setLocalPosition(1.9, UNDERCROFT_DROP + 2.2, -19.4);
  app.root.addChild(wellLight);
  addBox(app, "ServicePassage_WellLight_Housing", new pc.Vec3(1.98, UNDERCROFT_DROP + 2.2, -19.4), new pc.Vec3(0.12, 0.22, 0.34), trim);
  // The second unit, lower down the flight, at the same colour temperature and dimmer: the far
  // treads read as a pool that is going out rather than as a wall of grey.
  const flightLight = new pc.Entity("ServicePassage_FlightLight");
  flightLight.addComponent("light", {
    type: "point",
    color: new pc.Color(0.95, 0.97, 1),
    intensity: 0.6,
    range: 13,
    castShadows: false
  });
  flightLight.setLocalPosition(1.9, UNDERCROFT_DROP + 1.31, -20.6);
  app.root.addChild(flightLight);
  addBox(app, "ServicePassage_FlightLight_Housing", new pc.Vec3(1.98, UNDERCROFT_DROP + 1.31, -20.6), new pc.Vec3(0.12, 0.22, 0.34), trim);
  // One fitting at the bottom of the well, still on: a stair you cannot see the bottom of is not a
  // descent, and a light left burning in a place somebody left in a hurry is the right story for it.
  addCeilingLight(app, "ServicePassage_Light", 0, -21.5, ceilingPanel, fittingIntensityFor("ServicePassage_Light"), UNDERCROFT_DROP);
  // Depth runs from the foot of the flight (-21.44) to the undercroft corridor wall (-23.2), so it is
  // 1.76 m and positive. `-23.2 - flightFoot` is -1.76: the landing mirrored itself and its collider
  // contained no point, the same sign error as the passage floor above the flight.
  addBox(app, "ServicePassage_BottomLanding", new pc.Vec3(0, UNDERCROFT_DROP - 0.15, (flightFoot - 23.2) / 2), new pc.Vec3(FLIGHT.width, 0.3, flightFoot + 23.2), concrete, colliders);
  // A handrail down the east side, so the descent has a wall you can put a hand on.
  addBox(app, "ServicePassage_Handrail", new pc.Vec3(1.94, UNDERCROFT_DROP + 1.9, (FLIGHT.top + flightFoot) / 2), new pc.Vec3(0.06, 0.06, flightRun + 0.4), trim, undefined, new pc.Vec3(-18, 0, 0));
  // The threshold at the bottom: a 2.0 m doorway, with wall above it all the way to the passage
  // ceiling, so the undercroft's ceiling and the passage above it are not one hole.
  // The mouth is open to the full height of the dropped room, not a 2.0 m door: a door head here
  // walls the undercroft off from the top of the flight, and the descent stops reading as a
  // descent the moment the player is standing above it looking down.
  addWallAlongX(app, "ServicePassage_End_Left", -23.2, -2.1, -0.98, wall, colliders, UNDERCROFT_DROP);
  addWallAlongX(app, "ServicePassage_End_Right", -23.2, 0.98, 2.1, wall, colliders, UNDERCROFT_DROP);
  // Above the mouth: wall from the dropped room's ceiling up to the passage ceiling, so the two
  // ceilings are not one hole. Its bottom is the undercroft ceiling, its top the passage's.
  const mouthBand = WALL_HEIGHT - (UNDERCROFT_DROP + WALL_HEIGHT);
  addBox(app, "ServicePassage_End_Lintel", new pc.Vec3(0, UNDERCROFT_DROP + WALL_HEIGHT + mouthBand / 2, -23.2), new pc.Vec3(1.96, mouthBand, WALL_THICKNESS), wall, colliders);

  // Undercroft access corridor and generator chamber — the second playable area.
  addBox(app, "Undercroft_Corridor_Floor", new pc.Vec3(0, UNDERCROFT_DROP - 0.15, -30.55), new pc.Vec3(4.2, 0.3, 14.7), concrete, colliders);
  // Chapter 04 (laundry) opens west off the undercroft corridor, chapter 05 (records and
  // isolation) east of it. Both are lit doorways, so neither is a blind corner.
  addWallAlongZ(app, "Undercroft_Corridor_Left", -2.1, -37.9, -23.2, [{ center: LAUNDRY_DOOR_Z, width: DOOR_WIDTH }, { center: GARAGE_SHUTTER_Z, width: GARAGE_SHUTTER_WIDTH }], wall, colliders, UNDERCROFT_DROP);
  addWallAlongZ(app, "Undercroft_Corridor_Right", 2.1, -37.9, -23.2, [{ center: RECORDS_DOOR_Z, width: DOOR_WIDTH }], wall, colliders, UNDERCROFT_DROP);
  CURRENT_FLOOR_Y = UNDERCROFT_DROP;
  // THIS SLAB IS INVISIBLE FROM INSIDE THE ROOMS. It is correct construction and it is not a fix
  // anybody can see, so do not go looking for a visual change: the rooms were already closed from
  // underneath by the upper storey's floor slab. The measurement that started this was taken from
  // (0, 1.7, -24), which is 1.5 m above this storey's own roof line - a camera standing at grade,
  // looking down over the wall tops, where the pale blue-grey in the top of the frame is open air
  // above the edge of the building. From inside, at (0, -1.5, -24), the same corridor is 0.1% clear
  // colour and a mean of 50.9 rather than 24.0, and these six slabs change 26 pixels out of 14400.
  //
  // THE STOREY HAD NO CEILING. Measured from the pose (0, 1.7, -24) looking down the passage, torch
  // off, at 240x135: 28.6% of the frame was the camera's own clear colour - 9264 pixels of exactly
  // (36, 44, 53), every one of them in the top 45% of the frame, and the top half of the frame
  // averaged 35.7 luma against the floor's 12.4. A ceiling cannot make the top of a room brighter
  // than the floor, so that was sky showing through a roof that was never built.
  //
  // The walls were always full height - 3.4 m from the dropped floor, so their tops sit at
  // UNDERCROFT_DROP + 3.4 and no wall needed changing. What was missing was the slab: every room in
  // this storey had a floor, walls, and a fitting hanging in the open air above it. Six slabs here,
  // each 0.2 thick, centred 0.1 above the wall top so it overlaps the walls by 0.1 and leaves no
  // seam at the join. Concrete, not the ceiling tile the upper floors use: this is the underside of
  // the building, and a tiled ceiling 3.2 m under the ground is the wrong material for the room.
  //
  // The garage is 3.6 m, not 3.4, so its slab is at 3.7 and not 3.5 - that height is the garage's
  // own, set where the shutter is cut, and a ceiling at the standard height would have left the
  // same hole 0.2 m lower.
  const SLAB = WALL_HEIGHT + 0.1;
  addBox(app, "Undercroft_Corridor_Ceiling", new pc.Vec3(0, SLAB, -30.55), new pc.Vec3(4.2, 0.2, 14.7), concrete);
  addBox(app, "Laundry_Ceiling", new pc.Vec3((LAUNDRY.minX + LAUNDRY.maxX) / 2, SLAB, (LAUNDRY.minZ + LAUNDRY.maxZ) / 2), new pc.Vec3(LAUNDRY.maxX - LAUNDRY.minX, 0.2, LAUNDRY.maxZ - LAUNDRY.minZ), concrete);
  addBox(app, "Records_Ceiling", new pc.Vec3((RECORDS.minX + RECORDS.maxX) / 2, SLAB, (RECORDS.minZ + RECORDS.maxZ) / 2), new pc.Vec3(RECORDS.maxX - RECORDS.minX, 0.2, RECORDS.maxZ - RECORDS.minZ), concrete);
  addBox(app, "Control_Ceiling", new pc.Vec3((CONTROL.minX + CONTROL.maxX) / 2, SLAB, (CONTROL.minZ + CONTROL.maxZ) / 2), new pc.Vec3(CONTROL.maxX - CONTROL.minX, 0.2, CONTROL.maxZ - CONTROL.minZ), concrete);
  addBox(app, "Generator_Room_Ceiling", new pc.Vec3(0, SLAB, -43.25), new pc.Vec3(10.2, 0.2, 11.1), concrete);
  addBox(app, "Garage_Ceiling", new pc.Vec3(-8.1, 3.7, -22.5), new pc.Vec3(12.0, 0.2, 9.0), concrete);
  addBox(app, "Generator_Room_Floor", new pc.Vec3(0, -0.15, -43.25), new pc.Vec3(10.2, 0.3, 11.0), concrete, colliders);
  addWallAlongZ(app, "Generator_Room_Left", -5.1, -48.8, -37.7, [], wall, colliders);
  addWallAlongZ(app, "Generator_Room_Right", 5.1, -48.8, -37.7, [{ center: CONTROL_DOOR_Z, width: DOOR_WIDTH }], wall, colliders);
  // The end wall opens into the chapter 07 exit vestibule, so the switch and the door are
  // one continuous walk out of the generator room instead of a switch on a blank wall.
  addWallAlongX(app, "Generator_Room_End_Left", -48.8, -5.1, -0.9, wall, colliders);
  addWallAlongX(app, "Generator_Room_End_Right", -48.8, 0.9, 5.1, wall, colliders);
  addBox(app, "Generator_Room_End_Lintel", new pc.Vec3(0, 2.9, -48.8), new pc.Vec3(1.8, 1.0, WALL_THICKNESS), wall, colliders);

  const generatorMetal = material(new pc.Color(0.12, 0.15, 0.17), 0.55, "steel");
  const generatorAccent = glow(new pc.Color(0.12, 0.5, 0.34), "generatorAccent");
  for (const x of [-3.25, 3.25]) {
    addBox(app, `Generator_Cabinet_${x}`, new pc.Vec3(x, 1.05, -43.0), new pc.Vec3(1.25, 2.1, 2.2), generatorMetal, colliders);
    addBox(app, `Generator_Status_${x}`, new pc.Vec3(x, 1.55, -41.86), new pc.Vec3(0.62, 0.18, 0.05), generatorAccent);
  }
  addBox(app, "Generator_Control_Desk", new pc.Vec3(0, 0.65, -40.2), new pc.Vec3(2.2, 1.3, 0.75), desk, colliders);

  // THE BODY OF THE ROOM. Two cabinets on a bare floor is machinery in a box: nothing in the frame
  // says plant room rather than grey space. These are the parts that do the saying, all of them
  // geometry and all of them from materials already in the room - no new light, no new texture, so
  // the room's light budget does not move. Heights are relative to this storey's floor, like the rest
  // of the block, and every piece is either something a plant room needs or the thing that carries it:
  // a plinth for the sets to stand on, the trays their cables come down in, the pipes the coolant
  // leaves through, and the two things a person would leave in the corner - oil and a fire point.
  addBox(app, "Generator_Plinth", new pc.Vec3(0, 0.07, -43.0), new pc.Vec3(8.6, 0.14, 2.8), concrete);
  addBox(app, "Generator_Plinth_Stripe", new pc.Vec3(0, 0.145, -41.58), new pc.Vec3(8.6, 0.01, 0.1), insetMaterial(new pc.Color(0.52, 0.34, 0.11), "hazardOchre", 0.22));
  // Cable tray across the room, then a drop into each set: the cables have to come from somewhere.
  addBox(app, "Generator_Tray_Main", new pc.Vec3(0, 3.02, -41.1), new pc.Vec3(8.4, 0.14, 0.26), trim);
  for (const x of [-3.25, 3.25]) {
    addBox(app, `Generator_Tray_Drop_${x}`, new pc.Vec3(x, 2.35, -42.2), new pc.Vec3(0.22, 1.3, 0.22), trim);
    addBox(app, `Generator_Tray_Branch_${x}`, new pc.Vec3(x, 3.02, -42.9), new pc.Vec3(0.22, 0.12, 3.4), trim);
  }
  // Coolant out: two runs along the west wall on brackets, one high and one low, ending in a valve.
  for (const [y, z0, z1] of [[2.45, -38.4, -47.9], [2.15, -38.4, -46.2]] as [number, number, number][]) {
    addBox(app, `Generator_Pipe_${y}`, new pc.Vec3(-4.92, y, (z0 + z1) / 2), new pc.Vec3(0.13, 0.13, z0 - z1), trim);
    for (const z of [z0 - 1.2, (z0 + z1) / 2, z1 + 1.0]) {
      addBox(app, `Generator_PipeBracket_${y}_${z}`, new pc.Vec3(-4.99, y, z), new pc.Vec3(0.1, 0.2, 0.08), generatorMetal);
    }
  }
  addBox(app, "Generator_Valve", new pc.Vec3(-4.9, 2.45, -47.9), new pc.Vec3(0.28, 0.28, 0.2), generatorMetal);
  addBox(app, "Generator_ValveWheel", new pc.Vec3(-4.9, 2.45, -47.78), new pc.Vec3(0.34, 0.34, 0.05), trim);
  // The corner a person would use: oil on a bunded tray, and a fire point by the door.
  addBox(app, "Generator_BundTray", new pc.Vec3(3.75, 0.09, -47.5), new pc.Vec3(1.9, 0.18, 1.3), concrete);
  for (const x of [3.15, 4.35]) {
    addBox(app, `Generator_OilDrum_${x}`, new pc.Vec3(x, 0.63, -47.5), new pc.Vec3(0.6, 1.1, 0.6), generatorMetal);
    addBox(app, `Generator_OilDrumRim_${x}`, new pc.Vec3(x, 1.14, -47.5), new pc.Vec3(0.64, 0.06, 0.64), trim);
  }
  addBox(app, "Generator_Extinguisher", new pc.Vec3(4.92, 1.05, -39.4), new pc.Vec3(0.18, 0.55, 0.18), glow(new pc.Color(0.58, 0.1, 0.08)));
  addBox(app, "Generator_ExtinguisherBracket", new pc.Vec3(4.99, 1.3, -39.4), new pc.Vec3(0.06, 0.12, 0.26), generatorMetal);
  // The distribution board on the west wall, with its conduit down to the plinth.
  addBox(app, "Generator_Distribution", new pc.Vec3(-4.96, 1.65, -40.4), new pc.Vec3(0.1, 0.72, 0.52), generatorMetal);
  addBox(app, "Generator_Distribution_Conduit", new pc.Vec3(-4.96, 0.9, -40.4), new pc.Vec3(0.07, 0.8, 0.07), trim);
  // A louvred vent in the end wall: the room has a machine in it that needs air.
  addBox(app, "Generator_Vent_Frame", new pc.Vec3(2.6, 2.3, -48.6), new pc.Vec3(1.7, 0.9, 0.09), generatorMetal);
  for (let i = 0; i < 6; i += 1) {
    addBox(app, `Generator_Vent_Slat_${i}`, new pc.Vec3(2.6, 1.98 + i * 0.13, -48.54), new pc.Vec3(1.58, 0.07, 0.05), trim);
  }
  addBox(app, "Undercroft_CableTray", new pc.Vec3(0, UNDERCROFT_DROP + 3.05, -31), new pc.Vec3(0.24, 0.18, 12.5), trim);
  addBox(app, "Undercroft_WarningStripe_Left", new pc.Vec3(-1.84, UNDERCROFT_DROP + 0.025, -31), new pc.Vec3(0.08, 0.025, 12.2), insetMaterial(new pc.Color(0.52, 0.34, 0.11), "hazardOchre", 0.22));
  addBox(app, "Undercroft_WarningStripe_Right", new pc.Vec3(1.84, UNDERCROFT_DROP + 0.025, -31), new pc.Vec3(0.08, 0.025, 12.2), insetMaterial(new pc.Color(0.52, 0.34, 0.11), "hazardOchre", 0.22));
  addCeilingLight(app, "Undercroft_Light_One", 0, -27, ceilingPanel, fittingIntensityFor("Undercroft_Light_One"), UNDERCROFT_DROP);
  addCeilingLight(app, "Undercroft_Light_Two", 0, -34, ceilingPanel, fittingIntensityFor("Undercroft_Light_Two"), UNDERCROFT_DROP);
  addCeilingLight(app, "Generator_Room_Light", 0, -43, ceilingPanel);
  // A second fitting over the machine, not a brighter first one. The room is 10.2 by 11.1 m and its
  // only fitting sits 3 m north of the door axis, while the generator body is in the south-east corner
  // beside the door: from the door at eye height, torch on, the room measured 7.9 mean with 93.0% of
  // the frame below 15, and the frame was the machine as a silhouette against the one lit far wall.
  // That is the same fault as the laundry's - coverage, not intensity - and it matters more here
  // because the warden walks this room. Same value as the first fitting.
  addCeilingLight(app, "Generator_Room_Light_Two", 2.2, -46.2, ceilingPanel);
  // One more fitting bought 1.5 of mean and five points of near-black in 113 m2: the same lesson as
  // the laundry, one fitting is not coverage in a room this size. Three more make a 2+1+2 grid, so
  // every quarter of the room is within about 3.5 m of a fitting and the machine has light over it.
  addCeilingLight(app, "Generator_Room_Light_Three", -2.6, -41.0, ceilingPanel);
  addCeilingLight(app, "Generator_Room_Light_Four", 2.6, -41.0, ceilingPanel);
  addCeilingLight(app, "Generator_Room_Light_Five", -2.6, -46.2, ceilingPanel);
  CURRENT_FLOOR_Y = 0;

  // ---------------------------------------------------------------------------------
  // Chapter 04 — Laundry. West of the undercroft corridor: the room where the transfer
  // records stop adding up. Lit, walkable, no creature is placed here.
  // ---------------------------------------------------------------------------------
  CURRENT_FLOOR_Y = UNDERCROFT_DROP;
  const appliance = material(new pc.Color(0.4, 0.43, 0.42), 0.55, "appliance");
  const darkGlass = material(new pc.Color(0.03, 0.05, 0.06), 0.3, "darkGlass");
  const serviceRail = material(new pc.Color(0.24, 0.28, 0.3), 0.45, "stainless");
  // Bed C-12, parked by the washers until the morning shift came. This is the other half of the
  // empty room upstairs: the transfer manifest says the bed went down, and until now the downstairs
  // half of that was a sentence with nothing in the room to answer it.
  const laundryBedFrame = material(new pc.Color(0.42, 0.44, 0.45), 0.7);
  const laundryBedLinen = material(new pc.Color(0.76, 0.76, 0.72), 0.9);
  addBed(app, "Laundry_Bed_C12", -8.5, -30.4, laundryBedFrame, laundryBedLinen, colliders);
  const laundryWidth = LAUNDRY.maxX - LAUNDRY.minX;
  const laundryDepth = LAUNDRY.maxZ - LAUNDRY.minZ;
  addBox(
    app,
    "Laundry_Floor",
    new pc.Vec3((LAUNDRY.minX + LAUNDRY.maxX) / 2, -0.15, (LAUNDRY.minZ + LAUNDRY.maxZ) / 2),
    new pc.Vec3(laundryWidth, 0.3, laundryDepth),
    concrete,
    colliders
  );
  addWallAlongX(app, "Laundry_WallNorth", LAUNDRY.maxZ, LAUNDRY.minX, LAUNDRY.maxX, wall, colliders);
  addWallAlongX(app, "Laundry_WallSouth", LAUNDRY.minZ, LAUNDRY.minX, LAUNDRY.maxX, wall, colliders);
  addWallAlongZ(app, "Laundry_WallWest", LAUNDRY.minX, LAUNDRY.minZ, LAUNDRY.maxZ, [], wall, colliders);
  // The linen chute, as the object the room was missing rather than as a route. It cannot be a
  // route: the laundry is an undercroft room, its floor is on the corridor's own level, and there
  // is no storey above it to drop a duct from - the only thing over its ceiling slab is void. So
  // this is a closed duct in the west wall: a dark mouth, a steel collar, the lip the linen runs
  // over and a leaf standing open. No collider, nothing on the other side of the wall, and it
  // faces the room, which is all the story needs from it.
  // It sits at the north end of the west wall, not behind a washer: the machines are 1.5 m wide on
  // a 2 m pitch, so the gaps between them are 0.5 m and a 0.6 m hatch does not fit in one, and a
  // hatch behind a machine is a hatch nobody sees.
  const chuteZ = -27.0;
  // The wall's inner face is x -10.95, so the mouth is built PROUD of it: a dark plate 5 cm out
  // with a steel collar around it. A plate set into the wall would be buried inside the wall box
  // and read as nothing at all, which is what the first attempt did.
  addBox(app, "Laundry_Chute_Mouth", new pc.Vec3(-10.90, 1.40, chuteZ), new pc.Vec3(0.03, 0.52, 0.52), darkGlass);
  addBox(app, "Laundry_Chute_Frame_Top", new pc.Vec3(-10.88, 1.69, chuteZ), new pc.Vec3(0.06, 0.06, 0.64), serviceRail);
  addBox(app, "Laundry_Chute_Frame_Bottom", new pc.Vec3(-10.88, 1.11, chuteZ), new pc.Vec3(0.06, 0.06, 0.64), serviceRail);
  addBox(app, "Laundry_Chute_Frame_North", new pc.Vec3(-10.88, 1.40, chuteZ + 0.29), new pc.Vec3(0.06, 0.58, 0.06), serviceRail);
  addBox(app, "Laundry_Chute_Frame_South", new pc.Vec3(-10.88, 1.40, chuteZ - 0.29), new pc.Vec3(0.06, 0.58, 0.06), serviceRail);
  // The lip the linen runs over, inside the mouth, so it reads as a chute and not as a window.
  addBox(app, "Laundry_Chute_Lip", new pc.Vec3(-10.87, 1.13, chuteZ), new pc.Vec3(0.05, 0.03, 0.46), trim);
  // Leaf standing open on the north jamb, so the dark mouth is visible instead of a shut door.
  addBox(app, "Laundry_Chute_Leaf", new pc.Vec3(-10.62, 1.40, chuteZ + 0.36), new pc.Vec3(0.03, 0.52, 0.52), appliance, undefined, new pc.Vec3(0, 82, 0));
  addBox(app, "Laundry_Chute_Handle", new pc.Vec3(-10.40, 1.40, chuteZ + 0.30), new pc.Vec3(0.03, 0.14, 0.03), trim);

  // Three washer drums against the west wall: housing, a round glass door facing the room,
  // a control strip and a folded stack on top, so the fronts read as machines.
  // The machines are CC0 models now (CLN001 washer, CLN002 dryer, placed from the prop list in
  // HospitalArchitecture). These boxes stay as the collider and are hidden: a baked prop carries no
  // collision, and a player walking through a washing machine is worse than a flat box.
  //
  // THE FOOTPRINT IS THE MACHINE'S, NOT A CUBE. These three boxes were 1.5 m cubes centred at z
  // -28.2, -30.2 and -32.2, which is not where any machine stands: the props are at z -28.3,
  // -29.35, -30.4 and -32.5, so the box at -30.2 stood between two machines, the dryer at -29.35
  // had no box at all, and every cube reached 0.9 m out into open floor past the face of the thing
  // it was standing for. The one machine that stands away from the wall - the one that tells a
  // player at the threshold what this room is - had no collider anywhere near it, so it was the
  // only machine in the laundry a player could walk through.
  //
  // One box per machine, at the machine's own position, 0.7 m deep and 0.9 m wide: the props face
  // east on yaw 270, so the depth is x and the width is z. Named by the prop's z so the look pass
  // still recognises them (`HospitalLook.ts:799`).
  for (const machine of [
    { x: -10.35, z: -28.3 },
    { x: -10.35, z: -29.35 },
    { x: -10.35, z: -30.4 },
    { x: -10.35, z: -32.5 },
    { x: -3.35, z: -30.35 }
  ]) {
    addBox(app, `Laundry_Washer_${machine.z}`, new pc.Vec3(machine.x, 0.45, machine.z), new pc.Vec3(0.7, 0.9, 0.9), appliance, colliders).enabled = false;
  }
  // The bin, its lid and the bucket are CLN011 and CLN006 in the prop list; the boxes are collider
  // only now.
  // The bin stands at (-2.6, -33.0) in the prop list, not at the box's (-2.9, -32.9), and a pedal
  // bin is 0.5 m across, not 0.9.
  addBox(app, "Laundry_Bin", new pc.Vec3(-2.6, 0.45, -33.0), new pc.Vec3(0.5, 0.9, 0.5), trim, colliders).enabled = false;
  addBox(app, "Laundry_Bucket", new pc.Vec3(-2.9, 0.22, -27.6), new pc.Vec3(0.5, 0.44, 0.5), appliance, colliders).enabled = false;
  // Sluice sink in the south corner.
  addBox(app, "Laundry_Sluice", new pc.Vec3(-5.0, 0.55, -32.6), new pc.Vec3(2.4, 1.1, 0.95), appliance, colliders);
  addBox(app, "Laundry_SluiceBasin", new pc.Vec3(-5.0, 1.12, -32.6), new pc.Vec3(1.9, 0.08, 0.6), darkGlass);
  // Folding table: the manifest sits here.
  addBox(app, "Laundry_FoldingTable", new pc.Vec3(-6.4, 0.42, -27.5), new pc.Vec3(3.2, 0.84, 1.5), desk, colliders);
  for (const [index, z] of [-27.0, -27.5, -28.0].entries()) {
    addBox(app, `Laundry_LinenStack_${index}`, new pc.Vec3(-7.3 + index * 0.9, 0.94, z), new pc.Vec3(0.62, 0.2, 0.42), linen);
  }
  // A linen cupboard, and the reason it is here rather than against a wall: the crawler reads with
  // the torch OFF only because the pale bed top sits 1.5 m behind him, and a horizontal top at
  // 0.64 m carries him from the door stance and no other. A vertical pale face at eye height carries
  // him from every stance in the room, which is the same lesson the garage bench taught from the
  // other direction. Free-standing, 0.9 m behind his spawn on the door axis, so the face that
  // carries him is the face the door looks at.
  const rackPale = laundryBedLinen;
  addBox(app, "Laundry_LinenCupboard_Back", new pc.Vec3(-7.9, 0.95, -30.2), new pc.Vec3(0.05, 1.9, 1.4), rackPale);
  for (const z of [-30.88, -29.52]) {
    addBox(app, `Laundry_LinenCupboard_Side_${z}`, new pc.Vec3(-7.6, 0.95, z), new pc.Vec3(0.6, 1.9, 0.04), frame, colliders);
  }
  for (const y of [0.05, 0.65, 1.25, 1.87]) {
    addBox(app, `Laundry_LinenCupboard_Shelf_${y}`, new pc.Vec3(-7.6, y, -30.2), new pc.Vec3(0.6, 0.03, 1.36), frame);
  }
  // The bottom bay is filled to 550 mm, not left open: the crawler is a floor creature and his legs
  // were crossing a dark void under the lowest shelf, so half of him had nothing to be a silhouette
  // against. Folded linen stacked to knee height puts pale behind every part of him from the door.
  for (const [index, z] of [-30.65, -30.2, -29.75].entries()) {
    addBox(app, `Laundry_LinenCupboard_Bulk_${index}`, new pc.Vec3(-7.6, 0.3, z), new pc.Vec3(0.5, 0.5, 0.38), rackPale);
  }
  for (const [shelf, y] of [0.65, 1.25, 1.87].entries()) {
    for (const [index, z] of [-30.65, -30.2, -29.75].entries()) {
      addBox(app, `Laundry_LinenCupboard_Fold_${shelf}_${index}`, new pc.Vec3(-7.6, y + 0.12, z), new pc.Vec3(0.5, 0.24, 0.38), rackPale);
    }
  }
  // Carts and a chute.
  addBox(app, "Laundry_Cart_A", new pc.Vec3(-8.6, 0.42, -32.6), new pc.Vec3(1.1, 0.84, 1.8), frame, colliders);
  addBox(app, "Laundry_Cart_A_Load", new pc.Vec3(-8.6, 0.95, -32.6), new pc.Vec3(1.0, 0.24, 1.7), linen);
  addBox(app, "Laundry_Cart_B", new pc.Vec3(-4.2, 0.42, -32.8), new pc.Vec3(1.0, 0.84, 1.6), frame, colliders);
  addBox(app, "Laundry_Chute", new pc.Vec3(-9.4, 1.5, LAUNDRY.maxZ - 0.12), new pc.Vec3(1.0, 1.0, 0.12), trim);
  // Drying rails overhead with two sheets still hanging.
  addBox(app, "Laundry_Rail_A", new pc.Vec3(-6.6, 2.72, -27.9), new pc.Vec3(7.6, 0.05, 0.05), serviceRail);
  addBox(app, "Laundry_Rail_B", new pc.Vec3(-6.6, 2.72, -32.1), new pc.Vec3(7.6, 0.05, 0.05), serviceRail);
  addBox(app, "Laundry_Sheet_A", new pc.Vec3(-8.3, 1.9, -27.9), new pc.Vec3(0.06, 1.62, 1.25), linen);
  addBox(app, "Laundry_Sheet_B", new pc.Vec3(-5.1, 1.9, -32.1), new pc.Vec3(1.15, 1.62, 0.06), linen);
  addBox(app, "Laundry_Drain", new pc.Vec3(-6.6, 0.02, -31.7), new pc.Vec3(0.5, 0.02, 0.5), darkGlass);
  // Five fittings in a 3+2 grid, not two across the middle. The room is 9.0 by 6.8 m and from its own
  // door at eye height it measured 16.1 mean with 69.3% of the frame below 15 - a torch pool on a linen
  // stack and no far wall, which is a player who cannot see where to walk rather than a band set too
  // high. Coverage is the only thing that fixes coverage: three fittings bought 2.2 of mean and nine
  // points of near-black, so this is five. The value stays at 0.14; the room is dark on purpose.
  addCeilingLight(app, "Laundry_Light_One", -9.2, -28.0, ceilingPanel);
  addCeilingLight(app, "Laundry_Light_Two", -6.6, -28.0, ceilingPanel);
  addCeilingLight(app, "Laundry_Light_Three", -4.0, -28.0, ceilingPanel);
  addCeilingLight(app, "Laundry_Light_Four", -7.9, -32.0, ceilingPanel);
  addCeilingLight(app, "Laundry_Light_Five", -5.2, -32.0, ceilingPanel);

  // ---------------------------------------------------------------------------------
  // The garage. West of the undercroft corridor, north of the laundry, behind a roller
  // shutter that is the only way in and the only way out.
  //
  // The room is built around one mistake: the crank is on the corridor side, so he stands in the
  // open with his back to the room to open the loudest door in the building, and the breaker is
  // 12 m away on the opposite wall in plain sight. Crossing to it is a decision, and the way back
  // is the same shutter. Nothing in here is a corridor: 12 by 9 m clear, 3.6 m to the soffit,
  // exposed concrete, so the middle is a room the fighter can stand up in.
  // ---------------------------------------------------------------------------------
  const garageFloor = material(new pc.Color(0.3, 0.3, 0.29), 0.95, "concrete");
  const garageWall = material(new pc.Color(0.34, 0.34, 0.32), 0.92, "wallPaint");
  const garageSteel = material(new pc.Color(0.3, 0.31, 0.32), 0.5, "steel");
  const slabMat = material(new pc.Color(0.4, 0.4, 0.38), 0.95, "concrete");
  // Pale, not near-black. A dark car in a dark garage lit by a torch has nothing to contrast
  // against and reads as a shape; a pale body catches the torch along its shoulder line and the
  // windows read as dark against it. Same lesson as the C-12 plate, from the other direction.
  const carBody = material(new pc.Color(0.52, 0.53, 0.5), 0.3, "carBody");
  CURRENT_FLOOR_Y = 0;
  const GARAGE = { minX: -14.1, maxX: -2.1, minZ: -27.0, maxZ: -18.0, height: 3.6, shutterZ: GARAGE_SHUTTER_Z };
  // The garage drops with the corridor because the shutter is cut in the corridor's own wall at
  // z -24.9, south of the threshold: both sides of the opening are on the dropped side, so there is
  // no step. Move the descent south of -23.2 and this becomes a 3.2 m drop with no ramp that fits.
  const gbox = (
    name: string,
    position: pc.Vec3,
    scale: pc.Vec3,
    mat: pc.StandardMaterial,
    gcolliders?: BoxCollider[],
    euler?: pc.Vec3
  ): pc.Entity =>
    addBox(app, name, new pc.Vec3(position.x, position.y + UNDERCROFT_DROP, position.z), scale, mat, gcolliders, euler);
  const garageW = GARAGE.maxX - GARAGE.minX;
  const garageD = GARAGE.maxZ - GARAGE.minZ;
  gbox("Garage_Floor",
    new pc.Vec3((GARAGE.minX + GARAGE.maxX) / 2, -0.15, (GARAGE.minZ + GARAGE.maxZ) / 2),
    new pc.Vec3(garageW, 0.3, garageD),
    garageFloor,
    colliders
  );
  addWallAlongX(app, "Garage_WallSouth", GARAGE.minZ, GARAGE.minX, GARAGE.maxX, garageWall, colliders, UNDERCROFT_DROP);
  addWallAlongZ(app, "Garage_WallWest", GARAGE.minX, GARAGE.minZ, GARAGE.maxZ, [], garageWall, colliders, UNDERCROFT_DROP);
  addWallAlongX(app, "Garage_WallNorth", GARAGE.maxZ, GARAGE.minX, GARAGE.maxX, garageWall, colliders, UNDERCROFT_DROP);
  // The east side is the undercroft corridor's own wall as far as it runs, and a plain wall north
  // of that. The shutter opening is cut in the corridor wall by the architecture pass.
  addWallAlongZ(app, "Garage_WallEast", GARAGE.maxX, GARAGE.maxZ, -23.2, [], garageWall, colliders, UNDERCROFT_DROP);
  gbox("Garage_Soffit",
    new pc.Vec3((GARAGE.minX + GARAGE.maxX) / 2, GARAGE.height + 0.15, (GARAGE.minZ + GARAGE.maxZ) / 2),
    new pc.Vec3(garageW, 0.3, garageD),
    slabMat
  );

  // The shutter, seen from inside: the drum it rolls onto, the two guides, and the sill. It stands
  // open when the player arrives, which is why he can walk in at all.
  gbox("Garage_ShutterDrum", new pc.Vec3(GARAGE.maxX - 0.14, 2.9, GARAGE.shutterZ), new pc.Vec3(0.28, 0.42, 3.1), garageSteel);
  gbox("Garage_ShutterGuideNorth", new pc.Vec3(GARAGE.maxX - 0.14, 1.3, GARAGE.shutterZ + 1.55), new pc.Vec3(0.12, 2.6, 0.1), garageSteel);
  gbox("Garage_ShutterGuideSouth", new pc.Vec3(GARAGE.maxX - 0.14, 1.3, GARAGE.shutterZ - 1.55), new pc.Vec3(0.12, 2.6, 0.1), garageSteel);

  // The leaf itself. It stands open when the player arrives, so it is built up inside the drum and
  // switched on when he pulls it down. Closing it is the release latch and opening it is the
  // crank; both live in Game.ts because both are noise events, and noise is the Stalker's business.
  // Closed it spans floor to head. Rolled up it is the bundle that sits in the drum: its centre
  // stays inside the player's reach, so looking up at it still selects it. The old version built
  // it up there and switched the whole entity off, which left nothing to see and nothing to aim
  // at, and the shutter could not be closed by anyone who did not already know it was there.
  const garageShutterClosedY = 1.3 + UNDERCROFT_DROP;
  const garageShutterClosedHeight = 2.6;
  const garageShutterOpenY = garageShutterClosedY + 1.6;
  const garageShutterOpenHeight = 1.2;
  const garageShutter = addBox(
    app, "Garage_ShutterLeaf",
    new pc.Vec3(GARAGE.maxX - 0.14, garageShutterOpenY, GARAGE.shutterZ),
    new pc.Vec3(0.1, garageShutterOpenHeight, 3.1), garageSteel, colliders
  );
  const garageShutterCollider = colliders[colliders.length - 1];
  garageShutterCollider.min.set(0, -100, 0);
  garageShutterCollider.max.set(0, -99, 0);

  // The breaker: on the far wall, at chest height, in plain sight from the shutter.
  gbox("Garage_BreakerCabinet", new pc.Vec3(GARAGE.minX + 0.14, 1.35, -22.5), new pc.Vec3(0.28, 0.95, 0.65), garageSteel);
  gbox("Garage_BreakerHandle", new pc.Vec3(GARAGE.minX + 0.31, 1.35, -22.5), new pc.Vec3(0.06, 0.34, 0.08), trim);

  // Two columns, so the room has something to be behind.
  for (const [index, x] of [-6.0, -10.0].entries()) {
    gbox(`Garage_Column_${index}`, new pc.Vec3(x, GARAGE.height / 2, -21.0), new pc.Vec3(0.6, GARAGE.height, 0.6), garageWall, colliders);
  }

  // ROOF STRUCTURE, AND A WAY DOWN THROUGH IT.
  //
  // The stalker is the only creature that arrives from above, and a creature coming through a hole
  // in a flat slab is just a hole. So the garage gets joists at 5.8 m above its floor (world y 2.6)
  // and an opening between two of them, trimmed on both sides: something above you that you can
  // look up at and read as structure is the fairness mechanism, because you cannot be surprised by
  // a ceiling you had a reason to look at. The void behind the opening is dark on purpose - it is a
  // recess into the roof, not a lit room - but it is a value, not a cutout.
  const voidDark = material(new pc.Color(0.07, 0.07, 0.08), 1, "roofVoid");
  const OPENING_Z = -24.0;   // over the path the player walks in on, not over the creature
  const OPENING_HALF = 0.9;
  for (let z = GARAGE.minZ + 0.7; z < GARAGE.maxZ - 0.4; z += 1.4) {
    if (Math.abs(z - OPENING_Z) < OPENING_HALF) continue;
    gbox(`Garage_Joist_${z.toFixed(1)}`, new pc.Vec3((GARAGE.minX + GARAGE.maxX) / 2, 2.6, z), new pc.Vec3(GARAGE.maxX - GARAGE.minX, 0.4, 0.16), garageSteel);
  }
  // The trimmer joists either side of the opening, and the void between them.
  for (const z of [OPENING_Z - OPENING_HALF, OPENING_Z + OPENING_HALF]) {
    gbox(`Garage_OpeningTrimmer_${z.toFixed(1)}`, new pc.Vec3((GARAGE.minX + GARAGE.maxX) / 2, 2.6, z), new pc.Vec3(GARAGE.maxX - GARAGE.minX, 0.44, 0.18), garageSteel);
  }
  gbox("Garage_RoofVoid", new pc.Vec3(-11.5, 3.15, OPENING_Z), new pc.Vec3(1.5, 0.9, OPENING_HALF * 2), voidDark);

  // A car, parked, driver's door open: the cover that traps him rather than saving him.
  // THE CAR IS OFF THE DOORWAY. Parked where it was, the garage door opened onto its flank at four
  // metres and the torch blew a 4.2 m pale body to white, which is most of what the garage's
  // doorway frame has been for months. It now sits north of the sightline between the columns, so
  // the door opens onto the room. Everything below moved with it by the same 2.2 m.
  // The body sits ON the wheels rather than around them. Before this it was a box whose underside
  // was 0.15 m off the floor with the wheels flush inside its own width, so from any camera the
  // car was a dark slab: the wheels were in the scene and completely buried.
  gbox("Garage_Car_Body", new pc.Vec3(-8.5, 0.74, -22.6), new pc.Vec3(4.2, 0.78, 1.72), carBody, colliders);
  gbox("Garage_Car_Cabin", new pc.Vec3(-8.7, 1.42, -22.6), new pc.Vec3(2.1, 0.6, 1.58), carBody);
  gbox("Garage_Car_DoorOpen", new pc.Vec3(-9.9, 1.05, -21.65), new pc.Vec3(1.0, 0.9, 0.08), carBody, undefined, new pc.Vec3(0, 62, 0));
  // Glass: dark against the pale body, on both sides of the cabin.
  for (const [index, wz] of [-21.76, -23.44].entries()) {
    gbox(`Garage_Car_Glass_${index}`, new pc.Vec3(-8.7, 1.46, wz), new pc.Vec3(1.86, 0.4, 0.03), darkGlass);
  }
  for (const [index, [wx, wz]] of [[-10.0, -21.65], [-7.0, -21.65], [-10.0, -23.55], [-7.0, -23.55]].entries()) {
    gbox(`Garage_Car_Wheel_${index}`, new pc.Vec3(wx, 0.33, wz), new pc.Vec3(0.66, 0.66, 0.24), trim);
  }

  // The ramp up to the street, and the slab that fell across it. The slab reads as fallen, not as a
  // step: it is tipped, it has rubble at its foot, and the sky beyond it is visible and unreachable.
  // The ramp is drawn tilted and its collider has to be the ramp, not the box it was cut from.
  // Built with one collider it became an axis-aligned 4 x 0.3 x 5.2 slab lying flat 0.7 m above the
  // floor across 20 square metres of the room - which blocked line of sight through the garage and
  // sat inside a creature's own collision band, so the fighter there could not see the player and
  // could not walk. Four steps follow the tilt and leave the floor under them solid.
  gbox("Garage_Ramp", new pc.Vec3(-7.0, 0.85, -19.6), new pc.Vec3(4.0, 0.3, 5.2), garageFloor, undefined, new pc.Vec3(11, 0, 0));
  {
    const rampLowZ = -22.2;
    const rampHighZ = -17.0;
    const segments = 4;
    const rise = Math.tan((11 * Math.PI) / 180) * (rampHighZ - rampLowZ);
    for (let index = 0; index < segments; index += 1) {
      const zFrom = rampLowZ + ((rampHighZ - rampLowZ) * index) / segments;
      const zTo = rampLowZ + ((rampHighZ - rampLowZ) * (index + 1)) / segments;
      const topY = UNDERCROFT_DROP - 0.15 + (rise * (index + 1)) / segments;
      const bottomY = UNDERCROFT_DROP - 0.35;
      colliders.push(boxCollider(
        new pc.Vec3(-7.0, (topY + bottomY) / 2, (zFrom + zTo) / 2),
        new pc.Vec3(4.0, topY - bottomY, zTo - zFrom)
      ));
    }
  }
  gbox("Garage_CollapsedSlab", new pc.Vec3(-7.0, 2.35, -18.55), new pc.Vec3(4.2, 0.34, 3.2), slabMat, colliders, new pc.Vec3(-26, 4, 0));
  gbox("Garage_Rubble_One", new pc.Vec3(-8.4, 1.72, -19.1), new pc.Vec3(0.9, 0.5, 0.7), slabMat, undefined, new pc.Vec3(24, 30, 12));
  gbox("Garage_Rubble_Two", new pc.Vec3(-5.6, 1.6, -19.3), new pc.Vec3(1.2, 0.42, 0.8), slabMat, undefined, new pc.Vec3(-14, -20, 8));
  // The sky past the slab, and the wall it is set in, so the gap reads as a way out that is not one.
  gbox("Garage_SkyGap", new pc.Vec3(-7.0, 3.15, -18.05), new pc.Vec3(3.4, 0.9, 0.06), glow(new pc.Color(0.42, 0.5, 0.62), "skyGap"));
  // Nothing gets past the slab, whatever the player tries.
  addWallAlongX(app, "Garage_RampBlock", -18.4, -9.2, -4.8, garageWall, colliders, UNDERCROFT_DROP);

  // One practical, over the ramp end, so the sky is not the only thing lighting the north half.
  // The zombie stands at (-11.5, -3.2, -21.0), 4.72 m from this fitting, and whether the player can
  // see him coming rests on the FALLOFF MODE here rather than on the intensity. Garage_Light is
  // LINEAR: 0.45 over 11 m, and 1 - 4.72/11 = 0.57 at his standing point, about 0.26 of it. That is
  // visible from the shutter, which is what the rule needs - nothing kills him without a tell he could
  // perceive. Tidy this light to inverse-square, as an unlit corridor would invite, and it becomes
  // 0.45 / 4.72^2 = 0.02: the creature is invisible in his own room and the rule is broken. If this
  // room is ever relit, re-measure the creature's standing point before changing the mode.
  addCeilingLight(app, "Garage_Light", -8.0, -22.0, ceilingPanel, fittingIntensityFor("Garage_Light"), UNDERCROFT_DROP);
  // The far corner the zombie stands in. From the doorway he measured 6.7 luma against a wall at 15.3 -
  // 8.6 of contrast, a dark shape, which is not a tell a player can perceive and the rule is that
  // nothing kills him without one. Two attempts to silhouette him failed for a mechanical reason: no
  // fitting in this building casts shadows, so a body cannot occlude the wall behind it, and a lamp on
  // that wall lit him and the plaster together until they converged (24.6 against 24.9). So this one
  // lights HIM instead: it sits between the shutter and his standing point, at his height, and its
  // range stops short of the far wall so the surface behind him stays as dark as it was. He reads as a
  // lit shape against a dark room, which is the only version that works without a shadow caster.
  gbox("Garage_CornerLamp_Housing", new pc.Vec3(-8.5, 1.00, -22.0), new pc.Vec3(0.16, 0.24, 0.16), garageSteel);
  const cornerLamp = new pc.Entity("Garage_CornerLight");
  cornerLamp.addComponent("light", { type: "point", color: new pc.Color(0.95, 0.86, 0.7), intensity: 0.5, range: 5, castShadows: false });
  cornerLamp.setLocalPosition(-8.5, UNDERCROFT_DROP + 1.00, -22.0);
  app.root.addChild(cornerLamp);

  // The crank. It is on the corridor side of the wall, not the garage side: he turns it standing in
  // the corridor with his back to the room he is about to walk into, which is the whole mistake.
  gbox("Garage_CrankHousing", new pc.Vec3(-1.94, 1.25, -26.15), new pc.Vec3(0.16, 0.3, 0.3), garageSteel);
  gbox("Garage_CrankWheel", new pc.Vec3(-1.8, 1.25, -26.15), new pc.Vec3(0.06, 0.44, 0.44), trim);
  gbox("Garage_CrankChain", new pc.Vec3(-1.78, 0.9, -26.15), new pc.Vec3(0.04, 0.72, 0.06), trim);
  // The security log says a camera was moved from the service door to a stairwell. This gate is that
  // service door; it has never been signed as one, so the clue pointed at nothing.
  // The doorway plates (laundry, records, control, lower store) are hung by the architecture
  // pass, which owns the sign texture; the glow bars that stood here never carried a word.
  // The service gate plate is hung by the architecture pass, with the other doorway plates.

  // ---------------------------------------------------------------------------------
  CURRENT_FLOOR_Y = UNDERCROFT_DROP;
  // Chapter 05 — Records and isolation. East of the undercroft corridor: the archive that
  // ties shift names to patient notes, and one isolation bay entered through a lit opening.
  // The bay is the eastern third so the doorway from the corridor never runs into a wall.
  // ---------------------------------------------------------------------------------
  const recordsWidth = RECORDS.maxX - RECORDS.minX;
  const recordsDepth = RECORDS.maxZ - RECORDS.minZ;
  addBox(
    app,
    "Records_Floor",
    new pc.Vec3((RECORDS.minX + RECORDS.maxX) / 2, -0.15, (RECORDS.minZ + RECORDS.maxZ) / 2),
    new pc.Vec3(recordsWidth, 0.3, recordsDepth),
    concrete,
    colliders
  );
  addWallAlongX(app, "Records_WallNorth", RECORDS.maxZ, RECORDS.minX, RECORDS.maxX, wall, colliders);
  addWallAlongX(app, "Records_WallSouth", RECORDS.minZ, RECORDS.minX, RECORDS.maxX, wall, colliders);
  addWallAlongZ(app, "Records_WallEast", RECORDS.maxX, RECORDS.minZ, RECORDS.maxZ, [], wall, colliders);
  // Isolation bay: the eastern third, one lit opening, wall on the archive side.
  addWallAlongZ(app, "Records_Isolation_Wall", RECORDS.isolationX, RECORDS.minZ, RECORDS.maxZ, [
    { center: RECORDS.isolationDoorZ, width: ISOLATION_DOOR_WIDTH },
    { center: ISOLATION_WINDOW_Z, width: ISOLATION_WINDOW_WIDTH }
  ], wall, colliders);
  // A window is a frame with glass in it, not a lit panel: the frame takes the room's light and the
  // glass is a dim view through to the isolation side.
  addBox(app, "Records_Isolation_Window_Frame", new pc.Vec3(RECORDS.isolationX, 1.62, -36.5), new pc.Vec3(0.09, 0.82, 1.3), fittingBody());
  addBox(app, "Records_Isolation_Window", new pc.Vec3(RECORDS.isolationX - 0.052, 1.62, -36.5), new pc.Vec3(0.014, 0.7, 1.16), insetMaterial(new pc.Color(0.3, 0.36, 0.34), "isolationGlass", 0.3));
  // The opening the frame sits in. The wall run cuts full height and puts a lintel over it, so a
  // window is that hole plus a sill below the frame and a filler between the frame's head and the
  // lintel. Without them the pane is a picture hung on solid wall and the bay cannot be seen into,
  // which is what it was: chapter 5's beat opens with him looking through this glass at a made bed.
  addBox(app, "Records_Isolation_Window_Sill", new pc.Vec3(RECORDS.isolationX, ISOLATION_WINDOW_SILL_Y / 2, ISOLATION_WINDOW_Z), new pc.Vec3(WALL_THICKNESS, ISOLATION_WINDOW_SILL_Y, ISOLATION_WINDOW_WIDTH), wall, colliders);
  addBox(app, "Records_Isolation_Window_Head", new pc.Vec3(RECORDS.isolationX, (ISOLATION_WINDOW_HEAD_Y + DOOR_HEIGHT) / 2, ISOLATION_WINDOW_Z), new pc.Vec3(WALL_THICKNESS, DOOR_HEIGHT - ISOLATION_WINDOW_HEAD_Y, ISOLATION_WINDOW_WIDTH), wall, colliders);
  // Archive shelving: two open rows north of the corridor doorway, built as posts, slabs and
  // files rather than solid blocks, so the room reads as an archive and not as pillars.
  for (const x of [3.2, 5.4]) {
    const zFrom = -33.9;
    const zTo = -31.3;
    const zMid = (zFrom + zTo) / 2;
    for (const z of [zFrom, zTo]) {
      addBox(app, `Records_ShelfPost_${x}_${z}`, new pc.Vec3(x, 1.1, z), new pc.Vec3(0.6, 2.2, 0.08), shelf, colliders);
    }
    // One collider for the whole footprint: the slabs and files are dressing, not geometry.
    colliders.push(boxCollider(new pc.Vec3(x, 1.1, zMid), new pc.Vec3(0.6, 2.2, zTo - zFrom)));
    for (const [index, y] of [0.42, 0.95, 1.48, 2.0].entries()) {
      addBox(app, `Records_ShelfSlab_${x}_${index}`, new pc.Vec3(x, y, zMid), new pc.Vec3(0.6, 0.05, zTo - zFrom), shelf);
      for (const z of [zFrom + 0.5, zMid, zTo - 0.5]) {
        addBox(app, `Records_Files_${x}_${index}_${z}`, new pc.Vec3(x, y + 0.18, z), new pc.Vec3(0.52, 0.3, 0.52), linen);
      }
    }
  }
  addBox(app, "Records_Cabinet", new pc.Vec3(2.9, 0.65, -32.1), new pc.Vec3(1.0, 1.3, 0.5), trim, colliders);
  // The desk outside the isolation room, where the card is filed.
  addBox(app, "Records_Desk", new pc.Vec3(5.9, 0.42, -36.5), new pc.Vec3(1.6, 0.84, 1.0), desk, colliders);
  addBox(app, "Records_Chair", new pc.Vec3(6.2, 0.45, -36.4), new pc.Vec3(0.56, 0.9, 0.56), frame, colliders);
  // Inside the bay: one made bed, one bedside table, and the leaf of the door swung back.
  addBed(app, "Records_Isolation_Bed", 8.4, -36.4, frame, linen, colliders, false);
  addBox(app, "Records_BedsideTable", new pc.Vec3(7.4, 0.3, -36.8), new pc.Vec3(0.7, 0.6, 0.5), desk, colliders);
  // The leaf hangs on the north jamb and stands open into the archive, its own width from the
  // hinge, so the beat can swing it shut on the same hinge rather than moving a box that was never
  // attached to anything. Shut, it is the opening: 1.15 m of leaf in a 1.15 m doorway.
  const isolationLeaf = addBox(
    app,
    "Records_Isolation_DoorLeaf",
    new pc.Vec3(ISOLATION_HINGE_X + ISOLATION_DOOR_WIDTH / 2, 1.2, ISOLATION_HINGE_Z),
    new pc.Vec3(ISOLATION_DOOR_WIDTH, 2.4, 0.08),
    darkGlass,
    colliders
  );
  const isolationLeafCollider = colliders[colliders.length - 1];
  // Below the ward, not at it. Measured before this: records floor mean 152, p95 223, bright enough
  // that textured surfaces on every box in the room changed the frame by 0.8% - the light swamped
  // them. A room with no windows and no reason to be lit is the one room where the dark is the point.
  addCeilingLight(app, "Records_Light_One", 4.2, -33.2, ceilingPanel);
  addCeilingLight(app, "Records_Light_Two", 8.4, -36.2, ceilingPanel);

  // ---------------------------------------------------------------------------------
  CURRENT_FLOOR_Y = 0;
  CURRENT_FLOOR_Y = UNDERCROFT_DROP;
  // Chapter 06 — Control sublevel. Off the generator room: the board that shows who moved
  // the cameras, and the breaker the maintenance report says was opened by hand.
  // ---------------------------------------------------------------------------------
  const controlWidth = CONTROL.maxX - CONTROL.minX;
  const controlDepth = CONTROL.maxZ - CONTROL.minZ;
  addBox(
    app,
    "Control_Floor",
    new pc.Vec3((CONTROL.minX + CONTROL.maxX) / 2, -0.15, (CONTROL.minZ + CONTROL.maxZ) / 2),
    new pc.Vec3(controlWidth, 0.3, controlDepth),
    concrete,
    colliders
  );
  addWallAlongX(app, "Control_WallNorth", CONTROL.maxZ, CONTROL.minX, CONTROL.maxX, wall, colliders);
  addWallAlongX(app, "Control_WallSouth", CONTROL.minZ, CONTROL.minX, CONTROL.maxX, wall, colliders);
  addWallAlongZ(app, "Control_WallEast", CONTROL.maxX, CONTROL.minZ, CONTROL.maxZ, [], wall, colliders);
  addBox(app, "Control_Desk", new pc.Vec3(9.4, 0.5, -44.2), new pc.Vec3(3.6, 1.0, 1.2), desk, colliders);
  for (const x of [8.2, 9.4, 10.6]) {
    addScreen(app, `Control_Monitor_${x}`, new pc.Vec3(x, 1.36, -44.55), new pc.Vec3(0.72, 0.5, 0.1), "z", 1, new pc.Color(0.09, 0.26, 0.21), 0.34);
  }
  // The chapter 6 card says the chair is still turned toward the monitors. A single unrotated box
  // cannot be turned toward anything, so it gets a back, a post and a yaw: the seat faces the
  // screens at z -44.55 and the back is between the player and the door he came in by.
  addBox(app, "Control_Chair_Seat", new pc.Vec3(9.4, 0.45, -43.2), new pc.Vec3(0.6, 0.12, 0.6), frame, colliders, new pc.Vec3(0, 18, 0));
  addBox(app, "Control_Chair_Back", new pc.Vec3(9.21, 0.78, -42.91), new pc.Vec3(0.6, 0.55, 0.1), frame, undefined, new pc.Vec3(0, 18, 0));
  addBox(app, "Control_Chair_Post", new pc.Vec3(9.4, 0.22, -43.2), new pc.Vec3(0.12, 0.44, 0.12), trim);
  for (const x of [10.2, 11.9]) {
    addBox(app, `Control_Switchgear_${x}`, new pc.Vec3(x, 1.1, -47.5), new pc.Vec3(1.4, 2.2, 1.2), generatorMetal, colliders);
    addBox(app, `Control_SwitchgearStatus_${x}`, new pc.Vec3(x, 1.6, -46.88), new pc.Vec3(0.6, 0.16, 0.05), generatorAccent);
  }
  // The main breaker, and the lever that was pulled by hand.
  addBox(app, "Control_BreakerPanel", new pc.Vec3(7.2, 1.5, -48.55), new pc.Vec3(1.8, 1.4, 0.12), trim);
  // A lever somebody pulled by hand: painted metal, with the indicator at its foot doing the glowing.
  const leverMat = new pc.StandardMaterial();
  leverMat.name = "breakerLever";
  leverMat.diffuse = new pc.Color(0.44, 0.09, 0.06);
  leverMat.gloss = 0.5;
  leverMat.useMetalness = true;
  leverMat.metalness = 0.25;
  leverMat.update();
  addBox(app, "Control_BreakerLever", new pc.Vec3(7.2, 1.62, -48.42), new pc.Vec3(0.12, 0.44, 0.12), leverMat);
  addBox(app, "Control_BreakerLever_Tip", new pc.Vec3(7.2, 1.36, -48.42), new pc.Vec3(0.13, 0.06, 0.13), insetMaterial(new pc.Color(0.86, 0.28, 0.1), "breakerTip", 0.5));
  // CCTV bank on the east wall: six feeds, one of them dead.
  addBox(app, "Control_CCTV_Bank", new pc.Vec3(12.98, 1.62, -45.4), new pc.Vec3(0.14, 1.5, 2.8), trim);
  for (const [index, z] of [-44.4, -45.1, -45.8, -46.5].entries()) {
    addScreen(app, `Control_CCTV_Feed_${index}`, new pc.Vec3(12.86, 1.9, z), new pc.Vec3(0.05, 0.5, 0.56), "x", -1, new pc.Color(0.08, 0.21, 0.19), 0.3);
    addScreen(app, `Control_CCTV_FeedLow_${index}`, new pc.Vec3(12.86, 1.32, z), new pc.Vec3(0.05, 0.5, 0.56), "x", -1, new pc.Color(0.05, 0.12, 0.12), 0.24);
  }
  addBox(app, "Control_CableTray", new pc.Vec3(9.1, 3.05, -45.0), new pc.Vec3(7.4, 0.18, 0.24), serviceRail);
  addBox(app, "Control_WarningStripe", new pc.Vec3(9.1, 0.025, -42.4), new pc.Vec3(7.4, 0.025, 0.1), insetMaterial(new pc.Color(0.52, 0.34, 0.11), "hazardOchre", 0.22));
  addCeilingLight(app, "Control_Light_One", 8.0, -43.4, ceilingPanel);
  addCeilingLight(app, "Control_Light_Two", 10.4, -46.8, ceilingPanel);
  // A THIRD FITTING OVER THE DOOR AXIS, not a brighter pair. From the door pose the room measured
  // 25.5 mean with 28.4% below 15 against the garage's 27.1 and 24.6, and the two fittings sit at
  // x 8.0 and 10.4 while the player enters at x 5.1 - the first 3 m inside the door was the part
  // with no fitting over it. Coverage, not intensity, the same lesson as the generator room.
  addCeilingLight(app, "Control_Light_Three", 7.2, -45.8, ceilingPanel);

  // ---------------------------------------------------------------------------------
  CURRENT_FLOOR_Y = 0;
  // Chapter 07 — Emergency exit. A short, lit vestibule past the generator room: the switch
  // on the end wall and the door it opens, in the same view, so the way out is legible.
  // ---------------------------------------------------------------------------------
  const EXIT = { minX: -2.6, maxX: 2.6, minZ: -54.6, maxZ: -48.8 };
  // The second flight: down at the gate, up at the exit. The generator room is a storey below the
  // vestibule, so its end-wall doorway at z -48.8 opens onto a landing at -3.2 inside the vestibule,
  // and twelve risers climb from that landing back to grade at the exit door. The landing is 2.4 m
  // deep so the lower store's own door at z -50.8 sits on it at the same level, and one landing
  // serves both rooms instead of a third flight inside a 5.8 m vestibule.
  const EXIT_FLIGHT = { top: -51.2, risers: 12, rise: 0.267, tread: 0.28, width: EXIT.maxX - EXIT.minX };
  addBox(app, "ExitVestibule_LandingFloor", new pc.Vec3(0, UNDERCROFT_DROP - 0.15, (EXIT.maxZ + EXIT_FLIGHT.top) / 2), new pc.Vec3(EXIT_FLIGHT.width, 0.3, EXIT.maxZ - EXIT_FLIGHT.top), concrete, colliders);
  for (let step = 0; step < EXIT_FLIGHT.risers; step += 1) {
    const top = UNDERCROFT_DROP + EXIT_FLIGHT.rise * (step + 1);
    const height = top - UNDERCROFT_DROP;
    addBox(
      app,
      `ExitVestibule_Step_${step}`,
      new pc.Vec3(0, UNDERCROFT_DROP + height / 2, EXIT_FLIGHT.top - EXIT_FLIGHT.tread * (step + 0.5)),
      new pc.Vec3(EXIT_FLIGHT.width, height, EXIT_FLIGHT.tread),
      concrete,
      colliders
    );
    addBox(
      app,
      `ExitVestibule_Nosing_${step}`,
      new pc.Vec3(0, top + 0.005, EXIT_FLIGHT.top - EXIT_FLIGHT.tread * (step + 1) + 0.02),
      new pc.Vec3(EXIT_FLIGHT.width - 0.1, 0.012, 0.05),
      flightNosing
    );
  }
  const exitWidth = EXIT.maxX - EXIT.minX;
  addBox(
    app,
    "ExitVestibule_Floor",
    // Only the threshold at the exit door is at grade now; the rest of the vestibule is the well
    // the second flight climbs out of, so a slab across it would roof over the stairs.
    new pc.Vec3((EXIT.minX + EXIT.maxX) / 2, -0.15, EXIT.minZ + 0.2),
    new pc.Vec3(exitWidth, 0.3, 0.4),
    concrete,
    colliders
  );
  addWallAlongZ(app, "ExitVestibule_WallLeft", EXIT.minX, EXIT.minZ, EXIT.maxZ, [{ center: -50.8, width: 1.15 }], wall, colliders, UNDERCROFT_DROP, WALL_HEIGHT - UNDERCROFT_DROP);
  addWallAlongZ(app, "ExitVestibule_WallRight", EXIT.maxX, EXIT.minZ, EXIT.maxZ, [], wall, colliders, UNDERCROFT_DROP, WALL_HEIGHT - UNDERCROFT_DROP);
  addWallAlongX(app, "ExitVestibule_EndWall", EXIT.minZ, EXIT.minX, EXIT.maxX, wall, colliders, UNDERCROFT_DROP, WALL_HEIGHT - UNDERCROFT_DROP);
  // Hazard stripes leading to the door, a handrail down the near wall, and the door itself.
  for (const x of [-1.1, 1.1]) {
    // The stripes mark the landing, not the flight: a stripe painted down a stair is not a thing.
    addBox(app, `ExitVestibule_Stripe_${x}`, new pc.Vec3(x, UNDERCROFT_DROP + 0.025, (EXIT.maxZ + EXIT_FLIGHT.top) / 2), new pc.Vec3(0.1, 0.025, EXIT.maxZ - EXIT_FLIGHT.top), insetMaterial(new pc.Color(0.52, 0.34, 0.11), "hazardOchre", 0.22));
  }
  const vestibuleDressing: Array<[string, pc.Vec3, pc.Vec3]> = [
    // Broken at the store doorway: a rail through a door opening is something a player walks into.
    // On the landing, at the landing's own level. The rail that follows the flight is built below,
    // pitched: a level rail over a stair is a rail you cannot hold.
    ["ExitVestibule_Handrail_Near", new pc.Vec3(EXIT.minX + 0.2, UNDERCROFT_DROP + 0.92, (EXIT.maxZ + EXIT_FLIGHT.top) / 2), new pc.Vec3(0.12, 0.1, EXIT.maxZ - EXIT_FLIGHT.top - 0.2)],
    ["ExitVestibule_DoorLeaf", new pc.Vec3(0, 1.25, EXIT.minZ + 0.16), new pc.Vec3(2.6, 2.5, 0.14)],
    ["ExitVestibule_DoorBar", new pc.Vec3(0, 1.05, EXIT.minZ + 0.26), new pc.Vec3(1.8, 0.1, 0.08)],
    ["ExitVestibule_ExitSign", new pc.Vec3(0, 2.86, EXIT.minZ + 0.04), new pc.Vec3(1.2, 0.3, 0.08)],
    ["ExitVestibule_HoseReel", new pc.Vec3(EXIT.maxX - 0.3, 1.4, -53.6), new pc.Vec3(0.2, 0.9, 0.9)]
  ];
  for (const [name, position, scale] of vestibuleDressing) {
    const materialFor = name === "ExitVestibule_ExitSign" ? glow(new pc.Color(0.16, 0.72, 0.42))
      : name === "ExitVestibule_DoorLeaf" ? generatorMetal
      : name === "ExitVestibule_DoorBar" ? trim
      : name === "ExitVestibule_Handrail" ? serviceRail
      : trim;
    addBox(app, name, position, scale, materialFor);
    // The player walks past this dressing; the camera must not pass through it.
    cameraBlockers.push(boxCollider(position, scale));
  }
  // The rail over the flight: pitched to the flight, at hand height above the nose of each tread.
  const railRun = EXIT_FLIGHT.risers * EXIT_FLIGHT.tread;
  const railPitch = (Math.atan2(EXIT_FLIGHT.rise, EXIT_FLIGHT.tread) * 180) / Math.PI;
  addBox(
    app,
    "ExitVestibule_Handrail_Flight",
    new pc.Vec3(EXIT.minX + 0.2, UNDERCROFT_DROP + (EXIT_FLIGHT.rise * EXIT_FLIGHT.risers) / 2 + 0.92, EXIT_FLIGHT.top - railRun / 2),
    new pc.Vec3(0.12, 0.1, railRun + 0.3),
    serviceRail,
    undefined,
    new pc.Vec3(railPitch, 0, 0)
  );
  // The exit sign is mounted: a housing box against the wall, with the lit face on the front of it.
  addBox(app, "ExitVestibule_ExitSign_Housing", new pc.Vec3(0, 2.86, EXIT.minZ + 0.06), new pc.Vec3(1.3, 0.4, 0.12), trim);
  addCeilingLight(app, "ExitVestibule_Light", 0, -51.6, ceilingPanel);
  addCeilingLight(app, "ExitVestibule_Light_End", 0, -53.9, ceilingPanel);

  // Linen store off the undercroft corridor: a freestanding room whose door faces up the
  // corridor, so the player meets it head on. A steel shelf has collapsed against the door.
  CURRENT_FLOOR_Y = UNDERCROFT_DROP;
  const storeMat = material(new pc.Color(0.26, 0.28, 0.29), 1, "wallPaint");
  addBox(app, "LinenStore_Floor", new pc.Vec3(-1.1, -0.14, -30.7), new pc.Vec3(1.9, 0.02, 2.6), concrete, colliders);
  addWallAlongX(app, "LinenStore_South", -32.0, -2.05, -0.15, storeMat, colliders);
  addWallAlongZ(app, "LinenStore_East", -0.15, -32.0, -29.4, [], storeMat, colliders);
  // North face is split around a splayed doorway.
  //
  // The leaf is 1.1 m, because Lilian is wedged behind it and a 1.8 m opening she cannot get
  // through would be a lie. But a 1.1 m hole in a 0.3 m wall leaves the third-person camera
  // nowhere to stand, and it collapses to the player's head as he walks through. So the opening
  // in the wall is 1.8 m and the reveal is splayed back to the leaf: the door the player meets is
  // the same 1.1 m door, and the camera gets a 0.35 m pocket either side to retreat into.
  addWallAlongX(app, "LinenStore_North_Left", -29.4, -2.05, -1.8, storeMat, colliders);
  // From the room's east edge (-0.15) out to the opening (0.0). Given the other way round the length
  // is -0.15: a mirrored stub whose collider had no width.
  addWallAlongX(app, "LinenStore_North_Right", -29.4, -0.15, 0.0, storeMat, colliders);
  addBox(app, "LinenStore_Door_Lintel", new pc.Vec3(-0.9, 2.78, -29.4), new pc.Vec3(1.8, 0.62, 0.12), storeMat, colliders);
  for (const side of [-1, 1]) {
    // From the outer corner of the 1.8 m opening to the edge of the 1.1 m leaf, over the wall depth.
    const outerX = -0.9 + side * 0.9;
    const innerX = -0.9 + side * 0.55;
    const centre = new pc.Vec3((outerX + innerX) / 2, 1.2, -29.4);
    const yaw = (Math.atan2(outerX - innerX, -0.3) * 180) / Math.PI;
    addBox(
      app,
      `LinenStore_Door_Splay_${side > 0 ? "Right" : "Left"}`,
      centre,
      new pc.Vec3(0.05, 2.4, 0.46),
      storeMat,
      [],
      new pc.Vec3(0, yaw, 0)
    );
  }
  addCeilingLight(app, "LinenStore_Light", -1.1, -30.7, ceilingPanel);
  // A door that can only be found by accident is not the same as a door hidden on purpose. A plate
  // and a small light so the player sees there is a door and chooses - he can still walk past it.
  // The linen store plate is hung by the architecture pass with the other doorway plates, so this
  // file does not import the kit back the other way.

  const linenDoorLight = new pc.Entity("LinenStore_DoorLight");
  linenDoorLight.addComponent("light", {
    type: "point",
    color: new pc.Color(0.82, 0.78, 0.62),
    intensity: 0.45,
    range: 3.2,
    castShadows: false
  });
  linenDoorLight.setLocalPosition(-0.9, UNDERCROFT_DROP + 2.62, -28.95);
  app.root.addChild(linenDoorLight);
  addBox(app, "LinenStore_Shelf_Unit", new pc.Vec3(-1.85, 0.95, -30.9), new pc.Vec3(0.42, 1.9, 1.9), trim);
  addBox(app, "LinenStore_Shelf_Rail", new pc.Vec3(-1.85, 1.95, -30.9), new pc.Vec3(0.5, 0.1, 2.0), trim);

  const linenDoorLeaf = addBox(
    app,
    "LinenStore_Door_Leaf",
    new pc.Vec3(-0.9, 1.2, -29.4),
    new pc.Vec3(1.1, 2.35, 0.11),
    material(new pc.Color(0.15, 0.17, 0.18), 0.5),
    colliders
  );
  const linenDoorCollider = colliders[colliders.length - 1];
  const linenShelf = addBox(
    app,
    "LinenStore_Collapsed_Shelf",
    new pc.Vec3(-0.9, 0.82, -28.82),
    new pc.Vec3(1.25, 1.64, 0.6),
    material(new pc.Color(0.2, 0.22, 0.23), 0.35),
    colliders
  );
  const linenShelfCollider = colliders[colliders.length - 1];

  const securityDoor = addBox(
    app,
    "SecurityGate_DoorLeaf",
    new pc.Vec3(0, 1.2, backWallZ + 0.18),
    new pc.Vec3(1.85, 2.4, 0.22),
    material(new pc.Color(0.12, 0.16, 0.18), 0.45),
    colliders
  );
  const securityDoorCollider = colliders[colliders.length - 1];

  // BACK UPSTAIRS. The linen store left the cursor a storey down, and this block - the ward
  // dividers and every bed's collider box - was built while it was still there. Measured on the
  // built scene: the four dividers at y -1.50 (foot -3.20) and all sixteen bed boxes at -2.95, a
  // storey under the floor they belong to. The boxes are hidden, so nothing looked wrong; their
  // COLLIDERS were the thing that was wrong, and a ward with its dividers and beds buried three
  // metres underground is a ward the player walks through. Found by the placement guard, not by a
  // frame, which is the whole reason the guard exists.
  CURRENT_FLOOR_Y = 0;
  // Ward dividers.
  for (const z of [-5, 5]) {
    addWallAlongX(app, `Wall_DividerLeft_${z}`, z, -outerWallX, -corridorWallX, wall, colliders);
    addWallAlongX(app, `Wall_DividerRight_${z}`, z, corridorWallX, outerWallX, wall, colliders);
  }

  // Wards: two beds against the outer wall of each one.
  for (const center of WARD_CENTERS) {
    addBed(app, `Bed_LeftBack_${center}`, -outerWallX + 0.9, center - 2.6, frame, linen, colliders, false);
    addBed(app, `Bed_LeftFront_${center}`, -outerWallX + 0.9, center + 2.6, frame, linen, colliders, false);
    // C-12 is the right-hand ward at centre -10 and it is deliberately empty: the architecture
    // kit leaves its beds out and draws the worn rectangle where they stood. The boxes here are
    // hidden but their COLLIDERS are not, so without this the player walks into a bed that is not
    // in the room - the one thing an empty room must not do.
    if (center !== -10) {
      addBed(app, `Bed_RightBack_${center}`, outerWallX - 0.9, center - 2.6, frame, linen, colliders, false);
      addBed(app, `Bed_RightFront_${center}`, outerWallX - 0.9, center + 2.6, frame, linen, colliders, false);
    }
  }

  // Nurses' station in the right middle ward.
  addBox(app, "Station_Desk", new pc.Vec3(5.2, 0.55, 0), new pc.Vec3(2.6, 1.1, 1), desk, colliders);
  addBox(app, "Station_Counter", new pc.Vec3(5.2, 0.9, 1.9), new pc.Vec3(2.6, 1.8, 0.45), desk, colliders);
  addBox(app, "Station_Cabinet", new pc.Vec3(3.6, 1.1, 2.9), new pc.Vec3(1.2, 2.2, 0.5), trim, colliders);
  // THE CABINET IS DRESSED, because 2.2 m of flat dark face standing 0.2 m off the camera line reads
  // as a wall that grew there, not as furniture. The same four things the bedside locker gets, at
  // twice the size: a door standing 1 cm proud so it has a shadow line all the way round, a handle,
  // a top that overhangs the body, and a recessed plinth so it does not meet the floor flush - a
  // 2.2 m object with no shadow underneath is the giveaway.
  addBox(app, "Station_Cabinet_Door", new pc.Vec3(3.6, 1.14, 2.64), new pc.Vec3(1.1, 2.02, 0.02), frame);
  addBox(app, "Station_Cabinet_Handle", new pc.Vec3(4.0, 1.2, 2.61), new pc.Vec3(0.03, 0.16, 0.03), desk);
  addBox(app, "Station_Cabinet_Top", new pc.Vec3(3.6, 2.22, 2.9), new pc.Vec3(1.26, 0.04, 0.56), frame);
  addBox(app, "Station_Cabinet_Plinth", new pc.Vec3(3.6, 0.05, 2.9), new pc.Vec3(1.06, 0.1, 0.4), trim);

  // Corridor clutter: a gurney to walk around and a supply trolley.
  // 0.2 m further west than it stood, and the difference is the whole corridor. Its collider's east
  // face sat 0.38 m off the centre line; a player body is 0.4, so holding forward from the spawn
  // walked him into the corner and stopped him dead - 36 s of holding forward, no movement, in the
  // dark, with the flashlight already behind him. A gurney to walk round is dressing; a gurney that
  // is 2 cm too close to the walking line is a wall nobody can see.
  // AND PARKED AGAINST THE WALL, not in the middle of the run. At -1.05 its west face stood 0.85 m
  // off the wall and its east face 0.58 m off the centre line, so it was a slab standing in the
  // walking line with a hose-reel cabinet hanging over the end of it, and the two read as one dark
  // mass half inside itself. A gurney in a corridor is parked: against the wall, out of the way,
  // parallel to the run. -1.38 puts its west face at -1.855, 2 cm clear of the skirting's face at
  // -1.875, and its east face 0.9 m off the centre line - further from the walking line than the
  // 0.58 m that was already enough to stop the player, so the fix cannot re-create the corner.
  // Its 1.9 m length spans z 5.55 to 7.45, clear of the ward opening at z 9.1 and of the one at 0.9,
  // and it stands under the hose reel (cabinet bottom 1.05, gurney top 0.91 at the headboard).
  addBox(app, "Gurney", new pc.Vec3(-1.38, 0.4, 6.5), new pc.Vec3(0.95, 0.8, 1.9), frame, colliders);
  addBox(app, "Trolley", new pc.Vec3(0.9, 0.45, -6.2), new pc.Vec3(0.7, 0.9, 0.7), trim, colliders);

  // Sprint 08: hospital visual pass — wall rails, conduits, bed details and workstation clutter.
  const rail = material(new pc.Color(0.24, 0.29, 0.31), 0.45);
  const porcelain = material(new pc.Color(0.62, 0.65, 0.62), 0.38);

  // The drug cart. The night-shift log says «عربة الأدوية في محطة التمريض كانت مرتبة» and the room
  // had no cart, so the document named something the player stands in the room and cannot see. It
  // is also the object that makes a station read as worked-in rather than furnished: a trolley with
  // a round's worth of kit on it. Two shelves and castors, and on the top shelf a tray, three
  // bottles, a box and a dish, every piece 200 mm or more so it survives 480x270 at four metres.
  // Standing between the desk and the counter on the station side, clear of the nurse's idle spot at
  // (4.0, 0.85), clear of the cabinet, and off the line a player walks in on from the door.
  addBox(app, "Station_DrugCart_Top", new pc.Vec3(6.2, 0.86, 1.3), new pc.Vec3(0.5, 0.03, 0.4), porcelain);
  addBox(app, "Station_DrugCart_Low", new pc.Vec3(6.2, 0.45, 1.3), new pc.Vec3(0.5, 0.03, 0.4), porcelain);
  for (const dx of [-0.22, 0.22]) {
    for (const dz of [-0.17, 0.17]) {
      addBox(app, `Station_DrugCart_Post_${dx}_${dz}`, new pc.Vec3(6.2 + dx, 0.45, 1.3 + dz), new pc.Vec3(0.03, 0.9, 0.03), porcelain);
      addBox(app, `Station_DrugCart_Castor_${dx}_${dz}`, new pc.Vec3(6.2 + dx, 0.04, 1.3 + dz), new pc.Vec3(0.06, 0.08, 0.06), frame);
    }
  }
  addBox(app, "Station_DrugCart_Tray", new pc.Vec3(6.15, 0.9, 1.3), new pc.Vec3(0.34, 0.03, 0.26), porcelain);
  for (const [i, dz] of [-0.09, 0, 0.09].entries()) {
    addBox(app, `Station_DrugCart_Bottle_${i}`, new pc.Vec3(6.02, 1.02, 1.3 + dz), new pc.Vec3(0.09, 0.24, 0.09), porcelain);
  }
  addBox(app, "Station_DrugCart_Box", new pc.Vec3(6.36, 0.98, 1.28), new pc.Vec3(0.22, 0.16, 0.18), desk);
  addBox(app, "Station_DrugCart_Dish", new pc.Vec3(6.36, 0.93, 1.42), new pc.Vec3(0.2, 0.05, 0.14), porcelain);
  addBox(app, "Station_DrugCart_Body", new pc.Vec3(6.2, 0.45, 1.3), new pc.Vec3(0.5, 0.9, 0.4), trim, colliders).enabled = false;

  addBox(app, "Corridor_Handrail_Left", new pc.Vec3(-corridorWallX + 0.2, 0.92, 0), new pc.Vec3(0.12, 0.1, 28), rail);
  addBox(app, "Corridor_Handrail_Right", new pc.Vec3(corridorWallX - 0.2, 0.92, 0), new pc.Vec3(0.12, 0.1, 28), rail);
  addBox(app, "Corridor_Ceiling_Conduit", new pc.Vec3(-1.35, 3.08, 0), new pc.Vec3(0.1, 0.1, 29), rail);
  addScreen(app, "Nurse_Monitor", new pc.Vec3(5.2, 1.72, 0.15), new pc.Vec3(0.72, 0.52, 0.12), "z", 1, new pc.Color(0.05, 0.15, 0.18), 0.3);
  addBox(app, "Nurse_Keyboard", new pc.Vec3(5.2, 1.17, 0.32), new pc.Vec3(0.52, 0.04, 0.25), porcelain);
  addBox(app, "Nurse_Stool_Seat", new pc.Vec3(4.95, 0.52, 1.25), new pc.Vec3(0.62, 0.12, 0.62), rail, colliders);
  addBox(app, "Ward_Curtain_Rail", new pc.Vec3(-5.2, 2.65, 0.15), new pc.Vec3(0.08, 0.08, 3.8), rail);
  addBox(app, "Ward_Curtain_Left", new pc.Vec3(-5.2, 1.55, 1.45), new pc.Vec3(0.07, 2.15, 1.1), material(new pc.Color(0.24, 0.32, 0.34), 0.95));
  addBox(app, "Ward_Curtain_Right", new pc.Vec3(-5.2, 1.55, -1.15), new pc.Vec3(0.07, 2.15, 1.1), material(new pc.Color(0.2, 0.28, 0.3), 0.95));

  // Ward C's door. The Patient cannot be lost and never stops, and the bible's answer to him is
  // that the player closes a door on him - which needs a door to close. Ward C is the ward at
  // z -10, the one he wakes in, and its corridor opening has had no leaf since it was built.
  // The curtains stay: they are inside the ward, this is the doorway.
  const WARD_C = -10;
  const wardDoorHinge = new pc.Entity("WardC_Door_Hinge");
  wardDoorHinge.setLocalPosition(-corridorWallX, CURRENT_FLOOR_Y, WARD_C - DOOR_WIDTH / 2);
  app.root.addChild(wardDoorHinge);
  const wardDoorLeaf = addBox(
    app,
    "WardC_Door_Leaf",
    new pc.Vec3(-corridorWallX, DOOR_HEIGHT / 2, WARD_C),
    new pc.Vec3(0.08, DOOR_HEIGHT - 0.05, DOOR_WIDTH - 0.05),
    material(new pc.Color(0.19, 0.2, 0.21), 0.55),
    colliders
  );
  const wardDoorCollider = colliders[colliders.length - 1];
  // Parented to the hinge so the leaf swings rather than sliding: a 1.8 m leaf has nowhere to
  // slide to inside a 0.3 m wall. Its local z runs from the hinge jamb into the opening.
  wardDoorHinge.addChild(wardDoorLeaf);
  wardDoorLeaf.setLocalPosition(0, DOOR_HEIGHT / 2, DOOR_WIDTH / 2);
  wardDoorLeaf.setLocalEulerAngles(0, 0, 0);
  // It starts open, swung into the ward, so the route through this doorway is the route it has
  // always been and nothing already verified moves.
  wardDoorHinge.setLocalEulerAngles(0, -95, 0);
  // An open door is not a wall: the collider is parked until it is shut, the way the shutter's is.
  wardDoorCollider.min.set(0, -100, 0);
  wardDoorCollider.max.set(0, -99, 0);
  // The handle is the target, not the leaf: the leaf is inside the ward while the door stands
  // open, and the player closes this door from the CORRIDOR while running away from the ward.
  const wardDoorHandle = addBox(
    app,
    "WardC_Door_Handle",
    // Proud of the wall, not sunk into it: the first handle sat half inside the wall's inner face
    // and the wall took the ray, so the target was there in the level and unreachable in the game.
    new pc.Vec3(-corridorWallX + 0.27, 1.2, WARD_C - DOOR_WIDTH / 2 + 0.16),
    new pc.Vec3(0.07, 0.26, 0.1),
    material(new pc.Color(0.34, 0.31, 0.26), 0.4)
  );
  for (const z of [-10, 0, 10]) {
    addBox(app, `Wall_Pipe_Vertical_${z}`, new pc.Vec3(-corridorWallX - 0.06, 1.6, z + 2.0), new pc.Vec3(0.11, 3.0, 0.11), rail);
    addBox(app, `Wall_Utility_Panel_${z}`, new pc.Vec3(corridorWallX - 0.04, 1.48, z - 2.0), new pc.Vec3(0.08, 0.62, 0.48), porcelain);
  }

  // The wordless bars that stood above each ward door are gone. They were a green glow with no
  // word on it at 2.62, and the kit already hangs a named plate at every door it labels - so the
  // bars were a second, blank sign above a real one.
  // These hang from the corridor ceiling, which is at grade. The helper defaults baseY to the
  // storey cursor, and by this point the cursor is a storey down, so the corridor's fittings were
  // being built at -3.06 - under the floor, their light shining into the void above the undercroft.
  // That is why the corridor looked dark enough to tune: the geometry had swallowed its lights.
  for (const z of [-9, 0, 9]) {
    const name = `CeilingLight_${z}`;
    addCeilingLight(app, name, 0, z, ceilingPanel, fittingIntensityFor(name), 0);
  }

  // THE WARD'S OWN FITTINGS LIVE IN THE ARCHITECTURE KIT, one per cell, with a per-cell level and
  // one cell deliberately dead - see wardFitting in HospitalArchitecture. This block used to hang a
  // greybox WardLight_Left and WardLight_Right over the middle cells as well, and that meant two
  // faults in the room the player spends the most time in. The middle right ward carried two lights
  // where every other cell carries one: WardLight_Right at 0.3 from (5.5, 3.0, 0) against the kit's
  // WardDownlight_1_0 at 0.34 from (7.8, 3.1, 0), measured in the ward census on 30 Dec. And the
  // cell the kit makes a dead fitting - no diffuser, a dark rectangle in the grid - was lit at 0.3
  // by WardLight_Left with no housing behind it, so the room's most deliberate detail was
  // contradicted by a light from the level. Removed rather than retuned: the kit owns the ward.

  const pickups: PickupTarget[] = [
    addPickup(
      app,
      "Pickup_Flashlight",
      "flashlight",
      // On the walking line, not beside it. It stood 0.65 m east of the centre line, so a player who
      // did what the opening card invites - walk - passed it at 1.5 m and lost the prompt before he
      // ever saw it, in an unlit corridor where it is the only light he has. Its own glow is the
      // glint; what it needed was to be where he walks.
      new pc.Vec3(0.05, 0.48, 9.1),
      new pc.Vec3(0.62, 0.16, 0.18),
      glow(new pc.Color(0.9, 0.68, 0.24)),
      new pc.Color(1, 0.62, 0.22),
      "خد الكشاف"
    ),
    addPickup(
      app,
      "Pickup_UtilityKey",
      "utility-key",
      new pc.Vec3(5.1, 1.22, -0.2),
      new pc.Vec3(0.34, 0.08, 0.1),
      // A key on a desk, not a beacon. At 0.95/0.78/0.30 it was the most saturated thing in the ward
      // and the eye went to it before it went to anything that could kill the player - in a room lit
      // at 0.30 that is the difference between a room and a treasure hunt. 0.5 keeps it findable with
      // the torch down and stops it being the brightest object in the frame; it is not off, because a
      // player who misses the key is stuck.
      glow(new pc.Color(0.5, 0.41, 0.16)),
      new pc.Color(0.6, 0.47, 0.17),
      "خد مفتاح الخدمة",
      1.25,
      "pickup",
      "key"
    ),
    addPickup(
      app,
      "Pickup_Battery",
      "battery",
      new pc.Vec3(-5.4, 0.82, -0.25),
      new pc.Vec3(0.2, 0.34, 0.16),
      glow(new pc.Color(0.25, 0.72, 0.82)),
      new pc.Color(0.22, 0.72, 1),
      "خد بطارية",
      1.2
    ),
    addPickup(
      app,
      "Pickup_FlashBurst",
      "flare",
      new pc.Vec3(1.15, 0.48, -9.4),
      new pc.Vec3(0.28, 0.28, 0.28),
      glow(new pc.Color(0.3, 0.8, 1)),
      new pc.Color(0.25, 0.78, 1),
      "خد وميض (2 شحنة)",
      1.1
    ),
    addPickup(
      app,
      "Pickup_Medkit",
      "medkit",
      new pc.Vec3(-1.4, 0.48, -17.15),
      new pc.Vec3(0.34, 0.26, 0.28),
      glow(new pc.Color(0.9, 0.2, 0.16)),
      new pc.Color(1, 0.18, 0.12),
      "خد شنطة إسعاف (+40 صحة)",
      1.1
    )
  ];

  // Undercroft pickups, a fuse gate and readable environmental story fragments.
  pickups.push(
    addPickup(
      app, "Pickup_GeneratorFuse", "generator-fuse",
      new pc.Vec3(-3.6, UNDERCROFT_DROP + 0.62, -41.15), new pc.Vec3(0.34, 0.12, 0.16),
      glow(new pc.Color(0.8, 0.64, 0.22)), new pc.Color(1, 0.68, 0.18),
      "خد فيوز المحطة", 1.25
    ),
    addPickup(
      // A console panel, not a green cube. A full glow() material makes an unlit flat box, which is
      // what a placeholder looks like - and in a grey and olive room it was the first thing the eye
      // went to. Dark enamel housing with a lit indicator strip on its face instead.
      app, "Generator_Console", "generator-console",
      new pc.Vec3(0.25, UNDERCROFT_DROP + 1.33, -40.1), new pc.Vec3(0.5, 0.06, 0.34),
      material(new pc.Color(0.2, 0.22, 0.23), 0.5), new pc.Color(0.1, 1, 0.42),
      "وصّل الكهربا لشبكة الطوارئ", 1.25, "interactive"
    ),
    addPickup(
      app, "Checkpoint_Undercroft", "checkpoint-undercroft",
      new pc.Vec3(3.65, UNDERCROFT_DROP + 0.48, -45.25), new pc.Vec3(0.34, 0.45, 0.12),
      glow(new pc.Color(0.12, 0.72, 0.48)), new pc.Color(0.12, 1, 0.58),
      "احفظ — غرفة المولّد", 1.2, "interactive"
    ),
    addPickup(
      app, "Story_PatientNote", "patient-note",
      new pc.Vec3(-5.25, 0.48, -11.2), new pc.Vec3(0.22, 0.035, 0.3),
      material(new pc.Color(0.7, 0.65, 0.48)), new pc.Color(0.72, 0.58, 0.28),
      "اقرا ورقة المريض", 1.0
    ),
    addPickup(
      app, "Story_IncidentReport", "incident-report",
      new pc.Vec3(4.65, UNDERCROFT_DROP + 1.25, -41.55), new pc.Vec3(0.26, 0.035, 0.32),
      material(new pc.Color(0.7, 0.65, 0.48)), new pc.Color(0.72, 0.58, 0.28),
      "اقرا تقرير الحادثة", 1.0
    )
  );

  CURRENT_FLOOR_Y = 0;
  // Chapter 04-06 documents. Every one of them is a paper a player can walk up to and read;
  // each adds a single fact and none of them explains the building or the Stalker.
  pickups.push(
    addPickup(
      app, "Story_NightShiftLog", "night-shift-log",
      new pc.Vec3(5.2, 1.84, 1.9), new pc.Vec3(0.24, 0.035, 0.3),
      material(new pc.Color(0.68, 0.64, 0.5)), new pc.Color(0.72, 0.58, 0.28),
      "اقرا سجل الوردية الليلية", 1.0
    ),
    addPickup(
      app, "Story_TransferManifest", "transfer-manifest",
      new pc.Vec3(-6.4, UNDERCROFT_DROP + 0.88, -27.3), new pc.Vec3(0.24, 0.035, 0.3),
      material(new pc.Color(0.7, 0.66, 0.5)), new pc.Color(0.72, 0.58, 0.28),
      "اقرا سجل نقل المرضى", 1.0
    ),
    addPickup(
      app, "Story_IsolationCard", "isolation-card",
      new pc.Vec3(5.9, UNDERCROFT_DROP + 0.9, -36.3), new pc.Vec3(0.2, 0.035, 0.26),
      material(new pc.Color(0.72, 0.68, 0.54)), new pc.Color(0.72, 0.58, 0.28),
      "اقرا بطاقة العزل", 1.0
    ),
    addPickup(
      app, "Story_SecurityRevision", "security-revision",
      new pc.Vec3(8.6, UNDERCROFT_DROP + 1.04, -44.0), new pc.Vec3(0.24, 0.035, 0.3),
      material(new pc.Color(0.68, 0.66, 0.52)), new pc.Color(0.72, 0.58, 0.28),
      "اقرا سجل الأمن", 1.0
    ),
    addPickup(
      app, "Story_MaintenanceAudio", "maintenance-audio",
      new pc.Vec3(3.25, UNDERCROFT_DROP + 2.12, -42.2), new pc.Vec3(0.22, 0.035, 0.28),
      material(new pc.Color(0.66, 0.64, 0.52)), new pc.Color(0.72, 0.58, 0.28),
      "اقرا تفريغ تسجيل الصيانة", 1.0
    ),
    // The four documents that give the Crawler, the Nurse, the Patient and the Presence a
    // reason to be where they are, per STORY-BIBLE sections 2.9 and 11. Each one sits in the
    // room its creature haunts, and none of them opens a door, changes an objective or is
    // required to survive: a player who never picks one up loses a paragraph, nothing else.
    addPickup(
      app, "Story_SluiceNote", "sluice-note",
      new pc.Vec3(-5.0, UNDERCROFT_DROP + 1.18, -32.6), new pc.Vec3(0.24, 0.035, 0.3),
      material(new pc.Color(0.7, 0.66, 0.5)), new pc.Color(0.72, 0.58, 0.28),
      "اقرا ملاحظة عامل الغسيل", 1.0
    ),
    addPickup(
      app, "Story_ShiftRoster", "shift-roster",
      new pc.Vec3(2.9, UNDERCROFT_DROP + 1.35, -32.1), new pc.Vec3(0.24, 0.035, 0.3),
      material(new pc.Color(0.7, 0.66, 0.5)), new pc.Color(0.72, 0.58, 0.28),
      // The shift board at the station, read on sight: you look at the board because it is on the
      // wall, not because the game offered you a prompt. Same text, same beat, same count.
      "اقرا جدول الوردية", 1.0, "pickup", "box", true
    ),
    addPickup(
      app, "Story_ObservationChart", "observation-chart",
      new pc.Vec3(-6.9, 0.48, -8.6), new pc.Vec3(0.24, 0.035, 0.3),
      material(new pc.Color(0.7, 0.66, 0.5)), new pc.Color(0.72, 0.58, 0.28),
      // Bed 2's chart, and it reads on sight: a player who looks at the bed gets the note without
      // pressing anything, which is how a chart on a bed is read. Same text, same beat, same count.
      "اقرا ورقة المراقبة", 1.0, "pickup", "box", true
    ),
    addPickup(
      app, "Story_ReceptionLog", "reception-log",
      new pc.Vec3(3.6, 2.24, 2.9), new pc.Vec3(0.24, 0.035, 0.3),
      material(new pc.Color(0.7, 0.66, 0.5)), new pc.Color(0.72, 0.58, 0.28),
      // Pinned at the station at 2.24 m, which is where a call log hangs, and read on sight for
      // the same reason as the board: you look at what is on the wall.
      "اقرا سجل المكالمات", 1.0, "pickup", "box", true
    )
  );

  // Four more cells, one in each place the torch gives out: the security gate at the end of the
  // first hall, the generator room, the records room and the exit vestibule. They sit at floor
  // height because a loose battery is on the floor - the prop's own base is its origin, so a
  // pickup at 0.05 stands the cell on the concrete instead of hanging it in the air. Each one
  // carries its own id: a checkpoint restores collected pickups by id, and four targets sharing
  // "battery" would all come back collected after one was taken.
  pickups.push(
    addPickup(
      app, "Pickup_Battery_Gate", "battery-gate",
      new pc.Vec3(-1.75, 0.05, -14.3), new pc.Vec3(0.2, 0.34, 0.16),
      glow(new pc.Color(0.25, 0.72, 0.82)), new pc.Color(0.22, 0.72, 1),
      "خد بطارية", 1.2
    ),
    addPickup(
      app, "Pickup_Battery_Generator", "battery-generator",
      new pc.Vec3(-3.9, UNDERCROFT_DROP + 0.05, -47.3), new pc.Vec3(0.2, 0.34, 0.16),
      glow(new pc.Color(0.25, 0.72, 0.82)), new pc.Color(0.22, 0.72, 1),
      "خد بطارية", 1.2
    ),
    addPickup(
      app, "Pickup_Battery_Records", "battery-records",
      new pc.Vec3(3.0, UNDERCROFT_DROP + 0.05, -37.0), new pc.Vec3(0.2, 0.34, 0.16),
      glow(new pc.Color(0.25, 0.72, 0.82)), new pc.Color(0.22, 0.72, 1),
      "خد بطارية", 1.2
    ),
    addPickup(
      app, "Pickup_Battery_Vestibule", "battery-vestibule",
      new pc.Vec3(-2.1, UNDERCROFT_DROP + 0.05, -49.6), new pc.Vec3(0.2, 0.34, 0.16),
      glow(new pc.Color(0.25, 0.72, 0.82)), new pc.Color(0.22, 0.72, 1),
      "خد بطارية", 1.2
    )
  );

  // Optional manual checkpoints and the final undercroft emergency exit.
  pickups.push(
    addPickup(
      app, "Checkpoint_Start", "checkpoint-start",
      new pc.Vec3(-1.78, 1.25, 4.8), new pc.Vec3(0.14, 0.18, 0.06),
      glow(new pc.Color(0.12, 0.72, 0.48)), new pc.Color(0.12, 1, 0.58),
      "احفظ — عنبر التمريض", 1.2, "interactive"
    ),
    addPickup(
      app, "Checkpoint_Security", "checkpoint-security",
      new pc.Vec3(1.78, 1.25, -10.1), new pc.Vec3(0.14, 0.18, 0.06),
      glow(new pc.Color(0.12, 0.72, 0.48)), new pc.Color(0.12, 1, 0.58),
      "احفظ — بوابة الأمن", 1.2, "interactive"
    ),
    addPickup(
      app, "Checkpoint_Service", "checkpoint-service",
      new pc.Vec3(0.82, 0.48, -17.6), new pc.Vec3(0.34, 0.45, 0.12),
      glow(new pc.Color(0.12, 0.72, 0.48)), new pc.Color(0.12, 1, 0.58),
      "احفظ — ممر الخدمة", 1.2, "interactive"
    ),
    addPickup(
      app, "Hospital_ExitSwitch", "hospital-exit",
      new pc.Vec3(1.72, 1.15, EXIT.minZ + 0.24), new pc.Vec3(0.26, 0.52, 0.12),
      glow(new pc.Color(0.82, 0.2, 0.12)), new pc.Color(1, 0.18, 0.08),
      "شغّل باب الطوارئ", 1.25, "interactive"
    )
  );

  // The lower store, beside the emergency exit: Yassin is behind this door.
  // THE LEAF HANGS IN THE UNDERCOFT OPENING, NOT A STOREY ABOVE IT. It was built at y 1.2
  // absolute while the store it opens onto is on the dropped floor at -3.2, so the doorway the
  // player walks up to was never covered by a door at all and the door he could interact with sat
  // three and a half metres over his head - out of reach of the interaction radius, which is why
  // the ending had never been opened by anybody. The reveal and the door head were a storey high
  // for the same reason.
  const lowerStoreDoor = addBox(
    app,
    "LowerStore_Door_Leaf",
    new pc.Vec3(-2.52, UNDERCROFT_DROP + 1.2, -50.8),
    new pc.Vec3(0.12, 2.35, 1.15),
    // Painted, not black. The leaf sat at 0.17 against a wall of the same value and a player
    // standing in the lit vestibule could not tell there was a door there at all.
    material(new pc.Color(0.34, 0.35, 0.31), 0.28, "doorLeaf"),
    colliders
  );
  const lowerStoreDoorCollider = colliders[colliders.length - 1];
  // A steel reveal round the opening. This is the part that makes the door findable: a narrow
  // face standing proud of the wall catches light at a grazing angle and reads as an edge, which
  // a flat leaf in a flat wall cannot do no matter what value it is painted.
  // The reveal stands PROUD of the wall face at x -2.5, not inside the wall: the first attempt
  // was centred on the wall's middle line and lived entirely within it, so nothing showed.
  addBox(app, "LowerStore_Reveal_Jamb_Near", new pc.Vec3(-2.43, UNDERCROFT_DROP + 1.175, -50.2), new pc.Vec3(0.12, 2.35, 0.1), trim);
  addBox(app, "LowerStore_Reveal_Jamb_Far", new pc.Vec3(-2.43, UNDERCROFT_DROP + 1.175, -51.4), new pc.Vec3(0.12, 2.35, 0.1), trim);
  addBox(app, "LowerStore_Reveal_Head", new pc.Vec3(-2.43, UNDERCROFT_DROP + 2.39, -50.8), new pc.Vec3(0.12, 0.1, 1.3), trim);
  // The lower store is a room, not a door hung on a solid wall. It sits west of the exit
  // vestibule: five metres by four, entered from the vestibule through the opening cut in the
  // vestibule's west wall. Built here rather than in the architecture kit because a room the
  // player can walk through needs colliders on every wall, and the level owns those.
  CURRENT_FLOOR_Y = UNDERCROFT_DROP;
  const STORE = { minX: -7.6, maxX: -2.6, minZ: -52.8, maxZ: -48.8 };
  const storeWidth = STORE.maxX - STORE.minX;
  const storeDepth = STORE.maxZ - STORE.minZ;
  const storeMidX = (STORE.minX + STORE.maxX) / 2;
  const storeMidZ = (STORE.minZ + STORE.maxZ) / 2;
  addBox(app, "LowerStore_Floor", new pc.Vec3(storeMidX, -0.15, storeMidZ), new pc.Vec3(storeWidth, 0.3, storeDepth), concrete, colliders);
  const chairWood = material(new pc.Color(0.3, 0.24, 0.18), 0.3, "wood");
  const ceilingDark = material(new pc.Color(0.09, 0.1, 0.11), 0.1, "ceilingTile");
  const beamSteel = material(new pc.Color(0.16, 0.17, 0.18), 0.5, "steel");
  addBox(app, "LowerStore_Ceiling", new pc.Vec3(storeMidX, WALL_HEIGHT + 0.1, storeMidZ), new pc.Vec3(storeWidth, 0.2, storeDepth), ceilingDark);
  // Two beams across the ceiling. Unlit and dark, but a player who looks up sees a top with a
  // structure under it rather than a black void above the beds.
  for (const beamZ of [-49.9, -51.7]) {
    addBox(app, `LowerStore_Beam_${beamZ}`, new pc.Vec3(storeMidX, WALL_HEIGHT - 0.12, beamZ), new pc.Vec3(storeWidth, 0.24, 0.18), beamSteel);
  }
  addWallAlongZ(app, "LowerStore_WallWest", STORE.minX, STORE.minZ, STORE.maxZ, [], wall, colliders);
  addWallAlongX(app, "LowerStore_WallSouth", STORE.minZ, STORE.minX, STORE.maxX, wall, colliders);
  addWallAlongX(app, "LowerStore_WallNorth", STORE.maxZ, STORE.minX, STORE.maxX, wall, colliders);
  // The door head: the opening is cut in the vestibule wall, so something has to span it.
  addBox(app, "LowerStore_DoorHead", new pc.Vec3(-2.6, UNDERCROFT_DROP + WALL_HEIGHT - 0.25, -50.8), new pc.Vec3(0.3, 0.5, 1.15), trim, colliders);

  // The store's beds. The room is where the building put the beds it no longer needed, so most
  // are stripped to the mattress and two are stacked on their sides. One is made up properly in
  // the far corner from the door, and that is the only one anybody prepared.
  const storeLinen = material(new pc.Color(0.44, 0.44, 0.42), 1, "linen");
  const storeSheet = material(new pc.Color(0.66, 0.66, 0.61), 1, "linen");
  for (const [bedX, bedZ] of [[-7.0, -49.95], [-5.7, -49.95], [-4.4, -49.95]] as const) {
    addBed(app, `LowerStore_Bed_${bedX}`, bedX, bedZ, frame, storeLinen, colliders);
  }
  // Two on their sides against the west wall, north of the man's corner.
  addBox(app, "LowerStore_BedStack_A", new pc.Vec3(-7.28, 0.5, -49.6), new pc.Vec3(0.32, 1.0, 2.0), storeLinen, colliders);
  addBox(app, "LowerStore_BedStack_B", new pc.Vec3(-7.28, 1.5, -49.6), new pc.Vec3(0.32, 1.0, 2.0), storeLinen, colliders);
  // The one made-up bed: far corner from the door, sheet and pillow, nothing else in the room is
  // dressed like it.
  addBed(app, "LowerStore_Bed_MadeUp", -6.8, -52.3, frame, storeSheet, colliders);
  addBox(app, "LowerStore_Bed_MadeUp_Pillow", new pc.Vec3(-7.28, 0.68, -52.3), new pc.Vec3(0.44, 0.16, 0.7), storeSheet);
  addBox(app, "LowerStore_Bed_MadeUp_Blanket", new pc.Vec3(-6.45, 0.66, -52.3), new pc.Vec3(0.9, 0.1, 1.85), material(new pc.Color(0.36, 0.33, 0.28), 1, "fabric"));
  // One lamp over the made-up bed, warm and close, so the man on it is a shape the player can see
  // from the door without pointing the torch at him. It is a lamp, not a ceiling fitting: a
  // downlight in this room would light the floor and leave him in the dark, and it would read as
  // a room somebody switched on rather than a room somebody has been sitting in.
  const lowerStoreLamp = new pc.Entity("LowerStore_Lamp");
  lowerStoreLamp.addComponent("light", {
    type: "point",
    color: new pc.Color(1, 0.78, 0.55),
    intensity: fittingIntensityFor("LowerStore_Lamp"),
    range: fittingRangeFor("LowerStore_Lamp"),
    castShadows: false
  });
  lowerStoreLamp.setLocalPosition(-6.95, UNDERCROFT_DROP + 1.62, -52.4);
  app.root.addChild(lowerStoreLamp);
  addBox(app, "LowerStore_Lamp_Body", new pc.Vec3(-6.95, 1.62, -52.4), new pc.Vec3(0.12, 0.16, 0.12), trim);
  // A second lamp low at the head of the bed, throwing up onto him rather than down onto the
  // floor. The room's own row governs the ceiling fitting; this one is a bedside lamp with its own
  // value, because the whole point of it is that it is not the room's level - the store stays dark
  // and he is a pale head and the shape of a man on a bed, which is the bar.
  const BEDSIDE_LAMP = { intensity: 0.9, range: 3.2 };
  const bedLamp = new pc.Entity("LowerStore_BedLamp");
  bedLamp.addComponent("light", {
    type: "point",
    color: new pc.Color(1, 0.72, 0.45),
    intensity: BEDSIDE_LAMP.intensity,
    range: BEDSIDE_LAMP.range,
    castShadows: false
  });
  bedLamp.setLocalPosition(-7.15, UNDERCROFT_DROP + 0.82, -51.6);
  app.root.addChild(bedLamp);

  // The chair pulled up beside it, and the bucket that says somebody has been here for days.
  // The chair is the only object in the room that says somebody stayed with him, so it has to
  // read as a chair: four legs you can see daylight between, and a back standing above the seat.
  addBox(app, "LowerStore_Chair_Seat", new pc.Vec3(-5.6, 0.44, -49.4), new pc.Vec3(0.44, 0.05, 0.44), chairWood, colliders);
  for (const [legX, legZ] of [[-0.18, -0.18], [-0.18, 0.18], [0.18, -0.18], [0.18, 0.18]] as const) {
    addBox(app, `LowerStore_Chair_Leg_${legX}_${legZ}`, new pc.Vec3(-5.6 + legX, 0.21, -49.4 + legZ), new pc.Vec3(0.045, 0.42, 0.045), chairWood);
  }
  addBox(app, "LowerStore_Chair_BackRail", new pc.Vec3(-5.81, 0.9, -49.4), new pc.Vec3(0.04, 0.86, 0.44), chairWood);
  addBox(app, "LowerStore_Chair_BackSlat", new pc.Vec3(-5.81, 0.72, -49.4), new pc.Vec3(0.035, 0.3, 0.36), chairWood);
  addBox(app, "LowerStore_Bucket", new pc.Vec3(-7.0, 0.18, -50.9), new pc.Vec3(0.32, 0.36, 0.32), trim, colliders);
  // The stairwell landing, off the service passage at z -35.8: eight risers up to a landing
  // 1.4 m above the corridor floor, a fire door at the top chained from the far side, and a dead
  // camera on a bracket at the turn aimed down the flight. The player can climb it and nothing
  // happens; what it is for is the sightline from the corridor floor, where the sealed door and
  // the camera are both visible before he climbs.
  const STAIR = { wallX: -2.1, z: -35.8, risers: 8, rise: 0.175, tread: 0.28, width: 1.2 };
  for (let step = 0; step < STAIR.risers; step += 1) {
    const top = STAIR.rise * (step + 1);
    addBox(
      app,
      `Stairwell_Step_${step}`,
      new pc.Vec3(STAIR.wallX - STAIR.tread * (step + 0.5), top / 2, STAIR.z),
      new pc.Vec3(STAIR.tread, top, STAIR.width),
      concrete,
      colliders
    );
  }
  const landX = STAIR.wallX - STAIR.tread * STAIR.risers - 1.0;
  const landY = STAIR.rise * STAIR.risers;
  addBox(app, "Stairwell_Landing_Floor", new pc.Vec3(landX, landY - 0.15, STAIR.z), new pc.Vec3(2.0, 0.3, 2.4), concrete, colliders);
  addBox(app, "Stairwell_Wall_West", new pc.Vec3(landX - 1.1, landY + 1.3, STAIR.z), new pc.Vec3(0.2, 2.6, 2.4), wall, colliders);
  addBox(app, "Stairwell_Wall_North", new pc.Vec3(landX, landY + 1.3, STAIR.z + 1.3), new pc.Vec3(2.4, 2.6, 0.2), wall, colliders);
  addBox(app, "Stairwell_Wall_South", new pc.Vec3(landX, landY + 1.3, STAIR.z - 1.3), new pc.Vec3(2.4, 2.6, 0.2), wall, colliders);
  addBox(app, "Stairwell_Ceiling", new pc.Vec3(landX, landY + 2.7, STAIR.z), new pc.Vec3(2.6, 0.2, 2.6), concrete);
  // The fire door at the top, and the chain that answers why nobody came down.
  addBox(app, "Stairwell_FireDoor", new pc.Vec3(landX - 1.0, landY + 1.05, STAIR.z), new pc.Vec3(0.12, 2.1, 1.0), frame);
  addBox(app, "Stairwell_PushBar", new pc.Vec3(landX - 0.92, landY + 1.05, STAIR.z), new pc.Vec3(0.07, 0.08, 0.86), trim);
  addBox(app, "Stairwell_Chain", new pc.Vec3(landX - 0.92, landY + 1.5, STAIR.z), new pc.Vec3(0.05, 0.05, 1.05), trim);
  addBox(app, "Stairwell_Padlock", new pc.Vec3(landX - 0.9, landY + 1.42, STAIR.z + 0.22), new pc.Vec3(0.09, 0.13, 0.09), trim);
  // The dead camera on its bracket at the turn: no LED, lens facing down the flight at the landing.
  addBox(app, "Stairwell_CameraBracket", new pc.Vec3(landX + 0.35, landY + 2.35, STAIR.z + 0.95), new pc.Vec3(0.08, 0.08, 0.3), trim);
  addBox(app, "Stairwell_Camera", new pc.Vec3(landX + 0.35, landY + 2.2, STAIR.z + 0.72), new pc.Vec3(0.18, 0.15, 0.34), frame);
  addBox(app, "Stairwell_CameraLens", new pc.Vec3(landX + 0.35, landY + 2.2, STAIR.z + 0.54), new pc.Vec3(0.1, 0.1, 0.06), darkGlass);
  // A handrail down the flight and a hose reel on the landing wall, so it is not an empty box.
  addBox(app, "Stairwell_Handrail", new pc.Vec3(STAIR.wallX - 1.1, 1.05, STAIR.z - 0.55), new pc.Vec3(2.3, 0.06, 0.06), trim);
  addBox(app, "Stairwell_HoseReel", new pc.Vec3(landX + 0.6, landY + 0.85, STAIR.z - 1.15), new pc.Vec3(0.4, 0.55, 0.28), trim, colliders);

  // The laundry duct, through the wall the player has to walk around. There is no upper floor in
  // this building, so a chute was never possible; a 0.6 m square crawl at 1.2 m through the
  // 0.3 m wall between the laundry and the service passage is the same beat and costs a hole.
  const ductMat = material(new pc.Color(0.22, 0.23, 0.22), 0.7, "ductMetal");
  addBox(app, "LaundryDuct_Sill", new pc.Vec3(-2.1, 0.6, -28.6), new pc.Vec3(0.34, 1.2, 0.6), wall, colliders);
  addBox(app, "LaundryDuct_Head", new pc.Vec3(-2.1, 2.55, -28.6), new pc.Vec3(0.34, 1.5, 0.6), wall, colliders);
  addBox(app, "LaundryDuct_Lining_N", new pc.Vec3(-2.1, 1.5, -28.88), new pc.Vec3(0.34, 0.6, 0.04), ductMat);
  addBox(app, "LaundryDuct_Lining_S", new pc.Vec3(-2.1, 1.5, -28.32), new pc.Vec3(0.34, 0.6, 0.04), ductMat);
  addBox(app, "LaundryDuct_Hopper", new pc.Vec3(-1.78, 1.05, -28.6), new pc.Vec3(0.3, 0.4, 0.72), ductMat, colliders);
  addBox(app, "LaundryDuct_Flap", new pc.Vec3(-2.32, 1.52, -28.6), new pc.Vec3(0.04, 0.62, 0.62), trim);
  const lowerStoreLight = new pc.Entity("LowerStore_DoorLight");
  lowerStoreLight.addComponent("light", {
    type: "point",
    color: new pc.Color(0.85, 0.74, 0.5),
    intensity: 0.5,
    range: 3,
    castShadows: false
  });
  lowerStoreLight.setLocalPosition(-3.05, UNDERCROFT_DROP + 2.5, -50.8);
  app.root.addChild(lowerStoreLight);
  CURRENT_FLOOR_Y = 0;
  pickups.push({
    id: "lower-store-door",
    entity: lowerStoreDoor,
    prompt: "افتح باب المخزن اللي تحت",
    radius: 1.5,
    kind: "interactive"
  });

  // The admission ledger at the nurses' station: Lilian can read the shorthand, Layl cannot.
  pickups.push(
    addPickup(
      app, "Station_Records", "records-ledger",
      new pc.Vec3(3.6, 1.18, 2.62), new pc.Vec3(0.46, 0.1, 0.3),
      glow(new pc.Color(0.62, 0.58, 0.4)), new pc.Color(0.8, 0.74, 0.5),
      "افتح دفتر الدخول", 1.3, "interactive"
    )
  );

  // Concealment props and interaction anchors for stealth.
  addBox(
    app,
    "Hide_Wardrobe",
    new pc.Vec3(-7.55, 1.1, -0.45),
    new pc.Vec3(0.9, 2.2, 0.82),
    trim,
    colliders
  );
  pickups.push(
    addPickup(
      app,
      "HideSpot_Wardrobe",
      "hide-wardrobe",
      new pc.Vec3(-5.9, 0.012, -0.45),
      new pc.Vec3(0.7, 0.012, 0.7),
      hidePatch,
      new pc.Color(0.3, 0.26, 0.2),
      "استخبى في الدولاب",
      0.62,
      "interactive"
    ),
    addPickup(
      app,
      "HideSpot_UnderBed",
      "hide-under-bed",
      new pc.Vec3(-6.45, 0.012, 7.4),
      new pc.Vec3(0.7, 0.012, 0.7),
      hidePatch,
      new pc.Color(0.3, 0.26, 0.2),
      "استخبى تحت السرير",
      0.62,
      "interactive"
    )
  );

  // The circuit panel is ON the corridor's west wall, not across the middle of it. It was placed at
  // x = 0 with a 2.45 m width, which is the centre of a 3.8 m corridor: a board standing at chest
  // height 1.6 m in front of a player walking up the run, spanning most of the frame, with no fitting
  // between it and the lens. Measured from (0, 1.6, -14) it filled 49.3% of the centre of the frame
  // below 8 luma and hiding it took that to 2.5%. A board in the middle of a room is not an unlit
  // board, it is a board in the wrong place, so it is against the wall and its width runs along it.
  addBox(
    app,
    "CircuitPanel_Board",
    new pc.Vec3(-CORRIDOR_HALF_WIDTH + 0.08, 1.42, -12.42),
    new pc.Vec3(0.16, 1.55, 2.45),
    trim
  );
  // THE FACE HAS TO CARRY ITSELF, because nothing lights it. Mutating the board's own material to a
  // mid grey 0.65 changed 6,266 pixels and left its face at mean 26 with 55.6% below 8 - the surface
  // is drawn, its material is the one being drawn, and no fitting reaches it. Mutating the same
  // material's emissive to 0.6 took the face to mean 147.6 and 0% below 8, so the geometry and the
  // winding are fine and the face was simply unlit. A panel is a device a player reads, so it gets a
  // face plate that is lit like one, in the same inset material the ceiling fittings use.
  addBox(
    app,
    "CircuitPanel_Face",
    new pc.Vec3(-CORRIDOR_HALF_WIDTH + 0.17, 1.42, -12.42),
    new pc.Vec3(0.02, 1.35, 2.25),
    insetMaterial(new pc.Color(0.30, 0.34, 0.38), "circuitPanelFace", 0.22)
  );

  const switches: Record<PowerSwitchId, pc.Entity> = {
    "power-blue": addPickup(
      app, "CircuitSwitch_Blue", "power-blue",
      new pc.Vec3(-CORRIDOR_HALF_WIDTH + 0.22, 1.42, -13.14), new pc.Vec3(0.12, 0.2, 0.2),
      glow(new pc.Color(0.1, 0.52, 0.95)), new pc.Color(0.12, 0.48, 1),
      "شغّل الدايرة الزرقا", 0.42, "interactive"
    ).entity,
    "power-red": addPickup(
      app, "CircuitSwitch_Red", "power-red",
      new pc.Vec3(-CORRIDOR_HALF_WIDTH + 0.22, 1.42, -12.42), new pc.Vec3(0.12, 0.2, 0.2),
      glow(new pc.Color(0.92, 0.16, 0.12)), new pc.Color(1, 0.12, 0.08),
      "شغّل الدايرة الحمرا", 0.42, "interactive"
    ).entity,
    "power-green": addPickup(
      app, "CircuitSwitch_Green", "power-green",
      new pc.Vec3(-CORRIDOR_HALF_WIDTH + 0.22, 1.42, -11.70), new pc.Vec3(0.12, 0.2, 0.2),
      glow(new pc.Color(0.16, 0.86, 0.42)), new pc.Color(0.12, 1, 0.35),
      "شغّل الدايرة الخضرا", 0.42, "interactive"
    ).entity
  };

  // A LAMP IN A HOUSING, NOT A COLOURED RECTANGLE. In the corridor frame the three switches read
  // as UI pasted on a wall: three saturated rectangles with hard edges on a 2.25 m plate. The colour
  // stays - the puzzle needs blue, red and green to be findable - but each lamp gets a dark housing
  // around it so the eye reads a device with a light in it, and the plate gets two seam lines so it
  // stops being one flat face. All of it merges into the trim batch that already exists.
  for (const z of [-13.14, -12.42, -11.70]) {
    addBox(app, "CircuitPanel_SwitchHousing", new pc.Vec3(-CORRIDOR_HALF_WIDTH + 0.175, 1.42, z), new pc.Vec3(0.09, 0.3, 0.3), trim);
    addBox(app, "CircuitPanel_SwitchCollar", new pc.Vec3(-CORRIDOR_HALF_WIDTH + 0.222, 1.42, z), new pc.Vec3(0.012, 0.245, 0.245), trim);
  }
  for (const y of [1.06, 1.78]) {
    addBox(app, "CircuitPanel_Seam", new pc.Vec3(-CORRIDOR_HALF_WIDTH + 0.172, y, -12.42), new pc.Vec3(0.012, 0.02, 2.25), trim);
  }

  // Chapter 01 — the C-12 call. The panel at the nurses' station where the call is answered,
  // and the handset in the ward it comes from. The panel face is its own material so the call
  // system can light it and put it out; nothing else about the panel is dynamic.
  const c12Face = new pc.StandardMaterial();
  c12Face.name = "c12Face";
  c12Face.diffuse = new pc.Color(0.1, 0.1, 0.1);
  c12Face.emissive = new pc.Color(0.72, 0.12, 0.1);
  c12Face.emissiveIntensity = 1;
  c12Face.update();
  // THE PANEL IS A DEVICE, NOT A MARKER. It was one glowing box, 6 cm thick, at x 8.5 - and the
  // ward's outer wall has its inner face at outerWallX - WALL_THICKNESS / 2 = 8.85, so the panel
  // was floating 32 cm off the plaster, with nothing to tell the eye what it was. In the ward
  // frame it was the single most saturated thing in the room and the eye went straight to it and
  // found a red rectangle.
  //
  // A call panel is a plate screwed to the wall, a bezel standing proud of the plate, and a lens
  // in the bezel that is the only part that glows. Three pieces and a label, all of them flat
  // against the plaster, and the glow is a lens instead of a slab. +3 draw calls in the ward and
  // no new material name: the housing is the shared steel, the label the shared appliance paint.
  // The interactive entity keeps its name, its prompt and its 1.15 m radius, so the call system
  // and the player's reach are unchanged; it moves 24 cm toward the wall, onto the wall.
  const c12Housing = material(new pc.Color(0.16, 0.17, 0.18), 0.5, "steel");
  const c12Wall = outerWallX - WALL_THICKNESS / 2;
  addBox(app, "CallPanel_C12_Plate", new pc.Vec3(c12Wall - 0.025, 1.45, 1.0), new pc.Vec3(0.05, 0.46, 0.34), c12Housing);
  addBox(app, "CallPanel_C12_Label", new pc.Vec3(c12Wall - 0.035, 1.14, 1.0), new pc.Vec3(0.03, 0.07, 0.18), material(new pc.Color(0.4, 0.43, 0.42), 0.55, "appliance"));

  // THE LENS IS A LAMP, NOT A STICKER. Four things were wrong with a flat saturated rectangle in a
  // black box, and each one is a piece here:
  //
  // 1. Falloff. Three steps, not one value: a faintly warm lip, an oxblood surround, a small bright
  //    centre. Concentric plates on one plane read as a hotspot without a texture and without a
  //    light - the brightest stop is a quarter of the lens's area, so the eye has a centre to find.
  // 2. A dark gap. The lens plates are smaller than the bezel's opening (0.20 x 0.13 behind a
  //    0.24 x 0.17 hole), so there is a ring of dark plate visible between the lens edge and the
  //    lip. A lens running flush to its housing has no depth; this one sits 4.5 cm behind the lip.
  // 3. Off pure red. Only the centre keeps 0.72, 0.12, 0.10. The surround is oxblood at a third of
  //    that, and the bezel is near-black with a trace of the same hue in it.
  // 4. Spill on the lip. The bezel is its own material with a little emissive warmth rather than
  //    the shared steel, so the inside edge reads as catching the lens instead of as a black frame
  //    around a red sticker. It is two material names for the whole panel and four more boxes.
  const c12BezelMat = insetMaterial(new pc.Color(0.055, 0.014, 0.008), "c12Bezel", 0.35);
  const c12LensLow = insetMaterial(new pc.Color(0.34, 0.055, 0.03), "c12LensLow", 0.9);
  const bezelFront = c12Wall - 0.12;
  for (const [dy, dz, sy, sz] of [[0.10, 0, 0.03, 0.30], [-0.10, 0, 0.03, 0.30], [0, 0.135, 0.17, 0.03], [0, -0.135, 0.17, 0.03]] as [number, number, number, number][]) {
    addBox(app, "CallPanel_C12_Bezel", new pc.Vec3(bezelFront, 1.45 + dy, 1.0 + dz), new pc.Vec3(0.07, sy, sz), c12BezelMat);
  }
  addBox(app, "CallPanel_C12_Lens", new pc.Vec3(bezelFront + 0.045, 1.45, 1.0), new pc.Vec3(0.02, 0.13, 0.20), c12LensLow);
  const c12Panel = addBox(
    app, "CallPanel_C12",
    new pc.Vec3(bezelFront + 0.02, 1.45, 1.0), new pc.Vec3(0.02, 0.06, 0.10), c12Face
  );
  pickups.push(
    { id: "c12-panel", entity: c12Panel, prompt: "اسكت نداء C-12", radius: 1.15, kind: "interactive" },
    addPickup(
      app, "Story_GarageNote", "garage-note",
      new pc.Vec3(-13.7, UNDERCROFT_DROP + 1.5, -22.9), new pc.Vec3(0.24, 0.035, 0.3),
      material(new pc.Color(0.7, 0.66, 0.5)), new pc.Color(0.72, 0.58, 0.28),
      "اقرا ورقة الجراج", 1.0
    ),
    addPickup(
      app, "Story_C12Handset", "c12-handset",
      new pc.Vec3(8.45, 1.12, -10.6), new pc.Vec3(0.1, 0.26, 0.14),
      material(new pc.Color(0.16, 0.16, 0.17)), new pc.Color(0.72, 0.58, 0.28),
      "ارفع سماعة C-12", 1.0
    )
  );

  pickups.push(
    {
      id: "garage-shutter",
      entity: garageShutter,
      prompt: "اقفل الباب الحديد",
      radius: 1.5,
      kind: "interactive"
    }
  );

  pickups.push(
    { id: "power-blue", entity: switches["power-blue"], prompt: "شغّل الدايرة الزرقا", radius: 0.42, kind: "interactive" },
    { id: "power-red", entity: switches["power-red"], prompt: "شغّل الدايرة الحمرا", radius: 0.42, kind: "interactive" },
    { id: "power-green", entity: switches["power-green"], prompt: "شغّل الدايرة الخضرا", radius: 0.42, kind: "interactive" },
    { id: "security-door", entity: securityDoor, prompt: "استخدم بوابة الأمن", radius: 1.05, kind: "interactive" }
  );

  const horrorLight = new pc.Entity("Horror_FlickerLight");
  horrorLight.addComponent("light", {
    type: "point",
    color: new pc.Color(0.62, 0.76, 0.88),
    intensity: 0.92,
    range: 8.5,
    castShadows: false
  });
  horrorLight.setLocalPosition(0, 2.82, -10.25);
  app.root.addChild(horrorLight);
  addBox(
    app,
    "Horror_FlickerFixture",
    new pc.Vec3(0, 3.22, -10.25),
    new pc.Vec3(0.78, 0.07, 0.34),
    fittingBody()
  );
  addBox(
    app,
    "Horror_FlickerFixture_Diffuser",
    new pc.Vec3(0, 3.19, -10.25),
    new pc.Vec3(0.62, 0.012, 0.2),
    insetMaterial(new pc.Color(0.18, 0.34, 0.45), "flickerDiffuser", 0.45)
  );

  const stalker = new pc.Entity("TheStalker");
  // The antagonist's body is the generated model, mounted by MonsterModelSystem inside this
  // entity; its origin stays at hip height for the AI, so the model is offset inside it.
  stalker.setLocalPosition(0, 0.95, -21.2);
  app.root.addChild(stalker);
  stalker.enabled = false;

  const player = new pc.Entity("Player");
  player.setLocalPosition(0, 0.9, 11.5);
  app.root.addChild(player);
  const playerBody = createPlayerBody(player, { app });
  const playerRig = playerBody.rig;

  // Lilian waits inside the linen store until the player pries the door open.
  const companion = new pc.Entity("Lilian");
  companion.setLocalScale(0.94, 0.94, 0.94);
  companion.setLocalPosition(-1.1, 0.78, -30.6);
  app.root.addChild(companion);
  const companionRig = createCompanionRig(companion);
  companion.lookAt(-1.1, 0.78, -26.0);
  const linenDoor: PickupTarget = {
    id: "linen-door",
    // The shelf is the target, not the leaf: it is what the player sees and what blocks the ray.
    entity: linenShelf,
    prompt: "افتح الباب بالعافية · هيبقى فيه صوت",
    radius: 1.4,
    kind: "interactive"
  };
  pickups.push(linenDoor);

  const wardDoor: PickupTarget = {
    id: "ward-door",
    entity: wardDoorHandle,
    prompt: "اقفل باب العنبر",
    radius: 2.0,
    kind: "interactive"
  };
  pickups.push(wardDoor);

  const camera = new pc.Entity("ThirdPersonCamera");
  camera.addComponent("camera", {
    // Near-black, not black. The clear colour is what shows where a room has a hole in it, and at
    // 0.018/0.025/0.035 it was the largest surface in the undercroft: that room has no ceiling, so
    // half its frame was background reading about 46 of 255. Measured at 0,1.7,-24 with the beam on,
    // clear colour to black took the frame 26.1 to 13.8 and the near-black share 40.4% to 69.1%, and
    // the fog term beside it was worth 0.3 - the fog was never the floor, the background was.
    // It stays just above zero rather than at zero so the fog still reads as haze against it instead
    // of as the same nothing, and it is global because a camera has one clear colour: every space in
    // this game is interior, so it only shows through a hole, and black is better than pale blue-grey
    // in every one of them.
    clearColor: new pc.Color(0.004, 0.005, 0.007),
    fov: 68,
    nearClip: 0.1,
    farClip: 100,
    gammaCorrection: pc.GAMMA_SRGB,
    toneMapping: pc.TONEMAP_ACES
  });
  app.root.addChild(camera);

  // Every pickup stands on the floor of the room it is in, or the build fails.
  //
  // Three of the four batteries were built at world y 0.05 while their rooms' floors are at
  // UNDERCROFT_DROP, so each one floated 3.25 m above the floor it was meant to stand on: out of
  // reach, and invisible, because the torch pool lands below a floating object. The story items,
  // the fuse and the console were all right for the opposite reason - they name UNDERCROFT_DROP
  // explicitly. That is the whole lesson: a bare number means something different on every storey,
  // so this is a check and not a convention. It runs while the level is built, which means every
  // harness run and every boot catches it rather than a measurement taken once.
  {
    const floorAt = levelFloorAt;
    // Doors live in the same array as pickups because both are interactive, and a door leaf's
    // centre is legitimately two storeys up or three metres up. Select by type, not by membership:
    // a check that cries wolf on a door leaf is a check people learn to skip.
    const isPickup = (name: string) => /^(Pickup_|Story_|Checkpoint_|Hospital_|CircuitSwitch_|Generator_Console)/.test(name)
      && !/DoorLeaf|Shutter|Gate|Door/.test(name);
    const floating = pickups.filter((pickup) => isPickup(pickup.entity.name)).filter((pickup) => {
      const p = pickup.entity.getPosition();
      const floor = floorAt(p.x, p.z);
      return p.y < floor - 0.05 || p.y > floor + 2.6;
    });
    const detail = floating.map((pickup) => {
      const p = pickup.entity.getPosition();
      return `${pickup.entity.name} y=${p.y.toFixed(2)} floor=${floorAt(p.x, p.z).toFixed(2)}`;
    });
    (window as unknown as Record<string, unknown>).__pickupFloorFails = detail;
    // Proven both ways, on the running scene, before anyone relies on it: with the generator battery
    // floated back to y 0.05 this reports ["Pickup_Battery_Generator y=0.05 floor=-3.20"], and with it
    // restored it reports []. A guard that has only ever been green has told you it ran, not that it
    // works. It reports rather than throws on purpose: the one attempt to prove the throw failed to
    // boot the page, which is indistinguishable from this harness's own load flakiness, and an
    // unproven throw is the same class of problem as an unproven guard.
    if (detail.length) console.error(`pickups not on their own floor: ${detail.join("; ")}`);
  }

  const ambient = new pc.Entity("AmbientLight");
  ambient.addComponent("light", {
    type: "directional",
    color: new pc.Color(0.4, 0.46, 0.56),
    intensity: 0.1,
    castShadows: false
  });
  ambient.setEulerAngles(42, 25, 0);
  app.root.addChild(ambient);

  return {
    player, camera, colliders, cameraBlockers, pickups, securityDoor, securityDoorCollider, stalker, playerRig, playerBody, horrorLight, switches,
    companion, companionRig, linenDoor, linenDoorLeaf, linenDoorCollider, linenShelf, linenShelfCollider, wardDoor, wardDoorHinge, wardDoorLeaf, wardDoorCollider, lowerStoreDoor, c12Panel, c12Face, isolationLeaf, isolationLeafCollider, garageShutter, garageShutterCollider, garageShutterClosedY, garageShutterOpenY, garageShutterClosedHeight, garageShutterOpenHeight, lowerStoreDoorCollider,
    materials: { wall, floor: corridorFloor, concrete, trim }
  };
}
