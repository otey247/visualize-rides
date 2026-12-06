// Color Lock and material tokens for the Ride Studio.
//
// Structure (track, supports, trains, towers, platforms) uses ONLY the four monochrome clay tones.
// Saturated accents are reserved for two things: the parts a step puts in focus, and the invisible
// things a ride is really about — forces, speed, energy, magnetic fields, drive power.

import * as THREE from "three";

export const MONOCHROME_TOKENS = Object.freeze({
  clayLight: 0xf1f0ea,
  clayMid: 0xd6d4cc,
  clayDark: 0x9b9991,
  graphite: 0x4b4e54,
});

export const ACCENT_TOKENS = Object.freeze({
  orange: 0xe05a1e, // drive: chains, tyres, motors, launch thrust
  cobalt: 0x2563eb, // magnetic fields, steady speed, normal g
  ember: 0xef4444, // high g, braking heat, danger limits
  teal: 0x0d9488, // airtime / weightlessness, verified-safe states
  gold: 0xd69624, // stored energy, moderate g, mechanical latches
});

export const EDGE_COLOR = 0x2d3036;
export const EDGE_OPACITY = 0.42;
export const EDGE_DIM_OPACITY = 0.16;
export const EDGE_FOCUS_OPACITY = 0.64;

/** Resolve an accent token name or a raw hex number to a hex number. */
export function accentHex(color, fallback = "orange") {
  if (typeof color === "number") return color;
  return ACCENT_TOKENS[color] ?? ACCENT_TOKENS[fallback];
}

/**
 * Matte-clay PBR material locked to one of the four structural tones.
 * @param {"clayLight"|"clayMid"|"clayDark"|"graphite"} tone
 * @param {{ roughness?: number, metalness?: number, side?: number, flatShading?: boolean }} [opts]
 */
export function createClayMaterial(tone = "clayLight", opts = {}) {
  const hex = MONOCHROME_TOKENS[tone] ?? MONOCHROME_TOKENS.clayLight;
  const graphite = tone === "graphite";
  const mat = new THREE.MeshStandardMaterial({
    color: hex,
    roughness: opts.roughness ?? (graphite ? 0.56 : 0.78),
    metalness: opts.metalness ?? (graphite ? 0.22 : 0.06),
    side: opts.side ?? THREE.FrontSide,
    flatShading: opts.flatShading ?? false,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  mat.userData.tone = tone;
  mat.userData.baseOpacity = 1;
  return mat;
}

/**
 * Unlit saturated material for forces, fields and energy. The stage fades it with reveal and dims it
 * when other parts are in focus, but never repaints it.
 * @param {keyof typeof ACCENT_TOKENS | number} color
 * @param {{ opacity?: number, side?: number, vertexColors?: boolean, depthWrite?: boolean }} [opts]
 */
export function createGlowMaterial(color = "orange", opts = {}) {
  const opacity = opts.opacity ?? 0.9;
  const mat = new THREE.MeshBasicMaterial({
    color: opts.vertexColors ? 0xffffff : accentHex(color),
    transparent: true,
    opacity,
    side: opts.side ?? THREE.DoubleSide,
    vertexColors: opts.vertexColors ?? false,
    depthWrite: opts.depthWrite ?? false,
    toneMapped: false,
  });
  mat.userData.glow = true;
  mat.userData.baseOpacity = opacity;
  return mat;
}

/** Thin architectural contour lines on a solid mesh. */
export function addEdges(mesh, thresholdDeg = 24, opts = {}) {
  const geo = new THREE.EdgesGeometry(mesh.geometry, thresholdDeg);
  const baseOpacity = opts.opacity ?? EDGE_OPACITY;
  const mat = new THREE.LineBasicMaterial({
    color: opts.color ?? EDGE_COLOR,
    transparent: true,
    opacity: baseOpacity,
    depthWrite: false,
  });
  mat.userData.isEdge = true;
  mat.userData.baseOpacity = baseOpacity;
  const lines = new THREE.LineSegments(geo, mat);
  lines.name = `${mesh.name || "solid"}_edges`;
  lines.userData.isEdge = true;
  lines.renderOrder = 2;
  mesh.add(lines);
  return lines;
}

/**
 * Wrap a geometry as a shadow-casting clay solid with contour edges.
 * @param {THREE.BufferGeometry} geometry
 * @param {"clayLight"|"clayMid"|"clayDark"|"graphite"} tone
 * @param {{ edges?: boolean, edgeDeg?: number, name?: string, material?: object }} [opts]
 */
export function solid(geometry, tone = "clayLight", opts = {}) {
  const mesh = new THREE.Mesh(geometry, createClayMaterial(tone, opts.material));
  mesh.name = opts.name ?? "";
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (opts.edges !== false) addEdges(mesh, opts.edgeDeg ?? 24);
  return mesh;
}

/** Dispose every geometry and material under an object (used when a track is rebuilt). */
export function disposeTree(object) {
  object.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    const mats = Array.isArray(child.material) ? child.material : child.material ? [child.material] : [];
    for (const m of mats) m.dispose();
  });
}
