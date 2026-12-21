/**
 * True in a development build or when the page is opened with ?debug.
 *
 * Used for readouts and aids that exist to tune the game, not to be read by a player: the
 * frame-time line in the status drawer and the English gloss under Lilian's Arabic lines.
 */
export const DEBUG_READOUTS =
  import.meta.env.DEV ||
  import.meta.env.MODE === "harness" ||
  new URLSearchParams(window.location.search).has("debug");
