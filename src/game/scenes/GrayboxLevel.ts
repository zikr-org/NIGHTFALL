import * as pc from "playcanvas";
import { BoxCollider, boxCollider } from "../systems/Collision";
import { createProceduralCharacter, type ProceduralCharacterRig } from "../systems/CharacterRigSystem";
import type { PickupId, PickupTarget } from "../systems/InteractionSystem";
import type { PowerSwitchId } from "../systems/SecurityPuzzleSystem";

export interface GrayboxScene {
  player: pc.Entity;
  camera: pc.Entity;
  colliders: BoxCollider[];
  pickups: PickupTarget[];
  securityDoor: pc.Entity;
  securityDoorCollider: BoxCollider;
  stalker: pc.Entity;
  playerRig: ProceduralCharacterRig;
  horrorLight: pc.Entity;
  switches: Record<PowerSwitchId, pc.Entity>;
  /** Shared surface materials, upgraded to textured PBR after the textures load. */
  materials: { wall: pc.StandardMaterial; floor: pc.StandardMaterial; concrete: pc.StandardMaterial; trim: pc.StandardMaterial };
}

const WALL_THICKNESS = 0.3;
const WALL_HEIGHT = 3.4;
const DOOR_HEIGHT = 2.4;
const DOOR_WIDTH = 1.8;
const CORRIDOR_HALF_WIDTH = 1.9;
const ROOM_END = 15;
const WARD_CENTERS = [-10, 0, 10];

interface Doorway {
  center: number;
  width: number;
}

function material(color: pc.Color, roughness = 1): pc.StandardMaterial {
  const mat = new pc.StandardMaterial();
  mat.diffuse = color;
  mat.gloss = 1 - roughness;
  mat.update();
  return mat;
}

function glow(color: pc.Color): pc.StandardMaterial {
  const mat = new pc.StandardMaterial();
  mat.diffuse = new pc.Color(0.02, 0.02, 0.02);
  mat.emissive = color;
  mat.update();
  return mat;
}

function addBox(
  app: pc.Application,
  name: string,
  position: pc.Vec3,
  scale: pc.Vec3,
  mat: pc.StandardMaterial,
  colliders?: BoxCollider[]
): pc.Entity {
  const entity = new pc.Entity(name);
  entity.addComponent("render", { type: "box", material: mat });
  entity.setLocalPosition(position);
  entity.setLocalScale(scale);
  app.root.addChild(entity);
  if (colliders) colliders.push(boxCollider(position, scale));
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
  colliders: BoxCollider[]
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
      new pc.Vec3(x, WALL_HEIGHT / 2, (start + end) / 2),
      new pc.Vec3(WALL_THICKNESS, WALL_HEIGHT, length),
      mat,
      colliders
    );
  }

  const lintel = WALL_HEIGHT - DOOR_HEIGHT;
  for (const door of doorways) {
    if (lintel < 0.05) continue;
    addBox(
      app,
      `${name}_lintel_${door.center}`,
      new pc.Vec3(x, DOOR_HEIGHT + lintel / 2, door.center),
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
  colliders: BoxCollider[]
): void {
  addBox(
    app,
    name,
    new pc.Vec3((from + to) / 2, WALL_HEIGHT / 2, z),
    new pc.Vec3(to - from, WALL_HEIGHT, WALL_THICKNESS),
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
  colliders: BoxCollider[]
): void {
  addBox(app, `${name}_frame`, new pc.Vec3(x, 0.25, z), new pc.Vec3(1, 0.5, 2.1), frame, colliders);
  addBox(app, `${name}_linen`, new pc.Vec3(x, 0.57, z), new pc.Vec3(0.94, 0.14, 1.95), linen);
}

function addCeilingLight(
  app: pc.Application,
  name: string,
  x: number,
  z: number,
  panel: pc.StandardMaterial
): void {
  addBox(app, `${name}_panel`, new pc.Vec3(x, WALL_HEIGHT - 0.05, z), new pc.Vec3(0.9, 0.05, 0.25), panel);

  const light = new pc.Entity(name);
  light.addComponent("light", {
    type: "point",
    color: new pc.Color(0.82, 0.9, 1),
    intensity: 1.1,
    range: 13,
    castShadows: false
  });
  light.setLocalPosition(x, WALL_HEIGHT - 0.4, z);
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
  shape: "box" | "key" = "box"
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
    intensity: 0.45,
    range: 2.6,
    castShadows: false
  });
  app.root.addChild(entity);
  return { id, entity, prompt, radius, kind };
}

