import * as pc from "playcanvas";

/**
 * Where a loaded body actually is, measured from the pose it is in.
 *
 * The engine's own `meshInstance.aabb` only refreshes when the mesh is next drawn, so a
 * measurement taken straight after loading reports the rest pose. That is fine for sizing a
 * model and wrong for standing it on the floor: a body whose walk clip puts its feet anywhere
 * but the rest position gets an offset computed in one state and spent in another.
 *
 * These read the skinned vertices directly - vertex data plus the current bone transforms -
 * so the number describes the pose on screen. `MonsterModelSystem` carries its own private
 * copy of this from when the creatures were being grounded; the companion uses this module,
 * and the two should be folded together the next time that file is open.
 */

/** World-space vertical extent of the model as it currently stands. */
export function measureModelHeight(model: pc.Entity): number {
  let minY = Infinity;
  let maxY = -Infinity;
  const walk = (entity: pc.Entity): void => {
    if (entity.render?.meshInstances) {
      for (const instance of entity.render.meshInstances) {
        const box = instance.aabb;
        if (!box) continue;
        minY = Math.min(minY, box.getMin().y);
        maxY = Math.max(maxY, box.getMax().y);
      }
    }
    for (const child of entity.children) {
      if (child instanceof pc.Entity) walk(child);
    }
  };
  walk(model);
  return Number.isFinite(maxY - minY) ? maxY - minY : 0;
}

/** Lowest point of the model's posed geometry in world space, or Infinity if nothing measures. */
export function measureMinWorldY(model: pc.Entity): number {
  const instances: pc.MeshInstance[] = [];
  const walk = (entity: pc.Entity): void => {
    if (entity.render?.meshInstances) instances.push(...entity.render.meshInstances);
    for (const child of entity.children) {
      if (child instanceof pc.Entity) walk(child);
    }
  };
  walk(model);
  let minWorldY = Infinity;
  for (const instance of instances) {
    const skinned = skinnedMinWorldY(instance);
    if (skinned !== null) {
      minWorldY = Math.min(minWorldY, skinned);
      continue;
    }
    const box = instance.aabb;
    if (box) minWorldY = Math.min(minWorldY, box.getMin().y);
  }
  return minWorldY;
}

/**
 * Exact world-space lowest vertex of a skinned mesh, from the vertex data and the current
 * bone transforms. Null when the instance carries no skin to read.
 */
export function skinnedMinWorldY(instance: pc.MeshInstance): number | null {
  const skinInstance = instance.skinInstance;
  const mesh = instance.mesh;
  const skin = skinInstance?.skin;
  if (!skinInstance || !mesh || !skin?.inverseBindPose?.length) return null;
  const vertexBuffer = mesh.vertexBuffer;
  const format = vertexBuffer?.format;
  const storage = vertexBuffer?.storage;
  if (!vertexBuffer || !format || !storage) return null;
  const element = (name: string) => format.elements.find((entry) => entry.name === name);
  const position = element("POSITION") ?? element("position");
  const indices = element("BLENDINDICES") ?? element("skinIndex");
  const weights = element("BLENDWEIGHT") ?? element("skinWeight");
  if (!position || !indices || !weights) return null;

  const matrices = skinInstance.bones.map((bone, index) => {
    const matrix = new pc.Mat4();
    matrix.mul2(bone.getWorldTransform(), skin.inverseBindPose[index]);
    return matrix.data;
  });
  const view = new DataView(storage);
  const stride = format.size;
  const indexSize = indices.dataType === pc.TYPE_UINT8 ? 1 : indices.dataType === pc.TYPE_UINT16 ? 2 : 4;
  const readIndex = (offset: number): number =>
    indexSize === 1 ? view.getUint8(offset) : indexSize === 2 ? view.getUint16(offset, true) : view.getUint32(offset, true);

  let minY = Infinity;
  const count = vertexBuffer.numVertices;
  for (let vertex = 0; vertex < count; vertex++) {
    const base = vertex * stride;
    const x = view.getFloat32(base + position.offset, true);
    const y = view.getFloat32(base + position.offset + 4, true);
    const z = view.getFloat32(base + position.offset + 8, true);
    let skinnedY = 0;
    let total = 0;
    for (let slot = 0; slot < 4; slot++) {
      const weight = view.getFloat32(base + weights.offset + slot * 4, true);
      if (!weight) continue;
      const matrix = matrices[readIndex(base + indices.offset + slot * indexSize)];
      if (!matrix) continue;
      skinnedY += weight * (matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13]);
      total += weight;
    }
    if (!total) skinnedY = y;
    if (skinnedY < minY) minY = skinnedY;
  }
  return Number.isFinite(minY) ? minY : null;
}
