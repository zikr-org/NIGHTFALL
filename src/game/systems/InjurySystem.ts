import * as pc from "playcanvas";

/**
 * Damage you can see on the body, and the body's answer to it.
 *
 * WHAT THIS IS FOR. Health was a number and a bar. The survivor took hits and looked exactly the
 * same at 5 as at 100 - same skin, same coat, same stride. He asked for the hero to show injuries
 * on his body and to react to them; this is the first half of that sentence.
 *
 * WHY IT PAINTS TEXTURES INSTEAD OF ADDING A LAYER.
 *
 * The body is not one mesh with one material. survivor_c19 is eight meshes and twelve materials:
 * skin (Human.body), lips, fingernails, ears, eyeballs (Human.high-poly), the jacket and its sleeve,
 * the shorts, the shoes and three bag parts. Blood painted only into the skin map puts it on his
 * hands and face and leaves the coat spotless, which reads as a costume fault rather than an injury.
 * So every material that carries a diffuse map gets the same treatment, each in its own UV space.
 *
 * The alternatives all cost something every frame, and this game's loudest complaint is already
 * performance:
 *
 *   - geometry-free decals: a projected mesh per wound (+1 draw call each, plus a depth/normal
 *     pass to project against);
 *   - a second material layer over the body: +1 draw call and a second full skinning pass over
 *     7,664 vertices, every frame, forever, plus z-fighting at every wound;
 *   - a shader chunk override sampling a damage map: one extra texture fetch per fragment, which is
 *     cheap, but it needs a custom uniform and a chunk override that has never been compiled in this
 *     build. That is the route to take if this one ever fails in the field.
 *
 * This one costs ZERO per frame: no draw call, no extra fragment, no new shader variant, no skinned
 * mesh. The whole cost is one 1024x1024 composite and upload per hit - about 4 MB, a few
 * milliseconds, on the frame the hit lands and never again.
 *
 * WHERE THE WOUNDS GO. Not by hand-picked UV coordinates: those belong to one export and break on
 * the next. A wound site is a band of BIND-POSE geometry (height and side, in the model's own
 * metres), and the vertices inside that band give their UVs. Blood therefore lands on the forearm
 * because the forearm's vertices are there, and it rides the skin correctly because the UVs are the
 * mesh's own.
 *
 * TWO THINGS THAT MUST BE COPIED FROM THE ORIGINAL TEXTURE or the blood is mirrored or washed out:
 * flipY and the colour space (srgb). Mipmaps stay on, or the wound shimmers at three metres.
 */

/** One place a wound can open: a band of the bind pose, in metres, plus how big it is. */
export interface WoundSite {
  readonly id: string;
  /** Radius of the wound in metres, measured on the skin. */
  readonly radius: number;
  /** Bind-pose bounds, in the model's own space: x right, y up from the feet, z forward. */
  readonly box: { x0: number; x1: number; y0: number; y1: number; z0?: number; z1?: number };
}

/**
 * The order wounds open in, worst first, so a half-dead man has the ones that read at 3 m.
 * Bands are the survivor's bind pose as measured on survivor_c19-0fc694d1.glb on 1 Jan:
 * bbox x -0.571..0.571 (arms out), y 0.181..1.784, z -0.057..0.377.
 */
export const WOUND_SITES: readonly WoundSite[] = [
  { id: "left-forearm", radius: 0.05, box: { x0: -0.62, x1: -0.30, y0: 1.00, y1: 1.35 } },
  { id: "right-shoulder", radius: 0.055, box: { x0: 0.15, x1: 0.36, y0: 1.33, y1: 1.55 } },
  { id: "chest", radius: 0.06, box: { x0: -0.14, x1: 0.14, y0: 1.22, y1: 1.45, z0: 0.02 } },
  { id: "left-thigh", radius: 0.06, box: { x0: -0.24, x1: -0.04, y0: 0.55, y1: 0.88 } },
  { id: "face", radius: 0.035, box: { x0: -0.09, x1: 0.09, y0: 1.60, y1: 1.72, z0: 0.04 } },
  { id: "right-ribs", radius: 0.055, box: { x0: 0.10, x1: 0.24, y0: 1.08, y1: 1.28 } },
  { id: "left-hand", radius: 0.035, box: { x0: -0.62, x1: -0.40, y0: 0.95, y1: 1.18 } },
  { id: "back", radius: 0.07, box: { x0: -0.20, x1: 0.20, y0: 1.12, y1: 1.42, z1: 0.0 } }
];

/** Materials that carry eyes rather than skin; a face wound must never paint into these. */
const EYE_MATERIALS = /high-poly|eyeball|cornea|iris/i;

