// Track hardware drawn straight from the physics Track table (src/sim/track.mjs):
// rails + spine + ties, supports, station, chain lift, launch motors, brake fins, glow ribbons and
// the g-force comb. Every primitive returns a handle with `group` (add it to a registered part) and,
// where the shape can change with a slider, `rebuild(track)`.

import * as THREE from "three";
import { frameAt } from "../../sim/track.mjs";
import { strutField } from "./solids.mjs";
import { ACCENT_TOKENS, accentHex, addEdges, createClayMaterial, createGlowMaterial, solid } from "./tokens.mjs";

const UP = new THREE.Vector3(0, 1, 0);

/** Evenly spaced distances over [from, to] (or the whole track). */
function sectionSamples(track, from, to, spacing) {
  const full = from == null && to == null;
  const a = from ?? 0;
  const b = to ?? track.length;
  const len = Math.max(1e-6, b - a);
  const n = Math.max(2, Math.round(len / spacing));
  const closedLoop = full && track.closed;
  const count = closedLoop ? n : n + 1;
  const list = new Array(count);
  for (let i = 0; i < count; i++) list[i] = a + (len * i) / n;
  return { list, closedLoop };
}

const offsetPoint = (f, right, up, forward = 0) => [
  f.p[0] + f.r[0] * right + f.u[0] * up + f.t[0] * forward,
  f.p[1] + f.r[1] * right + f.u[1] * up + f.t[1] * forward,
  f.p[2] + f.r[2] * right + f.u[2] * up + f.t[2] * forward,
];

