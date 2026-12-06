// Tower-ride hardware: things that are built around a vertical axis instead of along a track.
// A round shaft that can be re-sized, racks of radial fins, and a ring gondola of outward-facing
// seats. Everything is centred on the y axis; angles are measured from +x toward +z.
//
// Exported from the engine index:  import { towerShaft, radialFins, ringGondola, ringGeo } from ".../engine/index.mjs";

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ballGeo, boxGeo, mergedSolid } from "./solids.mjs";
import { createClayMaterial, solid } from "./tokens.mjs";

const lathe = (points, segments) => new THREE.LatheGeometry(points.map((p) => new THREE.Vector2(p[0], p[1])), segments);

/**
 * A flat-faced ring around the y axis (decks, collars, podiums with a well). Built from four
 * separate bands so the corners stay crisp. Works with `mergedSolid`.
 */
export function ringGeo(inner, outer, y0, y1, segments = 48) {
  const parts = [
    lathe([[inner, y0], [outer, y0]], segments), // underside
    lathe([[outer, y0], [outer, y1]], segments), // outer wall
    lathe([[outer, y1], [inner, y1]], segments), // top
    lathe([[inner, y1], [inner, y0]], segments), // inner wall
  ];
  const geo = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return geo;
}

/** Turn a geometry built on the +x side (x = radial, z = tangential) to stand at `angle` around the axis. */
export function atAngle(geo, angle) {
  return geo.rotateY(-angle);
}

/** Point on a circle around the y axis: `[x, y, z]`. */
export const polar = (radius, angle, y = 0) => [Math.cos(angle) * radius, y, Math.sin(angle) * radius];

/**
 * Round tower shaft with joint flanges and vertical guide rails. The shaft is one unit-height mesh
 * that is scaled, so `rebuild(height)` allocates nothing.
 * @param {{ radius?: number, maxHeight?: number, flangeEvery?: number, rails?: number, railAngle?: number, tone?: string }} [o]
 */
export function towerShaft(o = {}) {
  const cfg = { radius: 1.5, maxHeight: 100, flangeEvery: 6, rails: 4, railAngle: Math.PI / 8, tone: "clayMid", ...o };
  const group = new THREE.Group();
  group.name = "tower_shaft";
  const R = cfg.radius;

  const shaft = solid(new THREE.CylinderGeometry(R, R, 1, 40).translate(0, 0.5, 0), cfg.tone, { edgeDeg: 40 });
  group.add(shaft);

  const railGeos = [];
  for (let i = 0; i < cfg.rails; i++) {
    railGeos.push(atAngle(boxGeo([0.3, 1, 0.34], [R + 0.1, 0.5, 0]), cfg.railAngle + (i * Math.PI * 2) / cfg.rails));
  }
  const rails = railGeos.length ? mergedSolid(railGeos, "graphite", { edges: false }) : null;
  if (rails) group.add(rails);

  const maxFlanges = Math.max(1, Math.floor(cfg.maxHeight / cfg.flangeEvery));
  const flanges = new THREE.InstancedMesh(new THREE.CylinderGeometry(R + 0.16, R + 0.16, 0.3, 40), createClayMaterial("clayDark"), maxFlanges);
  flanges.castShadow = true;
  flanges.receiveShadow = true;
  flanges.frustumCulled = false;
  group.add(flanges);
  const m = new THREE.Matrix4();

  const rebuild = (height) => {
    shaft.scale.y = height;
    if (rails) rails.scale.y = height;
    const n = Math.min(maxFlanges, Math.max(0, Math.floor((height - 0.5) / cfg.flangeEvery)));
    for (let i = 0; i < n; i++) flanges.setMatrixAt(i, m.makeTranslation(0, (i + 1) * cfg.flangeEvery, 0));
    flanges.count = n;
    flanges.instanceMatrix.needsUpdate = true;
  };
  rebuild(cfg.maxHeight * 0.6);

  return { group, rebuild, radius: R };
}

/**
 * Columns of radial plates standing out from a shaft — brake fins, stator blades, cooling ribs.
 * One instanced mesh; `rebuild(y0, y1)` re-lays the plates between two heights.
 * @param {{ columns?: number, inner?: number, outer?: number, thickness?: number, plate?: number, gap?: number,
 *           maxHeight?: number, tone?: string, startAngle?: number }} [o]
 */
export function radialFins(o = {}) {
  const cfg = { columns: 8, inner: 1.5, outer: 2.3, thickness: 0.14, plate: 1.5, gap: 0.24, maxHeight: 40, tone: "clayLight", startAngle: 0, ...o };
  const pitch = cfg.plate + cfg.gap;
  const maxRows = Math.max(1, Math.ceil(cfg.maxHeight / pitch));
  const geo = new THREE.BoxGeometry(cfg.outer - cfg.inner, cfg.plate, cfg.thickness);
  const mesh = new THREE.InstancedMesh(geo, createClayMaterial(cfg.tone, { roughness: 0.55, metalness: 0.25 }), maxRows * cfg.columns);
  mesh.name = "radial_fins";
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3(1, 1, 1);
  const Y = new THREE.Vector3(0, 1, 0);
  const mid = (cfg.inner + cfg.outer) / 2;
  const state = { y0: 0, y1: 0, rows: 0 };

  const rebuild = (y0, y1) => {
    const rows = Math.min(maxRows, Math.max(1, Math.floor((y1 - y0 + cfg.gap) / pitch)));
    // Spread the plates so the top one ends exactly at y1 and the bottom one starts at y0.
    const step = rows > 1 ? (y1 - y0 - cfg.plate) / (rows - 1) : 0;
    let i = 0;
    for (let c = 0; c < cfg.columns; c++) {
      const a = cfg.startAngle + (c * Math.PI * 2) / cfg.columns;
      q.setFromAxisAngle(Y, -a);
      for (let r = 0; r < rows; r++) {
        p.set(Math.cos(a) * mid, y0 + cfg.plate / 2 + r * step, Math.sin(a) * mid);
        mesh.setMatrixAt(i++, m.compose(p, q, s));
      }
    }
    mesh.count = i;
    mesh.instanceMatrix.needsUpdate = true;
    state.y0 = y0;
    state.y1 = y1;
    state.rows = rows;
  };
  rebuild(0, Math.min(cfg.maxHeight, 20));

  return { group: mesh, rebuild, state, columns: cfg.columns, angleOf: (c) => cfg.startAngle + (c * Math.PI * 2) / cfg.columns };
}

