import * as pc from "playcanvas";
import { fittingRangeFor } from "../systems/RoomLighting";
import type { GrayboxScene } from "../scenes/GrayboxLevel";
import { CONTROL, CORRIDOR } from "../scenes/GrayboxLevel";
import { dressCheckpoints, dressFurniture, dressPickups, dressWasteBags } from "./HospitalProps";
import { bakeProps, type PropRole, type PropSpec } from "./PropBaker";
import { ivStand, wheelchair } from "./HospitalEquipment";

/**
 * A modular hospital interior.
 *
 * Every space in NIGHTFALL used to be a box: one slab per wall, one slab per floor, doorway gaps
 * punched straight through. Textures made those boxes less grey, but a box has no skirting, no
 * dado, no door lining, no ceiling grid, so the eye reads a box no matter what is painted on it.
 *
 * This is the kit the rooms are built from instead. Each module is a real piece of a building:
 *
 *   wallRun   - wall cladding in layers (skirting, dado, capping, upper wall, crash rail),
 *               broken by door openings the way a real wall is.
 *   doorSet   - lining, architrave, leaf with a vision panel, kick plate, push plate and lever.
 *   ceiling   - a suspended grid of tees carrying acoustic tiles, with fittings and services.
 *   sign      - the plates that make a building read as an institution rather than a maze.
 *
 * Two rules hold the kit together and keep it shippable on a phone:
 *
 * 1. Geometry is generated with UVs measured in metres, not 0..1 per face, so one shared material
 *    gives every module the same texel density. That is what lets the whole corridor batch down
 *    to a handful of draw calls instead of one material per panel.
 * 2. Every piece is a module placed at a size and a position, never a bespoke mesh. A room is a
 *    list of modules, so a second room costs a list, not a modelling job.
 *
 * The kit owns the corridor's shell for now. Other spaces stay on the primitives until the
 * corridor has been looked at and approved.
 */

const SURFACE_ROOT = "/textures/hospital";

interface SurfaceSet {
  color: string;
  normal: string;
  rough: string;
  /** Not every CC0 set ships baked AO; the ambientCG sets do not, so this is optional. */
  ao?: string;
}

const SURFACES = {
  wall: {
    color: `${SURFACE_ROOT}/wall-color.jpg`,
    normal: `${SURFACE_ROOT}/wall-normal.jpg`,
    rough: `${SURFACE_ROOT}/wall-rough.jpg`,
    ao: `${SURFACE_ROOT}/wall-ao.jpg`
  },
  // Tiles 141: white wall tiles with the grout and grime a hospital dado collects.
  dado: {
    color: `${SURFACE_ROOT}/dado-color.jpg`,
    normal: `${SURFACE_ROOT}/dado-normal.jpg`,
    rough: `${SURFACE_ROOT}/dado-rough.jpg`
  },
  // Terrazzo 013: the poured terrazzo floor these corridors were actually built with.
  floor: {
    color: `${SURFACE_ROOT}/floor-color.jpg`,
    normal: `${SURFACE_ROOT}/floor-normal.jpg`,
    rough: `${SURFACE_ROOT}/floor-rough.jpg`
  },
  ceiling: {
    color: `${SURFACE_ROOT}/ceiling-color.jpg`,
    normal: `${SURFACE_ROOT}/ceiling-normal.jpg`,
    rough: `${SURFACE_ROOT}/ceiling-rough.jpg`,
    ao: `${SURFACE_ROOT}/ceiling-ao.jpg`
  }
} satisfies Record<string, SurfaceSet>;

/** One material per building material, shared by every module that uses it. */
export interface ArchitectureMaterials {
  wallPaint: pc.StandardMaterial;
  dado: pc.StandardMaterial;
  capping: pc.StandardMaterial;
  skirting: pc.StandardMaterial;
  stainless: pc.StandardMaterial;
  doorLeaf: pc.StandardMaterial;
  doorFrame: pc.StandardMaterial;
  /** The frame band as it has to read in a dark corridor: pale, and faintly self-lit. */
  doorBand: pc.StandardMaterial;
  glass: pc.StandardMaterial;
  ceilingTile: pc.StandardMaterial;
  ceilingTee: pc.StandardMaterial;
  fittingShell: pc.StandardMaterial;
  diffuser: pc.StandardMaterial;
  vinyl: pc.StandardMaterial;
  floorService: pc.StandardMaterial;
  pipe: pc.StandardMaterial;
  signBack: pc.StandardMaterial;
  /** Prop surfaces, by role: the baker assigns these instead of trusting a pack's own colours. */
  propEnamel: pc.StandardMaterial;
  propSteel: pc.StandardMaterial;
  propPlastic: pc.StandardMaterial;
  propWood: pc.StandardMaterial;
  propFabric: pc.StandardMaterial;
  propGlass: pc.StandardMaterial;
  propSaline: pc.StandardMaterial;
  /** The one role that is a colour rather than a surface: red housings that mean something. */
  propSignal: pc.StandardMaterial;
}

function surfaceMaterial(color: pc.Color, gloss: number, metalness = 0.02, name = ""): pc.StandardMaterial {
  const material = new pc.StandardMaterial();
  // Named, and named with the key the look pass looks up. It was unnamed, so every kit module was
  // called Arch_surface and carried a material called "Untitled" - and HospitalLook, which derives
  // its surface from the material's name, matched nothing and clad nothing. A material with no name
  // is a bug on its own terms; that it also hid the cladding being dead for a day is the symptom.
  material.name = name;
  material.diffuse = color;
  material.gloss = gloss;
  material.useMetalness = true;
  material.metalness = metalness;
  material.update();
  return material;
}

/**
 * What a space is made of.
 *
 * One kit of modules, many rooms - and the rooms differ by data, not by geometry. A ward corridor
 * is tiled to the waist, clean and fluorescent. The service level underneath is painted blockwork
 * to the floor, a narrower skirting, exposed conduit and a floor that has been mopped ten thousand
 * times. The same wall module builds both; only this changes.
 */
export interface SpacePalette {
  name: string;
  /** Tint of the painted wall above the dado. */
  wall: pc.Color;
  /** The dado band: a tiled or painted waist, or null for a wall painted to the floor. */
  dado: { tint: pc.Color; top: number } | null;
  skirting: { height: number; tint: pc.Color };
  capping: pc.Color | null;
  floor: "terrazzo" | "concrete";
  /** Stainless crash rail along a working corridor. */
  rail: boolean;
  ceiling: "grid" | "exposed";
  doorLeaf: pc.Color;
  frame: pc.Color;
}

/** The hospital as it was meant to be: tiled to the waist, pale paint, a suspended ceiling. */
export const WARD_PALETTE: SpacePalette = {
  name: "ward",
  wall: new pc.Color(0.7, 0.73, 0.68),
  dado: { tint: new pc.Color(0.88, 0.88, 0.85), top: 1.2 },
  skirting: { height: 0.11, tint: new pc.Color(0.24, 0.25, 0.23) },
  capping: new pc.Color(0.16, 0.2, 0.19),
  floor: "terrazzo",
  rail: true,
  ceiling: "grid",
  doorLeaf: new pc.Color(0.46, 0.51, 0.47),
  frame: new pc.Color(0.3, 0.32, 0.3)
};

/** The level underneath: painted blockwork to the floor, exposed services, sealed concrete. */
export const SERVICE_PALETTE: SpacePalette = {
  name: "service",
  wall: new pc.Color(0.42, 0.44, 0.4),
  dado: null,
  skirting: { height: 0.08, tint: new pc.Color(0.18, 0.19, 0.17) },
  capping: null,
  floor: "concrete",
  rail: false,
  ceiling: "exposed",
  doorLeaf: new pc.Color(0.34, 0.37, 0.34),
  frame: new pc.Color(0.24, 0.26, 0.24)
};

export function createArchitectureMaterials(palette: SpacePalette): ArchitectureMaterials {
  const stainless = surfaceMaterial(new pc.Color(0.62, 0.64, 0.66), 0.72, 0.9, "stainless");
  const diffuser = new pc.StandardMaterial();
  diffuser.name = "diffuser";
  diffuser.diffuse = new pc.Color(0.92, 0.94, 0.9);
  diffuser.emissive = new pc.Color(0.86, 0.92, 1);
  // 1.5 clipped the troffers to flat white: 54% of the near panel's pixels sat at 250 or above in
  // the spawn frame, so the diffuser had no edges and the ceiling read as a row of holes. A real
  // diffuser is the brightest thing in the room without being featureless; 0.85 keeps it the
  // brightest surface while the frame and the grid stay readable.
  // 0.42 at the ceiling's own resolution: at 1.5 and then 0.6 the panels still read as flat white
  // rectangles pasted on the grid, because a diffuser whose emissive is at or near the top of the
  // range has no gradient across it and no edge to catch. At 0.42 the panel keeps a soft centre and
  // a visible falloff to its frame, which is what makes it a fitting instead of a light source.
  diffuser.emissiveIntensity = 0.42;
  diffuser.update();

  const glass = new pc.StandardMaterial();
  glass.name = "glass";
  glass.diffuse = new pc.Color(0.05, 0.07, 0.08);
  glass.gloss = 0.9;
  glass.useMetalness = true;
  glass.metalness = 0.2;
  glass.opacity = 0.55;
  glass.blendType = pc.BLEND_NORMAL;
  // A pane in a corridor at 0.26 is not a hole. With nothing to reflect, a dark glass reads as a
  // black rectangle pasted on the leaf - the most obviously synthetic shape in an eye-level frame.
  // A faint self-lit value is the same trick the architrave and the door plates use: no light, no
  // draw call, and it is the difference between a window and a void.
  glass.emissive = new pc.Color(0.16, 0.19, 0.21);
  glass.emissiveIntensity = 0.35;
  glass.update();

  // THE FRAME BAND IS THE ONE THING THAT HAS TO READ WITHOUT LIGHT. The corridor practical is 0.26
  // and the ward doors sit in the dark, so a pale band at 0.72 diffuse renders black however wide it
  // is - measured, the architrave was built and invisible, and only turned up when it was given an
  // emissive probe material. A faint self-lit value is the cheap way to buy an edge: no light, no
  // draw call, the same trick the room wash uses. It is a band, not the door - the leaf stays dark,
  // which is the corridor's design.
  const doorBand = new pc.StandardMaterial();
  doorBand.name = "doorBand";
  doorBand.diffuse = new pc.Color(0.62, 0.64, 0.6);
  doorBand.emissive = new pc.Color(0.1, 0.105, 0.098);
  doorBand.emissiveIntensity = 1;
  doorBand.update();

  return {
    // Pale institutional paint above the dado, a grubbier painted plaster.
    wallPaint: surfaceMaterial(palette.wall, 0.12, 0.02, "wallPaint"),
    // The dado band: tiles in a ward, paint in a basement.
    dado: surfaceMaterial(palette.dado ? palette.dado.tint : palette.wall, 0.3, 0.02, "dado"),
    capping: surfaceMaterial(palette.capping ?? palette.skirting.tint, 0.4, 0.02, "capping"),
    skirting: surfaceMaterial(palette.skirting.tint, 0.35, 0.02, "skirting"),
    stainless,
    doorLeaf: surfaceMaterial(palette.doorLeaf, 0.28, 0.02, "doorLeaf"),
    doorFrame: surfaceMaterial(palette.frame, 0.34, 0.02, "doorFrame"),
    doorBand,
    glass,
    ceilingTile: surfaceMaterial(new pc.Color(0.6, 0.6, 0.57), 0.08, 0.02, "ceilingTile"),
    // The grid is the brightest thing in the room if it is left white: dull it to a painted tee.
    ceilingTee: surfaceMaterial(new pc.Color(0.52, 0.52, 0.49), 0.28, 0.05, "ceilingTee"),
    fittingShell: surfaceMaterial(new pc.Color(0.3, 0.32, 0.31), 0.45, 0.35, "fittingShell"),
    diffuser,
    vinyl: surfaceMaterial(new pc.Color(0.44, 0.46, 0.44), 0.42, 0.02, "vinyl"),
    // The undercroft was never terrazzo: sealed concrete over a screed.
    floorService: surfaceMaterial(new pc.Color(0.3, 0.32, 0.31), 0.35, 0.02, "floorService"),
    pipe: surfaceMaterial(new pc.Color(0.44, 0.4, 0.34), 0.3, 0.6, "pipe"),
    signBack: surfaceMaterial(new pc.Color(0.07, 0.16, 0.13), 0.3, 0.02, "signBack"),
    propEnamel: surfaceMaterial(new pc.Color(0.74, 0.76, 0.73), 0.45, 0.02, "propEnamel"),
    // Signal red, for a prop whose colour is what it is: an extinguisher, a call point, a fire alarm.
    // A little emissive so a red housing reads in a corridor lit at 0.43 instead of going black.
    propSignal: (() => {
      const signal = surfaceMaterial(new pc.Color(0.55, 0.06, 0.05), 0.42, 0.05, "propSignal");
      signal.emissive = new pc.Color(0.14, 0.012, 0.01);
      signal.update();
      return signal;
    })(),
    propSteel: stainless,
    propPlastic: surfaceMaterial(new pc.Color(0.14, 0.15, 0.16), 0.4, 0.02, "propPlastic"),
    propWood: surfaceMaterial(new pc.Color(0.36, 0.28, 0.2), 0.3, 0.02, "propWood"),
    propFabric: surfaceMaterial(new pc.Color(0.3, 0.32, 0.31), 0.08, 0.02, "propFabric"),
    propSaline: (() => {
      const saline = surfaceMaterial(new pc.Color(0.62, 0.74, 0.78), 0.85, 0.0, "saline");
      saline.opacity = 0.55;
      saline.blendType = pc.BLEND_NORMAL;
      saline.update();
      return saline;
    })(),
    propGlass: (() => {
      const glass = surfaceMaterial(new pc.Color(0.03, 0.04, 0.05), 0.9, 0.2, "propGlass");
      glass.opacity = 0.85;
      glass.blendType = pc.BLEND_NORMAL;
      glass.update();
      return glass;
    })()
  };
}

/* ------------------------------------------------------------------------------------------- *
 * Geometry: boxes whose UVs are metres, so texel density is a property of the material.
 * ------------------------------------------------------------------------------------------- */

interface Face {
  normal: [number, number, number];
  u: [number, number, number];
  v: [number, number, number];
  halfU: number;
  halfV: number;
}

function boxFaces(w: number, h: number, d: number): Face[] {
  const hx = w / 2;
  const hy = h / 2;
  const hz = d / 2;
  // u x v = normal, so every face winds counter-clockwise seen from outside.
  return [
    { normal: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0], halfU: hz, halfV: hy },
    { normal: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0], halfU: hz, halfV: hy },
    { normal: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1], halfU: hx, halfV: hz },
    { normal: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1], halfU: hx, halfV: hz },
    { normal: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], halfU: hx, halfV: hy },
    { normal: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0], halfU: hx, halfV: hy }
  ];
}

function createBoxMesh(device: pc.GraphicsDevice, w: number, h: number, d: number, unitUvs = false): pc.Mesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const tangents: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (const face of boxFaces(w, h, d)) {
    const [nx, ny, nz] = face.normal;
    const [ux, uy, uz] = face.u;
    const [vx, vy, vz] = face.v;
    const base = positions.length / 3;
    // Centre of this face, pushed out to the surface.
    const cx = nx * (w / 2);
    const cy = ny * (h / 2);
    const cz = nz * (d / 2);
    const corners: Array<[number, number]> = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1]
    ];
    for (const [su, sv] of corners) {
      positions.push(cx + ux * face.halfU * su + vx * face.halfV * sv, cy + uy * face.halfU * su + vy * face.halfV * sv, cz + uz * face.halfU * su + vz * face.halfV * sv);
      normals.push(nx, ny, nz);
      // The tangent is the face's own u axis, so normal mapping lines up on every face.
      tangents.push(ux, uy, uz, 1);
      // UVs in metres: a 3 m panel repeats the map three times over 1 m of surface. A sign is the
      // one piece that wants the whole texture on its face, so it asks for 0..1 here rather than
      // rewriting the UV stream after the vertex buffer exists.
      // v runs the other way from the canvas's y: a plate mapped 0..1 straight shows every glyph
      // upside down, which reads as C-TS rather than C-12.
      if (unitUvs) uvs.push(su < 0 ? 0 : 1, sv < 0 ? 1 : 0);
      else uvs.push(face.halfU * su, face.halfV * sv);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  const mesh = new pc.Mesh(device);
  mesh.setPositions(positions);
  mesh.setNormals(normals);
  mesh.setUvs(0, uvs);
  mesh.setVertexStream(pc.SEMANTIC_TANGENT, tangents, 4);
  mesh.setIndices(indices);
  mesh.setVertexStream(pc.SEMANTIC_TANGENT, tangents, 4);
  mesh.update(pc.PRIMITIVE_TRIANGLES);
  return mesh;
}

/** One material's accumulating geometry: everything that shares a material merges into one mesh. */
interface Bucket {
  positions: number[];
  normals: number[];
  uvs: number[];
  tangents: number[];
  indices: number[];
}

/* ------------------------------------------------------------------------------------------- *
 * Signage: plates and hanging signs, drawn to a canvas so the words are real words.
 * ------------------------------------------------------------------------------------------- */

/**
 * THE ARABIC FACE, IN THE CANVAS. The interface has shipped a self-hosted Arabic subset since the
 * HUD work ("Nightfall Arabic" in styles.css), and every sign texture was drawn with "Helvetica
 * Neue", Arial, sans-serif - a stack with no Arabic in it. On a device with a system Arabic font
 * that silently falls through and looks different on every phone; in the harness, which has none,
 * it draws tofu. Both were invisible because nobody had looked at a sign this close.
 *
 * A font that cannot fail quietly: the first plate logs whether the face is actually available, so
 * a tofu sign is a line in the console rather than a mystery on a wall.
 */
const SIGN_FONT = `"Nightfall Arabic", "Noto Sans Arabic", "Helvetica Neue", Arial, sans-serif`;
let signFontChecked = false;

function signTexture(app: pc.Application, lines: string[], options: { arrow?: "left" | "right"; invert?: boolean } = {}): pc.Texture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx && !signFontChecked) {
    signFontChecked = true;
    const ok = typeof document !== "undefined" && document.fonts ? document.fonts.check(`bold 64px "Nightfall Arabic"`) : false;
    if (!ok) console.warn("[signage] the Arabic face is not loaded - sign text will fall back or draw tofu");
  }
  if (ctx) {
    const back = options.invert ? "#e8e9e4" : "#12352c";
    const ink = options.invert ? "#12352c" : "#e8e9e4";
    ctx.fillStyle = back;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 8;
    ctx.strokeRect(14, 14, width - 28, height - 28);

    ctx.fillStyle = ink;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const lineHeight = height / (lines.length + 0.6);
    // Arabic runs are longer than Latin ones at the same size and read from the right, so a plate
    // with Arabic on it centres its line and shrinks it until it fits. A plate whose last letter
    // runs off the edge is worse than a smaller plate.
    const rtl = /[\u0600-\u06FF]/.test(lines.join(""));
    if (rtl) ctx.textAlign = "center";
    const textX = rtl ? width / 2 : 44;
    const room = width - 88 - (options.arrow ? 110 : 0);
    lines.forEach((line, index) => {
      let size = Math.round(lineHeight * 0.62);
      ctx.font = `bold ${size}px ${SIGN_FONT}`;
      const measured = ctx.measureText(line).width;
      if (measured > room) {
        size = Math.max(28, Math.floor(size * (room / measured)));
        ctx.font = `bold ${size}px ${SIGN_FONT}`;
      }
      ctx.fillText(line, textX, lineHeight * (index + 0.85));
    });
    if (options.arrow) {
      const cx = width - 92;
      const cy = height / 2;
      ctx.beginPath();
      ctx.moveTo(cx + (options.arrow === "right" ? 40 : -40), cy);
      ctx.lineTo(cx + (options.arrow === "right" ? -18 : 18), cy - 34);
      ctx.lineTo(cx + (options.arrow === "right" ? -18 : 18), cy + 34);
      ctx.closePath();
      ctx.fill();
    }
  }
  const texture = new pc.Texture(app.graphicsDevice, {
    width,
    height,
    mipmaps: true,
    minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR,
    magFilter: pc.FILTER_LINEAR,
    addressU: pc.ADDRESS_CLAMP_TO_EDGE,
    addressV: pc.ADDRESS_CLAMP_TO_EDGE,
    anisotropy: 4
  });
  // NAME THE TEXTURE AND THE MATERIAL, OR EVERY SIGN IN THE BUILDING IS THE SAME SIGN.
  // MaterialDedupe keys a material by name + scalars + texture name + texture size, and every sign
  // texture is 512x256 and was unnamed - so every plate shared one signature, the dedupe collapsed
  // them all into the first one it saw, and the corridor showed the same words on every sign. The
  // notice board read "عنبر A" because that was the ward plate built first. Naming the texture after
  // its own lines is what keeps them apart.
  texture.name = `sign_${lines.join("_")}_${options.invert ? "inv" : "pos"}`;
  texture.setSource(canvas);
  // Without this the canvas never reaches the GPU and the plate renders as flat white: every sign
  // in the building was a blank rectangle, including the WARD plates that predate this work.
  texture.upload();
  return texture;
}

function signMaterial(app: pc.Application, lines: string[], options?: { arrow?: "left" | "right"; invert?: boolean }): pc.StandardMaterial {
  const material = new pc.StandardMaterial();
  material.name = `signMat_${lines.join("_")}_${options?.invert ? "inv" : "pos"}`;
  material.diffuseMap = signTexture(app, lines, options);
  material.diffuse = new pc.Color(1, 1, 1);
  material.gloss = 0.25;
  material.useMetalness = true;
  material.metalness = 0.05;
  material.update();
  return material;
}

/**
 * A plate with words on it, for the greybox rooms that have no kit of their own.
 *
 * The doorway signs used to be boxes with a glow material on them - a green bar above a door with
 * no word on it, which is why a player could walk up to the laundry and not know it was the
 * laundry. This is the same plate the kit hangs at a ward door: one texture per sign, drawn on a
 * canvas, with 0..1 UVs so the whole face carries the whole texture.
 */
export function signPlate(
  app: pc.Application,
  lines: string[],
  position: pc.Vec3,
  yaw: number,
  size: { w: number; h: number },
  options?: { arrow?: "left" | "right"; invert?: boolean }
): pc.Entity {
  const material = signMaterial(app, lines, options);
  material.diffuseMapTiling = new pc.Vec2(1, 1);
  material.diffuseMapOffset = new pc.Vec2(0, 0);
  material.update();
  const entity = new pc.Entity(`Sign_${lines.join("_")}`);
  const mesh = createBoxMesh(app.graphicsDevice, size.w, size.h, 0.02, true);
  entity.addComponent("render", { meshInstances: [new pc.MeshInstance(mesh, material)] });
  entity.setLocalPosition(position);
  entity.setLocalEulerAngles(0, yaw, 0);
  app.root.addChild(entity);
  return entity;
}

/* ------------------------------------------------------------------------------------------- *
 * The kit.
 * ------------------------------------------------------------------------------------------- */

type Axis = "x" | "z";

interface Doorway {
  center: number;
  width: number;
}

export interface WallSpec {
  axis: Axis;
  /** Fixed coordinate of the wall's centre line. */
  at: number;
  from: number;
  to: number;
  /** Direction the room is on: +1 or -1 along the axis normal. */
  inward: 1 | -1;
  height: number;
  /** Floor level this wall stands on. Zero everywhere the wards are; -3.2 in the undercroft. */
  baseY?: number;
  doors: Doorway[];
  /** Doors that swing open into the room, by index into `doors`. */
  open?: number[];
  /** Stainless crash rail along the corridor. */
  rail?: boolean;
  labels?: Record<number, string[]>;
  /**
   * Cut the door openings out of the wall and build nothing in them. A room's face of a wall that
   * another run has already dressed on the far side needs the opening, not a second lining, leaf,
   * kick plate and lever in the same hole: two door sets in one opening is two doors, and the
   * previous version of this project shipped exactly that on the corridor leaf.
   */
  noDoorSet?: boolean;
}

const SKIRT = { base: 0.11, chamfer: 0.03, thickness: 0.055 };
const DADO = { bottom: 0.14, top: 1.2, thickness: 0.035 };
const CAPPING = { bottom: 1.2, top: 1.245, thickness: 0.058 };
const UPPER_THICKNESS = 0.022;

type Surface = { positions: number[]; normals: number[]; uvs: number[]; indices: number[] };

