// Pendulum-ride hardware: the pieces a swinging ship, a giant frisbee or a looping pendulum share.
// Geometry helpers for things that curve around a pivot, A-frame towers, a drive tyre that spins and
// glows with the push it gives, and a swing arc that opens to the current amplitude.
//
// Angles follow the physics library (src/sim/pendulum.mjs): measured from straight down, positive
// toward +x, about an axle that runs along z. In the frame whose origin is the pivot, the point at
// angle a and radius r is (r·sin a, −r·cos a).
//
// Exported from the engine index; a scene can also import this file directly.

import * as THREE from "three";
import { mergeGeometries, toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { accentHex, createGlowMaterial, solid } from "./tokens.mjs";
import { glowRing } from "./vectors.mjs";

const DEG = Math.PI / 180;
const UP = new THREE.Vector3(0, 1, 0);

/** Cylinder between two points, as a geometry (for merging many rods into one mesh). */
export function rodGeo(a, b, radius, segments = 14) {
  const pa = new THREE.Vector3(a[0], a[1], a[2]);
  const pb = new THREE.Vector3(b[0], b[1], b[2]);
  const len = Math.max(1e-4, pa.distanceTo(pb));
  const geo = new THREE.CylinderGeometry(radius, radius, len, segments);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, pb.clone().sub(pa).normalize()));
  const mid = pa.add(pb).multiplyScalar(0.5);
  return geo.translate(mid.x, mid.y, mid.z);
}

/**
 * A band swept around the pivot: the solid between two radii from angle `from` to `to`, `z0`…`z1`
 * across the axle. `inner` and `outer` are radii in metres or functions of the angle, so a hull's
 * rail can rise toward bow and stern. Curved faces are smooth; the rims keep a crisp edge.
 * @param {{ inner: number | ((a: number) => number), outer: number | ((a: number) => number),
 *           from: number, to: number, z0: number, z1: number, segments?: number }} o
 */
export function arcBandGeo({ inner, outer, from, to, z0, z1, segments }) {
  const n = segments ?? Math.max(3, Math.ceil(Math.abs(to - from) / (2.5 * DEG)));
  const rIn = typeof inner === "function" ? inner : () => inner;
  const rOut = typeof outer === "function" ? outer : () => outer;
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = from + ((to - from) * i) / n;
    const r = rOut(a);
    pts.push(new THREE.Vector2(r * Math.sin(a), -r * Math.cos(a)));
  }
  for (let i = n; i >= 0; i--) {
    const a = from + ((to - from) * i) / n;
    const r = rIn(a);
    pts.push(new THREE.Vector2(r * Math.sin(a), -r * Math.cos(a)));
  }
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: Math.abs(z1 - z0), bevelEnabled: false, steps: 1 });
  geo.translate(0, 0, Math.min(z0, z1));
  geo.clearGroups();
  return toCreasedNormals(geo, 40 * DEG);
}

/** Merge geometries into one, whether or not they carry an index (extrusions do not, boxes do). */
export function mergeGeo(geometries) {
  const flat = geometries.map((g) => (g.index ? g.toNonIndexed() : g));
  const merged = mergeGeometries(flat, false);
  for (const g of geometries) g.dispose();
  for (const g of flat) g.dispose();
  return merged;
}

/** A clay solid from a list of geometries of any kind (one draw call, contour edges). */
export function clayFrom(geometries, tone = "clayLight", { edgeDeg = 32, name = "" } = {}) {
  return solid(mergeGeo(geometries), tone, { edgeDeg, name });
}

/**
 * Swap the geometry of a solid made with `solid()` / `mergedSolid()` / `clayFrom()` and refresh its
 * contour edges. Materials are kept, so a registered part needs no `refreshPart()`.
 */
export function swapSolid(mesh, geometry, edgeDeg = 32) {
  mesh.geometry.dispose();
  mesh.geometry = geometry;
  for (const child of mesh.children) {
    if (child.userData.isEdge && child.isLineSegments) {
      child.geometry.dispose();
      child.geometry = new THREE.EdgesGeometry(geometry, edgeDeg);
    }
  }
  return mesh;
}

/**
 * Geometries for a pair of A-frame towers carrying an axle along z at `height`: four splayed legs,
 * foot pads and the two bearing blocks. Merge them with `clayFrom()`.
 * @param {{ height: number, spread: number, depth: number, splay?: number, legRadius?: number }} o
 *   spread  distance between the feet of one tower along x;  depth  distance between the towers along z
 */
export function aFrameGeos({ height, spread, depth, splay = 1.1, legRadius = 0.3 }) {
  const geos = [];
  const half = depth / 2;
  for (const side of [-1, 1]) {
    const z = side * half;
    const zFoot = side * (half + splay);
    for (const dir of [-1, 1]) {
      geos.push(rodGeo([dir * 0.35, height - 0.15, z], [(dir * spread) / 2, 0.25, zFoot], legRadius, 16));
      geos.push(new THREE.BoxGeometry(1.5, 0.3, 1.5).translate((dir * spread) / 2, 0.15, zFoot));
    }
    // Bearing block and its cap.
    geos.push(new THREE.BoxGeometry(1.5, 1.1, 0.7).translate(0, height, z));
    geos.push(new THREE.CylinderGeometry(0.62, 0.62, 0.78, 20).rotateX(Math.PI / 2).translate(0, height, z));
  }
  return geos;
}