/** Sweep a round (or `radial`-sided) section along precomputed frames. */
function sweepGeometry(frames, right, up, radius, radial, closedLoop, twist = 0) {
  const rings = frames.length;
  const pos = new Float32Array(rings * radial * 3);
  const nor = new Float32Array(rings * radial * 3);
  for (let i = 0; i < rings; i++) {
    const f = frames[i];
    const c = offsetPoint(f, right, up);
    for (let j = 0; j < radial; j++) {
      const a = twist + (j / radial) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const o = (i * radial + j) * 3;
      for (let k = 0; k < 3; k++) {
        const n = f.r[k] * ca + f.u[k] * sa;
        nor[o + k] = n;
        pos[o + k] = c[k] + n * radius;
      }
    }
  }
  const segs = closedLoop ? rings : rings - 1;
  const index = [];
  for (let i = 0; i < segs; i++) {
    const a = i * radial;
    const b = ((i + 1) % rings) * radial;
    for (let j = 0; j < radial; j++) {
      const j2 = (j + 1) % radial;
      index.push(a + j, b + j, a + j2, a + j2, b + j, b + j2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  geo.setIndex(index);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Tubular steel track: two running rails on a spine with V-ties.
 * The track centreline is the midpoint between the two rail centres.
 *
 * @param {import("../../sim/track.mjs").Track} track
 * @param {{ gauge?: number, railRadius?: number, spine?: "tube"|"box"|"none", spineRadius?: number, spineDrop?: number,
 *           tieSpacing?: number, spacing?: number, from?: number, to?: number,
 *           railTone?: string, spineTone?: string, tieTone?: string }} [opts]
 */
export function trackRails(track, opts = {}) {
  const o = {
    gauge: 1.2,
    railRadius: 0.11,
    spine: "tube",
    spineRadius: 0.27,
    spineDrop: 0.62,
    tieSpacing: 1.3,
    spacing: 0.5,
    from: null,
    to: null,
    railTone: "graphite",
    spineTone: "clayLight",
    tieTone: "clayMid",
    ...opts,
  };
  const group = new THREE.Group();
  group.name = "track_rails";
  const railMat = createClayMaterial(o.railTone, { roughness: 0.48, metalness: 0.32 });
  const spineMat = createClayMaterial(o.spineTone, { flatShading: o.spine === "box" });
  const tieMat = createClayMaterial(o.tieTone);
  const mkMesh = (mat) => {
    const m = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
  const left = mkMesh(railMat);
  const right = mkMesh(railMat);
  const spine = o.spine === "none" ? null : mkMesh(spineMat);
  let ties = null;

  const rebuild = (next, range = {}) => {
    const from = range.from ?? o.from;
    const to = range.to ?? o.to;
    const { list, closedLoop } = sectionSamples(next, from, to, o.spacing);
    const frames = list.map((s) => frameAt(next, s));
    left.geometry.dispose();
    right.geometry.dispose();
    left.geometry = sweepGeometry(frames, -o.gauge / 2, 0, o.railRadius, 10, closedLoop);
    right.geometry = sweepGeometry(frames, o.gauge / 2, 0, o.railRadius, 10, closedLoop);
    if (spine) {
      spine.geometry.dispose();
      spine.geometry =
        o.spine === "box"
          ? sweepGeometry(frames, 0, -o.spineDrop, o.spineRadius * 1.25, 4, closedLoop, Math.PI / 4)
          : sweepGeometry(frames, 0, -o.spineDrop, o.spineRadius, 12, closedLoop);
    }
    if (ties) {
      group.remove(ties);
      ties.geometry.dispose();
      ties = null;
    }
    if (spine && o.tieSpacing > 0) {
      const tieStations = sectionSamples(next, from ?? 0, to ?? next.length, o.tieSpacing).list;
      const segs = [];
      for (const s of tieStations) {
        const f = frameAt(next, s);
        const hub = offsetPoint(f, 0, -o.spineDrop + o.spineRadius * 0.6);
        segs.push([hub, offsetPoint(f, -o.gauge / 2, 0)], [hub, offsetPoint(f, o.gauge / 2, 0)]);
      }
      ties = strutField(segs, o.railRadius * 0.55, o.tieTone, { radialSegments: 6, material: tieMat });
      group.add(ties);
    }
  };
  rebuild(track);
  return { group, rebuild, options: o };
}

/**
 * Supports from the spine down to the ground: single columns for low track, A-frames for tall track.
 * Inverted or steeply banked track is skipped — brace loops by hand with `extra`.
 *
 * @param {import("../../sim/track.mjs").Track} track
 * @param {{ spacing?: number, groundY?: number, minHeight?: number, radius?: number, aframeAbove?: number, splay?: number,
 *           spineDrop?: number, from?: number, to?: number, skip?: Array<[number, number]>,
 *           extra?: Array<{ s: number, foot: [number, number] }> | ((track) => Array<{ s: number, foot: [number, number] }>),
 *           tone?: string }} [opts]
 * `extra` adds hand-placed legs from the spine at distance `s` to a ground point `[x, z]`; pass a
 * function to recompute them whenever the track is rebuilt.
 */
export function trackSupports(track, opts = {}) {
  const o = {
    spacing: 9,
    groundY: 0,
    minHeight: 1.4,
    radius: 0.24,
    aframeAbove: 9,
    splay: 0.2,
    spineDrop: 0.62,
    from: null,
    to: null,
    skip: [],
    extra: [],
    tone: "clayDark",
    ...opts,
  };
  const group = new THREE.Group();
  group.name = "track_supports";
  const legMat = createClayMaterial(o.tone);
  const footMat = createClayMaterial("graphite");
  let legs = null;
  let feet = null;

  const rebuild = (next) => {
    for (const m of [legs, feet]) {
      if (m) {
        group.remove(m);
        m.geometry.dispose();
      }
    }
    const segs = [];
    const footPts = [];
    const a = o.from ?? 0;
    const b = o.to ?? next.length;
    const count = Math.max(1, Math.round((b - a) / o.spacing));
    for (let i = 0; i < count; i++) {
      const s = a + ((i + 0.5) * (b - a)) / count;
      if (o.skip.some(([s0, s1]) => s >= s0 && s <= s1)) continue;
      const f = frameAt(next, s);
      if (f.u[1] < 0.3) continue;
      const top = offsetPoint(f, 0, -o.spineDrop);
      const h = top[1] - o.groundY;
      if (h < o.minHeight) continue;
      if (h > o.aframeAbove) {
        const hr = new THREE.Vector3(f.r[0], 0, f.r[2]);
        if (hr.lengthSq() < 1e-6) hr.set(0, 0, 1);
        hr.normalize().multiplyScalar(h * o.splay);
        for (const sign of [-1, 1]) {
          const foot = [top[0] + hr.x * sign, o.groundY, top[2] + hr.z * sign];
          segs.push([top, foot]);
          footPts.push(foot);
        }
      } else {
        const foot = [top[0], o.groundY, top[2]];
        segs.push([top, foot]);
        footPts.push(foot);
      }
    }
    for (const e of typeof o.extra === "function" ? o.extra(next) : o.extra) {
      const f = frameAt(next, e.s);
      const top = offsetPoint(f, 0, -o.spineDrop); // the spine, which is on the outside of an inversion
      const foot = [e.foot[0], o.groundY, e.foot[1]];
      segs.push([top, foot]);
      footPts.push(foot);
    }
    legs = strutField(segs, o.radius, o.tone, { radialSegments: 10, material: legMat });
    group.add(legs);
    const pad = o.radius * 2.6;
    feet = new THREE.InstancedMesh(new THREE.BoxGeometry(pad * 2, 0.3, pad * 2), footMat, Math.max(1, footPts.length));
    feet.count = footPts.length;
    feet.castShadow = true;
    feet.receiveShadow = true;
    const m = new THREE.Matrix4();
    footPts.forEach((p, i) => feet.setMatrixAt(i, m.makeTranslation(p[0], p[1] + 0.15, p[2])));
    feet.instanceMatrix.needsUpdate = true;
    feet.computeBoundingSphere();
    group.add(feet);
  };
  rebuild(track);
  return { group, rebuild, options: o };
}

/**
 * Station: platforms either side of a straight, level stretch of track, with an optional canopy.
 * @param {import("../../sim/track.mjs").Track} track
 * @param {{ from: number, to: number, groundY?: number, gauge?: number, width?: number, canopy?: boolean, tone?: string }} o
 */
export function stationPlatform(track, o) {
  const cfg = { groundY: 0, gauge: 1.2, width: 2.6, canopy: true, tone: "clayLight", ...o };
  const group = new THREE.Group();
  group.name = "station";
  const a = frameAt(track, cfg.from);
  const b = frameAt(track, cfg.to);
  const mid = frameAt(track, (cfg.from + cfg.to) / 2);
  const length = Math.hypot(b.p[0] - a.p[0], b.p[2] - a.p[2]);
  group.position.set(mid.p[0], 0, mid.p[2]);
  group.rotation.y = Math.atan2(-mid.t[2], mid.t[0]);
  const deck = mid.p[1] + 0.42; // platform top, level with the car floor
  const slabH = Math.max(0.5, deck - cfg.groundY);
  const offset = cfg.gauge / 2 + 0.62 + cfg.width / 2;
  for (const side of [-1, 1]) {
    const slab = solid(new THREE.BoxGeometry(length, slabH, cfg.width), cfg.tone);
    slab.position.set(0, cfg.groundY + slabH / 2, side * offset);
    group.add(slab);
  }
  if (cfg.canopy) {
    const roofY = deck + 3.4;
    const roof = solid(new THREE.BoxGeometry(length * 0.92, 0.22, offset * 2 + cfg.width + 0.8), "clayMid");
    roof.position.set(0, roofY, 0);
    group.add(roof);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = solid(new THREE.CylinderGeometry(0.11, 0.11, roofY - deck, 10), "clayDark", { edges: false });
        post.position.set(sx * length * 0.42, deck + (roofY - deck) / 2, sz * (offset + cfg.width / 2 - 0.3));
        group.add(post);
      }
    }
  }
  return { group };
}

/**
 * Chain lift: a moving chain in a trough between the rails, plus the anti-rollback rack beside it.
 * Call `update(dt, chainSpeed)` every frame.
 * @param {import("../../sim/track.mjs").Track} track
 * @param {{ from: number, to: number, pitch?: number, rack?: boolean }} o
 */
export function chainLift(track, o) {
  const cfg = { pitch: 0.75, rack: true, ...o };
  const group = new THREE.Group();
  group.name = "chain_lift";
  const troughMat = createClayMaterial("clayDark");
  const trough = new THREE.Mesh(new THREE.BufferGeometry(), troughMat);
  trough.receiveShadow = true;
  group.add(trough);
  const linkMat = createClayMaterial("graphite", { roughness: 0.4, metalness: 0.45 });
  const linkGeo = new THREE.BoxGeometry(0.46, 0.1, 0.2);
  let links = null;
  let rack = null;
  let current = track;
  let range = { from: cfg.from, to: cfg.to };
  let phase = 0;
  const m = new THREE.Matrix4();
  const basis = new THREE.Matrix4();

  const placeAlong = (mesh, i, s, right, up) => {
    const f = frameAt(current, s);
    const p = offsetPoint(f, right, up);
    basis.set(f.t[0], f.u[0], f.r[0], p[0], f.t[1], f.u[1], f.r[1], p[1], f.t[2], f.u[2], f.r[2], p[2], 0, 0, 0, 1);
    mesh.setMatrixAt(i, m.copy(basis));
  };

  const rebuild = (next, r = {}) => {
    current = next;
    range = { from: r.from ?? range.from, to: r.to ?? range.to };
    const frames = sectionSamples(next, range.from, range.to, 0.6).list.map((s) => frameAt(next, s));
    trough.geometry.dispose();
    trough.geometry = sweepGeometry(frames, 0, -0.14, 0.13, 4, false, Math.PI / 4);
    for (const mesh of [links, rack]) {
      if (mesh) {
        group.remove(mesh);
        if (mesh !== links) mesh.geometry.dispose();
      }
    }
    const len = range.to - range.from;
    const n = Math.max(2, Math.floor(len / cfg.pitch));
    links = new THREE.InstancedMesh(linkGeo, linkMat, n);
    links.castShadow = true;
    group.add(links);
    if (cfg.rack) {
      const teeth = Math.max(2, Math.floor(len / 0.5));
      rack = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.12, 0.09), troughMat, teeth);
      for (let i = 0; i < teeth; i++) placeAlong(rack, i, range.from + ((i + 0.5) * len) / teeth, 0.3, -0.04);
      rack.instanceMatrix.needsUpdate = true;
      group.add(rack);
    }
    update(0, 0);
  };

  const update = (dt, speed = 0) => {
    if (!links) return;
    const len = range.to - range.from;
    const n = links.count;
    const spacing = len / n;
    phase = (phase + speed * dt) % spacing;
    if (phase < 0) phase += spacing;
    for (let i = 0; i < n; i++) placeAlong(links, i, range.from + i * spacing + phase, 0, -0.04);
    links.instanceMatrix.needsUpdate = true;
  };

  rebuild(track);
  return { group, rebuild, update };
}

const RIBBON_VERT = /* glsl */ `
  attribute float aS;
  attribute float aV;
  varying float vS;
  varying float vV;
  void main() {
    vS = aS;
    vV = aV;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const RIBBON_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uPhase;
  uniform float uWave;
  uniform float uFloor;
  varying float vS;
  varying float vV;
  void main() {
    float edge = 1.0 - pow(abs(vV * 2.0 - 1.0), 3.0);
    float wave = uWave > 0.0 ? uFloor + (1.0 - uFloor) * pow(0.5 + 0.5 * sin(vS * uWave - uPhase), 3.0) : 1.0;
    gl_FragColor = vec4(uColor, uOpacity * edge * wave);
  }
`;

/**
 * Glowing ribbon laid along a stretch of track — magnetic fields, brake heat, block-zone state.
 * Set `ribbon.level` (0..1+) for intensity, `ribbon.setColor(...)`, and for a travelling wave pass
 * `wavelength` then advance it with `ribbon.update(dt, speed)`.
 *
 * @param {import("../../sim/track.mjs").Track} track
 * @param {{ from: number, to: number, width?: number, up?: number, right?: number, color?: string|number,
 *           opacity?: number, wavelength?: number, floor?: number, upright?: boolean }} o
 */
export function trackRibbon(track, o) {
  const cfg = { width: 0.8, up: 0.3, right: 0, color: "cobalt", opacity: 0.8, wavelength: 0, floor: 0.12, upright: false, ...o };
  const mat = new THREE.ShaderMaterial({
    vertexShader: RIBBON_VERT,
    fragmentShader: RIBBON_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(accentHex(cfg.color)) },
      uOpacity: { value: cfg.opacity },
      uPhase: { value: 0 },
      uWave: { value: cfg.wavelength > 0 ? (Math.PI * 2) / cfg.wavelength : 0 },
      uFloor: { value: cfg.floor },
    },
  });
  mat.userData.glow = true;
  mat.userData.baseOpacity = cfg.opacity;
  mat.userData.level = 1;
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  mesh.name = "track_ribbon";
  mesh.renderOrder = 3;
  let range = { from: cfg.from, to: cfg.to };

  const rebuild = (next, r = {}) => {
    range = { from: r.from ?? range.from, to: r.to ?? range.to };
    const list = sectionSamples(next, range.from, range.to, 0.5).list;
    const pos = new Float32Array(list.length * 6);
    const aS = new Float32Array(list.length * 2);
    const aV = new Float32Array(list.length * 2);
    const index = [];
    list.forEach((s, i) => {
      const f = frameAt(next, s);
      const half = cfg.width / 2;
      const a = cfg.upright ? offsetPoint(f, cfg.right, cfg.up - half) : offsetPoint(f, cfg.right - half, cfg.up);
      const b = cfg.upright ? offsetPoint(f, cfg.right, cfg.up + half) : offsetPoint(f, cfg.right + half, cfg.up);
      pos.set(a, i * 6);
      pos.set(b, i * 6 + 3);
      aS[i * 2] = aS[i * 2 + 1] = s - range.from;
      aV[i * 2] = 0;
      aV[i * 2 + 1] = 1;
      if (i < list.length - 1) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    });
    mesh.geometry.dispose();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aS", new THREE.BufferAttribute(aS, 1));
    geo.setAttribute("aV", new THREE.BufferAttribute(aV, 1));
    geo.setIndex(index);
    geo.computeBoundingSphere();
    mesh.geometry = geo;
  };
  rebuild(track);

  return {
    group: mesh,
    rebuild,
    update(dt, speed = 0) {
      mat.uniforms.uPhase.value += dt * speed * mat.uniforms.uWave.value;
    },
    setColor(color) {
      mat.uniforms.uColor.value.setHex(accentHex(color));
    },
    get level() {
      return mat.userData.level;
    },
    set level(v) {
      mat.userData.level = Math.max(0, v);
    },
  };
}