/**
 * A section of a draped form, measured across the bed.
 *
 * `w` is half the width, `h` the height of the sheet above the mattress, `skirt` how far the sheet
 * hangs down over the edge, and `toe` how much the middle of the section dips, which is what makes
 * two feet under a sheet instead of one lump.
 */
type DrapeSection = { z: number; w: number; h: number; skirt: number; toe?: number };

/**
 * Lofts a sheet over a body: for each section across the bed, a half-ellipse from one side of the
 * mattress to the other, joined along the length and closed down each side with a skirt. Normals are
 * taken from the surface itself, so the light shades across the form rather than stepping between
 * faces - which is the whole reason this exists instead of more boxes.
 */
function drapeSurface(x: number, y: number, sections: DrapeSection[]): Surface {
  const ACROSS = 11;
  const cols = ACROSS + 4;
  const positions: number[] = [];
  const uvs: number[] = [];
  for (const section of sections) {
    const { z, w, h, skirt } = section;
    const toe = section.toe ?? 0;
    const yAt = (px: number): number => {
      const ratio = Math.min(1, Math.abs(px) / w);
      const lift = h * Math.sqrt(Math.max(0, 1 - ratio * ratio));
      const dip = toe ? 1 - toe * Math.exp(-((px / 0.09) ** 2)) : 1;
      return y + lift * dip;
    };
    // Skirt down the left, the ellipse across the top, skirt down the right.
    const across: number[] = [];
    for (let i = 0; i < ACROSS; i += 1) across.push(-w + (2 * w * i) / (ACROSS - 1));
    const column = (px: number, py: number): void => {
      positions.push(x + px, py, z);
      uvs.push(px, z);
    };
    column(-w, y - skirt);
    column(-w, yAt(-w) + 0.01);
    for (const px of across) column(px, yAt(px));
    column(w, yAt(w) + 0.01);
    column(w, y - skirt);
  }

  const rows = sections.length;
  const normals: number[] = new Array(positions.length).fill(0);
  const at = (i: number, j: number): [number, number, number] => {
    const k = (i * cols + j) * 3;
    return [positions[k], positions[k + 1], positions[k + 2]];
  };
  for (let i = 0; i < rows; i += 1) {
    for (let j = 0; j < cols; j += 1) {
      const i0 = Math.max(0, i - 1);
      const i1 = Math.min(rows - 1, i + 1);
      const j0 = Math.max(0, j - 1);
      const j1 = Math.min(cols - 1, j + 1);
      const a = at(i1, j);
      const b = at(i0, j);
      const c = at(i, j1);
      const d = at(i, j0);
      const ux = a[0] - b[0], uy = a[1] - b[1], uz = a[2] - b[2];
      const vx = c[0] - d[0], vy = c[1] - d[1], vz = c[2] - d[2];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const k = (i * cols + j) * 3;
      normals[k] = nx; normals[k + 1] = ny; normals[k + 2] = nz;
    }
  }

  const indices: number[] = [];
  for (let i = 0; i < rows - 1; i += 1) {
    for (let j = 0; j < cols - 1; j += 1) {
      const a = i * cols + j;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  return { positions, normals, uvs, indices };
}

class Kit {
  /** Static geometry, accumulated per material so the whole shell merges into one mesh each. */
  private readonly buckets = new Map<pc.StandardMaterial, Bucket>();
  /** What each material already has in the scene, so a second flush replaces rather than duplicates. */
  private readonly flushed = new Map<pc.StandardMaterial, { entity: pc.Entity; indices: number }>();
  private readonly meshes: pc.Entity[] = [];
  private readonly signs: pc.Entity[] = [];
  /** How many modules were placed, for the report and the PR. */
  count = 0;

  constructor(
    private readonly app: pc.Application,
    readonly palette: SpacePalette,
    private readonly mats: ArchitectureMaterials,
    private readonly detail: "full" | "cheap"
  ) {}

  private bucket(material: pc.StandardMaterial): Bucket {
    let bucket = this.buckets.get(material);
    if (!bucket) {
      bucket = { positions: [], normals: [], uvs: [], tangents: [], indices: [] };
      this.buckets.set(material, bucket);
    }
    return bucket;
  }

  /**
   * Adds a box to its material's batch.
   *
   * Geometry is baked in world space with UVs in metres, so a module costs no node, no transform
   * and no draw call: the corridor ends up as one mesh per building material, which is what lets
   * it carry this much detail on a phone.
   */
  emit(material: pc.StandardMaterial, size: pc.Vec3, position: pc.Vec3, yaw = 0, offset?: pc.Vec3): void {
    const bucket = this.bucket(material);
    const radians = (yaw * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const ox = offset?.x ?? 0;
    const oy = offset?.y ?? 0;
    const oz = offset?.z ?? 0;

    for (const face of boxFaces(size.x, size.y, size.z)) {
      const [nx, ny, nz] = face.normal;
      const [ux, uy, uz] = face.u;
      const [vx, vy, vz] = face.v;
      const cx = nx * (size.x / 2);
      const cy = ny * (size.y / 2);
      const cz = nz * (size.z / 2);
      const base = bucket.positions.length / 3;
      // Normals and tangents turn with the piece.
      const rnx = nx * cos + nz * sin;
      const rnz = -nx * sin + nz * cos;
      const rux = ux * cos + uz * sin;
      const ruz = -ux * sin + uz * cos;
      const corners: Array<[number, number]> = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1]
      ];
      for (const [su, sv] of corners) {
        const lx = cx + ux * face.halfU * su + vx * face.halfV * sv + ox;
        const ly = cy + uy * face.halfU * su + vy * face.halfV * sv + oy;
        const lz = cz + uz * face.halfU * su + vz * face.halfV * sv + oz;
        bucket.positions.push(position.x + lx * cos + lz * sin, position.y + ly, position.z - lx * sin + lz * cos);
        bucket.normals.push(rnx, ny, rnz);
        bucket.tangents.push(rux, uy, ruz, 1);
        bucket.uvs.push(face.halfU * su, face.halfV * sv);
      }
      bucket.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    this.count += 1;
  }

  /** Which material a prop role lands in, so a whole room's props share a handful of them. */
  private propMaterial(role: PropRole): pc.StandardMaterial {
    switch (role) {
      case "steel":
        return this.mats.propSteel;
      case "plastic":
        return this.mats.propPlastic;
      case "wood":
        return this.mats.propWood;
      case "fabric":
        return this.mats.propFabric;
      case "paint":
        return this.mats.doorLeaf;
      case "glass":
        return this.mats.propGlass;
      case "saline":
        return this.mats.propSaline;
      case "signal":
        return this.mats.propSignal;
      default:
        return this.mats.propEnamel;
    }
  }

  /**
   * Bakes a prop's geometry into its material's batch. Vertices arrive in the model's own space and
   * are transformed into the world here, so a baked prop costs no node and no draw call.
   */
  append(role: PropRole, positions: Float32Array, normals: Float32Array, uvs: Float32Array, indices: Uint32Array, matrix: pc.Mat4): void {
    const bucket = this.bucket(this.propMaterial(role));
    const base = bucket.positions.length / 3;
    const point = new pc.Vec3();
    const normal = new pc.Vec3();
    for (let i = 0; i < positions.length; i += 3) {
      point.set(positions[i], positions[i + 1], positions[i + 2]);
      matrix.transformPoint(point, point);
      bucket.positions.push(point.x, point.y, point.z);
      normal.set(normals[i], normals[i + 1], normals[i + 2]);
      matrix.transformVector(normal, normal);
      normal.normalize();
      bucket.normals.push(normal.x, normal.y, normal.z);
      // Props carry no normal maps of ours, so an arbitrary tangent is enough.
      bucket.tangents.push(1, 0, 0, 1);
      const vertex = i / 3;
      bucket.uvs.push(uvs[vertex * 2] ?? 0, uvs[vertex * 2 + 1] ?? 0);
    }
    for (const index of indices) bucket.indices.push(base + index);
    this.count += 1;
  }

  piece(_name: string, size: pc.Vec3, position: pc.Vec3, material: pc.StandardMaterial, euler?: pc.Vec3): void {
    this.emit(material, size, position, euler?.y ?? 0);
  }

  /**
   * Bakes an arbitrary triangle soup into a material's batch. Everything else in this kit is a box,
   * which is the right primitive for a building and the wrong one for a body: a sheet over a person
   * is read from the shading across a continuous surface, and nineteen boxes read as nineteen boxes.
   */
  form(material: pc.StandardMaterial, surface: Surface): void {
    const bucket = this.bucket(material);
    const base = bucket.positions.length / 3;
    for (let i = 0; i < surface.positions.length; i += 3) {
      bucket.positions.push(surface.positions[i], surface.positions[i + 1], surface.positions[i + 2]);
      bucket.normals.push(surface.normals[i], surface.normals[i + 1], surface.normals[i + 2]);
      bucket.tangents.push(1, 0, 0, 1);
    }
    for (let i = 0; i < surface.uvs.length; i += 2) bucket.uvs.push(surface.uvs[i], surface.uvs[i + 1]);
    for (const index of surface.indices) bucket.indices.push(base + index);
    this.count += 1;
  }

  /** A piece hung off a pivot: the leaf and its hardware swing from the hinge. */
  swing(material: pc.StandardMaterial, size: pc.Vec3, pivot: pc.Vec3, yaw: number, offset: pc.Vec3): void {
    this.emit(material, size, pivot, yaw, offset);
  }

  sign(
    lines: string[],
    position: pc.Vec3,
    yaw: number,
    size: { w: number; h: number },
    options?: { arrow?: "left" | "right"; invert?: boolean }
  ): void {
    this.signs.push(signPlate(this.app, lines, position, yaw, size, options));
    this.count += 1;
  }

  /**
   * Builds one mesh per material and puts it in the scene.
   *
   * Callable twice, and that is the point: the shell is flushed the moment it is built, so the
   * building exists from the first frame, and a second flush after the props bake replaces only the
   * buckets that grew. It used to run once, behind a Promise.all over 29 prop GLBs, and the whole
   * shell waited about 48 s for a washing machine - a greybox the player could walk through.
   */
  finalize(): void {
    for (const [material, bucket] of this.buckets) {
      if (!bucket.indices.length) continue;
      const prior = this.flushed.get(material);
      if (prior && prior.indices === bucket.indices.length) continue;
      if (prior) {
        prior.entity.destroy();
        this.meshes.splice(this.meshes.indexOf(prior.entity), 1);
      }
      const mesh = new pc.Mesh(this.app.graphicsDevice);
      mesh.setPositions(bucket.positions);
      mesh.setNormals(bucket.normals);
      mesh.setUvs(0, bucket.uvs);
      mesh.setIndices(bucket.indices);
      mesh.setVertexStream(pc.SEMANTIC_TANGENT, bucket.tangents, 4);
      mesh.update(pc.PRIMITIVE_TRIANGLES);
      const entity = new pc.Entity(`Arch_${material.name || "surface"}`);
      entity.addComponent("render", { meshInstances: [new pc.MeshInstance(mesh, material)] });
      this.app.root.addChild(entity);
      this.meshes.push(entity);
      this.flushed.set(material, { entity, indices: bucket.indices.length });
    }
  }

  triangles(): number {
    let total = 0;
    for (const bucket of this.buckets.values()) total += bucket.indices.length / 3;
    return Math.round(total);
  }

  drawCalls(): number {
    return this.meshes.length + this.signs.length;
  }

  destroy(): void {
    for (const entity of [...this.meshes, ...this.signs]) entity.destroy();
  }

  /** A door frame with its lining, architrave, leaf and hardware. */
  doorSet(spec: WallSpec, door: Doorway, open: boolean, label?: string[]): void {
    const { axis, at, inward } = spec;
    const baseY = spec.baseY ?? 0;
    const doorHeight = CORRIDOR.doorHeight;
    const wallThickness = CORRIDOR.wallThickness;
    const half = door.width / 2;
    const face = at + inward * (wallThickness / 2);
    const jambDepth = wallThickness + 0.06;
    const alongX = axis === "x";

    /**
     * Places a piece measured along the wall (`along`), across it (`offset` from the centre line)
     * and up (`y`). The size is given as length along the wall, height, and thickness across it,
     * so a module is the same module whichever way the wall runs.
     */
    const put = (
      name: string,
      along: number,
      offset: number,
      y: number,
      alongLength: number,
      height: number,
      thickness: number,
      material: pc.StandardMaterial
    ): void => {
      const size = alongX ? new pc.Vec3(alongLength, height, thickness) : new pc.Vec3(thickness, height, alongLength);
      const position = alongX ? new pc.Vec3(along, baseY + y, at + offset) : new pc.Vec3(at + offset, baseY + y, along);
      this.piece(name, size, position, material);
    };

    // Lining: two jambs and a head, set into the opening.
    for (const side of [-1, 1]) {
      put("Door_Lining_Jamb", door.center + side * (half - 0.02), 0, doorHeight / 2, 0.04, doorHeight, jambDepth, this.mats.doorFrame);
    }
    put("Door_Lining_Head", door.center, 0, doorHeight - 0.02, door.width, 0.04, jambDepth, this.mats.doorFrame);

    // Architrave on both faces: the flat band a real frame is trimmed with.
    //
    // NOT GATED ON DETAIL. It was, and that made every doorway in the building a hole on a phone
    // and a door on a desktop - `installHospitalArchitecture` passes `detail = mobile ? "cheap" :
    // "full"`, so the one surface that tells the eye an opening is a door was the one surface a
    // phone never got. Found in the first frame of a 640x360 boot: the ward doorway at z 10 read as
    // a slab of void 1.5 m to the player's left, and it survived hiding the frame, the leaf and the
    // glass batches, because there was nothing there to hide - it was the opening. Six thin boxes
    // per doorway, merged into the same batch as the rest of the frame, so it costs no draw call.
    // WIDER ON A PHONE, because a phone is where it has to read. The band was 9 cm and stood 1.2 cm
    // proud: at 4.5 m from the corridor practical that is about two pixels of a 640-wide frame, which
    // is a line nobody sees, and the shut leaf beside it stays a rectangle of void. At 20 cm on the
    // cheap path it subtends five or six and the opening has an edge. Same batch, same material, no
    // draw call, and the desktop path keeps the narrow moulding it was tuned with.
    const architrave = this.detail === "cheap" ? 0.2 : 0.09;

    for (const side of [-1, 1]) {
      const offset = inward * side * (wallThickness / 2 + 0.012);
      for (const edge of [-1, 1]) {
        put("Door_Architrave", door.center + edge * (half + architrave / 2), offset, (doorHeight + architrave) / 2, architrave, doorHeight + architrave, 0.024, this.mats.doorBand);
      }
      put("Door_Architrave_Head", door.center, offset, doorHeight + architrave / 2, door.width + architrave * 2, architrave, 0.024, this.mats.doorBand);
    }

    // The leaf hangs off a hinge at one jamb, so an open door reads as a door that opens.
    const leafWidth = door.width - 0.1;
    const leafThickness = 0.045;
    const hingeAlong = door.center - half + 0.03;
    const hinge = alongX ? new pc.Vec3(hingeAlong, baseY, face) : new pc.Vec3(face, baseY, hingeAlong);
    // Propped open past square, the way a door stays open in a working hospital.
    const openAngle = (alongX ? -inward : inward) * (open ? 100 : 0);

    const leafCentre = leafWidth / 2;
    const leafHeight = doorHeight - 0.08;
    const leafSize = alongX ? new pc.Vec3(leafWidth, leafHeight, leafThickness) : new pc.Vec3(leafThickness, leafHeight, leafWidth);
    const leafOffset = alongX ? new pc.Vec3(leafCentre, leafHeight / 2, 0) : new pc.Vec3(0, leafHeight / 2, leafCentre);
    this.swing(this.mats.doorLeaf, leafSize, hinge, openAngle, leafOffset);

    // A SHUT DOOR HAS TO READ AS A DOOR AT 0.26 OF CORRIDOR LIGHT. The third ward's leaf stands
    // 1.5 m from where the player starts, and with nothing in the room pointing at it a flat leaf
    // is pure black - the first frame of a 640x360 boot was a slab of void beside him. What catches
    // light in a real corridor is not the face, it is the edge and the furniture: a band along the
    // free edge in the frame's own pale material, and a bar through the leaf at hand height that
    // takes the practical from both sides. Two boxes per leaf, both in the batches that already
    // exist, so no draw call and no light. Lifting the whole leaf surface would have turned every
    // door in the building grey, which is why it is the edge and the handle instead.
    const rimSize = alongX ? new pc.Vec3(0.03, leafHeight, leafThickness + 0.024) : new pc.Vec3(leafThickness + 0.024, leafHeight, 0.03);
    const rimOffset = alongX ? new pc.Vec3(leafWidth - 0.015, leafHeight / 2, 0) : new pc.Vec3(0, leafHeight / 2, leafWidth - 0.015);
    this.swing(this.mats.doorFrame, rimSize, hinge, openAngle, rimOffset);
    const barSize = alongX ? new pc.Vec3(0.13, 0.03, leafThickness + 0.10) : new pc.Vec3(leafThickness + 0.10, 0.03, 0.13);
    const barOffset = alongX ? new pc.Vec3(leafWidth - 0.16, 1.05, 0) : new pc.Vec3(0, 1.05, leafWidth - 0.16);
    this.swing(this.mats.stainless, barSize, hinge, openAngle, barOffset);

    // Vision panel, kick plate and push plate live on the leaf so they swing with it.
    const panelY = 1.62;
    const panelSize = alongX ? new pc.Vec3(0.34, 0.5, leafThickness + 0.006) : new pc.Vec3(leafThickness + 0.006, 0.5, 0.34);
    this.swing(this.mats.glass, panelSize, hinge, openAngle, alongX ? new pc.Vec3(leafCentre, panelY, 0) : new pc.Vec3(0, panelY, leafCentre));
    // The bezel: a frame proud of the glass, four bars in the door frame's material. A pane with no
    // frame is a rectangle pasted on a leaf; a pane with one is set into it. Merged into the frame
    // batch that already exists, so no draw call.
    const bezelWidth = 0.028;
    const bezelProud = leafThickness / 2 + 0.008;
    const bezelHalf = 0.17;
    const bezelTall = 0.25;
    for (const face of [-1, 1]) {
      const offset = face * bezelProud;
      for (const y of [panelY - bezelTall, panelY + bezelTall]) {
        const size = alongX ? new pc.Vec3(bezelHalf * 2 + bezelWidth * 2, bezelWidth, 0.012) : new pc.Vec3(0.012, bezelWidth, bezelHalf * 2 + bezelWidth * 2);
        const at = alongX ? new pc.Vec3(leafCentre, y, offset) : new pc.Vec3(offset, y, leafCentre);
        this.swing(this.mats.doorFrame, size, hinge, openAngle, at);
      }
      for (const side of [-1, 1]) {
        const size = alongX ? new pc.Vec3(bezelWidth, bezelTall * 2, 0.012) : new pc.Vec3(0.012, bezelTall * 2, bezelWidth);
        const at = alongX ? new pc.Vec3(leafCentre + side * bezelHalf, panelY, offset) : new pc.Vec3(offset, panelY, leafCentre + side * bezelHalf);
        this.swing(this.mats.doorFrame, size, hinge, openAngle, at);
      }
    }

    // KICK PLATE, PUSH PLATE AND ROSE ON BOTH PATHS. They were gated on detail === "full", which is
    // the same mistake the architrave made: the phone is the only target that matters, and these are
    // the three pieces that make a leaf read as a door rather than a slab - a pale band low down that
    // catches the practical, a plate at hand height and the lever it belongs to. Three boxes on a
    // leaf that already swings, merged into the stainless batch that already exists, so no draw call
    // and no light. A leaf at 4.5 m in the corridor is 40% of the frame: it has to have a bottom.
    // Stainless is dark at 0.26 of corridor light: the first version of this put the kick plate and
    // the push plate on the leaf in stainless and they read as two black holes punched in a black
    // slab, which is worse than the flat leaf it replaced. The architrave already proved the fix -
    // a faint self-lit value reads as metal catching light without a light - so the two plates that
    // have to read use the same band material, and only the rose stays stainless.
    const kickSize = alongX ? new pc.Vec3(leafWidth - 0.08, 0.22, leafThickness + 0.006) : new pc.Vec3(leafThickness + 0.006, 0.22, leafWidth - 0.08);
    this.swing(this.mats.doorBand, kickSize, hinge, openAngle, alongX ? new pc.Vec3(leafCentre, 0.14, 0) : new pc.Vec3(0, 0.14, leafCentre));
    const plateSize = alongX ? new pc.Vec3(0.14, 0.24, leafThickness + 0.02) : new pc.Vec3(leafThickness + 0.02, 0.24, 0.14);
    this.swing(this.mats.doorBand, plateSize, hinge, openAngle, alongX ? new pc.Vec3(leafCentre, 1.05, 0) : new pc.Vec3(0, 1.05, leafCentre));
    const roseSize = alongX ? new pc.Vec3(0.05, 0.05, leafThickness + 0.05) : new pc.Vec3(leafThickness + 0.05, 0.05, 0.05);
    this.swing(this.mats.stainless, roseSize, hinge, openAngle, alongX ? new pc.Vec3(leafCentre + 0.32, 1.02, 0) : new pc.Vec3(0, 1.02, leafCentre + 0.32));

    if (label) {
      // A plate on the wall above the door, facing into the room.
      //
      // ON THE DOORWAY'S OWN CENTRE LINE, ABOVE THE HEAD - not beside the door at hand height. Beside
      // the door the plate landed in the band the services own: a conduit drop crossed it and the
      // fire call point overlapped its lower edge, so the sign read as something a pipe had been run
      // through. A vertical conduit crosses every height, so sliding along the wall only trades one
      // service for another and pushes the sign away from the door it names. The band over the head
      // is the one piece of wall no service runs through, it is where a room number belongs, and it
      // is the first thing you see when you face the door. The station plate takes the same path, so
      // it hangs over the counter's opening - the thing it names, not the counter itself.
      const signYaw = alongX ? (inward > 0 ? 0 : 180) : inward > 0 ? 90 : -90;
      const plateOffset = inward * (wallThickness / 2 + 0.03);
      const alongSign = door.center;
      const plateY = baseY + CORRIDOR.doorHeight + 0.2;
      const position = alongX
        ? new pc.Vec3(alongSign, plateY, at + plateOffset)
        : new pc.Vec3(at + plateOffset, plateY, alongSign);
      this.sign(label, position, signYaw, { w: 0.46, h: 0.2 }, { invert: true });
    }
  }

  /** Wall cladding in layers, broken by its door openings. */
  wallRun(spec: WallSpec): void {
    const { axis, at, from, to, inward, height, doors } = spec;
    const baseY = spec.baseY ?? 0;
    const alongX = axis === "x";
    const face = at + inward * (CORRIDOR.wallThickness / 2);

    const edges: number[] = [from];
    for (const door of [...doors].sort((a, b) => a.center - b.center)) {
      edges.push(door.center - door.width / 2, door.center + door.width / 2);
    }
    edges.push(to);

    const layer = (name: string, bottom: number, top: number, thickness: number, material: pc.StandardMaterial, a: number, b: number): void => {
      const length = b - a;
      if (length < 0.02 || top - bottom < 0.005) return;
      const centre = (a + b) / 2;
      const offset = inward * (thickness / 2);
      const size = alongX ? new pc.Vec3(length, top - bottom, thickness) : new pc.Vec3(thickness, top - bottom, length);
      const position = alongX
        ? new pc.Vec3(centre, baseY + (bottom + top) / 2, face + offset)
        : new pc.Vec3(face + offset, baseY + (bottom + top) / 2, centre);
      this.piece(name, size, position, material);
    };

    for (let i = 0; i < edges.length; i += 2) {
      const a = edges[i];
      const b = edges[i + 1];
      if (b - a < 0.05) continue;
      // Skirting, its chamfer, the dado band if the space has one, the capping that finishes it,
      // then the wall above. A basement gets the skirting and paint to the ceiling and nothing else.
      const skirt = this.palette.skirting.height;
      layer("Wall_Skirting", 0, skirt, SKIRT.thickness, this.mats.skirting, a, b);
      layer("Wall_Skirting_Chamfer", skirt, skirt + SKIRT.chamfer, SKIRT.thickness * 0.6, this.mats.skirting, a, b);
      if (this.palette.dado) {
        const top = this.palette.dado.top;
        layer("Wall_Dado", skirt + SKIRT.chamfer, top, DADO.thickness, this.mats.dado, a, b);
        layer("Wall_Capping", top, top + CAPPING.top - CAPPING.bottom, CAPPING.thickness, this.mats.capping, a, b);
        layer("Wall_Upper", top + CAPPING.top - CAPPING.bottom, height, UPPER_THICKNESS, this.mats.wallPaint, a, b);
      } else {
        layer("Wall_Upper", skirt + SKIRT.chamfer, height, UPPER_THICKNESS, this.mats.wallPaint, a, b);
      }
      if (spec.rail && this.palette.rail && this.detail === "full") {
        layer("Wall_Rail", 0.94, 1.0, 0.075, this.mats.stainless, a, b);
      }
    }

    // Above each door: the wall carries on over the opening.
    for (const door of doors) {
      const bottom = CORRIDOR.doorHeight + 0.06;
      if (height - bottom > 0.05) {
        layer("Wall_Over_Door", bottom, height, UPPER_THICKNESS, this.mats.wallPaint, door.center - door.width / 2, door.center + door.width / 2);
        layer("Wall_Over_Door_Trim", CORRIDOR.doorHeight, bottom, 0.03, this.mats.capping, door.center - door.width / 2, door.center + door.width / 2);
      }
    }

    if (!spec.noDoorSet) {
      doors.forEach((door, index) => {
        const open = (spec.open ?? []).includes(index);
        this.doorSet(spec, door, open, spec.labels?.[index]);
      });
    }
  }

  /**
   * A suspended ceiling: tiles as one plane, the grid as real tees hung below it, fittings and
   * the services that run above a hospital corridor.
   */
  ceiling(rect: { minX: number; maxX: number; minZ: number; maxZ: number }, y: number): void {
    const width = rect.maxX - rect.minX;
    const depth = rect.maxZ - rect.minZ;
    const centreX = (rect.minX + rect.maxX) / 2;
    const centreZ = (rect.minZ + rect.maxZ) / 2;

    if (this.palette.ceiling === "exposed") {
      // A service level has no suspended ceiling: it has a slab with the services hung under it.
      this.piece("Ceiling_Slab", new pc.Vec3(width, 0.06, depth), new pc.Vec3(centreX, y + 0.12, centreZ), this.mats.ceilingTile);
      return;
    }

    // The tile field. UVs are metres, and the tile material repeats at 0.6 m.
    this.piece("Ceiling_Tiles", new pc.Vec3(width, 0.04, depth), new pc.Vec3(centreX, y, centreZ), this.mats.ceilingTile);

    // Grid: main runners along the corridor, cross tees every 600 mm, plus the wall angle.
    const tee = 0.026;
    const teeDepth = 0.028;
    for (let x = rect.minX + 0.6; x < rect.maxX - 0.05; x += 0.6) {
      this.piece("Ceiling_Runner", new pc.Vec3(tee, teeDepth, depth), new pc.Vec3(x, y - 0.02, centreZ), this.mats.ceilingTee);
    }
    const crossStep = this.detail === "cheap" ? 1.2 : 0.6;
    for (let z = rect.minZ + crossStep; z < rect.maxZ - 0.05; z += crossStep) {
      this.piece("Ceiling_Tee", new pc.Vec3(width, teeDepth, tee), new pc.Vec3(centreX, y - 0.02, z), this.mats.ceilingTee);
    }
    for (const [x, z, sx, sz] of [
      [rect.minX + 0.02, centreZ, tee, depth],
      [rect.maxX - 0.02, centreZ, tee, depth],
      [centreX, rect.minZ + 0.02, width, tee],
      [centreX, rect.maxZ - 0.02, width, tee]
    ] as const) {
      this.piece("Ceiling_Wall_Angle", new pc.Vec3(sx, 0.02, sz), new pc.Vec3(x, y - 0.005, z), this.mats.ceilingTee);
    }
  }

  /** A recessed luminaire: shell, reflector lip and a diffuser that is the thing you see. */
  luminaire(position: pc.Vec3): void {
    const y = position.y;
    this.piece("Luminaire_Shell", new pc.Vec3(0.62, 0.1, 0.62), new pc.Vec3(position.x, y, position.z), this.mats.fittingShell);
    this.piece("Luminaire_Diffuser", new pc.Vec3(0.54, 0.012, 0.54), new pc.Vec3(position.x, y - 0.055, position.z), this.mats.diffuser);
    // THE LIP IS NOT A DESKTOP DETAIL. It was gated on detail === "full", which means the phone -
    // the only target that matters - has had every ceiling fitting with no frame and no depth since
    // the kit was written: a glowing rectangle floating under a dark grid, which is most of why the
    // ceiling reads as a greybox. Four boxes per fitting, merged into the tee batch that already
    // exists, so no new draw call and no new material.
    for (const [dx, dz, sx, sz] of [
      [0.31, 0, 0.02, 0.64],
      [-0.31, 0, 0.02, 0.64],
      [0, 0.31, 0.64, 0.02],
      [0, -0.31, 0.64, 0.02]
    ] as const) {
      this.piece("Luminaire_Lip", new pc.Vec3(sx, 0.02, sz), new pc.Vec3(position.x + dx, y - 0.06, position.z + dz), this.mats.ceilingTee);
    }
  }

  /** Ceiling services: a sprinkler main with heads, and a cable tray along one side. */
  services(rect: { minX: number; maxX: number; minZ: number; maxZ: number }, y: number): void {
    if (this.detail !== "full") return;
    const depth = rect.maxZ - rect.minZ;
    const centreZ = (rect.minZ + rect.maxZ) / 2;
    const pipeX = rect.minX + 0.35;
    this.piece("Service_Sprinkler_Main", new pc.Vec3(0.05, 0.05, depth), new pc.Vec3(pipeX, y - 0.09, centreZ), this.mats.pipe);
    for (let z = rect.minZ + 1.2; z < rect.maxZ - 0.5; z += 2.4) {
      this.piece("Service_Sprinkler_Head", new pc.Vec3(0.045, 0.07, 0.045), new pc.Vec3(pipeX, y - 0.14, z), this.mats.stainless);
    }
    const trayX = rect.maxX - 0.3;
    this.piece("Service_Cable_Tray", new pc.Vec3(0.22, 0.03, depth), new pc.Vec3(trayX, y - 0.12, centreZ), this.mats.stainless);
    if (this.detail === "full") {
      for (let z = rect.minZ + 0.8; z < rect.maxZ - 0.5; z += 3.2) {
        this.piece("Service_Tray_Bracket", new pc.Vec3(0.26, 0.16, 0.03), new pc.Vec3(trayX, y - 0.05, z), this.mats.stainless);
      }
    }
  }
}

/* ------------------------------------------------------------------------------------------- *
 * Textures.
 * ------------------------------------------------------------------------------------------- */

function loadTexture(app: pc.Application, url: string): Promise<pc.Texture> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      const texture = new pc.Texture(app.graphicsDevice, {
        width: image.width,
        height: image.height,
        mipmaps: true,
        minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR,
        magFilter: pc.FILTER_LINEAR,
        addressU: pc.ADDRESS_REPEAT,
        addressV: pc.ADDRESS_REPEAT,
        anisotropy: 8
      });
      texture.setSource(image);
      resolve(texture);
    };
    image.onerror = () => reject(new Error(`Failed to load ${url}`));
    image.src = url;
  });
}

