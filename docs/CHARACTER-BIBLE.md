# NIGHTFALL — Character Bible

## Continuity rules

The story takes place in an evacuated hospital after an unexplained night incident. The truth is revealed through records, notes, environmental evidence and encounter behavior. The origin of THE STALKER is deliberately unresolved.

Distinguish **implemented appearance/behavior** from **approved narrative canon**. A model in the repository does not automatically make its biography or chapter role canon.

## The Survivor — player character

- **Runtime status:** playable third-person character.
- **Current appearance:** original low-poly PlayCanvas primitives assembled at runtime by CharacterRigSystem. Dark outerwear, muted shirt, belt and practical footwear.
- **Current animation:** procedural limb swing and subtle head motion driven by movement/run state.
- **Not yet delivered:** realistic final GLB, authored skeletal rig, motion capture, crouch/crawl/interaction/death clips.
- **Story:** unnamed, with no confirmed past or reason for being in the hospital. Preserve player projection until a deliberate narrative decision is made.
- **Voice:** Egyptian Arabic internal monologue and fear-driven muttering prototype. Browser speech synthesis is temporary; it is not a recorded actor performance.

## THE STALKER — primary antagonist

- **Runtime status:** active primary enemy in the current level.
- **Appearance:** generated GLB loaded onto the AI-owned Stalker entity; if loading fails, a primitive fallback remains visible.
- **Animation:** named clips are selected from the generated model; eye cues are separate geometry enabled during hunt/scare.
- **AI:** dormant → patrol → investigate/chase → search → stunned. Its attack has a wind-up and rechecks line of sight at impact.
- **Counterplay:** break line of sight, hide, or use a defensive flash when in range and visible.
- **Limits:** direct steering and AABB collision; no full navmesh or authored cinematic animation. Its origin remains unknown.

## The roaming creature roster

The integration candidate includes five additional GLB-backed creatures managed by MonsterDirector. They share an initial zone-leashed encounter loop; this is a playable prototype, not five fully bespoke advanced AI systems.

### THE CRAWLER
- **Silhouette:** low, arm-led crawl with a dragging body.
- **Signature:** nails on tile followed by a body drag.
- **Planned counterplay:** light management, height awareness and narrow service routes.
- **Status:** GLB/model data and the shared bounded encounter loop exist. The Crawler now recoils only when directly illuminated by the player's flashlight cone with clear line of sight. A dedicated laundry encounter, crawl-space route and full behavior are not yet implemented.

### THE PRESENCE
- **Silhouette:** upright gliding figure; intentionally little or no footfall.
- **Signature:** close-frequency tones that beat against one another.
- **Planned role:** atmospheric threat and spatial uncertainty, rather than another ordinary chase enemy.
- **Status:** model/data and procedural voice exist. Periodic footstep transients are suppressed so its identity is the continuous spatial drone and rising tonal cue. Narrative role and final use remain unapproved.

### THE NURSE
- **Silhouette:** upright clinical uniform, rigid posture and interrupted step rhythm.
- **Signature:** paired heel clicks separated by unnaturally long silence.
- **Planned counterplay:** listen, avoid careless running, and use distractions.
- **Status:** GLB/model data and a running/flashlight-stimulus investigation rule exist: running/flashlight stimulus stores a last-known position, reacquires by line of sight and has a hard five-second timeout, including blocked paths. Final distraction design, route pacing, voice timing and encounter balance remain future work.

### THE PATIENT
- **Silhouette:** hunched gait and uneven movement.
- **Signature:** dragging foot and a falling-pitch groan.
- **Planned counterplay:** verify the route and do not approach every apparently helpless figure.
- **Status:** model/data and a gaze-deception prototype exist. It freezes while inside the player's camera view cone with clear line of sight, cancels notice while watched and advances outside view. This is not eye tracking and still needs balancing. The patient-note author is not confirmed to be this creature.

### THE WARDEN
- **Silhouette:** broad, upright, heavy movement.
- **Signature:** low thud, chain drag and distorted horn-like tone.
- **Planned counterplay:** environmental puzzle and multi-phase escape, not shooting.
- **Status:** model/data and an initial telegraphed charge/recovery prototype exist. It warns for 1.5 seconds, charges the last-known player position, then opens a 1.35-second recovery window. The full environmental boss route and final encounter balance are not implemented.

## Human staff and NPCs

Doctors, nurses, security staff and missing patients currently appear only through environmental documentation and proposed story roles. There is no approved interactive human NPC roster yet. Add NPC models only after their story purpose, scene, animation and interaction requirements are approved.

## Visual continuity

- Keep the player and every enemy in the same material/lighting language.
- Distinguish creatures at gameplay distances and in flashlight falloff, not only in bright editor lighting.
- Eyes/emissive cues should be state-driven, not permanently illuminated.
- Keep the primitive fallback until the target model loads successfully.
- Do not call the current generated models realistic AAA assets or final art.