/**
 * One answer to "is this room lit", for everything that needs it.
 *
 * The building had three answers and none of them knew about the other two: the level's ceiling
 * fittings were 1.1 (then one constant at 0.3), the architecture kit's ward downlight was 0.12, and
 * HospitalLook set every ceiling panel in the building to emissive 1.7 regardless of whether its
 * room was lit at all. The visible result was a building where every room glowed faintly from above
 * and the torch stopped being the thing you carry.
 *
 * So the state lives here, once. A fitting asks this module what it should be, a panel asks this
 * module whether it should glow, and adding a room means adding a row rather than finding the three
 * places that used to disagree.
 *
 * The states are deliberately not uniform. The corridor is lit - it is the one place the player can
 * navigate without the torch, and it should feel like a hospital at night, not a cave. The wards,
 * the records room and the laundry are dark: their fittings are a hint of the room's shape, and the
 * torch is what shows you what you are walking into.
 */

export type RoomId =
  | "corridor"
  | "ward"
  | "undercroft"
  | "laundry"
  | "records"
  | "control"
  | "generator"
  | "vestibule"
  | "linen";

export interface RoomLight {
  /** True when the room's own fittings are on: its panels glow and its fitting carries the room. */
  lit: boolean;
  /** Point-light intensity for the room's fittings. */
  fittingIntensity: number;
  /**
   * How far a fitting carries, in metres. The range is the falloff dial: a fitting that lights four
   * metres and leaves the next four dark gives a corridor somewhere for the dark to be, where one
   * that carries the whole length lights it evenly and makes the torch optional.
   */
  fittingRange: number;
  /** Emissive intensity for the room's ceiling panels, so a dark room does not glow from above. */
  panelEmissive: number;
}

export const ROOM_LIGHTS: Record<RoomId, RoomLight> = {
  // The one room that is lit. Its practicals are the only light the player can navigate by without
  // the torch, and the panels read as fittings that are actually on.
  corridor: { lit: true, fittingIntensity: 0.24, panelEmissive: 1.1, fittingRange: 8 },
  // Everything below here is torch-lit. The fitting is enough to find the bed, not to read it.
  ward: { lit: false, fittingIntensity: 0.12, panelEmissive: 0.04, fittingRange: 11 },
  undercroft: { lit: false, fittingIntensity: 0.16, panelEmissive: 0.04, fittingRange: 13 },
  laundry: { lit: false, fittingIntensity: 0.16, panelEmissive: 0.04, fittingRange: 13 },
  // Below the ward on purpose: a room with no windows and no reason to be lit is the one room where
  // the dark is the point.
  // Records is still the darkest room in the building, but 0.08 was not dark, it was unreadable: a
  // frame from inside it showed a torch pool and nothing else - no walls, no shelves, no door - and
  // two of the eleven documents are in there. Enough to show the shape of the room, not enough to
  // light it, and the torch is still what reads the page.
  records: { lit: false, fittingIntensity: 0.4, panelEmissive: 0.12, fittingRange: 13 },
  control: { lit: false, fittingIntensity: 0.18, panelEmissive: 0.05, fittingRange: 13 },
  generator: { lit: false, fittingIntensity: 0.18, panelEmissive: 0.05, fittingRange: 13 },
  vestibule: { lit: false, fittingIntensity: 0.2, panelEmissive: 0.06, fittingRange: 13 },
  linen: { lit: false, fittingIntensity: 0.14, panelEmissive: 0.03, fittingRange: 13 },
};

/**
 * Which room a fitting or panel belongs to, from its entity name.
 *
 * The names are the level's own - "Records_Light_One", "Records_Light_One_panel", "Laundry_Light_Two"
 * - so this reads them rather than asking every caller to remember a room id. Anything unrecognised
 * is treated as the corridor, which is the safest wrong answer: it is the lit room, so a new fitting
 * that nobody classified glows rather than disappearing into a dark room.
 */
export function roomForName(name: string): RoomId {
  const key = name.toLowerCase();
  if (key.includes("ward")) return "ward";
  if (key.includes("undercroft")) return "undercroft";
  if (key.includes("laundry")) return "laundry";
  if (key.includes("record")) return "records";
  if (key.includes("control")) return "control";
  if (key.includes("generator")) return "generator";
  if (key.includes("vestibule") || key.includes("exit")) return "vestibule";
  if (key.includes("linen") || key.includes("store")) return "linen";
  return "corridor";
}

/** What a fitting called `name` should be set to. */
export function fittingIntensityFor(name: string): number {
  return ROOM_LIGHTS[roomForName(name)].fittingIntensity;
}

/** How far a fitting called `name` should carry. */
export function fittingRangeFor(name: string): number {
  return ROOM_LIGHTS[roomForName(name)].fittingRange;
}

/** What a ceiling panel called `name` should glow at. A dark room's panel is dark. */
export function panelEmissiveFor(name: string): number {
  return ROOM_LIGHTS[roomForName(name)].panelEmissive;
}

/** True when the room's own fittings are on, for anything that needs to know rather than to set. */
export function isRoomLit(name: string): boolean {
  return ROOM_LIGHTS[roomForName(name)].lit;
}
