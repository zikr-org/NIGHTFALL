import * as pc from "playcanvas";
import type { GrayboxScene } from "./scenes/GrayboxLevel";

/**
 * Hospital surface set.
 *
 * Every map here is CC0 1.0 from ambientCG (see docs/ASSET-LICENSES.md): Concrete 023 on
 * the walls, Tiles 107 on the floors and the corridor, Concrete 034 on the service spaces and
 * Metal 032 on the trim and door frames. They ship at 1K with their authored normal, roughness
 * and (for the metal) metalness maps, which is four times the texel density of the 512px set
 * that preceded them - soft albedo is most of what made the rooms read as untextured.
 */
export interface HospitalTextures {
  wallColor: pc.Texture;
  wallNormal: pc.Texture;
  wallRough: pc.Texture;
  tilesColor: pc.Texture;
  tilesNormal: pc.Texture;
  tilesRough: pc.Texture;
  concreteColor: pc.Texture;
  concreteNormal: pc.Texture;
  concreteRough: pc.Texture;
  metalColor: pc.Texture;
  metalNormal: pc.Texture;
  metalRough: pc.Texture;
  metalMetalness: pc.Texture;
}

/** A surface's full PBR set. */
interface Surface {
  color: pc.Texture;
  normal: pc.Texture;
  /** Gloss map, inverted from the authored roughness at load. */
  gloss: pc.Texture | null;
  metalnessMap?: pc.Texture | null;
  /** Metres per texture repeat, so texel density is the same on every panel of a size. */
  tile: number;
  bumpiness: number;
  /** Base gloss, multiplied by the gloss map. */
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
 * PlayCanvas multiplies gloss by a gloss map, while every PBR authoring tool stores the inverse:
 * a roughness map, white where the surface is rough. Inverting here keeps the authored variation
 * - tile grout rougher than the tile face, cracks rougher than paint - instead of throwing it
 * away and using one scalar for the whole surface.
 */
function toGlossMap(app: pc.Application, roughness: pc.Texture): pc.Texture | null {
  const image = roughness.getSource() as CanvasImageSource | null;
  const width = roughness.width;
  const height = roughness.height;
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
    pixels[i] = 255 - pixels[i];
    pixels[i + 1] = 255 - pixels[i + 1];
    pixels[i + 2] = 255 - pixels[i + 2];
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
    const [
      wallColor, wallNormal, wallRough,
      tilesColor, tilesNormal, tilesRough,
      concreteColor, concreteNormal, concreteRough,
      metalColor, metalNormal, metalRough, metalMetalness
    ] = await Promise.all([
      loadTexture(app, `${TEXTURE_ROOT}/wall-color.jpg`),
      loadTexture(app, `${TEXTURE_ROOT}/wall-normal.jpg`),
      loadTexture(app, `${TEXTURE_ROOT}/wall-rough.jpg`),
      loadTexture(app, `${TEXTURE_ROOT}/tiles-color.jpg`),
      loadTexture(app, `${TEXTURE_ROOT}/tiles-normal.jpg`),
      loadTexture(app, `${TEXTURE_ROOT}/tiles-rough.jpg`),
      loadTexture(app, `${TEXTURE_ROOT}/concrete-color.jpg`),
      loadTexture(app, `${TEXTURE_ROOT}/concrete-normal.jpg`),
      loadTexture(app, `${TEXTURE_ROOT}/concrete-rough.jpg`),
      loadTexture(app, `${TEXTURE_ROOT}/metal-color.jpg`),
      loadTexture(app, `${TEXTURE_ROOT}/metal-normal.jpg`),
      loadTexture(app, `${TEXTURE_ROOT}/metal-rough.jpg`),
      loadTexture(app, `${TEXTURE_ROOT}/metal-metalness.jpg`)
    ]);
    return {
      wallColor, wallNormal, wallRough,
      tilesColor, tilesNormal, tilesRough,
      concreteColor, concreteNormal, concreteRough,
      metalColor, metalNormal, metalRough, metalMetalness
    };
  } catch (error) {
    console.warn("Hospital textures unavailable, keeping flat materials", error);
    return null;
  }
}

/**
 * Deterministic per-panel variation: a texture offset and a tone shift derived from where the
 * panel sits, hashed so it is stable between runs and never shimmers.
 */
