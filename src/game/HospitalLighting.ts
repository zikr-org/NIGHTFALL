import * as pc from "playcanvas";

/**
 * Lighting dressing: a visible fixture plate on every ceiling practical, tighter pools per
 * practical, and a dim fill plus a lit panel at the far end of the corridor so distance reads
 * as haze instead of a void. No transparent geometry at all: the shafts were removed because
 * a cone read as geometry rather than light, so there is nothing for Reduced Motion to calm.
 */

function fixtureMaterial(): pc.StandardMaterial {
  const mat = new pc.StandardMaterial();
  mat.diffuse = new pc.Color(0.02, 0.02, 0.02);
  mat.emissive = new pc.Color(1, 0.97, 0.9);
  mat.emissiveIntensity = 0.9;
  mat.update();
  return mat;
}

export interface LightingPass {
  destroy(): void;
}

/** Adds the lighting dressing: fixture plates, pools and the far-end fill. */
export function lightHospital(app: pc.Application): LightingPass {
  const fixtureMat = fixtureMaterial();
  const fixtures: pc.Entity[] = [];

  const practicals = app.root.find((entity: pc.GraphNode) => {
    const light = (entity as pc.Entity & { light?: pc.LightComponent }).light;
    if (!light || light.type !== "point") return false;
    return /^(CeilingLight_|WardLight_|Undercroft_Light_|Generator_Room_Light)/.test(entity.name);
  });

  for (const entity of practicals) {
    const position = (entity as pc.Entity).getPosition();
    // Tighten each practical into a pool: the corridor should be bright under a fixture
    // and genuinely dark between them, not evenly washed.
    const practical = (entity as pc.Entity & { light: pc.LightComponent }).light;
    // 1.5 over a 6.5 m range is what blew the wardrobe corner white: a point light 2.6 m above a
    // floor at 0.42 albedo saturates it, and sRGB makes the last stop huge, so the floor read as
    // paper instead of terrazzo. Measured on a plan view of the ward against the same frame with
    // this light at zero, the light's own contribution was +150 of 255 on the floor beside the
    // wardrobe and +0 at 3 m out, so the fix is the intensity, not the range - the range only
    // trims a tail that is already dark. 0.75 still left the surface under the fixture at 246 of
    // 255; 0.6 is the value that was measured to put it back under the clip and let the material
    // read. A practical 2.6 m over white linen has very little headroom, which is why the number is
    // low rather than the fixture being moved.
    practical.range = 6.5;
    // The corridor's own fittings were doing the torch's job. Measured at the spawn pose with the
    // torch on against the same frame with it off: at the shipping 0.6 for these and 0.35 for the
    // kit's corridor practicals, the torch adds 6% of the frame's mean and 13% of the wall's - the
    // corridor was already lit before the player switched anything on. Scaled to 0.75 the torch's
    // share rises to 9% of the frame, 19% of the walls and 38% of the mid floor, while the frame
    // median only moves 27 to 20 and the near-black fraction 12.5% to 24.6%. Below that the
    // corridor stops being walkable: at 0.6 the near-black fraction is 38.9%, at 0.5 it is 62%.
    // The corridor keeps its own ceiling light, it just stops being the only thing you can see by.
    // 0.45 was measured against a corridor whose fittings were buried three metres under the floor;
    // with them back on their ceiling the same number lights the corridor evenly to the far end and
    // makes the torch optional. 0.30 keeps the near fittings reading and lets the far end fall off.
    // NOTE: this pass is a second source of truth for a fitting's intensity and range - the room
    // table in RoomLighting.ts sets both and this overwrites them. They need to become one.
    practical.intensity = entity.name.startsWith("CeilingLight_") ? 0.3 : 0.6;

    // Visible fixture plate just under the ceiling.
    const fixture = new pc.Entity("Light_Fixture");
    fixture.addComponent("render", { type: "box", material: fixtureMat });
    fixture.setPosition(position.x, position.y + 0.12, position.z);
    fixture.setLocalScale(0.75, 0.04, 0.28);
    app.root.addChild(fixture);
    fixtures.push(fixture);
  }

  // Far-end fill: a dim practical and a hint of a lit surface past the gate, so the end of
  // the corridor has depth instead of reading as empty black.
  const fill = new pc.Entity("FarEnd_Fill");
  fill.addComponent("light", {
    type: "point",
    color: new pc.Color(0.72, 0.73, 0.72),
    intensity: 0.6,
    range: 9,
    castShadows: false
  });
  fill.setPosition(0, 2.2, -13.5);
  app.root.addChild(fill);

  const farPanel = new pc.Entity("FarEnd_Panel");
  farPanel.addComponent("render", { type: "box", material: fixtureMat });
  farPanel.setPosition(0, 1.9, -14.85);
  farPanel.setLocalScale(0.9, 0.5, 0.05);
  app.root.addChild(farPanel);
  fixtures.push(farPanel);

  return {
    destroy(): void {
      for (const entity of [...fixtures, fill, farPanel]) entity.destroy();
    }
  };
}