/**
 * Linear synchronous motor launch: stator packs along the centreline plus the travelling magnetic
 * wave that drags the train's magnets forward. `update(dt, { power, speed })`.
 * @param {import("../../sim/track.mjs").Track} track
 * @param {{ from: number, to: number, spacing?: number }} o
 */
export function launchStators(track, o) {
  const cfg = { spacing: 1.5, ...o };
  const group = new THREE.Group();
  group.name = "launch_stators";
  const mat = createClayMaterial("graphite", { roughness: 0.42, metalness: 0.4 });
  const geo = new THREE.BoxGeometry(1.05, 0.34, 0.2);
  let packs = null;
  const field = trackRibbon(track, { from: cfg.from, to: cfg.to, width: 0.82, up: 0.3, color: "cobalt", opacity: 0.85, wavelength: 3.2 });
  group.add(field.group);
  const m = new THREE.Matrix4();

  const rebuild = (next, r = {}) => {
    const from = r.from ?? cfg.from;
    const to = r.to ?? cfg.to;
    cfg.from = from;
    cfg.to = to;
    if (packs) group.remove(packs);
    const n = Math.max(1, Math.floor((to - from) / cfg.spacing));
    packs = new THREE.InstancedMesh(geo, mat, n);
    packs.castShadow = true;
    for (let i = 0; i < n; i++) {
      const f = frameAt(next, from + ((i + 0.5) * (to - from)) / n);
      const p = offsetPoint(f, 0, 0.04);
      packs.setMatrixAt(i, m.set(f.t[0], f.u[0], f.r[0], p[0], f.t[1], f.u[1], f.r[1], p[1], f.t[2], f.u[2], f.r[2], p[2], 0, 0, 0, 1));
    }
    packs.instanceMatrix.needsUpdate = true;
    group.add(packs);
    field.rebuild(next, { from, to });
  };
  rebuild(track);

  return {
    group,
    rebuild,
    field,
    update(dt, { power = 0, speed = 8 } = {}) {
      field.level = 0.12 + 0.88 * Math.max(0, Math.min(1.2, power));
      field.update(dt, speed);
    },
  };
}

