export const GAME_CONFIG = {
  clearColor: [0.018, 0.025, 0.035] as [number, number, number],
  playerSpeed: 3.2,
  sprintMultiplier: 1.65,
  playerRadius: 0.4,
  playerHeight: 1.8,
  cameraDistance: 4.4,
  cameraHeight: 2.2,
  cameraMinDistance: 0.35,
  cameraSensitivity: 0.0022,
  /** Orbit angles follow input at this rate; high enough to feel direct, low enough to de-jitter touch drag. */
  cameraLookRate: 30,
  /** How quickly the camera's look point catches up with the player. */
  cameraFollowRate: 14,
  /** How quickly the boom returns to full length once geometry clears. */
  cameraReturnRate: 3.5,
  /** Height above the player's origin that the camera looks at. */
  cameraPivotHeight: 0.8,
  /** Extra boom length at a full run. */
  cameraSprintDistance: 0.35,
  /** Extra field of view at a full run, in degrees. */
  cameraSprintFov: 4,
  /** Near-plane plus camera-radius clearance kept between the boom and a wall. */
  cameraCollisionPadding: 0.35,
  /**
   * How far above and below the boom the occlusion test also samples, in metres. A single
   * ray passes cleanly through a doorway and parks the camera in the next room, where the
   * wall around the opening fills the frame; sampling the camera's own height catches it.
   */
  cameraOcclusionFanHeight: 0.9,
  /** Boom length below which the camera slides over the player's shoulder instead of into it. */
  cameraShoulderBoom: 1.2,
  /** Boom length at which the player rig starts to fade out, and where it is gone. */
  cameraRigFadeStart: 0.85,
  cameraRigFadeEnd: 0.45,
  /** Shoulder offset applied when the boom is fully collapsed, in metres. */
  cameraShoulderRight: 0.35,
  cameraShoulderUp: 0.15,
  cameraFov: 68,
  fogStart: 8,
  fogEnd: 42,
  adaptiveQuality: {
    pixelRatioCap: 1.5,
    shadowsOnDesktop: true,
    shadowsOnMobile: false
  }
} as const;