interface LoadedSurface {
  color: pc.Texture;
  normal: pc.Texture;
  rough: pc.Texture;
  ao: pc.Texture | null;
}

/**
 * The kit's own loaded surface textures, shared rather than decoded twice.
 *
 * HospitalLook still owns the pre-kit walls and the dressing bands, and the ward walls have to be
 * the corridor's material or the two rooms are two buildings. Handing the same pc.Texture objects
 * across is what keeps that free: the same four JPEGs decoded once, one copy in GPU memory.
 */
export interface HospitalSurfaceSet {
  wall: LoadedSurface;
  dado: LoadedSurface;
  floor: LoadedSurface;
  ceiling: LoadedSurface;
}

export let hospitalSurfaces: Promise<HospitalSurfaceSet> | null = null;

async function loadSurface(app: pc.Application, surface: SurfaceSet): Promise<LoadedSurface> {
  const [color, normal, rough, ao] = await Promise.all([
    loadTexture(app, surface.color),
    loadTexture(app, surface.normal),
    loadTexture(app, surface.rough),
    surface.ao ? loadTexture(app, surface.ao).catch(() => null) : Promise.resolve(null)
  ]);
  return { color, normal, rough, ao };
}

/** Applies a full PBR set to a shared kit material. UVs are metres, so tiling is 1 / metres. */
function applySurface(material: pc.StandardMaterial, surface: LoadedSurface, metresPerRepeat: number, options: { gloss?: number; metalness?: number; tint?: pc.Color } = {}): void {
  const tiling = new pc.Vec2(1 / metresPerRepeat, 1 / metresPerRepeat);
  material.diffuseMap = surface.color;
  material.diffuseMapTiling = tiling;
  material.normalMap = surface.normal;
  material.normalMapTiling = tiling;
  material.normalMapUv = 0;
  material.glossMap = surface.rough;
  material.glossMapChannel = "r";
  // Poly Haven ships roughness; PlayCanvas gloss is its inverse.
  material.glossInvert = true;
  material.glossMapTiling = tiling;
  material.aoMap = surface.ao;
  material.aoMapUv = 0;
  material.gloss = options.gloss ?? 0.3;
  material.bumpiness = 1;
  material.useMetalness = true;
  material.metalness = options.metalness ?? 0.02;
  if (options.tint) material.diffuse = options.tint;
  material.update();
}

/* ------------------------------------------------------------------------------------------- *
 * Installation.
 * ------------------------------------------------------------------------------------------- */

/**
 * What the shell actually put in the scene, in one line the console keeps.
 *
 * A packaged build strips the harness handle, so every number anyone has taken tonight came from a
 * harness. Console lines survive into production, so these two counts can be read where the player
 * is - and a build that reports a shell of zero meshes is a build that says so out loud instead of
 * looking fine from the outside.
 */
function reportShell(app: pc.Application, phase: string): void {
  let arch = 0;
  let meshes = 0;
  const walk = (node: pc.GraphNode): void => {
    if (/^Arch_/.test(node.name)) arch++;
    const render = (node as pc.Entity).render;
    if (render) meshes += render.meshInstances.length;
    for (const child of node.getChildren()) walk(child);
  };
  walk(app.root);
  const at = typeof performance !== "undefined" ? Math.round(performance.now()) : -1;
  console.info(`[shell] ${phase}: ${arch} arch meshes, ${meshes} mesh instances, at ${at} ms`);
}

export interface ArchitectureHandle {
  /** How many modules the kit placed, for the report and for the PR. */
  readonly modules: number;
  /** What the corridor cost in triangles, read off the merged meshes. */
  triangleCount(): number;
  /** How many draw calls the shell adds: one per building material, plus one per sign. */
  drawCalls(): number;
  destroy(): void;
}

/**
 * Builds the corridor from the kit and hands back a handle. The corridor is the room that is
 * proved first: same camera, same lighting, so the difference is the architecture and nothing else.
 */