/** Health at which each extra wound opens. Beyond the table he is as marked as he gets. */
const WOUND_HEALTH_STEPS = [88, 76, 64, 52, 40, 28, 18, 10];

/** Blood colour, in sRGB 0-255 before compositing: dark, drying, not arterial red. */
const BLOOD_CORE = { r: 96, g: 18, b: 16 };
const BLOOD_EDGE = { r: 58, g: 12, b: 12 };

/** A material we can paint, with the geometry that tells us where its UVs are. */
interface PaintTarget {
  readonly material: pc.StandardMaterial;
  readonly positions: Float32Array;
  readonly uvs: Float32Array;
  /** UV units per metre on this surface, measured from its triangles; the splat scale. */
  readonly uvPerMetre: number;
  /** Pixels this wound set has already written into this material's canvas. */
  canvas: HTMLCanvasElement | null;
  texture: pc.Texture | null;
  /** The untouched pixels, so a repaint never stacks blood on blood. */
  base: HTMLCanvasElement | null;
}

function meshInstancesOf(entity: pc.Entity): pc.MeshInstance[] {
  const out: pc.MeshInstance[] = [];
  const walk = (node: pc.Entity): void => {
    if (node.render?.meshInstances) out.push(...node.render.meshInstances);
    for (const child of node.children) walk(child as pc.Entity);
  };
  walk(entity);
  return out;
}

/** UV units per metre on a surface, from its own triangles. Zero when it has no area. */
function uvDensity(positions: Float32Array, uvs: Float32Array): number {
  let area3 = 0;
  let area2 = 0;
  const n = Math.min(positions.length, uvs.length * 3) / 3;
  // Vertices are walked in the order the exporter wrote them; the mesh is triangle soup, so
  // consecutive triples are one face on every MPFB export we load.
  for (let i = 0; i + 2 < n; i += 3) {
    const ax = positions[i * 3], ay = positions[i * 3 + 1], az = positions[i * 3 + 2];
    const bx = positions[i * 3 + 3], by = positions[i * 3 + 4], bz = positions[i * 3 + 5];
    const cx = positions[i * 3 + 6], cy = positions[i * 3 + 7], cz = positions[i * 3 + 8];
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    area3 += 0.5 * Math.hypot(nx, ny, nz);
    const au = uvs[i * 2], av = uvs[i * 2 + 1];
    const bu = uvs[i * 2 + 2], bv = uvs[i * 2 + 3];
    const cu = uvs[i * 2 + 4], cv = uvs[i * 2 + 5];
    area2 += 0.5 * Math.abs((bu - au) * (cv - av) - (cu - au) * (bv - av));
  }
  if (area3 <= 1e-9 || area2 <= 1e-12) return 0;
  return Math.sqrt(area2 / area3);
}

export class InjurySystem {
  private readonly root: pc.Entity;
  private readonly app: pc.Application;
  private targets: PaintTarget[] = [];
  private model: pc.Entity | null = null;
  private health = 100;
  /** Current health the body is painted for, for the harness and the report. */
  get currentHealth(): number { return this.health; }

  /**
   * Movement scale for the controller: 1 unhurt, 0.85 below 30 health, 0.78 below 10.
   *
   * The constraint is that an injury must never turn a chase he could survive into one he cannot.
   * A stalker's chase speed is 1.9 m/s and the walk is 1.47; at 0.78 the walk is 1.15, which is
   * still above the creatures' shamble and still survivable in a corridor he knows. Nothing here
   * touches the sprint below 0.6, which is the floor set in PlayerController.setInjured.
   */
  get speedScale(): number {
    if (this.health > 30) return 1;
    return this.health > 10 ? 0.85 : 0.78;
  }
  private painted = 0;
  private flinchLeft = 0;
  private readonly flinchSeconds = 0.42;
  private restY = 0;
  private limpPhase = 0;

  constructor(root: pc.Entity) {
    this.root = root;
    this.app = pc.Application.getApplication() as pc.Application;
  }

  /** True once the imported body has been found and its materials are paintable. */
  get ready(): boolean { return this.targets.length > 0; }
  /** How many wounds are currently on him, for the harness and the report. */
  get wounds(): number { return this.painted; }

  /**
   * Puts the body at a health value and paints exactly the wound set that health has earned.
   * Called on every hit; also the harness entry point, so a frame at 50 health is reproducible
   * without needing to be hit twice.
   */
  setHealth(health: number): void {
    const clamped = Math.max(0, Math.min(100, Math.round(health)));
    this.health = clamped;
    const wanted = WOUND_HEALTH_STEPS.filter((step) => clamped <= step).length;
    if (wanted === this.painted) return;
    this.painted = wanted;
    this.repaint();
  }

