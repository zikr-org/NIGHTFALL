import * as pc from "playcanvas";
import type { PropRole } from "./PropBaker";

/**
 * The equipment CC0 does not have.
 *
 * There is no free realistic IV stand, wheelchair, locker or monitor at any source we can reach, so
 * these are built here, to proportions taken from photographs rather than invented. They are baked
 * into the room's materials like any other prop, so a room full of them still costs one draw call
 * per material.
 *
 * The two that matter most are the IV stand and the wheelchair: both are recognisable at twenty
 * metres in a torch beam, which is the distance a player actually meets them.
 */

export interface Geometry {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
}

/** A cylinder along +Y, centred on its own origin. */
export function cylinder(radius: number, height: number, segments = 12, cap = true): Geometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const half = height / 2;
  for (let i = 0; i <= segments; i += 1) {
    const angle = (i / segments) * Math.PI * 2;
    const x = Math.cos(angle);
    const z = Math.sin(angle);
    positions.push(x * radius, -half, z * radius, x * radius, half, z * radius);
    normals.push(x, 0, z, x, 0, z);
    uvs.push(i / segments, 0, i / segments, 1);
  }
  for (let i = 0; i < segments; i += 1) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  if (cap) {
    for (const [y, ny] of [[half, 1], [-half, -1]] as const) {
      const centre = positions.length / 3;
      positions.push(0, y, 0);
      normals.push(0, ny, 0);
      uvs.push(0.5, 0.5);
      const ring = positions.length / 3;
      for (let i = 0; i <= segments; i += 1) {
        const angle = (i / segments) * Math.PI * 2;
        positions.push(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
        normals.push(0, ny, 0);
        uvs.push(0.5 + Math.cos(angle) * 0.5, 0.5 + Math.sin(angle) * 0.5);
      }
      for (let i = 0; i < segments; i += 1) {
        if (ny > 0) indices.push(centre, ring + i, ring + i + 1);
        else indices.push(centre, ring + i + 1, ring + i);
      }
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices)
  };
}

/** A box centred on its own origin, with UVs in metres. */
export function box(w: number, h: number, d: number): Geometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const faces: Array<[[number, number, number], [number, number, number], [number, number, number], number, number]> = [
    [[1, 0, 0], [0, 0, -1], [0, 1, 0], d / 2, h / 2],
    [[-1, 0, 0], [0, 0, 1], [0, 1, 0], d / 2, h / 2],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1], w / 2, d / 2],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1], w / 2, d / 2],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0], w / 2, h / 2],
    [[0, 0, -1], [-1, 0, 0], [0, 1, 0], w / 2, h / 2]
  ];
  for (const [n, u, v, hu, hv] of faces) {
    const base = positions.length / 3;
    const cx = n[0] * (w / 2);
    const cy = n[1] * (h / 2);
    const cz = n[2] * (d / 2);
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      positions.push(cx + u[0] * hu * su + v[0] * hv * sv, cy + u[1] * hu * su + v[1] * hv * sv, cz + u[2] * hu * su + v[2] * hv * sv);
      normals.push(n[0], n[1], n[2]);
      uvs.push(hu * su, hv * sv);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices)
  };
}

export interface EquipmentTarget {
  append(role: PropRole, positions: Float32Array, normals: Float32Array, uvs: Float32Array, indices: Uint32Array, matrix: pc.Mat4): void;
}

const scratch = new pc.Mat4();
const quat = new pc.Quat();

function place(target: EquipmentTarget, role: PropRole, geometry: Geometry, position: pc.Vec3, euler: pc.Vec3 = pc.Vec3.ZERO, scale = 1): void {
  quat.setFromEulerAngles(euler.x, euler.y, euler.z);
  scratch.setTRS(position, quat, new pc.Vec3(scale, scale, scale));
  target.append(role, geometry.positions, geometry.normals, geometry.uvs, geometry.indices, scratch);
}

/**
 * An IV stand: a thin chrome pole on a five-star castor base, two hooks at the top, a bag hanging
 * from one. 1.9 m to the hooks, base 0.55 m across - the proportions that make it read at distance.
 */
