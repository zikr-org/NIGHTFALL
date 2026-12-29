/**
 * Objects allowed to carry a glow material as a visible surface, and why.
 *
 * glow() means "this is the part that lights up", not "this is the part you can see". An unlit
 * emissive ignores distance and lighting, so a large enough one is a beacon: the corridor AED's
 * whole face was 0.088 m2 of unlit green and read from inside a ward across the corridor.
 *
 * The glow-area check in Game.ts reports any object whose glow-like material covers more than
 * 0.01 m2 of face. A genuinely lit surface is listed here WITH ITS REASON, because the person who
 * reads a [glow] warning needs to know why an object is allowed before they can disagree with the
 * threshold. The reasons are developer data, which is why this table lives here rather than in the
 * game shell: it is not player-facing copy and it does not belong in the chrome the string gate
 * scans for Arabic.
 */
export const GLOW_AREA_LIMIT = 0.01;

export const GLOW_ALLOWED: Record<string, string> = {
  Luminaire_Diffuser: "a diffuser is a lit surface by definition, and it is in a housing",
  Ceiling_Panel: "the greybox ceiling panel is a light fitting",
  Ceiling_Panel_Hanging: "a hanging light fitting",
  ExitVestibule_ExitSign: "an exit sign is a lit panel and has to be readable across a room",
  ServicePassage_Light_hot: "the hot core of a fitting",
  Nurse_Monitor_screen: "a monitor face, 0.62 x 0.43 m, is a lit surface",
  Desk_Monitor_Screen: "a monitor face",
  Ward_Monitor_Screen: "a monitor face",
  // 3.06 m2 of unlit pale blue over the garage: a deliberate gap of sky between the shutter and
  // the wall, not a prop using glow to be visible. Listed here rather than in a comment
  // somewhere else, because the next person to read the warning needs the reason with it.
  Garage_SkyGap: "a gap of sky, deliberately unlit, not a prop"
};
