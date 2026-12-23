/**
 * Yassin, the survivor behind the lower-store door.
 *
 * He is authored as one GLB: a seated man on the same 52-joint patient skeleton the creatures
 * use, so his bone names are the ones the rest of the game already resolves.
 *
 * He has two clips and both are loops or one-shots of the seated pose; there is no standing rig
 * for him and there is no walk. He does not get up.
 */

export const YASSIN_MODEL_URL: string | null = "/models/nf_yassin.glb";

/** Breathing while he waits. Loops. */
export const YASSIN_IDLE_CLIP = "Yassin_Idle_Seated_Loop";

/** Head lifts and turns toward the door, then holds. Plays once. */
export const YASSIN_LOOK_UP_CLIP = "Yassin_Look_Up";

/**
 * Heights in metres, measured on nf_yassin.glb (md5 f6de09d2) at frame 1 of both clips, which
 * agree to the millimetre.
 *
 * He is authored SITTING ON SOMETHING, not on the floor. His soles are at 0.000 in his own
 * space, so his origin belongs on the floor plane, and the underside of his seat is 0.414 above
 * it, so his weight belongs on whatever is beneath him. Drop him on the floor with no lift and
 * he hangs 0.414 m in the air; centre him on a mattress and his legs pass through it.
 *
 * 0.414 is the underside of the BUTTOCKS, which is what rests on a seat. An earlier 0.368 was
 * the lowest point of the sloping underside out over his knees, and using it left him hovering
 * 4.6 cm above the mattress - a gap his own body hid from every render that was taken of him.
 *
 * Placement uses YASSIN_SEAT_HEIGHT, through yassinSeatY(). The other two are for framing,
 * occlusion and any future camera work - neither of them is a placement offset.
 */
export const YASSIN_SEAT_HEIGHT = 0.414;
export const YASSIN_TOP_OF_HAIR = 1.253;
export const YASSIN_HEAD_ABOVE_SEAT = 0.885;

/**
 * The entity y that seats him on a surface whose top is `surfaceY` above the floor.
 *
 * The lower store's beds are addBed with a mattress top of 0.64, so yassinSeatY(0.64) = 0.226,
 * which leaves his feet hanging 0.226 above the floor - correct for a bed that height.
 *
 * The mattress EDGE goes under his hips, not the middle: the 0.229 m of him that reaches past
 * the edge is the underside of his thighs, lying along his facing direction, and they slope down
 * past the edge and hang clear. He faces the same way the creatures face, so a yaw that turns a
 * creature toward the player turns him toward the player.
 */
export function yassinSeatY(surfaceY: number): number {
  return surfaceY - YASSIN_SEAT_HEIGHT;
}

/** The clips the file must carry. A missing one is reported, never substituted. */
export const YASSIN_CLIPS = [YASSIN_IDLE_CLIP, YASSIN_LOOK_UP_CLIP] as const;
