/**
 * True in a development build or when the page is opened with ?debug.
 *
 * Used for readouts and aids that exist to tune the game, not to be read by a player: the
 * frame-time line in the status drawer, and whatever the next one turns out to be.
 *
 * It is deliberately NOT true in a harness build. It was, and that was the bug: the APK is built
 * from a harness build, so every debug aid we added in order to measure the game was an aid we
 * handed to the player. Tonight that was an English subtitle under Lilian's Arabic line, in a frame
 * that was about to ship. A harness build now behaves like the build it is - readouts only when the
 * page is opened with ?debug, which a phone cannot do by accident.
 */
export const DEBUG_READOUTS =
  import.meta.env.DEV ||
  new URLSearchParams(window.location.search).has("debug");
