import * as pc from "playcanvas";

/**
 * Collapses duplicate material instances onto one.
 *
 * The level is built from many small factories, and each of them clones the material it was handed
 * so that it can set its own tiling. Measured at the corridor pose: 393 material instances over 184
 * names, and one name - "Untitled" - was 69 separate instances over two meshes, worth 105 draw
 * calls. Two materials with identical parameters cannot merge in the renderer, by definition, so
 * every duplicate is a draw call that will never batch.
 *
 * The signature is deliberately conservative: a material only merges with another that has the same
 * name, the same shading parameters and the same textures. Anything a pass has customised - a tint,
 * a different repeat, a swapped map - stays its own material, because the point is to remove
 * duplicates and not to flatten variety.
 */
export interface DedupeReport {
  instances: number;
  distinct: number;
  merged: number;
  pairsBefore: number;
  pairsAfter: number;
}

const TEXTURES = ["diffuseMap", "normalMap", "emissiveMap", "metalnessMap", "glossMap", "aoMap", "opacityMap", "heightMap"] as const;
const SCALARS = ["blendType", "cull", "opacity", "alphaTest", "depthWrite", "depthTest", "useLighting", "useFog", "useSkybox", "emissiveIntensity", "metalness", "gloss", "specularityFactor"] as const;

const round = (value: number): string => (Math.round(value * 1000) / 1000).toString();

function signature(material: pc.StandardMaterial): string {
  const parts: string[] = [material.name ?? ""];
  for (const key of SCALARS) {
    const value = (material as unknown as Record<string, unknown>)[key];
    if (typeof value === "number") parts.push(`${key}=${round(value)}`);
    else if (typeof value === "boolean") parts.push(`${key}=${value ? 1 : 0}`);
  }
  for (const key of TEXTURES) {
    const texture = (material as unknown as Record<string, unknown>)[key] as pc.Texture | null | undefined;
    parts.push(`${key}=${texture ? `${texture.name ?? "?"}:${texture.width}x${texture.height}` : "-"}`);
  }
  const diffuse = material.diffuse;
  if (diffuse) parts.push(`d=${round(diffuse.r)},${round(diffuse.g)},${round(diffuse.b)}`);
  const emissive = material.emissive;
  if (emissive) parts.push(`e=${round(emissive.r)},${round(emissive.g)},${round(emissive.b)}`);
  const tiling = material.diffuseMapTiling;
  if (tiling) parts.push(`t=${round(tiling.x)},${round(tiling.y)}`);
  const offset = material.diffuseMapOffset;
  if (offset) parts.push(`o=${round(offset.x)},${round(offset.y)}`);
  return parts.join("|");
}

export function dedupeMaterials(app: pc.Application): DedupeReport {
  const canonical = new Map<string, pc.Material>();
  let instances = 0;
  let merged = 0;
  const pairsBefore = new Set<string>();
  const pairsAfter = new Set<string>();

  app.root.forEach((node) => {
    const render = (node as pc.Entity).render;
    if (!render) return;
    for (const instance of render.meshInstances) {
      const material = instance.material as pc.StandardMaterial | null;
      // A meshless instance has no geometry to draw and nothing to merge; skipping it is the only
      // correct answer, because a material shared onto no mesh saves no draw call.
      const mesh = instance.mesh;
      if (!material || !mesh) continue;
      instances += 1;
      pairsBefore.add(`${mesh.id}|${material.id}`);
      const key = signature(material);
      const existing = canonical.get(key);
      if (existing && existing !== material) {
        instance.material = existing;
        merged += 1;
      } else if (!existing) {
        canonical.set(key, material);
      }
      pairsAfter.add(`${mesh.id}|${(instance.material as pc.Material).id}`);
    }
  });

  const report: DedupeReport = { instances, distinct: canonical.size, merged, pairsBefore: pairsBefore.size, pairsAfter: pairsAfter.size };
  console.info(`[materials] dedupe: ${instances} instances, ${canonical.size} distinct, ${merged} merged; ` +
    `(mesh, material instance) pairs ${report.pairsBefore} -> ${report.pairsAfter}`);
  return report;
}

/**
 * Puts the static shell that nobody ever handed to the batcher into one.
 *
 * Measured at the corridor pose before this pass: 1,352 visible mesh instances, of which 453 were
 * inside a batch group and 899 were not - two thirds of the corridor drawing one call per box. The
 * worst of them were a single mesh with a single material drawn over and over (paint 69 calls, pipe
 * 90, wallPaint 87, capping 71, dado 70, floorService 54).
 *
 * What it refuses to touch is the part that matters. A merged batch cannot be un-merged, and an
 * entity that the game disables later would stay on screen inside it, so anything that moves,
 * opens, is picked up, is revealed by a story beat, is a character, or is disabled at boot stays
 * out. That is a deliberate loss of draw calls in exchange for not inventing a bug that only shows
 * up in one room.
 */
