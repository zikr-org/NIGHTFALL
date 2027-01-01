import * as pc from "playcanvas";

/**
 * The torch the survivor carries.
 *
 * Until now there was no torch in his hand at all: `FlashlightSystem` mounts the beam on the camera
 * (`camera.addChild(this.beam)`), so the light came out of his face while both hands hung empty. In a
 * first-person horror game the one object the player carries for the whole game has to exist.
 *
 * The prop is a barrel, a head, a lens and a switch - four primitives, roughly 300 triangles, because
 * it is seen at arm's length and mostly from behind.
 *
 * THE BARREL POINTS WHERE THE BEAM POINTS. The beam stays camera-relative (it must: a beam that
 * follows the hand's animation wobbles with every step), so the prop is aligned once, at load, to the
 * rig's own forward axis expressed in the hand bone's space. A torch held at a comfortable wrist angle
 * that shines at the floor is worse than no torch.
 */

export const TORCH = {
  BARREL_RADIUS_M: 0.021,
  BARREL_LENGTH_M: 0.155,
  HEAD_RADIUS_M: 0.031,
  HEAD_LENGTH_M: 0.038,
  LENS_RADIUS_M: 0.027,
  LENS_LENGTH_M: 0.004,
  SWITCH_SIZE_M: 0.016,
  /** How far along the barrel axis the prop's origin sits from the palm. */
  PALM_OFFSET_M: 0.012,
  BODY_COLOUR: [0.055, 0.055, 0.06] as const,
  LENS_COLOUR: [0.72, 0.74, 0.7] as const,
  LENS_EMISSIVE: [0.35, 0.34, 0.28] as const
} as const;

function material(colour: readonly number[], emissive: readonly number[]): pc.StandardMaterial {
  const m = new pc.StandardMaterial();
  m.diffuse = new pc.Color(colour[0], colour[1], colour[2]);
  m.emissive = new pc.Color(emissive[0], emissive[1], emissive[2]);
  m.gloss = 0.55;
  m.metalness = 0.25;
  m.update();
  return m;
}

export type TorchProp = {
  entity: pc.Entity;
  /** Its materials, so the body's close-range fade can fade the torch with the hand holding it. */
  materials: pc.StandardMaterial[];
  /** The direction the barrel points, in world space, for a probe to compare against the beam. */
  barrelDirection(out: pc.Vec3): pc.Vec3;
};

/**
 * The graphics device comes from the caller rather than from `pc.Application.getApplication()`,
 * because a rig that reaches for a global cannot be built twice in one page and cannot be tested
 * without one. `createPlayerBody` takes it through its options; see the note there.
 */
export function createTorchProp(device: pc.GraphicsDevice, hand: pc.GraphNode, forward: pc.Vec3): TorchProp {
  const prop = new pc.Entity("Survivor_Torch");
  const body = material(TORCH.BODY_COLOUR, [0, 0, 0]);
  const lens = material(TORCH.LENS_COLOUR, TORCH.LENS_EMISSIVE);
  const meshOf = (geometry: pc.Geometry) => pc.Mesh.fromGeometry(device, geometry);

  const part = (name: string, geometry: pc.Geometry, mat: pc.Material, y: number) => {
    const e = new pc.Entity(name);
    e.addComponent("render", { meshInstances: [new pc.MeshInstance(meshOf(geometry), mat)] });
    e.setLocalPosition(0, y, 0);
    prop.addChild(e);
    return e;
  };

  part(
    "barrel",
    new pc.CylinderGeometry({ radius: TORCH.BARREL_RADIUS_M, height: TORCH.BARREL_LENGTH_M, heightSegments: 10, capSegments: 2 }),
    body,
    TORCH.BARREL_LENGTH_M * 0.5
  );
  part(
    "head",
    new pc.CylinderGeometry({ radius: TORCH.HEAD_RADIUS_M, height: TORCH.HEAD_LENGTH_M, heightSegments: 10, capSegments: 2 }),
    body,
    TORCH.BARREL_LENGTH_M + TORCH.HEAD_LENGTH_M * 0.5
  );
  part(
    "lens",
    new pc.CylinderGeometry({ radius: TORCH.LENS_RADIUS_M, height: TORCH.LENS_LENGTH_M, heightSegments: 10, capSegments: 2 }),
    lens,
    TORCH.BARREL_LENGTH_M + TORCH.HEAD_LENGTH_M
  );
  const sw = new pc.Entity("switch");
  sw.addComponent("render", {
    meshInstances: [
      new pc.MeshInstance(
        meshOf(
          new pc.BoxGeometry({
            halfExtents: new pc.Vec3(TORCH.SWITCH_SIZE_M * 0.5, TORCH.SWITCH_SIZE_M * 1.2, TORCH.SWITCH_SIZE_M * 0.5)
          })
        ),
        body
      )
    ]
  });
  sw.setLocalPosition(0, TORCH.BARREL_LENGTH_M * 0.42, TORCH.BARREL_RADIUS_M + TORCH.SWITCH_SIZE_M * 0.4);
  prop.addChild(sw);

  // Align the barrel (+Y of the primitives) with the rig's forward axis, expressed in the hand's space.
  const handRot = new pc.Quat().setFromMat4(hand.getWorldTransform());
  const localDir = handRot.clone().invert().transformVector(forward, new pc.Vec3()).normalize();
  prop.setLocalRotation(new pc.Quat().setFromDirections(new pc.Vec3(0, 1, 0), localDir));
  prop.setLocalPosition(localDir.clone().mulScalar(TORCH.PALM_OFFSET_M));
  hand.addChild(prop);

  return {
    entity: prop,
    materials: [body, lens],
    barrelDirection(out: pc.Vec3): pc.Vec3 {
      out.copy(prop.up);
      out.normalize();
      return out;
    }
  };
}
