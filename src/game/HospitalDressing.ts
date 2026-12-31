import * as pc from "playcanvas";
import type { GrayboxScene } from "./scenes/GrayboxLevel";

/**
 * Static set dressing that makes the blockout read as a hospital: dado band, suspended
 * ceiling grid, door frames and props. Everything here is merged into batch groups so the
 * dressing costs a handful of draw calls instead of one per box.
 */

function flat(color: pc.Color, gloss = 0.15): pc.StandardMaterial {
  const mat = new pc.StandardMaterial();
  mat.diffuse = color;
  mat.gloss = gloss;
  mat.useMetalness = true;
  mat.metalness = 0.05;
  mat.update();
  return mat;
}

class Dresser {
  private readonly batch: number | null;

  constructor(private readonly app: pc.Application, batchName: string) {
    const batcher = (app as pc.Application & { batcher?: pc.BatchManager }).batcher;
    this.batch = batcher ? batcher.addGroup(batchName, false, 200).id : null;
  }

  box(
    name: string,
    position: pc.Vec3,
    scale: pc.Vec3,
    material: pc.StandardMaterial,
    euler?: pc.Vec3
  ): pc.Entity {
    const entity = new pc.Entity(name);
    entity.addComponent("render", { type: "box", material });
    entity.setLocalPosition(position);
    entity.setLocalScale(scale);
    if (euler) entity.setLocalEulerAngles(euler.x, euler.y, euler.z);
    this.app.root.addChild(entity);
    if (this.batch !== null) entity.render!.batchGroupId = this.batch;
    return entity;
  }

  cylinder(name: string, position: pc.Vec3, radius: number, height: number, material: pc.StandardMaterial): pc.Entity {
    const entity = new pc.Entity(name);
    entity.addComponent("render", { type: "cylinder", material });
    entity.setLocalPosition(position);
    entity.setLocalScale(radius * 2, height, radius * 2);
    this.app.root.addChild(entity);
    if (this.batch !== null) entity.render!.batchGroupId = this.batch;
    return entity;
  }
}

