import * as pc from "playcanvas";

/**
 * Lighting dressing: a visible fixture glow, a cheap additive shaft under each ceiling
 * practical, and a dim fill at the far end of the corridor so distance reads as haze
 * instead of a void. Everything animated or transparent is skipped under Reduced Motion
 * and on coarse pointers, where the extra fill rate is not worth the cost.
 */

function shaftMaterial(opacity: number): pc.StandardMaterial {
  const mat = new pc.StandardMaterial();
  mat.diffuse = new pc.Color(0.02, 0.02, 0.02);
  mat.emissive = new pc.Color(0.52, 0.52, 0.48);
  mat.emissiveIntensity = 0.075;
  mat.opacity = opacity;
  mat.blendType = pc.BLEND_ADDITIVE;
  mat.depthWrite = false;
  mat.cull = pc.CULLFACE_NONE;
  mat.update();
  return mat;
}

function fixtureMaterial(): pc.StandardMaterial {
  const mat = new pc.StandardMaterial();
  mat.diffuse = new pc.Color(0.02, 0.02, 0.02);
  mat.emissive = new pc.Color(1, 0.97, 0.9);
  mat.emissiveIntensity = 1.5;
  mat.update();
  return mat;
}

export interface LightingPass {
  shafts: pc.Entity[];
  destroy(): void;
}

/** Adds the lighting dressing and returns the handles needed to respect Reduced Motion. */
export function lightHospital(app: pc.Application): LightingPass {
  const coarsePointer = matchMedia("(pointer: coarse)").matches;
  // Three nested cones per practical: the outer rings are wider and fainter, which fakes a
  // soft edge far more cheaply than a real volumetric pass.
  const shaftRings = [shaftMaterial(0.012), shaftMaterial(0.005)];
  const shaftScales = [1, 1.5];
  const fixtureMat = fixtureMaterial();
  const shafts: pc.Entity[] = [];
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

    if (coarsePointer) continue;

    // Cheap volumetric suggestion: nested additive cones under the fixture.
    shaftRings.forEach((ringMat, ring) => {
      const shaft = new pc.Entity("Light_Shaft");
      shaft.addComponent("render", { type: "cone", material: ringMat });
      const scale = 1.9 * shaftScales[ring];
      shaft.setPosition(position.x, position.y - 1.1, position.z);
      shaft.setLocalScale(scale, scale, scale);
      app.root.addChild(shaft);
      shafts.push(shaft);
    });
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

  // Reduced Motion: kill the shafts outright, keep the fixtures (they are static light sources).
  // A cone the camera is standing inside paints the whole view as a translucent sheet, so
  // shafts within arm's reach are hidden; the haze reads correctly from a few metres away.
  const cameraEntity = (app.root.findComponents("camera")[0] as pc.CameraComponent | undefined)?.entity;
  const updateShafts = (): void => {
    const cam = cameraEntity?.getPosition();
    if (!cam) return;
    const reduced = document.documentElement.dataset.reducedMotion === "true"
      || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const shaft of shafts) {
      const distance = shaft.getPosition().distance(cam);
      shaft.enabled = !reduced && distance > 2.4;
    }
  };
  app.on("update", updateShafts);
  updateShafts();

  const applyReducedMotion = (): void => {
    const reduced = document.documentElement.dataset.reducedMotion === "true"
      || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const shaft of shafts) shaft.enabled = !reduced;
  };
  applyReducedMotion();
  const observer = new MutationObserver(applyReducedMotion);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-reduced-motion"] });

  return {
    shafts,
    destroy(): void {
      observer.disconnect();
      app.off("update", updateShafts);
      for (const entity of [...shafts, ...fixtures, fill, farPanel]) entity.destroy();
    }
  };
}
