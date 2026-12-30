import * as pc from "playcanvas";
import { panelEmissiveFor, roomForName } from "./systems/RoomLighting";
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

/**
 * True when an entity and every one of its ancestors is enabled.
 *
 * A BATCH GROUP OUTLIVES THE ABILITY TO TOGGLE AN ENTITY. `batcher.addGroup(..., false, ...)`
 * merges its members into one static mesh, and a merged batch cannot drop a member - so an entity
 * that joined a group while enabled is drawn for as long as the batch exists, whatever its own
 * `enabled` flag says afterwards. The level disables a good many greybox boxes at boot because the
 * architecture kit replaces them (`addBox(...).enabled = false`), and this pass used to assign them
 * a group anyway: measured 30 Dec, `Laundry_Washer_-32.2`, `-30.2`, `-28.2` and `Laundry_Bin` were
 * merged into `hospital_surfaces` while switched off, which is a greybox washer drawn inside the
 * kit's finished one and a bin nobody can delete.
 *
 * The guard belongs at collection rather than only at assignment: an entity that is off at boot
 * should not pay for its UVs to be baked or its material cloned either.
 */
function isEnabledInHierarchy(entity: pc.Entity): boolean {
  let node: pc.Entity | null = entity;
  while (node) {
    if (!node.enabled) return false;
    node = (node.parent as pc.Entity | null) ?? null;
  }
  return true;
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
  // The map handed in here is already gloss: toGlossMap inverts the roughness it was decoded from,
  // so the shader must not invert it again. It did. The kit's own applySurface sets glossInvert
  // true for its raw Poly Haven roughness maps, and this pass mutates those same material
  // instances in place - the Arch_ path below takes instance.material and applies the surface to
  // it rather than to a clone - so the flag survived the re-clad. Measured in the corridor, the
  // shader's 1 - gloss * map put the upper wall at 0.973 gloss and the dado at 1.0, both mirrors,
  // and with no environment map the only thing they could reflect was the direct lights: two
  // symmetric blobs at dado height with no fitting under them. Clearing the flag is the fix; the
  // value below it is the taste.
  material.glossInvert = false;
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
    // 0.15, from 0.55. The wall's normal map is the term that makes the corridor sparkle: measured on
    // a 480x270 frame at the spawn pose, counting pixels in the two wall boxes whose luma is at least
    // 150 and which exceed their own 9x9 neighbourhood mean by more than 20 - isolated bright points,
    // not smooth brightness - the count runs 614 at 0.55, 516 at 0.35, 459 at 0.25, 417 at 0.15 and
    // 341 with the normal map removed entirely. The curve has no knee, so the choice is what the wall
    // is meant to be: a hospital corridor is smooth painted plaster, and the relief a player reads
    // there comes from the tile band, the panel joints and the albedo, not from bump amplitude.
    // 0.15 takes 72% of the sparkle the map is adding for 73% of its amplitude, which is the last
    // point on the curve worth paying for.
    bumpiness: 0.15,
    // CORRECTION, because the note that shipped here had the arithmetic backwards. glossBase is a
    // MULTIPLIER on the gloss map, not a replacement for it. The map's median is 0.094 gloss
    // (wall-rough.jpg p50 231/255, so roughness 0.906), and the shader computes glossBase times
    // that, so: 0.28 -> gloss 0.026, roughness 0.974; 0.10 -> gloss 0.009, roughness 0.991, which
    // is MORE matte than 0.28, not the 0.90 the previous note claimed; and 1.0 -> gloss 0.094,
    // roughness 0.906, which is the value the map itself asks for. The multiplier that reproduces
    // the texture is 1.0.
    //
    // 0.28 is restored here, so this commit is the flag fix and nothing else. Every one of these
    // multipliers was chosen while the double inversion made the number meaningless, so the wall's
    // value is a question for a frame - the same question as the floor's - and not for this patch.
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
    metalness: 0.0,
    // THE TINT IS NOT OPTIONAL. Without it applySurface leaves the material's diffuse at the
    // StandardMaterial default of white, so every surface this surface is assigned to renders as
    // the raw map - and the concrete map is bright: mean sRGB 0.723, about 0.48 linear. The level
    // builds its concrete at 0.16-0.19, so the pass was tripling it, and the service-passage flight
    // under a fitting 2.2 m above the treads clipped to white with no surface detail left.
    // 0.35 x 0.48 = 0.17, which is the value the level meant.
    tint: new pc.Color(0.34, 0.36, 0.37)
  };
  const trimSurface: Surface = {
    color: textures.metalColor,
    normal: textures.metalNormal,
    gloss: toGlossMap(app, textures.metalRough),
    metalnessMap: textures.metalMetalness,
    tile: 1.1,
    bumpiness: 0.8,
    glossBase: 1.0,
    metalness: 1.0,
    // The second of the two surfaces that had no tint, and the same fault as the concrete: with no
    // tint, applySurface leaves diffuse at the StandardMaterial default of white and the surface
    // renders at the map's own brightness. The metal map's mean is sRGB 0.49/0.54/0.58, about
    // 0.21/0.25/0.29 linear, against the level's trim at 0.15/0.19/0.19. This surface covers every
    // pipe, handrail and stainless rail in the building - 73 meshes - so the rails were the second
    // brightest thing after the concrete flight. 0.72 x 0.24 = 0.17.
    tint: new pc.Color(0.68, 0.72, 0.66)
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

  /**
   * The service level's dressing, which had no surface of its own.
   *
   * Everything the level builds as a primitive outside the four shared shell materials - the
   * archive's shelving and files, the desk and the chair, the laundry's washers and their loads -
   * was one flat colour with one flat gloss, and the shelving was worse than flat: it borrowed the
   * stainless trim surface at gloss 1.0 and metalness 1.0, so a shelf slab under a torch is a
   * mirror. That is the same fault the capping rail had, and the same answer: keep it metal, take
   * the polish out. The three surfaces below reuse maps that are already decoded, so they cost no
   * texture memory - only a material each, and the batcher folds every panel that shares one.
   */
  /** Painted steel racking and the archive's shelf slabs: metal, not a mirror. */
  const shelfSurface: Surface = {
    color: textures.metalColor,
    normal: textures.metalNormal,
    gloss: toGlossMap(app, textures.metalRough),
    tile: 0.9,
    bumpiness: 0.85,
    glossBase: 0.3,
    metalness: 0.25,
    tint: new pc.Color(0.3, 0.33, 0.31)
  };
  /** Files, box folders and paper stacks: matte, fine-grained, and darker than the wall behind. */
  const paperSurface: Surface = {
    color: textures.concreteColor,
    normal: textures.concreteNormal,
    gloss: null,
    tile: 0.4,
    bumpiness: 0.6,
    glossBase: 0.04,
    metalness: 0.0,
    tint: new pc.Color(0.34, 0.32, 0.27)
  };
  /** Laminate and painted office furniture: flat, slightly satin, scuffed rather than polished. */
  const laminateSurface: Surface = {
    color: textures.concreteColor,
    normal: textures.concreteNormal,
    gloss: toGlossMap(app, textures.concreteRough),
    tile: 0.8,
    bumpiness: 0.45,
    glossBase: 0.3,
    metalness: 0.04,
    tint: new pc.Color(0.26, 0.28, 0.27)
  };
  /** A washer's enamel body: pale, smooth, the one bright thing in a laundry. */
  const enamelSurface: Surface = {
    color: textures.wallColor,
    normal: textures.wallNormal,
    gloss: wallGloss,
    tile: 0.7,
    bumpiness: 0.25,
    glossBase: 0.45,
    metalness: 0.08,
    tint: new pc.Color(0.5, 0.52, 0.5)
  };
  /** The suspended ceiling: pale mineral tile, matte, no gloss to speak of. */
  const ceilingSurface: Surface = {
    color: textures.tilesColor,
    normal: textures.concreteNormal,
    gloss: null,
    tile: 0.6,
    bumpiness: 0.5,
    glossBase: 0.06,
    metalness: 0.0,
    tint: new pc.Color(0.52, 0.53, 0.5)
  };
  /** Ward flooring: vinyl sheet, seams every couple of metres, a satin rather than a mirror. */
  const vinylSurface: Surface = {
    color: textures.tilesColor,
    normal: textures.tilesNormal,
    gloss: toGlossMap(app, textures.tilesRough),
    tile: 2.0,
    bumpiness: 0.9,
    glossBase: 0.34,
    metalness: 0.0,
    tint: new pc.Color(0.36, 0.38, 0.35)
  };
  /** The laundry: quarry tile, small and hard, the roughest floor in the building. */
  const quarrySurface: Surface = {
    color: textures.tilesColor,
    normal: textures.tilesNormal,
    gloss: toGlossMap(app, textures.tilesRough),
    tile: 1.1,
    bumpiness: 1.5,
    glossBase: 0.4,
    metalness: 0.0,
    tint: new pc.Color(0.31, 0.31, 0.29)
  };
  /** Light housings and dark painted metal: near-black is right, but not a flat near-black. */
  const housingSurface: Surface = {
    color: textures.metalColor,
    normal: textures.metalNormal,
    gloss: toGlossMap(app, textures.metalRough),
    tile: 0.6,
    bumpiness: 0.7,
    glossBase: 0.26,
    metalness: 0.3,
    tint: new pc.Color(0.11, 0.12, 0.13)
  };
  /** Mattress and pillow ticking: matte, soft, with the weave at a scale you can see. */
  const fabricSurface: Surface = {
    color: textures.concreteColor,
    normal: textures.concreteNormal,
    gloss: null,
    tile: 0.45,
    bumpiness: 1.0,
    glossBase: 0.05,
    metalness: 0.0,
    tint: new pc.Color(0.58, 0.58, 0.54)
  };

  const roles = new Map<pc.StandardMaterial, Surface>([
    [wall, wallSurface],
    [floor, floorSurface],
    [concrete, concreteSurface],
    [trim, trimSurface]
  ]);
  if (upperWall) roles.set(upperWall, paintSurface);
  if (corridorFloor) roles.set(corridorFloor, { ...floorSurface, tile: 1.6 });

  // The floor is dressed before anything is handed to the batcher, not after. Dressing it later
  // meant setting its batchGroupId to -1 once the static group had already merged and then calling
  // generate() again to rebuild from a list that had been changed under it: the group came apart and
  // 526 panels went back to one draw call each. Measured with a frameend counter, 374 draw calls
  // without this pass and 901 with it. Now it never enters the group, so nothing is rebuilt.
  dressFloor(app, level, vinylSurface);
  dressCorridorWear(app, level);

  // The shell the look pass never reached: the kit's 32 unclad modules, the ward light housings
  // and the beds. All three are the biggest screen area in a ward frame, and all three were flat
  // colour. Matched by the names the kit now carries (Arch_wallPaint and so on) and by the names
  // the level gave its own dressing.
  const kitSurface: Record<string, Surface> = {
    wallPaint: wallSurface,
    dado: dadoSurface,
    skirting: dadoSurface,
    capping: cappingSurface,
    doorLeaf: cappingSurface,
    doorFrame: cappingSurface,
    ceilingTile: ceilingSurface,
    ceilingTee: cappingSurface,
    floorService: concreteSurface,
    vinyl: vinylSurface,
    // Five surfaces were missing from this table, and surfaceKey() returns "surface" for anything
    // not in it - so every material built from one of them was called "surface", and a material
    // name is how the Arch_ pass looks a surface up and how anyone auditing the scene tells two
    // materials apart. They were not sharing a material (the family map is keyed by the surface
    // object, not the name), but four different materials all called "surface" is unauditable, and
    // the level's own main floor is one of them. Registered here, with the name each one has.
    floor: floorSurface,
    paint: paintSurface,
    shelf: shelfSurface,
    paper: paperSurface,
    quarry: quarrySurface,
    pipe: trimSurface,
    stainless: trimSurface,
    propEnamel: enamelSurface,
    propSteel: trimSurface,
    propPlastic: housingSurface,
    propWood: laminateSurface,
    propFabric: fabricSurface
  };
  /** The name a surface's material carries: the same key the pass matches on, so a name and a lookup
   * can never drift apart. An unnamed material is what made 219 clad shell meshes read as "Untitled". */
  const surfaceKey = (surface: Surface): string =>
    Object.entries(kitSurface).find(([, value]) => value === surface)?.[0] ?? "surface";

  const named: Array<[RegExp, Surface, boolean?]> = [
    [/^Floor_Main$/, vinylSurface, true],
    [/^Laundry_Floor$/, quarrySurface, true],
    [/^Records_Floor$/, concreteSurface, true],
    [/^Generator_Room_Floor$/, concreteSurface, true],
    [/^ServicePassage_Floor$/, concreteSurface, true],
    [/^Control_Floor$/, concreteSurface, true],
    // Housings and beds take a shared family material rather than a mutation of the one they share
    // with the rest of the building. Mutating that shared material cost 602 draw calls; the family
    // material is one object per surface, so the family still merges into a single call.
    [/^WardHousing/, housingSurface, true],
    [/^Bed_(Frame|Leg|Headboard)/, enamelSurface, true],
    [/^Bed_(Mattress|Pillow)/, fabricSurface, true],
    [/^Chair_/, laminateSurface],
    [/^Desk_(Papers|Keyboard)/, paperSurface]
  ];
  // One material per surface, shared by every entity that wants it, so a family merges into one
  // draw call instead of one per entity.
  const family = new Map<Surface, pc.StandardMaterial>();
  const familyMaterial = (surface: Surface): pc.StandardMaterial => {
    const existing = family.get(surface);
    if (existing) return existing;
    const material = new pc.StandardMaterial();
    material.name = surfaceKey(surface);
    applySurface(material, surface, [1, 1]);
    family.set(surface, material);
    return material;
  };
  const clad = (entity: pc.Entity, surface: Surface, metreUvs: boolean, ownMaterial = false, assign = false): void => {
    const render = entity.render;
    if (!render || !render.meshInstances.length) return;
    for (const instance of render.meshInstances) {
      const base = instance.material;
      if (!(base instanceof pc.StandardMaterial)) continue;
      if (assign) {
        instance.material = familyMaterial(surface);
        continue;
      }
      let material: pc.StandardMaterial = base;
      if (ownMaterial) {
        // A room's floor has to stop sharing the building's one concrete material. Cloning it out
        // of the static batch costs one draw call per room and buys four different floors.
        material = base.clone() as pc.StandardMaterial;
        instance.material = material;
        render.batchGroupId = -1;
      }
      // The kit writes UVs in metres; the level writes 0..1 per face. One reciprocal, one bake.
      const tiling: [number, number] = metreUvs ? [1 / surface.tile, 1 / surface.tile] : [1, 1];
      applySurface(material, surface, tiling);
    }
  };
  for (const node of app.root.find((entity: pc.GraphNode) => /^Arch_/.test(entity.name))) {
    const entity = node as pc.Entity;
    const material = entity.render?.meshInstances?.[0]?.material;
    const key = (material instanceof pc.StandardMaterial ? material.name : "").replace(/^Arch_/, "");
    const surface = kitSurface[key];
    if (surface) clad(entity, surface, true);
  }
  for (const [pattern, surface, ownMaterial] of named) {
    for (const node of app.root.find((entity: pc.GraphNode) => pattern.test(entity.name))) {
      const entity = node as pc.Entity;
      // ownMaterial means the floor: a clone, because a room floor must stop sharing the building's
      // concrete. Otherwise it is a family material, assigned rather than mutated in place.
      clad(entity, surface, false, Boolean(ownMaterial), !ownMaterial);
    }
  }


  // One shared material per surface. Tiling and the per-panel offset move into the mesh's UVs
  // (see bakeUvs), which is what lets the batcher below merge every panel that shares a surface.
  const shared = new Map<Surface, pc.StandardMaterial>();
  const sharedMaterial = (surface: Surface): pc.StandardMaterial => {
    const existing = shared.get(surface);
    if (existing) return existing;
    const material = new pc.StandardMaterial();
    material.name = surfaceKey(surface);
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
    // Off at boot means off: the level hides the greybox boxes the architecture kit replaces, and a
    // static batch would put them back on screen. See isEnabledInHierarchy.
    if (!isEnabledInHierarchy(entity)) return;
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
    // The service level's dressing, matched by the name the level gave it. The archive is the
    // worst room in the building and its shelving was the reason: every slab and every file was a
    // flat box, and the slabs were mirrors on top of it.
    if (/^Records_Files_/.test(entity.name)) {
      surfaceEntities.push({ entity, surface: paperSurface });
      return;
    }
    if (/^Records_Shelf(Post|Slab)_/.test(entity.name) || /^Records_(Cabinet|Chair)(_|$)/.test(entity.name)) {
      surfaceEntities.push({ entity, surface: shelfSurface });
      return;
    }
    if (/^Records_(Desk|BedsideTable)(_|$)/.test(entity.name) || /^Isolation_Chair/.test(entity.name)) {
      surfaceEntities.push({ entity, surface: laminateSurface });
      return;
    }
    if (/^Isolation_Bin/.test(entity.name)) {
      surfaceEntities.push({ entity, surface: shelfSurface });
      return;
    }
    if (/^Laundry_Washer_-?\d/.test(entity.name)) {
      surfaceEntities.push({ entity, surface: enamelSurface });
      return;
    }
    if (/^Laundry_WasherLoad_/.test(entity.name)) {
      surfaceEntities.push({ entity, surface: paperSurface });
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
    if (batchId !== null && !MOVING.test(entity.name) && isEnabledInHierarchy(entity)) entity.render!.batchGroupId = batchId;
  }
  // This pass now runs after the kit's textures land, which is after the batcher's own first
  // generate. Assignments made that late do not rebuild a static group on their own: without this
  // the frame goes back to one draw call per panel (1337 measured) while looking identical.
  batcher?.generate();

  // Any surface material we did not own still gets textured at a sane repeat.
  for (const [material, surface] of roles) applySurface(material, surface, tilingFor(new pc.Vec3(3, 3, 6), surface.tile));


/**
 * The floor, dressed.
 *
 * It was one box - 18.6 by 30.3 metres, twenty-four vertices - carrying one albedo at one gloss for
 * the whole building. Measured on the ward frame, the floor's own texture contributed 0.8 of 255 of
 * neighbour-to-neighbour contrast at phone resolution: everything the eye read in that floor was the
 * light falling on it. The pattern repeated every 2.2 metres and the corner was the same brightness
 * as the middle, which is the strongest "a box with a texture on it" signal in the frame.
 *
 * Three things fix it, and none of them costs a texture or a draw call:
 *   - the box becomes a 2 metre grid, so there are vertices for a gradient to live on;
 *   - every vertex carries a colour: dark against the wall bases and in the corners, a broad drift
 *     of value noise at 2.5 metres so no two square metres are identical, and a lighter worn line
 *     across each ward where people walk in from the door;
 *   - the material multiplies that in through diffuseVertexColor, and the gloss comes off, because
 *     0.9 on a floor is a mirror and a mirror under a torch is a hot blob rather than a floor.
 */


/**
 * The corridor's wear, placed by the things that cause it.
 *
 * A band of grime down a whole run is grime applied to a wall rather than grime that happened: it reads
 * as a stripe and a stripe is worse than a clean corridor, because a clean corridor is a style. So this
 * is weighted by the things a person walks to and past - the trolley, the gurney, the ends of the run -
 * and it sits on the tiled base, which in a hospital is the part that takes every mop, every wheel and
 * every trolley corner, not on the painted wall above it, which gets repainted and stays clean.
 *
 * The dado rail is the most-scuffed object in a corridor because it is at hand and trolley height and it
 * is a hard edge, so it takes chips - concentrated where traffic is, never evenly spread.
 */
function dressCorridorWear(app: pc.Application, level: GrayboxScene): void {
  const HALF_WIDTH = 1.9;
  const RUN = 15;
  const TILE_TOP = 1.2;
  const RAIL_Y = 1.02;

  // Anchors are the obstacles standing IN the corridor, not the walls lining it: a wall collider is
  // 30 m long and would weight every metre the same, which is the uniform band again.
  const anchors: number[] = [];
  for (const collider of level.colliders) {
    const width = collider.max.x - collider.min.x;
    const depth = collider.max.z - collider.min.z;
    if (width * depth > 6) continue;
    const cx = (collider.min.x + collider.max.x) / 2;
    const cz = (collider.min.z + collider.max.z) / 2;
    if (Math.abs(cx) > HALF_WIDTH - 0.2) continue;
    if (Math.abs(cz) > RUN - 0.5) continue;
    anchors.push(cz);
  }
  // Both ends of the run, where every journey starts or finishes.
  anchors.push(-RUN + 0.6, RUN - 0.6);

  const nearness = (z: number): number => {
    let near = 0;
    for (const anchor of anchors) {
      const d = z - anchor;
      near = Math.max(near, Math.exp(-(d * d) / (2.4 * 2.4)));
    }
    return near;
  };

  /** Soft vertical streaks. A strip of one value is a stripe; streaks are what a mop leaves. */
  const grime = (seed: number): pc.Texture => {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 64;
    const context = canvas.getContext("2d");
    let state = seed;
    const random = (): number => {
      state = (state * 1664525 + 1013904223) % 4294967296;
      return state / 4294967296;
    };
    if (context) {
      for (let i = 0; i < 26; i += 1) {
        const x = random() * canvas.width;
        const width = 1 + random() * 12;
        const alpha = 0.05 + random() * 0.5;
        const gradient = context.createLinearGradient(x, 0, x + width, 0);
        gradient.addColorStop(0, "rgba(0,0,0,0)");
        gradient.addColorStop(0.5, `rgba(24,20,16,${alpha.toFixed(3)})`);
        gradient.addColorStop(1, "rgba(0,0,0,0)");
        context.fillStyle = gradient;
        context.fillRect(x, 0, width, canvas.height);
      }
    }
    const texture = new pc.Texture(app.graphicsDevice, {
      width: canvas.width,
      height: canvas.height,
      mipmaps: true,
      addressU: pc.ADDRESS_REPEAT,
      addressV: pc.ADDRESS_CLAMP_TO_EDGE
    });
    texture.setSource(canvas);
    return texture;
  };

  // The dado chips carry no texture and identical parameters, but each one used to build its own
  // material: 36 of them were literally the same colour, gloss and opacity, and 23 more were the
  // same black. Caching the untextured case collapses them without touching how any of them shade -
  // identical parameters produce identical shading, and the ones that now share a material batch
  // together. The textured tiles are left exactly as they were.
  const plainDecalCache = new Map<string, pc.StandardMaterial>();

  const decal = (texture: pc.Texture | null, colour: pc.Color, opacity: number, gloss: number): pc.StandardMaterial => {
    const material = new pc.StandardMaterial();
    material.diffuse = colour;
    if (texture) {
      material.diffuseMap = texture;
      material.opacityMap = texture;
    }
    const plainKey = texture ? null : `${colour.r.toFixed(3)},${colour.g.toFixed(3)},${colour.b.toFixed(3)}|${opacity.toFixed(3)}|${gloss.toFixed(3)}`;
    if (plainKey) {
      const cached = plainDecalCache.get(plainKey);
      if (cached) return cached;
    }
    material.opacity = opacity;
    material.blendType = pc.BLEND_NORMAL;
    material.depthWrite = false;
    material.gloss = gloss;
    material.useMetalness = false;
    material.update();
    if (plainKey) plainDecalCache.set(plainKey, material);
    return material;
  };

  const patch = (name: string, position: pc.Vec3, size: [number, number], yaw: number, material: pc.StandardMaterial): void => {
    const entity = new pc.Entity(name);
    entity.addComponent("render", { type: "plane", castShadows: false, receiveShadows: false });
    entity.render!.material = material;
    entity.setPosition(position);
    entity.setLocalScale(size[0], size[1], 1);
    entity.setEulerAngles(0, yaw, 0);
    app.root.addChild(entity);
  };

  for (const side of [-1, 1]) {
    const x = side * (HALF_WIDTH - 0.015);
    const yaw = side < 0 ? 90 : -90;
    for (let segment = 0; segment < RUN * 2; segment += 1) {
      const z = -RUN + 0.5 + segment;
      const weight = 0.14 + 0.32 * nearness(z);
      patch(
        `Wear_TileBase_${side}_${segment}`,
        new pc.Vec3(x, TILE_TOP / 2, z),
        [1.02, TILE_TOP],
        yaw,
        decal(grime(1000 + segment * 7 + side), new pc.Color(0.42, 0.40, 0.36), weight, 0.18)
      );
    }
  }

  // Chips on the dado rail, at the rail's own height, near the anchors and never spread evenly.
  for (let a = 0; a < anchors.length; a += 1) {
    for (let k = 0; k < 7; k += 1) {
      const side = k % 2 ? 1 : -1;
      const z = anchors[a] + (k - 3) * 0.45 + k * 0.13;
      if (Math.abs(z) > RUN - 0.4) continue;
      patch(
        `Wear_DadoChip_${a}_${k}`,
        new pc.Vec3(side * (HALF_WIDTH - 0.02), RAIL_Y, z),
        [0.1 + (k % 3) * 0.05, 0.035],
        side < 0 ? 90 : -90,
        decal(null, new pc.Color(0.52, 0.5, 0.46), 1, 0.1)
      );
    }
  }
}

function dressFloor(app: pc.Application, level: GrayboxScene, surface: Surface): void {
  const floor = (app.root.find((node: pc.GraphNode) => node.name === "Floor_Main") as pc.GraphNode[])[0] as pc.Entity | undefined;
  const instance = floor?.render?.meshInstances?.[0];
  if (!floor || !instance) return;

  const scale = floor.getLocalScale();
  const position = floor.getLocalPosition();
  const top = position.y + scale.y / 2;
  const step = 2;
  const cols = Math.max(2, Math.round(scale.x / step));
  const rows = Math.max(2, Math.round(scale.z / step));
  const halfX = scale.x / 2;
  const halfZ = scale.z / 2;

  const hash = (ix: number, iz: number): number => {
    const value = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453;
    return value - Math.floor(value);
  };
  /** Value noise at 2.5 m cells: cheap, deterministic, and continuous, so it has no visible grid. */
  const drift = (x: number, z: number): number => {
    const sx = x / 2.5;
    const sz = z / 2.5;
    const ix = Math.floor(sx);
    const iz = Math.floor(sz);
    const fx = sx - ix;
    const fz = sz - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uz = fz * fz * (3 - 2 * fz);
    const a = hash(ix, iz);
    const b = hash(ix + 1, iz);
    const c = hash(ix, iz + 1);
    const d = hash(ix + 1, iz + 1);
    return (a * (1 - ux) + b * ux) * (1 - uz) + (c * (1 - ux) + d * ux) * uz;
  };
  /** Dirt: anything the level put a collider around is something the floor is dirty next to. */
  const dirt = (x: number, z: number): number => {
    let nearest = Infinity;
    for (const collider of level.colliders) {
      const dx = Math.max(collider.min.x - x, 0, x - collider.max.x);
      const dz = Math.max(collider.min.z - z, 0, z - collider.max.z);
      const distance = Math.hypot(dx, dz);
      if (distance < nearest) nearest = distance;
    }
    if (!Number.isFinite(nearest)) return 1;
    const t = Math.min(1, Math.max(0, nearest / 1.4));
    return 0.42 + 0.58 * (t * t * (3 - 2 * t));
  };
  /** The line a person walks: in through the ward door and across the room. */
  const worn = (x: number, z: number): number => {
    const inward = Math.min(1, Math.max(0, (Math.abs(x) - 2.2) / 1.2));
    let band = 0;
    for (const centre of [-10, 0, 10]) {
      const offset = (z - centre) / 1.8;
      band = Math.max(band, Math.exp(-(offset * offset)));
    }
    return band * inward;
  };

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const tile = surface.tile;

  for (let row = 0; row <= rows; row += 1) {
    const z = -halfZ + (scale.z * row) / rows;
    for (let col = 0; col <= cols; col += 1) {
      const x = -halfX + (scale.x * col) / cols;
      positions.push(x, top, z);
      normals.push(0, 1, 0);
      uvs.push(x / tile, z / tile);
      const shade = Math.min(1, Math.max(0, dirt(x, z) * (0.86 + 0.26 * drift(x, z)) * (1 + 0.10 * worn(x, z))));
      // Four components, not three: Mesh.setColors defaults to RGBA, and a three-component
      // array handed to a four-component stream is read as three quarters of the vertices, which
      // is the "COLOR has 120 vertices, which does not match already set streams with 160"
      // assert. It also misaligned every shade on the floor by a third of a vertex and left the
      // last quarter of the grid reading past the end of the array.
      colors.push(shade, shade, shade, 1);
    }
  }
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const a = row * (cols + 1) + col;
      const b = a + 1;
      const c = a + cols + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const mesh = new pc.Mesh(app.graphicsDevice);
  mesh.setPositions(positions);
  mesh.setNormals(normals);
  mesh.setUvs(0, uvs);
  mesh.setColors(colors);
  mesh.setIndices(indices);
  mesh.update(pc.PRIMITIVE_TRIANGLES);

  // Its own material, so the vertex colours belong to one mesh and the shared concrete surface is
  // untouched everywhere else. Gloss 0.9 to 0.3: a floor with a mirror finish is a light source.
  const material = new pc.StandardMaterial();
  applySurface(material, { ...surface, glossBase: 0.3, bumpiness: 1.35 }, [1, 1]);
  material.diffuseVertexColor = true;
  material.update();

  instance.mesh = mesh;
  instance.material = material;
  // Out of the static batch: it is the only mesh with a colour stream, and a merged batch that
  // mixes meshes with and without one is a crash waiting for a rebuild.
  if (floor.render) floor.render.batchGroupId = -1;
}

  // The ceiling panels are the light source the eye reads first; push them into bloom range.
  // One material per room, not one for the building. Every panel in the level shares the same
  // ceilingPanel material instance, so setting emissiveIntensity per node on that shared material
  // means the last panel in the loop wins for all of them - which is exactly what happened the first
  // time this was wired to the lighting table: seventeen panels, all reading 0.04, the corridor
  // included.
  const panelMaterials = new Map<string, pc.StandardMaterial>();
  for (const node of app.root.find(function (entity: pc.GraphNode) { return /_panel$/.test(entity.name); })) {
    const render = (node as pc.Entity).render;
    const instance = render?.meshInstances?.[0];
    const material = instance?.material;
    if (!(material instanceof pc.StandardMaterial)) continue;
    const room = roomForName(node.name);
    let own = panelMaterials.get(room);
    if (!own) {
      own = material.clone();
      own.emissive = new pc.Color(0.86, 0.92, 1);
      // Whether a panel glows is the room's business, not the material's.
      own.emissiveIntensity = panelEmissiveFor(node.name);
      own.update();
      panelMaterials.set(room, own);
    }
    if (instance) instance.material = own;
  }

}
