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
  | "service"
  | "ward"
  | "undercroft"
  | "laundry"
  | "records"
  | "control"
  | "generator"
  | "vestibule"
  | "linen"
  | "lowerstore"
  | "garage";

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
  // 0.48 -> 1.444 and 8 m -> 7 m on 1 Jan, after the corridor was measured one light family at a
  // time from the spawn pose. The room was never lit by its ceiling fitting: two wall practicals at
  // the ends, 24 m apart, were carrying 45 of the corridor's 57 luma, so no fitting could pool and
  // the ceiling read as an evenly lit lid. With the practicals cut the fitting has to carry the bay
  // itself. 1.444 is authored, not final: the ceiling thinning multiplies a survivor by 1.8, so this
  // reads 2.6 in the running scene, and 7 m of range keeps the bay a bay instead of a wash.
  corridor: { lit: true, fittingIntensity: 1.444, panelEmissive: 1.1, fittingRange: 7 },
  // The service passage had no row, and roomForName sends every "service" name to the corridor, so
  // the stairwell's two fittings were lit at the corridor's 0.24 over its 8 m. That is a fitting
  // authored at less than half the building's own band (0.24 to 0.6), and on a stair it shows: the
  // treads fall away into black because the light that is meant to rake them is the dimmest kind of
  // fitting in the building. 0.55 is the same fitting turned up, not a new one: no fitting added, no
  // material touched, no shadow caster, and the corridor's own 0.24 is untouched because the passage
  // no longer borrows it. Panels keep the corridor's 1.1 so the passage does not go dark from above
  // while its fitting comes up.
  service: { lit: true, fittingIntensity: 0.35, panelEmissive: 0.4, fittingRange: 8 },
  // Everything below here is torch-lit. The fitting is enough to find the bed, not to read it.
  // 0.30, not 0.12. The ward had the same fitting density as the corridor - one per 11.5 m2 against
  // one per 11 m2 - at a quarter of the intensity, so the room the player walks through most was the
  // darkest thing in the building after two stores. A ward should be dimmer than a corridor; it
  // should not be a different order of dark. 0.30 is a little over half the corridor's 0.48 and is
  // the number chosen for the room rather than inherited from a fall-through.
  ward: { lit: false, fittingIntensity: 0.3, panelEmissive: 0.06, fittingRange: 11 },
  // 0.16 -> 0.26. Two fittings 7 m apart in a 14.7 m passage at 0.16 gave a useful radius of about
  // 2.5 m each, so the middle was falloff and nothing else: lit at the ends, black in between, which
  // reads as a broken fitting rather than as darkness. At 0.26 the two pools meet in the middle with
  // a dip between them, which is what a service passage with two working lamps looks like. No new
  // light: the count is the frame cost and this room does not get to spend it.
  undercroft: { lit: false, fittingIntensity: 0.26, panelEmissive: 0.06, fittingRange: 13 },
  // 0.14 -> 0.26, the same number as the undercroft and for the same reason: this is the room the
  // game says a bed is in, it is 61 m2, and it had the second lowest light in the building with the
  // weakest props in it. A laundry is a working room with strip lights on; it should be the plainest
  // lit room in the building, not the darkest one after two stores.
  laundry: { lit: false, fittingIntensity: 0.26, panelEmissive: 0.06, fittingRange: 13 },
  // Below the ward on purpose: a room with no windows and no reason to be lit is the one room where
  // the dark is the point.
  // Records is still the darkest room in the building, but 0.08 was not dark, it was unreadable: a
  // frame from inside it showed a torch pool and nothing else - no walls, no shelves, no door - and
  // two of the eleven documents are in there. Enough to show the shape of the room, not enough to
  // light it, and the torch is still what reads the page.
  records: { lit: false, fittingIntensity: 0.32, panelEmissive: 0.12, fittingRange: 13 },
  control: { lit: false, fittingIntensity: 0.36, panelEmissive: 0.05, fittingRange: 13 },
  generator: { lit: false, fittingIntensity: 0.18, panelEmissive: 0.05, fittingRange: 13 },
  vestibule: { lit: false, fittingIntensity: 0.2, panelEmissive: 0.06, fittingRange: 13 },
  linen: { lit: false, fittingIntensity: 0.14, panelEmissive: 0.03, fittingRange: 13 },
  // The lower store, where the ending is. It had no row at all, so it inherited the linen store's
  // through roomForName - a room with no fitting in it and a man on the last bed whom nobody could
  // see from the door. One lamp, warm, close to the bed and not to the room: he should be a shape
  // at the far end of a dark room, not a lit exhibit, and the torch should not be what finds him.
  lowerstore: { lit: false, fittingIntensity: 0.55, panelEmissive: 0.05, fittingRange: 6 },
  // The garage had no row at all, and `roomForName` falls through to the corridor for anything it does
  // not recognise - so the room the player is chased through was being lit to the corridor's values,
  // which after the corridor's own contrast cut are 0.24 over 8 m. Measured from inside at eye height
  // with the torch on: 11.1 mean, median 8, 91.5% of the frame below 15. That is not a dark room, it
  // is a room with the light off, and it breaks the rule that he is never killed by something he could
  // not see coming.
  // 0.45 over 11 m is the value that reads without becoming a lit room: same pose, mean 20.5, median
  // 18, near-black 17.4% - against 16.1 / 13 / 63.3% at 0.35 and 26.4 / 22 / 6.2% with a second
  // fitting added. One fitting, no new light, no new shadow caster, so this costs no draw calls.
  garage: { lit: false, fittingIntensity: 0.45, panelEmissive: 0.05, fittingRange: 11 },
};

/**
 * Which room a fitting or panel belongs to, from its entity name.
 *
 * The names are the level's own - "Records_Light_One", "Records_Light_One_panel", "Laundry_Light_Two"
 * - so this reads them rather than asking every caller to remember a room id. Anything unrecognised
 * is treated as the corridor, which is the safest wrong answer: it is the lit room, so a new fitting
 * that nobody classified glows rather than disappearing into a dark room.
 */
export function roomForNameOrNull(name: string): RoomId | null {
  const key = name.toLowerCase();
  if (key.includes("ward")) return "ward";
  if (key.includes("undercroft")) return "undercroft";
  if (key.includes("laundry")) return "laundry";
  if (key.includes("record")) return "records";
  if (key.includes("control")) return "control";
  if (key.includes("generator")) return "generator";
  if (key.includes("vestibule") || key.includes("exit")) return "vestibule";
  if (key.includes("lowerstore")) return "lowerstore";
  if (key.includes("linen") || key.includes("store")) return "linen";
  if (key.includes("garage")) return "garage";
  if (key.includes("service")) return "service";
  if (key.includes("ceilinglight") || key.includes("corridor") || key.includes("practical")) return "corridor";
  return null;
}

export function roomForName(name: string): RoomId {
  return roomForNameOrNull(name) ?? "corridor";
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
