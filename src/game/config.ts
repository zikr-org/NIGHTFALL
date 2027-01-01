import { WALK_SPEED } from "./systems/MovementModel";

export const GAME_CONFIG = {
  /** NOT the live value - MovementModel.walkSpeed drives the controller. Kept in step so nobody tunes this one. */
  playerSpeed: WALK_SPEED,
  /** Kept in step with MovementModel, which derives it from the run clip. */
  sprintMultiplier: 1.94,
  playerRadius: 0.4,
  /**
   * The body's standing height, in metres.
   *
   * This is the fallback for the procedural body. Once an imported body loads, PlayerRig measures
   * the crown off the driven skeleton and overwrites this, because the design height and the body
   * are two different numbers: the mesh is authored at 1.800 m and the retargeted clips carry 0.9124
   * of the spine, so the body stands 1.691 m. Every consumer here - the collision capsule, the
   * camera pivot, the companion's floor reference, the wayfinding tape - wants the body, not the
   * design, so they all follow the one write and the measurement is printed at load.
   */
  playerHeight: 1.8,
  cameraDistance: 3.6,
  /**
   * Metres the camera rides above the pivot, before the orbit's own pitch.
   *
   * At 2.2 the camera sat 2.669 m above the floor and looked down at him from there, which reads as
   * watching the character from a shelf. 1.43 puts it at 1.90 m above the floor - eye height for a
   * standing adult, which is where a third-person camera behind a person belongs.
   */
  cameraHeight: 1.43,
  /**
   * Clearance the camera itself keeps from a collider, in metres. The boom shortens until its
   * endpoint is this far clear of every wall instead of stopping at a fixed minimum distance,
   * which is what used to leave the camera sitting inside doorway walls.
   */
  cameraBodyClearance: 0.12,
  /**
   * The shortest boom that still frames a whole person.
   *
   * A boom that shortens to keep out of a wall will happily end up a metre from the player's back
   * and above his head, and from there a 1.76 m body reads as a squat figure with no legs - which is
   * exactly what the ward frames showed. So the camera is allowed to work for its distance before
   * it accepts a shorter one: below this length it searches the room, and only takes a shorter boom
   * when the room genuinely has nothing better.
   */
  cameraMinBoom: 2.4,
  /** Vertical squash tried when the boom is short: the camera comes down to eye level instead of pressing in above him. */
  cameraFlattenSteps: [1, 0.6, 0.3] as number[],
  /** Sideways swings, in radians, tried when the boom is short, so a small room's length can be used. */
  cameraRoomYawSteps: [0, 0.45, -0.45, 0.9, -0.9] as number[],
  /** How fast the camera commits to a different angle or height when the room forces one. */
  cameraRoomSearchRate: 6,
  /**
   * Vertical orbit limits, in radians of camera elevation above the pivot.
   *
   * Positive is the camera above him looking down; negative is the camera dropped behind him
   * looking up. The floor is the hard limit: camera y = player (0.9) + pivot (0.8) +
   * (cameraHeight - pivot) + sin(pitch) * distance, which at cameraHeight 1.43 and distance 3.6 is
   * 2.33 + sin(pitch) * 3.6, so -0.16 puts it at 1.76 m - still above the floor and above his own
   * head, and no longer 24 degrees of ceiling. -0.42 was a ceiling view; the aim lift below is what
   * turned it into one.
   */
  cameraPitchMin: -0.16,
  cameraPitchMax: 0.35,
  /** The pitch the camera rests at, and the point above which looking up starts to lift the aim. */
  cameraPitchRest: -0.12,
  /**
   * Metres the aim point rises at full upward pitch.
   *
   * The camera's view angle is set by the boom's vertical offset, and that offset is already
   * 1.4 m of camera height before the orbit starts, so an orbit camera runs out of upward travel
   * when the boom reaches the floor - about 17 degrees up against 35 down. Lifting the aim point
   * buys the angle back without moving the camera or changing the framing at rest, where the lift
   * is zero.
   */
  cameraLookUpAim: 0.9,
  cameraSensitivity: 0.0022,
  /** Orbit angles follow input at this rate; high enough to feel direct, low enough to de-jitter touch drag. */
  cameraLookRate: 30,
  /** How quickly the camera's look point catches up with the player. */
  cameraFollowRate: 14,
  /**
   * Metres of separation beyond which the camera snaps instead of gliding.
   *
   * The glide is for walking. A body that is MOVED - a checkpoint restore, entering or leaving a
   * hiding spot, the control switch to Lilian - is not walked, and gliding after it puts the camera
   * on the wrong side of a wall for as long as it takes to catch up. Measured with
   * scripts/camera-recovery-sim.mts: 41 frames of a wall between the camera and the body on a 4 m
   * restore behind a wall, 0.68 s of black screen. Two metres is well above anything a walk
   * produces (the steady-state lag at 1.45 m/s and 14 per second is 0.10 m) and well below a room.
   */
  cameraSnapDistance: 2,
  /**
   * Seconds without a look input before the pitch eases back to its rest angle, and how fast it
   * goes. Nobody should be able to leave the camera pointed at the ceiling with no way back.
   */
  cameraRecentreDelay: 2.5,
  cameraRecentreRate: 1.2,
  /** How much faster the recentre runs while he is walking, so the view is level by the next corner. */
  cameraRecentreMoveBoost: 3,
  /** How quickly the boom returns to full length once geometry clears. */
  cameraReturnRate: 8,
  /**
   * How quickly the boom shortens when geometry intrudes, in blend units per second. Fast enough
   * that it is out of the way, slow enough that a doorway collapse reads as ducking rather than a
   * cut: 95 percent of the move lands in about a fifth of a second. The rig fade blends at the
   * same rate so the body does not vanish before the camera arrives.
   */
  cameraCollapseRate: 16,
  /**
   * When the eased collapse is blocked - every position between the old and new boom is inside a
   * wall - the camera takes the collision answer whole and the view cuts. These three fade the rig
   * out on exactly that frame and back in as the boom settles, so the cut does not land with the
   * player's back filling the screen. Ordinary play never reaches them: the 0.85 m threshold above
   * still handles every close camera that geometry did not force.
   */
  cameraClampFadeRate: 25,
  cameraClampFadeHold: 0.45,
  cameraClampRecoverRate: 5,
  /**
   * How much room beyond the rig-fade threshold a blocked cut may still fade the rig out in.
   *
   * A cut that leaves the camera this close to the fade threshold is a cut that fills the frame
   * with the body, so the body goes. A cut that leaves the camera further back than this does not
   * hide him: at 1.3 m he is a whole person on screen, and making him invisible there is a worse
   * fault than the cut itself. Measured before this existed: rigOpacity 0.010 at a 1.34 m boom.
   */
  cameraClampFadeSlack: 0.1,
  /** Height above the player's origin that the camera looks at. */
  cameraPivotHeight: 0.8,
  /**
   * How far the pivot rises when geometry has collapsed the boom to nothing, in metres.
   *
   * At a zero boom the camera sits exactly on the pivot, so the pivot is the camera: 0.8 m is
   * chest height and inside the body. 0.85 takes it to 1.65 m, eye level, where the head is
   * behind the lens instead of in front of it.
   */
  cameraShortBoomLift: 0.85,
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
  /**
   * Boom length below which the camera slides over the shoulder instead of into the body. It
   * starts while the boom is still longer than a person is tall, so the camera looks past the
   * body in doorways and vestibules and the body stays on screen.
   */
  cameraShoulderBoom: 1.5,
  /** Boom length at which the shoulder slide is at full strength; below it the full offset holds,
   * so a body at 1.0 m is already well out of the middle of the frame. */
  cameraShoulderFullBoom: 1.0,
  /** Boom length at which the player rig starts to fade out, and where it is gone. */
  cameraRigFadeStart: 0.85,
  cameraRigFadeEnd: 0.45,
  /** Shoulder offset applied when the boom is fully collapsed, in metres. */
  cameraShoulderRight: 0.6,
  /**
   * Shoulder rise at full collapse. Raised from 0.22: at a 1.07 m boom a head-height camera puts
   * the player's skull in the middle of the frame and hides the doorway ahead, so the camera looks
   * over the skull instead. Costs a strip of ceiling at the top of the frame, which is the trade.
   */
  cameraShoulderUp: 0.55,
  cameraFov: 58,
  fogStart: 8,
  fogEnd: 42
};
// Deliberately NOT `as const`. playerHeight is the one field written after load, from the body the
// game actually has rather than the height the design intended; see PlayerRig.reportStandingHeight.
