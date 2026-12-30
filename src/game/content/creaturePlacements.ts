/**
 * Where a beat puts a creature.
 *
 * A coordinate written inside a beat body cannot be checked by anything: the placement guard reads
 * the roster, and a body the beat moves at runtime is invisible to it. That is how a crawler ended
 * up inside the washing machines - a dead ending nobody could see until somebody played it.
 *
 * So every scripted placement is a name here, and the beat references the name. The guard imports
 * this file, tests each entry against the live collision list at the director's own numbers, and
 * prints the nearest free cell and its distance when one is blocked. Nothing about the behaviour
 * changes; the placement simply becomes checkable.
 *
 * Add an entry whenever a beat says "put this creature here". If a placement is derived from level
 * geometry rather than being a fixed point - the patient held at a door is measured off the door's
 * hinge - export the offset and a resolver, so the guard can call the same function the beat does
 * rather than re-deriving it.
 */

export interface ScriptedPlacement {
  /** Monster id, as the roster spells it. */
  id: string;
  /** What the placement is for, in the words a person would use looking at the room. */
  label: string;
  /** Where the beat puts the body, in world X/Z. Y comes from the floor of the room it is in. */
  x: number;
  z: number;
}

/**
 * Chapter 4: the crawler comes down the laundry chute and is on its feet under it. The chute mouth
 * is the one point in the room with the drag mark leading away from it, and the body has to be
 * inside the chute's own footprint or the arrival reads as a creature standing in a corner.
 */
export const CRAWLER_CHUTE_SPAWN = { x: -10.6, z: -27.5 } as const;

/**
 * The patient, held at the ward door while it is shut. The body is not at a fixed point: it is
 * placed relative to the door's hinge, because a body clamped in X alone stood 0.9 m north of the
 * opening and walked into a wall panel when the door opened.
 */
export const PATIENT_WARD_DOOR_HOLD = { offsetX: -0.6, offsetZ: 0.9 } as const;

/** The point the ward-door hold puts the body at, given the door's hinge. */
export function resolvePatientWardDoorHold(hinge: { x: number; z: number }): { x: number; z: number } {
  return { x: hinge.x + PATIENT_WARD_DOOR_HOLD.offsetX, z: hinge.z + PATIENT_WARD_DOOR_HOLD.offsetZ };
}

/**
 * Every scripted placement in the game, in one list, for the guard to walk. A derived placement
 * carries no fixed point, so it is listed with `derived: true` and the guard resolves it through
 * the same helper the beat uses.
 */
export const SCRIPTED_CREATURE_PLACEMENTS: (ScriptedPlacement & { derived?: boolean })[] = [
  { id: "crawler", label: "laundry chute mouth", x: CRAWLER_CHUTE_SPAWN.x, z: CRAWLER_CHUTE_SPAWN.z },
  { id: "patient", label: "ward door, held while shut", x: 0, z: 0, derived: true }
];
