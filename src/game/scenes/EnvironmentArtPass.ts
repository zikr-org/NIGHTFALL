import * as pc from "playcanvas";

/**
 * A lightweight, code-authored art pass for the hospital graybox.
 * Decorative meshes intentionally have no gameplay colliders, so the pass cannot
 * change traversal, pickup reachability, or Stalker navigation.
 */
function makeMaterial(color: pc.Color, emissive?: pc.Color): pc.StandardMaterial {
  const material = new pc.StandardMaterial();
  material.diffuse = color;
  material.gloss = 0.12;
  if (emissive) material.emissive = emissive;
  material.update();
  return material;
}

function prop(
  app: pc.Application,
  name: string,
  type: "box" | "cylinder" | "sphere",
  position: pc.Vec3,
  scale: pc.Vec3,
  material: pc.StandardMaterial,
  rotation?: pc.Vec3
): pc.Entity {
  const entity = new pc.Entity(name);
  entity.addComponent("render", { type, material });
  entity.setLocalPosition(position);
  entity.setLocalScale(scale);
  if (rotation) entity.setLocalEulerAngles(rotation);
  app.root.addChild(entity);
  return entity;
}

/** Adds restrained hospital detail using low-poly primitives and no new lights. */
export function applyHospitalArtPass(app: pc.Application): void {
  const enamel = makeMaterial(new pc.Color(0.19, 0.29, 0.3));
  const paleEnamel = makeMaterial(new pc.Color(0.48, 0.55, 0.52));
  const metal = makeMaterial(new pc.Color(0.24, 0.28, 0.3));
  const fabric = makeMaterial(new pc.Color(0.38, 0.43, 0.42));
  const warning = makeMaterial(new pc.Color(0.48, 0.13, 0.1), new pc.Color(0.12, 0.012, 0.008));
  const monitor = makeMaterial(new pc.Color(0.025, 0.08, 0.075), new pc.Color(0.04, 0.34, 0.25));

  // Continuous waist-high protective rails make the corridor read as a clinical space.
  for (const side of [-1, 1]) {
    prop(app, `Hospital_WallRail_${side}`, "box",
      new pc.Vec3(side * 1.87, 0.92, 0), new pc.Vec3(0.055, 0.12, 27.5), metal);
    for (const z of [-12, -6, 0, 6, 12]) {
      prop(app, `WallRail_Bracket_${side}_${z}`, "box",
        new pc.Vec3(side * 1.84, 0.92, z), new pc.Vec3(0.12, 0.16, 0.12), paleEnamel);
    }
  }

  // Bedside monitor stacks in the two central wards; screens are subdued, not navigation lights.
  for (const side of [-1, 1]) {
    const x = side * 6.25;
    prop(app, `PatientMonitor_Stand_${side}`, "cylinder",
      new pc.Vec3(x, 0.78, 0.15), new pc.Vec3(0.07, 1.5, 0.07), metal);
    prop(app, `PatientMonitor_Base_${side}`, "cylinder",
      new pc.Vec3(x, 0.12, 0.15), new pc.Vec3(0.42, 0.08, 0.42), metal);
    prop(app, `PatientMonitor_Screen_${side}`, "box",
      new pc.Vec3(x, 1.48, 0.15), new pc.Vec3(0.68, 0.48, 0.12), enamel,
      new pc.Vec3(-8, 0, 0));
    prop(app, `PatientMonitor_Display_${side}`, "box",
      new pc.Vec3(x, 1.49, 0.078), new pc.Vec3(0.52, 0.31, 0.018), monitor);
  }

  // IV poles and privacy screens stay against ward walls, clear of the main corridor.
  for (const [side, z] of [[-1, -2.6], [1, 2.6]] as const) {
    const x = side * 7.2;
    prop(app, `IV_Pole_${side}`, "cylinder",
      new pc.Vec3(x, 1.05, z), new pc.Vec3(0.045, 2.0, 0.045), metal);
    prop(app, `IV_Base_${side}`, "cylinder",
      new pc.Vec3(x, 0.08, z), new pc.Vec3(0.48, 0.06, 0.48), metal);
    prop(app, `IV_Bag_${side}`, "box",
      new pc.Vec3(x, 1.92, z), new pc.Vec3(0.2, 0.34, 0.1), paleEnamel);
    prop(app, `PrivacyScreen_${side}`, "box",
      new pc.Vec3(side * 8.15, 1.25, z + 1.2), new pc.Vec3(0.08, 2.35, 2.1), fabric);
  }

  // Emergency wayfinding and service labels: visual language only, no extra interaction targets.
  for (const z of [-10, 0, 10]) {
    prop(app, `EmergencySign_Left_${z}`, "box",
      new pc.Vec3(-1.83, 2.48, z), new pc.Vec3(0.045, 0.26, 0.82), warning);
    prop(app, `EmergencySign_Right_${z}`, "box",
      new pc.Vec3(1.83, 2.48, z), new pc.Vec3(0.045, 0.26, 0.82), warning);
  }

  // Low-profile wall-mounted utility cabinets add silhouette variation without blocking routes.
  for (const [x, z] of [[-2.24, -7.8], [2.24, 7.8]] as const) {
    prop(app, `UtilityCabinet_${x}_${z}`, "box",
      new pc.Vec3(x, 1.55, z), new pc.Vec3(0.18, 0.72, 0.62), enamel);
    prop(app, `UtilityCabinet_Latch_${x}_${z}`, "box",
      new pc.Vec3(x + (x < 0 ? 0.1 : -0.1), 1.55, z), new pc.Vec3(0.04, 0.12, 0.08), metal);
  }
}