/**
 * Magnetic (eddy-current) brake run: pairs of magnet housings flanking the slot the train's fin
 * passes through, plus a glow that tracks braking force. `update(dt, { force })` with force in 0..1.
 * @param {import("../../sim/track.mjs").Track} track
 * @param {{ from: number, to: number, spacing?: number, color?: string }} o
 */
export function brakeFins(track, o) {
  const cfg = { spacing: 1.5, color: "ember", ...o };
  const group = new THREE.Group();
  group.name = "brake_fins";
  const mat = createClayMaterial("clayDark", { roughness: 0.5, metalness: 0.3 });
  const geo = new THREE.BoxGeometry(1.05, 0.36, 0.11);
  let housings = null;
  const glow = trackRibbon(track, { from: cfg.from, to: cfg.to, width: 0.5, up: 0.16, color: cfg.color, opacity: 0.9, upright: true });
  glow.level = 0;
  group.add(glow.group);
  const m = new THREE.Matrix4();

  const rebuild = (next, r = {}) => {
    const from = r.from ?? cfg.from;
    const to = r.to ?? cfg.to;
    cfg.from = from;
    cfg.to = to;
    if (housings) group.remove(housings);
    const n = Math.max(1, Math.floor((to - from) / cfg.spacing));
    housings = new THREE.InstancedMesh(geo, mat, n * 2);
    housings.castShadow = true;
    for (let i = 0; i < n; i++) {
      const f = frameAt(next, from + ((i + 0.5) * (to - from)) / n);
      [-0.17, 0.17].forEach((side, k) => {
        const p = offsetPoint(f, side, 0.05);
        housings.setMatrixAt(i * 2 + k, m.set(f.t[0], f.u[0], f.r[0], p[0], f.t[1], f.u[1], f.r[1], p[1], f.t[2], f.u[2], f.r[2], p[2], 0, 0, 0, 1));
      });
    }
    housings.instanceMatrix.needsUpdate = true;
    group.add(housings);
    glow.rebuild(next, { from, to });
  };
  rebuild(track);

  return {
    group,
    rebuild,
    glow,
    update(_dt, { force = 0 } = {}) {
      glow.level += (Math.max(0, Math.min(1.2, force)) - glow.level) * 0.25;
    },
  };
}