  /**
   * The body's answer to being hit: a short recoil, read from the same hit that hurt him.
   *
   * The rest height is read HERE, not when the model is found: groundModelToFloor lands the body a
   * frame or two after it appears, so a height captured at discovery can be stale by the first hit
   * and the flinch would drop him into the floor.
   */
  flinch(): void {
    if (this.model) this.restY = this.model.getLocalPosition().y;
    this.flinchLeft = this.flinchSeconds;
  }

  update(dt: number): void {
    if (!this.model) this.findModel();
    if (!this.model) return;
    // THE LIMP. A short bob on the body's own transform, in step with the stride rather than with
    // the clock, so it reads as a leg that will not take the weight rather than as a vibrating man.
    // Below 30 health only, and it never touches the height the body stands at when he stops.
    // A LIMP IS ASYMMETRIC OR IT IS A HOP. One leg takes the weight and the other does not, so the
    // cycle has two different halves: a deep dip and a lateral shift on the bad-leg step, a shallow
    // one on the good. The bad leg is the RIGHT one - the wounds in the frames are on his right
    // cheek, right jaw and right arm - so the weight goes to the LEFT, which is the side that is not
    // bleeding, and the body leans that way. The phase is slow on purpose: an injured man does not
    // step faster.
    const hurt = this.speedScale < 1;
    this.limpPhase = (this.limpPhase + dt * (hurt ? 2.0 : 0)) % (Math.PI * 2);
    if (this.flinchLeft <= 0) {
      if (!hurt) { this.model.setLocalPosition(0, this.restY, 0); return; }
      const step = Math.sin(this.limpPhase);
      // step < 0 is the bad (right) leg taking the weight: deeper dip, and the body carried left.
      const bad = step < 0;
      const dip = bad ? 0.035 * Math.abs(step) : 0.014 * Math.abs(step);
      // The model is turned 180 degrees to face -Z, so a positive local x is his LEFT in world terms
      // only if the yaw is accounted for; the lean is applied in model space and reads correctly
      // from both the front and the behind camera because it is the body's own axis.
      const lean = bad ? 0.03 * Math.abs(step) : 0.012 * Math.abs(step);
      this.model.setLocalPosition(lean, this.restY - dip, 0);
      return;
    }
    this.flinchLeft = Math.max(0, this.flinchLeft - dt);
    // A hit is a flinch away and a sag down, easing back out. Cheap: one entity transform.
    const t = this.flinchLeft / this.flinchSeconds;
    const punch = Math.sin(t * Math.PI) * 0.055;
    const sag = Math.sin(t * Math.PI) * 0.035;
    this.model.setLocalPosition(0, this.restY - sag, -punch);
    if (this.flinchLeft === 0) this.model.setLocalPosition(0, this.restY, 0);
  }

  /** The imported body appears asynchronously; wait for it rather than guessing a frame. */
  private findModel(): void {
    const found = this.root.findOne((node) => node.name === "Player_Model") as pc.Entity | null;
    if (!found) return;
    const targets: PaintTarget[] = [];
    for (const instance of meshInstancesOf(found)) {
      const material = instance.material;
      if (!(material instanceof pc.StandardMaterial) || !material.diffuseMap) continue;
      // THE EYEBALLS ARE NOT SKIN, AND THE FACE BAND COVERS THEM.
      //
      // Measured on survivor_c19-0fc694d1.glb: Human.high-poly's 552 vertices sit at x -0.047..0.047,
      // y 1.654..1.685, z 0.126..0.150 - entirely inside the "face" wound band (x -0.09..0.09,
      // y 1.60..1.72, z >= 0.04). Left in, the face wound would composite blood into the eye atlas
      // and he would bleed from the iris. Excluded by name, which is also how the material is
      // identified everywhere else in this tree.
      if (EYE_MATERIALS.test(material.name)) continue;
      // PlayCanvas 2.6 has no Mesh.geometry: positions and UVs come out of the vertex buffer by
      // channel, into arrays we own. The lane's original read the geometry object, which does not
      // exist on this version and never compiled.
      const mesh = instance.mesh;
      if (!mesh || !mesh.vertexBuffer) continue;
      const vertexCount = mesh.vertexBuffer.numVertices;
      if (!vertexCount) continue;
      const positions = new Float32Array(vertexCount * 3);
      if (!mesh.getPositions(positions)) continue;
      const uvs = new Float32Array(vertexCount * 2);
      if (!mesh.getUvs(0, uvs)) continue;
      const density = uvDensity(positions, uvs) || 0.55;
      targets.push({ material, positions, uvs, uvPerMetre: density, canvas: null, texture: null, base: null });
    }
    if (!targets.length) return;
    this.model = found;
    this.restY = found.getLocalPosition().y;
    this.targets = targets;
    // A body that arrives after the first hit still shows the wounds it earned before it loaded.
    if (this.painted > 0) this.repaint();
  }

