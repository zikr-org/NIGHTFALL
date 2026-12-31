import * as pc from "playcanvas";
import type { PickupTarget } from "../systems/InteractionSystem";
import type { ArchitectureMaterials } from "./HospitalArchitecture";

/**
 * Pickups, dressed as objects.
 *
 * Every pickup in the game used to be a glowing box: a green cube for the torch, a tan cube for a
 * medkit. A box with a glow on it reads as a placeholder even when it is the only thing in the room
 * you can see, and the player walks past all of them. These are a handful of primitives each, still
 * cheap, but shaped like the thing they are.
 *
 * The prop is parented to the pickup entity, so collecting the pickup takes the prop with it, and
 * the pickup's own box is hidden rather than removed: the interaction radius, prompt and light all
 * keep working exactly as they did.
 */

interface PropMaterials {
  steel: pc.StandardMaterial;
  rubber: pc.StandardMaterial;
  plastic: pc.StandardMaterial;
  enamel: pc.StandardMaterial;
  red: pc.StandardMaterial;
  brass: pc.StandardMaterial;
  lens: pc.StandardMaterial;
  fabric: pc.StandardMaterial;
}

function makeMaterials(mats: ArchitectureMaterials): PropMaterials {
  const plastic = new pc.StandardMaterial();
  plastic.diffuse = new pc.Color(0.16, 0.17, 0.18);
  plastic.gloss = 0.4;
  plastic.useMetalness = true;
  plastic.metalness = 0.1;
  plastic.update();

  const rubber = new pc.StandardMaterial();
  rubber.diffuse = new pc.Color(0.06, 0.06, 0.06);
  rubber.gloss = 0.15;
  rubber.update();

  const enamel = new pc.StandardMaterial();
  enamel.diffuse = new pc.Color(0.78, 0.8, 0.77);
  enamel.gloss = 0.5;
  enamel.useMetalness = true;
  enamel.metalness = 0.05;
  enamel.update();

  const red = new pc.StandardMaterial();
  red.diffuse = new pc.Color(0.5, 0.07, 0.07);
  red.gloss = 0.45;
  red.update();

  const brass = new pc.StandardMaterial();
  brass.diffuse = new pc.Color(0.55, 0.42, 0.16);
  brass.gloss = 0.7;
  brass.useMetalness = true;
  brass.metalness = 0.9;
  brass.update();

  const lens = new pc.StandardMaterial();
  lens.diffuse = new pc.Color(0.9, 0.88, 0.7);
  lens.emissive = new pc.Color(1, 0.94, 0.72);
  lens.emissiveIntensity = 0.6;
  lens.update();

  return { steel: mats.stainless, rubber, plastic, enamel, red, brass, lens, fabric: mats.propFabric };
}

function part(
  parent: pc.Entity,
  type: "box" | "cylinder",
  size: pc.Vec3,
  position: pc.Vec3,
  material: pc.StandardMaterial,
  euler?: pc.Vec3
): pc.Entity {
  const entity = new pc.Entity(`${parent.name}_part`);
  entity.addComponent("render", { type, material });
  entity.setLocalScale(size.x, size.y, size.z);
  entity.setLocalPosition(position);
  if (euler) entity.setLocalEulerAngles(euler.x, euler.y, euler.z);
  parent.addChild(entity);
  return entity;
}

/** A torch: body, head, switch, and a lens that catches the eye without glowing like a marker. */
function flashlight(parent: pc.Entity, mats: PropMaterials): void {
  part(parent, "cylinder", new pc.Vec3(0.052, 0.2, 0.052), new pc.Vec3(0, 0.03, 0), mats.steel, new pc.Vec3(90, 0, 0));
  part(parent, "cylinder", new pc.Vec3(0.072, 0.06, 0.072), new pc.Vec3(0, 0.03, -0.11), mats.rubber, new pc.Vec3(90, 0, 0));
  part(parent, "cylinder", new pc.Vec3(0.058, 0.012, 0.058), new pc.Vec3(0, 0.03, -0.14), mats.lens, new pc.Vec3(90, 0, 0));
  part(parent, "box", new pc.Vec3(0.018, 0.012, 0.05), new pc.Vec3(0, 0.055, 0.02), mats.rubber);
}

/**
 * A battery: a body, a darker band and a cap that stands proud of the body.
 *
 * The silhouette is the point. At this size under a torch beam a cylinder is a grey blob, and the
 * band is what separates a cell from the cartridges and vials lying around the same rooms. The cap
 * steps up out of the body rather than sitting flush, so the top end reads as an end.
 */