const COMB_STOPS = [
  { g: -1.0, c: new THREE.Color(ACCENT_TOKENS.teal) },
  { g: 0.0, c: new THREE.Color(ACCENT_TOKENS.teal) },
  { g: 0.6, c: new THREE.Color(ACCENT_TOKENS.cobalt) },
  { g: 1.6, c: new THREE.Color(ACCENT_TOKENS.cobalt) },
  { g: 2.8, c: new THREE.Color(ACCENT_TOKENS.gold) },
  { g: 4.2, c: new THREE.Color(ACCENT_TOKENS.ember) },
  { g: 9.0, c: new THREE.Color(ACCENT_TOKENS.ember) },
];
const combColor = new THREE.Color();
/** Color for a vertical g value: teal = airtime, cobalt = normal, gold = heavy, ember = intense. */
export function gColor(g, out = combColor) {
  if (g <= COMB_STOPS[0].g) return out.copy(COMB_STOPS[0].c);
  for (let i = 1; i < COMB_STOPS.length; i++) {
    if (g <= COMB_STOPS[i].g) {
      const a = COMB_STOPS[i - 1];
      const b = COMB_STOPS[i];
      return out.copy(a.c).lerp(b.c, (g - a.g) / (b.g - a.g));
    }
  }
  return out.copy(COMB_STOPS[COMB_STOPS.length - 1].c);
}

