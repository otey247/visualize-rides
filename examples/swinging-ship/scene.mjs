// Swinging ship — 3D scene. Everything that moves is placed from the model's output: the boat's
// angle, the tyre's spin and push, the amplitude arc and the felt-force arrows. No physics here.

import {
  ACCENT_TOKENS,
  THREE,
  angleArc,
  ballGeo,
  boxGeo,
  createGlowMaterial,
  createRideStage,
  cylGeo,
  cylinder,
  gColor,
  glowDot,
  group,
  mergedSolid,
  plinth,
  rideController,
  vectorArrow,
} from "../../src/studio/engine/index.mjs";
import {
  aFrameGeos,
  arcBandGeo,
  clayFrom,
  driveTyre,
  glowRod,
  mergeGeo,
  rodGeo,
  swapSolid,
  swingArc,
} from "../../src/studio/engine/pendulum-ride.mjs";
import { END_ROW, KEEL_DROP, MID_ROW, ROW_ARCS, TYRE_RADIUS, TYRE_TOP, layout } from "./model.mjs";

const DEG = Math.PI / 180;
const G_ARROW_M = 2.2; // metres of felt-force arrow per g
const PUSH_ARROW_M = 3.4; // metres of tyre-push arrow at full push

// The boat, in metres. Radii are measured from the pivot; `L` is the line the riders sit on.
const HW = 1.6; // half-width of the hull
const WALL = 0.14;
const RAIL_R = 0.3; // gunwale below the rider line, so torsos and heads show above it
const FLOOR_R = 0.9;
const HULL_R = 1.1; // underside of the hull; the keel rail hangs below it
const PROW_RISE = 1.3; // how far the bow and stern curl up above the rider line
const SEAT_Z = [-1.08, -0.36, 0.36, 1.08];
const ARM_Z = HW + 0.28; // the arms hang just outside the hull
const ARM_ATTACH = 3.0; // metres from the centre line to where each arm meets the hull
const TOWER_Z = ARM_Z + 0.82;
const OVERLAY_Z = HW + 0.12; // overlays sit just outside the near wall
const EDGE = 32;

const clamp01 = (v) => Math.min(1, Math.max(0, v));

// ---- Geometry that depends on the arm length ----

function hullGeos(lay) {
  const L = lay.arm;
  const h = lay.hullHalfAngle;
  const flat = L + RAIL_R;
  const tip = L - PROW_RISE;
  const a1 = lay.rowAngles[END_ROW] + 0.5 / L;
  const rail = (a) => {
    const t = clamp01((Math.abs(a) - a1) / (h - a1));
    return flat + (tip - flat) * t * t * (3 - 2 * t);
  };
  const out = L + HULL_R;
  const cap = 0.16 / L;
  return [
    arcBandGeo({ inner: rail, outer: out, from: -h, to: h, z0: HW - WALL, z1: HW }),
    arcBandGeo({ inner: rail, outer: out, from: -h, to: h, z0: -HW, z1: -HW + WALL }),
    arcBandGeo({ inner: L + FLOOR_R, outer: out, from: -h, to: h, z0: -HW + WALL, z1: HW - WALL }),
    arcBandGeo({ inner: tip, outer: out, from: h - cap, to: h, z0: -HW + WALL, z1: HW - WALL, segments: 1 }),
    arcBandGeo({ inner: tip, outer: out, from: -h, to: -h + cap, z0: -HW + WALL, z1: HW - WALL, segments: 1 }),
  ];
}

function keelGeos(lay) {
  return [arcBandGeo({ inner: lay.arm + HULL_R - 0.03, outer: lay.keelRadius, from: -lay.driveZone, to: lay.driveZone, z0: -0.34, z1: 0.34 })];
}

