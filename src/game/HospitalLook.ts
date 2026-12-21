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

/** A surface's full PBR set: albedo, normal, and a roughness map derived from the albedo. */
interface Surface {
  color: pc.Texture;
  normal: pc.Texture;
  gloss: pc.Texture | null;
  /** Metres per texture repeat, so texel density is the same on every panel of a size. */
  tile: number;
  bumpiness: number;
  /** Base gloss for texels the gloss map leaves alone. */
  glossBase: number;
  metalness: number;
  tint?: pc.Color;
}

const TEXTURE_ROOT = "/textures";
const ANISOTROPY = 8;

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
        anisotropy: ANISOTROPY
      });
      texture.setSource(image);
      resolve(texture);
    };
    image.onerror = () => reject(new Error(`Failed to load ${url}`));
    image.src = url;
  });
}

/**
 * Builds a roughness map from an albedo map.
 *
 * The CC0 set ships albedo and normal only, and a single scalar roughness is what makes a wall
 * read as painted cardboard: every texel answers the light the same way. Darker texels in this
 * concrete are the damp, polished ones, so gloss is derived as (1 - luma) shaped by `gamma` and
 * `gain`. It is a derived map, not an authored one, and it is stated as such in the PR.
 */
function deriveGlossMap(app: pc.Application, source: pc.Texture, gamma: number, gain: number): pc.Texture | null {
  const image = source.getSource() as CanvasImageSource | null;
  const width = source.width;
  const height = source.height;
  if (!image || !width || !height) return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(image, 0, 0, width, height);
  const imageData = context.getImageData(0, 0, width, height);
  const pixels = imageData.data;
  for (let i = 0; i < pixels.length; i += 4) {
    const luma = (0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]) / 255;
    const gloss = Math.min(1, Math.max(0, Math.pow(1 - luma, gamma) * gain));
    const value = Math.round(gloss * 255);
    pixels[i] = value;
    pixels[i + 1] = value;
    pixels[i + 2] = value;
    pixels[i + 3] = 255;
  }
  context.putImageData(imageData, 0, 0);
  const texture = new pc.Texture(app.graphicsDevice, {
    width,
    height,
    mipmaps: true,
    minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR,
    magFilter: pc.FILTER_LINEAR,
    addressU: pc.ADDRESS_REPEAT,
    addressV: pc.ADDRESS_REPEAT,
    anisotropy: ANISOTROPY
  });
  texture.setSource(canvas);
  return texture;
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

/** Texture repeat for a box of this size: the same texel density whatever the panel's length. */
function tilingFor(scale: pc.Vec3, tile: number): [number, number] {
  const horizontal = Math.max(scale.x, scale.z) / tile;
  const vertical = scale.y < 0.6 ? Math.max(scale.x, scale.z) / tile : scale.y / tile;
  return [Math.max(0.35, horizontal), Math.max(0.35, vertical)];
}

function applySurface(material: pc.StandardMaterial, surface: Surface, tiling: [number, number]): void {
  material.diffuseMap = surface.color;
  material.normalMap = surface.normal;
  material.diffuseMapTiling = new pc.Vec2(tiling[0], tiling[1]);
  material.normalMapTiling = new pc.Vec2(tiling[0], tiling[1]);
  if (surface.gloss) {
    material.glossMap = surface.gloss;
    material.glossMapChannel = "r";
    material.glossMapTiling = new pc.Vec2(tiling[0], tiling[1]);
  }
  material.gloss = surface.glossBase;
  material.bumpiness = surface.bumpiness;
  material.metalness = surface.metalness;
  material.useMetalness = true;
  if (surface.tint) material.diffuse = surface.tint;
  material.update();
}

/**
 * Applies the hospital surface set, the world-scale tiling and the emissive pass to an already
 * built level. Runs after the first frame is scheduled, so a slow texture never blocks startup.
 */
export function applyHospitalLook(app: pc.Application, level: GrayboxScene, textures: HospitalTextures): void {
  const { wall, floor, concrete, trim } = level.materials;
  const upperWall = (level.materials as { upperWall?: pc.StandardMaterial }).upperWall;

  const wallSurface: Surface = {
    color: textures.concreteColor,
    normal: textures.concreteNormal,
    gloss: deriveGlossMap(app, textures.concreteColor, 3.2, 0.42),
    tile: 2.0,
    bumpiness: 1.1,
    glossBase: 0.22,
    metalness: 0.02
  };
  const floorSurface: Surface = {
    color: textures.concreteColor,
    normal: textures.concreteNormal,
    gloss: deriveGlossMap(app, textures.concreteColor, 2.2, 1.15),
    tile: 2.4,
    bumpiness: 1.35,
    glossBase: 0.5,
    metalness: 0.04
  };
  const concreteSurface: Surface = {
    color: textures.concreteColor,
    normal: textures.concreteNormal,
    gloss: deriveGlossMap(app, textures.concreteColor, 2.8, 0.7),
    tile: 2.2,
    bumpiness: 1.2,
    glossBase: 0.34,
    metalness: 0.02
  };
  const trimSurface: Surface = {
    color: textures.metalColor,
    normal: textures.metalNormal,
    gloss: deriveGlossMap(app, textures.metalColor, 2.0, 1.1),
    tile: 1.1,
    bumpiness: 0.8,
    glossBase: 0.55,
    metalness: 0.55
  };

  const roles = new Map<pc.StandardMaterial, Surface>([
    [wall, wallSurface],
    [floor, floorSurface],
    [concrete, concreteSurface],
    [trim, trimSurface]
  ]);
  if (upperWall) roles.set(upperWall, { ...wallSurface, tile: 1.8, glossBase: 0.18, bumpiness: 0.9 });

  // A box's UVs are 0..1 per face, so a 20 m wall and a 2 m wall built from the same material
  // end up with wildly different texel densities - that mismatch is a large part of why the
  // rooms read as painted boxes. Each surface entity gets its own material with the tiling the
  // panel's real size asks for.
  const surfaceEntities: Array<{ entity: pc.Entity; surface: Surface }> = [];
  app.root.forEach((node) => {
    const entity = node as pc.Entity;
    const material = entity.render?.meshInstances?.[0]?.material;
    if (!material || !(material instanceof pc.StandardMaterial)) return;
    const surface = roles.get(material);
    if (!surface) return;
    surfaceEntities.push({ entity, surface });
  });

  for (const { entity, surface } of surfaceEntities) {
    const material = (entity.render!.meshInstances[0].material as pc.StandardMaterial).clone();
    const scale = entity.getLocalScale();
    applySurface(material, surface, tilingFor(scale, surface.tile));
    entity.render!.meshInstances[0].material = material;
    entity.render!.meshInstances.forEach((instance) => { instance.material = material; });
  }

  // Any surface entity we did not own still gets the shared material, textured at a sane repeat.
  for (const [material, surface] of roles) applySurface(material, surface, tilingFor(new pc.Vec3(3, 3, 6), surface.tile));

  // The ceiling panels are the light source the eye reads first; push them into bloom range.
  for (const node of app.root.find(function (entity: pc.GraphNode) { return /_panel$/.test(entity.name); })) {
    const render = (node as pc.Entity).render;
    const material = render?.meshInstances?.[0]?.material;
    if (material instanceof pc.StandardMaterial) {
      material.emissive = new pc.Color(0.86, 0.92, 1);
      material.emissiveIntensity = 1.7;
      material.update();
    }
  }
}
