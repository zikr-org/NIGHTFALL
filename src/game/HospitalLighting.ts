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
  mat.emissiveIntensity = 1.5;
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
    practical.range = 6.5;
    practical.intensity = 1.5;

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
