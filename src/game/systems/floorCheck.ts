/**
 * One floor check, one tolerance, one sentence.
 *
 * Two rigs ground a body to the floor and both used to carry their own copy of the threshold and
 * their own wording, so a 5 mm pass in one log and a 5 mm pass in another could not be compared
 * without reading both implementations. The measurement stays where it is - each rig knows how to
 * find its own lowest vertex - and only the tolerance and the line it prints are shared.
 *
 * A time window is the wrong shape for a skinned bound: on a software renderer a "2000 ms" window
 * holds one or two frames, and the minimum over two samples is not the minimum over a cycle.
 * Sweep the clip by phase instead - set the layer's current time to i/N of the clip's duration,
 * update the anim once, read the lowest vertex at each - which is deterministic at any frame rate.
 * CompanionRig has the worked example.
 */

/** How far a grounded body may sit from the floor, in metres, before the check calls it a fault. */
export const FLOOR_CHECK_TOLERANCE_M = 0.005;

/** Where a corrected body is aimed: a millimetre above the floor, never exactly onto it. */
export const FLOOR_CHECK_TARGET_ABOVE_M = 0.001;

export interface FloorCheck {
  ok: boolean;
  /** The line to log, warning or info, in the one wording every rig shares. */
  line: string;
}

/**
 * Judge a measured offset and format the line for it.
 *
 * `subject` says what was measured ("lowest skinned vertex", "lowest skinned vertex over 32
 * phases") and `detail` carries whatever the rig wants beside it (the phase, the floor height).
 * Negative deltas are below the floor, positive are above; the tolerance is on the magnitude.
 */
export function floorCheck(label: string, delta: number, subject = "lowest skinned vertex", detail = ""): FloorCheck {
  const ok = Number.isFinite(delta) && Math.abs(delta) <= FLOOR_CHECK_TOLERANCE_M;
  const mm = Number.isFinite(delta) ? (delta * 1000).toFixed(1) : "n/a";
  const tail = detail ? ` (${detail})` : "";
  const head = ok ? `[${label}] floor check:` : `[${label}] floor check FAILED:`;
  return { ok, line: `${head} ${subject} is ${mm} mm off the floor${tail}` };
}
