// Swing-ride hardware: chair swings, wave swingers, star flyers — anything that hangs riders on
// chains from a rotating crown.
//
//   swingTower()   the fixed part: boarding deck, drive drum and mast
//   swingCrown()   the rotating canopy the chains hang from (origin at hang-point level, on the axis)
//   swingChairs()  chairs, riders and chains; `.set(theta, chainLength)` swings them all out
//   angleArc()     a glowing wedge that shows an angle the model reports
//
// The crown and the chairs share one origin: put both in a group at the hang-point height and turn
// that group about +y by the model's crown angle (clockwise seen from above — rotation.y decreasing —
// so the riders fly forwards). The chairs carry no motion of their own — the angle they hang at is
// whatever the model says.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ballGeo, boxGeo, cylGeo, mergedSolid } from "./solids.mjs";
import { createClayMaterial, createGlowMaterial, solid } from "./tokens.mjs";

const UP = new THREE.Vector3(0, 1, 0);

/**
 * Boarding deck, drive drum and mast. The mast top is set with `setHeight(y)` so the same tower
 * serves any chain length.
 * @param {{ deckRadius?: number, mastRadius?: number, height?: number }} [o]
 */
export function swingTower(o = {}) {
  const cfg = { deckRadius: 7.4, mastRadius: 0.62, height: 6.5, ...o };
  const group = new THREE.Group();
  group.name = "swing_tower";
  const deckTop = 0.3;
  const drumTop = deckTop + 1.25;

  const deck = mergedSolid([cylGeo(cfg.deckRadius, deckTop, [0, deckTop / 2, 0], "y", 72)], "clayLight", { edgeDeg: 40, name: "deck" });
  const drum = mergedSolid(
    [
      cylGeo(cfg.deckRadius + 0.55, 0.12, [0, 0.06, 0], "y", 72), // kerb step round the deck
      cylGeo(1.75, 1.0, [0, deckTop + 0.5, 0], "y", 40), // drive housing
      cylGeo(1.25, 0.25, [0, drumTop - 0.125, 0], "y", 40),
    ],
    "clayMid",
    { edgeDeg: 40, name: "drum" },
  );
  const mast = solid(new THREE.CylinderGeometry(cfg.mastRadius, cfg.mastRadius * 1.12, 1, 28).translate(0, 0.5, 0), "clayLight", {
    edgeDeg: 40,
    name: "mast",
  });
  mast.position.y = drumTop;
  group.add(deck, drum, mast);

  const setHeight = (y) => {
    mast.scale.y = Math.max(0.5, y - drumTop);
  };
  setHeight(cfg.height);
  return { group, deckRadius: cfg.deckRadius, deckTop, setHeight };
}

/**
 * The rotating crown: hub, spokes, canopy and one hang bracket per chair. Local origin is on the axis
 * at hang-point level; the hub reaches `hubDrop` below it to meet the mast.
 * @param {{ rimRadius?: number, chairs?: number, overhang?: number }} [o]
 */
