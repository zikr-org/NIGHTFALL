import * as pc from "playcanvas";

/**
 * Lighting dressing: a visible fixture plate on every ceiling practical, tighter pools per
 * practical, and a dim fill plus a lit panel at the far end of the corridor so distance reads
 * as haze instead of a void. No transparent geometry at all: the shafts were removed because
 * a cone read as geometry rather than light, so there is nothing for Reduced Motion to calm.
 */

/**
 * The material every lamp plate in the building shares.
 *
 * It was emissive 1.0 at intensity 0.9 over a diffuse of 0.02 - a hole with a light behind it, not a
 * lamp. At 480x270 that reads as a pure white disc with a halo three times its size, and in a dark
 * corridor it is the first thing the eye goes to: the single most reliable greybox tell there is.
 *
 * A lamp reads as a lamp because you can see the fitting around the light. So the emissive comes down
 * to a level bloom can still catch, and the diffuse comes up so the plate has a body of its own when
 * nothing is shining on it. One place, every plate: this is a standard, not a per-lamp fix.
 */
function fixtureMaterial(): pc.StandardMaterial {
  const mat = new pc.StandardMaterial();
  mat.diffuse = new pc.Color(0.42, 0.44, 0.42);
  mat.emissive = new pc.Color(1, 0.97, 0.9);
  mat.emissiveIntensity = 0.3;
  mat.update();
  return mat;
}

/** The housing a lamp plate sits in: dark, and the thing that makes the light look fitted. */
function housingMaterial(): pc.StandardMaterial {
  const mat = new pc.StandardMaterial();
  mat.diffuse = new pc.Color(0.16, 0.17, 0.17);
  mat.gloss = 0.3;
  mat.useMetalness = true;
  mat.metalness = 0.3;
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
    // THE ROOM TABLE IS THE ONLY SOURCE. This pass used to set range 6.5 on every practical it
    // matched and intensity to 0.3 for a CeilingLight_ and 0.6 for anything else, which overwrote
    // what the level had already asked RoomLighting.ts for and left the generator room's own row
    // dead: its fitting shipped at 0.6 from here while the table said 0.18 over 13 m. Two sources,
    // one reader - the same shape as the eye cue and the storey cursor.
    //
    // Nothing here sets intensity or range any more. Every fitting keeps the value the level gave
    // it, which comes from ROOM_LIGHTS through fittingIntensityFor and fittingRangeFor, so a room's
    // number is stated in one place and the light budget can be read off that table.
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

  // The panel past the gate is 0.9 by 0.5 m and it used to carry the ceiling plates' material: a
  // metre of emissive at the end of a dark corridor, which is the disc. It gets a housing, a
  // separate face that is dimmer than a ceiling plate, and it stops being the brightest thing in
  // the room. The fill above it was a light with nothing to explain it, so it gets a fitting too.
  const housing = housingMaterial();
  const farHousing = new pc.Entity("FarEnd_Panel_Housing");
  farHousing.addComponent("render", { type: "box", material: housing });
  farHousing.setPosition(0, 1.9, -14.88);
  farHousing.setLocalScale(1.04, 0.62, 0.06);
  app.root.addChild(farHousing);
  fixtures.push(farHousing);

  const panelFace = fixtureMat.clone();
  panelFace.name = "farEndPanelFace";
  panelFace.emissiveIntensity = 0.16;
  panelFace.update();
  const farPanel = new pc.Entity("FarEnd_Panel");
  farPanel.addComponent("render", { type: "box", material: panelFace });
  farPanel.setPosition(0, 1.9, -14.84);
  farPanel.setLocalScale(0.9, 0.5, 0.02);
  app.root.addChild(farPanel);
  fixtures.push(farPanel);

  const fillHousing = new pc.Entity("FarEnd_Fill_Housing");
  fillHousing.addComponent("render", { type: "box", material: housing });
  fillHousing.setPosition(0, 2.3, -13.5);
  fillHousing.setLocalScale(0.62, 0.1, 0.26);
  app.root.addChild(fillHousing);
  const fillFace = new pc.Entity("FarEnd_Fill_Face");
  fillFace.addComponent("render", { type: "box", material: panelFace });
  fillFace.setPosition(0, 2.245, -13.5);
  fillFace.setLocalScale(0.54, 0.012, 0.2);
  app.root.addChild(fillFace);
  fixtures.push(fillHousing, fillFace);

  return {
    destroy(): void {
      for (const entity of [...fixtures, fill, farPanel]) entity.destroy();
    }
  };
}
