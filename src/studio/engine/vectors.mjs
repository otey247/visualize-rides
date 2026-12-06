// Force and velocity arrows. Unlit accent color, sized in metres; the scene decides the scale
// (e.g. 1.6 m of arrow per g) and calls `set()` every frame.

import * as THREE from "three";
import { accentHex, createGlowMaterial } from "./tokens.mjs";

const UP = new THREE.Vector3(0, 1, 0);
const dirVec = new THREE.Vector3();

/**
 * @param {{ color?: string|number, radius?: number, headLength?: number, headRadius?: number, opacity?: number }} [o]
 */
export function vectorArrow(o = {}) {
  const cfg = { color: "orange", radius: 0.13, headLength: 0.85, headRadius: 0.34, opacity: 0.96, ...o };
  // `group` is what a scene registers as a part, so the stage owns its visibility (reveal). The
  // arrow hides itself at zero length through the inner `body`, which the stage never touches.
  const group = new THREE.Group();
  group.name = "vector_arrow";
  const body = new THREE.Group();
  const mat = createGlowMaterial(cfg.color, { opacity: cfg.opacity, side: THREE.FrontSide, depthWrite: true });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 12).translate(0, 0.5, 0), mat);
  const head = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 16).translate(0, 0.5, 0), mat);
  shaft.renderOrder = 5;
  head.renderOrder = 5;
  body.add(shaft, head);
  group.add(body);
  body.visible = false;

  return {
    group,
    material: mat,
    /**
     * @param {number[]} origin  world position of the tail
     * @param {number[]} dir     direction (need not be unit length)
     * @param {number} length    metres; negative flips the arrow
     */
    set(origin, dir, length) {
      const len = Math.abs(length);
      if (!(len > 0.03)) {
        body.visible = false;
        return;
      }
      body.visible = true;
      dirVec.set(dir[0], dir[1], dir[2]);
      if (dirVec.lengthSq() < 1e-10) dirVec.set(0, 1, 0);
      dirVec.normalize();
      if (length < 0) dirVec.negate();
      group.position.set(origin[0], origin[1], origin[2]);
      group.quaternion.setFromUnitVectors(UP, dirVec);
      const headLen = Math.min(cfg.headLength, len * 0.55);
      const k = headLen / cfg.headLength;
      shaft.scale.set(cfg.radius, Math.max(1e-3, len - headLen), cfg.radius);
      head.position.y = len - headLen;
      head.scale.set(cfg.headRadius * Math.max(0.45, k), headLen, cfg.headRadius * Math.max(0.45, k));
    },
    hide() {
      body.visible = false;
    },
    setColor(color) {
      mat.color.setHex(accentHex(color));
    },
  };
}

/**
 * A flat ring or arc lying in the plane perpendicular to `axis` — orbit paths, swing arcs, rotation cues.
 * @param {{ radius: number, thickness?: number, arc?: number, color?: string|number, opacity?: number, axis?: "x"|"y"|"z" }} o
 */
export function glowRing({ radius, thickness = 0.12, arc = Math.PI * 2, color = "cobalt", opacity = 0.7, axis = "y" }) {
  const geo = new THREE.RingGeometry(Math.max(0.01, radius - thickness / 2), radius + thickness / 2, 96, 1, 0, arc);
  if (axis === "y") geo.rotateX(-Math.PI / 2);
  else if (axis === "x") geo.rotateY(Math.PI / 2);
  const mesh = new THREE.Mesh(geo, createGlowMaterial(color, { opacity }));
  mesh.renderOrder = 3;
  return mesh;
}

/** A glowing dot (e.g. the tracked rider, a pivot, a centre of rotation). */
export function glowDot({ radius = 0.3, color = "orange", opacity = 1 } = {}) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 16, 12), createGlowMaterial(color, { opacity, side: THREE.FrontSide, depthWrite: true }));
  mesh.renderOrder = 5;
  return mesh;
}

/**
 * Polyline that is rewritten every frame (swing trails, chains, cables shown as energy paths).
 * `line.setPoints(flatArray, count)`.
 */
export function glowLine({ maxPoints = 256, color = "cobalt", opacity = 0.9 } = {}) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(maxPoints * 3);
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setDrawRange(0, 0);
  const mat = new THREE.LineBasicMaterial({ color: accentHex(color), transparent: true, opacity, depthWrite: false, toneMapped: false });
  mat.userData.glow = true;
  mat.userData.baseOpacity = opacity;
  const line = new THREE.Line(geo, mat);
  line.frustumCulled = false;
  line.renderOrder = 4;
  return {
    group: line,
    setPoints(points, count = points.length / 3) {
      const n = Math.min(maxPoints, count);
      pos.set(points.length > n * 3 ? points.subarray(0, n * 3) : points);
      geo.attributes.position.needsUpdate = true;
      geo.setDrawRange(0, n);
    },
  };
}