/** A room's floor and ceiling, so a prop list can be checked against the room it stands in. */
interface RoomBounds {
  readonly name: string;
  readonly floorY: number;
  readonly ceilingY: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/**
 * Names, prop by prop, anything that is not standing inside the room it was written for. Two faults
 * in two nights were a mesh built at the wrong plane - a corridor floor 32 mm under a box, and
 * sixteen laundry props baked into the ceiling above their own room - and neither showed up in any
 * count of meshes or draw calls. A prop outside its room's floor and ceiling is one line naming the
 * prop, the room, and both heights.
 */
function auditPropsInRoom(room: RoomBounds, specs: readonly PropSpec[]): void {
  for (const spec of specs) {
    const [x, y, z] = spec.position;
    const insideFootprint = x >= room.minX - 0.5 && x <= room.maxX + 0.5 && z >= room.minZ - 0.5 && z <= room.maxZ + 0.5;
    if (!insideFootprint) continue;
    if (y < room.floorY - 0.25 || y > room.ceilingY) {
      console.error(
        `[props] ${spec.model} stands at y ${y.toFixed(2)} in ${room.name}, whose floor is ${room.floorY.toFixed(2)} and ceiling ${room.ceilingY.toFixed(2)}`,
      );
    }
  }
}

export function installHospitalArchitecture(app: pc.Application, level: GrayboxScene, mobile: boolean): ArchitectureHandle {
  const detail: "full" | "cheap" = mobile ? "cheap" : "full";
  const wardMats = createArchitectureMaterials(WARD_PALETTE);
  const serviceMats = createArchitectureMaterials(SERVICE_PALETTE);
  const mats = wardMats;
  const kit = new Kit(app, WARD_PALETTE, wardMats, detail);

  // The old dressing put its own bands and ceiling over the corridor. The kit owns those now: its
  // band edges showed through as a broken horizontal seam at dado height.
  for (const node of [...app.root.find((entity: pc.GraphNode) => /^(Dado_Band|Dado_Edge|Wall_Upper)$/.test(entity.name))]) {
    const position = (node as pc.Entity).getPosition();
    if (Math.abs(position.x) > 1.7 && Math.abs(position.x) < 2.4) node.destroy();
  }
  for (const node of [
    ...app.root.find((entity: pc.GraphNode) =>
      /^(Ceiling_(Beam|Panel|Panel_Hanging|Runner_L|Runner_R)|Door_(Jamb|Lintel)|Sign_(Left|Right)_-?\d+|Drip_(Pole|Base|Bag))$/.test(entity.name)
    )
  ]) {
    node.destroy();
  }

  const half = CORRIDOR.halfWidth;
  const wallX = half + CORRIDOR.wallThickness / 2;
  const end = CORRIDOR.end;
  const ceilingY = CORRIDOR.wallHeight - 0.1;

  // Left wall: three wards. Right wall: two.
  kit.wallRun({
    axis: "z",
    at: -wallX,
    from: -end,
    to: end,
    inward: 1,
    height: CORRIDOR.wallHeight,
    doors: CORRIDOR.wardCenters.map((center) => ({ center, width: CORRIDOR.doorWidth })),
    open: [1],
    rail: true,
    labels: { 0: ["عنبر A"], 1: ["عنبر B"], 2: ["عنبر C"] }
  });
  kit.wallRun({
    axis: "z",
    at: wallX,
    from: -end,
    to: end,
    inward: -1,
    height: CORRIDOR.wallHeight,
    doors: [-10, 0].map((center) => ({ center, width: CORRIDOR.doorWidth })),
    open: [0],
    rail: true,
    // The ward door carries no doorway label: its room code is a plate at 2.62 on the corridor
    // face, added below. A ward letter and a room code on one frame would be two names for one
    // room, and this door is the one the ending leans on.
    //
    // It said «مخزن البياض» - the linen store's name - on the nurses' station's own door, so the
    // corridor told the player a lie about the room behind it. The linen store is the undercroft at
    // z -29.4 where Lilian waits and it has its own geometry. A function plate, not a letter: the
    // ward letters A and B belong to the left wall and C-12 is a code on the right, so a third
    // letter on one room of an already-named side is how the wrong name happened.
    labels: { 1: ["محطة التمريض"] }
  });

  // The end walls the player sees down the corridor.
  kit.wallRun({
    axis: "x",
    at: end + CORRIDOR.wallThickness / 2,
    from: -wallX,
    to: wallX,
    inward: -1,
    height: CORRIDOR.wallHeight,
    doors: []
  });

  // THE WALL ABOVE THE DADO WAS THE LARGEST FLAT THING IN THE BUILDING. Between the capping at
  // 1.245 and the ceiling at 3.3 the corridor walls are 1.9 m of one pale value for thirty metres,
  // and nothing breaks it: no services, no fixings, no marks. A wall in a building that has been
  // used carries the things that were fitted to it and the places where it was repaired, so this
  // puts both on: trunking and conduit at 2.3 and 2.5 with their clips, drops to every door, a
  // duct and its grille, a notice board, a fire action notice by each door, sockets at dado
  // height, a riser where the ducts are, and patched plaster where the duct went in.
  //
  // It costs no draw calls. kit.piece bakes into the shared material batches, so the whole run is
  // about two thousand triangles in materials the corridor already had: no new texture, no new
  // light, nothing the phone has to pay for except vertices it already uploads.
  const innerFace = half - UPPER_THICKNESS;
  const at = (side: 1 | -1, depth: number): number => side * (innerFace - depth / 2 - 0.002);
  const wallServices = (side: 1 | -1, doors: number[]): void => {
    // The wall in runs, with the door openings cut out of it the way the wall itself is cut.
    const gaps: Array<[number, number]> = doors
      .map((center): [number, number] => [center - CORRIDOR.doorWidth / 2 - 0.12, center + CORRIDOR.doorWidth / 2 + 0.12])
      .sort((a, b) => a[0] - b[0]);
    const runs: Array<[number, number]> = [];
    let cursor = -end;
    for (const [a, b] of gaps) {
      if (a - cursor > 0.4) runs.push([cursor, a]);
      cursor = b;
    }
    if (end - cursor > 0.4) runs.push([cursor, end]);

    for (const [a, b] of runs) {
      const mid = (a + b) / 2;
      const len = b - a;
      // Trunking at 2.30 and a conduit above it at 2.52: the two lines that make a wall read as a
      // wall at corridor distance, because they break the pale field along its whole length.
      kit.piece("Corridor_Trunking", new pc.Vec3(0.05, 0.09, len), new pc.Vec3(at(side, 0.05), 2.3, mid), mats.capping);
      // THE LID WAS THE DASHED LINE. A 12 mm polished stainless strip running the corridor's whole
      // length at 2.35 m is under a pixel tall at distance, so it sampled in and out and read as a row
      // of bright ticks along the wall head. Hiding the stainless batch removed the dashes; hiding the
      // capping (the trunking body) did not, which is what pointed here. It is now 22 mm and finished
      // like the trunking it caps, so it reads as a lid with an edge instead of a string of glints.
      kit.piece("Corridor_Trunking_Lid", new pc.Vec3(0.054, 0.022, len), new pc.Vec3(at(side, 0.054), 2.35, mid), mats.capping);
      // A 50 mm conduit with clips the same dull metal as the pipe, not a 28 mm one with brighter
      // stainless saddles every 1.2 m. At 28 mm the conduit was under a pixel wide at corridor
      // distance and the saddles - 42 mm, polished, and wider than the pipe they held - were the only
      // part that survived sampling, so the run read as a string of bright ticks.
      kit.piece("Corridor_Conduit", new pc.Vec3(0.05, 0.05, len), new pc.Vec3(at(side, 0.05), 2.52, mid), mats.pipe);
      for (let z = a + 0.6; z < b - 0.3; z += 1.2) {
        kit.piece("Corridor_Conduit_Clip", new pc.Vec3(0.058, 0.058, 0.03), new pc.Vec3(at(side, 0.058), 2.52, z), mats.pipe);
      }
      // A socket plate at dado height in the middle of the run, with its own face and screws: the
      // small hard-edged things are what stop a wall reading as a painted plane.
      if (len > 1.8) {
        kit.piece("Corridor_Socket", new pc.Vec3(0.022, 0.11, 0.11), new pc.Vec3(at(side, 0.022), 1.34, mid), mats.propEnamel);
        kit.piece("Corridor_Socket_Face", new pc.Vec3(0.006, 0.06, 0.06), new pc.Vec3(at(side, 0.028), 1.34, mid), mats.propSteel);
      }
    }

    // A drop from the conduit to every door, and the junction box where it turns in.
    for (const center of doors) {
      for (const edge of [center - CORRIDOR.doorWidth / 2 - 0.18, center + CORRIDOR.doorWidth / 2 + 0.18]) {
        kit.piece("Corridor_Conduit_Drop", new pc.Vec3(0.028, 1.18, 0.028), new pc.Vec3(at(side, 0.028), 1.93, edge), mats.pipe);
        kit.piece("Corridor_Conduit_Box", new pc.Vec3(0.05, 0.1, 0.1), new pc.Vec3(at(side, 0.05), 1.32, edge), mats.propEnamel);
        // The fire action notice, at the height a person reads it, on the hinge side of the door.
        kit.piece("Corridor_Fire_Notice", new pc.Vec3(0.022, 0.21, 0.15), new pc.Vec3(at(side, 0.022), 1.5, edge), mats.propSignal);
        kit.piece("Corridor_Fire_Notice_Face", new pc.Vec3(0.006, 0.17, 0.11), new pc.Vec3(at(side, 0.028), 1.5, edge), mats.propEnamel);
      }
    }

    // One bay per wall carries the vertical services: a duct from the ceiling with a grille, the
    // riser it comes down, and the patched plaster where it was cut in. A duct is also the only
    // thing on the wall with a shadow of its own at 2.3 m.
    const ductZ = side > 0 ? -5.6 : 5.6;
    kit.piece("Corridor_Duct", new pc.Vec3(0.2, 1.1, 0.36), new pc.Vec3(at(side, 0.2), 2.75, ductZ), mats.propEnamel);
    kit.piece("Corridor_Duct_Collar", new pc.Vec3(0.24, 0.05, 0.4), new pc.Vec3(at(side, 0.24), 2.2, ductZ), mats.capping);
    kit.piece("Corridor_Duct_Grille", new pc.Vec3(0.02, 0.24, 0.28), new pc.Vec3(at(side, 0.212), 2.86, ductZ), mats.propSteel);
    kit.piece("Corridor_Riser", new pc.Vec3(0.05, 2.16, 0.05), new pc.Vec3(at(side, 0.05), 1.14, ductZ + 0.34), mats.pipe);
    kit.piece("Corridor_Riser_Bracket", new pc.Vec3(0.08, 0.03, 0.08), new pc.Vec3(at(side, 0.08), 2.1, ductZ + 0.34), mats.stainless);
    // Repairs, not decoration: three plates of slightly different size and tone, overlapping, the
    // way patched plaster actually looks after a duct has been moved.
    kit.piece("Corridor_Patch_A", new pc.Vec3(0.004, 0.52, 0.78), new pc.Vec3(at(side, 0.004), 1.95, ductZ - 0.5), mats.capping);
    kit.piece("Corridor_Patch_B", new pc.Vec3(0.006, 0.34, 0.46), new pc.Vec3(at(side, 0.006), 1.8, ductZ - 0.22), mats.skirting);
    kit.piece("Corridor_Patch_C", new pc.Vec3(0.008, 0.2, 0.24), new pc.Vec3(at(side, 0.008), 2.06, ductZ - 0.72), mats.capping);

    // A notice board at eye level in the run nearest the station: a frame, a cork face and three
    // sheets, because a bare notice board is a rectangle and a used one is a board.
    const boardZ = side > 0 ? -3.9 : 3.9;
    const boardY = 1.66;
    kit.piece("Corridor_Board_Face", new pc.Vec3(0.03, 0.6, 0.92), new pc.Vec3(at(side, 0.03), boardY, boardZ), mats.propWood);
    kit.piece("Corridor_Board_Top", new pc.Vec3(0.042, 0.05, 1.0), new pc.Vec3(at(side, 0.042), boardY + 0.325, boardZ), mats.skirting);
    kit.piece("Corridor_Board_Bottom", new pc.Vec3(0.042, 0.05, 1.0), new pc.Vec3(at(side, 0.042), boardY - 0.325, boardZ), mats.skirting);
    kit.piece("Corridor_Board_Left", new pc.Vec3(0.042, 0.6, 0.04), new pc.Vec3(at(side, 0.042), boardY, boardZ - 0.48), mats.skirting);
    kit.piece("Corridor_Board_Right", new pc.Vec3(0.042, 0.6, 0.04), new pc.Vec3(at(side, 0.042), boardY, boardZ + 0.48), mats.skirting);
    kit.piece("Corridor_Board_Sheet_1", new pc.Vec3(0.004, 0.2, 0.15), new pc.Vec3(at(side, 0.034), boardY + 0.09, boardZ - 0.22), mats.propEnamel);
    kit.piece("Corridor_Board_Sheet_2", new pc.Vec3(0.004, 0.17, 0.13), new pc.Vec3(at(side, 0.034), boardY + 0.11, boardZ + 0.04), mats.propEnamel);
    kit.piece("Corridor_Board_Sheet_3", new pc.Vec3(0.004, 0.23, 0.16), new pc.Vec3(at(side, 0.034), boardY - 0.12, boardZ + 0.26), mats.propEnamel);
  };
  wallServices(1, [-10, 0]);
  wallServices(-1, [-10, 0, 10]);

  // THE STATION'S FURNITURE WAS THE NEXT SET OF BOXES, and it is the first thing the player sees
  // walking into the station ward: two 2.6 m slabs, one 1.1 m high and one 1.8 m high, with no
  // edge, no top detail and no kick. Joinetry reads by its EDGES - a worktop that oversails the
  // carcass with a nosing under it, a front panel set back beneath, a shadow gap where the top
  // meets the panel, and a plinth held back from the floor - and none of that is geometry the
  // phone cannot afford: it is eleven more boxes in materials the room already has.
  for (const name of ["Station_Desk", "Station_Counter"]) {
    const node = app.root.findByName(name) as pc.Entity | null;
    if (node && node.render) node.render.enabled = false;
  }
  const joineryTop = mats.capping;
  const joineryPanel = mats.propEnamel;
  const joineryPlinth = mats.skirting;
  // Desk: 2.6 x 1.1 x 1.0 at (5.2, 0.55, 0).
  kit.piece("Station_Desk_Plinth", new pc.Vec3(2.44, 0.1, 0.84), new pc.Vec3(5.2, 0.05, 0), joineryPlinth);
  kit.piece("Station_Desk_Carcass", new pc.Vec3(2.56, 0.9, 0.96), new pc.Vec3(5.2, 0.6, 0), joineryPanel);
  kit.piece("Station_Desk_Shadow", new pc.Vec3(2.52, 0.014, 0.9), new pc.Vec3(5.2, 1.045, 0), joineryPlinth);
  kit.piece("Station_Desk_Top", new pc.Vec3(2.74, 0.06, 1.12), new pc.Vec3(5.2, 1.09, 0), joineryTop);
  kit.piece("Station_Desk_Nose_Long_A", new pc.Vec3(2.74, 0.028, 0.028), new pc.Vec3(5.2, 1.062, -0.56), joineryTop);
  kit.piece("Station_Desk_Nose_Long_B", new pc.Vec3(2.74, 0.028, 0.028), new pc.Vec3(5.2, 1.062, 0.56), joineryTop);
  kit.piece("Station_Desk_Nose_End_A", new pc.Vec3(0.028, 0.028, 1.12), new pc.Vec3(3.83, 1.062, 0), joineryTop);
  kit.piece("Station_Desk_Nose_End_B", new pc.Vec3(0.028, 0.028, 1.12), new pc.Vec3(6.57, 1.062, 0), joineryTop);
  // Counter: 2.6 x 1.8 x 0.45 at (5.2, 0.9, 1.9), a tall unit with its face toward the desk.
  kit.piece("Station_Counter_Plinth", new pc.Vec3(2.44, 0.1, 0.3), new pc.Vec3(5.2, 0.05, 1.9), joineryPlinth);
  kit.piece("Station_Counter_Carcass", new pc.Vec3(2.56, 1.6, 0.41), new pc.Vec3(5.2, 0.9, 1.9), joineryPanel);
  kit.piece("Station_Counter_Shadow", new pc.Vec3(2.58, 0.014, 0.42), new pc.Vec3(5.2, 1.75, 1.9), joineryPlinth);
  kit.piece("Station_Counter_Top", new pc.Vec3(2.74, 0.06, 0.56), new pc.Vec3(5.2, 1.79, 1.9), joineryTop);
  // The face frame: two stiles and a mid rail, standing 2 cm proud of the carcass on the desk side.
  kit.piece("Station_Counter_Stile_A", new pc.Vec3(0.07, 1.6, 0.02), new pc.Vec3(3.98, 0.9, 1.675), joineryTop);
  kit.piece("Station_Counter_Stile_B", new pc.Vec3(0.07, 1.6, 0.02), new pc.Vec3(6.42, 0.9, 1.675), joineryTop);
  kit.piece("Station_Counter_Rail", new pc.Vec3(2.56, 0.07, 0.02), new pc.Vec3(5.2, 1.0, 1.675), joineryTop);

  // THE LEVEL'S WARD BEDS STOP RENDERING WHERE THE KIT BUILDS ITS OWN. GrayboxLevel lays two beds
  // per ward cell as a frame, a deck and a linen slab, and the kit builds a real bed at the same
  // coordinates: castors, posts, side and end rails, a deck, a mattress standing proud of it, head
  // and foot boards and a chart board. Both were drawing, which is why the beds read as pale slabs
  // with legs - the detailed bed was inside the simple one. The render is switched off and the
  // entity kept: those entities own the colliders the player walks into and the level's own checks
  // measure them, and destroying them hung the page once.
  let bedsHidden = 0;
  for (const node of [...app.root.find((entity: pc.GraphNode) => /^Bed_(Left|Right)(Back|Front)_/.test(entity.name))]) {
    const entity = node as pc.Entity;
    if (!entity.render) continue;
    entity.render.enabled = false;
    bedsHidden += 1;
  }
  if (bedsHidden > 0) console.info(`[architecture] hid ${bedsHidden} greybox ward bed(s) the kit replaces`);

  // THE CORRIDOR'S SHEET IS THE FLOOR, AND THE BOX UNDER IT IS A COLLIDER THAT HAPPENS TO DRAW. The
  // box's surface is at 0.032 and the sheet is now built at the same height, so the box's render is
  // a duplicate of the floor: same fault as the beds, same fix. The entity and its collider stay -
  // the player walks on the box, and the level's own checks measure it.
  {
    const corridorBox = app.root.findByName("Floor_Corridor") as pc.Entity | null;
    if (corridorBox && corridorBox.render) {
      corridorBox.render.enabled = false;
      console.info("[architecture] hid the corridor floor box; the sheet is the floor");
    }
  }

  // Ceiling field, fittings, services.
  const rect = { minX: -half, maxX: half, minZ: -end, maxZ: end };
  kit.ceiling(rect, ceilingY);
  kit.services(rect, ceilingY);
  // Fittings every 3 m, but the practicals used to be the level's three, one every 9 m. A point
  // light 0.5 m under a ceiling falls off as 1/d squared, so at 4.5 m it delivers about a twentieth
  // of what it delivers at 1 m: the ceiling came out lit in three pools with black stripes between
  // them. A practical every second fitting - 6 m apart with a 9 m range - overlaps the pools
  // without touching intensity, which would only blow the panels harder.
  // ONE FITTING EVERY 6 m, NOT EVERY 3 m. Ten fittings at 3 m with an 8 m range overlapped into a
  // single even wash from wall to wall: no pool, no falloff, no dark stretch, which is exactly what
  // a flat greybox looks like. The corridor now has rhythm - a pool under each fitting, a falloff
  // between them - at the same total light: ten fittings at 0.26 is 2.60, six at 0.43 is 2.58. At
  // balanced only two shadow casters are affordable and the torch takes one, so a fitting every 3 m
  // could never have had a shadow under it anyway; every 6 m is the spacing the budget can render.
  let practicals = 0;
  // DEAD FITTINGS, AND THE EMERGENCY LIGHTING THAT EXPLAINS THEM. A corridor with every fitting
  // working is a hospital at midday. A hospital that has lost its mains runs on battery, and what a
  // player actually sees then is a few lit bays, a run of dead ones, and the green of the emergency
  // fittings doing the work. Three of the five bays are dead - z 6, 0 and -6 - leaving one lit at the
  // spawn end and one at the far end, so the corridor has a rhythm instead of an even wash and the
  // torch has something to be for. A dead fitting is a dark panel that still catches light from its
  // neighbours, never a hole: a black rectangle in a ceiling reads as missing geometry.
  const DEAD_BAYS = new Set([6, 0, -6]);
  const deadPanel = new pc.StandardMaterial();
  deadPanel.diffuse = new pc.Color(0.085, 0.09, 0.095);
  deadPanel.gloss = 0.22;
  deadPanel.useMetalness = false;
  deadPanel.update();
  const emergencyBody = new pc.StandardMaterial();
  emergencyBody.diffuse = new pc.Color(0.1, 0.32, 0.16);
  emergencyBody.emissive = new pc.Color(0.12, 0.75, 0.3);
  emergencyBody.useMetalness = false;
  emergencyBody.gloss = 0.3;
  emergencyBody.update();
  for (let z = end - 3; z > -end + 1; z -= 6) {
    kit.luminaire(new pc.Vec3(0, ceilingY - 0.01, z));
    if (DEAD_BAYS.has(z)) {
      kit.piece("Corridor_DeadPanel", new pc.Vec3(0.96, 0.02, 0.30), new pc.Vec3(0, ceilingY - 0.05, z), deadPanel);
      kit.piece("Corridor_Emergency_Housing", new pc.Vec3(0.07, 0.18, 0.34), new pc.Vec3(-half + 0.06, 2.2, z), emergencyBody);
      // A SPOT, BRIGHT AT THE SOURCE AND SHORT IN REACH. As a point light this was a tint on the
      // room: at 0.35 over 3 m the green spread across the ceiling and the left wall and the corridor
      // started to feel green rather than lit by something green. An emergency luminaire is a bright
      // thing you can see, so it is a spot aimed down the wall it is bolted to - hot at the lens and
      // gone within a couple of metres. Measured at the spawn pose: ceiling median 45 -> 39, frame
      // mean 58.6 -> 56.2, and the green stops washing the lid.
      const emergency = new pc.Entity(`Corridor_Emergency_${z}`);
      emergency.addComponent("light", {
        type: "spot",
        color: new pc.Color(0.2, 0.95, 0.45),
        intensity: 1.6,
        range: 2.6,
        innerConeAngle: 14,
        outerConeAngle: 30,
        castShadows: false
      });
      emergency.setLocalPosition(-half + 0.16, 2.2, z);
      emergency.lookAt(new pc.Vec3(-half + 0.9, 1.1, z));
      app.root.addChild(emergency);
      practicals += 1;
      continue;
    }
    if (practicals % 1 === 0) {
      const lamp = new pc.Entity(`Corridor_Practical_${z}`);
      lamp.addComponent("light", {
        type: "point",
        // 0.78, 0.86, 1 -> 0.95, 0.97, 1 on 1 Jan. Measured: the old literal put blue 28% above red, and a
        // warm albedo under it loses about a fifth of its red, so skin rendered desaturated and cool -
        // which the eye reads as grey-green even with no green light in the room. Still cool, no longer
        // subtracting red from everything warm.
        color: new pc.Color(0.95, 0.97, 1),
        // 0.26, from 0.35, with the level's own CeilingLight_* taken to 0.45 in HospitalLighting:
        // together that is the 0.75 scale in the measurement there, where the torch stops being a
        // detail on an already-lit corridor and starts being the thing that shows you what is ahead.
        // 0.43 -> 1.15 and 9 m -> 11 m on 1 Jan: the owner's opening frames were a dark ceiling
        // grid, because the first corridor was one 0.43 point light and a 0.15 ambient. The fix is
        // the practicals carrying the room, not more ambient - he called the old look flat grey.
        // 1.15 -> 0.5 on 1 Jan, with the corridor fitting raised to carry the bay. Measured at the
        // spawn pose: the two practicals were the room's light source, not its ends' punctuation -
        // killing them took the frame from 57.6 to 12.8. Halved rather than removed: after the
        // thinning's 1.8 survivor gain these read 0.9 and 0.5 in the running scene, which is the
        // pair the owner was shown, and the bright end is still the bright end.
        intensity: 0.5,
        range: Math.max(11, fittingRangeFor(lamp.name)),
        castShadows: false
      });
      lamp.setLocalPosition(0, ceilingY - 0.45, z);
      app.root.addChild(lamp);
    }
    practicals += 1;
  }

  // THE NOTICE BOARD. A corridor wall is where a hospital talks to its staff and its visitors, and
  // the words are the cheapest thing in the building that makes a place feel like a place rather
  // than a set: three notices, in Arabic, on a board at eye height between two ward doors. Paper is
  // inverted - light card with dark ink - because a cork board carries paper, not signage.
  const boardMat = new pc.StandardMaterial();
  boardMat.diffuse = new pc.Color(0.30, 0.22, 0.15);
  boardMat.gloss = 0.06;
  boardMat.useMetalness = false;
  boardMat.update();
  kit.piece("Corridor_NoticeBoard", new pc.Vec3(0.05, 1.05, 0.9), new pc.Vec3(-half + 0.03, 1.55, 3.0), boardMat);
  signPlate(app, ["نظافة الأيدي", "تحمي مرضانا"], new pc.Vec3(-half + 0.075, 1.80, 2.78), 90, { w: 0.34, h: 0.24 }, { invert: true });
  signPlate(app, ["مواعيد الزيارة", "٤ - ٦ مساءً"], new pc.Vec3(-half + 0.075, 1.80, 3.22), 90, { w: 0.34, h: 0.24 }, { invert: true });
  // A ROTA IS A GRID, NOT A PARAGRAPH: four rows of name-and-shift on a wider card read as a rota at
  // a glance, where one sentence in the middle of a plate reads as another notice.
  signPlate(app, ["جدول النوبتجيات", "محمود · ليل", "سارة · نهار", "حسن · ليل"], new pc.Vec3(-half + 0.075, 1.40, 3.0), 90, { w: 0.44, h: 0.34 }, { invert: true });

  // THE EXIT SIGN, in Arabic. Green, lit, and the one thing in a dark corridor that says which way
  // is out: مخرج. It is also the place the game's own language appears on a wall where a player will
  // see it without being told, which is worth more than a label on a door he has to walk up to.
  signPlate(app, ["مخرج"], new pc.Vec3(0, 2.62, -14.88), 0, { w: 0.86, h: 0.3 }, { arrow: "left" });
  const exitGlow = new pc.Entity("Corridor_ExitSign_Light");
  exitGlow.addComponent("light", {
    type: "spot",
    color: new pc.Color(0.2, 0.95, 0.45),
    intensity: 1.2,
    range: 2.2,
    innerConeAngle: 16,
    outerConeAngle: 34,
    castShadows: false
  });
  exitGlow.setLocalPosition(0, 2.55, -14.6);
  exitGlow.lookAt(new pc.Vec3(0, 0.6, -14.2));
  app.root.addChild(exitGlow);

  // The wards were boxes open to the sky: no ceiling meant a void above the dado, a sightline out of
  // the level, and nowhere to hang a fixture, which is why they were dark rooms with nothing in
  // them. Each ward cell now carries the corridor's suspended ceiling, and every ward a player can
  // walk into carries one weak downlight over its beds.
  //
  // The light is deliberately not a room light. The torch is the mechanic - five batteries, two beam
  // presets, a drain rate - so the fixture only gives the room a source when the torch is off. It is
  // a spot, not a point, because a point at this height washes the wall above the dado and that is
  // exactly the reading we do not want: the room should be the floor and the bed, and darkness
  // above it.
  const wardInnerX = half + CORRIDOR.wallThickness / 2;
  const wardOuterX = wardInnerX + CORRIDOR.wardDepth + CORRIDOR.wallThickness / 2;
  const wardHalf = 5 - CORRIDOR.wallThickness / 2;
  const cabinetMat = surfaceMaterial(new pc.Color(0.42, 0.44, 0.42), 0.35, 0.02, "cabinetMat");
  const cabinetTopMat = surfaceMaterial(new pc.Color(0.6, 0.61, 0.58), 0.2, 0.02, "cabinetTopMat");
  const chairMat = surfaceMaterial(new pc.Color(0.2, 0.26, 0.3), 0.45, 0.02, "chairMat");
  const steelMat = surfaceMaterial(new pc.Color(0.5, 0.52, 0.55), 0.55, 0.4, "steelMat");
  // A curtain at 0.46 read as a black slab standing in the room: it faces away from the fitting, so
  // its albedo is the only thing that can make it visible, and there was not enough of it. Pale
  // institutional green, the colour a ward curtain actually is, and light enough that the one
  // working fitting finds its folds.
  const curtainMat = surfaceMaterial(new pc.Color(0.64, 0.7, 0.62), 0.05, 0.02, "curtainMat");
  // The bay curtain hangs with its broad face away from the ward's one working fitting, so it read
  // as a black slab standing in the middle of the room whatever its albedo was. A faint self-lit
  // value is the same instrument the door band and the switch legend use: no light, no draw call,
  // and it is the difference between a curtain and a hole.
  curtainMat.emissive = new pc.Color(0.05, 0.056, 0.05);
  curtainMat.update();
  const binMat = surfaceMaterial(new pc.Color(0.16, 0.17, 0.17), 0.3, 0.02, "binMat");
  const panelMat = surfaceMaterial(new pc.Color(0.55, 0.56, 0.54), 0.25, 0.02, "panelMat");
  // Linen, paper and cork are three more draw calls in this kit, and nothing else: they are the
  // only three surfaces in the room that are not already painted. Linen is deliberately matte and
  // a shade warmer than the walls, so a mattress does not read as another painted box.
  const linenMat = surfaceMaterial(new pc.Color(0.78, 0.78, 0.73), 0.04, 0.02, "linenMat");
  const paperMat = surfaceMaterial(new pc.Color(0.88, 0.88, 0.85), 0.06, 0.02, "paperMat");
  const corkMat = surfaceMaterial(new pc.Color(0.33, 0.26, 0.2), 0.08, 0.02, "corkMat");
  // A patient is the one thing in the room that is not building material. Two more surfaces:
  // skin, and a monitor face. The face is emissive material, not a light - it costs a draw call
  // and no light slot, which is the whole rule for this pass.
  const screenMat = surfaceMaterial(new pc.Color(0.06, 0.16, 0.13), 0.5, 0.02, "screenMat");
  screenMat.emissive = new pc.Color(0.1, 0.34, 0.26);
  screenMat.update();

  const housingMat = new pc.StandardMaterial();
  housingMat.name = "wardHousing";
  housingMat.diffuse = new pc.Color(0.07, 0.075, 0.08);
  housingMat.gloss = 0.35;
  housingMat.update();

  const wardCells: { side: -1 | 1; centre: number; lit: boolean }[] = [
    { side: -1, centre: -10, lit: true },
    { side: -1, centre: 0, lit: true },
    { side: -1, centre: 10, lit: true },
    { side: 1, centre: -10, lit: true },
    { side: 1, centre: 0, lit: true },
    // The right-hand cell at z 10 has no door: sealed, so it gets a ceiling and no fixture.
    { side: 1, centre: 10, lit: false }
  ];
  /**
   * A bed, built from kit pieces: castors, four posts, side and end rails, a deck, a mattress, a
   * sheet turned over the foot half, a pillow, head and foot boards, a chart board on the foot rail
   * and an overbed table. `hz` is which end of the bed the head is at.
   *
   * The level's greybox bed is two boxes - a plinth and a slab - and a plinth is the one thing a
   * hospital bed is not. This replaces the geometry; the level keeps its collider.
   */
  const bedAt = (bx: number, bz: number, hz: 1 | -1, occupied = false): void => {
    const head = bz + hz * 1.06;
    const foot = bz - hz * 1.06;
    // Castors, four posts, side and end rails, then the deck the mattress sits on.
    for (const [cx, cz] of [[-0.4, -0.95], [-0.4, 0.95], [0.4, -0.95], [0.4, 0.95]] as [number, number][]) {
      kit.piece("Ward_Bed_Castor", new pc.Vec3(0.09, 0.1, 0.09), new pc.Vec3(bx + cx, 0.05, bz + cz), binMat);
      kit.piece("Ward_Bed_Post", new pc.Vec3(0.06, 0.34, 0.06), new pc.Vec3(bx + cx, 0.27, bz + cz), steelMat);
    }
    for (const sx of [-0.45, 0.45]) {
      kit.piece("Ward_Bed_SideRail", new pc.Vec3(0.05, 0.13, 2.06), new pc.Vec3(bx + sx, 0.44, bz), steelMat);
    }
    for (const sz of [-1.02, 1.02]) {
      kit.piece("Ward_Bed_EndRail", new pc.Vec3(0.85, 0.13, 0.05), new pc.Vec3(bx, 0.44, bz + sz), steelMat);
    }
    kit.piece("Ward_Bed_Deck", new pc.Vec3(0.86, 0.06, 1.98), new pc.Vec3(bx, 0.52, bz), cabinetMat);
    kit.piece("Ward_Bed_Mattress", new pc.Vec3(0.86, 0.19, 1.96), new pc.Vec3(bx, 0.645, bz), linenMat);
    // The sheet hangs 3 cm past the mattress on each side, which is what makes a mattress a bed.
    kit.piece("Ward_Bed_Sheet", new pc.Vec3(0.9, 0.03, 1.2), new pc.Vec3(bx, 0.745, bz - hz * 0.36), paperMat);
    // CLOTH. A hospital bed in an evacuation is not made: a pillow that is not square to the
    // mattress and a blanket pushed down towards the foot in three loose folds say "people were
    // here" better than any amount of wall detail, and it is four boxes. The fold steps are what
    // make it read as cloth rather than as another slab - three heights, two slight side offsets.
    kit.piece("Ward_Bed_Pillow", new pc.Vec3(0.5, 0.1, 0.3), new pc.Vec3(bx + 0.06, 0.73, head - hz * 0.3), paperMat);
    for (const [i, dz] of [-0.34, 0.0, 0.34].entries()) {
      kit.piece(
        "Ward_Bed_Blanket",
        new pc.Vec3(0.9 - i * 0.03, 0.05 + (i % 2) * 0.025, 0.36),
        new pc.Vec3(bx + (i - 1) * 0.015, 0.775 + (i % 2) * 0.025, bz - hz * 0.46 + dz),
        curtainMat
      );
    }
    kit.piece("Ward_Bed_Headboard", new pc.Vec3(0.95, 0.62, 0.06), new pc.Vec3(bx, 0.78, head), cabinetTopMat);
    kit.piece("Ward_Bed_Footboard", new pc.Vec3(0.95, 0.44, 0.06), new pc.Vec3(bx, 0.65, foot), cabinetTopMat);
    // The chart board on the foot rail, where a nurse reads it standing at the foot of the bed.
    kit.piece("Ward_Chart_Board", new pc.Vec3(0.34, 0.42, 0.03), new pc.Vec3(bx, 1.0, foot - hz * 0.06), paperMat);
    kit.piece("Ward_Chart_Clip", new pc.Vec3(0.12, 0.05, 0.05), new pc.Vec3(bx, 1.18, foot - hz * 0.06), steelMat);

    // Side rails at the head half of the bed, both sides: the thing that stops a patient rolling
    // out, and the shape that makes a bed read as a bed from across a dark room.
    for (const sx of [-0.47, 0.47]) {
      kit.piece("Ward_Bed_RailTop", new pc.Vec3(0.04, 0.04, 1.0), new pc.Vec3(bx + sx, 0.95, bz + hz * 0.42), steelMat);
      kit.piece("Ward_Bed_RailMid", new pc.Vec3(0.03, 0.03, 1.0), new pc.Vec3(bx + sx, 0.82, bz + hz * 0.42), steelMat);
      for (const rz of [-0.48, 0.48]) {
        kit.piece("Ward_Bed_RailPost", new pc.Vec3(0.04, 0.26, 0.04), new pc.Vec3(bx + sx, 0.82, bz + hz * 0.42 + rz), steelMat);
      }
    }

    // A patient in one bed, on this project terms: geometry only. A body under the sheet, a foot
    // lump, and a head on the pillow. Five boxes, and worth more than every prop in the room,
    // because it makes the room occupied and the thing in the corridor matter.
    if (occupied) {
      // THE SHEET, not a body wearing a sheet. The shape the eye reads is the sheet's own outline:
      // a crown over the head, a dip at the neck, the widest point at the shoulders, a chest, a
      // waist, the hips, a rise over the knees, a long low run down the shins, and two tents where
      // the toes push up. Thirteen sections, lofted, smooth normals, 336 triangles - and one
      // surface, which is the point. Nineteen boxes did not read as a person; they read as broken
      // geometry, and the fix was fewer primitives, not more.
      //
      // The head is under the sheet. There is no face to get wrong, the silhouette stays one form,
      // and a covered patient in a dark ward is the right image for this room. If the story needs
      // this person to sit up and speak, the sheet comes off the head and the face becomes a job.
      const mattressTop = 0.735;
      const drape = (sections: DrapeSection[]): void => {
        kit.form(paperMat, drapeSurface(bx, mattressTop, sections.map((section) => ({ ...section, z: head - hz * section.z }))));
      };
      drape([
        { z: 0.06, w: 0.16, h: 0.1, skirt: 0.05 },
        { z: 0.12, w: 0.24, h: 0.26, skirt: 0.08 },
        { z: 0.22, w: 0.28, h: 0.32, skirt: 0.1 },
        { z: 0.3, w: 0.3, h: 0.3, skirt: 0.12 },
        { z: 0.38, w: 0.34, h: 0.24, skirt: 0.13 },
        { z: 0.5, w: 0.54, h: 0.3, skirt: 0.15 },
        { z: 0.68, w: 0.52, h: 0.28, skirt: 0.15 },
        { z: 0.92, w: 0.46, h: 0.22, skirt: 0.15 },
        { z: 1.14, w: 0.48, h: 0.24, skirt: 0.15 },
        { z: 1.42, w: 0.46, h: 0.26, skirt: 0.15 },
        { z: 1.66, w: 0.42, h: 0.18, skirt: 0.14 },
        { z: 1.86, w: 0.38, h: 0.2, skirt: 0.12, toe: 0.35 },
        { z: 1.98, w: 0.34, h: 0.16, skirt: 0.1, toe: 0.3 },
        { z: 2.06, w: 0.26, h: 0.08, skirt: 0.06 }
      ]);
      // The pillow, deformed: two bolsters and a low basin between them where the head presses in.
      // A pillow that stays a perfect box under a head is the thing that gives away an empty bed.
      kit.piece("Patient_Pillow_Base", new pc.Vec3(0.54, 0.07, 0.3), new pc.Vec3(bx, 0.765, head - hz * 0.2), linenMat);
      for (const sx of [-0.17, 0.17]) {
        kit.piece("Patient_Pillow_Bolster", new pc.Vec3(0.18, 0.07, 0.28), new pc.Vec3(bx + sx, 0.83, head - hz * 0.2), paperMat);
      }
      kit.piece("Patient_Pillow_Basin", new pc.Vec3(0.2, 0.03, 0.24), new pc.Vec3(bx, 0.795, head - hz * 0.2), linenMat);
    }

    // The overbed table, at the foot of the bed: the object that says someone lies here.
    kit.piece("Ward_Overbed_Base", new pc.Vec3(0.38, 0.04, 0.38), new pc.Vec3(bx, 0.02, foot - hz * 0.55), steelMat);
    kit.piece("Ward_Overbed_Column", new pc.Vec3(0.05, 0.9, 0.05), new pc.Vec3(bx, 0.47, foot - hz * 0.55), steelMat);
    kit.piece("Ward_Overbed_Top", new pc.Vec3(0.72, 0.04, 0.46), new pc.Vec3(bx, 0.94, foot - hz * 0.55), cabinetTopMat);
  };

  /**
   * THE WARD'S LIGHTING IS FAILING, and that is the room's character, not its defect.
   *
   * Four fittings at one value in a 6.8 m deep room is underlit by arithmetic: the player walked into
   * a room where every surface was the same nothing. Unequal fittings do three things at once - they
   * are more frightening than a uniformly dim room, they give the eye edges to find, and they put
   * pools of light where objects are. The cell the player enters (side 1, centre 0) is the one that
   * works, because a room you cannot see at all is not atmospheric, it is broken.
   */
  // THE TWO CELLS THE PLAYER WALKS THROUGH ARE LIT AT DOUBLE, the two he passes are not.
  //
  // Measured on 30 Dec with the torch suppressed, at the pose a player stands in: the middle right
  // cell's fitting at 0.34 was 13 levels of the 41.5 the floor beside its bed reads - 46% of the
  // room's light, the rest of it spill through the doorway. So the fitting was never decorative and
  // the room was not under-lit by a rounding error: 0.34 inverse-square from 3.1 m is simply a small
  // number. Doubling is the smallest change that makes the fitting the dominant term in the room it
  // belongs to instead of about half of it, and it keeps a 6.5:1 ratio against the abandoned cells
  // at 0.1, which is what keeps this a failing ward and not a lit one. The dead cell stays dead.
  //
  // Do not lift these further without re-shooting the pair: the contrast between a live cell, an
  // abandoned cell and a cell with no light is the whole character of this room.
  // CUT ON 1 JAN, every level together so the live/abandoned/dead ratio above survives. The ward was
  // reading twice as bright as it should: frame mean 99.4 with the floor band at 88.9, against a
  // target of the fifties and forties. That brightness was also the clipping - with the ceiling
  // thinning paired and the bounce capped at 0.4 of its fitting, 0.73% of the frame was still fully
  // white, which is the room being over-driven and not the cap being too generous. At 0.33/0.07 the
  // build measured mean 63.3 and floor 60.5 with the clipped share down to 0.20%, still a band
  // bright, so the levels came down once more to here.
  const wardFitting: Record<string, { level: number; dead?: boolean }> = {
    "1:0": { level: 0.26 },
    "1:-10": { level: 0.11 },
    "-1:-10": { level: 0.26 },
    "-1:0": { level: 0, dead: true },
    "-1:10": { level: 0.08 },
    "1:10": { level: 0.08 }
  };

  for (const cell of wardCells) {
    const wardRect = {
      minX: cell.side === -1 ? -wardOuterX : wardInnerX,
      maxX: cell.side === -1 ? -wardInnerX : wardOuterX,
      minZ: cell.centre - wardHalf,
      maxZ: cell.centre + wardHalf
    };
    kit.ceiling(wardRect, ceilingY);
    // THE WARD'S WALLS WERE STILL THE LEVEL'S BOXES, and that is the whole difference between this
    // room and the corridor. wallRun lays skirting, a tiled dado, its capping and a painted upper
    // wall on ONE face, and until now the only faces that had it were the corridor's: so the
    // corridor read as a hospital and every room off it read as a diagram of one. Each cell now
    // gets its own three sides clad, plus the ward face of the corridor wall, which is the bare
    // back of the corridor's run.
    //
    // The corridor side is cut for the door and builds no door set of its own (noDoorSet): the
    // corridor's run already put a lining, a leaf, a kick plate and a lever in that opening, and a
    // second set would be two doors in one hole. The lining is 0.3 m deep, so it reads from this
    // side of the opening as well, which is what a lined reveal looks like.
    const innerX = cell.side * wardInnerX;
    const outerX = cell.side * wardOuterX;
    const spanFrom = Math.min(innerX, outerX);
    const spanTo = Math.max(innerX, outerX);
    const cellFrom = cell.centre - wardHalf;
    const cellTo = cell.centre + wardHalf;
    const divider = wardHalf + CORRIDOR.wallThickness / 2;
    kit.wallRun({
      axis: "z", at: innerX, from: cellFrom, to: cellTo, inward: cell.side, height: CORRIDOR.wallHeight,
      doors: cell.lit ? [{ center: cell.centre, width: CORRIDOR.doorWidth }] : [],
      noDoorSet: true
    });
    kit.wallRun({ axis: "z", at: outerX, from: cellFrom, to: cellTo, inward: cell.side === 1 ? -1 : 1, height: CORRIDOR.wallHeight, doors: [] });
    // The two dividers, each clad from this cell's side. The neighbouring cell clads the other
    // face, which is why a divider between two wards is two runs and not one box with two skins.
    kit.wallRun({ axis: "x", at: cell.centre - divider, from: spanFrom, to: spanTo, inward: 1, height: CORRIDOR.wallHeight, doors: [] });
    kit.wallRun({ axis: "x", at: cell.centre + divider, from: spanFrom, to: spanTo, inward: -1, height: CORRIDOR.wallHeight, doors: [] });
    if (!cell.lit) continue;
    // C-12: the room the documents name and the player can open. It is a ward with everything
    // taken out of it - the bed, the curtains, the chair, the locker - and three things left: a
    // worn rectangle on the floor where the bed stood, the bedside handset hanging off its cord at
    // the head of that rectangle, and the call panel by the door. The bed itself is downstairs in
    // the laundry, and the player is meant to work that out himself.
    const c12 = cell.side === 1 && cell.centre === -10;
    if (c12) {
      kit.luminaire(new pc.Vec3(cell.side * (wardOuterX - 1.2), ceilingY - 0.01, cell.centre));
      // THE ROOM'S LUMINAIRE HAD NO LIGHT BEHIND IT. C-12 is the one cell that leaves this block
      // early, and the lamp is created at the bottom of the block - so the room three documents
      // name, and the one the ending leans on, was the only ward cell with a fitting and nothing
      // in it. A frame shot from its doorway came back uniformly black, 2.1 KB, and could not be
      // told apart from a missing room. Dim is scarier than unlit: unlit is unreadable, and
      // unreadable is just dark. Same parameters as every other cell's fitting, at the level the
      // outer cells carry, so the room reads as a ward with its lights on low rather than a hole.
      const c12Lamp = new pc.Entity(`WardDownlight_${cell.side}_${cell.centre}`);
      c12Lamp.addComponent("light", {
        type: "point",
        color: new pc.Color(0.95, 0.97, 1),
        // halved with the rest of the ward on 1 Jan - see wardFitting for the measurement
        intensity: 0.05,
        range: 9,
        castShadows: true,
        shadowResolution: 512,
        falloffMode: pc.LIGHTFALLOFF_INVERSESQUARED
      });
      c12Lamp.setLocalPosition(cell.side * (wardOuterX - 1.2), ceilingY - 0.2, cell.centre);
      app.root.addChild(c12Lamp);
      const wornX = cell.side * (wardOuterX - 0.9);
      kit.piece("C12_Worn_Floor", new pc.Vec3(1.02, 0.012, 2.14), new pc.Vec3(wornX, 0.008, cell.centre + 2.6), cabinetMat);
      kit.piece("C12_Worn_Floor", new pc.Vec3(1.02, 0.012, 2.14), new pc.Vec3(wornX, 0.008, cell.centre - 2.6), cabinetMat);
      // The handset, off the hook, hanging on its coiled cord.
      const handX = cell.side * (wardOuterX - CORRIDOR.wallThickness / 2 - 0.03);
      // A handset alone at five metres is a thin mark on a dark wall. What made it visible in a
      // real ward was never the handset: it was the brushed cradle plate behind it catching
      // whatever light is in the room, and a pale cord hanging in a loop. The handset keeps its
      // true size - a phone the size of a brick would be worse than a phone that does not read.
      const handZ = cell.centre + 3.66;
      // The wall behind it measures 213, 249, 255 inside the torch pool - the blue channel is
      // clipped. A bright plate against a saturated wall has nowhere to go, so the plate is DARK:
      // a near-black rectangle is the highest-contrast object a blown wall can have, and the
      // handset then reads as a light shape across it.
      kit.piece("C12_Cradle", new pc.Vec3(0.025, 0.34, 0.14), new pc.Vec3(handX, 1.24, handZ), surfaceMaterial(new pc.Color(0.06, 0.06, 0.07), 0.45, 0.3, "c12Cradle"));
      kit.piece("C12_Handset", new pc.Vec3(0.05, 0.26, 0.09), new pc.Vec3(handX - 0.035, 1.12, handZ), cabinetTopMat);
      kit.piece("C12_Cord_Drop", new pc.Vec3(0.012, 0.16, 0.012), new pc.Vec3(handX - 0.02, 1.3, handZ + 0.05), panelMat);
      kit.piece("C12_Cord_Loop", new pc.Vec3(0.012, 0.012, 0.13), new pc.Vec3(handX - 0.02, 1.06, handZ + 0.11), panelMat);
      kit.piece("C12_Cord_Rise", new pc.Vec3(0.012, 0.14, 0.012), new pc.Vec3(handX - 0.02, 1.29, handZ + 0.17), panelMat);
      kit.piece("C12_Call_Panel", new pc.Vec3(0.05, 0.2, 0.13), new pc.Vec3(handX, 1.6, cell.centre + 3.66), panelMat);
      continue;
    }
    const fit = wardFitting[`${cell.side}:${cell.centre}`] ?? { level: 0.05 };
    // A dead fitting keeps its housing and loses its diffuser: a dark rectangle in the grid where a
    // panel should be, which is the single most recognisable thing about a failing ward ceiling.
    if (fit.dead) {
      kit.piece("Luminaire_Dead_Shell", new pc.Vec3(0.62, 0.1, 0.62), new pc.Vec3(cell.side * (wardOuterX - 1.2), ceilingY - 0.01, cell.centre), cabinetMat);
      kit.piece("Luminaire_Dead_Panel", new pc.Vec3(0.54, 0.014, 0.54), new pc.Vec3(cell.side * (wardOuterX - 1.2), ceilingY - 0.055, cell.centre), cabinetMat);
    }
    // Over the beds, not over the middle of the room: the beds sit against the outer wall, and a
    // fitting in the centre would light the empty floor between the door and the beds instead.
    // Over the beds, which is what the comment always claimed and the arithmetic never did: the
    // bed centre is at wardOuterX - 0.9, so a fitting at -2.8 sat 1.9 m to the inner side of it and
    // 3.05 m from the mattress, where inverse-square turns 0.55 into about 0.06. A patient under a
    // sheet was invisible to anyone who did not happen to point a torch at the bed. At -1.2 the
    // fitting is 0.3 m from the bed centre line and 2.5 m from the mattress.
    const lampX = cell.side * (wardOuterX - 1.2);
    if (!fit.dead) kit.luminaire(new pc.Vec3(lampX, ceilingY - 0.01, cell.centre));
    // A downlight: a point light inside a shallow housing that is open only at the bottom.
    //
    // THE NEAR-PLANE THEORY IS DEAD, measured: the housing was widened from 0.44 to 0.60 so the
    // cheeks sat half a metre from the light, and the frame changed by 1.62% of its pixels - all of
    // them inside the housing's own silhouette, with the ceiling a metre away identical to two
    // decimal places (71.83 both). A shadow camera clipping the cheeks out would have widened the
    // pool when the cheeks moved out of it. Nothing moved, because there is no shadow pass at all.
    //
    // WHY THREE OF THE FOUR DO NOT CAST, corrected: it is not a missing shadow-caster list. All
    // four lamps below are created with castShadows true, RenderQuality's collectCasters picks up
    // any light that asks for shadows itself, and refreshCasters re-runs as the scene changes - so
    // all four are in the list. What decides is the tier BUDGET: one caster at balanced and low,
    // five at high, ranked by distance from the camera. In the corridor the nearest caster is a
    // ceiling fitting; walk into a ward and the nearest is that ward's downlight, which is the one
    // the earlier probe caught casting. So the room a player is standing in is the room that gets
    // its shadow, and the three that are not casting are three rooms he is not in.
    //
    // THE HOUSING STILL DOES NOT SHAPE THE LIGHT: with the fitting at 3.0 the floor under it went
    // 61.6 to 250.6 and the wall above the dado 26.0 to 225.6, with no occlusion anywhere. That
    // measurement is confounded - at 3.0 the light also lit the room through the ceiling - so treat
    // it as "the housing is not a shade", not as "shadows do not work here".
    const lampY = ceilingY - 0.2;
    const housingSide = 0.44;
    const housingDepth = 0.28;
    for (const [dx, dz, sx, sz] of [
      [-1, 0, 0.03, 1],
      [1, 0, 0.03, 1],
      [0, -1, 1, 0.03],
      [0, 1, 1, 0.03]
    ] as [number, number, number, number][]) {
      const cheek = new pc.Entity(`WardHousing_${cell.side}_${cell.centre}_${dx}_${dz}`);
      cheek.addComponent("render", { type: "box", material: housingMat, castShadows: true });
      cheek.setLocalScale(housingSide * sx, housingDepth, housingSide * sz);
      cheek.setPosition(lampX + (dx * housingSide) / 2, lampY + housingDepth / 2, cell.centre + (dz * housingSide) / 2);
      app.root.addChild(cheek);
    }
    const cap = new pc.Entity(`WardHousingCap_${cell.side}_${cell.centre}`);
    cap.addComponent("render", { type: "box", material: housingMat, castShadows: true });
    cap.setLocalScale(housingSide, 0.03, housingSide);
    cap.setPosition(lampX, lampY + housingDepth, cell.centre);
    app.root.addChild(cap);

    if (!fit.dead) {
    const lamp = new pc.Entity(`WardDownlight_${cell.side}_${cell.centre}`);
    lamp.addComponent("light", {
      type: "point",
      color: new pc.Color(0.95, 0.97, 1),
      // 0.55, not 3.0: at 3.0 the housing did nothing (see below) and the room measured 250 under the
      // fitting and 225 on the wall above the dado. At 0.55 the floor under the fitting lifts by
      // about 35 and the wall above the dado by about 35, which is the honest price of a bare point
      // light in a room this size - see the note on the housing.
      // 0.12, down from 1.0 in two cuts. Measured with the torch off at the ward pose, 0.4 still
      // left the room readable wall to wall, so the fixture is the term that goes - not the bounce
      // (27 of 128 at the doorway) and not the ambient (1.1 of 128).
      // Per cell, not per room: see wardFitting. The range was 5.5 m in a room 6.8 m deep, so the
      // far half of every ward was lit by nothing at all - underlit by arithmetic, not by taste.
      intensity: fit.dead ? 0 : fit.level,
      range: 9,
      castShadows: true,
      shadowResolution: 512,
      falloffMode: pc.LIGHTFALLOFF_INVERSESQUARED
    });
    lamp.setLocalPosition(lampX, lampY, cell.centre);
    app.root.addChild(lamp);
    }

    // Furniture, because a ward with a ceiling and nothing in it is the most obviously fake room in
    // the building: there were beds and a patient is meant to be lying in one. All of this is
    // geometry the existing lighting reads - no new lights, since the light count is the frame cost
    // and a prop is not. Every piece is a kit piece, so it merges into the same batches as the walls.
    const bedZ = [-2.6, 2.6];
    // The outer wall is centred on wardOuterX and 0.3 thick, so its inner face is at wardOuterX - 0.15.
    // Anything hung on it goes in front of that face, not at wardOuterX: the first pass put the call
    // panels 0.02 from the wall's centre line, which is 0.13 inside the plaster, and they were never
    // visible in any frame. `wallOut(depth)` is a point `depth` metres in front of that face.
    const faceOuter = cell.side * (wardOuterX - CORRIDOR.wallThickness / 2);
    const wallOut = (depth: number): number => faceOuter - cell.side * depth;
    const bedX = cell.side * (wardOuterX - 0.9);
    // The dividers only exist at z = +-5, so each ward has one divider and one end wall: hang the
    // wall furniture on whichever of the two is the divider.
    const dividerFaceZ = cell.centre > 0 ? cell.centre - wardHalf : cell.centre + wardHalf;

    // Bedside cabinet between the two beds, against the outer wall.
    // A bedside locker, not a box: a body on a plinth, a door with a gap round it, a handle, a top.
    // The gap and the handle are what make it read as furniture rather than as a painted block.
    const lockX = wallOut(0.26);
    kit.piece("Ward_Locker_Body", new pc.Vec3(0.42, 0.66, 0.5), new pc.Vec3(lockX, 0.45, cell.centre), cabinetMat);
    kit.piece("Ward_Locker_Plinth", new pc.Vec3(0.34, 0.1, 0.42), new pc.Vec3(lockX, 0.05, cell.centre), binMat);
    kit.piece("Ward_Locker_Top", new pc.Vec3(0.48, 0.04, 0.56), new pc.Vec3(lockX, 0.8, cell.centre), cabinetTopMat);
    // The door sits 1 cm proud of the body, so it has a shadow line all the way round.
    kit.piece("Ward_Locker_Door", new pc.Vec3(0.34, 0.56, 0.02), new pc.Vec3(lockX - cell.side * 0.22, 0.47, cell.centre), cabinetTopMat);
    kit.piece("Ward_Locker_Handle", new pc.Vec3(0.03, 0.14, 0.03), new pc.Vec3(lockX - cell.side * 0.24, 0.5, cell.centre + 0.12), steelMat);
    // A drawer above the door, which is what a locker has.
    kit.piece("Ward_Locker_Drawer", new pc.Vec3(0.34, 0.1, 0.02), new pc.Vec3(lockX - cell.side * 0.22, 0.7, cell.centre), cabinetTopMat);
    // A jug and a beaker on it, because a cabinet with a bare top reads as a box.
    kit.piece("Ward_Cabinet_Jug", new pc.Vec3(0.12, 0.18, 0.12), new pc.Vec3(wallOut(0.24), 0.85, cell.centre - 0.12), paperMat);
    kit.piece("Ward_Cabinet_Beaker", new pc.Vec3(0.07, 0.1, 0.07), new pc.Vec3(wallOut(0.24), 0.81, cell.centre + 0.1), paperMat);

    // C-12 is the right-hand ward at centre -10 and it is deliberately empty: the level skips its
    // bed colliders and this skips the bed and the chair, so the room has the worn rectangle on the
    // floor where they stood and nothing standing in it.
    if (cell.centre === -10 && cell.side === 1) continue;
    for (const dz of bedZ) {
      const z = cell.centre + dz;
      // The head of the bed faces the outer end of the ward and the foot the middle, so the two beds
      // read as a pair rather than as two blocks lying the same way.
      const hz: 1 | -1 = dz > 0 ? 1 : -1;
      const head = z + hz * 1.06;

      // One bed in the middle ward has somebody in it.
      const occupied = cell.centre === 0 && cell.side === -1 && dz > 0;
      bedAt(bedX, z, hz, occupied);

      // A chair at the inner side of each bed.
      const chairX = bedX - cell.side * 1.15;
      kit.piece("Ward_Chair_Seat", new pc.Vec3(0.44, 0.05, 0.44), new pc.Vec3(chairX, 0.45, z + hz * 0.9), chairMat);
      kit.piece("Ward_Chair_Back", new pc.Vec3(0.05, 0.5, 0.44), new pc.Vec3(chairX - cell.side * 0.21, 0.72, z + hz * 0.9), chairMat);
      for (const [lx, lz] of [[-0.17, -0.17], [-0.17, 0.17], [0.17, -0.17], [0.17, 0.17]] as [number, number][]) {
        kit.piece("Ward_Chair_Leg", new pc.Vec3(0.04, 0.45, 0.04), new pc.Vec3(chairX + lx, 0.225, z + hz * 0.9 + lz), steelMat);
      }

      // The drip stand at the head of the bed, with a bag on the hook.
      const dripX = bedX + cell.side * 0.62;
      const dripZ = head + hz * 0.3;
      kit.piece("Ward_Drip_Base", new pc.Vec3(0.34, 0.03, 0.34), new pc.Vec3(dripX, 0.02, dripZ), steelMat);
      kit.piece("Ward_Drip_Pole", new pc.Vec3(0.035, 1.85, 0.035), new pc.Vec3(dripX, 0.95, dripZ), steelMat);
      kit.piece("Ward_Drip_Hook", new pc.Vec3(0.03, 0.03, 0.26), new pc.Vec3(dripX, 1.86, dripZ - hz * 0.11), steelMat);
      // The bag is a bag: 14 cm across, hanging from the hook, with a line running down to the bed.
      kit.piece("Ward_Drip_Bag", new pc.Vec3(0.14, 0.3, 0.06), new pc.Vec3(dripX, 1.66, dripZ - hz * 0.16), paperMat);
      kit.piece("Ward_Drip_Line", new pc.Vec3(0.012, 0.9, 0.012), new pc.Vec3(dripX, 1.1, dripZ - hz * 0.16), paperMat);

      // A monitor on its own stand at the head of the bed. Its face is emissive material, not a
      // light: one draw call, no light slot.
      const monX = bedX - cell.side * 0.15;
      const monZ = head + hz * 0.5;
      kit.piece("Ward_Monitor_Base", new pc.Vec3(0.3, 0.03, 0.3), new pc.Vec3(monX, 0.02, monZ), steelMat);
      kit.piece("Ward_Monitor_Pole", new pc.Vec3(0.05, 1.3, 0.05), new pc.Vec3(monX, 0.65, monZ), steelMat);
      // THE SCREEN FACES THE ROOM, and it was not. The case was 0.34 wide in X and 0.10 deep in Z,
      // with the screen plate 0.29 wide in X and 0.02 thick in Z, pushed 0.06 out along X. That put
      // the plate's face inside the case - invisible from every angle - and its edge 3.5 cm out
      // past the case's side, where it glowed: in the ward frame the monitor showed up as a 3 px
      // sliver of pure screenMat emissive (26, 87, 67 - the material's 0.10, 0.34, 0.26 at full
      // strength) and no screen at all. The case is now the thin one and the plate sits 1 cm proud
      // of its face, facing the room.
      kit.piece("Ward_Monitor_Case", new pc.Vec3(0.1, 0.26, 0.34), new pc.Vec3(monX, 1.4, monZ), cabinetMat);
      kit.piece("Ward_Monitor_Screen", new pc.Vec3(0.02, 0.2, 0.29), new pc.Vec3(monX - cell.side * 0.06, 1.4, monZ), screenMat);

      // Tubes, on the one bed that has a patient in it. A bed with tubes in it reads as a patient;
      // a bed with a body on it reads as a prop. Axis-aligned boxes, no new material.
      if (occupied) {
        const chestZ = head - hz * 0.9;
        // Oxygen, in four joined lengths: down from the outlet at 1.4, along the wall at 1.0, out
        // over the bed at 1.0, then down onto the chest at 0.86. The first attempt ran the wall
        // length at 1.14 with a 0.26 drop that never reached the outlet, and stopped the last drop
        // 3 cm above the chest - in the frame it read as two white sticks standing over the bed.
        // Every joint below shares its coordinate with the piece it meets.
        const tubeX = wallOut(0.14);
        const panelZ = head - hz * 0.12;
        kit.piece("Ward_Oxygen_Tube", new pc.Vec3(0.02, 0.4, 0.02), new pc.Vec3(tubeX, 1.2, panelZ), paperMat);
        kit.piece("Ward_Oxygen_Tube", new pc.Vec3(0.02, 0.02, Math.abs(panelZ - chestZ)), new pc.Vec3(tubeX, 1.0, (panelZ + chestZ) / 2), paperMat);
        kit.piece("Ward_Oxygen_Tube", new pc.Vec3(Math.abs(bedX - tubeX), 0.02, 0.02), new pc.Vec3((bedX + tubeX) / 2, 1.0, chestZ), paperMat);
        kit.piece("Ward_Oxygen_Tube", new pc.Vec3(0.02, 0.16, 0.02), new pc.Vec3(bedX, 0.93, chestZ), paperMat);
        // The monitor lead: from the case at 1.4 down to 1.0, across to the chest, down onto it.
        kit.piece("Ward_Monitor_Lead", new pc.Vec3(0.015, 0.4, 0.015), new pc.Vec3(monX, 1.2, monZ), binMat);
        kit.piece("Ward_Monitor_Lead", new pc.Vec3(0.015, 0.015, Math.abs(monZ - chestZ)), new pc.Vec3(monX, 1.0, (monZ + chestZ) / 2), binMat);
        kit.piece("Ward_Monitor_Lead", new pc.Vec3(Math.abs(bedX - monX), 0.015, 0.015), new pc.Vec3((bedX + monX) / 2, 1.0, chestZ), binMat);
        kit.piece("Ward_Monitor_Lead", new pc.Vec3(0.015, 0.18, 0.015), new pc.Vec3(bedX, 0.92, chestZ), binMat);
      }

      // EYE LEVEL, which is what a room is actually read by from the doorway. The gas panel is the
      // piece that turns a bare band of wall above a bed into a hospital wall.
      kit.piece("Ward_Gas_Panel", new pc.Vec3(0.1, 0.44, 0.86), new pc.Vec3(wallOut(0.06), 1.48, head - hz * 0.12), panelMat);
      kit.piece("Ward_Gas_Panel_Trim", new pc.Vec3(0.12, 0.05, 0.9), new pc.Vec3(wallOut(0.07), 1.72, head - hz * 0.12), cabinetTopMat);
      for (const oz of [-0.26, 0.26]) {
        kit.piece("Ward_Gas_Outlet", new pc.Vec3(0.08, 0.12, 0.07), new pc.Vec3(wallOut(0.14), 1.4, head - hz * 0.12 + oz), steelMat);
      }
      // The call button, at the head of the bed where a patient's hand is.
      kit.piece("Ward_Call_Panel", new pc.Vec3(0.05, 0.2, 0.13), new pc.Vec3(wallOut(0.03), 1.32, z + hz * 0.62), panelMat);
    }

    // The bay divider: a rail off the outer wall between the two beds, with a curtain on it. The
    // first pass ran the rail down the length of the room at eye level and it read, from the
    // doorway, as a pale band smeared across the far wall - it was the biggest thing in the frame
    // and it was the curtain. A divider belongs between the beds, edge-on to the door.
    kit.piece("Ward_Curtain_Rail", new pc.Vec3(3.2, 0.06, 0.06), new pc.Vec3(wallOut(1.9), 2.12, cell.centre), steelMat);
    // Bunched at each end of the rail, not drawn across it. Two reasons, and the second is the one
    // that matters: a drawn curtain is a 1.7 m flat sheet at eye level and in a 390-wide frame it is
    // the whole picture - it hid the beds from every camera that could see them. Pulled back, the
    // bay still reads as a bay and the room reads through it.
    // One bunch, at the wall end of the rail. A second bunch out at 3.3 m read as a partition wall
    // standing in the middle of the room, which is worse than no curtain: a dark slab at eye level
    // in exactly the sightline a player walks in on.
    // A curtain that hangs on the rail with folds in it, rather than a flat panel: seven narrow
    // strips, alternately proud and set back, so the torch gets a shading gradient across it. It is
    // still geometry, not cloth, but at a metre it reads as hanging fabric instead of a board.
    const curtX = wallOut(0.55);
    // THE CURTAIN WAS ROTATED NINETY DEGREES. The seven strips were 0.1 m wide along x and 0.05 m
    // deep in z, spaced along x - so the panel's broad face pointed down the room's length and a
    // player standing in the doorway saw it edge-on: a 0.6 m wide, 0.05 m thick, 1.6 m tall slab
    // with no folds visible at all, which is a wall whatever colour it is. The strips now run along
    // z, which is the line between the two beds, so the face points at the door and the alternating
    // set-back is a fold the light can cross.
    for (let fold = 0; fold < 7; fold += 1) {
      const depth = fold % 2 === 0 ? 0.035 : -0.035;
      kit.piece("Ward_Curtain_Fold", new pc.Vec3(0.05, 1.62 + (fold % 2) * 0.02, 0.1), new pc.Vec3(curtX + depth, 1.27, cell.centre + (fold - 3) * 0.1), curtainMat);
    }
    // Hooks onto the rail, so the curtain is attached to something.
    for (const hook of [-0.28, 0, 0.28]) {
      kit.piece("Ward_Curtain_Hook", new pc.Vec3(0.02, 0.08, 0.02), new pc.Vec3(curtX, 2.06, cell.centre + hook), steelMat);
    }

    // The divider wall: a notice board with paper on it, a clock above it, and a sanitiser bracket by
    // the door. Small flat pieces, and they are what a bare grey band needs.
    const boardX = cell.side * 4.4;
    kit.piece("Ward_Notice_Board", new pc.Vec3(0.9, 0.62, 0.03), new pc.Vec3(boardX, 1.55, dividerFaceZ - 0.015), corkMat);
    for (const [px, py] of [[-0.28, 0.12], [0.02, 0.16], [0.28, 0.1], [-0.1, -0.14], [0.22, -0.16]] as [number, number][]) {
      kit.piece("Ward_Notice_Sheet", new pc.Vec3(0.17, 0.23, 0.008), new pc.Vec3(boardX + px, 1.55 + py, dividerFaceZ - 0.032), paperMat);
    }
    kit.piece("Ward_Clock_Case", new pc.Vec3(0.3, 0.3, 0.05), new pc.Vec3(boardX + 1.25, 2.3, dividerFaceZ - 0.025), binMat);
    kit.piece("Ward_Clock_Face", new pc.Vec3(0.24, 0.24, 0.02), new pc.Vec3(boardX + 1.25, 2.3, dividerFaceZ - 0.05), paperMat);
    kit.piece("Ward_Clock_Hand", new pc.Vec3(0.02, 0.1, 0.01), new pc.Vec3(boardX + 1.25, 2.34, dividerFaceZ - 0.06), binMat);
    kit.piece("Ward_Clock_Hand", new pc.Vec3(0.07, 0.015, 0.01), new pc.Vec3(boardX + 1.27, 2.3, dividerFaceZ - 0.06), binMat);
    const sanX = cell.side * 2.55;
    kit.piece("Ward_Sanitiser_Bracket", new pc.Vec3(0.14, 0.06, 0.08), new pc.Vec3(sanX, 1.16, dividerFaceZ - 0.05), steelMat);
    kit.piece("Ward_Sanitiser_Bottle", new pc.Vec3(0.09, 0.18, 0.09), new pc.Vec3(sanX, 1.27, dividerFaceZ - 0.08), paperMat);
    // A bin by the door.
    // A clinical bin: a body, a lid that overhangs it, and a pedal, so it reads as a bin with a lid
    // rather than as a dark box in the corner.
    const binX = cell.side * (wardInnerX + 0.55);
    const binZ = cell.centre + 3.7;
    kit.piece("Ward_Bin_Body", new pc.Vec3(0.32, 0.44, 0.32), new pc.Vec3(binX, 0.22, binZ), binMat);
    kit.piece("Ward_Bin_Lid", new pc.Vec3(0.36, 0.05, 0.36), new pc.Vec3(binX, 0.465, binZ), cabinetTopMat);
    kit.piece("Ward_Bin_Lip", new pc.Vec3(0.34, 0.03, 0.34), new pc.Vec3(binX, 0.43, binZ), steelMat);
    kit.piece("Ward_Bin_Pedal", new pc.Vec3(0.1, 0.02, 0.06), new pc.Vec3(binX - cell.side * 0.2, 0.03, binZ), steelMat);
  }

  // The records room off the undercroft, which chapter five walks through: shelving down the far
  // wall, a desk with a chair, and boxes on the shelves. Same rule as the wards - geometry only, and
  // the room's own practical does the lighting.
  for (let i = 0; i < 5; i += 1) {
    const shelfZ = -36.6 + i * 1.05;
    kit.piece("Records_Shelf", new pc.Vec3(0.42, 1.86, 0.95), new pc.Vec3(9.72, 0.93, shelfZ), cabinetMat);
    kit.piece("Records_Shelf_Top", new pc.Vec3(0.46, 0.05, 1.0), new pc.Vec3(9.72, 1.88, shelfZ), cabinetTopMat);
    for (let k = 0; k < 3; k += 1) {
      kit.piece("Records_Box", new pc.Vec3(0.36, 0.26, 0.6), new pc.Vec3(9.66, 0.42 + k * 0.52, shelfZ), binMat);
    }
  }
  // The records room had no ceiling at all - the audit called it a black hole where a panel should
  // be, and it was right: the room is built in the level, and the kit never cladded it.
  kit.ceiling({ minX: 2.1, maxX: 10.1, minZ: -37.5, maxZ: -31.8 }, ceilingY);
  kit.piece("Records_Desk", new pc.Vec3(1.5, 0.06, 0.75), new pc.Vec3(4.4, 0.74, -33.2), cabinetTopMat);
  for (const [dx, dz] of [[-0.65, -0.3], [-0.65, 0.3], [0.65, -0.3], [0.65, 0.3]] as [number, number][]) {
    kit.piece("Records_Desk_Leg", new pc.Vec3(0.06, 0.72, 0.06), new pc.Vec3(4.4 + dx, 0.36, -33.2 + dz), steelMat);
  }
  kit.piece("Records_Chair_Seat", new pc.Vec3(0.44, 0.05, 0.44), new pc.Vec3(4.4, 0.45, -34.1), chairMat);
  kit.piece("Records_Chair_Back", new pc.Vec3(0.44, 0.5, 0.05), new pc.Vec3(4.4, 0.72, -34.3), chairMat);
  for (const [dx, dz] of [[-0.17, -0.17], [-0.17, 0.17], [0.17, -0.17], [0.17, 0.17]] as [number, number][]) {
    kit.piece("Records_Chair_Leg", new pc.Vec3(0.04, 0.45, 0.04), new pc.Vec3(4.4 + dx, 0.225, -34.1 + dz), steelMat);
  }

  // The bed from C-12, parked in the laundry against the washing machines. Same bed, same geometry,
  // one object in two places: the empty room upstairs and this one downstairs are the payoff.
  bedAt(-8.9, -29.6, 1);

  // The isolation room inside records: its own bed, a gas panel on the wall behind the head of it,
  // a chair and a bin. Small, because it is a room a player passes through rather than works in.
  bedAt(8.4, -36.4, -1);
  kit.piece("Isolation_Gas_Panel", new pc.Vec3(0.86, 0.44, 0.1), new pc.Vec3(8.4, 1.48, -37.44), panelMat);
  for (const ox of [-0.26, 0.26]) {
    kit.piece("Isolation_Gas_Outlet", new pc.Vec3(0.07, 0.12, 0.08), new pc.Vec3(8.4 + ox, 1.4, -37.37), steelMat);
  }
  kit.piece("Isolation_Chair_Seat", new pc.Vec3(0.44, 0.05, 0.44), new pc.Vec3(7.1, 0.45, -36.0), chairMat);
  kit.piece("Isolation_Chair_Back", new pc.Vec3(0.44, 0.5, 0.05), new pc.Vec3(7.1, 0.72, -36.22), chairMat);
  for (const [dx, dz] of [[-0.17, -0.17], [-0.17, 0.17], [0.17, -0.17], [0.17, 0.17]] as [number, number][]) {
    kit.piece("Isolation_Chair_Leg", new pc.Vec3(0.04, 0.45, 0.04), new pc.Vec3(7.1 + dx, 0.225, -36.0 + dz), steelMat);
  }
  kit.piece("Isolation_Bin", new pc.Vec3(0.3, 0.46, 0.3), new pc.Vec3(9.85, 0.23, -35.0), binMat);
  // No number: the level has one isolation bay and the story names it once, so the plate says the
  // word and nothing else. A numeral on the door was a second name for the same room.
  kit.sign(["العزل"], new pc.Vec3(6.63, 2.35, -34.6), 90, { w: 0.46, h: 0.2 });

  // The linen store off the undercroft: folded stacks on the shelf unit the level already has, and
  // a linen cart. A store with empty shelves is a cupboard, not a store.
  for (let tier = 0; tier < 3; tier += 1) {
    for (const stackZ of [-31.6, -31.0, -30.4]) {
      kit.piece("Linen_Stack", new pc.Vec3(0.36, 0.3, 0.44), new pc.Vec3(-1.85, 0.62 + tier * 0.52, stackZ), linenMat);
    }
  }
  kit.piece("Linen_Cart_Shelf", new pc.Vec3(0.9, 0.05, 0.6), new pc.Vec3(-0.85, 0.82, -30.6), steelMat);
  kit.piece("Linen_Cart_Load", new pc.Vec3(0.8, 0.34, 0.5), new pc.Vec3(-0.85, 1.02, -30.6), linenMat);
  for (const [dx, dz] of [[-0.4, -0.25], [-0.4, 0.25], [0.4, -0.25], [0.4, 0.25]] as [number, number][]) {
    kit.piece("Linen_Cart_Leg", new pc.Vec3(0.04, 0.8, 0.04), new pc.Vec3(-0.85 + dx, 0.4, -30.6 + dz), steelMat);
  }

  // The undercroft: the spine a player actually walks, and the first space after the corridor to be
  // built from the kit. Same modules, different parameters - that is the whole point of the kit.
  const service = new Kit(app, SERVICE_PALETTE, serviceMats, detail);
  const UNDERCROFT = { halfWidth: 2.1, from: -37.9, to: -23.2, laundry: -30, records: -35 };
  // One storey down. The level owns this number too (UNDERCROFT_DROP in GrayboxLevel); the two
  // must agree or the cladding and the colliders are 3.2 m apart, which is a wall you can see
  // through and walk through.
  const UNDERCROFT_DROP = -3.2;
  app.root.findByName("Undercroft_Corridor_Floor")?.destroy();
  service.piece(
    "Floor_Undercroft",
    new pc.Vec3(UNDERCROFT.halfWidth * 2, 0.02, UNDERCROFT.to - UNDERCROFT.from),
    new pc.Vec3(0, UNDERCROFT_DROP + 0.005, (UNDERCROFT.from + UNDERCROFT.to) / 2),
    serviceMats.floorService
  );
  service.wallRun({
    axis: "z",
    at: -UNDERCROFT.halfWidth,
    from: UNDERCROFT.from,
    to: UNDERCROFT.to,
    inward: 1,
    height: CORRIDOR.wallHeight,
    baseY: UNDERCROFT_DROP,
    doors: [
      { center: UNDERCROFT.laundry, width: CORRIDOR.doorWidth },
      // The garage shutter. 3 m of wall is all there is between the laundry and the corridor mouth,
      // so the opening is the whole of it.
      { center: -24.9, width: 3.0 },
      // The stairwell landing: an opening with no leaf, so the flight is visible from the
      // corridor floor and the player can see the sealed fire door above without climbing.
      { center: -35.8, width: 1.2 },
      // The laundry duct: cut full height and filled below the sill in the level, because the
      // wall run only knows how to make a doorway. The hole that is left is 0.6 m square at
      // 1.2 m, which is the crawl the companion takes.
      { center: -28.6, width: 0.6 }
    ],
    open: [0],
    rail: true,
    labels: { 0: ["الغسيل"] }
  });
  service.wallRun({
    axis: "z",
    at: UNDERCROFT.halfWidth,
    from: UNDERCROFT.from,
    to: UNDERCROFT.to,
    inward: -1,
    height: CORRIDOR.wallHeight,
    baseY: UNDERCROFT_DROP,
    doors: [{ center: UNDERCROFT.records, width: CORRIDOR.doorWidth }],
    labels: { 0: ["الأرشيف"] }
  });

  // THE RECORDS ROOM AND THE ISOLATION BAY, clad the way the ward cells are.
  //
  // The corridor's own runs above clad the corridor face of this wall and nothing else, so the
  // room the player walks into was four bare boxes with a ceiling put on one of them - the same
  // state the ward cells were in before they were clad, and the same fix: skirting, and paint to
  // the ceiling, on every face that belongs to the room. The service palette has no dado, which is
  // the point - a basement archive is not a ward, and a tiled dado down here would make it one.
  //
  // The west face is the back of the corridor's run, cut for the records door and building no door
  // set of its own: the corridor's run already put a lining and a leaf in that opening. The same
  // rule for the isolation partition, whose door and window the level frames itself.
  const RECORDS_ROOM = { minX: 2.1, maxX: 10.1, minZ: -37.5, maxZ: -31.8, partitionX: 6.6, doorZ: -35, bayDoorZ: -34.6, windowZ: -36.5 };
  service.wallRun({
    axis: "z", at: RECORDS_ROOM.minX, from: RECORDS_ROOM.minZ, to: RECORDS_ROOM.maxZ, inward: 1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP,
    doors: [{ center: RECORDS_ROOM.doorZ, width: CORRIDOR.doorWidth }], noDoorSet: true
  });
  service.wallRun({
    axis: "z", at: RECORDS_ROOM.maxX, from: RECORDS_ROOM.minZ, to: RECORDS_ROOM.maxZ, inward: -1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP, doors: []
  });
  service.wallRun({
    axis: "x", at: RECORDS_ROOM.minZ, from: RECORDS_ROOM.minX, to: RECORDS_ROOM.maxX, inward: 1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP, doors: []
  });
  service.wallRun({
    axis: "x", at: RECORDS_ROOM.maxZ, from: RECORDS_ROOM.minX, to: RECORDS_ROOM.maxX, inward: -1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP, doors: []
  });
  // The partition, clad from both sides: the archive side and the bay side are two different
  // rooms and each one needs its own skin, exactly as a divider between two wards does.
  for (const inward of [-1, 1] as const) {
    service.wallRun({
      axis: "z", at: RECORDS_ROOM.partitionX, from: RECORDS_ROOM.minZ, to: RECORDS_ROOM.maxZ, inward,
      height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP,
      doors: [
        { center: RECORDS_ROOM.bayDoorZ, width: 0.95 },
        { center: RECORDS_ROOM.windowZ, width: 1.3 }
      ],
      noDoorSet: true
    });
  }

  // THE LAUNDRY, clad the same way and for the same reason. The corridor's run above clad the
  // corridor face of the wall at x -2.1; the room behind it was still four bare boxes, with the
  // level's own cupboard, machines and bed standing in them. Service palette again - a laundry is a
  // service room, not a ward - so skirting and paint to the ceiling and no dado.
  //
  // Two openings in the corridor face and neither is dressed here: the laundry door at z -30 and
  // the duct the companion crawls through at z -28.6, both cut by the corridor's own run above.
  const LAUNDRY_ROOM = { minX: -11.1, maxX: -2.1, minZ: -33.4, maxZ: -26.6, doorZ: -30, ductZ: -28.6 };
  service.wallRun({
    axis: "z", at: LAUNDRY_ROOM.maxX, from: LAUNDRY_ROOM.minZ, to: LAUNDRY_ROOM.maxZ, inward: -1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP,
    doors: [
      { center: LAUNDRY_ROOM.doorZ, width: CORRIDOR.doorWidth },
      { center: LAUNDRY_ROOM.ductZ, width: 0.6 }
    ],
    noDoorSet: true
  });
  service.wallRun({
    axis: "z", at: LAUNDRY_ROOM.minX, from: LAUNDRY_ROOM.minZ, to: LAUNDRY_ROOM.maxZ, inward: 1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP, doors: []
  });
  service.wallRun({
    axis: "x", at: LAUNDRY_ROOM.minZ, from: LAUNDRY_ROOM.minX, to: LAUNDRY_ROOM.maxX, inward: 1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP, doors: []
  });
  service.wallRun({
    axis: "x", at: LAUNDRY_ROOM.maxZ, from: LAUNDRY_ROOM.minX, to: LAUNDRY_ROOM.maxX, inward: -1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP, doors: []
  });

  // THE CONTROL ROOM, same treatment. It is the room the Warden walks and the breaker lives in, and
  // its walls were the level's boxes with a desk, three monitors and a chair in them. Its west face
  // is the generator room's own wall (Generator_Room_Right in the level), cut for the control door
  // at z -46 and dressed by the level's door set, so noDoorSet here as everywhere else.
  const CONTROL_ROOM = { minX: 5.1, maxX: 13.1, minZ: -48.8, maxZ: -41.5, doorZ: -46 };
  service.wallRun({
    axis: "z", at: CONTROL_ROOM.minX, from: CONTROL_ROOM.minZ, to: CONTROL_ROOM.maxZ, inward: 1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP,
    doors: [{ center: CONTROL_ROOM.doorZ, width: CORRIDOR.doorWidth }], noDoorSet: true
  });
  service.wallRun({
    axis: "z", at: CONTROL_ROOM.maxX, from: CONTROL_ROOM.minZ, to: CONTROL_ROOM.maxZ, inward: -1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP, doors: []
  });
  service.wallRun({
    axis: "x", at: CONTROL_ROOM.minZ, from: CONTROL_ROOM.minX, to: CONTROL_ROOM.maxX, inward: 1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP, doors: []
  });
  service.wallRun({
    axis: "x", at: CONTROL_ROOM.maxZ, from: CONTROL_ROOM.minX, to: CONTROL_ROOM.maxX, inward: -1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP, doors: []
  });

  // THE GENERATOR ROOM, the last big room in the building and the one the Warden walks. Its side
  // walls run from the end wall at z -48.8 to z -37.7 and then stop: the room opens into the
  // undercroft corridor at its north end, so there is no north run to build and building one would
  // wall off the corridor. The end wall has a 1.8 m opening on its centre line with a lintel over
  // it, which is why it is two runs and not one - the same shape as the corridor's own threshold.
  const GENERATOR_ROOM = { minX: -5.1, maxX: 5.1, minZ: -48.8, maxZ: -37.7, opening: 0.9 };
  service.wallRun({
    axis: "z", at: GENERATOR_ROOM.minX, from: GENERATOR_ROOM.minZ, to: GENERATOR_ROOM.maxZ, inward: 1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP, doors: []
  });
  service.wallRun({
    axis: "z", at: GENERATOR_ROOM.maxX, from: GENERATOR_ROOM.minZ, to: GENERATOR_ROOM.maxZ, inward: -1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP,
    doors: [{ center: -46, width: CORRIDOR.doorWidth }], noDoorSet: true
  });
  service.wallRun({
    axis: "x", at: GENERATOR_ROOM.minZ, from: GENERATOR_ROOM.minX, to: -GENERATOR_ROOM.opening, inward: 1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP, doors: []
  });
  service.wallRun({
    axis: "x", at: GENERATOR_ROOM.minZ, from: GENERATOR_ROOM.opening, to: GENERATOR_ROOM.maxX, inward: 1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP, doors: []
  });

  // THE EXIT VESTIBULE AND THE LOWER STORE, which share a wall. The vestibule is the last room in
  // the game and the store is the room beside it, and neither had a skin. The opening between them
  // is cut on both faces at z -50.8 and neither builds a door set: the level hung that leaf.
  const EXIT_ROOM = { minX: -2.6, maxX: 2.6, minZ: -54.6, maxZ: -48.8, opening: 0.9, sideDoorZ: -50.8, sideDoorWidth: 1.15 };
  const STORE_ROOM = { minX: -7.6, maxX: -2.6, minZ: -52.8, maxZ: -48.8 };
  service.wallRun({
    axis: "z", at: EXIT_ROOM.minX, from: EXIT_ROOM.minZ, to: EXIT_ROOM.maxZ, inward: 1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP,
    doors: [{ center: EXIT_ROOM.sideDoorZ, width: EXIT_ROOM.sideDoorWidth }], noDoorSet: true
  });
  service.wallRun({
    axis: "z", at: EXIT_ROOM.maxX, from: EXIT_ROOM.minZ, to: EXIT_ROOM.maxZ, inward: -1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP, doors: []
  });
  service.wallRun({
    axis: "x", at: EXIT_ROOM.minZ, from: EXIT_ROOM.minX, to: EXIT_ROOM.maxX, inward: 1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP, doors: []
  });
  // The vestibule's north face is the generator room's end wall, so it carries the same 1.8 m
  // opening, again as two runs.
  service.wallRun({
    axis: "x", at: EXIT_ROOM.maxZ, from: EXIT_ROOM.minX, to: -EXIT_ROOM.opening, inward: -1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP, doors: []
  });
  service.wallRun({
    axis: "x", at: EXIT_ROOM.maxZ, from: EXIT_ROOM.opening, to: EXIT_ROOM.maxX, inward: -1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP, doors: []
  });
  service.wallRun({
    axis: "z", at: STORE_ROOM.minX, from: STORE_ROOM.minZ, to: STORE_ROOM.maxZ, inward: 1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP, doors: []
  });
  service.wallRun({
    axis: "z", at: STORE_ROOM.maxX, from: STORE_ROOM.minZ, to: STORE_ROOM.maxZ, inward: -1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP,
    doors: [{ center: EXIT_ROOM.sideDoorZ, width: EXIT_ROOM.sideDoorWidth }], noDoorSet: true
  });
  service.wallRun({
    axis: "x", at: STORE_ROOM.minZ, from: STORE_ROOM.minX, to: STORE_ROOM.maxX, inward: 1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP, doors: []
  });
  service.wallRun({
    axis: "x", at: STORE_ROOM.maxZ, from: STORE_ROOM.minX, to: STORE_ROOM.maxX, inward: -1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP, doors: []
  });

  // THE LINEN CUPBOARD off the undercroft corridor. It is 1.9 by 2.6 m and it stands inside the
  // corridor as its own box, so its walls are the only ones in the building with no corridor run
  // behind them to hide the level's slab. Its door is cut at the north face, 1.8 m wide, with the
  // level's own leaf and lintel.
  const LINEN_ROOM = { minX: -2.05, maxX: -0.15, minZ: -32.0, maxZ: -29.4, doorZ: -29.4, doorWidth: 1.8 };
  service.wallRun({
    axis: "z", at: LINEN_ROOM.minX, from: LINEN_ROOM.minZ, to: LINEN_ROOM.maxZ, inward: 1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP, doors: []
  });
  service.wallRun({
    axis: "z", at: LINEN_ROOM.maxX, from: LINEN_ROOM.minZ, to: LINEN_ROOM.maxZ, inward: -1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP, doors: []
  });
  service.wallRun({
    axis: "x", at: LINEN_ROOM.minZ, from: LINEN_ROOM.minX, to: LINEN_ROOM.maxX, inward: 1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP, doors: []
  });
  service.wallRun({
    axis: "x", at: LINEN_ROOM.maxZ, from: LINEN_ROOM.minX, to: LINEN_ROOM.maxX, inward: -1,
    height: CORRIDOR.wallHeight, baseY: UNDERCROFT_DROP,
    doors: [{ center: -0.9, width: LINEN_ROOM.doorWidth }], noDoorSet: true
  });

  // The threshold from the service passage, with the doorway the player comes through.
  // The mouth of the undercroft, open to the full height of the dropped room. Built as two side
  // pieces rather than one run with a door in it: the kit's doorway is 2.0 m tall, and a 2.0 m
  // opening at the bottom of a 3.2 m flight is a wall with a letterbox in it.
  for (const [, a1, b1] of [["ServicePassage_End_West", -UNDERCROFT.halfWidth, -0.98], ["ServicePassage_End_East", 0.98, UNDERCROFT.halfWidth]] as [string, number, number][]) {
    service.wallRun({
      axis: "x",
      at: UNDERCROFT.to,
      from: a1,
      to: b1,
      inward: -1,
      height: CORRIDOR.wallHeight,
      baseY: UNDERCROFT_DROP,
      doors: []
    });
  }
  const undercroftRect = { minX: -UNDERCROFT.halfWidth, maxX: UNDERCROFT.halfWidth, minZ: UNDERCROFT.from, maxZ: UNDERCROFT.to };
  service.ceiling(undercroftRect, ceilingY + UNDERCROFT_DROP);
  service.services(undercroftRect, ceilingY + UNDERCROFT_DROP);
  for (let z = UNDERCROFT.to - 2.5; z > UNDERCROFT.from + 1; z -= 3.2) {
    service.luminaire(new pc.Vec3(0, ceilingY + UNDERCROFT_DROP - 0.01, z));
  }
  // The words on this plate are the names of the two rooms it points at. It read "LAUNDRY RECORDS"
  // - the only English in the game, and a translation rather than a code, which is the one thing
  // the signage rule does not allow.
  service.sign(["الغسيل", "الأرشيف"], new pc.Vec3(-UNDERCROFT.halfWidth + 0.02, UNDERCROFT_DROP + 2.35, UNDERCROFT.to - 1.6), 90, { w: 0.9, h: 0.34 }, { arrow: "right" });
  // Two doorways had a glow bar and no word on it. They get the same plate the wards get.
  service.sign(["غرفة التحكم"], new pc.Vec3(4.92, UNDERCROFT_DROP + 2.62, CONTROL.doorZ), -90, { w: 0.62, h: 0.31 });
  // The lower store door moved to the vestibule's west wall, so the plate moved with it.
  kit.sign(["المخزن التحتي"], new pc.Vec3(-2.46, UNDERCROFT_DROP + 2.62, -50.8), 90, { w: 0.62, h: 0.31 });
  kit.sign(["بوابة الأمن"], new pc.Vec3(-1.32, 2.6, -14.94), 0, { w: 0.95, h: 0.34 });
  // The plate the ending leans on: the right-hand ward at centre -10, the room the handset is in.
  // Latin C, hyphen, Latin digits, exactly as the shift log, the transfer manifest and the ending
  // line have it. One plate, on the corridor face, at the height every other doorway plate sits at.
  //
  // IT WAS HANGING IN THE HOLE. At z -9.28 the plate's 0.42 m width straddled the jamb: the ward
  // door is 1.8 m wide, so its opening runs to z -9.1, and the architrave beside it to -8.9 on the
  // phone path - which put most of the plate inside the reveal, on the one part of that wall with
  // no wall behind it. A room number that floats in a doorway is worse than no room number, because
  // it reads as a plate someone forgot to fit. It is now clear of the architrave by 9 cm.
  //
  // Matched against the plates that already work, all of which were read rather than guessed:
  //   size 0.42 x 0.18 - the control room's plate is 0.62 x 0.31 and the security gate's is
  //     0.95 x 0.34; this is a room code, so it is the smaller of the three by design.
  //   height 2.62 - the same as غرفة التحكم, المخزن التحتي and طريق الطوارئ; the gate plate is 2.6.
  //   standoff 0.18 m from the corridor face at x 1.9 - the control plate stands 0.18 off its own
  //     face, the vestibule's 0.14 and the garage's 0.03, so this is the common standoff.
  //   facing yaw -90, the same as the control plate: the drawn face looks into the corridor.
  kit.sign(["C-12"], new pc.Vec3(1.72, 2.62, -8.6), -90, { w: 0.42, h: 0.18 });

  // A doorway is a hole unless something is faintly visible through it. These are not lights - a
  // wash on the far wall of each ward, so the opening reads as a room with depth rather than the
  // inside of a sealed box. No practicals, nothing that changes the exposure of the scene.
  const roomWash = new pc.StandardMaterial();
  roomWash.name = "roomWash";
  roomWash.diffuse = new pc.Color(0.02, 0.025, 0.03);
  roomWash.emissive = new pc.Color(0.055, 0.07, 0.085);
  roomWash.emissiveIntensity = 1.1;
  roomWash.update();
  // The ward wash panels are gone. They existed to fake depth through a doorway into a room with no
  // ceiling; the wards have a ceiling and a fitting now, and on the far wall the panel read as a
  // black rectangle 14 of 255 darker than the plaster around it, which is worse than nothing.
  void roomWash;

  // Directional signage at the corridor mouth, and a fire exit plate over the security gate.
  kit.sign(["العنابر A - C", "العمليات"], new pc.Vec3(-half + 0.02, 2.35, end - 2.2), 90, { w: 0.9, h: 0.34 }, { arrow: "right" });
  kit.sign(["طريق الطوارئ"], new pc.Vec3(0.0, 2.62, -end - CORRIDOR.wallThickness / 2 + 0.03), 0, { w: 0.7, h: 0.26 }, { invert: true });

  // ---------------------------------------------------------------------------------
  // THE GARAGE. It was the emptiest room in the building - a floor, four walls, a soffit, two
  // columns, a car and a shutter - and from its own door that reads as a box with a car in it.
  // The treatment is the corridor's, applied to a room that is not a corridor: the same wall
  // layers with a skirting and a dado and a capping, the same ceiling grid and downstands, and
  // then the things a maintenance garage has instead of the things a ward has. Geometry only.
  const GARAGE_RECT = { minX: -14.1, maxX: -2.1, minZ: -27.0, maxZ: -18.0 };
  const garageBase = UNDERCROFT_DROP;
  const garageCeiling = garageBase + 3.6;
  service.wallRun({ axis: "z", at: GARAGE_RECT.minX, from: GARAGE_RECT.minZ, to: GARAGE_RECT.maxZ, inward: 1, height: 3.6, baseY: garageBase, doors: [] });
  service.wallRun({ axis: "x", at: GARAGE_RECT.minZ, from: GARAGE_RECT.minX, to: GARAGE_RECT.maxX, inward: 1, height: 3.6, baseY: garageBase, doors: [] });
  service.wallRun({ axis: "x", at: GARAGE_RECT.maxZ, from: GARAGE_RECT.minX, to: GARAGE_RECT.maxX, inward: -1, height: 3.6, baseY: garageBase, doors: [] });
  service.ceiling(GARAGE_RECT, garageCeiling);
  service.services(GARAGE_RECT, garageCeiling);

  // What a garage contains, placed where a person would leave it rather than scattered: the drums
  // and the pallets against the west wall where a van would reverse to them, the bench under the
  // one windowless wall, the tyres stacked by the ramp, and the fire point and the reel on the
  // walls a person walks past on the way to the shutter.
  const gp = (name: string, size: [number, number, number], at: [number, number, number], mat: pc.StandardMaterial): void =>
    service.piece(name, new pc.Vec3(size[0], size[1], size[2]), new pc.Vec3(at[0], garageBase + at[1], at[2]), mat);
  for (const [index, [x, z]] of [[-3.3, -22.4], [-4.0, -22.4], [-3.3, -21.7]].entries()) {
    gp(`Garage_Drum_${index}`, [0.58, 0.88, 0.58], [x, 0.44, z], mats.propEnamel);
    gp(`Garage_Drum_Rim_${index}`, [0.62, 0.05, 0.62], [x, 0.905, z], mats.propSteel);
    gp(`Garage_Drum_Band_${index}`, [0.6, 0.05, 0.6], [x, 0.62, z], mats.propSteel);
  }
  for (let index = 0; index < 3; index += 1) {
    gp(`Garage_Pallet_${index}`, [1.2, 0.14, 0.8], [-13.2, 0.07 + index * 0.15, -20.0], mats.propWood);
  }
  for (let index = 0; index < 4; index += 1) {
    gp(`Garage_Tyre_${index}`, [0.7, 0.2, 0.7], [-3.7, 0.1 + index * 0.21, -20.4], mats.propPlastic);
  }
  // The bench read as two black slabs floating: a 60 mm top and a 40 mm shelf, two 60 mm legs, and
  // nothing vertical on it above knee height, so the torch - which is at eye height - lit the wall
  // behind it and never the bench itself. Everything below is geometry, and it is all vertical
  // surface at eye height: a thicker top with an apron, four legs, a stretcher, a shelf lip, a
  // backboard with a frame, and tools hung on it where the beam lands.
  // The top and the shelf are timber, not steel: propSteel is `stainless`, a metal, and a metal
  // surface lit by one torch at 3-10 m reads as a black silhouette - the frame showed a bench with
  // a board, tools, a shelf and a vice, all of it structurally right and all of it dark. Timber is
  // diffuse, so the same beam puts value on it, and a timber-topped bench with steel legs is what a
  // maintenance garage actually has.
  gp("Garage_Bench_Top", [1.8, 0.09, 0.72], [-12.5, 0.9, -26.5], mats.propWood);
  gp("Garage_Bench_Apron", [1.8, 0.12, 0.04], [-12.5, 0.815, -26.18], mats.propWood);
  gp("Garage_Bench_Shelf", [1.8, 0.04, 0.6], [-12.5, 0.45, -26.5], mats.propWood);
  gp("Garage_Bench_ShelfLip", [1.8, 0.06, 0.03], [-12.5, 0.5, -26.22], mats.propSteel);
  for (const side of [-1, 1]) {
    gp(`Garage_Bench_Leg_${side > 0 ? "A" : "B"}`, [0.08, 0.9, 0.08], [-12.5 + side * 0.82, 0.45, -26.5], mats.propSteel);
  }
  gp("Garage_Bench_Stretcher", [1.6, 0.05, 0.05], [-12.5, 0.18, -26.22], mats.propSteel);
  // The board a bench like this has behind it, and the tools on it: at eye height, so the torch
  // beam crosses them at a steep angle instead of grazing them.
  gp("Garage_Bench_Board", [1.8, 0.95, 0.03], [-12.5, 1.48, -26.82], mats.propWood);
  gp("Garage_Bench_BoardFrame", [1.86, 1.01, 0.02], [-12.5, 1.48, -26.84], mats.propSteel);
  gp("Garage_Tool_HammerShaft", [0.035, 0.3, 0.03], [-13.05, 1.42, -26.79], mats.propSteel);
  gp("Garage_Tool_HammerHead", [0.14, 0.05, 0.045], [-13.05, 1.58, -26.79], mats.propSteel);
  gp("Garage_Tool_WrenchShaft", [0.04, 0.28, 0.03], [-12.72, 1.45, -26.79], mats.propSteel);
  gp("Garage_Tool_WrenchJaw", [0.09, 0.05, 0.03], [-12.72, 1.6, -26.79], mats.propSteel);
  gp("Garage_Tool_Screwdriver", [0.03, 0.2, 0.03], [-12.4, 1.44, -26.79], mats.propSteel);
  gp("Garage_Tool_ScrewdriverGrip", [0.05, 0.08, 0.04], [-12.4, 1.57, -26.79], mats.propEnamel);
  gp("Garage_Tool_SawBlade", [0.4, 0.05, 0.02], [-11.95, 1.5, -26.79], mats.propSteel);
  gp("Garage_Tool_SawGrip", [0.1, 0.09, 0.04], [-11.73, 1.5, -26.79], mats.propEnamel);
  // A shelf over the bench with the parts that pile up on one.
  gp("Garage_Bench_HighShelf", [1.8, 0.05, 0.32], [-12.5, 2.0, -26.68], mats.propSteel);
  for (const side of [-1, 1]) {
    gp(`Garage_Bench_HighShelf_Bracket_${side > 0 ? "A" : "B"}`, [0.04, 0.22, 0.26], [-12.5 + side * 0.8, 1.9, -26.7], mats.propSteel);
  }
  gp("Garage_Parts_Box_0", [0.24, 0.18, 0.2], [-13.1, 2.11, -26.7], mats.propEnamel);
  gp("Garage_Parts_Box_1", [0.3, 0.14, 0.22], [-12.5, 2.09, -26.68], mats.propWood);
  gp("Garage_Parts_Box_2", [0.18, 0.22, 0.18], [-11.95, 2.13, -26.7], mats.propEnamel);
  gp("Garage_Vice", [0.3, 0.22, 0.24], [-13.0, 1.04, -26.5], mats.propSteel);
  gp("Garage_Vice_Jaw", [0.32, 0.06, 0.26], [-13.0, 1.18, -26.5], mats.propSteel);
  gp("Garage_Vice_Handle", [0.44, 0.03, 0.03], [-13.0, 1.12, -26.36], mats.propSteel);
  gp("Garage_Bin", [0.42, 0.62, 0.42], [-3.1, 0.31, -26.3], mats.propEnamel);
  gp("Garage_Bin_Lid", [0.46, 0.05, 0.46], [-3.1, 0.645, -26.3], mats.propPlastic);
  gp("Garage_Jack", [0.7, 0.14, 0.34], [-9.7, 0.07, -25.7], mats.propSteel);
  gp("Garage_Jack_Handle", [0.05, 0.9, 0.05], [-9.4, 0.45, -25.7], mats.propSteel);
  gp("Garage_HoseReel", [0.34, 0.34, 0.14], [-2.18, 1.35, -19.8], mats.propSteel);
  gp("Garage_FirePoint", [0.1, 0.55, 0.4], [-2.22, 1.35, -21.6], mats.propEnamel);
  gp("Garage_Board", [1.1, 0.8, 0.04], [-14.06, 1.65, -19.6], mats.propWood);
  gp("Garage_Board_Frame", [1.18, 0.88, 0.02], [-14.08, 1.65, -19.6], mats.propSteel);
  // The floor says what happened in it: oil where the engine sits, and the track a car left coming
  // in through the shutter. Both are 3 mm proud slabs, so they are geometry and cost nothing.
  gp("Garage_OilPatch", [1.35, 0.004, 0.95], [-8.8, 0.004, -22.6], mats.propPlastic);
  gp("Garage_Track_A", [2.6, 0.004, 0.16], [-3.5, 0.004, -25.35], mats.propPlastic);
  gp("Garage_Track_B", [2.6, 0.004, 0.16], [-3.5, 0.004, -24.45], mats.propPlastic);
  // The two words a person needs in this room, in the language the building is signed in.
  service.sign(["ورشة الصيانة"], new pc.Vec3(-8.1, garageBase + 2.62, GARAGE_RECT.maxZ - 0.03), 180, { w: 0.9, h: 0.34 });
  service.sign(["نقطة إطفاء"], new pc.Vec3(-2.2, garageBase + 1.85, -21.6), 0, { w: 0.42, h: 0.2 });

  // The corridor floor is terrazzo, and it is a kit module like the rest: the old floor was a
  // primitive whose UVs run 0..1 per face, so a 30 m corridor stretched one tile over its length.
  //
  // It is now its own slab rather than a 2 cm kit box laid on the ward's floor. FLOOR_MAIN is one
  // 18.3 by 30.3 m slab covering the ward and the corridor together, dressed by HospitalLook with a
  // 2 m vertex grid - across a 3.8 m corridor that is two or three vertices, so the room the player
  // spends the whole game walking down had a floor with nothing for a surface to vary along and read
  // as a gradient with the torch falloff on it. This is the same vinyl surface at the same top level,
  // subdivided at 0.35 m, as an entity of its own and out of the static batch, with a neutral colour
  // stream so the materials lane can put a tile joint and a wear path into it by name.
  app.root.findByName("Floor_Corridor")?.destroy();
  app.root.findByName("Floor_Corridor_Terrazzo")?.destroy();
  // A plain sheet, not the terrazzo map. The map's content is 5 to 10 mm chips, and at 480x270 a
  // 10 mm chip is one or two pixels: any scale that makes the chips big enough to see makes them too
  // big to be chips. Measured at 1 m per repeat they are sub-pixel static, at 20 m per repeat they are
  // oil blobs twenty times their authored size, and there is no value between those two where this
  // map reads. So the corridor floor is one value with a soft sheen, and its structure is the welds
  // cut into the mesh and the wear the materials lane lays on top. It also takes a texture off the
  // phone's budget, and the slab's UVs stop mattering the moment there is no map to sample.
  const corridorSheet = new pc.StandardMaterial();
  corridorSheet.name = "floorCorridorSheet";
  corridorSheet.diffuse = new pc.Color(0.34, 0.35, 0.34);
  corridorSheet.useMetalness = true;
  corridorSheet.metalness = 0;
  corridorSheet.gloss = 0.34;
  corridorSheet.update();
  buildCorridorFloor(app, corridorSheet, half, end, 0.032, 0.35);

  // THE WARD FLOORS WERE THE LEVEL'S BOXES: one flat value per room, with the same absence the
  // corridor had before its sheet went in - no weld, no wear at the walls, nothing to tell the eye
  // how big the room is. The corridor's sheet is built by buildCorridorFloor with its bank of dirt
  // and its welds; this is the same idea for a room rather than a run: one mesh for all six cells,
  // vertex-coloured for the dirt the mop misses at the walls, with the roll welds as geometry so
  // they survive at 480x270 with no texture.
  {
    const rects = wardCells.map((cell) => ({
      minX: cell.side === -1 ? -wardOuterX : wardInnerX,
      maxX: cell.side === -1 ? -wardInnerX : wardOuterX,
      minZ: cell.centre - wardHalf,
      maxZ: cell.centre + wardHalf
    }));
    const floorTop = 0.013;
    const gridStep = 0.35;
    const pos: number[] = [];
    const nrm: number[] = [];
    const tan: number[] = [];
    const uvs2: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const push = (x: number, y: number, z: number, shade: number): number => {
      pos.push(x, y, z);
      nrm.push(0, 1, 0);
      tan.push(1, 0, 0, 1);
      uvs2.push(x / CORRIDOR_UV_METRES, z / CORRIDOR_UV_METRES);
      col.push(shade, shade, shade, 1);
      return pos.length / 3 - 1;
    };
    for (const rect of rects) {
      const cols = Math.max(2, Math.round((rect.maxX - rect.minX) / gridStep));
      const rows = Math.max(2, Math.round((rect.maxZ - rect.minZ) / gridStep));
      const base = pos.length / 3;
      for (let row = 0; row <= rows; row += 1) {
        const z = rect.minZ + ((rect.maxZ - rect.minZ) * row) / rows;
        for (let c = 0; c <= cols; c += 1) {
          const x = rect.minX + ((rect.maxX - rect.minX) * c) / cols;
          // TWO TERMS, NOT ONE. The first pass had a single tight bank and the room still read as
          // one flat field at 480x270: a 36 cm band of dirt is a skirting shadow, not a floor that
          // has been walked on. The near term is the mop's edge, the wide term is the whole half of
          // the room nearest a wall going off a little, and together they give the eye a gradient
          // to read the room's size from.
          const toWall = Math.min(x - rect.minX, rect.maxX - x, z - rect.minZ, rect.maxZ - z);
          const near = Math.exp(-(toWall * toWall) / (0.42 * 0.42));
          const wide = Math.exp(-(toWall * toWall) / (1.35 * 1.35));
          const n = Math.sin(x * 91.7 + z * 47.3) * 43758.5453;
          const noise = 0.93 + 0.07 * (n - Math.floor(n));
          push(x, floorTop, z, Math.max(0.5, Math.min(1.05, (1 - 0.30 * near) * (1 - 0.13 * wide) * noise)));
        }
      }
      for (let row = 0; row < rows; row += 1) {
        for (let c = 0; c < cols; c += 1) {
          const a = base + row * (cols + 1) + c;
          const b = a + 1;
          const d = a + cols + 1;
          const e = d + 1;
          idx.push(a, d, b, b, d, e);
        }
      }
      // THE WELDS HAVE TO BE A GROOVE, NOT A LINE. A flat strip of a darker vertex colour is 2 px
      // wide at this size and reads as a scratch if it reads at all; what the eye picks up on a
      // vinyl floor is the shading step where the sheet turns down into the weld. So each weld is
      // two shoulders and a floor: 9 cm of slope either side of a 3 cm groove 6 mm deep, which at
      // a player's eye is a shadow line along the whole room.
      const WELD_HALF = 0.065;
      const WELD_DEPTH = 0.003;
      const quad = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, dx: number, dy: number, dz: number): void => {
        const base = pos.length / 3;
        push(ax, ay, az, 0.55);
        push(bx, by, bz, 0.55);
        push(cx, cy, cz, 0.18);
        push(dx, dy, dz, 0.18);
        idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      };
      for (let i = 1; i * 2 < rect.maxZ - rect.minZ; i += 1) {
        const z0 = rect.minZ + i * 2;
        // The groove is 3 mm, not 13: the sheet itself is 13 mm above the level's floor box, so a
        // deep groove is a groove cut through the sheet into the box underneath, and it disappears
        // rather than reading. What carries the weld at this size is the colour step either side of
        // it, and 3 mm is enough to catch the torch at a grazing angle.
        quad(rect.minX, floorTop + 0.0004, z0 - WELD_HALF, rect.maxX, floorTop + 0.0004, z0 - WELD_HALF,
          rect.maxX, floorTop - WELD_DEPTH, z0, rect.minX, floorTop - WELD_DEPTH, z0);
        quad(rect.minX, floorTop - WELD_DEPTH, z0, rect.maxX, floorTop - WELD_DEPTH, z0,
          rect.maxX, floorTop + 0.0004, z0 + WELD_HALF, rect.minX, floorTop + 0.0004, z0 + WELD_HALF);
      }
    }
    const mesh = new pc.Mesh(app.graphicsDevice);
    mesh.setPositions(pos);
    mesh.setNormals(nrm);
    mesh.setUvs(0, uvs2);
    mesh.setVertexStream(pc.SEMANTIC_TANGENT, tan, 4);
    mesh.setVertexStream(pc.SEMANTIC_COLOR, col, 4);
    mesh.setIndices(idx);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    const sheetEntity = new pc.Entity("Ward_Floor_Sheet");
    sheetEntity.addComponent("render", { meshInstances: [new pc.MeshInstance(mesh, corridorSheet)] });
    app.root.addChild(sheetEntity);
  }