export function createGrayboxLevel(app: pc.Application): GrayboxScene {
  const colliders: BoxCollider[] = [];

  const concrete = material(new pc.Color(0.16, 0.18, 0.19));
  const corridorFloor = material(new pc.Color(0.21, 0.22, 0.23));
  const wall = material(new pc.Color(0.34, 0.36, 0.34));
  const trim = material(new pc.Color(0.15, 0.19, 0.19));
  const frame = material(new pc.Color(0.28, 0.31, 0.33), 0.6);
  const linen = material(new pc.Color(0.52, 0.52, 0.48));
  const desk = material(new pc.Color(0.21, 0.25, 0.26), 0.72);
  const sign = glow(new pc.Color(0.18, 0.62, 0.42));
  const ceilingPanel = glow(new pc.Color(0.72, 0.8, 0.9));

  const corridorWallX = CORRIDOR_HALF_WIDTH + WALL_THICKNESS / 2;
  const outerWallX = corridorWallX + 6.8 + WALL_THICKNESS / 2;

  // Floor and corridor inlay.
  addBox(app, "Floor_Main", new pc.Vec3(0, -0.15, 0), new pc.Vec3(outerWallX * 2 + 0.3, 0.3, ROOM_END * 2 + 0.3), concrete);
  addBox(app, "Floor_Corridor", new pc.Vec3(0, 0.005, 0), new pc.Vec3(CORRIDOR_HALF_WIDTH * 2, 0.02, ROOM_END * 2), corridorFloor);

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

  // Narrow service passage beyond the gate, kept dark for the first enemy reveal.
  addBox(app, "ServicePassage_Floor", new pc.Vec3(0, -0.15, -19.1), new pc.Vec3(4.2, 0.3, 8.2), concrete);
  addWallAlongZ(app, "ServicePassage_Left", -2.1, -23.2, -15.3, [], wall, colliders);
  addWallAlongZ(app, "ServicePassage_Right", 2.1, -23.2, -15.3, [], wall, colliders);
  // The former end wall is now an open, lintelled threshold into the undercroft.
  addWallAlongX(app, "ServicePassage_End_Left", -23.2, -2.1, -0.98, wall, colliders);
  addWallAlongX(app, "ServicePassage_End_Right", -23.2, 0.98, 2.1, wall, colliders);
  addBox(app, "ServicePassage_End_Lintel", new pc.Vec3(0, 3.0, -23.2), new pc.Vec3(1.96, 0.8, WALL_THICKNESS), wall, colliders);

  // Undercroft access corridor and generator chamber — the second playable area.
  addBox(app, "Undercroft_Corridor_Floor", new pc.Vec3(0, -0.15, -30.55), new pc.Vec3(4.2, 0.3, 14.7), concrete);
  addWallAlongZ(app, "Undercroft_Corridor_Left", -2.1, -37.9, -23.2, [], wall, colliders);
  addWallAlongZ(app, "Undercroft_Corridor_Right", 2.1, -37.9, -23.2, [], wall, colliders);
  addBox(app, "Generator_Room_Floor", new pc.Vec3(0, -0.15, -43.25), new pc.Vec3(10.2, 0.3, 11.0), concrete);
  addWallAlongZ(app, "Generator_Room_Left", -5.1, -48.8, -37.7, [], wall, colliders);
  addWallAlongZ(app, "Generator_Room_Right", 5.1, -48.8, -37.7, [], wall, colliders);
  addWallAlongX(app, "Generator_Room_End", -48.8, -5.1, 5.1, wall, colliders);

  const generatorMetal = material(new pc.Color(0.12, 0.15, 0.17), 0.55);
  const generatorAccent = glow(new pc.Color(0.12, 0.5, 0.34));
  for (const x of [-3.25, 3.25]) {
    addBox(app, `Generator_Cabinet_${x}`, new pc.Vec3(x, 1.05, -43.0), new pc.Vec3(1.25, 2.1, 2.2), generatorMetal, colliders);
    addBox(app, `Generator_Status_${x}`, new pc.Vec3(x, 1.55, -41.86), new pc.Vec3(0.62, 0.18, 0.05), generatorAccent);
  }
  addBox(app, "Generator_Control_Desk", new pc.Vec3(0, 0.65, -38.65), new pc.Vec3(2.2, 1.3, 0.75), desk, colliders);
  addBox(app, "Undercroft_CableTray", new pc.Vec3(0, 3.05, -31), new pc.Vec3(0.24, 0.18, 12.5), trim);
  addBox(app, "Undercroft_WarningStripe_Left", new pc.Vec3(-1.84, 0.025, -31), new pc.Vec3(0.08, 0.025, 12.2), glow(new pc.Color(0.82, 0.48, 0.12)));
  addBox(app, "Undercroft_WarningStripe_Right", new pc.Vec3(1.84, 0.025, -31), new pc.Vec3(0.08, 0.025, 12.2), glow(new pc.Color(0.82, 0.48, 0.12)));
  addCeilingLight(app, "Undercroft_Light_One", 0, -27, ceilingPanel);
  addCeilingLight(app, "Undercroft_Light_Two", 0, -34, ceilingPanel);
  addCeilingLight(app, "Generator_Room_Light", 0, -43, ceilingPanel);

  const securityDoor = addBox(
    app,
    "SecurityGate_DoorLeaf",
    new pc.Vec3(0, 1.2, backWallZ + 0.18),
    new pc.Vec3(1.85, 2.4, 0.22),
    material(new pc.Color(0.12, 0.16, 0.18), 0.45),
    colliders
  );
  const securityDoorCollider = colliders[colliders.length - 1];

  // Ward dividers.
  for (const z of [-5, 5]) {
    addWallAlongX(app, `Wall_DividerLeft_${z}`, z, -outerWallX, -corridorWallX, wall, colliders);
    addWallAlongX(app, `Wall_DividerRight_${z}`, z, corridorWallX, outerWallX, wall, colliders);
  }

  // Wards: two beds against the outer wall of each one.
  for (const center of WARD_CENTERS) {
    addBed(app, `Bed_LeftBack_${center}`, -outerWallX + 0.9, center - 2.6, frame, linen, colliders);
    addBed(app, `Bed_LeftFront_${center}`, -outerWallX + 0.9, center + 2.6, frame, linen, colliders);
    addBed(app, `Bed_RightBack_${center}`, outerWallX - 0.9, center - 2.6, frame, linen, colliders);
    addBed(app, `Bed_RightFront_${center}`, outerWallX - 0.9, center + 2.6, frame, linen, colliders);
  }

  // Nurses' station in the right middle ward.
  addBox(app, "Station_Desk", new pc.Vec3(5.2, 0.55, 0), new pc.Vec3(2.6, 1.1, 1), desk, colliders);
  addBox(app, "Station_Counter", new pc.Vec3(5.2, 0.9, 1.9), new pc.Vec3(2.6, 1.8, 0.45), desk, colliders);
  addBox(app, "Station_Cabinet", new pc.Vec3(3.6, 1.1, 2.9), new pc.Vec3(1.2, 2.2, 0.5), trim, colliders);

  // Corridor clutter: a gurney to walk around and a supply trolley.
  addBox(app, "Gurney", new pc.Vec3(-0.85, 0.4, 6.5), new pc.Vec3(0.95, 0.8, 1.9), frame, colliders);
  addBox(app, "Trolley", new pc.Vec3(0.9, 0.45, -6.2), new pc.Vec3(0.7, 0.9, 0.7), trim, colliders);

  // Sprint 08: hospital visual pass — wall rails, conduits, bed details and workstation clutter.
  const rail = material(new pc.Color(0.24, 0.29, 0.31), 0.45);
  const porcelain = material(new pc.Color(0.62, 0.65, 0.62), 0.38);
  const monitor = glow(new pc.Color(0.04, 0.16, 0.19));
  addBox(app, "Corridor_Handrail_Left", new pc.Vec3(-corridorWallX + 0.2, 0.92, 0), new pc.Vec3(0.12, 0.1, 28), rail);
  addBox(app, "Corridor_Handrail_Right", new pc.Vec3(corridorWallX - 0.2, 0.92, 0), new pc.Vec3(0.12, 0.1, 28), rail);
  addBox(app, "Corridor_Ceiling_Conduit", new pc.Vec3(-1.35, 3.08, 0), new pc.Vec3(0.1, 0.1, 29), rail);
  addBox(app, "Nurse_Monitor", new pc.Vec3(5.2, 1.72, 0.15), new pc.Vec3(0.72, 0.52, 0.12), monitor);
  addBox(app, "Nurse_Keyboard", new pc.Vec3(5.2, 1.17, 0.32), new pc.Vec3(0.52, 0.04, 0.25), porcelain);
  addBox(app, "Nurse_Stool_Seat", new pc.Vec3(4.95, 0.52, 1.25), new pc.Vec3(0.62, 0.12, 0.62), rail, colliders);
  addBox(app, "Ward_Curtain_Rail", new pc.Vec3(-5.2, 2.65, 0.15), new pc.Vec3(0.08, 0.08, 3.8), rail);
  addBox(app, "Ward_Curtain_Left", new pc.Vec3(-5.2, 1.55, 1.45), new pc.Vec3(0.07, 2.15, 1.1), material(new pc.Color(0.24, 0.32, 0.34), 0.95));
  addBox(app, "Ward_Curtain_Right", new pc.Vec3(-5.2, 1.55, -1.15), new pc.Vec3(0.07, 2.15, 1.1), material(new pc.Color(0.2, 0.28, 0.3), 0.95));
  for (const z of [-10, 0, 10]) {
    addBox(app, `Wall_Pipe_Vertical_${z}`, new pc.Vec3(-corridorWallX - 0.06, 1.6, z + 2.0), new pc.Vec3(0.11, 3.0, 0.11), rail);
    addBox(app, `Wall_Utility_Panel_${z}`, new pc.Vec3(corridorWallX - 0.04, 1.48, z - 2.0), new pc.Vec3(0.08, 0.62, 0.48), porcelain);
  }

  // Signage above each doorway and lights down the corridor.
  for (const center of WARD_CENTERS) {
    addBox(app, `Sign_Left_${center}`, new pc.Vec3(-CORRIDOR_HALF_WIDTH + 0.03, 2.62, center), new pc.Vec3(0.06, 0.22, 0.8), sign);
  }
  for (const center of [-10, 0]) {
    addBox(app, `Sign_Right_${center}`, new pc.Vec3(CORRIDOR_HALF_WIDTH - 0.03, 2.62, center), new pc.Vec3(0.06, 0.22, 0.8), sign);
  }
  for (const z of [-9, 0, 9]) {
    addCeilingLight(app, `CeilingLight_${z}`, 0, z, ceilingPanel);
  }

  // Wards carry a fixture each; the two middle ones are actually lit.
  for (const center of WARD_CENTERS) {
    if (center === 0) {
      addCeilingLight(app, "WardLight_Left", -5.5, 0, ceilingPanel);
      addCeilingLight(app, "WardLight_Right", 5.5, 0, ceilingPanel);
      continue;
    }
    addBox(app, `WardPanel_Left_${center}`, new pc.Vec3(-5.5, WALL_HEIGHT - 0.05, center), new pc.Vec3(1.2, 0.05, 0.3), ceilingPanel);
    addBox(app, `WardPanel_Right_${center}`, new pc.Vec3(5.5, WALL_HEIGHT - 0.05, center), new pc.Vec3(1.2, 0.05, 0.3), ceilingPanel);
  }

  const pickups: PickupTarget[] = [
    addPickup(
      app,
      "Pickup_Flashlight",
      "flashlight",
      new pc.Vec3(0.65, 0.48, 9.1),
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
      glow(new pc.Color(0.95, 0.78, 0.3)),
      new pc.Color(1, 0.78, 0.28),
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
      new pc.Vec3(-3.6, 0.62, -41.15), new pc.Vec3(0.34, 0.12, 0.16),
      glow(new pc.Color(0.8, 0.64, 0.22)), new pc.Color(1, 0.68, 0.18),
      "خد فيوز المحطة", 1.25
    ),
    addPickup(
      app, "Generator_Console", "generator-console",
      new pc.Vec3(0.25, 1.35, -38.6), new pc.Vec3(0.18, 0.4, 0.12),
      glow(new pc.Color(0.15, 0.78, 0.42)), new pc.Color(0.1, 1, 0.42),
      "وصّل الكهربا لشبكة الطوارئ", 1.25, "interactive"
    ),
    addPickup(
      app, "Checkpoint_Undercroft", "checkpoint-undercroft",
      new pc.Vec3(3.65, 0.48, -45.25), new pc.Vec3(0.34, 0.45, 0.12),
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
      new pc.Vec3(4.65, 1.25, -41.55), new pc.Vec3(0.26, 0.035, 0.32),
      material(new pc.Color(0.7, 0.65, 0.48)), new pc.Color(0.72, 0.58, 0.28),
      "اقرا تقرير الحادثة", 1.0
    ),
    addPickup(
      app, "Story_NightShiftLog", "night-shift-log",
      new pc.Vec3(5.2, 1.84, 1.9), new pc.Vec3(0.24, 0.035, 0.3),
      material(new pc.Color(0.68, 0.64, 0.5)), new pc.Color(0.72, 0.58, 0.28),
      "اقرا سجل الوردية الليلية", 1.0
    )
  );

  // Optional manual checkpoints and the final undercroft emergency exit.
  pickups.push(
    addPickup(
      app, "Checkpoint_Start", "checkpoint-start",
      new pc.Vec3(0, 0.48, 4.8), new pc.Vec3(0.34, 0.45, 0.12),
      glow(new pc.Color(0.12, 0.72, 0.48)), new pc.Color(0.12, 1, 0.58),
      "احفظ — عنبر التمريض", 1.2, "interactive"
    ),
    addPickup(
      app, "Checkpoint_Security", "checkpoint-security",
      new pc.Vec3(0, 0.48, -10.1), new pc.Vec3(0.34, 0.45, 0.12),
      glow(new pc.Color(0.12, 0.72, 0.48)), new pc.Color(0.12, 1, 0.58),
      "احفظ — صالة الأمن", 1.2, "interactive"
    ),
    addPickup(
      app, "Checkpoint_Service", "checkpoint-service",
      new pc.Vec3(0.82, 0.48, -17.6), new pc.Vec3(0.34, 0.45, 0.12),
      glow(new pc.Color(0.12, 0.72, 0.48)), new pc.Color(0.12, 1, 0.58),
      "احفظ — ممر الخدمة", 1.2, "interactive"
    ),
    addPickup(
      app, "Hospital_ExitSwitch", "hospital-exit",
      new pc.Vec3(0, 0.5, -47.45), new pc.Vec3(0.28, 0.56, 0.12),
      glow(new pc.Color(0.82, 0.2, 0.12)), new pc.Color(1, 0.18, 0.08),
      "شغّل باب الطوارئ", 1.25, "interactive"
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
      new pc.Vec3(-6.42, 0.9, -0.45),
      new pc.Vec3(0.18, 0.18, 0.18),
      glow(new pc.Color(0.16, 0.58, 0.62)),
      new pc.Color(0.12, 0.65, 0.72),
      "استخبى في الدولاب",
      0.62,
      "interactive"
    ),
    addPickup(
      app,
      "HideSpot_UnderBed",
      "hide-under-bed",
      new pc.Vec3(-7.02, 0.28, 7.4),
      new pc.Vec3(0.18, 0.12, 0.18),
      glow(new pc.Color(0.16, 0.58, 0.62)),
      new pc.Color(0.12, 0.65, 0.72),
      "استخبى تحت السرير",
      0.62,
      "interactive"
    )
  );

  // Wall-mounted circuit panel in the corridor before the security gate.
  addBox(
    app,
    "CircuitPanel_Board",
    new pc.Vec3(0, 1.42, -12.42),
    new pc.Vec3(2.45, 1.55, 0.16),
    trim
  );

  const switches: Record<PowerSwitchId, pc.Entity> = {
    "power-blue": addPickup(
      app, "CircuitSwitch_Blue", "power-blue",
      new pc.Vec3(-0.72, 1.42, -12.3), new pc.Vec3(0.2, 0.2, 0.12),
      glow(new pc.Color(0.1, 0.52, 0.95)), new pc.Color(0.12, 0.48, 1),
      "شغّل الدايرة الزرقا", 0.42, "interactive"
    ).entity,
    "power-red": addPickup(
      app, "CircuitSwitch_Red", "power-red",
      new pc.Vec3(0, 1.42, -12.3), new pc.Vec3(0.2, 0.2, 0.12),
      glow(new pc.Color(0.92, 0.16, 0.12)), new pc.Color(1, 0.12, 0.08),
      "شغّل الدايرة الحمرا", 0.42, "interactive"
    ).entity,
    "power-green": addPickup(
      app, "CircuitSwitch_Green", "power-green",
      new pc.Vec3(0.72, 1.42, -12.3), new pc.Vec3(0.2, 0.2, 0.12),
      glow(new pc.Color(0.16, 0.86, 0.42)), new pc.Color(0.12, 1, 0.35),
      "شغّل الدايرة الخضرا", 0.42, "interactive"
    ).entity
  };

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
    new pc.Vec3(0.72, 0.07, 0.28),
    glow(new pc.Color(0.18, 0.34, 0.45))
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
  const playerRig = createProceduralCharacter(player, "player");

  const camera = new pc.Entity("ThirdPersonCamera");
  camera.addComponent("camera", {
    clearColor: new pc.Color(0.018, 0.025, 0.035),
    fov: 68,
    nearClip: 0.1,
    farClip: 100,
    gammaCorrection: pc.GAMMA_SRGB,
    toneMapping: pc.TONEMAP_ACES
  });
  app.root.addChild(camera);

  const ambient = new pc.Entity("AmbientLight");
  ambient.addComponent("light", {
    type: "directional",
    color: new pc.Color(0.4, 0.46, 0.56),
    intensity: 0.07,
    castShadows: false
  });
  ambient.setEulerAngles(42, 25, 0);
  app.root.addChild(ambient);

  return {
    player, camera, colliders, pickups, securityDoor, securityDoorCollider, stalker, playerRig, horrorLight, switches,
    materials: { wall, floor: corridorFloor, concrete, trim }
  };
}