/**
 * A chunky friction-drive tyre on a stub axle along z, centred on the origin of its group. Tread
 * lugs and hub bolts make the spin readable; a glow band and contact patch carry the push level.
 * `update(spin, level, color)`: spin in radians about +z, level 0–1, color an accent name.
 * @param {{ radius?: number, width?: number, lugs?: number }} [o]
 */
export function driveTyre(o = {}) {
  const cfg = { radius: 0.85, width: 0.9, lugs: 14, ...o };
  const R = cfg.radius;
  const W = cfg.width;
  const group = new THREE.Group();
  group.name = "drive_tyre";
  const wheel = new THREE.Group();
  wheel.name = "wheel";
  group.add(wheel);

  const zCyl = (r, len, seg = 28) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);
  const rubber = [zCyl(R * 0.93, W)];
  for (let i = 0; i < cfg.lugs; i++) {
    const a = (i / cfg.lugs) * Math.PI * 2;
    rubber.push(new THREE.BoxGeometry(R * 0.2, R * 0.3, W * 1.02).translate(0, R * 0.86, 0).rotateZ(a));
  }
  wheel.add(clayFrom(rubber, "graphite", { edgeDeg: 34, name: "tyre_rubber" }));

  const hub = [zCyl(R * 0.52, W * 1.08, 24), zCyl(R * 0.2, W * 1.3, 16)];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    hub.push(new THREE.BoxGeometry(R * 0.13, R * 0.3, W * 1.14).translate(0, R * 0.3, 0).rotateZ(a));
  }
  wheel.add(clayFrom(hub, "clayLight", { edgeDeg: 34, name: "tyre_hub" }));

  // Glow: a band around the tread and a hot contact patch on the crown (the patch does not spin).
  const glow = createGlowMaterial("orange", { opacity: 0.6 });
  glow.userData.level = 0;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.035, R * 1.035, W * 0.72, 40, 1, true).rotateX(Math.PI / 2), glow);
  band.renderOrder = 3;
  wheel.add(band);
  const patch = new THREE.Mesh(new THREE.BoxGeometry(R * 0.9, 0.09, W * 1.05), glow);
  patch.position.y = R * 1.01;
  patch.renderOrder = 3;
  group.add(patch);

  return {
    group,
    wheel,
    material: glow,
    radius: R,
    update(spin, level = 0, color = "orange") {
      wheel.rotation.z = spin;
      glow.userData.level = Math.max(0, Math.min(1, level));
      glow.color.setHex(accentHex(color));
    },
  };
}

/**
 * The arc a pendulum sweeps, opened symmetrically about straight down to the current amplitude.
 * Lies in the plane perpendicular to the axle; position it at the pivot. `set(amplitude)` (rad) and
 * `setRadius(r)` allocate nothing, so both are safe every frame.
 * @param {{ radius: number, maxAngle?: number, thickness?: number, color?: string, opacity?: number }} o
 */
export function swingArc({ radius, maxAngle = 100 * DEG, thickness = 0.16, color = "gold", opacity = 0.75 }) {
  const SEGMENTS = 96; // glowRing's theta segments
  const mesh = glowRing({ radius: 1, thickness: thickness / radius, arc: 2 * maxAngle, color, opacity, axis: "z" });
  mesh.rotation.z = -Math.PI / 2 - maxAngle; // ring angle 0 → the −maxAngle end of the swing
  mesh.scale.setScalar(radius);
  mesh.frustumCulled = false;
  const api = {
    group: mesh,
    material: mesh.material,
    set(amplitude) {
      const a = Math.max(0, Math.min(maxAngle, Math.abs(amplitude)));
      const first = Math.floor((SEGMENTS * (maxAngle - a)) / (2 * maxAngle));
      const count = Math.max(0, SEGMENTS - 2 * first);
      mesh.geometry.setDrawRange(first * 6, a > 1e-4 ? count * 6 : 0);
    },
    setRadius(r) {
      mesh.scale.setScalar(r);
    },
  };
  api.set(maxAngle);
  return api;
}

/** A thin glowing rod between two points that can be re-aimed without allocating (angle spokes, plumb lines). */
export function glowRod({ radius = 0.05, color = "cobalt", opacity = 0.7 } = {}) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 1, 8), createGlowMaterial(color, { opacity }));
  mesh.renderOrder = 3;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  return {
    group: mesh,
    material: mesh.material,
    set(from, to) {
      a.set(from[0], from[1], from[2]);
      b.set(to[0], to[1], to[2]);
      const len = Math.max(1e-4, a.distanceTo(b));
      mesh.quaternion.setFromUnitVectors(UP, b.sub(a).normalize());
      mesh.position.copy(a).addScaledVector(b, len / 2);
      mesh.scale.set(1, len, 1);
    },
  };
}
