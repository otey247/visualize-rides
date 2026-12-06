// Generic clay solids used to assemble rides: boxes, struts between two points, cylinders, tubes
// along a path, and the model-maker's plinth every ride stands on.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { addEdges, createClayMaterial, solid } from "./tokens.mjs";

const UP = new THREE.Vector3(0, 1, 0);
const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();

const v3 = (p) => (p.isVector3 ? p : new THREE.Vector3(p[0], p[1], p[2]));

/**
 * Axis-aligned box centred at `at`.
 * @param {{ size: [number, number, number], at?: number[], tone?: string, edges?: boolean, name?: string }} o
 */
export function box({ size, at = [0, 0, 0], tone = "clayLight", edges = true, name = "" }) {
  const mesh = solid(new THREE.BoxGeometry(size[0], size[1], size[2]), tone, { edges, name });
  mesh.position.set(at[0], at[1], at[2]);
  return mesh;
}

/**
 * Cylinder with its axis along `axis` ("x" | "y" | "z"), centred at `at`.
 * @param {{ radius: number, radiusTop?: number, length: number, at?: number[], axis?: "x"|"y"|"z", tone?: string, segments?: number, edges?: boolean, name?: string }} o
 */
export function cylinder({ radius, radiusTop, length, at = [0, 0, 0], axis = "y", tone = "clayMid", segments = 28, edges = true, name = "" }) {
  const geo = new THREE.CylinderGeometry(radiusTop ?? radius, radius, length, segments);
  if (axis === "x") geo.rotateZ(-Math.PI / 2);
  else if (axis === "z") geo.rotateX(Math.PI / 2);
  const mesh = solid(geo, tone, { edges, edgeDeg: 40, name });
  mesh.position.set(at[0], at[1], at[2]);
  return mesh;
}

/**
 * Round strut between two points (support legs, pendulum arms, braces, axles).
 * @param {number[]|THREE.Vector3} a
 * @param {number[]|THREE.Vector3} b
 * @param {number} radius
 * @param {string} [tone]
 * @param {{ segments?: number, edges?: boolean, name?: string }} [o]
 */
export function strut(a, b, radius, tone = "clayMid", o = {}) {
  const pa = v3(a);
  const pb = v3(b);
  const len = Math.max(1e-4, pa.distanceTo(pb));
  const geo = new THREE.CylinderGeometry(radius, radius, len, o.segments ?? 14);
  const mesh = solid(geo, tone, { edges: o.edges ?? false, name: o.name ?? "" });
  mesh.position.copy(pa).add(pb).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP, tmpA.copy(pb).sub(pa).normalize());
  return mesh;
}

/** Re-aim an existing strut (or any unit-Y-axis mesh built for length `baseLength`) between two points. */
export function aimStrut(mesh, a, b, baseLength) {
  const pa = v3(a);
  const pb = v3(b);
  const len = Math.max(1e-4, pa.distanceTo(pb));
  mesh.position.copy(pa).add(pb).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP, tmpA.copy(pb).sub(pa).normalize());
  mesh.scale.set(1, len / baseLength, 1);
}

/**
 * Many struts in one draw call. `segments` is an array of [a, b] point pairs.
 * @param {Array<[number[], number[]]>} segments
 * @param {number} radius
 * @param {string} [tone]
 */