function battery(parent: pc.Entity, mats: PropMaterials): void {
  part(parent, "cylinder", new pc.Vec3(0.028, 0.09, 0.028), new pc.Vec3(0, 0.045, 0), mats.plastic);
  part(parent, "cylinder", new pc.Vec3(0.0295, 0.022, 0.0295), new pc.Vec3(0, 0.058, 0), mats.rubber);
  part(parent, "cylinder", new pc.Vec3(0.016, 0.014, 0.016), new pc.Vec3(0, 0.097, 0), mats.steel);
  part(parent, "cylinder", new pc.Vec3(0.009, 0.006, 0.009), new pc.Vec3(0, 0.107, 0), mats.brass);
}

/** A medkit: enamel case, a red cross on the lid, and a handle. */
function medkit(parent: pc.Entity, mats: PropMaterials): void {
  part(parent, "box", new pc.Vec3(0.3, 0.1, 0.2), new pc.Vec3(0, 0.05, 0), mats.enamel);
  part(parent, "box", new pc.Vec3(0.11, 0.004, 0.03), new pc.Vec3(0, 0.103, 0), mats.red);
  part(parent, "box", new pc.Vec3(0.03, 0.004, 0.11), new pc.Vec3(0, 0.103, 0), mats.red);
  part(parent, "box", new pc.Vec3(0.1, 0.014, 0.018), new pc.Vec3(0, 0.112, 0), mats.steel);
}

/** A flare: a red tube with a cap. */
function flare(parent: pc.Entity, mats: PropMaterials): void {
  part(parent, "cylinder", new pc.Vec3(0.034, 0.19, 0.034), new pc.Vec3(0, 0.04, 0), mats.red, new pc.Vec3(0, 0, 82));
  part(parent, "cylinder", new pc.Vec3(0.036, 0.03, 0.036), new pc.Vec3(-0.08, 0.04, 0), mats.plastic, new pc.Vec3(0, 0, 82));
}

/** A utility key left on a surface: bow, shaft, teeth. */
function utilityKey(parent: pc.Entity, mats: PropMaterials): void {
  part(parent, "box", new pc.Vec3(0.11, 0.008, 0.02), new pc.Vec3(0.02, 0.006, 0), mats.brass);
  part(parent, "cylinder", new pc.Vec3(0.05, 0.008, 0.05), new pc.Vec3(-0.05, 0.006, 0), mats.brass);
  part(parent, "box", new pc.Vec3(0.014, 0.008, 0.024), new pc.Vec3(0.06, 0.006, 0.012), mats.brass);
}

const DRESSED: Record<string, (parent: pc.Entity, mats: PropMaterials) => void> = {
  flashlight,
  battery,
  medkit,
  flare,
  "utility-key": utilityKey,
  // The way out of the hospital was the one marker with no object: a bare red card at the end of
  // the last corridor, on the thing a player stares at because it is the exit.
  "hospital-exit": callPoint,
  // The corridor's three-way power puzzle. The colours are the code, so they stay; what changes is
  // that each one is now a lever on a plate with its word under it instead of a glowing card.
  "power-green": (parent, _mats) => powerSwitch(parent, new pc.Color(0.16, 0.86, 0.42), "الخضرا"),
  "power-red": (parent, _mats) => powerSwitch(parent, new pc.Color(0.92, 0.16, 0.12), "الحمرا"),
  "power-blue": (parent, _mats) => powerSwitch(parent, new pc.Color(0.1, 0.52, 0.95), "الزرقا")
};

/**
 * Replaces each pickup's box with a prop. Pickups that already carry their own silhouette (the key,
 * the papers) are left alone, and so is anything we do not have a prop for.
 */
