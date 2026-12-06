// Drop tower — 3D scene. A ride with no track: everything is built around the tower's axis and
// moved straight from the model (`sim.height`, `sim.catchHeight`, `sim.latchOpen`,
// `sim.bufferHeight`, `sim.brakeLevel`, `sim.gFelt`). Nothing here integrates motion.
//
// Heights are true to the model; the hardware is drawn about a third fatter than life so the
// gondola, fins and magnets still read when the whole 60 m tower is in frame.

import {
  THREE,
  boxGeo,
  createGlowMaterial,
  createRideStage,
  cylGeo,
  gColor,
  glowRing,
  group,
  mergedSolid,
  plinth,
  rideController,
  vectorArrow,
} from "../../src/studio/engine/index.mjs";
import { atAngle, polar, radialFins, ringGeo, ringGondola, towerShaft } from "../../src/studio/engine/tower.mjs";
import { CONTROLS, SEATS } from "./model.mjs";

const DEG = Math.PI / 180;
const SPAN = 140; // metres visible top to bottom at zoom 1
const AZ = 30; // every camera preset looks from this azimuth …
const RIGHT = -AZ * DEG; // … so these are the tower's right edge, left edge and front as seen
const LEFT = Math.PI - AZ * DEG;
const FRONT = Math.PI / 2 - AZ * DEG;
const QUARTERS = [0, 1, 2, 3].map((i) => (i * Math.PI) / 2);

const BASE_Y = 2; // deck underside when the gondola is parked (model height 0)
const PODIUM_H = 2.2; // loading platform; the gondola parks in its well
const SHAFT_R = 2;
const FIN_R = 3; // outer edge of the brake fins
const DECK_IN = 3.3;
const DECK_OUT = 4.2;
const MAG_HANG = 1.5; // magnet packs hang this far below the deck
const CATCH_CAR_H = 1;
const CABLE_R = 3.2;
const BUFFER_R = 3.75;
const BUFFER_SEAT = BASE_Y - 0.2; // top of the buffer housings
const CROWN_H = 6.9;
const G_ARROW_M = 2; // metres of arrow per g
const HOOK_OPEN = 34 * DEG;

/** A point `right` metres to the camera's right of the tower axis, at height `y`. */
const beside = (right, y) => [Math.cos(AZ * DEG) * right, y, -Math.sin(AZ * DEG) * right];

/**
 * Camera preset that fits world heights [bottom, top] into the clear band between the top bar and
 * the caption, with the tower axis `shift` (a fraction of the window height) left of centre.
 */
function fit(bottom, top, { shift = 0.07, elevationDeg = 12, maxZoom = 8, fill = 0.66, lift = 0.07 } = {}) {
  const c = Math.cos(elevationDeg * DEG);
  const zoom = Math.min(maxZoom, (fill * SPAN) / ((top - bottom) * c)); // the band is `fill` of the window height …
  const mid = (top + bottom) / 2 - (lift * SPAN) / (zoom * c); // … and sits `lift` of it above the middle
  return { target: beside((shift * SPAN) / zoom, mid), azimuthDeg: AZ, elevationDeg, zoom };
}