/**
 * G-force comb: a ribbon standing on the track whose height is the vertical g riders feel there
 * (1 g on level track, taller in valleys, vanishing at weightless crests, hanging below for negative g).
 * `values` is one g value per track sample (see `profileAlongTrack` in src/sim/coaster.mjs).
 *
 * @param {import("../../sim/track.mjs").Track} track
 * @param {ArrayLike<number>} values
 * @param {{ scale?: number, base?: number, from?: number, to?: number, opacity?: number }} [opts]
 */
export function gForceComb(track, values, opts = {}) {
  const cfg = { scale: 1.5, base: 0, from: null, to: null, opacity: 0.5, ...opts };
  const group = new THREE.Group();
  group.name = "g_comb";
  const fillMat = createGlowMaterial("cobalt", { opacity: cfg.opacity, vertexColors: true });
  const fill = new THREE.Mesh(new THREE.BufferGeometry(), fillMat);
  fill.renderOrder = 3;
  const lineMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false });
  lineMat.userData.glow = true;
  lineMat.userData.baseOpacity = 0.95;
  const line = new THREE.Line(new THREE.BufferGeometry(), lineMat);
  line.renderOrder = 4;
  group.add(fill, line);

  const rebuild = (next, vals, range = {}) => {
    if (range.from !== undefined) cfg.from = range.from;
    if (range.to !== undefined) cfg.to = range.to;
    const a = cfg.from ?? 0;
    const b = cfg.to ?? next.length;
    const i0 = Math.max(0, Math.floor(a / next.ds));
    const i1 = Math.min(next.n - 1, Math.ceil(b / next.ds));
    const stride = 2;
    const idx = [];
    for (let i = i0; i <= i1; i += stride) idx.push(i);
    if (next.closed && cfg.from == null && cfg.to == null) idx.push(0);
    const count = idx.length;
    const pos = new Float32Array(count * 6);
    const col = new Float32Array(count * 8);
    const top = new Float32Array(count * 3);
    const topCol = new Float32Array(count * 4);
    const index = [];
    idx.forEach((i, q) => {
      const raw = vals ? vals[i] : NaN;
      const known = Number.isFinite(raw);
      const g = known ? raw : 0;
      const o3 = i * 3;
      for (let k = 0; k < 3; k++) {
        const basePt = next.p[o3 + k] + next.u[o3 + k] * cfg.base;
        pos[q * 6 + k] = basePt;
        pos[q * 6 + 3 + k] = basePt + next.u[o3 + k] * cfg.scale * g;
        top[q * 3 + k] = pos[q * 6 + 3 + k];
      }
      gColor(g);
      const alpha = known ? 1 : 0;
      col.set([combColor.r, combColor.g, combColor.b, alpha * 0.55, combColor.r, combColor.g, combColor.b, alpha], q * 8);
      topCol.set([combColor.r, combColor.g, combColor.b, alpha], q * 4);
      if (q < count - 1) index.push(q * 2, q * 2 + 2, q * 2 + 1, q * 2 + 1, q * 2 + 2, q * 2 + 3);
    });
    fill.geometry.dispose();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 4));
    geo.setIndex(index);
    geo.computeBoundingSphere();
    fill.geometry = geo;
    line.geometry.dispose();
    const lg = new THREE.BufferGeometry();
    lg.setAttribute("position", new THREE.BufferAttribute(top, 3));
    lg.setAttribute("color", new THREE.BufferAttribute(topCol, 4));
    lg.computeBoundingSphere();
    line.geometry = lg;
  };
  rebuild(track, values);
  return { group, rebuild };
}

/**
 * Colored marker band under a stretch of track (block zones, element highlights). Opaque clay by
 * default so it takes focus tint; pass `glow: true` for a saturated state color you set yourself.
 */
export function trackBand(track, { from, to, width = 2.2, drop = 1.05, tone = "clayMid" }) {
  const list = sectionSamples(track, from, to, 0.5).list;
  const pos = new Float32Array(list.length * 6);
  const index = [];
  list.forEach((s, i) => {
    const f = frameAt(track, s);
    pos.set(offsetPoint(f, -width / 2, -drop), i * 6);
    pos.set(offsetPoint(f, width / 2, -drop), i * 6 + 3);
    if (i < list.length - 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, createClayMaterial(tone, { side: THREE.DoubleSide }));
  mesh.receiveShadow = true;
  addEdges(mesh, 60);
  return { group: mesh };
}

export { UP as WORLD_UP };