export function dressPickups(pickups: PickupTarget[], mats: ArchitectureMaterials): number {
  const props = makeMaterials(mats);
  let dressed = 0;
  for (const pickup of pickups) {
    // The prop is chosen by the thing, not by the exact id: four cells with four ids are all
    // batteries, and the part before the first dash is what says so.
    const id = pickup.id as string;
    const build = DRESSED[id] ?? DRESSED[id.split("-")[0]];
    const entity = pickup.entity;
    // A hide spot's visible form is the worn floor patch the kit lays down, so its box has no
    // business rendering: it is the interactable volume and nothing else. This has to come before
    // the DRESSED lookup, because a hide spot has no dressed prop and the guard below would
    // otherwise skip it with its box still standing.
    if (entity && id.startsWith("hide-")) {
      if (entity.render) entity.removeComponent("render");
      // Its point light goes too. A hide spot used to sit at chest height with a 2.6 m range, so
      // its lamp was harmless; moved down to the floor to become a patch, the same light became a
      // bulb lying on the ground, and a floor at 0.45 albedo half a metre under a 0.45-intensity
      // point light blows to white. That was the white corner, not the fill.
      if (entity.light) entity.removeComponent("light");
      continue;
    }
    if (!build || !entity || entity.name.startsWith("Prop_")) continue;
    // The box was the placeholder; the prop is the object.
    if (entity.render) entity.render.enabled = false;
    entity.setLocalScale(1, 1, 1);
    // The glow was doing work the object should do. With a real prop in place the halo reads as a
    // floating disc and the point light washes the floor, so the prop carries it instead.
    for (const child of [...entity.children]) {
      if (/_Sheen$/.test(child.name)) child.destroy();
    }
    if (entity.light) entity.light.intensity *= 0.25;
    const group = new pc.Entity(`Prop_${pickup.id}`);
    entity.addChild(group);
    build(group, props);
    dressed += 1;
  }
  if (dressed > 0) console.info(`[architecture] dressed ${dressed} pickup(s) as objects`);
  return dressed;
}

/** A gurney: mattress, frame, head and foot boards, side rails and four castors. */
function gurney(parent: pc.Entity, mats: PropMaterials): void {
  const steel = mats.steel;
  // The mattress is a soft object: a thin top with a skirt under it and a dark shadow gap, so it
  // reads as a mattress on a frame rather than a light box on legs.
  part(parent, "box", new pc.Vec3(0.86, 0.07, 1.8), new pc.Vec3(0, 0.655, 0), mats.fabric);
  part(parent, "box", new pc.Vec3(0.9, 0.05, 1.84), new pc.Vec3(0, 0.6, 0), mats.fabric);
  part(parent, "box", new pc.Vec3(0.82, 0.03, 1.76), new pc.Vec3(0, 0.575, 0), mats.plastic);
  part(parent, "box", new pc.Vec3(0.94, 0.04, 1.9), new pc.Vec3(0, 0.55, 0), steel);
  for (const side of [-1, 1]) {
    part(parent, "box", new pc.Vec3(0.04, 0.06, 1.9), new pc.Vec3(side * 0.45, 0.5, 0), steel);
    part(parent, "box", new pc.Vec3(0.03, 0.05, 1.5), new pc.Vec3(side * 0.47, 0.71, 0), steel);
    for (const end of [-1, 1]) {
      part(parent, "box", new pc.Vec3(0.05, 0.5, 0.05), new pc.Vec3(side * 0.4, 0.28, end * 0.85), steel);
      part(parent, "cylinder", new pc.Vec3(0.11, 0.05, 0.11), new pc.Vec3(side * 0.38, 0.05, end * 0.78), mats.rubber, new pc.Vec3(0, 0, 90));
    }
  }
  // Head and foot boards in the darker frame value, not the mattress value.
  part(parent, "box", new pc.Vec3(0.9, 0.3, 0.05), new pc.Vec3(0, 0.76, 0.94), mats.plastic);
  part(parent, "box", new pc.Vec3(0.9, 0.24, 0.05), new pc.Vec3(0, 0.72, -0.94), mats.plastic);
  part(parent, "box", new pc.Vec3(0.55, 0.07, 0.32), new pc.Vec3(0, 0.7, 0.62), mats.fabric);
}

/** A supply trolley: three shelves, a drawer under the top one, castors. */
function supplyTrolley(parent: pc.Entity, mats: PropMaterials): void {
  for (const [y, height] of [[0.72, 0.03], [0.45, 0.02], [0.16, 0.02]] as const) {
    part(parent, "box", new pc.Vec3(0.66, height, 0.66), new pc.Vec3(0, y, 0), mats.steel);
  }
  for (const [x, z] of [[-0.31, -0.31], [0.31, -0.31], [-0.31, 0.31], [0.31, 0.31]] as const) {
    part(parent, "box", new pc.Vec3(0.03, 0.62, 0.03), new pc.Vec3(x, 0.44, z), mats.steel);
    part(parent, "cylinder", new pc.Vec3(0.06, 0.04, 0.06), new pc.Vec3(x, 0.03, z), mats.rubber, new pc.Vec3(0, 0, 90));
  }
  part(parent, "box", new pc.Vec3(0.6, 0.12, 0.6), new pc.Vec3(0, 0.81, 0), mats.enamel);
  part(parent, "box", new pc.Vec3(0.6, 0.02, 0.02), new pc.Vec3(0, 0.6, -0.33), mats.steel);
}

