import * as pc from "playcanvas";
import type { GrayboxScene } from "../scenes/GrayboxLevel";
import { CORRIDOR } from "../scenes/GrayboxLevel";
import { dressFurniture, dressPickups, dressWasteBags } from "./HospitalProps";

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
  glass: pc.StandardMaterial;
  ceilingTile: pc.StandardMaterial;
  ceilingTee: pc.StandardMaterial;
  fittingShell: pc.StandardMaterial;
  diffuser: pc.StandardMaterial;
  vinyl: pc.StandardMaterial;
  floorService: pc.StandardMaterial;
  pipe: pc.StandardMaterial;
  signBack: pc.StandardMaterial;
}

function surfaceMaterial(color: pc.Color, gloss: number, metalness = 0.02): pc.StandardMaterial {
  const material = new pc.StandardMaterial();
  material.diffuse = color;
  material.gloss = gloss;
  material.useMetalness = true;
  material.metalness = metalness;
  material.update();
  return material;
}

export function createArchitectureMaterials(): ArchitectureMaterials {
  const stainless = surfaceMaterial(new pc.Color(0.62, 0.64, 0.66), 0.72, 0.9);
  const diffuser = new pc.StandardMaterial();
  diffuser.diffuse = new pc.Color(0.92, 0.94, 0.9);
  diffuser.emissive = new pc.Color(0.86, 0.92, 1);
  diffuser.emissiveIntensity = 1.5;
  diffuser.update();

  const glass = new pc.StandardMaterial();
  glass.diffuse = new pc.Color(0.05, 0.07, 0.08);
  glass.gloss = 0.9;
  glass.useMetalness = true;
  glass.metalness = 0.2;
  glass.opacity = 0.55;
  glass.blendType = pc.BLEND_NORMAL;
  glass.update();

  return {
    // Pale institutional paint above the dado, a grubbier painted plaster.
    wallPaint: surfaceMaterial(new pc.Color(0.52, 0.55, 0.5), 0.12),
    // The tiled dado band every hospital corridor has.
    dado: surfaceMaterial(new pc.Color(0.38, 0.44, 0.41), 0.3),
    capping: surfaceMaterial(new pc.Color(0.16, 0.2, 0.19), 0.4),
    skirting: surfaceMaterial(new pc.Color(0.1, 0.12, 0.12), 0.35),
    stainless,
    doorLeaf: surfaceMaterial(new pc.Color(0.4, 0.43, 0.4), 0.28),
    doorFrame: surfaceMaterial(new pc.Color(0.24, 0.28, 0.27), 0.34),
    glass,
    ceilingTile: surfaceMaterial(new pc.Color(0.6, 0.6, 0.57), 0.08),
    // The grid is the brightest thing in the room if it is left white: dull it to a painted tee.
    ceilingTee: surfaceMaterial(new pc.Color(0.52, 0.52, 0.49), 0.28, 0.05),
    fittingShell: surfaceMaterial(new pc.Color(0.3, 0.32, 0.31), 0.45, 0.35),
    diffuser,
    vinyl: surfaceMaterial(new pc.Color(0.44, 0.46, 0.44), 0.42),
    // The undercroft was never terrazzo: sealed concrete over a screed.
    floorService: surfaceMaterial(new pc.Color(0.3, 0.32, 0.31), 0.35),
    pipe: surfaceMaterial(new pc.Color(0.44, 0.4, 0.34), 0.3, 0.6),
    signBack: surfaceMaterial(new pc.Color(0.07, 0.16, 0.13), 0.3)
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

function createBoxMesh(device: pc.GraphicsDevice, w: number, h: number, d: number): pc.Mesh {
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
      // UVs in metres: a 3 m panel repeats the map three times over 1 m of surface.
      uvs.push(face.halfU * su, face.halfV * sv);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  const mesh = new pc.Mesh(device);
  mesh.setPositions(positions);
  mesh.setNormals(normals);
  mesh.setUvs(0, uvs);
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

function signTexture(app: pc.Application, lines: string[], options: { arrow?: "left" | "right"; invert?: boolean } = {}): pc.Texture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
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
    lines.forEach((line, index) => {
      ctx.font = `bold ${Math.round(lineHeight * 0.62)}px "Helvetica Neue", Arial, sans-serif`;
      ctx.fillText(line, 44, lineHeight * (index + 0.85));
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
  texture.setSource(canvas);
  return texture;
}

function signMaterial(app: pc.Application, lines: string[], options?: { arrow?: "left" | "right"; invert?: boolean }): pc.StandardMaterial {
  const material = new pc.StandardMaterial();
  material.diffuseMap = signTexture(app, lines, options);
  material.diffuse = new pc.Color(1, 1, 1);
  material.gloss = 0.25;
  material.useMetalness = true;
  material.metalness = 0.05;
  material.update();
  return material;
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
  doors: Doorway[];
  /** Doors that swing open into the room, by index into `doors`. */
  open?: number[];
  /** Stainless crash rail along the corridor. */
  rail?: boolean;
  labels?: Record<number, string[]>;
}

const SKIRT = { base: 0.11, chamfer: 0.03, thickness: 0.055 };
const DADO = { bottom: 0.14, top: 1.2, thickness: 0.035 };
const CAPPING = { bottom: 1.2, top: 1.245, thickness: 0.058 };
const UPPER_THICKNESS = 0.022;

class Kit {
  /** Static geometry, accumulated per material so the whole shell merges into one mesh each. */
  private readonly buckets = new Map<pc.StandardMaterial, Bucket>();
  private readonly meshes: pc.Entity[] = [];
  private readonly signs: pc.Entity[] = [];
  /** How many modules were placed, for the report and the PR. */
  count = 0;

  constructor(
    private readonly app: pc.Application,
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

  piece(_name: string, size: pc.Vec3, position: pc.Vec3, material: pc.StandardMaterial, euler?: pc.Vec3): void {
    this.emit(material, size, position, euler?.y ?? 0);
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
    const material = signMaterial(this.app, lines, options);
    // UVs are metres, so the plate maps the whole sign face with tiling 1/size and a half-plate
    // offset (a box face runs -w/2..w/2 around zero). Signs keep their own mesh because each one
    // carries its own words.
    material.diffuseMapTiling = new pc.Vec2(1 / size.w, 1 / size.h);
    material.diffuseMapOffset = new pc.Vec2(0.5, 0.5);
    material.update();
    const entity = new pc.Entity(`Sign_${lines.join("_")}`);
    const mesh = createBoxMesh(this.app.graphicsDevice, size.w, size.h, 0.02);
    entity.addComponent("render", { meshInstances: [new pc.MeshInstance(mesh, material)] });
    entity.setLocalPosition(position);
    entity.setLocalEulerAngles(0, yaw, 0);
    this.app.root.addChild(entity);
    this.signs.push(entity);
    this.count += 1;
  }

  /** Builds one mesh per material and puts it in the scene. */
  finalize(): void {
    for (const [material, bucket] of this.buckets) {
      if (!bucket.indices.length) continue;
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
      const position = alongX ? new pc.Vec3(along, y, at + offset) : new pc.Vec3(at + offset, y, along);
      this.piece(name, size, position, material);
    };

    // Lining: two jambs and a head, set into the opening.
    for (const side of [-1, 1]) {
      put("Door_Lining_Jamb", door.center + side * (half - 0.02), 0, doorHeight / 2, 0.04, doorHeight, jambDepth, this.mats.doorFrame);
    }
    put("Door_Lining_Head", door.center, 0, doorHeight - 0.02, door.width, 0.04, jambDepth, this.mats.doorFrame);

    // Architrave on both faces: the flat band a real frame is trimmed with.
    if (this.detail === "full") {
      for (const side of [-1, 1]) {
        const offset = inward * side * (wallThickness / 2 + 0.012);
        for (const edge of [-1, 1]) {
          put("Door_Architrave", door.center + edge * (half + 0.045), offset, (doorHeight + 0.09) / 2, 0.09, doorHeight + 0.09, 0.024, this.mats.doorFrame);
        }
        put("Door_Architrave_Head", door.center, offset, doorHeight + 0.045, door.width + 0.18, 0.09, 0.024, this.mats.doorFrame);
      }
    }

    // The leaf hangs off a hinge at one jamb, so an open door reads as a door that opens.
    const leafWidth = door.width - 0.1;
    const leafThickness = 0.045;
    const hingeAlong = door.center - half + 0.03;
    const hinge = alongX ? new pc.Vec3(hingeAlong, 0, face) : new pc.Vec3(face, 0, hingeAlong);
    // Propped open past square, the way a door stays open in a working hospital.
    const openAngle = (alongX ? -inward : inward) * (open ? 100 : 0);

    const leafCentre = leafWidth / 2;
    const leafHeight = doorHeight - 0.08;
    const leafSize = alongX ? new pc.Vec3(leafWidth, leafHeight, leafThickness) : new pc.Vec3(leafThickness, leafHeight, leafWidth);
    const leafOffset = alongX ? new pc.Vec3(leafCentre, leafHeight / 2, 0) : new pc.Vec3(0, leafHeight / 2, leafCentre);
    this.swing(this.mats.doorLeaf, leafSize, hinge, openAngle, leafOffset);

    // Vision panel, kick plate and push plate live on the leaf so they swing with it.
    const panelY = 1.62;
    const panelSize = alongX ? new pc.Vec3(0.34, 0.5, leafThickness + 0.006) : new pc.Vec3(leafThickness + 0.006, 0.5, 0.34);
    this.swing(this.mats.glass, panelSize, hinge, openAngle, alongX ? new pc.Vec3(leafCentre, panelY, 0) : new pc.Vec3(0, panelY, leafCentre));

    if (this.detail === "full") {
      const kickSize = alongX ? new pc.Vec3(leafWidth - 0.08, 0.22, leafThickness + 0.006) : new pc.Vec3(leafThickness + 0.006, 0.22, leafWidth - 0.08);
      this.swing(this.mats.stainless, kickSize, hinge, openAngle, alongX ? new pc.Vec3(leafCentre, 0.14, 0) : new pc.Vec3(0, 0.14, leafCentre));
      const plateSize = alongX ? new pc.Vec3(0.14, 0.24, leafThickness + 0.02) : new pc.Vec3(leafThickness + 0.02, 0.24, 0.14);
      this.swing(this.mats.stainless, plateSize, hinge, openAngle, alongX ? new pc.Vec3(leafCentre, 1.05, 0) : new pc.Vec3(0, 1.05, leafCentre));
      const roseSize = alongX ? new pc.Vec3(0.05, 0.05, leafThickness + 0.05) : new pc.Vec3(leafThickness + 0.05, 0.05, 0.05);
      this.swing(this.mats.stainless, roseSize, hinge, openAngle, alongX ? new pc.Vec3(leafCentre + 0.32, 1.02, 0) : new pc.Vec3(0, 1.02, leafCentre + 0.32));
    }

    if (label) {
      // A plate on the wall beside the door, facing into the room.
      const signYaw = alongX ? (inward > 0 ? 0 : 180) : inward > 0 ? 90 : -90;
      const plateOffset = inward * (wallThickness / 2 + 0.03);
      const alongSign = door.center + half + 0.34;
      const position = alongX
        ? new pc.Vec3(alongSign, 1.62, at + plateOffset)
        : new pc.Vec3(at + plateOffset, 1.62, alongSign);
      this.sign(label, position, signYaw, { w: 0.46, h: 0.2 }, { invert: true });
    }
  }

  /** Wall cladding in layers, broken by its door openings. */
  wallRun(spec: WallSpec): void {
    const { axis, at, from, to, inward, height, doors } = spec;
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
        ? new pc.Vec3(centre, (bottom + top) / 2, face + offset)
        : new pc.Vec3(face + offset, (bottom + top) / 2, centre);
      this.piece(name, size, position, material);
    };

    for (let i = 0; i < edges.length; i += 2) {
      const a = edges[i];
      const b = edges[i + 1];
      if (b - a < 0.05) continue;
      // Skirting, its chamfer, the dado band, the capping that finishes it, then the upper wall.
      layer("Wall_Skirting", 0, SKIRT.base, SKIRT.thickness, this.mats.skirting, a, b);
      layer("Wall_Skirting_Chamfer", SKIRT.base, SKIRT.base + SKIRT.chamfer, SKIRT.thickness * 0.6, this.mats.skirting, a, b);
      layer("Wall_Dado", DADO.bottom, DADO.top, DADO.thickness, this.mats.dado, a, b);
      layer("Wall_Capping", CAPPING.bottom, CAPPING.top, CAPPING.thickness, this.mats.capping, a, b);
      layer("Wall_Upper", CAPPING.top, height, UPPER_THICKNESS, this.mats.wallPaint, a, b);
      if (spec.rail && this.detail === "full") {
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

    doors.forEach((door, index) => {
      const open = (spec.open ?? []).includes(index);
      this.doorSet(spec, door, open, spec.labels?.[index]);
    });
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
    if (this.detail === "full") {
      // A shallow lip so the fitting sits in the grid rather than floating under it.
      for (const [dx, dz, sx, sz] of [
        [0.31, 0, 0.02, 0.64],
        [-0.31, 0, 0.02, 0.64],
        [0, 0.31, 0.64, 0.02],
        [0, -0.31, 0.64, 0.02]
      ] as const) {
        this.piece("Luminaire_Lip", new pc.Vec3(sx, 0.02, sz), new pc.Vec3(position.x + dx, y - 0.06, position.z + dz), this.mats.ceilingTee);
      }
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
export function installHospitalArchitecture(app: pc.Application, level: GrayboxScene, mobile: boolean): ArchitectureHandle {
  const detail: "full" | "cheap" = mobile ? "cheap" : "full";
  const mats = createArchitectureMaterials();
  const kit = new Kit(app, mats, detail);

  // The old dressing put its own bands and ceiling over the corridor. The kit owns those now.
  for (const node of [
    ...app.root.find((entity: pc.GraphNode) =>
      /^(Ceiling_(Beam|Panel|Panel_Hanging|Runner_L|Runner_R)|Door_(Jamb|Lintel)|Sign_Left_-?\d+)$/.test(entity.name)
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
    labels: { 0: ["WARD 3"], 1: ["WARD 2"], 2: ["WARD 1"] }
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
    labels: { 0: ["TREATMENT"], 1: ["STORE"] }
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

  // Ceiling field, fittings, services.
  const rect = { minX: -half, maxX: half, minZ: -end, maxZ: end };
  kit.ceiling(rect, ceilingY);
  kit.services(rect, ceilingY);
  for (let z = end - 3; z > -end + 1; z -= 3) {
    kit.luminaire(new pc.Vec3(0, ceilingY - 0.01, z));
  }

  // The undercroft: the spine a player actually walks, and the first space after the corridor to be
  // built from the kit. Same modules, different parameters - that is the whole point of the kit.
  const UNDERCROFT = { halfWidth: 2.1, from: -37.9, to: -23.2, laundry: -30, records: -35 };
  app.root.findByName("Undercroft_Corridor_Floor")?.destroy();
  kit.piece(
    "Floor_Undercroft",
    new pc.Vec3(UNDERCROFT.halfWidth * 2, 0.02, UNDERCROFT.to - UNDERCROFT.from),
    new pc.Vec3(0, 0.005, (UNDERCROFT.from + UNDERCROFT.to) / 2),
    mats.floorService
  );
  kit.wallRun({
    axis: "z",
    at: -UNDERCROFT.halfWidth,
    from: UNDERCROFT.from,
    to: UNDERCROFT.to,
    inward: 1,
    height: CORRIDOR.wallHeight,
    doors: [{ center: UNDERCROFT.laundry, width: CORRIDOR.doorWidth }],
    open: [0],
    rail: true,
    labels: { 0: ["LAUNDRY"] }
  });
  kit.wallRun({
    axis: "z",
    at: UNDERCROFT.halfWidth,
    from: UNDERCROFT.from,
    to: UNDERCROFT.to,
    inward: -1,
    height: CORRIDOR.wallHeight,
    doors: [{ center: UNDERCROFT.records, width: CORRIDOR.doorWidth }],
    labels: { 0: ["RECORDS"] }
  });
  // The threshold from the service passage, with the doorway the player comes through.
  kit.wallRun({
    axis: "x",
    at: UNDERCROFT.to,
    from: -UNDERCROFT.halfWidth,
    to: UNDERCROFT.halfWidth,
    inward: -1,
    height: CORRIDOR.wallHeight,
    doors: [{ center: 0, width: 1.96 }]
  });
  const undercroftRect = { minX: -UNDERCROFT.halfWidth, maxX: UNDERCROFT.halfWidth, minZ: UNDERCROFT.from, maxZ: UNDERCROFT.to };
  kit.ceiling(undercroftRect, ceilingY);
  kit.services(undercroftRect, ceilingY);
  for (let z = UNDERCROFT.to - 2.5; z > UNDERCROFT.from + 1; z -= 3.2) {
    kit.luminaire(new pc.Vec3(0, ceilingY - 0.01, z));
  }
  kit.sign(["LAUNDRY", "RECORDS"], new pc.Vec3(-UNDERCROFT.halfWidth + 0.02, 2.35, UNDERCROFT.to - 1.6), 90, { w: 0.9, h: 0.34 }, { arrow: "right" });

  // Directional signage at the corridor mouth, and a fire exit plate over the security gate.
  kit.sign(["WARD 1 - 3", "THEATRE"], new pc.Vec3(-half + 0.02, 2.35, end - 2.2), 90, { w: 0.9, h: 0.34 }, { arrow: "right" });
  kit.sign(["FIRE EXIT"], new pc.Vec3(0.0, 2.62, -end - CORRIDOR.wallThickness / 2 + 0.03), 0, { w: 0.7, h: 0.26 }, { invert: true });

  // The corridor floor is terrazzo, and it is a kit module like the rest: the old floor was a
  // primitive whose UVs run 0..1 per face, so a 30 m corridor stretched one tile over its length.
  app.root.findByName("Floor_Corridor")?.destroy();
  kit.piece("Floor_Corridor_Terrazzo", new pc.Vec3(half * 2, 0.02, end * 2), new pc.Vec3(0, 0.005, 0), mats.vinyl);

  // The pickups stop being glowing boxes: a torch looks like a torch.
  dressPickups(level.pickups, mats);
  dressFurniture(app, mats);
  dressWasteBags(app, mats);

  kit.finalize();

  void Promise.all([
    loadSurface(app, SURFACES.wall),
    loadSurface(app, SURFACES.dado),
    loadSurface(app, SURFACES.floor),
    loadSurface(app, SURFACES.ceiling)
  ])
    .then(([wall, dado, floorSurface, ceiling]) => {
      // Painted plaster above the dado, at 2.4 m a repeat, kept pale and slightly green.
      applySurface(mats.wallPaint, wall, 2.4, { gloss: 0.13, metalness: 0.0, tint: new pc.Color(0.7, 0.73, 0.68) });
      // Tiles 141 is a 2 m tile field, so one repeat is 2 m.
      applySurface(mats.dado, dado, 2.0, { gloss: 0.34, metalness: 0.02, tint: new pc.Color(0.88, 0.88, 0.85) });
      applySurface(mats.ceilingTile, ceiling, 2.4, { gloss: 0.1, metalness: 0.0, tint: new pc.Color(0.74, 0.74, 0.71) });
      applySurface(mats.floorService, wall, 2.4, { gloss: 0.3, metalness: 0.02, tint: new pc.Color(0.42, 0.43, 0.4) });
      applySurface(mats.vinyl, floorSurface, 2.0, { gloss: 0.5, metalness: 0.02, tint: new pc.Color(0.76, 0.78, 0.75) });
      // The leaf, frame and skirting reuse those sets with their own paint, so nothing reads plastic.
      applySurface(mats.doorLeaf, wall, 1.2, { gloss: 0.24, metalness: 0.0, tint: new pc.Color(0.46, 0.51, 0.47) });
      applySurface(mats.skirting, dado, 0.8, { gloss: 0.3, metalness: 0.02, tint: new pc.Color(0.24, 0.25, 0.23) });
      applySurface(mats.doorFrame, dado, 0.8, { gloss: 0.3, metalness: 0.02, tint: new pc.Color(0.3, 0.32, 0.3) });
    })
    .catch((error) => console.warn("Architecture textures unavailable, keeping flat materials", error));

  console.info(`[architecture] ${kit.count} modules, ${kit.triangles()} triangles, ${kit.drawCalls()} draw calls, detail ${detail}`);

  return {
    modules: kit.count,
    triangleCount: () => kit.triangles(),
    drawCalls: () => kit.drawCalls(),
    destroy: () => {
      kit.destroy();
      void level;
    }
  };
}