export function strutField(segments, radius, tone = "clayMid", { radialSegments = 10, material = null } = {}) {
  const geo = new THREE.CylinderGeometry(1, 1, 1, radialSegments);
  const mesh = new THREE.InstancedMesh(geo, material ?? createClayMaterial(tone), Math.max(1, segments.length));
  mesh.count = segments.length;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const m = new THREE.Matrix4();
  const s = new THREE.Vector3();
  segments.forEach(([a, b], i) => {
    tmpA.set(a[0], a[1], a[2]);
    tmpB.set(b[0], b[1], b[2]);
    const len = Math.max(1e-4, tmpA.distanceTo(tmpB));
    const mid = tmpA.clone().add(tmpB).multiplyScalar(0.5);
    tmpQ.setFromUnitVectors(UP, tmpB.sub(tmpA).normalize());
    m.compose(mid, tmpQ, s.set(radius, len, radius));
    mesh.setMatrixAt(i, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/**
 * Smooth tube through a list of points (cables, hoses, hand rails).
 * @param {number[][]} points
 * @param {number} radius
 * @param {string} [tone]
 */
export function tubeAlong(points, radius, tone = "graphite", { closed = false, radialSegments = 10, tension = 0.5 } = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map(v3), closed, "centripetal", tension);
  const geo = new THREE.TubeGeometry(curve, Math.max(8, points.length * 8), radius, radialSegments, closed);
  return solid(geo, tone, { edges: false });
}

/**
 * The model-maker's base: a low rounded slab whose top face is ground level (y = `top`).
 * Every ride stands on one so shadows land on something and the model reads as an object.
 * @param {{ size: [number, number], center?: [number, number], top?: number, thickness?: number, corner?: number, tone?: string }} o
 */
export function plinth({ size, center = [0, 0], top = 0, thickness = 1.2, corner = 3, tone = "clayMid" }) {
  const [w, d] = size;
  const r = Math.min(corner, w / 2, d / 2);
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2 + r, -d / 2);
  shape.lineTo(w / 2 - r, -d / 2);
  shape.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + r);
  shape.lineTo(w / 2, d / 2 - r);
  shape.quadraticCurveTo(w / 2, d / 2, w / 2 - r, d / 2);
  shape.lineTo(-w / 2 + r, d / 2);
  shape.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - r);
  shape.lineTo(-w / 2, -d / 2 + r);
  shape.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + r, -d / 2);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: 10 });
  geo.rotateX(Math.PI / 2); // extrude downward from the top face
  const mesh = new THREE.Mesh(geo, createClayMaterial(tone, { roughness: 0.92, metalness: 0 }));
  mesh.name = "plinth";
  mesh.position.set(center[0], top, center[1]);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  addEdges(mesh, 30, { opacity: 0.3 });
  return mesh;
}

/**
 * Geometry builders for `mergedSolid` — each returns a transformed BufferGeometry.
 * `boxGeo([sx, sy, sz], [x, y, z])`, `cylGeo(radius, length, [x, y, z], axis)`, `ballGeo(radius, [x, y, z])`.
 */
export function boxGeo(size, at = [0, 0, 0]) {
  return new THREE.BoxGeometry(size[0], size[1], size[2]).translate(at[0], at[1], at[2]);
}
export function cylGeo(radius, length, at = [0, 0, 0], axis = "y", segments = 16) {
  const geo = new THREE.CylinderGeometry(radius, radius, length, segments);
  if (axis === "x") geo.rotateZ(-Math.PI / 2);
  else if (axis === "z") geo.rotateX(Math.PI / 2);
  return geo.translate(at[0], at[1], at[2]);
}
export function ballGeo(radius, at = [0, 0, 0], segments = 14) {
  return new THREE.SphereGeometry(radius, segments, Math.max(8, Math.round(segments * 0.7))).translate(at[0], at[1], at[2]);
}

/**
 * Merge many small geometries into one clay solid (one draw call) — use it for vehicles and
 * machinery built from lots of little boxes and wheels.
 * @param {THREE.BufferGeometry[]} geometries
 * @param {string} [tone]
 * @param {{ edges?: boolean, edgeDeg?: number, name?: string, material?: THREE.Material }} [o]
 */
export function mergedSolid(geometries, tone = "clayLight", o = {}) {
  const merged = mergeGeometries(geometries, false);
  for (const g of geometries) g.dispose();
  const mesh = new THREE.Mesh(merged, o.material ?? createClayMaterial(tone));
  mesh.name = o.name ?? "";
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (o.edges !== false) addEdges(mesh, o.edgeDeg ?? 30);
  return mesh;
}

/** Group helper: `group("name", meshA, meshB)`. */
export function group(name, ...children) {
  const g = new THREE.Group();
  g.name = name;
  for (const c of children) if (c) g.add(c);
  return g;
}
