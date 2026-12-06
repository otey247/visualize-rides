// Ride Stage — orthographic matte-clay model stage and the bridge to the Director shell.
//
// World units are metres, so a scene can place geometry straight from the physics Track tables.
// The stage owns: renderer, museum lighting, damped orbit controls, named camera presets (optionally
// following a moving ride vehicle), and the registered parts that the Director dims, tints, reveals
// and labels.
//
// Adapted from the Engine A stage of Visualize (MIT, © 2026 Aaryan): same focus / reveal / callout
// contract, re-scaled for ride-sized scenes and extended with follow cameras and glow materials.

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  ACCENT_TOKENS,
  EDGE_COLOR,
  EDGE_DIM_OPACITY,
  EDGE_FOCUS_OPACITY,
  EDGE_OPACITY,
} from "./tokens.mjs";

const DEG = Math.PI / 180;

/**
 * @typedef {object} CameraPreset
 * @property {[number, number, number]} target        look-at point in metres (an offset from the follow point when `follow` is true)
 * @property {number} [azimuthDeg]                    0 = camera on +z looking toward −z; positive swings toward +x
 * @property {number} [elevationDeg]                  0 = level, 90 = straight down
 * @property {[number, number, number]} [position]    alternative to azimuth/elevation: any point the camera looks from
 * @property {number} [zoom]                          1 = `span` metres of scene top to bottom
 * @property {boolean} [follow]                       keep the follow point (e.g. the train) framed
 */

function presetDirection(cfg) {
  if (Array.isArray(cfg.position)) {
    const t = cfg.target ?? [0, 0, 0];
    const d = new THREE.Vector3(cfg.position[0] - t[0], cfg.position[1] - t[1], cfg.position[2] - t[2]);
    if (cfg.follow) d.set(cfg.position[0], cfg.position[1], cfg.position[2]);
    if (d.lengthSq() < 1e-9) d.set(0.5, 0.4, 1);
    return d.normalize();
  }
  const az = (cfg.azimuthDeg ?? 25) * DEG;
  const el = (cfg.elevationDeg ?? 22) * DEG;
  return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).normalize();
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{
 *   theme?: "light"|"dark",
 *   span?: number,            metres of scene visible top-to-bottom at zoom 1
 *   frameWidth?: number,      metres that must stay visible left-to-right at zoom 1 (narrow windows zoom out to keep it)
 *   radius?: number,          scene radius in metres (lights, shadows, clip planes)
 *   center?: [number, number, number],
 *   cameraPresets?: Record<string, CameraPreset>,
 *   initialCamera?: string,
 *   pixelRatioCap?: number,
 *   environment?: boolean,
 * }} [opts]
 */