/** Adds the hospital dressing pass and returns how many pieces were placed. */
export function dressHospital(app: pc.Application, level: GrayboxScene): number {
  const dado = flat(new pc.Color(0.34, 0.38, 0.39), 0.25);
  const upperWall = flat(new pc.Color(0.44, 0.46, 0.45), 0.2);
  const dadoTrim = flat(new pc.Color(0.1, 0.13, 0.14), 0.35);
  const ceilingBeam = flat(new pc.Color(0.16, 0.18, 0.19), 0.2);
  const ceilingPanel = flat(new pc.Color(0.34, 0.36, 0.37), 0.1);
  const frame = flat(new pc.Color(0.16, 0.2, 0.21), 0.4);
  const metal = flat(new pc.Color(0.32, 0.35, 0.37), 0.55);
  const plastic = flat(new pc.Color(0.24, 0.3, 0.32), 0.35);
  const paper = flat(new pc.Color(0.62, 0.62, 0.58), 0.05);
  const bag = flat(new pc.Color(0.55, 0.42, 0.22), 0.2);

  const d = new Dresser(app, "hospital-dressing");
  let placed = 0;

  // 1. Dado band: every tall thin wall collider gets a waist-high band with a dark edge.
  for (const collider of level.colliders) {
    const width = collider.max.x - collider.min.x;
    const depth = collider.max.z - collider.min.z;
    const height = collider.max.y - collider.min.y;
    if (height < 2 || (width > 0.7 && depth > 0.7)) continue;
    // A WALL SEGMENT THAT DOES NOT REACH THE FLOOR IS A LINTEL, AND A BAND BUILT FOR A WALL HANGS IN
    // ITS OPENING. The bands below used to be placed at fixed heights - dado at 0.95, upper wall
    // centred at 2.35 - for every tall thin collider. Above a doorway the collider starts at the
    // head, so a 1.8 m band centred at 2.35 reached down to 1.45 and stood at eye height across the
    // opening with nothing solid under it: the story lane's camera at (0, 1.62, -17.6) was 19 cm
    // inside one. Dressing follows the collider it was built from, so it starts where that collider
    // starts and stops where it stops.
    const baseY = collider.min.y;
    const topY = collider.max.y;
    const centreX = (collider.min.x + collider.max.x) / 2;
    const centreZ = (collider.min.z + collider.max.z) / 2;
    // Only a wall that reaches the floor gets the waist-high dado; a lintel has no waist.
    if (baseY < 0.6) {
      const dadoBottom = Math.max(baseY + 0.05, 0.5);
      const dadoTop = Math.min(topY, 1.4);
      if (dadoTop > dadoBottom + 0.1) {
        d.box("Dado_Band", new pc.Vec3(centreX, (dadoBottom + dadoTop) / 2, centreZ), new pc.Vec3(width + 0.04, dadoTop - dadoBottom, depth + 0.04), dado);
        d.box("Dado_Edge", new pc.Vec3(centreX, dadoTop, centreZ), new pc.Vec3(width + 0.07, 0.06, depth + 0.07), dadoTrim);
        placed += 2;
      }
    }
    // Upper wall band: the second tone above the dado, or above the head of a lintel.
    const upperBottom = Math.max(baseY + 0.05, 1.45);
    const upperTop = topY;
    if (upperTop > upperBottom + 0.1) {
      d.box("Wall_Upper", new pc.Vec3(centreX, (upperBottom + upperTop) / 2, centreZ), new pc.Vec3(width + 0.02, upperTop - upperBottom, depth + 0.02), upperWall);
      placed += 1;
    }
  }

  // 2. Suspended ceiling grid over the main corridor, with missing and hanging panels.
  const corridorZ = 15;
  for (let z = corridorZ - 1.2; z > -corridorZ; z -= 2.4) {
    d.box("Ceiling_Beam", new pc.Vec3(0, 3.28, z), new pc.Vec3(3.9, 0.06, 0.07), ceilingBeam);
    const missing = Math.abs(z % 7.2) < 0.1;
    if (!missing) {
      d.box("Ceiling_Panel", new pc.Vec3(0, 3.33, z - 1.2), new pc.Vec3(3.6, 0.03, 2.1), ceilingPanel);
    } else {
      d.box("Ceiling_Panel_Hanging", new pc.Vec3(0.4, 3.05, z - 1.2), new pc.Vec3(2.4, 0.03, 2.0), ceilingPanel, new pc.Vec3(18, 6, 24));
    }
    placed += 2;
  }
  d.box("Ceiling_Runner_L", new pc.Vec3(-1.9, 3.3, 0), new pc.Vec3(0.08, 0.08, 30), ceilingBeam);
  d.box("Ceiling_Runner_R", new pc.Vec3(1.9, 3.3, 0), new pc.Vec3(0.08, 0.08, 30), ceilingBeam);
  placed += 2;

  // 3. Door frames on the ward openings, so they read as doors and not gaps.
  for (const centre of [-10, 0, 10]) {
    for (const side of [-1, 1]) {
      const x = side * 1.9;
      d.box("Door_Jamb", new pc.Vec3(x, 1.2, centre - 1.0), new pc.Vec3(0.34, 2.4, 0.16), frame);
      d.box("Door_Jamb", new pc.Vec3(x, 1.2, centre + 1.0), new pc.Vec3(0.34, 2.4, 0.16), frame);
      d.box("Door_Lintel", new pc.Vec3(x, 2.5, centre), new pc.Vec3(0.34, 0.2, 2.16), frame);
      placed += 3;
    }
  }

  // 4. Props. Each one is a couple of boxes, all merged by the batcher.
  // Wheelchair by the ward door.
  d.box("Chair_Seat", new pc.Vec3(3.1, 0.5, 2.4), new pc.Vec3(0.5, 0.08, 0.5), plastic);
  d.box("Chair_Back", new pc.Vec3(3.1, 0.85, 2.66), new pc.Vec3(0.5, 0.6, 0.07), plastic);
  d.cylinder("Chair_Wheel", new pc.Vec3(2.86, 0.3, 2.4), 0.3, 0.06, frame);
  d.cylinder("Chair_Wheel", new pc.Vec3(3.34, 0.3, 2.4), 0.3, 0.06, frame);
  placed += 4;

  // Nurses' station: monitor, keyboard and paper stack on the existing counter.
  d.box("Desk_Monitor", new pc.Vec3(5.1, 1.55, -0.32), new pc.Vec3(0.55, 0.34, 0.05), frame);
  d.box("Desk_Monitor_Screen", new pc.Vec3(5.1, 1.55, -0.36), new pc.Vec3(0.48, 0.28, 0.01), flat(new pc.Color(0.04, 0.09, 0.1), 0.1));
  d.box("Desk_Keyboard", new pc.Vec3(5.1, 1.32, -0.18), new pc.Vec3(0.5, 0.03, 0.16), plastic);
  d.box("Desk_Papers", new pc.Vec3(4.55, 1.29, -0.2), new pc.Vec3(0.3, 0.03, 0.22), paper);
  placed += 4;

  // Laundry cart and waste bags further down the ward corridor.
  d.box("Cart_Body", new pc.Vec3(-1.2, 0.55, 6.5), new pc.Vec3(0.9, 0.7, 0.6), plastic);
  d.box("Cart_Handle", new pc.Vec3(-1.2, 1.0, 6.8), new pc.Vec3(0.9, 0.06, 0.06), metal);
  d.box("Waste_Bag", new pc.Vec3(1.35, 0.35, 8.2), new pc.Vec3(0.45, 0.7, 0.45), bag, new pc.Vec3(0, 18, 0));
  d.box("Waste_Bag", new pc.Vec3(-1.3, 0.3, -12.6), new pc.Vec3(0.4, 0.6, 0.4), bag, new pc.Vec3(0, -12, 0));
  placed += 4;

  // Signage: wall plates that catch the light and say "this is an institution".
  for (const [x, z, yaw] of [[-1.86, 2.0, 90], [1.86, -6.0, -90], [-1.86, -13.5, 90]] as const) {
    d.box("Sign_Plate", new pc.Vec3(x, 2.05, z), new pc.Vec3(0.04, 0.22, 0.5), paper, new pc.Vec3(0, yaw, 0));
    placed += 1;
  }

  (level.materials as { upperWall?: pc.StandardMaterial }).upperWall = upperWall;
  return placed;
}
