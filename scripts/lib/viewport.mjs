/**
 * The harness capture size: the size the game actually renders at on his phone.
 *
 * The game does not render at device resolution. Game.ts:126 sets
 * pc.RESOLUTION_AUTO, which sizes the canvas backing store to the CSS size of the
 * canvas times PlayCanvas's maxPixelRatio, and that defaults to 1 (engine:
 * `Math.min(1, window.devicePixelRatio)`). Nothing in src raises it. So one canvas
 * pixel per CSS pixel, and RenderQuality's renderScale (1.0 / 0.9 / 0.8 by tier,
 * RenderQuality.ts:377) scales the scene target again below that.
 *
 * His panel is 1080x2400 at about DPR 2.75, so in landscape the CSS viewport is
 * 2400/2.75 x 1080/2.75 = 873x393, and the canvas is that size. A phone on the
 * balanced tier draws the scene at 0.9 of it, about 785x354, upscaled to 2400x1080.
 *
 * 480x270 was never a decision: it was the first number typed into a probe script and
 * then copied into 43 of them. Every frame judged at 480x270 was judged at 62% of the
 * width he sees. Shoot at this size instead.
 *
 * Not exact: a real phone loses a few rows to the status bar and the gesture inset
 * (index.html sets viewport-fit=cover), so the live canvas is a little shorter than 393.
 */
export const CAPTURE_VIEWPORT = { width: 873, height: 393 };

/**
 * The gates' size, which is deliberately NOT the capture size.
 *
 * check:placement and check:props ask whether a box touches a ceiling or a wall. Neither question
 * is judged by eye, so neither needs the phone's pixel count - and at 873x393 they stopped fitting
 * one command, which is worse than useless in a gate: a gate that only just fits its budget fails
 * intermittently the next time anything gets slower. Geometry gates stay at the old size and stay
 * fast. Anything a person looks at uses CAPTURE_VIEWPORT.
 */
export const GATE_VIEWPORT = { width: 480, height: 270 };