/** Seat order that keeps any number of riders spread evenly around the ring. */
export function spreadOrder(n) {
  const order = [];
  const seen = new Set();
  for (let span = n; span >= 1; span = Math.floor(span / 2)) {
    for (let i = 0; i < n; i += span) {
      const seat = Math.round(i) % n;
      if (!seen.has(seat)) {
        seen.add(seat);
        order.push(seat);
      }
    }
    if (span === 1) break;
  }
  for (let i = 0; i < n; i++) if (!seen.has(i)) order.push(i);
  return order;
}

/**
 * Ring gondola: a deck and drum that wrap a tower, with outward-facing seats, over-shoulder
 * restraints and riders whose legs hang free. Local origin is the centre of the deck's underside.
 *
 * `scale` enlarges seats and riders (1 = life size; models read better a little chunky).
 * `setRiders(n)` shows the first `n` riders (spread evenly) without rebuilding anything.
 *
 * @param {{ seats?: number, deckInner?: number, deckOuter?: number, scale?: number, seatAngle?: number,
 *           pins?: number, pinAngle?: number }} [o]
 */
export function ringGondola(o = {}) {
  const cfg = { seats: 24, deckInner: 2.55, deckOuter: 3.35, scale: 1, seatAngle: 0, pins: 4, pinAngle: 0, ...o };
  const group = new THREE.Group();
  group.name = "ring_gondola";
  const N = cfg.seats;
  const R = cfg.deckOuter;
  const s = cfg.scale;
  const DECK = 0.45;
  const angleOf = (i) => cfg.seatAngle + (i * Math.PI * 2) / N;
  // A seat part: size and position in life-size metres, x measured outward from the deck's rim and
  // y upward from the deck's top, then scaled.
  const part = (size, x, y, z = 0) => boxGeo([size[0] * s, size[1] * s, size[2] * s], [R + x * s, DECK + y * s, z * s]);
  const backTop = DECK + 1.75 * s;
  const topY = backTop + 0.2;
  const drumOuter = cfg.deckInner + 0.11;

  // Structure: deck, the drum the seat backs lean on, and the top ring the catch car grabs.
  const body = [
    ringGeo(cfg.deckInner, R, 0, DECK),
    ringGeo(cfg.deckInner - 0.15, drumOuter, -0.25, backTop),
    ringGeo(cfg.deckInner - 0.15, R - 0.35 * s, backTop, topY),
  ];
  const seats = [];
  const bars = [];
  for (let i = 0; i < N; i++) {
    const a = angleOf(i);
    seats.push(atAngle(part([0.36, 1.25, 0.66], -0.53, 1.125), a)); // back and headrest
    seats.push(atAngle(part([0.55, 0.14, 0.62], -0.1, 0.55), a)); // pan
    for (const side of [-0.19, 0.19]) {
      bars.push(atAngle(part([0.52, 0.09, 0.09], -0.13, 1.33, side), a)); // over the shoulder
      bars.push(atAngle(part([0.09, 0.62, 0.09], 0.09, 1.05, side), a)); // down the chest
    }
    bars.push(atAngle(part([0.09, 0.09, 0.47], 0.09, 0.77), a)); // lap bar
  }
  for (let i = 0; i < cfg.pins; i++) {
    bars.push(atAngle(boxGeo([0.5, 0.6, 0.7], [cfg.deckInner + 0.07, topY + 0.3, 0]), cfg.pinAngle + (i * Math.PI * 2) / cfg.pins));
  }
  group.add(mergedSolid(body, "clayLight", { name: "gondola_body" }));
  group.add(mergedSolid(seats, "clayMid", { name: "gondola_seats" }));
  group.add(mergedSolid(bars, "graphite", { edges: false, name: "gondola_restraints" }));

  // Riders, merged in fill order so a draw range shows exactly the first n.
  const order = spreadOrder(N);
  const people = order.map((seat) => {
    const one = mergeGeometries(
      [
        part([0.32, 0.62, 0.46], -0.15, 0.93), // torso
        ballGeo(0.18 * s, [R - 0.15 * s, DECK + 1.45 * s, 0], 12), // head
        part([0.5, 0.17, 0.42], 0.15, 0.705), // thighs
        part([0.15, 0.52, 0.38], 0.37, 0.45), // lower legs, hanging free
      ],
      false,
    );
    return atAngle(one, angleOf(seat));
  });
  const perRider = people[0].index.count;
  const riders = mergedSolid(people, "clayDark", { edges: false, name: "gondola_riders" });
  group.add(riders);
  let shown = N;

  return {
    group,
    riders,
    seats: N,
    topY,
    pinRadius: cfg.deckInner + 0.07,
    outerRadius: R + 0.45 * s,
    angleOf,
    setRiders(n) {
      const count = Math.max(0, Math.min(N, Math.round(n)));
      if (count === shown) return;
      shown = count;
      riders.geometry.setDrawRange(0, count * perRider);
      riders.visible = count > 0;
    },
  };
}
