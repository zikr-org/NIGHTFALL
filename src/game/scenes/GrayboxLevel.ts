import * as pc from "playcanvas";

export interface GrayboxScene {
  player: pc.Entity;
  camera: pc.Entity;
}

function material(color: pc.Color, roughness = 1): pc.StandardMaterial {
  const mat = new pc.StandardMaterial();
  mat.diffuse = color;
  mat.gloss = 1 - roughness;
  mat.update();
  return mat;
}

function addBox(
  app: pc.Application,
  name: string,
  position: pc.Vec3,
  scale: pc.Vec3,
  mat: pc.StandardMaterial
): pc.Entity {
  const entity = new pc.Entity(name);
  entity.addComponent("render", { type: "box", material: mat });
  entity.setLocalPosition(position);
  entity.setLocalScale(scale);
  app.root.addChild(entity);
  return entity;
}

export function createGrayboxLevel(app: pc.Application): GrayboxScene {
  const concrete = material(new pc.Color(0.16, 0.18, 0.19));
  const wall = material(new pc.Color(0.095, 0.11, 0.12));
  const playerMat = material(new pc.Color(0.24, 0.31, 0.34), 0.8);

  addBox(app, "Floor_Main", new pc.Vec3(0, -0.15, 0), new pc.Vec3(18, 0.3, 26), concrete);
  addBox(app, "Wall_Left", new pc.Vec3(-9, 2, 0), new pc.Vec3(0.35, 4, 26), wall);
  addBox(app, "Wall_Right", new pc.Vec3(9, 2, 0), new pc.Vec3(0.35, 4, 26), wall);
  addBox(app, "Wall_Back", new pc.Vec3(0, 2, -13), new pc.Vec3(18, 4, 0.35), wall);
  addBox(app, "Wall_Front", new pc.Vec3(0, 2, 13), new pc.Vec3(18, 4, 0.35), wall);

  // Blockout partitions establish a first corridor and side rooms.
  addBox(app, "Partition_A", new pc.Vec3(-3.4, 1.5, -3), new pc.Vec3(0.25, 3, 8), wall);
  addBox(app, "Partition_B", new pc.Vec3(3.4, 1.5, 3), new pc.Vec3(0.25, 3, 8), wall);
  addBox(app, "Room_Block", new pc.Vec3(0, 1.5, -8), new pc.Vec3(5, 3, 0.25), wall);

  const player = new pc.Entity("Player");
  player.addComponent("render", { type: "capsule", material: playerMat });
  player.setLocalPosition(0, 1, 8);
  app.root.addChild(player);

  const camera = new pc.Entity("ThirdPersonCamera");
  camera.addComponent("camera", {
    clearColor: new pc.Color(0.018, 0.025, 0.035),
    fov: 68,
    nearClip: 0.1,
    farClip: 100,
    gammaCorrection: pc.GAMMA_SRGB,
    toneMapping: pc.TONEMAP_ACES
  });
  app.root.addChild(camera);

  const ambient = new pc.Entity("AmbientLight");
  ambient.addComponent("light", {
    type: "directional",
    color: new pc.Color(0.42, 0.48, 0.58),
    intensity: 0.22,
    castShadows: false
  });
  ambient.setEulerAngles(42, 25, 0);
  app.root.addChild(ambient);

  const practical = new pc.Entity("FlickeringPractical");
  practical.addComponent("light", {
    type: "point",
    color: new pc.Color(1, 0.68, 0.38),
    intensity: 1.8,
    range: 9,
    castShadows: false
  });
  practical.setLocalPosition(0, 3.1, -4);
  app.root.addChild(practical);

  return { player, camera };
}