export function swingCrown(o = {}) {
  const cfg = { rimRadius: 6, chairs: 20, overhang: 0.4, ...o };
  const group = new THREE.Group();
  group.name = "swing_crown";
  const eave = cfg.rimRadius + cfg.overhang;
  const fasciaBottom = 0.32;
  const fasciaTop = 1.0;
  const apex = 2.05;

  // Canopy: a solid of revolution — shallow roof, upright fascia, dished underside. Each corner of
  // the fascia is a tiny bevel so the lathe's smoothed normals keep the edges crisp.
  const c = 0.03;
  const profile = [
    [0, 0.85],
    [cfg.rimRadius - 1.0, fasciaBottom],
    [eave - c, fasciaBottom],
    [eave, fasciaBottom + c],
    [eave, fasciaTop - c],
    [eave - c, fasciaTop],
    [1.15, apex - 0.22],
    [0, apex],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const canopy = solid(new THREE.LatheGeometry(profile, 60), "clayLight", { edgeDeg: 28, name: "canopy" });

  // Roof ribs, eave beads and the finial — the detail that makes the rotation readable.
  const trim = [];
  const ribs = Math.max(6, Math.round(cfg.chairs / 2));
  const dx = eave - 1.15;
  const dy = apex - 0.22 - fasciaTop;
  const ribLength = Math.hypot(dx, dy);
  const slope = Math.atan2(dy, dx);
  for (let i = 0; i < ribs; i++) {
    const phi = ((i + 0.5) / ribs) * Math.PI * 2;
    trim.push(
      new THREE.BoxGeometry(ribLength, 0.1, 0.16)
        .rotateZ(-slope)
        .translate(1.15 + dx / 2, fasciaTop + dy / 2 + 0.05, 0)
        .rotateY(phi),
    );
  }
  for (const y of [fasciaBottom, fasciaTop]) {
    trim.push(new THREE.TorusGeometry(eave, 0.085, 8, 72).rotateX(Math.PI / 2).translate(0, y, 0));
  }
  trim.push(cylGeo(0.14, 0.3, [0, apex + 0.1, 0], "y", 12), ballGeo(0.26, [0, apex + 0.34, 0], 16));
  const trimMesh = mergedSolid(trim, "clayMid", { edges: false, name: "trim" });

  // Hub, spokes under the canopy and the hang brackets.
  const frame = [cylGeo(1.05, 1.55, [0, 0.075, 0], "y", 32), cylGeo(1.3, 0.2, [0, -0.6, 0], "y", 32)];
  for (let i = 0; i < ribs; i++) {
    const phi = (i / ribs) * Math.PI * 2;
    frame.push(boxGeo([cfg.rimRadius - 0.9, 0.14, 0.14], [(cfg.rimRadius + 0.9) / 2, 0.2, 0]).rotateY(phi));
  }
  for (let i = 0; i < cfg.chairs; i++) {
    const phi = (i / cfg.chairs) * Math.PI * 2;
    frame.push(boxGeo([0.16, 0.36, 0.95], [cfg.rimRadius, 0.15, 0]).rotateY(phi));
  }
  const frameMesh = mergedSolid(frame, "graphite", { edges: false, name: "frame" });

  group.add(canopy, trimMesh, frameMesh);
  return { group, hubDrop: 0.7, top: apex + 0.6, eaveRadius: eave };
}

/**
 * Chairs, riders and chains for a swing ride. Everything is laid out in the crown's frame (origin on
 * the axis at hang-point level). One chair — `tracked` — is a separate object so a story can focus it
 * and hang force arrows on it; the rest are three instanced meshes.
 *
 * Returns `{ group, chains, seats, riders, tracked, set }`. Register `chains`, `seats` and `riders`
 * as parts. `tracked.group` is the tracked chair with its chains and `tracked.rider` the figure in
 * it — register the group first, then the rider, and the figure can be tinted on its own.
 * `tracked.frame` sits at the tracked chair's hang points (+x outward, +y up, never tilted): add
 * force arrows and guides to it. `tracked.bob` is the rider's centre of mass, for label anchors.
 *
 * Chair i hangs from the rim at azimuth 2π·i/count. `set(theta, chainLength)` tilts every chair
 * outward by `theta` (rad from vertical) about its own hang points, as a rigid pendulum.
 *
 * @param {{
 *   count?: number, rimRadius?: number, tracked?: number,
 *   figure?: number,                         drawing scale of seats and riders (1 = life size)
 *   riderScale?: (index: number) => number,  figure scale per chair; 0 leaves the chair empty
 * }} [o]
 */
export function swingChairs(o = {}) {
  const cfg = { count: 20, rimRadius: 6, tracked: 0, figure: 1.4, riderScale: () => 1, ...o };
  const f = cfg.figure;
  const group = new THREE.Group();
  group.name = "swing_chairs";

  // ---- Geometry, in the chair's own frame: origin at the rider's centre of mass, +y up the chain,
  // +x radially outward, +z the way the rider faces. Turn the crown clockwise seen from above
  // (rotation.y decreasing) and the chairs fly forwards. ----
  const HANG = 0.3 * f; // hang points sit this far fore and aft of the chair's centre line
  const TOP = -0.02 * f; // chains end at the arm rails, just below the rider's centre of mass
  const SIDE = 0.27 * f;
  const FORE = 0.24 * f;
  const SEAT_POINT = new THREE.Vector3(0, -0.22 * f, -0.08 * f); // riders are scaled about the seat
  const at = (p) => p.map((v) => v * f);
  const seatParts = () => [
    boxGeo(at([0.58, 0.06, 0.52]), at([0, -0.25, 0])), // pan
    boxGeo(at([0.58, 0.44, 0.06]), at([0, -0.03, -0.26])), // back rest
    boxGeo(at([0.05, 0.05, 0.52]), at([0.27, -0.02, 0])), // arm rails
    boxGeo(at([0.05, 0.05, 0.52]), at([-0.27, -0.02, 0])),
    cylGeo(0.028 * f, 0.58 * f, at([0, -0.02, 0.24]), "x", 8), // lap bar
    ...[-1, 1].map((sx) => boxGeo(at([0.045, 0.2, 0.045]), at([sx * 0.27, -0.13, 0.22]))), // front posts
  ];
  const riderParts = () => [
    boxGeo(at([0.36, 0.52, 0.22]), at([0, 0.05, -0.1])), // torso
    ballGeo(0.14 * f, at([0, 0.48, -0.08]), 12), // head
    boxGeo(at([0.34, 0.14, 0.38]), at([0, -0.15, 0.12])), // thighs
    boxGeo(at([0.32, 0.42, 0.13]), at([0, -0.4, 0.33])), // lower legs
  ];
  const merge = (parts) => {
    const geo = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    return geo;
  };
  const chainGeo = () => new THREE.CylinderGeometry(1, 1, 1, 6);
  const CHAIN_RADIUS = 0.019 * f;

  const instanced = (geometry, tone, n, name) => {
    const mesh = new THREE.InstancedMesh(geometry, createClayMaterial(tone), Math.max(1, n));
    mesh.count = n;
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false; // instances move every frame; the ride is always in view
    return mesh;
  };

  // ---- The fleet (every chair but the tracked one) ----
  const others = [];
  for (let i = 0; i < cfg.count; i++) if (i !== cfg.tracked) others.push(i);
  const riderOf = others.map((i) => cfg.riderScale(i)).map((s) => (s > 0 ? s : 0));
  const seated = others.map((_, j) => j).filter((j) => riderOf[j] > 0);

  const chains = instanced(chainGeo(), "graphite", others.length * 4, "chains");
  const seats = instanced(merge(seatParts()), "clayLight", others.length, "seats");
  const riders = instanced(merge(riderParts()), "graphite", seated.length, "riders");

  const phiOf = (i) => (i / cfg.count) * Math.PI * 2;
  const baseOf = (i) => new THREE.Matrix4().makeRotationY(phiOf(i)).multiply(new THREE.Matrix4().makeTranslation(cfg.rimRadius, 0, 0));
  const bases = others.map(baseOf);
  // Rider size, applied about the seat so small riders still sit on the pan.
  const sizeOf = seated.map((j) => {
    const s = riderOf[j];
    return new THREE.Matrix4()
      .makeTranslation(SEAT_POINT.x * (1 - s), SEAT_POINT.y * (1 - s), SEAT_POINT.z * (1 - s))
      .multiply(new THREE.Matrix4().makeScale(s, s, s));
  });

  // ---- The tracked chair ----
  const tracked = new THREE.Group();
  tracked.name = "tracked_chair";
  const frame = new THREE.Group(); // at the hang points, upright: +x outward, +y up. Overlays go here.
  frame.name = "tracked_frame";
  frame.position.set(cfg.rimRadius * Math.cos(phiOf(cfg.tracked)), 0, -cfg.rimRadius * Math.sin(phiOf(cfg.tracked)));
  frame.rotation.y = phiOf(cfg.tracked);
  const swing = new THREE.Group(); // tilts with the chains
  const bob = new THREE.Group(); // the rider's centre of mass, chain length below the hang points
  const trackedChains = instanced(chainGeo(), "graphite", 4, "tracked_chains");
  const trackedSeat = mergedSolid(seatParts(), "clayLight", { name: "tracked_seat" });
  const trackedRider = mergedSolid(riderParts(), "graphite", { edges: false, name: "tracked_rider" });
  bob.add(trackedSeat, trackedRider);
  swing.add(trackedChains, bob);
  tracked.add(swing);
  frame.add(tracked);
  group.add(chains, seats, riders, frame);

  // ---- Pose ----
  const tilt = new THREE.Matrix4();
  const drop = new THREE.Matrix4();
  const seatLocal = new THREE.Matrix4();
  const chainLocal = [0, 1, 2, 3].map(() => new THREE.Matrix4());
  const chainTilted = [0, 1, 2, 3].map(() => new THREE.Matrix4());
  const m = new THREE.Matrix4();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const mid = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  let lastTheta = NaN;
  let lastLength = NaN;
  let lastScale = NaN;

  /**
   * @param {number} theta         chain angle from vertical (rad), outward positive
   * @param {number} chainLength   hang point to the rider's centre of mass (m)
   * @param {number} [riderScale]  figure scale of the tracked rider
   */
  const set = (theta, chainLength, riderScale = 1) => {
    if (riderScale !== lastScale) {
      lastScale = riderScale;
      trackedRider.scale.setScalar(riderScale);
      trackedRider.position.copy(SEAT_POINT).multiplyScalar(1 - riderScale);
    }
    if (theta === lastTheta && chainLength === lastLength) return;
    if (chainLength !== lastLength) {
      // Four chains: two hang points, each feeding a narrow V down to the seat frame.
      let k = 0;
      for (const sz of [-1, 1]) {
        for (const sx of [-1, 1]) {
          a.set(0, 0, sz * HANG);
          b.set(sx * SIDE, -(chainLength - TOP), sz * FORE);
          const len = a.distanceTo(b);
          mid.copy(a).add(b).multiplyScalar(0.5);
          q.setFromUnitVectors(UP, b.sub(a).normalize());
          chainLocal[k].compose(mid, q, s.set(CHAIN_RADIUS, len, CHAIN_RADIUS));
          trackedChains.setMatrixAt(k, chainLocal[k]);
          k++;
        }
      }
      trackedChains.instanceMatrix.needsUpdate = true;
      bob.position.set(0, -chainLength, 0);
    }
    lastTheta = theta;
    lastLength = chainLength;

    swing.rotation.z = theta;
    tilt.makeRotationZ(theta);
    seatLocal.multiplyMatrices(tilt, drop.makeTranslation(0, -chainLength, 0));
    for (let k = 0; k < 4; k++) chainTilted[k].multiplyMatrices(tilt, chainLocal[k]);
    for (let j = 0; j < others.length; j++) {
      seats.setMatrixAt(j, m.multiplyMatrices(bases[j], seatLocal));
      for (let k = 0; k < 4; k++) chains.setMatrixAt(j * 4 + k, m.multiplyMatrices(bases[j], chainTilted[k]));
    }
    for (let r = 0; r < seated.length; r++) {
      riders.setMatrixAt(r, m.multiplyMatrices(bases[seated[r]], seatLocal).multiply(sizeOf[r]));
    }
    seats.instanceMatrix.needsUpdate = true;
    chains.instanceMatrix.needsUpdate = true;
    riders.instanceMatrix.needsUpdate = true;
  };
  set(0, 5, 1);

  return { group, chains, seats, riders, tracked: { group: tracked, rider: trackedRider, frame, swing, bob }, hangOffset: HANG, set };
}

/**
 * A glowing wedge in the x–y plane, opening from straight down (−y) toward +x. `set(angle)` rewrites
 * the vertex positions in place — no allocation — so it can follow a model value every frame.
 * @param {{ radius?: number, thickness?: number, color?: string, opacity?: number, segments?: number }} [o]
 */
export function angleArc(o = {}) {
  const cfg = { radius: 1.6, thickness: 0.09, color: "teal", opacity: 0.85, segments: 24, ...o };
  const n = cfg.segments;
  const pos = new Float32Array((n + 1) * 2 * 3);
  const index = [];
  for (let i = 0; i < n; i++) {
    const p = i * 2;
    index.push(p, p + 1, p + 2, p + 1, p + 3, p + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setIndex(index);
  const mesh = new THREE.Mesh(geo, createGlowMaterial(cfg.color, { opacity: cfg.opacity }));
  mesh.name = "angle_arc";
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  const r0 = cfg.radius - cfg.thickness / 2;
  const r1 = cfg.radius + cfg.thickness / 2;
  let last = NaN;
  const set = (angle) => {
    if (angle === last) return;
    last = angle;
    for (let i = 0; i <= n; i++) {
      const t = (angle * i) / n;
      const sx = Math.sin(t);
      const cy = -Math.cos(t);
      const p = i * 6;
      pos[p] = r0 * sx;
      pos[p + 1] = r0 * cy;
      pos[p + 3] = r1 * sx;
      pos[p + 4] = r1 * cy;
    }
    geo.attributes.position.needsUpdate = true;
  };
  set(0.5);
  return { group: mesh, radius: cfg.radius, set };
}
