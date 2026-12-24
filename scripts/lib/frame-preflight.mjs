/**
 * The four things a frame has to be true before it can be a measurement.
 *
 * Every one of these has burned a window in this project, and each one fails the same
 * way: the picture looks like evidence. The follow camera puts itself back on the player
 * after any step, so a hand-placed camera is silently discarded. The player's own body is
 * drawn in third person, so the figure in the frame may be him and not the creature. The
 * chapter card and the HUD re-show themselves after load, so a frame can be a measurement
 * of an overlay - that is how the presence was parked as unusable for two days. And a bone
 * is not a mesh: the rest pose and the drawn pose differ, so a frame can be aimed at
 * nothing at all.
 *
 * This runs before every shot and PRINTS all four lines whether or not a frame follows. It
 * throws instead of shooting when any of them is false, because a frame that cannot say
 * what is in it is worse than no frame.
 */

const OVERLAY_SELECTORS = [
  "#chapter-card",
  "#story-overlay",
  "#voice-line",
  "#hud",
  "#objective",
  "#objective-line",
  "#subtitles",
  "#subtitle",
  "#damage-vignette",
  "#interaction-prompt"
];

/**
 * @param {import("puppeteer-core").Page} page
 * @param {{ targets?: string[], cameraProbe?: [number, number, number] }} options
 *   targets: monster ids whose entity, asset url and drawn box are printed.
 * @returns {Promise<object>} the four lines plus per-target readings.
 */
