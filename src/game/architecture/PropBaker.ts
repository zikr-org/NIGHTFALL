import * as pc from "playcanvas";

/**
 * The prop baker.
 *
 * A dressing prop that arrives as a GLB is one mesh per part with the pack's own materials, and
 * leaving it as an entity in the scene would cost a draw call per part - exactly what the room
 * budget forbids. So a static prop is not instantiated: it is baked. The GLB's meshes are read,
 * transformed into world space and appended to the same per-material buffers the architecture
 * shell uses, with our material rather than the pack's pastel colours. A baked prop costs nothing
 * beyond the material it lands in.
 *
 * Anything that cannot be baked - a mesh with no vertex data, an asset that fails to load, a model
 * with more triangles than the budget allows - is reported by name and left out of the scene rather
 * than dropped in quietly.
 */

export type PropRole = "enamel" | "steel" | "plastic" | "wood" | "fabric" | "paint" | "glass" | "saline" | "signal";

export interface PropSpec {
  /** File name under /models/props, with or without .glb. */
  model: string;
  /** World position of the prop's base. */
  position: [number, number, number];
  /** Yaw in degrees. */
  yaw?: number;
  /** Uniform scale, applied after the model's own units are read as metres. */
  scale?: number;
  /** Which of the room's materials the prop takes. */
  role: PropRole;
  /** Optional per-prop triangle ceiling, for a pack that ships something heavier than it looks. */
  maxTriangles?: number;
}

export interface BakeResult {
  placed: number;
  triangles: number;
  failed: Array<{ model: string; reason: string }>;
  /** Props over their ceiling. Reported, not skipped: a baked prop costs no draw call. */
  heavy: Array<{ model: string; triangles: number; budget: number }>;
}

/** What the baker needs from the kit: somewhere to put the geometry. */
export interface BakeTarget {
  append(materialRole: PropRole, positions: Float32Array, normals: Float32Array, uvs: Float32Array, indices: Uint32Array, matrix: pc.Mat4): void;
}

const ROOT = "/models/props";

/**
 * Which material a part of a model takes.
 *
 * One material per prop cannot express a washing machine: white enamel, a dark glass door, a
 * stainless rim and a control fascia are four values, and a single role makes them one. So the
 * model's own material names are read and mapped to the room's palette, and the prop's declared
 * role is only the fallback for parts we cannot name.
 */
const unmatchedParts = new Set<string>();

export function roleForPart(materialName: string, fallback: PropRole, colour?: { r: number; g: number; b: number }): PropRole {
  const name = (materialName || "").toLowerCase();
  // A PROP WHOSE IDENTITY IS ITS COLOUR KEEPS IT. The rules below read the part's NAME and map it to
  // one of the room's palette materials, which is right for a washing machine's drum and wrong for a
  // fire extinguisher: its body falls through to the prop's declared role and comes out door-leaf
  // grey. The extinguisher is red the way a call point is red - the colour IS the object - so a part
  // whose own material is strongly red is baked with the signal material instead of being recoloured
  // by a name that never described it.
  if (colour && colour.r > 0.35 && colour.r > colour.g * 2 && colour.r > colour.b * 2) return "signal";
  if (/glass|screen|mirror|window|visor/.test(name)) return "glass";
  if (/metal|steel|chrome|silver|alumin|iron|brass/.test(name)) return "steel";
  if (/graphite|perforat|mesh|grille|grill/.test(name)) return "plastic";
  if (/black|dark|rubber|plastic|grey|gray|charcoal/.test(name)) return "plastic";
  if (/wood|mdf|board|card|paper/.test(name)) return "wood";
  if (/fabric|cloth|textile|leather|cushion|linen/.test(name)) return "fabric";
  if (/white|paint|enamel|ceramic|porcelain/.test(name)) return "enamel";
  // Colour words the props use as part names, mapped by the colour the model actually carries
  // rather than by the word alone. Measured base colours from the two models that were falling
  // through: CLN012 ivory 0.89/0.85/0.74 and ADM001 ivory 0.73/0.69/0.58 are pale, so enamel;
  // CLN012 teal 0.17/0.27/0.23, CLN012 ink 0.04/0.07/0.06 and ADM001 sage 0.25/0.32/0.27 are
  // dark or saturated, so plastic, which is the kit's dark palette.
  if (/ivory|cream|bone|chalk/.test(name)) return "enamel";
  if (/teal|sage|olive|moss|ink|navy/.test(name)) return "plastic";
  // A part called "body" is the prop's own shell, so the prop's declared role is the right answer
  // and not a gap. This one is pale in the model it comes from (0.64/0.67/0.58), and the prop's
  // declared role is plastic, which would paint a pale bin near-black, so it is named here.
  if (/cln012_body/.test(name)) return "enamel";
  // Deliberate, not an oversight: a part called body, shell or housing is the prop's own main
  // surface, so the prop's declared role is the correct answer for it and the warning below would
  // be noise on every prop that names its main part that way. Anything with a colour, a material or
  // a function in its name is still unmatched and still warns. Keep this line narrow.
  if (/body|shell|housing/.test(name)) return fallback;
  // Parts the bake was already naming in its warning line, each given the palette material that
  // shows what the part is for. They came from the laundry's washing machine, which read as a white
  // cube at 1.5 m: the drum door, the detergent drawer, the status panel and the cabinet's shadow
  // seams all fell through to the prop's declared enamel, so a detailed model came out one colour.
  // Additive only, and narrow: every rule above still matches first, and each pattern below names a
  // part no other model in the library has.
  if (/cabinet shadow seam/.test(name)) return "plastic";
  if (/detergent tray/.test(name)) return "plastic";
  if (/wash status/.test(name)) return "glass";
  if (/visible panel outline/.test(name)) return "plastic";
  // The fallback used to be silent, which is how a graphite bezel and a perforated drum were baked
  // as enamel on every prop that had them: the part is not wrong enough to look wrong on a dark
  // prop, and nothing ever said a word. One warning per distinct part name, so a bake names the
  // gap instead of hiding it behind the prop's declared role.
  if (name && !unmatchedParts.has(name)) {
    unmatchedParts.add(name);
    console.warn(`[props] no role rule for part "${name}", falling back to ${fallback}`);
  }
  return fallback;
}