/**
 * Dressing that already had a name and a footprint in the level - the gurney and the trolley in the
 * corridor - rebuilt as the object instead of the box standing in for it. The collider stays: the
 * player still has to walk around them.
 */
export function dressFurniture(app: pc.Application, mats: ArchitectureMaterials): number {
  const props = makeMaterials(mats);
  const pieces: Array<[string, (parent: pc.Entity, materials: PropMaterials) => void]> = [
    ["Gurney", gurney],
    ["Trolley", supplyTrolley]
  ];
  let dressed = 0;
  for (const [name, build] of pieces) {
    const entity = app.root.findByName(name);
    if (!(entity instanceof pc.Entity) || !entity.render) continue;
    entity.render.enabled = false;
    entity.setLocalScale(1, 1, 1);
    const group = new pc.Entity(`Prop_${name}`);
    entity.addChild(group);
    // SEAT THE PROP ON THE FLOOR, not at the placeholder's centre.
    //
    // The placeholder is a box whose ORIGIN IS ITS CENTRE: the gurney's is at y 0.4 with a 0.8 m
    // height, the trolley's at 0.45 with 0.9. The prop is modelled from y 0 upward - castors at
    // 0.05, mattress at 0.65 - and it is parented at the entity's origin, so every dressed piece
    // has been floating by half the height of the box it replaced. Measured on the corridor gurney
    // on 1 Jan: castors at 0.425 instead of 0.025, mattress top at 1.09 instead of 0.69, and the
    // hose reel cabinet on that wall starts at 1.05 - so the mattress met the cabinet and the two
    // read as one dark mass with the red drum face in it, half inside each other, which is exactly
    // what he described as «الطرابزين مش في مكانه».
    //
    // The offset is the placeholder's own local bottom, read from its mesh rather than assumed, so a
    // prop added later seats itself without anyone remembering this rule.
    const mi = entity.render.meshInstances[0];
    const bottom = mi?.aabb ? mi.aabb.center.y - mi.aabb.halfExtents.y : 0;
    group.setLocalPosition(0, bottom, 0);
    build(group, props);
    dressed += 1;
  }
  if (dressed > 0) console.info(`[architecture] dressed ${dressed} piece(s) of furniture`);
  return dressed;
}

/** A clinical waste bin: yellow body, lid, foot pedal. What the tan cube was standing in for. */
function wasteBin(parent: pc.Entity, mats: PropMaterials): void {
  const body = new pc.StandardMaterial();
  body.diffuse = new pc.Color(0.62, 0.5, 0.08);
  body.gloss = 0.35;
  body.useMetalness = true;
  body.metalness = 0.05;
  body.update();
  part(parent, "cylinder", new pc.Vec3(0.34, 0.5, 0.34), new pc.Vec3(0, 0.25, 0), body);
  part(parent, "cylinder", new pc.Vec3(0.36, 0.05, 0.36), new pc.Vec3(0, 0.52, 0), mats.plastic);
  part(parent, "box", new pc.Vec3(0.1, 0.03, 0.06), new pc.Vec3(0, 0.03, 0.19), mats.steel);
  part(parent, "box", new pc.Vec3(0.02, 0.22, 0.02), new pc.Vec3(0, 0.12, 0.2), mats.steel);
}

/** Dresses the loose waste bags in the corridor as the bins they were standing in for. */
export function dressWasteBags(app: pc.Application, mats: ArchitectureMaterials): number {
  const props = makeMaterials(mats);
  let dressed = 0;
  for (const entity of app.root.find((node: pc.GraphNode) => node.name === "Waste_Bag")) {
    if (!(entity instanceof pc.Entity) || !entity.render) continue;
    entity.render.enabled = false;
    entity.setLocalScale(1, 1, 1);
    const group = new pc.Entity("Prop_WasteBin");
    entity.addChild(group);
    wasteBin(group, props);
    dressed += 1;
  }
  if (dressed > 0) console.info(`[architecture] dressed ${dressed} waste bin(s)`);
  return dressed;
}

/**
 * A checkpoint, dressed as what a hospital corridor actually has at that height on that wall: a
 * fire alarm call point. The green box it used to be read as a placeholder from the far end of the
 * corridor, which is exactly where the player sees it first.
 */