// TOKENS ARE WORD-BOUNDED, AND THAT IS NOT COSMETIC. An unbounded `Rig` matches inside "Right", so it
// swallowed every right-hand wall in the hospital - corridor, outer, undercroft, generator room,
// service passage - and the whole right side of the level was never offered to the batcher. The same
// question was asked of the other short tokens: `Gate` matched `SecurityGate_Lintel`, which is static
// architecture. A guard that protects more than it was written to protect is a silent exclusion.
const B = (word: string): string => `(^|[^a-z])${word}([^a-z]|$)`;
const NEVER_BATCH = new RegExp(
  ["Door", "Gate", "Leaf", "Shutter", "Hatch", "Pickup", "Player", "Companion", "Stalker", "Monster",
    "Crawler", "Presence", "Nurse", "Warden", "Patient", "Torch", "Flashlight", "Rig", "Bone", "Body",
    "Story", "Checkpoint", "Linen", "Vent", "Decal", "Glass"].map(B).join("|") +
  // Panels stay out, but only where the name does not end in a wall-panel index: `Wall_*_panel_3` is a
  // wall surface and `Wall_Utility_Panel` is a control panel somebody opens.
  "|Panel(?!s?_?\\d)",
  "i");

export interface BatchReport {
  batched: number;
  skippedMoving: number;
  skippedDisabled: number;
  groups: number;
}

let shellBatch: { batcher: pc.BatchManager; group: pc.BatchGroup } | null = null;

export function batchStaticGeometry(app: pc.Application): BatchReport {
  const batcher = (app as pc.Application & { batcher?: pc.BatchManager }).batcher;
  const report: BatchReport = { batched: 0, skippedMoving: 0, skippedDisabled: 0, groups: 0 };
  if (!batcher) return report;

  // ONE group for the life of the batcher. This pass now runs more than once - the architecture kit
  // builds its walls inside an async look pass, after the first run - and `addGroup` with no id mints
  // a NEW group on every call, so a second run would leave the shell split across two groups with the
  // same name and a third of the level in each.
  if (!shellBatch || shellBatch.batcher !== batcher) {
    const created = batcher.addGroup("nightfall_static_shell", false, 240);
    if (!created) return report;
    shellBatch = { batcher, group: created };
  }
  const group = shellBatch.group;
  report.groups = 1;

  // Walked as a GraphNode, not as an Entity: an entity's parent is typed GraphNode, and a node that
  // is not an entity genuinely has no enabled flag - it must not be read as disabled, because then
  // every batch candidate under a bare node would be skipped for a reason that does not exist.
  const enabledInHierarchy = (entity: pc.Entity): boolean => {
    let node: pc.GraphNode | null = entity;
    while (node) {
      if (node instanceof pc.Entity && !node.enabled) return false;
      node = node.parent;
    }
    return true;
  };

  for (const render of app.root.findComponents("render") as pc.RenderComponent[]) {
    if (render.batchGroupId !== -1) continue;
    // The scene graph is typed as nodes, and this pass only makes sense for entities: a bare graph
    // node has no enable flag to walk and no name to check against the exclusion list.
    const entity = render.entity;
    if (!(entity instanceof pc.Entity)) continue;
    if (NEVER_BATCH.test(entity.name)) { report.skippedMoving += 1; continue; }
    if (!enabledInHierarchy(entity)) { report.skippedDisabled += 1; continue; }
    render.batchGroupId = group.id;
    report.batched += 1;
  }

  // NOTHING OFFERED MEANS NOTHING TO DO. `generate()` rebuilds every group the batcher holds, and on
  // this level the second pass offers 0 entities - so running it anyway buys a hitch on the phone for
  // zero work, a cost that never shows up in a log and always shows up in the hand. Return before it,
  // and do not print a batch line for a batch that did not happen.
  if (report.batched === 0) return report;
  batcher.generate();
  // "offered", not "merged": this pass only assigns batchGroupId. Whether the batcher actually folds
  // an instance in depends on material identity, shader defs and the group's max AABB, and it decides
  // that inside generate(). A line that says "merged" when it means "offered" is an instrument that
  // lies in the one place every probe trusts.
  console.info(`[materials] static batch: ${report.batched} entities offered to "${group.name}", ` +
    `${report.skippedMoving} left out by name, ${report.skippedDisabled} disabled at boot`);
  return report;
}