export function createRideStage(canvas, opts = {}) {
  const baseSpan = opts.span ?? 60;
  const frameWidth = opts.frameWidth ?? 0;
  let span = baseSpan;
  const radius = opts.radius ?? 60;
  const center = new THREE.Vector3(...(opts.center ?? [0, 0, 0]));
  const pixelRatioCap = opts.pixelRatioCap ?? 2;
  const camDistance = radius * 4;
  let theme = opts.theme === "dark" ? "dark" : "light";

  const scene = new THREE.Scene();
  const root = new THREE.Group();
  root.name = "ride_root";
  scene.add(root);

  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: dpr < 2,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  let envTarget = null;
  let pmrem = null;
  if (opts.environment !== false) {
    pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    envTarget = pmrem.fromScene(room, 0.04);
    scene.environment = envTarget.texture;
    room.dispose?.();
  }

  // Four-point museum lighting, scaled to the scene.
  const keyLight = new THREE.DirectionalLight(0xfff6ea, 1.85);
  keyLight.position.copy(center).add(new THREE.Vector3(-0.55, 1.15, 0.8).multiplyScalar(radius * 2));
  keyLight.target.position.copy(center);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = Math.max(0.02, radius * 0.0012);
  keyLight.shadow.camera.near = radius * 0.2;
  keyLight.shadow.camera.far = radius * 5;
  keyLight.shadow.camera.left = -radius * 1.25;
  keyLight.shadow.camera.right = radius * 1.25;
  keyLight.shadow.camera.top = radius * 1.25;
  keyLight.shadow.camera.bottom = -radius * 1.25;
  scene.add(keyLight, keyLight.target);

  const fillLight = new THREE.DirectionalLight(0xdce8ff, 0.75);
  fillLight.position.copy(center).add(new THREE.Vector3(1, 0.6, 0.7).multiplyScalar(radius * 2));
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xfff2e2, 0.55);
  rimLight.position.copy(center).add(new THREE.Vector3(0.4, 0.8, -1.1).multiplyScalar(radius * 2));
  scene.add(rimLight);

  const hemiLight = new THREE.HemisphereLight(0xf8f7f2, 0xc8c5bc, 0.68);
  scene.add(hemiLight);

  const viewport = () => ({
    width: Math.max(1, canvas.clientWidth || canvas.width || 800),
    height: Math.max(1, canvas.clientHeight || canvas.height || 600),
  });

  const initial = viewport();
  span = Math.max(baseSpan, frameWidth / (initial.width / initial.height));
  const camera = new THREE.OrthographicCamera(
    (-span * (initial.width / initial.height)) / 2,
    (span * (initial.width / initial.height)) / 2,
    span / 2,
    -span / 2,
    -radius * 8,
    radius * 16,
  );

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = true;
  controls.screenSpacePanning = true;
  controls.minZoom = 0.35;
  controls.maxZoom = 14;
  controls.minPolarAngle = Math.PI * 0.04;
  controls.maxPolarAngle = Math.PI * 0.53;

  // ---- Camera presets, transitions and follow ----
  const presets = new Map();
  const addPreset = (name, cfg) => {
    presets.set(name, {
      target: new THREE.Vector3(...(cfg.target ?? [0, 0, 0])),
      dir: presetDirection(cfg),
      zoom: cfg.zoom ?? 1,
      follow: Boolean(cfg.follow),
    });
  };
  addPreset("hero", { target: center.toArray(), azimuthDeg: 28, elevationDeg: 24, zoom: 1 });
  addPreset("side", { target: center.toArray(), azimuthDeg: 0, elevationDeg: 6, zoom: 1 });
  addPreset("top", { target: center.toArray(), azimuthDeg: 0, elevationDeg: 82, zoom: 1 });
  for (const [name, cfg] of Object.entries(opts.cameraPresets ?? {})) addPreset(name, cfg);
  const initialCameraName = presets.has(opts.initialCamera) ? opts.initialCamera : "hero";

  let transition = null;
  let activePreset = null;
  let hasRendered = false;
  const follow = {
    has: false,
    raw: new THREE.Vector3(),
    smooth: new THREE.Vector3(),
    prev: new THREE.Vector3(),
  };
  const goal = { target: new THREE.Vector3(), pos: new THREE.Vector3() };

  const resolveGoal = (preset) => {
    goal.target.copy(preset.target);
    if (preset.follow && follow.has) goal.target.add(follow.smooth);
    goal.pos.copy(goal.target).addScaledVector(preset.dir, camDistance);
  };

  const snapToGoal = (preset, zoom) => {
    resolveGoal(preset);
    camera.position.copy(goal.pos);
    controls.target.copy(goal.target);
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    controls.update();
  };

  const goToCamera = (name, zoom) => {
    if (!presets.has(name)) console.error(`[ride-stage] Unknown camera preset "${name}"`);
    const preset = presets.get(name) ?? presets.get("hero");
    activePreset = preset;
    const targetZoom = Number.isFinite(zoom) && zoom > 0 ? zoom : preset.zoom;
    if (!hasRendered) {
      transition = null;
      snapToGoal(preset, targetZoom);
      return;
    }
    transition = { preset, zoom: targetZoom };
  };

  controls.addEventListener("start", () => {
    transition = null; // the user's hand always wins over the Director's camera move
  });

  // Keyboard and button orbit: the same moves a drag or a scroll makes, without a pointer.
  const orbitOffset = new THREE.Vector3();
  const orbitSph = new THREE.Spherical();
  const orbitBy = (dAzimuth, dPolar) => {
    transition = null;
    orbitOffset.copy(camera.position).sub(controls.target);
    orbitSph.setFromVector3(orbitOffset);
    orbitSph.theta += Number(dAzimuth) || 0;
    orbitSph.phi = Math.max(controls.minPolarAngle, Math.min(controls.maxPolarAngle, orbitSph.phi + (Number(dPolar) || 0)));
    orbitOffset.setFromSpherical(orbitSph);
    camera.position.copy(controls.target).add(orbitOffset);
    controls.update();
  };
  const zoomBy = (factor) => {
    const f = Number(factor);
    if (!Number.isFinite(f) || f <= 0) return;
    transition = null;
    camera.zoom = Math.max(controls.minZoom, Math.min(controls.maxZoom, camera.zoom * f));
    camera.updateProjectionMatrix();
    controls.update();
  };

  /** Point the follow cameras at a moving subject (call every frame from the scene's update). */
  const setFollowPoint = (x, y, z) => {
    follow.raw.set(x, y, z);
    if (!follow.has) {
      follow.has = true;
      follow.smooth.copy(follow.raw);
      follow.prev.copy(follow.raw);
      if (!hasRendered && activePreset?.follow) snapToGoal(activePreset, camera.zoom);
    }
  };

  // ---- Theme ----
  const dimTintLight = new THREE.Color(0xe6e4dc);
  const dimTintDark = new THREE.Color(0x646872);
  const themeListeners = new Set();
  const applyTheme = (next) => {
    theme = next === "dark" ? "dark" : "light";
    if (theme === "dark") {
      // A dark room, not a spotlight: pale clay lit at daylight strength glares against a near-black
      // ground, so the whole rig comes down and the rim light does the work of finding edges.
      scene.background = new THREE.Color(0x111317);
      renderer.toneMappingExposure = 0.8;
      scene.environmentIntensity = 0.34;
      keyLight.intensity = 1.5;
      fillLight.intensity = 0.32;
      rimLight.intensity = 0.8;
      hemiLight.color.setHex(0xd8dde8);
      hemiLight.groundColor.setHex(0x1e222b);
      hemiLight.intensity = 0.28;
    } else {
      scene.background = new THREE.Color(0xf6f5f0);
      renderer.toneMappingExposure = 1.0;
      scene.environmentIntensity = 0.42;
      keyLight.intensity = 1.9;
      fillLight.intensity = 0.42;
      rimLight.intensity = 0.4;
      hemiLight.color.setHex(0xf8f7f2);
      hemiLight.groundColor.setHex(0xb9b6ad);
      hemiLight.intensity = 0.5;
    }
    scene.traverse((obj) => {
      if (typeof obj.userData.onTheme === "function") obj.userData.onTheme(theme);
    });
    for (const fn of themeListeners) fn(theme);
  };

  const resize = () => {
    const { width, height } = viewport();
    const aspect = width / height;
    span = Math.max(baseSpan, frameWidth / aspect);
    camera.left = (-span * aspect) / 2;
    camera.right = (span * aspect) / 2;
    camera.top = span / 2;
    camera.bottom = -span / 2;
    camera.updateProjectionMatrix();
    const ratio = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    renderer.setPixelRatio(Math.min(ratio, pixelRatioCap));
    renderer.setSize(width, height, false);
  };

  // ---- Registered parts ----
  const parts = new Map();
  const claimed = new Set();
  let focused = null;

  const scanPart = (part) => {
    part.solids = [];
    part.glows = [];
    part.edges = [];
    const seen = new Set();
    const claim = (mat) => {
      // A material shared with another part is cloned so each part tints and fades on its own.
      if (claimed.has(mat) && !part.owned.has(mat)) {
        const copy = mat.clone();
        copy.userData = { ...mat.userData };
        mat = copy;
      }
      claimed.add(mat);
      part.owned.add(mat);
      return mat;
    };
    part.object.traverse((child) => {
      if (!child.material) return;
      const list = Array.isArray(child.material) ? child.material : [child.material];
      const next = list.map((m) => {
        const mat = claim(m);
        if (seen.has(mat)) return mat;
        seen.add(mat);
        const baseOpacity = typeof mat.userData.baseOpacity === "number" ? mat.userData.baseOpacity : (mat.opacity ?? 1);
        if (mat.userData.isEdge) {
          part.edges.push({ material: mat, baseOpacity });
        } else if (mat.userData.glow || !mat.isMeshStandardMaterial) {
          part.glows.push({ material: mat, baseOpacity });
        } else {
          if (!mat.userData.baseColor) mat.userData.baseColor = mat.color.clone();
          part.solids.push({
            material: mat,
            baseColor: mat.userData.baseColor,
            baseOpacity,
            baseTransparent: Boolean(mat.userData.baseTransparent),
          });
        }
        return mat;
      });
      child.material = Array.isArray(child.material) ? next : next[0];
    });
  };

  /**
   * Register a named part the Director can focus, reveal and label.
   * @param {string} id
   * @param {THREE.Object3D} object
   * @param {{ anchor?: [number, number, number] | THREE.Object3D | (() => number[]), accent?: keyof typeof ACCENT_TOKENS }} [o]
   */
  const registerPart = (id, object, o = {}) => {
    if (!object.parent) root.add(object);
    const part = {
      id,
      object,
      anchor: o.anchor ?? null,
      accent: o.accent ?? "orange",
      accentHex: ACCENT_TOKENS[o.accent ?? "orange"] ?? ACCENT_TOKENS.orange,
      owned: new Set(),
      solids: [],
      glows: [],
      edges: [],
      revealTarget: 1,
      revealAlpha: 1,
      focusWeight: 0,
      dimWeight: 0,
    };
    scanPart(part);
    parts.set(id, part);
    return object;
  };

  /** Re-scan a part after its meshes were rebuilt (e.g. the track changed shape). */
  const refreshPart = (id) => {
    const part = parts.get(id);
    if (part) scanPart(part);
  };

  const setAnchor = (id, anchor) => {
    const part = parts.get(id);
    if (part) part.anchor = anchor;
  };

  const setFocus = (ids, accents = {}) => {
    for (const part of parts.values()) {
      const key = accents?.[part.id] ?? part.accent;
      part.accentHex = ACCENT_TOKENS[key] ?? ACCENT_TOKENS.orange;
    }
    if (!ids || ids.length === 0) {
      focused = null;
      return;
    }
    for (const id of ids) if (!parts.has(id)) console.error(`[ride-stage] Unknown focus part id "${id}"`);
    focused = new Set(ids);
  };

  const setReveal = (ids) => {
    if (ids === null || ids === undefined) {
      for (const part of parts.values()) part.revealTarget = 1;
      return;
    }
    for (const id of ids) if (!parts.has(id)) console.error(`[ride-stage] Unknown reveal part id "${id}"`);
    const shown = new Set(ids);
    for (const part of parts.values()) part.revealTarget = shown.has(part.id) ? 1 : 0;
  };

  const tmpVec = new THREE.Vector3();
  const tmpBox = new THREE.Box3();
  const projectAnchor = (id) => {
    const part = parts.get(id);
    if (!part) return null;
    root.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    const a = part.anchor;
    if (a && a.isObject3D) {
      a.getWorldPosition(tmpVec);
    } else if (typeof a === "function") {
      const p = a();
      tmpVec.set(p[0], p[1], p[2]);
    } else if (Array.isArray(a)) {
      tmpVec.set(a[0], a[1], a[2]).applyMatrix4(part.object.matrixWorld);
    } else {
      tmpBox.setFromObject(part.object);
      if (tmpBox.isEmpty()) part.object.getWorldPosition(tmpVec);
      else tmpBox.getCenter(tmpVec);
    }
    tmpVec.project(camera);
    const { width, height } = viewport();
    const x = (tmpVec.x * 0.5 + 0.5) * width;
    const y = (-tmpVec.y * 0.5 + 0.5) * height;
    const visible =
      part.revealAlpha > 0.05 &&
      tmpVec.z >= -1 &&
      tmpVec.z <= 1 &&
      x >= -48 &&
      x <= width + 48 &&
      y >= -48 &&
      y <= height + 48;
    return { x, y, visible };
  };

  const tmpColor = new THREE.Color();
  const accentColor = new THREE.Color();
  const black = new THREE.Color(0x000000);

  const render = (dt) => {
    const safeDt = Number.isFinite(dt) ? Math.max(0, Math.min(dt, 0.1)) : 0.016;
    const ease = 1 - Math.exp(-safeDt * 8.5);
    const camEase = 1 - Math.exp(-safeDt * 5.5);

    // Follow: carry the camera along with the subject, keeping whatever orbit the user chose.
    if (follow.has) {
      follow.smooth.lerp(follow.raw, 1 - Math.exp(-safeDt * 9));
      if (activePreset?.follow) {
        tmpVec.copy(follow.smooth).sub(follow.prev);
        camera.position.add(tmpVec);
        controls.target.add(tmpVec);
      }
      follow.prev.copy(follow.smooth);
    }

    if (transition) {
      resolveGoal(transition.preset);
      camera.position.lerp(goal.pos, camEase);
      controls.target.lerp(goal.target, camEase);
      camera.zoom += (transition.zoom - camera.zoom) * camEase;
      camera.updateProjectionMatrix();
      const tol = (span / Math.max(camera.zoom, 0.01)) * 2e-4;
      if (
        camera.position.distanceTo(goal.pos) < tol * 4 &&
        controls.target.distanceTo(goal.target) < tol &&
        Math.abs(camera.zoom - transition.zoom) < 2e-3
      ) {
        camera.position.copy(goal.pos);
        controls.target.copy(goal.target);
        camera.zoom = transition.zoom;
        camera.updateProjectionMatrix();
        transition = null;
      }
    }
    controls.update();

    const dimTint = theme === "dark" ? dimTintDark : dimTintLight;
    const focusMode = focused !== null && focused.size > 0;

    for (const part of parts.values()) {
      part.revealAlpha += (part.revealTarget - part.revealAlpha) * ease;
      if (Math.abs(part.revealTarget - part.revealAlpha) < 0.004) part.revealAlpha = part.revealTarget;
      part.object.visible = part.revealAlpha > 0.01;
      if (!part.object.visible) continue;

      const isFocused = focusMode && focused.has(part.id);
      part.focusWeight += ((isFocused ? 1 : 0) - part.focusWeight) * ease;
      part.dimWeight += ((focusMode && !isFocused ? 1 : 0) - part.dimWeight) * ease;
      const glowScale = part.revealAlpha * (1 - 0.72 * part.dimWeight);
      part.object.userData.revealAlpha = part.revealAlpha;
      part.object.userData.focusWeight = part.focusWeight;

      accentColor.setHex(part.accentHex);
      for (const m of part.solids) {
        tmpColor.copy(m.baseColor);
        if (part.dimWeight > 0.001) tmpColor.lerp(dimTint, part.dimWeight * 0.56);
        if (part.focusWeight > 0.001) tmpColor.lerp(accentColor, part.focusWeight * 0.66);
        m.material.color.copy(tmpColor);
        if (part.focusWeight > 0.001) {
          m.material.emissive.copy(accentColor);
          m.material.emissiveIntensity = part.focusWeight * 0.16;
        } else {
          m.material.emissive.copy(black);
          m.material.emissiveIntensity = 0;
        }
        // Dimmed hardware stays opaque (no alpha-sorting shimmer); transparency only while revealing.
        const opacity = m.baseOpacity * part.revealAlpha;
        const needsTransparent = m.baseTransparent || opacity < 0.995;
        if (m.material.transparent !== needsTransparent) {
          m.material.transparent = needsTransparent;
          m.material.needsUpdate = true;
        }
        m.material.opacity = opacity;
      }
      for (const g of part.glows) {
        const level = typeof g.material.userData.level === "number" ? g.material.userData.level : 1;
        const value = Math.min(1, g.baseOpacity * level * glowScale);
        if (g.material.uniforms?.uOpacity) g.material.uniforms.uOpacity.value = value;
        else g.material.opacity = value;
      }
      for (const e of part.edges) {
        let target = e.baseOpacity;
        if (part.focusWeight > 0.001) target += (EDGE_FOCUS_OPACITY - target) * part.focusWeight;
        if (part.dimWeight > 0.001) target += (EDGE_DIM_OPACITY - target) * part.dimWeight;
        e.material.opacity = target * part.revealAlpha;
      }
    }

    renderer.render(scene, camera);
    hasRendered = true;
  };

  const dispose = () => {
    controls.dispose();
    envTarget?.dispose();
    pmrem?.dispose();
    renderer.dispose();
  };

  resize();
  applyTheme(theme);
  goToCamera(initialCameraName);

  return {
    scene,
    root,
    camera,
    renderer,
    controls,
    get span() {
      return span;
    },
    radius,
    get theme() {
      return theme;
    },
    add: (object) => {
      root.add(object);
      return object;
    },
    registerPart,
    refreshPart,
    setAnchor,
    setFocus,
    setReveal,
    goToCamera,
    resetCamera: () => goToCamera(initialCameraName),
    orbitBy,
    zoomBy,
    setCameraPreset: addPreset,
    setFollowPoint,
    getRegisteredIds: () => [...parts.keys()],
    getCameraPresets: () => [...presets.keys()],
    projectAnchor,
    setTheme: applyTheme,
    onTheme: (fn) => {
      themeListeners.add(fn);
      fn(theme);
    },
    render,
    resize,
    dispose,
  };
}