  // The pickups stop being glowing boxes: a torch looks like a torch.
  // A hide spot is a worn patch of the floor, not an object lying on it. The patch is a piece of
  // the floor material with a darker tint, and the kit's box UVs are in metres, so the terrazzo
  // carries through it: same chips, same grout, one value darker. No edge, no separate prop.
  const wornFloor = mats.vinyl.clone();
  wornFloor.diffuse = new pc.Color(0.24, 0.23, 0.215);
  wornFloor.update();
  for (const pickup of level.pickups) {
    if (!String(pickup.id).startsWith("hide-") || !pickup.entity) continue;
    const at = pickup.entity.getPosition();
    kit.piece(`Hide_Patch_${pickup.id}`, new pc.Vec3(0.62, 0.004, 0.62), new pc.Vec3(at.x, 0.017, at.z), wornFloor);
  }

  dressPickups(level.pickups, mats);
  dressFurniture(app, mats);
  dressWasteBags(app, mats);
  dressCheckpoints(level.pickups, mats);

  // Dressing for the corridor, baked into the shell's materials. Everything here is something a
  // hospital corridor actually has; anything we have no model for stays out of the scene rather
  // than sitting there as a coloured cube.
  const corridorProps: PropSpec[] = [
    { model: "FIX019_red-fire-extinguisher", position: [-1.86, 0.35, 4.2], yaw: 90, role: "paint", maxTriangles: 12000 },
    { model: "FIX019_red-fire-extinguisher", position: [1.86, 0.35, -7.6], yaw: -90, role: "paint", maxTriangles: 12000 },
    { model: "FIX027_evacuation-route-notice", position: [-1.86, 1.55, 2.6], yaw: 90, role: "enamel", maxTriangles: 200 },
    { model: "ADM008_round-wall-clock", position: [1.86, 2.15, 3.2], yaw: -90, role: "enamel", maxTriangles: 12000 },
    { model: "ENT010_parent-noticeboard", position: [1.86, 1.45, -2.4], yaw: -90, role: "wood", maxTriangles: 12000 },
    { model: "CLN011_pedal-rubbish-bin", position: [-1.6, 0, 8.6], yaw: 20, role: "plastic", maxTriangles: 12000 },
    { model: "CLN011_pedal-rubbish-bin", position: [1.62, 0, -12.4], yaw: -35, role: "plastic", maxTriangles: 12000 },
    { model: "MAT014_curtain-rail-segment", position: [-1.75, 2.62, 0], yaw: 0, role: "steel", maxTriangles: 12000 },
    { model: "cardboardBoxClosed", position: [-1.45, 0, 6.2], yaw: 12, role: "wood", maxTriangles: 600 },
    { model: "cardboardBoxClosed", position: [-1.15, 0, 6.7], yaw: -22, role: "wood", maxTriangles: 600 }
  ];