  /**
   * Draws the wound set for the current health into every paintable material.
   *
   * The base pixels are copied once per material and kept, so a second repaint starts from clean
   * skin instead of stacking blood on the last splat.
   */
  private repaint(): void {
    for (const target of this.targets) {
      const map = target.material.diffuseMap as pc.Texture;
      const source = map.getSource() as CanvasImageSource | null;
      if (!source) continue;
      const width = map.width || 1024;
      const height = map.height || 1024;
      if (!target.base) {
        const base = document.createElement("canvas");
        base.width = width; base.height = height;
        const bctx = base.getContext("2d");
        if (!bctx) continue;
        bctx.drawImage(source, 0, 0, width, height);
        target.base = base;
      }
      const canvas = document.createElement("canvas");
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;
      ctx.drawImage(target.base, 0, 0);

      for (let i = 0; i < this.painted && i < WOUND_SITES.length; i += 1) {
        this.stamp(ctx, target, WOUND_SITES[i], width, height, i);
      }

      target.canvas = canvas;
      this.upload(target, canvas, map);
    }
  }

  /** One wound: a dark core, a torn edge, and a few runnels, at every UV this band owns. */
  private stamp(
    ctx: CanvasRenderingContext2D,
    target: PaintTarget,
    site: WoundSite,
    width: number,
    height: number,
    seed: number
  ): void {
    const { positions, uvs } = target;
    const radius = Math.max(1.5, site.radius * target.uvPerMetre * width);
    let stamped = 0;
    const step = Math.max(1, Math.floor(positions.length / 3 / 900));
    for (let v = 0; v < positions.length / 3; v += step) {
      const x = positions[v * 3], y = positions[v * 3 + 1], z = positions[v * 3 + 2];
      if (x < site.box.x0 || x > site.box.x1 || y < site.box.y0 || y > site.box.y1) continue;
      if (site.box.z0 !== undefined && z < site.box.z0) continue;
      if (site.box.z1 !== undefined && z > site.box.z1) continue;
      const u = uvs[v * 2] * width;
      const w = (1 - uvs[v * 2 + 1]) * height;
      // One splat per cluster of vertices, not one per vertex: a wound is a wound, not a rash.
      if (stamped > 3) break;
      stamped += 1;
      const r = radius * (0.85 + ((seed * 37 + stamped * 11) % 7) / 20);
      const core = ctx.createRadialGradient(u, w, 0, u, w, r);
      core.addColorStop(0, `rgba(${BLOOD_CORE.r},${BLOOD_CORE.g},${BLOOD_CORE.b},0.92)`);
      core.addColorStop(0.55, `rgba(${BLOOD_EDGE.r},${BLOOD_EDGE.g},${BLOOD_EDGE.b},0.66)`);
      core.addColorStop(1, "rgba(52,10,10,0)");
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(u, w, r, 0, Math.PI * 2);
      ctx.fill();
      // A runnel: blood runs down the body, which on a UV sheet means toward the feet.
      ctx.strokeStyle = `rgba(${BLOOD_EDGE.r},${BLOOD_EDGE.g},${BLOOD_EDGE.b},0.55)`;
      ctx.lineWidth = Math.max(1, r * 0.28);
      ctx.beginPath();
      ctx.moveTo(u, w);
      ctx.quadraticCurveTo(u + r * 0.25, w + r * 1.6, u + r * 0.1, w + r * 2.6);
      ctx.stroke();
    }
  }

  /**
   * Swaps the painted canvas in, copying the two properties that decide whether it lands right:
   * flipY (or the blood appears mirrored) and the colour space (or it is washed out).
   */
  private upload(target: PaintTarget, canvas: HTMLCanvasElement, original: pc.Texture): void {
    const app = this.app;
    if (!app) return;
    if (!target.texture) {
      target.texture = new pc.Texture(app.graphicsDevice, {
        width: canvas.width,
        height: canvas.height,
        format: pc.PIXELFORMAT_SRGBA8,
        mipmaps: true,
        minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR,
        magFilter: pc.FILTER_LINEAR,
        addressU: original.addressU,
        addressV: original.addressV,
        anisotropy: original.anisotropy,
        flipY: original.flipY
      });
      const typed = target.texture as unknown as { srgb?: boolean };
      if (typed.srgb !== undefined) typed.srgb = (original as unknown as { srgb?: boolean }).srgb ?? true;
      target.texture.setSource(canvas);
      target.material.diffuseMap = target.texture;
      target.material.update();
      return;
    }
    target.texture.setSource(canvas);
    target.texture.upload();
  }
}