/**
 * The standard scene controller the Director expects, built from a stage plus the scene's own
 * per-frame `update`. Scenes return `rideController(stage, { update })` from `mount()`.
 * @param {ReturnType<typeof createRideStage>} stage
 * @param {{ update: (dt: number, sim: object, params: object, step: object) => void }} hooks
 */
export function rideController(stage, hooks) {
  return {
    engineKind: "ride",
    getRegisteredIds: () => stage.getRegisteredIds(),
    getCameraPresets: () => stage.getCameraPresets(),
    setFocus: (ids, accents) => stage.setFocus(ids ?? null, accents || undefined),
    setReveal: (ids) => stage.setReveal(ids ?? null),
    setCamera: (preset, zoom) => stage.goToCamera(preset || "hero", zoom),
    resetCamera: () => stage.resetCamera(),
    orbit: (dAzimuth, dPolar) => stage.orbitBy(dAzimuth, dPolar),
    zoom: (factor) => stage.zoomBy(factor),
    setTheme: (theme) => stage.setTheme(theme),
    resize: () => stage.resize(),
    getCalloutPos: (id) => stage.projectAnchor(id),
    // `frame.frozen` is set while the viewer has frozen the ride: the scene's own motion gets no
    // time, the camera and the orbit still do.
    update(dt, sim = {}, params = {}, step = null, frame = null) {
      const safeDt = Number.isFinite(dt) ? Math.max(0, Math.min(dt, 0.1)) : 0.016;
      hooks.update?.(frame?.frozen ? 0 : safeDt, sim, params, step);
      stage.render(safeDt);
    },
  };
}