function panelVariation(position: pc.Vec3, name: string): { u: number; v: number; tone: number } {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  hash = (hash ^ Math.round(position.x * 10) ^ Math.round(position.z * 7) ^ Math.round(position.y * 13)) | 0;
  const a = ((hash >>> 3) & 1023) / 1023;
  const b = ((hash >>> 13) & 1023) / 1023;
  const c = ((hash >>> 23) & 255) / 255;
  return { u: a, v: b, tone: 0.88 + c * 0.24 };
}

/** Texture repeat for a box of this size: the same texel density whatever the panel's length. */
function tilingFor(scale: pc.Vec3, tile: number): [number, number] {
  const horizontal = Math.max(scale.x, scale.z) / tile;
  const vertical = scale.y < 0.6 ? Math.max(scale.x, scale.z) / tile : scale.y / tile;
  return [Math.max(0.35, horizontal), Math.max(0.35, vertical)];
}

function applySurface(material: pc.StandardMaterial, surface: Surface, tiling: [number, number]): void {
  const repeat = new pc.Vec2(tiling[0], tiling[1]);
  material.diffuseMap = surface.color;
  material.normalMap = surface.normal;
  material.diffuseMapTiling = repeat;
  material.normalMapTiling = repeat;
  if (surface.gloss) {
    material.glossMap = surface.gloss;
    material.glossMapChannel = "r";
    material.glossMapTiling = repeat;
  }
  if (surface.metalnessMap) {
    material.metalnessMap = surface.metalnessMap;
    material.metalnessMapTiling = repeat;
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
  const corridorFloor = (level.materials as { corridorFloor?: pc.StandardMaterial }).corridorFloor;

  const wallSurface: Surface = {
    color: textures.wallColor,
    normal: textures.wallNormal,
    gloss: toGlossMap(app, textures.wallRough),
    tile: 1.7,
    bumpiness: 1.25,
    glossBase: 0.45,
    metalness: 0.0
  };
  const floorSurface: Surface = {
    color: textures.tilesColor,
    normal: textures.tilesNormal,
    gloss: toGlossMap(app, textures.tilesRough),
    tile: 2.4,
    bumpiness: 1.1,
    glossBase: 0.62,
    metalness: 0.0,
    // Hospital tile is white; this is the same tile after years of mopping with something
    // abrasive - dark, slightly green, and only glossy where the traffic has polished it.
    tint: new pc.Color(0.34, 0.36, 0.33)
  };
  const concreteSurface: Surface = {
    color: textures.concreteColor,
    normal: textures.concreteNormal,
    gloss: toGlossMap(app, textures.concreteRough),
    tile: 2.2,
    bumpiness: 1.2,
    glossBase: 0.9,
    metalness: 0.0
  };
  const trimSurface: Surface = {
    color: textures.metalColor,
    normal: textures.metalNormal,
    gloss: toGlossMap(app, textures.metalRough),
    metalnessMap: textures.metalMetalness,
    tile: 1.1,
    bumpiness: 0.8,
    glossBase: 1.0,
    metalness: 1.0
  };

  const roles = new Map<pc.StandardMaterial, Surface>([
    [wall, wallSurface],
    [floor, floorSurface],
    [concrete, concreteSurface],
    [trim, trimSurface]
  ]);
  if (upperWall) roles.set(upperWall, { ...wallSurface, tile: 1.8, bumpiness: 0.9 });
  if (corridorFloor) roles.set(corridorFloor, { ...floorSurface, tile: 1.6 });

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
    // Every panel of a size otherwise gets the same texture at the same offset, which is exactly
    // what a repeated wall looks like. A deterministic offset and tone shift per panel breaks the
    // repeat without a second texture: no two panels show the same patch of staining.
    const shift = panelVariation(entity.getLocalPosition(), entity.name);
    const offset = new pc.Vec2(shift.u, shift.v);
    material.diffuseMapOffset = offset;
    material.normalMapOffset = offset;
    if (material.glossMap) material.glossMapOffset = offset;
    const base = surface.tint ?? new pc.Color(1, 1, 1);
    material.diffuse = new pc.Color(base.r * shift.tone, base.g * shift.tone, base.b * shift.tone);
    material.update();
    entity.render!.meshInstances.forEach((instance) => { instance.material = material; });
  }

  // Any surface material we did not own still gets textured at a sane repeat.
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