function armGeos(lay) {
  const attachR = lay.arm + 0.62;
  const aa = ARM_ATTACH / lay.arm;
  const geos = [];
  for (const side of [-1, 1]) {
    const z = side * ARM_Z;
    for (const dir of [-1, 1]) {
      const a = dir * aa;
      geos.push(rodGeo([0, 0, z], [attachR * Math.sin(a), -attachR * Math.cos(a), z], 0.2, 16));
      geos.push(boxGeo([1.0, 0.6, 0.22], [0, -attachR, z]).rotateZ(a));
    }
    const r = attachR * 0.58;
    geos.push(rodGeo([-r * Math.sin(aa), -r * Math.cos(aa), z], [r * Math.sin(aa), -r * Math.cos(aa), z], 0.12, 14));
    geos.push(cylGeo(0.56, 0.44, [0, 0, z], "z", 22));
  }
  return geos;
}

/** One row of four: bench, backrest and lap bar, plus the riders. `side` is −1 or +1 along the hull. */
function rowGeos(lay, k, side) {
  const L = lay.arm;
  const phi = side * lay.rowAngles[k];
  const w = 2 * (HW - 0.22);
  const bench = [
    boxGeo([0.5, 0.1, w], [0, -(L + 0.47), 0]).rotateZ(phi),
    boxGeo([0.1, 0.68, w], [side * 0.3, -(L + 0.13), 0]).rotateZ(phi), // backrest on the outboard side: riders face the middle
    cylGeo(0.04, w, [-side * 0.3, -(L + 0.05), 0], "z", 8).rotateZ(phi), // lap bar
  ];
  const riders = [];
  for (const z of SEAT_Z) {
    riders.push(boxGeo([0.3, 0.58, 0.42], [side * 0.03, -(L + 0.13), z]).rotateZ(phi));
    riders.push(ballGeo(0.17, [-side * 0.01, -(L - 0.36), z], 12).rotateZ(phi));
  }
  return { bench, riders };
}

/** Every row except the two tracked ones (which are parts of their own). */
function otherRowGeos(lay) {
  const bench = [];
  const riders = [];
  for (const side of [-1, 1]) {
    for (let k = 0; k < ROW_ARCS.length; k++) {
      if (side === 1 && (k === MID_ROW || k === END_ROW)) continue;
      const r = rowGeos(lay, k, side);
      bench.push(...r.bench);
      riders.push(...r.riders);
    }
  }
  return { bench, riders };
}

const towerGeos = (lay) => aFrameGeos({ height: lay.pivotHeight, spread: lay.pivotHeight * 0.84, depth: 2 * TOWER_Z, splay: 1.1, legRadius: 0.27 });

// ---- Hardware that never changes ----

const DECK_Y = TYRE_TOP + (KEEL_DROP - FLOOR_R); // level with the boat's floor when it hangs still

function platformGeos() {
  const z0 = -(ARM_Z + 0.3); // boarding edge, clear of the swinging arms
  const depth = 2.6;
  const zc = z0 - depth / 2;
  const half = 4.7;
  const geos = [boxGeo([half * 2, 0.25, depth], [0, DECK_Y - 0.125, zc])];
  for (const x of [-half + 0.3, 0, half - 0.3]) {
    for (const z of [z0 - 0.3, z0 - depth + 0.3]) geos.push(rodGeo([x, 0, z], [x, DECK_Y - 0.25, z], 0.13, 14));
  }
  // Railing along the back.
  const zr = z0 - depth + 0.08;
  for (let x = -half + 0.1; x <= half - 0.05; x += (half * 2 - 0.2) / 6) geos.push(rodGeo([x, DECK_Y, zr], [x, DECK_Y + 1.1, zr], 0.05, 14));
  geos.push(rodGeo([-half + 0.1, DECK_Y + 1.1, zr], [half - 0.1, DECK_Y + 1.1, zr], 0.06, 14));
  // Stairs down the back.
  const steps = 8;
  const rise = DECK_Y / steps;
  for (let i = 0; i < steps; i++) {
    geos.push(boxGeo([1.5, 0.12, 0.42], [3, DECK_Y - rise * (i + 1) + 0.06, z0 - depth - 0.21 - i * 0.4]));
  }
  for (const x of [2.2, 3.8]) geos.push(rodGeo([x, DECK_Y - 0.1, z0 - depth], [x, 0.05, z0 - depth - steps * 0.4], 0.07, 14));
  return geos;
}

