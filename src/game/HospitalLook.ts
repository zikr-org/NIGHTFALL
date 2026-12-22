import * as pc from "playcanvas";
import type { GrayboxScene } from "./scenes/GrayboxLevel";
import { hospitalSurfaces } from "./architecture/HospitalArchitecture";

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

/**
 * Painted plaster, derived from a photographed surface instead of shipped as another download.
 *
 * The tile map is blurred until its grout is gone, which leaves the low-frequency mottling that
 * makes paint read as paint at two metres, then tinted. Hospital upper walls are pale and the
 * value has to run light above and dark below the dado - the opposite of what a bare concrete
 * map gives you, which reads as a basement rather than a ward.
 */
function derivePaint(app: pc.Application, base: pc.Texture, blur: number): pc.Texture | null {
  const source = base.getSource() as CanvasImageSource | null;
  const width = base.width;
  const height = base.height;
  if (!source || !width || !height) return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  // Down-sample and blow back up rather than canvas filter blur: it is a guaranteed box blur on
  // every renderer, and grout has to be gone rather than merely softened.
  const small = document.createElement("canvas");
  small.width = Math.max(8, Math.round(width / blur));
  small.height = Math.max(8, Math.round(height / blur));
  const smallContext = small.getContext("2d");
  if (!smallContext) return null;
  smallContext.drawImage(source, 0, 0, small.width, small.height);
  context.imageSmoothingEnabled = true;
  context.drawImage(small, 0, 0, small.width, small.height, 0, 0, width, height);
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

/**
 * Mopping leaves streaks, and streaks are what stops a bright floor reading as snow: snow is
 * uniform, a floor mopped ten thousand times is not. Drawn into the gloss map at low contrast so
 * the highlight breaks into bands instead of one even sheen across the whole corridor.
 */
function addMopStreaks(app: pc.Application, gloss: pc.Texture, seed: number): pc.Texture | null {
  const source = gloss.getSource() as CanvasImageSource | null;
  const width = gloss.width;
  const height = gloss.height;
  if (!source || !width || !height) return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(source, 0, 0, width, height);

  let state = seed >>> 0;
  const random = (): number => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };

  // Multiply, so a streak can only ever dull the polish it crosses, never brighten it.
  context.globalCompositeOperation = "multiply";
  for (let i = 0; i < 34; i += 1) {
    const y = random() * height;
    const thickness = height * (0.012 + random() * 0.07);
    const shade = 150 + Math.round(random() * 95);
    const alpha = 0.10 + random() * 0.26;
    const gradient = context.createLinearGradient(0, y, 0, y + thickness);
    gradient.addColorStop(0, "rgba(255,255,255,0)");
    gradient.addColorStop(0.5, `rgba(${shade},${shade},${shade},${alpha})`);
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    context.fillStyle = gradient;
    context.fillRect(0, y, width, thickness);
  }
  // A few long strokes that follow the direction of travel rather than the tile grid.
  for (let i = 0; i < 7; i += 1) {
    const y = random() * height;
    const thickness = height * (0.05 + random() * 0.12);
    const shade = 170 + Math.round(random() * 70);
    context.fillStyle = `rgba(${shade},${shade},${shade},${0.08 + random() * 0.14})`;
    context.fillRect(0, y, width, thickness);
  }
  context.globalCompositeOperation = "source-over";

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

/**
 * Bakes a panel's tiling and offset into its own UVs.
 *
 * The alternative is a cloned material per panel, and a cloned material is a batch break: the
 * ward frame was drawing 1410 calls because 234 panels each carried their own StandardMaterial
 * for no reason other than their own tiling. A render component's box mesh is created per
 * entity, so its UV stream can be scaled in place and one shared material can serve every panel.
 */
function bakeUvs(mesh: pc.Mesh, tiling: [number, number], offset: [number, number]): boolean {
  const marked = mesh as pc.Mesh & { __surfaceBaked?: boolean };
  if (marked.__surfaceBaked) return true;
  const count = mesh.vertexBuffer?.numVertices ?? 0;
  if (!count) return false;
  const uvs = new Float32Array(count * 2);
  mesh.getUvs(0, uvs);
  for (let i = 0; i < uvs.length; i += 2) {
    uvs[i] = uvs[i] * tiling[0] + offset[0];
    uvs[i + 1] = uvs[i + 1] * tiling[1] + offset[1];
  }
  mesh.setUvs(0, uvs);
  mesh.update(pc.PRIMITIVE_TRIANGLES);
  marked.__surfaceBaked = true;
  return true;
}

/**
 * Entities the batcher must never swallow: anything that moves under its own power, and the
 * security gate and linen door, which animate. Batching one of those freezes it where it stood.
 */
const MOVING = /Door|Gate|Leaf|Pickup|Player|Companion|Stalker|Monster|Crawler|Presence|Nurse|Warden|Patient|Torch|Flashlight|Rig|Bone|Body/;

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
export async function applyHospitalLook(app: pc.Application, level: GrayboxScene, textures: HospitalTextures): Promise<void> {
  // The corridor is clad by the architecture kit; the ward walls are still primitives. Both have
  // to be the same building, so the ward takes the kit's own loaded textures rather than a second
  // decode of the same JPEGs. If the kit has not loaded (or failed), the legacy set below is the
  // fallback and the room simply stays as it was.
  const kit = await (hospitalSurfaces ?? Promise.resolve(null)).catch(() => null);
  const kitWall: Surface | null = kit ? {
    color: kit.wall.color,
    normal: kit.wall.normal,
    gloss: toGlossMap(app, kit.wall.rough),
    tile: 2.4,
    bumpiness: 0.55,
    glossBase: 0.28,
    metalness: 0.0,
    tint: new pc.Color(0.7, 0.73, 0.68)
  } : null;
  const kitDado: Surface | null = kit ? {
    color: kit.dado.color,
    normal: kit.dado.normal,
    gloss: toGlossMap(app, kit.dado.rough),
    tile: 2.0,
    bumpiness: 0.2,
    // Same value as the kit's own dado: the ward band and the corridor band have to read as one
    // material, and this is the surface the torch is pointed at.
    glossBase: 0.0,
    metalness: 0.02,
    tint: new pc.Color(0.62, 0.62, 0.59)
  } : null;

  const { wall, floor, concrete, trim } = level.materials;
  const upperWall = (level.materials as { upperWall?: pc.StandardMaterial }).upperWall;
  const corridorFloor = (level.materials as { corridorFloor?: pc.StandardMaterial }).corridorFloor;

  const floorGloss = toGlossMap(app, textures.tilesRough);
  const wallGloss = toGlossMap(app, textures.wallRough);
  const paintMap = derivePaint(app, textures.tilesColor, 18);

  const wallSurface: Surface = kitWall ?? {
    color: textures.wallColor,
    normal: textures.wallNormal,
    gloss: wallGloss,
    tile: 1.7,
    bumpiness: 1.25,
    glossBase: 0.45,
    metalness: 0.0,
    // The strip below the dado band has to sit darker than the wall above it, or the value runs
    // the wrong way for a ward: light low and dark high is what a basement stairwell looks like.
    tint: new pc.Color(0.45, 0.48, 0.45)
  };
  /** The pale upper wall: light value, smooth, barely bumpy, the way painted plaster behaves. */
  const paintSurface: Surface = {
    color: paintMap ?? textures.tilesColor,
    // The tile normal still carries its grout grooves, and at a grazing angle they read as a
    // grid of tiles across what is supposed to be painted plaster. The concrete normal has the
    // aggregate without the grid, so paint borrows that and turns the bump down.
    normal: textures.wallNormal,
    // Not the tile gloss: its grout lines survive in the specular and draw a grid across the
    // wall at a grazing angle even when the albedo is smooth. Concrete gloss has no grid.
    gloss: wallGloss,
    tile: 2.0,
    bumpiness: 0.3,
    glossBase: 0.3,
    metalness: 0.0,
    tint: new pc.Color(0.58, 0.62, 0.57)
  };
  /** The dado band below trolley height: darker, harder, scuffed by everything that goes past. */
  const dadoSurface: Surface = kitDado ?? {
    color: textures.wallColor,
    normal: textures.wallNormal,
    gloss: wallGloss,
    tile: 1.4,
    bumpiness: 1.35,
    glossBase: 0.4,
    metalness: 0.0,
    tint: new pc.Color(0.55, 0.58, 0.54)
  };
  const floorSurface: Surface = {
    color: textures.tilesColor,
    normal: textures.tilesNormal,
    gloss: floorGloss ? addMopStreaks(app, floorGloss, 0x5eed) ?? floorGloss : null,
    tile: 2.4,
    bumpiness: 1.1,
    glossBase: 0.5,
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

  /**
   * The dado's capping rail, and only it.
   *
   * It used to share the stainless trim surface at gloss 1.0 and metalness 1.0, and a polished
   * metal rail under a torch is a mirror: measured on the ward doorway camera it produced a single
   * row of pixels at y=370 with 76% of the width at or above 245 while the rows either side sat at
   * 190. A six centimetre rail read as a white line across the room. Rougher and less metallic
   * keeps it metal without making it a light source.
   */
  const cappingSurface: Surface = {
    color: textures.metalColor,
    normal: textures.metalNormal,
    gloss: toGlossMap(app, textures.metalRough),
    tile: 1.1,
    bumpiness: 0.8,
    glossBase: 0.38,
    metalness: 0.7,
    tint: new pc.Color(0.72, 0.74, 0.72)
  };

  const roles = new Map<pc.StandardMaterial, Surface>([
    [wall, wallSurface],
    [floor, floorSurface],
    [concrete, concreteSurface],
    [trim, trimSurface]
  ]);
  if (upperWall) roles.set(upperWall, paintSurface);
  if (corridorFloor) roles.set(corridorFloor, { ...floorSurface, tile: 1.6 });

  // One shared material per surface. Tiling and the per-panel offset move into the mesh's UVs
  // (see bakeUvs), which is what lets the batcher below merge every panel that shares a surface.
  const shared = new Map<Surface, pc.StandardMaterial>();
  const sharedMaterial = (surface: Surface): pc.StandardMaterial => {
    const existing = shared.get(surface);
    if (existing) return existing;
    const material = new pc.StandardMaterial();
    applySurface(material, surface, [1, 1]);
    shared.set(surface, material);
    return material;
  };

  // A static batch group for the shell: the kit merges its own geometry, but everything built as
  // a primitive - the ward walls, the dividers, the dado bands, the dressing - was one draw call
  // per box until now.
  const batcher = (app as pc.Application & { batcher?: pc.BatchManager }).batcher;
  const batchId = batcher ? batcher.addGroup("hospital_surfaces", false, 240).id : null;

  // A box's UVs are 0..1 per face, so a 20 m wall and a 2 m wall built from the same material
  // end up with wildly different texel densities - that mismatch is a large part of why the
  // rooms read as painted boxes. Each surface entity gets its own material with the tiling the
  // panel's real size asks for.
  const surfaceEntities: Array<{ entity: pc.Entity; surface: Surface }> = [];
  app.root.forEach((node) => {
    const entity = node as pc.Entity;
    const material = entity.render?.meshInstances?.[0]?.material;
    if (!material || !(material instanceof pc.StandardMaterial)) return;
    // The dressing pass builds the dado and the upper band as separate boxes with their own flat
    // materials, so they are matched by name: the band below trolley height is darker and the
    // wall above it is pale paint. Value has to run light over dark, the way a ward does.
    if (/^Wall_Upper/.test(entity.name)) {
      surfaceEntities.push({ entity, surface: paintSurface });
      return;
    }
    if (/^Dado_Band/.test(entity.name)) {
      surfaceEntities.push({ entity, surface: dadoSurface });
      return;
    }
    if (/^Dado_Edge/.test(entity.name)) {
      surfaceEntities.push({ entity, surface: cappingSurface });
      return;
    }
    const surface = roles.get(material);
    if (!surface) return;
    surfaceEntities.push({ entity, surface });
  });

  for (const { entity, surface } of surfaceEntities) {
    const scale = entity.getLocalScale();
    const tiling = tilingFor(scale, surface.tile);
    // Every panel of a size otherwise gets the same texture at the same offset, which is exactly
    // what a repeated wall looks like. A deterministic offset per panel breaks the repeat - it is
    // now an offset in the UVs, so it costs no material and no draw call.
    const shift = panelVariation(entity.getLocalPosition(), entity.name);
    const mesh = entity.render!.meshInstances[0].mesh;
    const baked = mesh ? bakeUvs(mesh, tiling, [shift.u, shift.v]) : false;
    const material = baked ? sharedMaterial(surface) : (entity.render!.meshInstances[0].material as pc.StandardMaterial).clone();
    if (!baked) applySurface(material, surface, tiling);
    entity.render!.meshInstances.forEach((instance) => { instance.material = material; });
    // Static shell only: the batcher merges every panel that shares this material into one mesh.
    if (batchId !== null && !MOVING.test(entity.name)) entity.render!.batchGroupId = batchId;
  }
  // This pass now runs after the kit's textures land, which is after the batcher's own first
  // generate. Assignments made that late do not rebuild a static group on their own: without this
  // the frame goes back to one draw call per panel (1337 measured) while looking identical.
  batcher?.generate();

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
