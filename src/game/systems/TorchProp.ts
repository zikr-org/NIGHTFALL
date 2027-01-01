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
  /** How much of the barrel sits BEHIND the palm, so the fist closes round it instead of beside it. */
  GRIP_BACK_M: 0.055,
  /** The head is wider than the barrel on purpose: a torch reads by silhouette, not by detail. */
  HEAD_RADIUS_M: 0.040,
  HEAD_LENGTH_M: 0.045,
  /** A dark bezel between the head and the lens, so there is a ring around the disc from any angle. */
  BEZEL_RADIUS_M: 0.037,
  BEZEL_LENGTH_M: 0.007,
  LENS_RADIUS_M: 0.030,
  LENS_LENGTH_M: 0.005,
  SWITCH_SIZE_M: 0.016,
  /**
   * The wrist angle, in degrees, that points the barrel along the beam. The beam is on the camera,
   * so a torch hanging at his side aimed 16 degrees at the floor and you watched a beam leave his
   * chest. Measured on the shipped pose, a sweep of a constant tilt about the prop's own X:
   *   0 deg -> 16.2 off, 8 -> 8.9, 12 -> 5.3, 16 -> 1.7, 20 -> 2.0, 24 -> 5.6, -12 -> 27.0
   * 16 is the minimum. This is a wrist that holds a torch up, which is what a man walking a dark
   * hospital does, so the pose that reads right and the pose that aims right are the same pose.
   */
  AIM_UP_DEG: 16,
  /** How far along the barrel axis the prop's origin sits from the palm. Zero: it is held, not hung. */
  PALM_OFFSET_M: 0,
  /** Dark rubber or anodised body: a torch in a dark corridor is a dark object. */
  BODY_COLOUR: [0.030, 0.030, 0.033] as const,
  /** The head is the light part - bare metal, so the silhouette steps light-on-dark at the front. */
  HEAD_COLOUR: [0.34, 0.34, 0.35] as const,
  /** The bezel is dark again, so the lens sits in a ring rather than in one pale mass. */
  BEZEL_COLOUR: [0.018, 0.018, 0.020] as const,
  LENS_COLOUR: [0.72, 0.74, 0.68] as const,
  LENS_EMISSIVE: [0.45, 0.43, 0.34] as const,
  /**
   * A thin emissive ring at the lens edge. The lens face points down the corridor and no camera
   * behind the shoulder ever sees it, so the thing that says "light comes out of this end" has to be
   * visible in profile: this ring is the only emissive geometry the player can actually see.
   */
  RIM_RADIUS_M: 0.0315,
  RIM_LENGTH_M: 0.0035,
  RIM_EMISSIVE: [0.95, 0.88, 0.62] as const,
  /** How far the prop is pushed away from the body so it hangs beside the hip and not inside it. */
  OUTWARD_M: 0.055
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
export function createTorchProp(device: pc.GraphicsDevice, hand: pc.GraphNode, forward: pc.Vec3, outward?: pc.Vec3): TorchProp {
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

  const head = material(TORCH.HEAD_COLOUR, [0, 0, 0]);
  const dark = material(TORCH.BEZEL_COLOUR, [0, 0, 0]);
  const rim = material(TORCH.RIM_EMISSIVE, TORCH.RIM_EMISSIVE);
  const barrelCentre = TORCH.BARREL_LENGTH_M * 0.5 - TORCH.GRIP_BACK_M;
  const headCentre = TORCH.BARREL_LENGTH_M - TORCH.GRIP_BACK_M + TORCH.HEAD_LENGTH_M * 0.5;
  const bezelCentre = TORCH.BARREL_LENGTH_M - TORCH.GRIP_BACK_M + TORCH.HEAD_LENGTH_M + TORCH.BEZEL_LENGTH_M * 0.5;
  const lensCentre = TORCH.BARREL_LENGTH_M - TORCH.GRIP_BACK_M + TORCH.HEAD_LENGTH_M + TORCH.BEZEL_LENGTH_M + TORCH.LENS_LENGTH_M * 0.5;
  part(
    "barrel",
    new pc.CylinderGeometry({ radius: TORCH.BARREL_RADIUS_M, height: TORCH.BARREL_LENGTH_M, heightSegments: 10, capSegments: 2 }),
    body,
    barrelCentre
  );
  part(
    "head",
    new pc.CylinderGeometry({ radius: TORCH.HEAD_RADIUS_M, height: TORCH.HEAD_LENGTH_M, heightSegments: 12, capSegments: 2 }),
    head,
    headCentre
  );
  part(
    "bezel",
    new pc.CylinderGeometry({ radius: TORCH.BEZEL_RADIUS_M, height: TORCH.BEZEL_LENGTH_M, heightSegments: 12, capSegments: 2 }),
    dark,
    bezelCentre
  );
  part(
    "lens",
    new pc.CylinderGeometry({ radius: TORCH.LENS_RADIUS_M, height: TORCH.LENS_LENGTH_M, heightSegments: 12, capSegments: 2 }),
    lens,
    lensCentre
  );
  part(
    "rim",
    new pc.CylinderGeometry({ radius: TORCH.RIM_RADIUS_M, height: TORCH.RIM_LENGTH_M, heightSegments: 12, capSegments: 2 }),
    rim,
    lensCentre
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
  sw.setLocalPosition(0, barrelCentre + 0.02, TORCH.BARREL_RADIUS_M + TORCH.SWITCH_SIZE_M * 0.4);
  prop.addChild(sw);

  // Align the barrel (+Y of the primitives) with the rig's forward axis, expressed in the hand's space.
  const handRot = new pc.Quat().setFromMat4(hand.getWorldTransform());
  const localDir = handRot.clone().invert().transformVector(forward, new pc.Vec3()).normalize();
  const align = new pc.Quat().setFromDirections(new pc.Vec3(0, 1, 0), localDir);
  const wrist = new pc.Quat().setFromEulerAngles(TORCH.AIM_UP_DEG, 0, 0);
  prop.setLocalRotation(wrist.mul(align));
  const localOut = outward
    ? handRot.clone().invert().transformVector(outward, new pc.Vec3()).normalize()
    : new pc.Vec3();
  // At the shipping pose the arm hangs with the hand against the hip, so a prop with no outward
  // offset is buried in the vest and the bag and never appears in a frame at all. Measured: the
  // torch's world point sat within 8 mm of the hand's and no camera could see it.
  prop.setLocalPosition(
    localDir.clone().mulScalar(TORCH.PALM_OFFSET_M).add(localOut.mulScalar(TORCH.OUTWARD_M))
  );
  hand.addChild(prop);

  return {
    entity: prop,
    materials: [body, head, dark, lens, rim],
    barrelDirection(out: pc.Vec3): pc.Vec3 {
      out.copy(prop.up);
      out.normalize();
      return out;
    }
  };
}
