import * as pc from "playcanvas";
import type { GrayboxScene } from "./scenes/GrayboxLevel";

/**
 * Hospital surface set. Textures are CC0 1.0 from ambientCG (see docs/ASSET-LICENSES.md),
 * downscaled to 512px so the first load stays small.
 */
export interface HospitalTextures {
  tilesColor: pc.Texture;
  tilesNormal: pc.Texture;
  concreteColor: pc.Texture;
  concreteNormal: pc.Texture;
  metalColor: pc.Texture;
  metalNormal: pc.Texture;
}

const TEXTURE_ROOT = "/textures";

function loadTexture(app: pc.Application, url: string): Promise<pc.Texture> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      const texture = new pc.Texture(app.graphicsDevice, {
        width: image.width,
        height: image.height,
        mipmaps: true,
        minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR,
        magFilter: pc.FILTER_LINEAR,
        addressU: pc.ADDRESS_REPEAT,
        addressV: pc.ADDRESS_REPEAT,
        anisotropy: 4
      });
      texture.setSource(image);
      resolve(texture);
    };
    image.onerror = () => reject(new Error(`Failed to load ${url}`));
    image.src = url;
  });
}

/** Loads the hospital surface textures. A missing file leaves the flat material in place. */
export async function loadHospitalTextures(app: pc.Application): Promise<HospitalTextures | null> {
  try {
    const [tilesColor, tilesNormal, concreteColor, concreteNormal, metalColor, metalNormal] = await Promise.all([
      loadTexture(app, `${TEXTURE_ROOT}/tiles-color.jpg`),
      loadTexture(app, `${TEXTURE_ROOT}/tiles-normal.jpg`),
      loadTexture(app, `${TEXTURE_ROOT}/concrete-color.jpg`),
      loadTexture(app, `${TEXTURE_ROOT}/concrete-normal.jpg`),
      loadTexture(app, `${TEXTURE_ROOT}/metal-color.jpg`),
      loadTexture(app, `${TEXTURE_ROOT}/metal-normal.jpg`)
    ]);
    return { tilesColor, tilesNormal, concreteColor, concreteNormal, metalColor, metalNormal };
  } catch (error) {
    console.warn("Hospital textures unavailable, keeping flat materials", error);
    return null;
  }
}

function applySurface(
  material: pc.StandardMaterial,
  color: pc.Texture,
  normal: pc.Texture,
  tiling: [number, number],
  gloss: number,
  metalness = 0
): void {
  material.diffuseMap = color;
  material.normalMap = normal;
  material.diffuseMapTiling = new pc.Vec2(tiling[0], tiling[1]);
  material.normalMapTiling = new pc.Vec2(tiling[0], tiling[1]);
  material.gloss = gloss;
  material.metalness = metalness;
  material.useMetalness = true;
  material.update();
}

/**
 * Applies the hospital surface set and the lighting/exposure pass to an already built level.
 * Runs after the first frame is scheduled, so a slow texture never blocks startup.
 */
export function applyHospitalLook(app: pc.Application, level: GrayboxScene, textures: HospitalTextures): void {
  const { wall, floor, concrete, trim } = level.materials;
  const upperWall = (level.materials as { upperWall?: pc.StandardMaterial }).upperWall;

  // Painted plaster walls with a fine tiled dado read, wet concrete underfoot, painted metal
  // on the fixtures. The checker tile asset is deliberately not used on the walls: at this
  // scale it turns the corridor into a chessboard.
  applySurface(wall, textures.concreteColor, textures.concreteNormal, [5, 2.6], 0.38);
  applySurface(floor, textures.concreteColor, textures.concreteNormal, [4, 10], 0.72);
  applySurface(concrete, textures.concreteColor, textures.concreteNormal, [3, 6], 0.45);
  applySurface(trim, textures.metalColor, textures.metalNormal, [2, 2], 0.6, 0.35);
  if (upperWall) applySurface(upperWall, textures.concreteColor, textures.concreteNormal, [8, 3], 0.28);

  // Filmic response keeps the darks dark without crushing them.
  const camera = level.camera.camera;
  if (camera) {
    camera.toneMapping = pc.TONEMAP_ACES;
    camera.gammaCorrection = pc.GAMMA_SRGB;
  }
  app.scene.exposure = 1.15;
  app.scene.fog.color = new pc.Color(0.02, 0.028, 0.036);

  // Lift the practicals so the corridor reads as lit space rather than black, and let the
  // ceiling panels glow so the light has a visible source.
  app.root.forEach((node) => {
    const light = (node as pc.Entity & { light?: pc.LightComponent }).light;
    if (light && light.type === "point" && light.range > 3) {
      light.intensity = Math.min(2.2, light.intensity * 1.45);
      light.range = light.range * 1.15;
    }
  });
  for (const node of app.root.find(function (entity: pc.GraphNode) { return /_panel$/.test(entity.name); })) {
    const render = (node as pc.Entity).render;
    const material = render?.meshInstances?.[0]?.material;
    if (material instanceof pc.StandardMaterial) {
      material.emissive = new pc.Color(0.55, 0.62, 0.7);
      material.emissiveIntensity = 1.4;
      material.update();
    }
  }

  // One shadow-casting key light in the ward corridor; everything else stays unshadowed for cost.
  const keyNames = ["WardLight_Left"];
  for (const name of keyNames) {
    const entity = app.root.findByName(name) as (pc.Entity & { light?: pc.LightComponent }) | null;
    const light = entity?.light;
    if (!light) continue;
    light.castShadows = true;
    light.shadowResolution = 512;
    light.shadowDistance = 14;
    light.intensity = 1.35;
    light.range = 15;
  }
}