  // Equipment CC0 does not have, built in the kit: the IV stand is the object that says "hospital"
  // from across a dark room, so the wards get one each and the corridor gets a wheelchair.
  for (const [x, z] of [[-4.6, -8.6], [-4.6, -6.4], [4.6, -0.6]] as const) {
    ivStand(kit, new pc.Vec3(x, 0, z), 20);
  }
  wheelchair(kit, new pc.Vec3(-3.3, 0, 2.2), 34);
  wheelchair(kit, new pc.Vec3(1.35, 0, -9.2), -18);

  // The laundry and the undercroft: the room a player stands in, dressed with the equipment that
  // was actually in it - a washer, a dryer, a drying rack, a cleaning cupboard, shelving, a mop and
  // a bucket. Baked into the service palette's materials like everything else.
  // The laundry and the undercroft corridor are 3.2 m below the main level. A list that says y 0
  // for a prop puts it in the ceiling of the room above the one it belongs to - which is where
  // sixteen of these sat, five washing machines among them, until the frames were shot from the
  // room's own floor. The floor is named once, and every prop in this list stands on it.
  const laundryFloor = (x: number, z: number, y = 0): [number, number, number] => [x, UNDERCROFT_DROP + y, z];

  // A prop's yaw turns its own -z axis, which is the face a model calls FRONT: CLN001's FRONT node
  // sits at z -0.67, so yaw 90 pointed every machine at the west wall and the room showed their
  // back panels. 270 turns the drum door, the drawer and the control band into the room.
  const laundryProps: PropSpec[] = [
    { model: "CLN001_front-loading-washing-machine", position: laundryFloor(-10.35, -28.3), yaw: 270, role: "enamel", maxTriangles: 12000 },
    { model: "CLN002_clothes-dryer", position: laundryFloor(-10.35, -29.35), yaw: 270, role: "enamel", maxTriangles: 12000 },
    { model: "CLN001_front-loading-washing-machine", position: laundryFloor(-10.35, -30.4), yaw: 270, role: "enamel", maxTriangles: 12000 },
    // One machine stands away from the wall, a stride inside the door. From the threshold the room
    // read as empty with every machine against the far west wall; a washer at arm's length is what
    // tells a player what this room is in one frame.
    { model: "CLN001_front-loading-washing-machine", position: laundryFloor(-3.35, -30.35), yaw: 270, role: "enamel", maxTriangles: 12000 },
    { model: "CLN002_clothes-dryer", position: laundryFloor(-10.35, -32.5), yaw: 270, role: "enamel", maxTriangles: 12000 },
    { model: "CLN004_laundry-basket", position: laundryFloor(-4.6, -27.6), yaw: 34, role: "plastic", maxTriangles: 12000 },
    { model: "CLN004_laundry-basket", position: laundryFloor(-5.4, -27.9), yaw: -12, role: "plastic", maxTriangles: 12000 },
    { model: "CLN003_folding-drying-rack", position: laundryFloor(-7.9, -31.4), yaw: -24, role: "steel", maxTriangles: 12000 },
    { model: "CLN003_folding-drying-rack", position: laundryFloor(-8.9, -32.2), yaw: 12, role: "steel", maxTriangles: 12000 },
    { model: "CLN004_laundry-basket", position: laundryFloor(-7.4, -27.4), yaw: -18, role: "plastic", maxTriangles: 12000 },
    { model: "CLN010_lockable-cleaning-cupboard", position: laundryFloor(-2.75, -26.95), yaw: 0, role: "paint", maxTriangles: 12000 },
    { model: "CLN006_cleaning-bucket", position: laundryFloor(-3.4, -32.6), yaw: 24, role: "plastic", maxTriangles: 12000 },
    { model: "CLN005_flat-floor-mop", position: laundryFloor(-3.9, -32.3), yaw: 68, role: "wood", maxTriangles: 12000 },
    { model: "CLN011_pedal-rubbish-bin", position: laundryFloor(-2.6, -33.0), yaw: -12, role: "plastic", maxTriangles: 12000 },
    { model: "FUR007_deep-toy-bin", position: laundryFloor(-10.4, -31.4), yaw: 90, role: "plastic", maxTriangles: 12000 },
    { model: "cardboardBoxClosed", position: laundryFloor(-9.9, -26.95), yaw: 34, role: "wood", maxTriangles: 600 },
    // The undercroft corridor itself: what is left against the walls of a service passage.
    { model: "CLN012_recycling-collection-bin", position: laundryFloor(-1.78, -25.4), yaw: 8, role: "plastic", maxTriangles: 12000 },
    { model: "cardboardBoxClosed", position: laundryFloor(1.75, -33.6), yaw: -24, role: "wood", maxTriangles: 600 },
    { model: "ADM001_compact-staff-desk", position: laundryFloor(1.6, -24.4), yaw: -90, role: "wood", maxTriangles: 12000 },
  ];