export function ivStand(target: EquipmentTarget, position: pc.Vec3, yaw = 0): void {
  const base = new pc.Vec3(position.x, position.y, position.z);
  const pole = cylinder(0.016, 1.72, 8);
  place(target, "steel", pole, new pc.Vec3(base.x, base.y + 0.9, base.z));
  // Five-star base: five legs at 72 degrees, each a flat bar with a castor under it.
  for (let i = 0; i < 5; i += 1) {
    const angle = ((i * 72 + yaw) * Math.PI) / 180;
    const legX = Math.cos(angle) * 0.24;
    const legZ = Math.sin(angle) * 0.24;
    place(target, "steel", box(0.05, 0.03, 0.5), new pc.Vec3(base.x + legX, base.y + 0.06, base.z + legZ), new pc.Vec3(0, (angle * 180) / Math.PI - 90, 0));
    place(target, "plastic", cylinder(0.035, 0.05, 8), new pc.Vec3(base.x + legX * 1.9, base.y + 0.03, base.z + legZ * 1.9), new pc.Vec3(0, 0, 90));
  }
  // Two hooks and the bag on one of them.
  for (const side of [-1, 1]) {
    place(target, "steel", box(0.11, 0.008, 0.008), new pc.Vec3(base.x + side * 0.055, base.y + 1.76, base.z));
    place(target, "steel", box(0.008, 0.05, 0.008), new pc.Vec3(base.x + side * 0.11, base.y + 1.735, base.z));
  }
  place(target, "saline", box(0.075, 0.15, 0.03), new pc.Vec3(base.x + 0.11, base.y + 1.63, base.z));
  place(target, "enamel", box(0.05, 0.05, 0.032), new pc.Vec3(base.x + 0.11, base.y + 1.65, base.z + 0.002));
  place(target, "steel", box(0.012, 0.03, 0.012), new pc.Vec3(base.x + 0.11, base.y + 1.715, base.z));
  place(target, "steel", box(0.014, 0.1, 0.014), new pc.Vec3(base.x + 0.11, base.y + 1.5, base.z));
}

/**
 * A wheelchair, from the side: two 0.6 m wheels, a sling seat, a back, small front castors and a
 * footrest. The wheels are what the eye recognises, so they are the right size and they are
 * cylinders, not discs.
 */
export function wheelchair(target: EquipmentTarget, position: pc.Vec3, yaw = 0): void {
  const seat = new pc.Vec3(position.x, position.y + 0.5, position.z);
  const radians = (yaw * Math.PI) / 180;
  const forward = new pc.Vec3(-Math.sin(radians), 0, -Math.cos(radians));
  const right = new pc.Vec3(Math.cos(radians), 0, -Math.sin(radians));
  const at = (f: number, r: number, y: number): pc.Vec3 =>
    new pc.Vec3(seat.x + forward.x * f + right.x * r, y, seat.z + forward.z * f + right.z * r);

  // Wheels: 0.6 m across, on the axle line under the back of the seat.
  for (const side of [-1, 1]) {
    place(target, "plastic", cylinder(0.3, 0.04, 16), at(-0.05, side * 0.31, position.y + 0.3), new pc.Vec3(0, yaw, 90));
    place(target, "steel", cylinder(0.29, 0.02, 16), at(-0.05, side * 0.33, position.y + 0.3), new pc.Vec3(0, yaw, 90));
    // Front castors.
    place(target, "plastic", cylinder(0.09, 0.03, 10), at(0.38, side * 0.24, position.y + 0.09), new pc.Vec3(0, yaw, 90));
    // Frame tube down to the castor and up the back.
    place(target, "steel", box(0.03, 0.03, 0.44), at(0.2, side * 0.24, position.y + 0.26), new pc.Vec3(0, yaw, 0));
    place(target, "steel", box(0.03, 0.55, 0.03), at(-0.16, side * 0.24, position.y + 0.75), new pc.Vec3(0, yaw, 0));
    // Armrest.
    place(target, "steel", box(0.34, 0.03, 0.04), at(0.02, side * 0.26, position.y + 0.72), new pc.Vec3(0, yaw, 0));
  }
  // Sling seat and back.
  place(target, "fabric", box(0.44, 0.05, 0.46), at(0.02, 0, position.y + 0.49), new pc.Vec3(0, yaw, 0));
  place(target, "fabric", box(0.42, 0.42, 0.05), at(-0.19, 0, position.y + 0.78), new pc.Vec3(0, yaw, 0));
  // Footrests.
  for (const side of [-1, 1]) {
    place(target, "steel", box(0.2, 0.02, 0.1), at(0.42, side * 0.16, position.y + 0.14), new pc.Vec3(0, yaw, 0));
  }
}