export function mount(canvas, ctx) {
  const first = ctx.simModel(ctx.params, ctx.variant, 0);
  const maxRelease = CONTROLS.find((c) => c.id === "releaseHeight").max;
  const maxBrake = CONTROLS.find((c) => c.id === "brakeHeight").max;

  const gondola = ringGondola({ seats: SEATS, deckInner: DECK_IN, deckOuter: DECK_OUT, scale: 1.25, seatAngle: RIGHT, pinAngle: RIGHT + 45 * DEG });
  const CATCH_OFFSET = gondola.topY + 0.75; // catch car underside above the deck underside when latched
  const HEAD_CLEAR = CATCH_OFFSET + CATCH_CAR_H + 1.8; // tower head above the deck at release height

  let layoutKey = null;
  let riders = -1;
  let headY = BASE_Y + first.releaseHeight + HEAD_CLEAR;
  let finTop = BASE_Y + first.brakeHeight;

  const presetsFor = (release, brake) => {
    const top = BASE_Y + release;
    const head = (h) => BASE_Y + h + HEAD_CLEAR + CROWN_H + 0.6;
    return {
      hero: fit(-7.6, head(release)), // the whole tower as it stands now
      // Room for the tallest tower the slider allows, and for the Tune panel, which pushes the caption up.
      tune: fit(-7.6, head(maxRelease), { fill: 0.61, lift: 0.1 }),
      chase: { target: beside(2.2, 3), azimuthDeg: AZ, elevationDeg: 12, zoom: 3.7, follow: true },
      top: fit(top - 3.4, head(release) - 0.4, { shift: 0.05 }),
      brakes: fit(-5.5, BASE_Y + brake + gondola.topY + 5 * G_ARROW_M, { shift: 0.09 }),
      // Low and close, so the buffer rods show between the platform and the gondola.
      catch: fit(-0.8, BASE_Y + 11.5, { shift: 0.05, elevationDeg: 5 }),
    };
  };

  const stage = createRideStage(canvas, {
    theme: ctx.theme,
    span: SPAN,
    frameWidth: 64,
    radius: 50,
    center: [0, 34, 0],
    cameraPresets: presetsFor(first.releaseHeight, first.brakeHeight),
    initialCamera: "hero",
  });

  // ---- Ground: plinth, and the loading platform with the well the gondola parks in ----
  stage.registerPart("base", plinth({ size: [38, 38], corner: 10, thickness: 2.4 }));
  stage.registerPart("station", mergedSolid([ringGeo(gondola.outerRadius + 0.35, 9.4, 0, PODIUM_H, 64)], "clayLight"));

  // ---- Tower: shaft and guide rails, then the head with the winch house and cable sheaves ----
  const shaft = towerShaft({ radius: SHAFT_R, maxHeight: BASE_Y + maxRelease + HEAD_CLEAR });
  stage.registerPart("tower", shaft.group, { anchor: () => beside(-SHAFT_R, headY * 0.62) });

  const cableAngles = QUARTERS.map((q) => RIGHT + q);
  const crown = group(
    "crown",
    mergedSolid([cylGeo(4.1, 0.6, [0, 0.3, 0], "y", 40), cylGeo(2.3, 2.6, [0, 1.9, 0], "y", 32)], "clayMid"),
    mergedSolid(
      [
        new THREE.CylinderGeometry(0.3, 2.7, 1.5, 32).translate(0, 3.95, 0),
        cylGeo(0.12, 2.2, [0, 5.8, 0], "y", 8),
        ...cableAngles.map((a) => atAngle(cylGeo(0.62, 0.4, [CABLE_R, 1.25, 0], "z", 20), a)),
      ],
      "graphite",
      { edges: false },
    ),
  );
  stage.registerPart("crown", crown, { accent: "gold", anchor: () => beside(2.3, headY + 2.2) });

  // ---- Brake fins: plain metal plates on the lower tower ----
  const fins = radialFins({ columns: 8, inner: SHAFT_R, outer: FIN_R, thickness: 0.18, plate: 1.6, gap: 0.3, maxHeight: maxBrake + 2 });
  stage.registerPart("fins", fins.group, {
    accent: "cobalt",
    anchor: () => polar(FIN_R, LEFT - 15 * DEG, fins.state.y0 + (fins.state.y1 - fins.state.y0) * 0.3),
  });

  // ---- Buffers: the final catch. The rods follow `sim.bufferHeight` ----
  const bufferAngles = QUARTERS.map((q) => 22.5 * DEG + q);
  const bufferRods = mergedSolid(bufferAngles.map((a) => cylGeo(0.36, 1, polar(BUFFER_R, a, 0.5), "y", 12)), "clayLight", { edges: false });
  const bufferPads = mergedSolid(bufferAngles.map((a) => cylGeo(0.72, 0.2, polar(BUFFER_R, a, 0), "y", 16)), "graphite", { edges: false });
  bufferRods.position.y = BUFFER_SEAT;
  const buffers = group(
    "buffers",
    mergedSolid(bufferAngles.map((a) => cylGeo(0.5, BUFFER_SEAT, polar(BUFFER_R, a, BUFFER_SEAT / 2), "y", 16)), "clayDark"),
    bufferRods,
    bufferPads,
  );
  // The label points at the middle of a rod while it stands proud, at its housing once it has sunk.
  let rodHeight = 0;
  stage.registerPart("buffers", buffers, { accent: "teal", anchor: () => polar(BUFFER_R, bufferAngles[0], BASE_Y + Math.max(0.3, rodHeight * 0.5)) });

  // ---- Gondola: ring of seats, with the magnet packs that straddle the fins hanging below ----
  const car = stage.add(group("car"));
  car.add(gondola.group);
  stage.registerPart("gondola", gondola.group, { accent: "teal", anchor: () => polar(DECK_OUT, FRONT + 25 * DEG, car.position.y + 1.6) });

  const magnetGeos = [];
  const fieldGeos = [];
  const magMid = -MAG_HANG / 2 - 0.05;
  for (let c = 0; c < fins.columns; c++) {
    const a = fins.angleOf(c);
    for (const side of [-0.32, 0.32]) magnetGeos.push(atAngle(boxGeo([0.8, MAG_HANG - 0.1, 0.26], [2.62, magMid, side]), a));
    magnetGeos.push(atAngle(boxGeo([0.16, MAG_HANG - 0.1, 0.9], [3.07, magMid, 0]), a)); // yoke, bolted under the drum
    // The field: a glowing shell around each magnet pack and the stretch of fin inside it.
    fieldGeos.push(atAngle(boxGeo([1.25, MAG_HANG + 0.5, 1.1], [2.6, magMid - 0.05, 0]), a));
  }
  // The magnet pack nearest the tower's left-front, so its label sits well apart from the buffers'.
  const packAngles = Array.from({ length: fins.columns }, (_, c) => fins.angleOf(c));
  const wrapDiff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  const magnetAngle = packAngles.reduce((best, a) => (wrapDiff(a, LEFT - 35 * DEG) < wrapDiff(best, LEFT - 35 * DEG) ? a : best));
  const magnetAnchor = () => polar(FIN_R + 0.1, magnetAngle, car.position.y - MAG_HANG * 0.55);
  const magnets = mergedSolid(magnetGeos, "graphite", { edgeDeg: 40 });
  car.add(magnets);
  stage.registerPart("magnets", magnets, { accent: "cobalt", anchor: magnetAnchor });

  const fieldMat = createGlowMaterial("cobalt", { opacity: 0.62 });
  fieldMat.userData.level = 0;
  const field = mergedSolid(fieldGeos, "clayLight", { edges: false, material: fieldMat });
  field.castShadow = false;
  field.receiveShadow = false;
  field.renderOrder = 3;
  car.add(field);
  stage.registerPart("field", field, { anchor: magnetAnchor });

  // Weightlessness cue: a teal hoop around the riders while nothing is pushing on them.
  const float = glowRing({ radius: 5.9, thickness: 0.4, color: "teal", opacity: 0.9 });
  float.position.y = 1.6;
  float.material.userData.level = 0;
  car.add(float);
  stage.registerPart("float", float, { anchor: () => polar(5.9, LEFT, car.position.y + 1.6) });

  // ---- Catch car, latch hooks and hoist cables ----
  const rig = stage.add(group("catch_rig"));
  const catchCar = mergedSolid(
    [ringGeo(2.5, DECK_OUT - 0.2, 0, CATCH_CAR_H), ...cableAngles.map((a) => atAngle(boxGeo([0.6, 0.3, 0.6], [CABLE_R, CATCH_CAR_H + 0.15, 0]), a))],
    "clayDark",
  );
  rig.add(catchCar);
  stage.registerPart("catchcar", catchCar, { accent: "orange", anchor: () => polar(DECK_OUT - 0.2, LEFT, rig.position.y + CATCH_CAR_H / 2) });

  // Each hook hangs from a pivot on the catch car's rim and reaches under a pin on the gondola.
  const hookAngles = QUARTERS.map((q) => RIGHT + 45 * DEG + q);
  const HOOK_R = gondola.pinRadius + 0.58;
  const hooks = hookAngles.map((a) => {
    const hook = mergedSolid([boxGeo([0.3, 1.25, 0.66], [0.1, -0.5, 0]), boxGeo([0.6, 0.25, 0.66], [-0.3, -0.85, 0])], "graphite", { edgeDeg: 40 });
    hook.position.set(...polar(HOOK_R, a, 0.25));
    hook.rotation.set(0, -a, 0);
    return hook;
  });
  const latch = group("latch", ...hooks);
  rig.add(latch);
  stage.registerPart("latch", latch, { accent: "gold", anchor: () => polar(HOOK_R + 0.25, hookAngles[1], rig.position.y - 0.35) });

  const cables = mergedSolid(cableAngles.map((a) => cylGeo(0.1, 1, polar(CABLE_R, a, 0.5), "y", 8)), "graphite", { edges: false });
  stage.registerPart("cables", cables, {
    accent: "orange",
    anchor: () => polar(CABLE_R, LEFT, Math.min(rig.position.y + CATCH_CAR_H + 7, headY - 0.6)),
  });

  // ---- Felt-force arrow over the tracked rider (seat 0, on the right edge as the camera sees it).
  // vectorArrow hides itself at 0 g by switching its own group off, but the stage owns the
  // visibility of registered parts — so the arrow sits inside a holder and the holder is the part.
  const arrow = vectorArrow({ color: "cobalt", radius: 0.19, headLength: 1.2, headRadius: 0.48 });
  const arrowBase = polar(DECK_OUT - 0.25, RIGHT, gondola.topY + 0.15); // rises from the tracked rider's seat
  const arrowTip = new THREE.Vector3();
  // A small bead marks where the force acts, so at 0 g — when the arrow has shrunk to nothing —
  // there is still something on the rider for the label to point at.
  const arrowBead = new THREE.Mesh(new THREE.SphereGeometry(0.26, 18, 12), arrow.material);
  stage.registerPart("gforce", group("gforce", arrow.group, arrowBead), { anchor: () => arrowTip.toArray() });

  const rebuild = (sim) => {
    layoutKey = sim.layoutKey;
    headY = BASE_Y + sim.releaseHeight + HEAD_CLEAR;
    finTop = BASE_Y + sim.brakeHeight - 0.4;
    shaft.rebuild(headY);
    crown.position.y = headY;
    // The magnets leave the bottom fin just as the gondola lands on the buffers.
    fins.rebuild(BASE_Y + sim.bufferStroke - MAG_HANG, finTop);
    for (const [name, cfg] of Object.entries(presetsFor(sim.releaseHeight, sim.brakeHeight))) stage.setCameraPreset(name, cfg);
  };

  const up = [0, 1, 0];
  const ease = (dt, rate) => 1 - Math.exp(-dt * rate);

  return rideController(stage, {
    update(dt, sim) {
      if (!sim || typeof sim.layoutKey !== "string") return;
      if (sim.layoutKey !== layoutKey) rebuild(sim);
      if (sim.riders !== riders) {
        riders = sim.riders;
        gondola.setRiders(riders);
      }

      const y = BASE_Y + sim.height;
      car.position.y = y;
      stage.setFollowPoint(0, y + 1.4, 0);

      rig.position.y = BASE_Y + sim.catchHeight + CATCH_OFFSET;
      for (const hook of hooks) hook.rotation.z = sim.latchOpen * HOOK_OPEN;
      const cableFoot = rig.position.y + CATCH_CAR_H + 0.3;
      cables.position.y = cableFoot;
      cables.scale.y = Math.max(0.01, headY - cableFoot);

      rodHeight = sim.bufferHeight;
      bufferRods.scale.y = Math.max(0.001, sim.bufferHeight);
      bufferPads.position.y = BASE_Y + sim.bufferHeight - 0.1;

      fieldMat.userData.level += (sim.brakeLevel - fieldMat.userData.level) * ease(dt, 22);
      float.material.userData.level += (sim.weightless - float.material.userData.level) * ease(dt, 12);

      // Felt force on the tracked rider: straight up through the seat, length and colour follow g.
      const len = sim.gFelt * G_ARROW_M;
      const tail = y + arrowBase[1];
      arrow.set([arrowBase[0], tail, arrowBase[2]], up, len);
      arrow.material.color.copy(gColor(sim.gFelt));
      arrowBead.position.set(arrowBase[0], tail, arrowBase[2]);
      arrowTip.set(arrowBase[0], tail + (len > 0.6 ? len : 0), arrowBase[2]);
    },
  });
}