  // The shell first, on its own: walls, ceiling and services are already in the buckets by now, and
  // nothing about them depends on a prop. The props bake behind this and are merged in afterwards.
  kit.finalize();
  service.finalize();
  reportShell(app, "install");

  auditPropsInRoom(
    { name: "the laundry", floorY: UNDERCROFT_DROP, ceilingY: UNDERCROFT_DROP + 3.4, minX: -11.1, maxX: -2.1, minZ: -33.4, maxZ: -26.6 },
    laundryProps,
  );

  void Promise.all([bakeProps(app, kit, corridorProps), bakeProps(app, service, laundryProps)]).then(() => {
    kit.finalize();
    service.finalize();
    console.info(`[architecture] ${kit.count + service.count} modules, ${kit.triangles() + service.triangles()} triangles, ${kit.drawCalls() + service.drawCalls()} draw calls, detail ${detail}`);
  }).catch((error) => console.error("[arch] the prop bake failed; the shell is up but the props are missing", error)).finally(() => {
    // The scene says when it is finished, so anything that counts it does not have to guess a
    // second. A census on a fixed wait landed inside the bake and reported six meshes missing
    // that had not arrived yet; the same six-mesh shape as a false alarm earlier, from a clock.
    reportShell(app, "props");
    (app as unknown as { __shellReady?: boolean }).__shellReady = true;
  });

