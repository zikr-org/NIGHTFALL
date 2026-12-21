# Sprint 16 — Procedural Character Pass

## Goal

Replace the original player and Stalker capsules with original low-poly procedural humanoid assemblies without adding an external model asset or changing the core gameplay systems.

## Delivered in Sprint 16

- CharacterRigSystem builds the player and Stalker from PlayCanvas primitives and shared runtime materials.
- Arms, legs and head move procedurally from player input and Stalker state.
- Local forward axis (-Z), footwear direction and foot clearance were corrected.
- Shoulder sockets, wrist cuffs and overlapping hands improve the arm attachment read.
- Stalker eyes are state-driven and appear only during chase.
- Reduced Motion stops procedural limb/head motion without hiding an active Stalker.
- Static content checks guard character orientation, footwear clearance and Reduced Motion behavior.

## Deliberate scope boundaries

Sprint 16 did not deliver realistic final character art, motion capture, a player skeletal GLB, a full authored state graph, or the four expansion enemies as finished gameplay encounters.

## Subsequent integration candidate — separate from Sprint 16

The later integration/playable candidate adds a generated GLB pipeline for six creatures, named animation clips, a model fallback system, five roaming-creature prototypes, a touch controller, hospital dressing/lighting, Arabic HUD and the automatic survivor voice prototype. These additions are not part of the historical Sprint 16 acceptance criteria and are not production-approved until the current integration PR passes CI and manual QA.

## Required validation

- Verify body-part attachment and floor contact at idle/walk/run.
- Inspect the Stalker GLB/fallback and eye-state cue under flashlight and low light.
- Confirm Reduced Motion behavior for the player and loaded creature clips.
- Test collision, camera clearance and performance on desktop and touch hardware.