function driveUnitGeos() {
  const y = TYRE_TOP - TYRE_RADIUS;
  return [
    boxGeo([2.8, 0.25, 3.6], [0, 0.125, -0.9]),
    boxGeo([1.2, y + 0.55, 1.0], [0, 0.25 + (y + 0.55) / 2, -1.3]), // gearbox pedestal behind the wheel
    cylGeo(0.17, 0.5, [0, y, -0.62], "z", 16), // drive shaft
    cylGeo(0.44, 1.15, [0, y, -2.37], "z", 22), // motor
    cylGeo(0.5, 0.07, [0, y, -2.05], "z", 22),
    cylGeo(0.5, 0.07, [0, y, -2.35], "z", 22),
    cylGeo(0.5, 0.07, [0, y, -2.65], "z", 22),
  ];
}

export function mount(canvas, ctx) {
  const first = ctx.simModel(ctx.params, ctx.variant, 0);
  let lay = layout(Number.isFinite(first.arm) ? first.arm : 12);
  let layoutKey = first.layoutKey ?? null;

  // The base carries the towers, the drive and the platform; the boat swings out over its ends.
  const baseSize = [30, 15.5];
  const baseCenter = [0, -1.3];

  const presetsFor = (l) => {
    const H = l.pivotHeight;
    const L = l.arm;
    return {
      // Side-on, the whole swing in frame; aimed right of the ride so the chart card stays clear.
      hero: { target: [5.9, H * 0.4, 0], azimuthDeg: 16, elevationDeg: 8, zoom: 1 },
      // Three-quarter view of the axle, both towers and the arms.
      pivot: { target: [3.2, H * 0.45, 0], azimuthDeg: 40, elevationDeg: 13, zoom: 1.04 },
      // Close on the drive tyre and the keel passing over it.
      tyre: { target: [3.1, 2.6, 0], azimuthDeg: 22, elevationDeg: 10, zoom: 2.5 },
      // The bottom of the swing, where the load peaks.
      low: { target: [4.4, 4.75, 0], azimuthDeg: 9, elevationDeg: 6, zoom: 1.38 },
      // The high end of the swing with the pivot still in frame: angles read straight off the picture.
      endrow: { target: [L * 0.856, H - L * 0.625, 0], azimuthDeg: 7, elevationDeg: 5, zoom: 14.4 / L },
      // The whole ride between the challenge card and the chart, with room for the longest arms.
      tune: { target: [0.3, 8.0, 0], azimuthDeg: 10, elevationDeg: 7, zoom: 0.77 },
    };
  };

  const stage = createRideStage(canvas, {
    theme: ctx.theme,
    span: 26.8,
    frameWidth: 47.6,
    radius: 19,
    center: [0, 7, 0],
    cameraPresets: presetsFor(lay),
    initialCamera: "hero",
  });

  // ---- Fixed hardware ----
  stage.registerPart("base", plinth({ size: baseSize, center: baseCenter, corner: 4, thickness: 1.4 }));

  const towers = clayFrom(towerGeos(lay), "clayMid", { edgeDeg: EDGE, name: "towers" });
  stage.registerPart("frame", towers, { anchor: () => [-lay.pivotHeight * 0.2, lay.pivotHeight * 0.52, TOWER_Z + 0.5] });

  const axle = cylinder({ radius: 0.34, length: 2 * TOWER_Z + 1.3, at: [0, lay.pivotHeight, 0], axis: "z", tone: "graphite" });
  stage.registerPart("axle", axle, { accent: "gold", anchor: () => [0, lay.pivotHeight, TOWER_Z + 0.55] });

  stage.registerPart("platform", mergedSolid(platformGeos(), "clayLight", { edgeDeg: EDGE, name: "platform" }));
  stage.registerPart("drive", mergedSolid(driveUnitGeos(), "clayDark", { edgeDeg: EDGE, name: "drive_unit" }));

  const tyre = driveTyre({ radius: TYRE_RADIUS, width: 0.9 });
  tyre.group.position.set(0, TYRE_TOP - TYRE_RADIUS, 0);
  stage.registerPart("tyre", tyre.group, { accent: "orange", anchor: [0, 0, 0.5] });

  // ---- The swinging assembly: one group turned about the axle, each piece a part of its own ----
  const swing = new THREE.Group();
  swing.name = "swing";
  swing.position.set(0, lay.pivotHeight, 0);
  stage.add(swing);
  const hang = (mesh) => {
    swing.add(mesh);
    return mesh;
  };
  /** World position of the point at angle `a` from straight down and radius `r` from the pivot. */
  const onSwing = (a, r, z = OVERLAY_Z) => [r * Math.sin(a), lay.pivotHeight - r * Math.cos(a), z];
  let theta = Number.isFinite(first.theta) ? first.theta : 0;

  const arms = hang(mergedSolid(armGeos(lay), "clayDark", { edgeDeg: EDGE, name: "arms" }));
  stage.registerPart("arms", arms, { accent: "gold", anchor: () => onSwing(theta + ARM_ATTACH / lay.arm, lay.arm * 0.3, ARM_Z + 0.2) });

  const hull = hang(clayFrom(hullGeos(lay), "clayLight", { edgeDeg: EDGE, name: "hull" }));
  stage.registerPart("hull", hull, { anchor: () => onSwing(theta - lay.hullHalfAngle * 0.55, lay.arm + 0.7, HW) });

  const keel = hang(clayFrom(keelGeos(lay), "graphite", { edgeDeg: EDGE, name: "keel" }));
  stage.registerPart("keel", keel, { accent: "gold", anchor: () => onSwing(theta - lay.driveZone * 0.6, lay.keelRadius - 0.2, 0.34) });

  const others = otherRowGeos(lay);
  const seats = hang(mergedSolid(others.bench, "clayMid", { edgeDeg: EDGE, name: "seats" }));
  const riders = hang(mergedSolid(others.riders, "clayDark", { edgeDeg: EDGE, name: "riders" }));
  stage.registerPart("seats", seats);
  stage.registerPart("riders", riders);

  const trackedRow = (k, name) => {
    const g = rowGeos(lay, k, 1);
    const bench = mergedSolid(g.bench, "clayMid", { edgeDeg: EDGE });
    const people = mergedSolid(g.riders, "clayDark", { edgeDeg: EDGE });
    return { k, bench, people, group: hang(group(name, bench, people)) };
  };
  const rowMid = trackedRow(MID_ROW, "row_mid");
  const rowEnd = trackedRow(END_ROW, "row_end");
  stage.registerPart("row_mid", rowMid.group, { accent: "cobalt", anchor: () => onSwing(theta + lay.rowAngles[MID_ROW], lay.arm - 0.4) });
  stage.registerPart("row_end", rowEnd.group, { accent: "teal", anchor: () => onSwing(theta + lay.rowAngles[END_ROW], lay.arm - 0.4) });

  // ---- Overlays: the things you cannot see on the real ride ----
  const arc = swingArc({ radius: lay.arm, maxAngle: 100 * DEG, thickness: 0.16, color: "gold", opacity: 0.8 });
  arc.group.position.set(0, lay.pivotHeight, OVERLAY_Z);
  stage.registerPart("arc", arc.group, { anchor: () => onSwing(0, lay.arm) });

  // A registered arrow is wrapped in a group: the stage owns a part's visibility, the arrow its own.
  const forceArrow = (name) => {
    const arrow = vectorArrow({ color: "cobalt", radius: 0.14, headLength: 0.8, headRadius: 0.36 });
    const tip = [0, 0, 0];
    return { arrow, tip, group: group(name, arrow.group) };
  };
  const gMain = forceArrow("gforce");
  const gAlt = forceArrow("gforce_alt");
  stage.registerPart("gforce", gMain.group, { anchor: () => gMain.tip });
  stage.registerPart("gforce_alt", gAlt.group, { anchor: () => gAlt.tip });

  const riderDot = glowDot({ radius: 0.3, color: "cobalt" });
  stage.registerPart("rider", riderDot, { anchor: riderDot });

  // A standing reference: this much arrow is one g.
  const scaleAt = [-4.6, 0, HW + 1.9];
  const scaleArrow = vectorArrow({ color: "cobalt", radius: 0.14, headLength: 0.8, headRadius: 0.36 });
  scaleArrow.set(scaleAt, [0, 1, 0], G_ARROW_M);
  scaleArrow.material.color.copy(gColor(1));
  stage.registerPart("gscale", group("gscale", scaleArrow.group), { anchor: () => [scaleAt[0], G_ARROW_M, scaleAt[2]] });

  // The tyre's shove on the keel, drawn beside the contact patch.
  const pushAt = [0, TYRE_TOP + 0.2, HW + 0.45];
  const push = vectorArrow({ color: "orange", radius: 0.16, headLength: 0.9, headRadius: 0.4 });
  stage.registerPart("push", group("push", push.group), { anchor: () => pushAt });

  // Where the two tracked rows turn round at the top: a faded copy of the row (bench and riders)
  // standing at its turning point, a spoke from the pivot and a plumb line. The end row also gets
  // an angle arc from straight down, the "degrees round" its seat load depends on.
  const ghostGeo = (k) => {
    const g = rowGeos(lay, k, 1);
    return mergeGeo([...g.bench, ...g.riders]);
  };
  const apex = (name, color, k, withAngle) => {
    const ghost = new THREE.Mesh(ghostGeo(k), createGlowMaterial(color, { opacity: 0.42 }));
    ghost.name = `${name}_ghost`;
    ghost.renderOrder = 3;
    const ghostPivot = new THREE.Group();
    ghostPivot.add(ghost);
    const dot = glowDot({ radius: 0.2, color });
    const spoke = glowRod({ radius: 0.045, color, opacity: 0.55 });
    const angle = withAngle ? angleArc({ radius: 3.2, thickness: 0.12, color, opacity: 0.75 }) : null;
    const at = [0, 0, 0];
    const parts = [ghostPivot, dot, spoke.group];
    if (angle) parts.push(angle.group);
    return { k, ghost, ghostPivot, dot, spoke, angle, at, group: group(name, ...parts) };
  };
  const apexMid = apex("apex_mid", "cobalt", MID_ROW, false);
  const apexEnd = apex("apex_end", "teal", END_ROW, true);
  stage.registerPart("apex_mid", apexMid.group, { anchor: () => apexMid.at });
  stage.registerPart("apex_end", apexEnd.group, { anchor: () => apexEnd.at });
  const plumb = glowRod({ radius: 0.04, color: "gold", opacity: 0.5 });
  stage.registerPart("plumb", plumb.group, { anchor: () => onSwing(0, lay.arm * 0.5) });

  let apexKey = "";
  const placeApex = (sim) => {
    const key = `${layoutKey}|${sim.swingDeg.toFixed(3)}`;
    if (key === apexKey) return;
    apexKey = key;
    const amp = sim.swingDeg * DEG;
    const pivot = [0, lay.pivotHeight, OVERLAY_Z];
    for (const [mark, row, g] of [[apexMid, MID_ROW, sim.midTopG], [apexEnd, END_ROW, sim.endTopG]]) {
      const p = onSwing(amp + lay.rowAngles[row], lay.arm);
      mark.at[0] = p[0];
      mark.at[1] = p[1];
      mark.at[2] = p[2];
      mark.dot.position.set(p[0], p[1], p[2]);
      mark.spoke.set(pivot, p);
      mark.dot.material.color.copy(gColor(g));
      mark.spoke.material.color.copy(mark.dot.material.color);
      // The ghost row hangs from the pivot like the real one, swung out to the turning point.
      mark.ghostPivot.position.set(0, lay.pivotHeight, 0);
      mark.ghostPivot.rotation.z = amp;
      if (mark.angle) {
        mark.angle.group.position.set(pivot[0], pivot[1], pivot[2]);
        mark.angle.set(amp + lay.rowAngles[row]);
      }
    }
    plumb.set(pivot, onSwing(0, lay.arm + 0.2));
  };

  const rebuild = (sim) => {
    lay = layout(sim.arm);
    layoutKey = sim.layoutKey;
    swing.position.y = lay.pivotHeight;
    axle.position.y = lay.pivotHeight;
    arc.group.position.y = lay.pivotHeight;
    arc.setRadius(lay.arm);
    swapSolid(towers, mergeGeo(towerGeos(lay)), EDGE);
    swapSolid(arms, mergeGeo(armGeos(lay)), EDGE);
    swapSolid(hull, mergeGeo(hullGeos(lay)), EDGE);
    swapSolid(keel, mergeGeo(keelGeos(lay)), EDGE);
    const o = otherRowGeos(lay);
    swapSolid(seats, mergeGeo(o.bench), EDGE);
    swapSolid(riders, mergeGeo(o.riders), EDGE);
    for (const row of [rowMid, rowEnd]) {
      const g = rowGeos(lay, row.k, 1);
      swapSolid(row.bench, mergeGeo(g.bench), EDGE);
      swapSolid(row.people, mergeGeo(g.riders), EDGE);
    }
    for (const mark of [apexMid, apexEnd]) {
      mark.ghost.geometry.dispose();
      mark.ghost.geometry = ghostGeo(mark.k);
    }
    apexKey = "";
    for (const [name, cfg] of Object.entries(presetsFor(lay))) stage.setCameraPreset(name, cfg);
  };

  const origin = [0, 0, 0];
  const dir = [0, 0, 0];
  const X = [1, 0, 0];
  /** Stand a felt-force arrow on a row: from the rider toward the pivot, `g` × scale long. */
  const placeForce = (f, angle, g) => {
    const s = Math.sin(angle);
    const c = Math.cos(angle);
    origin[0] = lay.arm * s;
    origin[1] = lay.pivotHeight - lay.arm * c;
    origin[2] = OVERLAY_Z;
    dir[0] = -s;
    dir[1] = c;
    dir[2] = 0;
    const len = g * G_ARROW_M;
    f.arrow.set(origin, dir, len);
    f.arrow.material.color.copy(gColor(g));
    const reach = Math.abs(len) < 0.4 ? 0.4 : len;
    f.tip[0] = origin[0] + dir[0] * reach;
    f.tip[1] = origin[1] + dir[1] * reach;
    f.tip[2] = origin[2];
  };

  return rideController(stage, {
    update(dt, sim) {
      if (!sim || !Number.isFinite(sim.theta)) return;
      if (sim.layoutKey !== layoutKey) rebuild(sim);
      theta = sim.theta;

      swing.rotation.z = theta;

      const braking = sim.driveLevel < 0;
      tyre.update(sim.tyreSpin, Math.abs(sim.driveLevel), braking ? "ember" : "orange");
      push.set(pushAt, X, sim.driveDir * Math.abs(sim.driveLevel) * PUSH_ARROW_M);
      push.material.color.setHex(braking ? ACCENT_TOKENS.ember : ACCENT_TOKENS.orange);

      arc.set(sim.peak);

      placeForce(gMain, theta + sim.rowAngle, sim.seatG);
      placeForce(gAlt, theta + sim.otherRowAngle, sim.otherG);
      const a = theta + sim.rowAngle;
      riderDot.position.set(lay.arm * Math.sin(a), lay.pivotHeight - lay.arm * Math.cos(a), OVERLAY_Z);
      riderDot.material.color.copy(gColor(sim.seatG));

      placeApex(sim);
    },
  });
}