  const surfaces = Promise.all([
    loadSurface(app, SURFACES.wall),
    loadSurface(app, SURFACES.dado),
    loadSurface(app, SURFACES.floor),
    loadSurface(app, SURFACES.ceiling)
  ])
    .then(([wall, dado, floorSurface, ceiling]) => {
      // Painted plaster above the dado, at 2.4 m a repeat, kept pale and slightly green.
      applySurface(mats.wallPaint, wall, 2.4, { gloss: 0.13, metalness: 0.0, tint: new pc.Color(0.7, 0.73, 0.68) });
      // Tiles 141 is a 2 m tile field, so one repeat is 2 m.
      // The dado is the one surface a torch gets close to, and it was the one surface that blew
      // out: pale tile at gloss 0.34 under a spot at arm's length measured 254/255 with 99% of the
      // band at or above 240, which reads as a white bar rather than as tile. Dropping the
      // specular and taking the albedo down leaves the tiles readable under the beam without
      // dimming the torch, which is the light the whole game is played by.
      applySurface(mats.dado, dado, 2.0, { gloss: 0.0, metalness: 0.02, tint: new pc.Color(0.62, 0.62, 0.59) });
      applySurface(mats.ceilingTile, ceiling, 2.4, { gloss: 0.1, metalness: 0.0, tint: new pc.Color(0.74, 0.74, 0.71) });
      applySurface(mats.floorService, wall, 2.4, { gloss: 0.3, metalness: 0.02, tint: new pc.Color(0.42, 0.43, 0.4) });
      // The terrazzo map measures mean sRGB 209/204/198 - linear albedo about 0.65 before any tint,
      // which is a floor that behaves like a light source next to 0.1 walls. Real polished terrazzo
      // is 0.4-0.5, and a hospital floor walked on for twenty years less than that. The map stays;
      // the tint brings the product down to a plausible 0.45 and the gloss off the blown pool.
      applySurface(mats.vinyl, floorSurface, 2.0, { gloss: 0.34, metalness: 0.02, tint: new pc.Color(0.42, 0.43, 0.41) });
      // The leaf, frame and skirting reuse those sets with their own paint, so nothing reads plastic.
      // A painted door at 0.46 albedo, a metre from a torch at 5.4, clips: the leaf read as a
      // solid white rectangle at the exact moment a player walks toward it, which is a mesh that
      // failed to load rather than a door with a light on it. Darker and less glossy keeps the
      // paint readable under the beam.
      applySurface(mats.doorLeaf, wall, 1.2, { gloss: 0.14, metalness: 0.0, tint: new pc.Color(0.28, 0.31, 0.29) });
      applySurface(mats.skirting, dado, 0.8, { gloss: 0.3, metalness: 0.02, tint: new pc.Color(0.24, 0.25, 0.23) });
      applySurface(mats.doorFrame, dado, 0.8, { gloss: 0.3, metalness: 0.02, tint: new pc.Color(0.3, 0.32, 0.3) });
      // The service level: painted blockwork to the floor, sealed concrete, no tiles anywhere.
      applySurface(serviceMats.wallPaint, wall, 2.4, { gloss: 0.16, metalness: 0.0, tint: SERVICE_PALETTE.wall });
      applySurface(serviceMats.dado, wall, 2.4, { gloss: 0.16, metalness: 0.0, tint: SERVICE_PALETTE.wall });
      applySurface(serviceMats.skirting, dado, 0.8, { gloss: 0.3, metalness: 0.02, tint: SERVICE_PALETTE.skirting.tint });
      applySurface(serviceMats.capping, wall, 1.2, { gloss: 0.24, metalness: 0.02, tint: SERVICE_PALETTE.wall });
      applySurface(serviceMats.doorLeaf, wall, 1.2, { gloss: 0.24, metalness: 0.0, tint: SERVICE_PALETTE.doorLeaf });
      applySurface(serviceMats.doorFrame, wall, 1.2, { gloss: 0.26, metalness: 0.0, tint: SERVICE_PALETTE.frame });
      applySurface(serviceMats.ceilingTile, wall, 2.4, { gloss: 0.2, metalness: 0.0, tint: new pc.Color(0.34, 0.35, 0.33) });
      applySurface(serviceMats.floorService, wall, 2.4, { gloss: 0.3, metalness: 0.02, tint: new pc.Color(0.42, 0.43, 0.4) });
      return { wall, dado, floor: floorSurface, ceiling };
    });
  hospitalSurfaces = surfaces;
  void surfaces.catch((error) => console.warn("Architecture textures unavailable, keeping flat materials", error));


  return {
    modules: kit.count + service.count,
    triangleCount: () => kit.triangles() + service.triangles(),
    drawCalls: () => kit.drawCalls() + service.drawCalls(),
    destroy: () => {
      kit.destroy();
      service.destroy();
      void level;
    }
  };
}


/**
 * The corridor's own floor slab: a single subdivided plane, metres-UV so the terrazzo keeps the
 * density the kit gave it. Geometry only - no colour stream, no cloned material, so the slab renders
 * exactly as the kit box it replaces and the surface stays the materials lane's business.
 *
 * It exists because the corridor was sharing the ward's floor. The grid is the point: at 0.35 m the
 * corridor is 11 cells across and 86 down, where the ward slab's 2 m grid gave it two or three
 * vertices across the whole room.
 */
/**
 * Metres of floor per texture repeat on the corridor slab.
 *
 * It is 20, and it is an interim rather than the authored tile size, because no multiplier
 * reproduces the pre-slab frame. Measured on the same 480x270 doorway frame, mean absolute Laplacian
 * over the floor crop, against 4.08 for the kit box this replaces:
 *
 *   1 m per repeat   9.33   chips sub-pixel: television static, which is the regression reported
 *   2 m per repeat   9.01   still static
 *   8 m per repeat   6.81   reads as oil blotches, not terrazzo
 *  12 m per repeat   5.67   still blotches
 *  20 m per repeat   4.24   matches the metric, smooth, and the tile grid is gone
 *
 * So the UV multiplier is the lever but the pre-slab floor was not the same surface at a different
 * scale: it came through the kit's batched path, which bakes UVs, and this slab is its own mesh
 * outside that path. Twenty is the value that stops the floor aliasing until the corridor's surface
 * is authored for this mesh - the materials lane is building a located wear layer on it and will set
 * its own scale. Two ways back to the pre-slab look, both bigger than a number: put the slab through
 * the kit's form() so it inherits the exact UV treatment and rejoins the batch, losing per-name
 * addressability; or let the materials lane author the surface at the scale they want.
 */
const CORRIDOR_UV_METRES = 20;

function buildCorridorFloor(
  app: pc.Application,
  material: pc.StandardMaterial,
  halfWidth: number,
  end: number,
  top: number,
  step: number
): pc.Entity {
  const cols = Math.max(2, Math.round((halfWidth * 2) / step));
  const rows = Math.max(2, Math.round((end * 2) / step));
  const positions: number[] = [];
  const colors: number[] = [];
  const normals: number[] = [];
  const tangents: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  // Wear on the corridor floor, written into a vertex colour where the positions are being built.
  // The look pass cannot do this: the mesh is this one, built here, and reading its positions back
  // later is a signature fight. One term on a colour stream that already has somewhere to live, so
  // the floor gains dirt and a walk line for no draw call and no texture. The bank is the dirt the
  // mop does not reach, tight against the skirting, and it is the term that matters: it is what
  // stops the wall-floor junction being a straight line. The band is the shallow darker track down
  // the middle, wide enough that there is no edge to point at. The scuff keeps both off a stripe.
  const hash = (ix: number, iz: number): number => {
    const value = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453;
    return value - Math.floor(value);
  };
  const scuff = (x: number, z: number): number => {
    const sx = x / 1.5;
    const sz = z / 1.5;
    const ix = Math.floor(sx);
    const iz = Math.floor(sz);
    const fx = sx - ix;
    const fz = sz - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uz = fz * fz * (3 - 2 * fz);
    const a = hash(ix, iz);
    const b = hash(ix + 1, iz);
    const c = hash(ix, iz + 1);
    const d = hash(ix + 1, iz + 1);
    return (a * (1 - ux) + b * ux) * (1 - uz) + (c * (1 - ux) + d * ux) * uz;
  };
  // Probe switch, kept in the function on purpose: true swaps the shade for 4 m bands of 6.0 and
  // 0.2, which is how you prove the colour stream renders before trusting a value that is meant to
  // be subtle. Brightening, never darkening - a darkening probe on a dark floor proves nothing.
  const PROBE_WEAR = false;
  const shadeAt = (x: number, z: number): number => {
    if (PROBE_WEAR) return Math.floor(z / 4) % 2 === 0 ? 6.0 : 0.2;
    const toWall = halfWidth - Math.abs(x);
    const bank = Math.exp(-(toWall * toWall) / (0.40 * 0.40));
    const band = Math.exp(-(x * x) / 2.2);
    return Math.max(0.55, Math.min(1.05, (1 - 0.40 * bank) * (1 - 0.045 * band) * (0.95 + 0.10 * scuff(x, z))));
  };
  for (let row = 0; row <= rows; row += 1) {
    const z = -end + (end * 2 * row) / rows;
    for (let col = 0; col <= cols; col += 1) {
      const x = -halfWidth + (halfWidth * 2 * col) / cols;
      // AT `top`, NOT AT 0. The first version of this built the sheet plane at y 0 and used `top`
      // only for the welds, so the whole floor - bank, walk band, scuffs, fifteen welds - sat under
      // the level's corridor box, whose surface is at 0.032. Thirty-two millimetres of floor
      // treatment that has never been on screen. A sheet built at y 0 against a box at 0.032 is not
      // a subtle floor, it is no floor.
      positions.push(x, top, z);
      normals.push(0, 1, 0);
      // A tangent, because the kit's boxes carry one and a normal-mapped surface without it derives
      // tangents from screen-space derivatives - which on a large flat plane at a grazing angle is
      // exactly the speckle this slab had.
      tangents.push(1, 0, 0, 1);
      uvs.push(x / CORRIDOR_UV_METRES, z / CORRIDOR_UV_METRES);
      const sheet = shadeAt(x, z);
      colors.push(sheet, sheet, sheet, 1);
    }
  }
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const a = row * (cols + 1) + col;
      const b = a + 1;
      const c = a + cols + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  // ---------------------------------------------------------------------------------
  // The welds. Sheet vinyl comes in 2 m rolls, so a corridor floor is strips welded along their
  // length, with a weld where a roll ends - and the weld is the most recognisable thing about the
  // surface: it shades differently from the sheet either side, it holds dirt, and in an old
  // building one of them has lifted. These are geometry, not a map, so they read at 480x270 with
  // no texture at all: a 45 mm groove, 5 mm deep, two faces either side of the weld line.
  const SEAM_HALF_WIDTH = 0.03;
  const SEAM_DEPTH = 0.012;
  const quad = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, dx: number, dy: number, dz: number): void => {
    const base = positions.length / 3;
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    // THE WELD NEEDS ITS OWN COLOUR, NOT THE FLOOR'S. These four points used to be coloured with
    // shadeAt, the same function the sheet uses, so the weld geometry was the same value as the
    // surface it was cut into and the only thing that could make it read was the groove catching
    // light at a grazing angle - which, in a corridor lit by a fitting every 6 m, it does not.
    const weldShade = [0.55, 0.55, 0.18, 0.18];
    const corners = [[ax, ay, az], [bx, by, bz], [cx, cy, cz], [dx, dy, dz]] as Array<[number, number, number]>;
    for (let i = 0; i < corners.length; i += 1) {
      const [px, py, pz] = corners[i];
      positions.push(px, py, pz);
      normals.push(nx, ny, nz);
      tangents.push(1, 0, 0, 1);
      uvs.push(px / CORRIDOR_UV_METRES, pz / CORRIDOR_UV_METRES);
      colors.push(weldShade[i], weldShade[i], weldShade[i], 1);
    }
    // Both windings: a groove face is a sliver a few millimetres wide, and which way it faces is a
    // coin toss that decides whether the weld exists at all. Two triangles of overdraw is cheaper
    // than a floor with invisible welds in it.
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
  };
  // A weld across the width every 2 m along the run, and one down the length at the 2 m roll edge.
  // The fifth weld from the north end has lifted: it stands 2 mm proud instead of sinking, which is
  // what a lifted weld looks like and is the one detail that says the floor has been down a while.
  for (let i = 1; i * 2 < end * 2; i += 1) {
    const z0 = -end + i * 2;
    const lift = i === 4 ? 0.002 : -SEAM_DEPTH;
    const y0 = top + 0.0004;
    const y1 = top + lift;
    quad(-halfWidth, y0, z0 - SEAM_HALF_WIDTH, halfWidth, y0, z0 - SEAM_HALF_WIDTH, halfWidth, y1, z0, -halfWidth, y1, z0);
    quad(-halfWidth, y1, z0, halfWidth, y1, z0, halfWidth, y0, z0 + SEAM_HALF_WIDTH, -halfWidth, y0, z0 + SEAM_HALF_WIDTH);
  }
  {
    const x0 = 0.1;
    const y0 = top + 0.0004;
    const y1 = top - SEAM_DEPTH;
    quad(x0 - SEAM_HALF_WIDTH, y0, -end, x0 - SEAM_HALF_WIDTH, y0, end, x0, y1, end, x0, y1, -end);
    quad(x0, y1, -end, x0, y1, end, x0 + SEAM_HALF_WIDTH, y0, end, x0 + SEAM_HALF_WIDTH, y0, -end);
  }

  const mesh = new pc.Mesh(app.graphicsDevice);
  mesh.setPositions(positions);
  mesh.setNormals(normals);
  mesh.setUvs(0, uvs);
  mesh.setColors(colors);
  mesh.setIndices(indices);
  mesh.update(pc.PRIMITIVE_TRIANGLES);
  material.diffuseVertexColor = true;
  material.update();
  const entity = new pc.Entity("Floor_Corridor");
  entity.setLocalPosition(0, top, 0);
  entity.addComponent("render", { meshInstances: [new pc.MeshInstance(mesh, material)] });
  // Out of the static batch: a surface has to be addressable to a mesh by name. One extra draw call
  // is the whole cost.
  if (entity.render) entity.render.batchGroupId = -1;
  app.root.addChild(entity);
  return entity;
}