export async function framePreflight(page, { targets = [], cameraProbe = [0, -60, 0] } = {}) {
  const result = await page.evaluate(async ({ targets, probe, selectors }) => {
    const nf = window.__nightfall;
    const pc = nf.pc;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const lines = [];
    const faults = [];

    // 1. THE FOLLOW CAMERA. Disable it, then prove it stayed disabled: place the camera
    // somewhere no follow camera would ever put it, step the app twice, and require the
    // position to be identical. Setting the flag is not the check; holding the position is.
    nf.followCamera.update = () => {};
    nf.camera.setPosition(probe[0], probe[1], probe[2]);
    nf.step(1 / 60, 2); await wait(20);
    nf.step(1 / 60, 2); await wait(20);
    const held = nf.camera.getPosition();
    const drift = Math.hypot(held.x - probe[0], held.y - probe[1], held.z - probe[2]);
    const followOk = drift < 0.001;
    lines.push(`followCamera: ${followOk ? "disabled, camera held" : "STILL ACTIVE"} at ${held.x.toFixed(2)}, ${held.y.toFixed(2)}, ${held.z.toFixed(2)} (drift ${drift.toFixed(3)} m)`);
    if (!followOk) faults.push("the follow camera moved the camera");

    // 2. THE PLAYER'S OWN BODY. It is drawn, it is third person, and it has been mistaken for a
    // creature in a frame already. nf.playerRig is the procedural RIG, not the body - the body is
    // level.playerBody, which the handle does not expose - so this finds the body by name in the
    // scene and hides it at the entity and at every mesh instance under it.
    const playerRoots = [];
    const collect = (e) => {
      if (/^Player_Model$|^Player_Body$|^player$/i.test(e.name)) playerRoots.push(e);
      for (const c of e.children) collect(c);
    };
    collect(nf.app.root);
    if (typeof nf.playerRig?.setOpacity === "function") { try { nf.playerRig.setOpacity(0); } catch (e) {} }
    for (const root of playerRoots) {
      root.enabled = false;
      const walk = (e) => {
        if (e.render?.meshInstances) for (const mi of e.render.meshInstances) mi.visible = false;
        for (const c of e.children) walk(c);
      };
      walk(root);
    }
    let playerVisible = 0;
    let playerNodes = 0;
    for (const root of playerRoots) {
      const walk = (e) => {
        if (e.render?.meshInstances) for (const mi of e.render.meshInstances) {
          playerNodes += 1;
          const opacity = mi.material?.opacity ?? 1;
          if (mi.visible && opacity > 0.001) playerVisible += 1;
        }
        for (const c of e.children) walk(c);
      };
      walk(root);
    }
    const playerOk = playerRoots.length > 0 && playerVisible === 0;
    lines.push(`playerRig: ${playerRoots.length} body entit${playerRoots.length === 1 ? "y" : "ies"} (${playerRoots.map((e) => e.name).join(", ") || "none found"}), ${playerNodes} mesh instances, ${playerVisible} still visible after hide`);
    if (!playerOk) faults.push(playerRoots.length ? "the player's body is still in frame" : "no player body entity found to hide");

    // 3. THE OVERLAYS. Hidden, then read back: display none or visibility hidden on every
    // one that exists. A stylesheet that re-shows them is the fault this catches.
    let hidden = 0;
    const shown = [];
    for (const selector of selectors) {
      for (const el of document.querySelectorAll(selector)) {
        el.style.setProperty("display", "none", "important");
        el.style.setProperty("visibility", "hidden", "important");
      }
    }
    for (const selector of selectors) {
      for (const el of document.querySelectorAll(selector)) {
        const style = getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden") hidden += 1;
        else shown.push(selector);
      }
    }
    const overlayOk = shown.length === 0;
    lines.push(`overlays: ${hidden} hidden${shown.length ? `, STILL SHOWING ${shown.join(", ")}` : ""}`);
    if (!overlayOk) faults.push(`overlays still in frame: ${shown.join(", ")}`);

    // 4. WHAT THE FRAME IS OF. The entity's asset url next to its drawn box. A bone is not a
    // mesh and a name is not a file: this is the line that says which creature a frame shows.
    const readings = [];
    for (const id of targets) {
      const definition = nf.monsters.models.definitions.find((d) => d.id === id);
      const entry = nf.monsters.models.loaded.get(id);
      if (!definition) { readings.push({ id, error: "no definition" }); continue; }
      if (!entry) { readings.push({ id, url: definition.modelUrl, error: "not loaded" }); continue; }
      const model = entry.model;
      const instances = [];
      const walk = (e) => {
        if (e.render?.meshInstances) for (const mi of e.render.meshInstances) instances.push(mi);
        for (const c of e.children) walk(c);
      };
      walk(model);
      const mn = new pc.Vec3(Infinity, Infinity, Infinity);
      const mx = new pc.Vec3(-Infinity, -Infinity, -Infinity);
      for (const mi of instances) {
        const box = mi.aabb;
        if (!box) continue;
        const m = mi.node.getWorldTransform();
        for (let i = 0; i < 8; i += 1) {
          const v = new pc.Vec3(
            i & 1 ? box.halfExtents.x : -box.halfExtents.x,
            i & 2 ? box.halfExtents.y : -box.halfExtents.y,
            i & 4 ? box.halfExtents.z : -box.halfExtents.z
          );
          m.transformPoint(v, v);
          mn.x = Math.min(mn.x, v.x); mn.y = Math.min(mn.y, v.y); mn.z = Math.min(mn.z, v.z);
          mx.x = Math.max(mx.x, v.x); mx.y = Math.max(mx.y, v.y); mx.z = Math.max(mx.z, v.z);
        }
      }
      const empty = !Number.isFinite(mn.x) || mx.x - mn.x < 0.001;
      readings.push({
        id,
        url: definition.modelUrl,
        entity: model.name,
        enabled: model.enabled,
        meshInstances: instances.length,
        box: empty ? null : {
          centre: [+((mn.x + mx.x) / 2).toFixed(2), +((mn.y + mx.y) / 2).toFixed(2), +((mn.z + mx.z) / 2).toFixed(2)],
          size: [+(mx.x - mn.x).toFixed(2), +(mx.y - mn.y).toFixed(2), +(mx.z - mn.z).toFixed(2)]
        }
      });
    }
    for (const r of readings) {
      lines.push(`target ${r.id}: url ${r.url ?? "?"} entity ${r.entity ?? "?"} enabled ${r.enabled} instances ${r.meshInstances} box ${r.box ? `${r.box.size.join(" x ")} at ${r.box.centre.join(", ")}` : "EMPTY"}`);
      if (r.box === null) faults.push(`${r.id}: drawn box is empty`);
    }

    return { lines, faults, readings };
  }, { targets, probe: cameraProbe, selectors: OVERLAY_SELECTORS });

  for (const line of result.lines) console.log(`[preflight] ${line}`);
  if (result.faults.length) {
    throw new Error(`frame preflight refused the shot: ${result.faults.join("; ")}`);
  }
  return result;
}