function callPoint(parent: pc.Entity, mats: PropMaterials): void {
  const red = new pc.StandardMaterial();
  red.diffuse = new pc.Color(0.52, 0.06, 0.05);
  red.gloss = 0.4;
  red.useMetalness = true;
  red.metalness = 0.05;
  red.update();
  part(parent, "box", new pc.Vec3(0.14, 0.18, 0.06), new pc.Vec3(0, 0, 0), red);
  part(parent, "box", new pc.Vec3(0.08, 0.07, 0.012), new pc.Vec3(0, 0.02, 0.035), mats.enamel);
  part(parent, "cylinder", new pc.Vec3(0.016, 0.008, 0.016), new pc.Vec3(0.045, -0.055, 0.035), mats.lens);
}

/**
 * A legend plate with Arabic on it, drawn on a canvas like every other sign in the building.
 *
 * The three circuit switches in the corridor were flat coloured cards: at 480x270 the colour was
 * the only thing that survived, so the puzzle read as a traffic light and the corridor read as a
 * row of primaries. A short Arabic word under each lever is what an Egyptian hospital would have,
 * it is a hint a player can use, and it costs one small texture per switch.
 */
function legendMaterial(text: string): pc.StandardMaterial {
  const material = new pc.StandardMaterial();
  const app = pc.Application.getApplication();
  const ctx = app ? document.createElement("canvas").getContext("2d") : null;
  if (!app || !ctx) {
    material.diffuse = new pc.Color(0.85, 0.84, 0.79);
    material.update();
    return material;
  }
  const canvas = ctx.canvas;
  canvas.width = 256;
  canvas.height = 96;
  ctx.fillStyle = "#d9d6cb";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#191b1c";
  ctx.font = "bold 52px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
  const texture = new pc.Texture(app.graphicsDevice, {
    width: canvas.width,
    height: canvas.height,
    mipmaps: true,
    minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR,
    magFilter: pc.FILTER_LINEAR,
    addressU: pc.ADDRESS_CLAMP_TO_EDGE,
    addressV: pc.ADDRESS_CLAMP_TO_EDGE,
    anisotropy: 4
  });
  texture.setSource(canvas);
  texture.upload();
  material.diffuseMap = texture;
  material.emissiveMap = texture;
  material.diffuse = new pc.Color(1, 1, 1);
  // A legend nobody can read in a corridor at 0.26 is not a legend: the same faint self-lit value
  // the door band and the plates use, with no light and no extra draw call.
  material.emissive = new pc.Color(0.26, 0.26, 0.26);
  material.gloss = 0.22;
  material.update();
  return material;
}

/**
 * A circuit switch as the object it would be: a mounting plate on the panel face, a coloured lever
 * and an Arabic legend under it.
 *
 * The colour stays at full value and shrinks to the lever, which is the whole point - the puzzle
 * keeps its code (green, red, blue) and the corridor stops being three saturated cards. The panel
 * face these sit on is the level's own circuitPanelFace, so nothing here invents a backplate.
 */
function powerSwitch(parent: pc.Entity, colour: pc.Color, legend: string): void {
  const lever = new pc.StandardMaterial();
  lever.diffuse = colour;
  lever.emissive = new pc.Color(colour.r * 0.45, colour.g * 0.45, colour.b * 0.45);
  lever.gloss = 0.45;
  lever.update();
  // Local +x is out of the corridor's left-hand wall, which is where these three hang.
  part(parent, "box", new pc.Vec3(0.05, 0.075, 0.05), new pc.Vec3(0.05, 0.055, 0), lever, new pc.Vec3(0, 0, 20));
  part(parent, "box", new pc.Vec3(0.014, 0.055, 0.17), new pc.Vec3(0.035, -0.09, 0), legendMaterial(legend));
}

export function dressCheckpoints(pickups: PickupTarget[], mats: ArchitectureMaterials): number {
  const props = makeMaterials(mats);
  let dressed = 0;
  for (const pickup of pickups) {
    if (!String(pickup.id).startsWith("checkpoint")) continue;
    const entity = pickup.entity;
    if (!entity || entity.name.startsWith("Prop_")) continue;
    if (entity.render) entity.render.enabled = false;
    entity.setLocalScale(1, 1, 1);
    for (const child of [...entity.children]) {
      if (/_Sheen$/.test(child.name)) child.destroy();
    }
    if (entity.light) entity.light.intensity *= 0.3;
    const group = new pc.Entity(`Prop_${pickup.id}`);
    entity.addChild(group);
    callPoint(group, props);
    dressed += 1;
  }
  if (dressed > 0) console.info(`[architecture] dressed ${dressed} checkpoint(s) as call points`);
  return dressed;
}