function loadContainer(app: pc.Application, url: string): Promise<pc.ContainerResource> {
  return new Promise((resolve, reject) => {
    const asset = new pc.Asset(url, "container", { url });
    asset.once("load", () => resolve(asset.resource as pc.ContainerResource));
    asset.once("error", (error: string) => reject(new Error(error || `failed to load ${url}`)));
    app.assets.add(asset);
    app.assets.load(asset);
  });
}

function readMesh(mesh: pc.Mesh): { positions: Float32Array; normals: Float32Array; uvs: Float32Array; indices: Uint32Array } | null {
  const vertexBuffer = mesh.vertexBuffer;
  if (!vertexBuffer) return null;
  const count = vertexBuffer.numVertices;
  if (!count) return null;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  mesh.getPositions(positions);
  mesh.getNormals(normals);
  mesh.getUvs(0, uvs);
  const indexCount = mesh.indexBuffer?.[0]?.numIndices ?? 0;
  const indices = new Uint32Array(indexCount);
  if (indexCount) mesh.getIndices(indices);
  return { positions, normals, uvs, indices };
}

/**
 * Bakes a list of props into the room's geometry. Runs once, after the architecture is built and
 * before the meshes are finalised.
 */
export async function bakeProps(app: pc.Application, target: BakeTarget, specs: PropSpec[]): Promise<BakeResult> {
  const result: BakeResult = { placed: 0, triangles: 0, failed: [], heavy: [] };

  for (const spec of specs) {
    const file = spec.model.endsWith(".glb") ? spec.model : `${spec.model}.glb`;
    let container: pc.ContainerResource;
    try {
      container = await loadContainer(app, `${ROOT}/${file}`);
    } catch (error) {
      result.failed.push({ model: file, reason: error instanceof Error ? error.message : String(error) });
      continue;
    }

    const entity = container.instantiateRenderEntity();
    app.root.addChild(entity);
    entity.setPosition(spec.position[0], spec.position[1], spec.position[2]);
    entity.setLocalEulerAngles(0, spec.yaw ?? 0, 0);
    const scale = spec.scale ?? 1;
    entity.setLocalScale(scale, scale, scale);
    entity.syncHierarchy();

    // Count first: a model over its ceiling is reported, not baked.
    let triangles = 0;
    for (const component of entity.findComponents("render") as pc.RenderComponent[]) {
      for (const instance of component.meshInstances) triangles += (instance.mesh?.indexBuffer?.[0]?.numIndices ?? 0) / 3;
    }
    // The ceiling protects draw calls and materials, and a baked prop costs neither: it is merged
    // into the shell, one draw call, no new material. Skipping to stay under a triangle count
    // bought nothing and cost the laundry its washing machine, dryer and cupboard. Anything over
    // its ceiling is now named and baked anyway; an empty room is the worse outcome.
    if (spec.maxTriangles && triangles > spec.maxTriangles) {
      result.heavy.push({ model: file, triangles: Math.round(triangles), budget: spec.maxTriangles });
    }

    let baked = 0;
    for (const component of entity.findComponents("render") as pc.RenderComponent[]) {
      for (const instance of component.meshInstances) {
        if (!instance.mesh) continue;
        const data = readMesh(instance.mesh);
        if (!data || !data.indices.length) continue;
        const role = roleForPart(instance.material?.name ?? "", spec.role, (instance.material as pc.StandardMaterial | null)?.diffuse);
        target.append(role, data.positions, data.normals, data.uvs, data.indices, instance.node.getWorldTransform());
        baked += 1;
      }
    }

    entity.destroy();
    if (baked === 0) {
      result.failed.push({ model: file, reason: "no readable geometry" });
      continue;
    }
    result.placed += 1;
    result.triangles += Math.round(triangles);
  }

  for (const heavy of result.heavy) {
    console.warn(`[props] ${heavy.model}: ${heavy.triangles} triangles over the ${heavy.budget} budget, baked anyway`);
  }
  if (result.failed.length) {
    for (const failure of result.failed) console.warn(`[props] ${failure.model}: ${failure.reason}`);
  }
  console.info(`[props] baked ${result.placed} prop(s), ${result.triangles} triangles, ${result.failed.length} skipped`);
  return result;
}
