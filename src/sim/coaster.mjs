// Coaster dynamics: one train, treated as a point mass at its centre, rolling along a Track.
//
//   dv/dt = −g·t_y  −  sign(v)·(c_rr·g·load + k_d·v²)  +  thrust  −  sign(v)·brake
//   ds/dt = v
//
//   t_y    vertical component of the track tangent (so −g·t_y is gravity along the track)
//   load   |felt g| on the wheels, so rolling resistance grows in valleys and vanishes in airtime
//   c_rr   rolling resistance coefficient (wheels + bearings), dimensionless
//   k_d    aerodynamic drag per unit mass, ρ·Cd·A / (2·m), in 1/m
//
// What riders feel (specific force, in g):
//   vertical     gVert = (v²·κ_up + g·u_y) / g        κ_up    = curvature along the rider's "up"
//   lateral      gLat  = (v²·κ_right + g·r_y) / g     κ_right = curvature along the rider's "right"
//   longitudinal gLong = (thrust − resistance − brake) / g
// A free-rolling train feels no longitudinal g; a level, stationary one feels exactly 1 g vertical.
//
// Everything is per unit mass. Mass only enters through k_d (a heavier train loses less speed to air).

import { G0, clamp } from "./vec.mjs";
import { locate, wrapS, zoneAt } from "./track.mjs";

export const DEFAULT_CRR = 0.015;
export const DEFAULT_DRAG_K = 0.0004;

const COAST = Object.freeze({ thrust: 0, brake: 0 });

/**
 * Drag per unit mass (1/m) from frontal area, drag coefficient and train mass.
 * @param {{ cdA?: number, massKg: number, rho?: number }} o
 */
export function dragPerMass({ cdA = 4.5, massKg, rho = 1.2 }) {
  return (rho * cdA) / (2 * massKg);
}

/** Speed hold with gravity feed-forward: returns the thrust (m/s²) that steers `v` toward `target`. */
function holdSpeed(free, v, target, { tau = 0.3, min = -3, max = 3 } = {}) {
  return clamp(-free + (target - v) / tau, min, max);
}

/**
 * Default control for circuit coasters. Reads the zones stored on the track:
 *
 *   station  { stopAt | stopMark, dwell = 4, advanceSpeed = 2.5 }   park, dwell, roll out on drive tyres; stop on return
 *   lift     { speed = 3 }                                           chain holds a steady speed; anti-rollback stops any roll back
 *   launch   { accel, targetSpeed }                                  linear motors push until the target speed
 *   brake    { type: "magnetic", k, exitSpeed = 2.5 }                eddy-current fins: decel = k·v, never a full stop
 *   brake    { type: "friction", decel, exitSpeed = 0 }              pinch brakes: constant decel
 *   tires    { speed }                                               drive tyres hold a speed
 *
 * `overrides[zoneName]` replaces zone properties per run (this is how sliders reach the hardware).
 */
export function zoneControl(track, overrides = {}) {
  const L = track.length;
  return (c) => {
    const z = c.zone;
    if (!z) return COAST;
    const p = overrides[z.name] ? { ...z, ...overrides[z.name] } : z;
    const st = c.state;

    switch (p.kind) {
      case "station": {
        const stopAt = p.stopAt ?? (p.stopMark != null ? track.marks[p.stopMark] : (z.from + z.to) / 2);
        const advance = p.advanceSpeed ?? 2.5;
        const dwell = p.dwell ?? 4;
        if (st.departed !== true) {
          if (c.t < dwell) return { thrust: 0, brake: 0, parked: true };
          st.departed = true;
        }
        const arriving = track.closed && c.sRaw > L * 0.5 + stopAt;
        if (arriving) {
          // Station brakes: creep in on the drive tyres, then decelerate to stop exactly on the mark.
          const d = L + stopAt - c.sRaw;
          if (d <= 0.01 || Math.abs(c.v) < 0.02) return { thrust: 0, brake: 0, parked: true, done: true };
          const comfortable = 1.1;
          if (d > (c.v * c.v) / (2 * comfortable) + 0.05) {
            return { thrust: holdSpeed(c.free, c.v, advance, { tau: 0.4, min: -4.5, max: 1.4 }), brake: 0 };
          }
          const need = Math.min(6, (c.v * c.v) / (2 * Math.max(d, 0.01)));
          return { thrust: -c.free - need, brake: 0 };
        }
        return { thrust: holdSpeed(c.free, c.v, advance, { tau: 0.5, min: -2, max: 1.4 }), brake: 0 };
      }
      case "lift": {
        const speed = p.speed ?? 3;
        if (c.v > speed + 0.05) return { thrust: 0, brake: 0, noRollback: true };
        return { thrust: holdSpeed(c.free, c.v, speed, { tau: 0.35, min: 0, max: 14 }), brake: 0, noRollback: true };
      }
      case "launch": {
        const target = p.targetSpeed ?? 25;
        const accel = p.accel ?? 9;
        if (c.v < -0.01 || c.v >= target) return COAST;
        return { thrust: clamp((target - c.v) / 0.06 - c.free, 0, accel), brake: 0 };
      }
      case "brake": {
        const exit = p.exitSpeed ?? (p.type === "friction" ? 0 : 2.5);
        const speed = Math.abs(c.v);
        if (speed <= exit + 0.02) {
          if (exit <= 0) return { thrust: 0, brake: p.decel ?? 4, parked: speed < 0.02 };
          return { thrust: holdSpeed(c.free, c.v, exit, { tau: 0.4, min: -2, max: 1.5 }), brake: 0 };
        }
        if (p.type === "friction") return { thrust: 0, brake: p.decel ?? 4 };
        return { thrust: 0, brake: Math.min(p.maxDecel ?? 12, (p.k ?? 0.8) * (speed - exit * 0.6)) };
      }
      case "tires": {
        return { thrust: holdSpeed(c.free, c.v, p.speed ?? 2.5, { tau: 0.4, min: -2.5, max: 1.6 }), brake: 0 };
      }
      default:
        return COAST;
    }
  };
}

/**
 * Integrate one train along a track.
 *
 * @param {import("./track.mjs").Track} track
 * @param {{
 *   dt?: number, sampleDt?: number, maxTime?: number,
 *   startS?: number, startV?: number,
 *   crr?: number, dragK?: number,
 *   control?: (ctx: object) => { thrust: number, brake: number, parked?: boolean, done?: boolean, noRollback?: boolean },
 *   overrides?: Record<string, object>,
 * }} [opts]
 */
export function simulateCoaster(track, opts = {}) {
  const dt = opts.dt ?? 0.01;
  const sampleDt = opts.sampleDt ?? 0.05;
  const maxTime = opts.maxTime ?? 240;
  const crr = opts.crr ?? DEFAULT_CRR;
  const dragK = opts.dragK ?? DEFAULT_DRAG_K;
  const control = opts.control ?? zoneControl(track, opts.overrides ?? {});
  const stride = Math.max(1, Math.round(sampleDt / dt));
  const maxSteps = Math.ceil(maxTime / dt);
  const cap = Math.floor(maxSteps / stride) + 2;

  const out = {
    t: new Float32Array(cap),
    s: new Float32Array(cap),
    sRaw: new Float32Array(cap),
    v: new Float32Array(cap),
    y: new Float32Array(cap),
    gVert: new Float32Array(cap),
    gLat: new Float32Array(cap),
    gLong: new Float32Array(cap),
    thrust: new Float32Array(cap),
    brake: new Float32Array(cap),
  };

  const { ty, uy, ry, kU, kR, p } = track;
  const lerpTable = (table, loc) => table[loc.i] + (table[loc.j] - table[loc.i]) * loc.w;

  // Felt g and passive acceleration at (s, v).
  const probe = (s, v) => {
    const loc = locate(track, s);
    const gVert = (v * v * lerpTable(kU, loc) + G0 * lerpTable(uy, loc)) / G0;
    const gLat = (v * v * lerpTable(kR, loc) + G0 * lerpTable(ry, loc)) / G0;
    const load = Math.hypot(gVert, gLat);
    const resist = crr * G0 * load + dragK * v * v;
    const gravity = -G0 * lerpTable(ty, loc);
    return { loc, gVert, gLat, resist, gravity };
  };

  let s = opts.startS ?? 0;
  let v = opts.startV ?? 0;
  let t = 0;
  let count = 0;
  let stillFor = 0;
  let done = false;
  let stalled = false;
  const state = {};
  const energy = { in: 0, brake: 0, loss: 0 };

  const record = (pr, ctl) => {
    if (count >= cap) return;
    const sign = Math.sign(v);
    out.t[count] = t;
    out.sRaw[count] = s;
    out.s[count] = wrapS(track, s);
    out.v[count] = v;
    out.y[count] = p[pr.loc.i * 3 + 1] + (p[pr.loc.j * 3 + 1] - p[pr.loc.i * 3 + 1]) * pr.loc.w;
    out.gVert[count] = pr.gVert;
    out.gLat[count] = pr.gLat;
    out.gLong[count] = ctl.parked ? 0 : (ctl.thrust - sign * (pr.resist + ctl.brake)) / G0;
    out.thrust[count] = ctl.thrust;
    out.brake[count] = ctl.brake;
    count++;
  };

  for (let step = 0; step <= maxSteps; step++) {
    const pr = probe(s, v);
    const sign = Math.sign(v);
    const free = pr.gravity - sign * pr.resist;
    const ctl =
      control({
        t,
        s: wrapS(track, s),
        sRaw: s,
        v,
        free,
        gravity: pr.gravity,
        lap: track.closed ? Math.floor(s / track.length) : 0,
        zone: zoneAt(track, s),
        state,
      }) || COAST;

    if (ctl.parked) v = 0;
    if (step % stride === 0 || ctl.done) record(pr, ctl);
    if (ctl.done) {
      done = true;
      break;
    }
    if (step === maxSteps) break;

    if (!ctl.parked) {
      const drive = pr.gravity + ctl.thrust;
      const hold = pr.resist + ctl.brake;
      if (v === 0 && Math.abs(drive) <= hold) {
        // Static friction and brakes hold the train.
      } else {
        const acc = (s_, v_) => {
          const q = probe(s_, v_);
          return q.gravity + ctl.thrust - Math.sign(v_ || drive) * (q.resist + ctl.brake);
        };
        // Classic RK4 on (s, v).
        const k1v = acc(s, v);
        const k1s = v;
        const k2v = acc(s + (k1s * dt) / 2, v + (k1v * dt) / 2);
        const k2s = v + (k1v * dt) / 2;
        const k3v = acc(s + (k2s * dt) / 2, v + (k2v * dt) / 2);
        const k3s = v + (k2v * dt) / 2;
        const k4v = acc(s + k3s * dt, v + k3v * dt);
        const k4s = v + k3v * dt;
        let vNext = v + ((k1v + 2 * k2v + 2 * k3v + k4v) * dt) / 6;
        let sNext = s + ((k1s + 2 * k2s + 2 * k3s + k4s) * dt) / 6;
        // Resistance and brakes can stop a train but never push it backwards.
        if (v !== 0 && Math.sign(vNext) !== Math.sign(v) && Math.abs(drive) <= hold) {
          vNext = 0;
          sNext = s + (v * dt) / 2;
        }
        if (ctl.noRollback && vNext < 0) {
          vNext = 0;
          sNext = s;
        }
        energy.in += Math.max(0, ctl.thrust * v) * dt;
        energy.brake += (ctl.brake * Math.abs(v) + Math.max(0, -ctl.thrust * v)) * dt;
        energy.loss += pr.resist * Math.abs(v) * dt;
        if (!track.closed) sNext = clamp(sNext, 0, track.length);
        s = sNext;
        v = vNext;
      }
    }
    t += dt;

    if (Math.abs(v) < 1e-3 && !ctl.parked) {
      stillFor += dt;
      if (stillFor > (opts.stallTime ?? 4)) {
        stalled = true;
        record(probe(s, v), ctl);
        break;
      }
    } else {
      stillFor = 0;
    }
  }

  const result = { n: count, sampleDt: stride * dt, duration: count ? out.t[count - 1] : 0, completed: done, stalled, energy };
  for (const [key, arr] of Object.entries(out)) result[key] = arr.subarray(0, count);
  result.summary = summarize(result);
  return result;
}

function summarize(r) {
  const s = {
    vMax: 0,
    vMaxAt: 0,
    gVertMax: -Infinity,
    gVertMaxAt: 0,
    gVertMin: Infinity,
    gVertMinAt: 0,
    gLatAbsMax: 0,
    gLongMax: -Infinity,
    gLongMin: Infinity,
    yMax: -Infinity,
    yMin: Infinity,
  };
  for (let i = 0; i < r.n; i++) {
    const speed = Math.abs(r.v[i]);
    if (speed > s.vMax) {
      s.vMax = speed;
      s.vMaxAt = r.s[i];
    }
    if (r.gVert[i] > s.gVertMax) {
      s.gVertMax = r.gVert[i];
      s.gVertMaxAt = r.s[i];
    }
    if (r.gVert[i] < s.gVertMin) {
      s.gVertMin = r.gVert[i];
      s.gVertMinAt = r.s[i];
    }
    s.gLatAbsMax = Math.max(s.gLatAbsMax, Math.abs(r.gLat[i]));
    s.gLongMax = Math.max(s.gLongMax, r.gLong[i]);
    s.gLongMin = Math.min(s.gLongMin, r.gLong[i]);
    s.yMax = Math.max(s.yMax, r.y[i]);
    s.yMin = Math.min(s.yMin, r.y[i]);
  }
  return s;
}

/**
 * Interpolated ride state at time `time` (clamped to the run).
 * @returns {{ t: number, s: number, sRaw: number, v: number, y: number, gVert: number, gLat: number, gLong: number, thrust: number, brake: number }}
 */
export function stateAt(result, time) {
  const n = result.n;
  if (n === 0) return { t: 0, s: 0, sRaw: 0, v: 0, y: 0, gVert: 1, gLat: 0, gLong: 0, thrust: 0, brake: 0 };
  const f = clamp(time / result.sampleDt, 0, n - 1);
  const i = Math.min(n - 2 < 0 ? 0 : n - 2, Math.floor(f));
  const j = Math.min(n - 1, i + 1);
  const w = f - i;
  const mix = (arr) => arr[i] + (arr[j] - arr[i]) * w;
  return {
    t: mix(result.t),
    sRaw: mix(result.sRaw),
    s: result.s[i] + (result.sRaw[j] - result.sRaw[i]) * w,
    v: mix(result.v),
    y: mix(result.y),
    gVert: mix(result.gVert),
    gLat: mix(result.gLat),
    gLong: mix(result.gLong),
    thrust: mix(result.thrust),
    brake: mix(result.brake),
  };
}

/** Total seconds during which `predicate(sampleIndex)` holds. */
export function timeWhere(result, predicate) {
  let total = 0;
  for (let i = 0; i < result.n; i++) if (predicate(i)) total += result.sampleDt;
  return total;
}

/** First sample time at which the train has travelled at least `sRaw` metres, or null. */
export function timeAtDistance(result, sRaw) {
  for (let i = 0; i < result.n; i++) {
    if (result.sRaw[i] >= sRaw) {
      if (i === 0) return result.t[0];
      const span = result.sRaw[i] - result.sRaw[i - 1] || 1e-9;
      return result.t[i - 1] + (result.t[i] - result.t[i - 1]) * clamp((sRaw - result.sRaw[i - 1]) / span, 0, 1);
    }
  }
  return null;
}

/**
 * Down-sampled trace against distance for the first pass over the track — the classic coaster profile
 * chart (height, speed and g against track position).
 * @returns {{ x: number[], heightM: number[], speedMs: number[], gVert: number[], gLat: number[] }}
 */
export function distanceTrace(track, result, { points = 180, upTo = null } = {}) {
  const reach = Math.min(upTo ?? track.length, result.n ? Math.max(...result.sRaw) : 0);
  const trace = { x: [], heightM: [], speedMs: [], gVert: [], gLat: [] };
  if (!(reach > 0)) return trace;
  let i = 0;
  for (let q = 0; q < points; q++) {
    const target = (reach * q) / (points - 1);
    while (i < result.n - 1 && result.sRaw[i] < target) i++;
    trace.x.push(target);
    trace.heightM.push(result.y[i]);
    trace.speedMs.push(Math.abs(result.v[i]));
    trace.gVert.push(result.gVert[i]);
    trace.gLat.push(result.gLat[i]);
  }
  return trace;
}

/** Down-sampled trace against time. */
export function timeTrace(result, { points = 180, keys = ["y", "v", "gVert"] } = {}) {
  const trace = { x: [] };
  for (const key of keys) trace[key] = [];
  if (result.n === 0) return trace;
  for (let q = 0; q < points; q++) {
    const i = Math.min(result.n - 1, Math.round(((result.n - 1) * q) / (points - 1)));
    trace.x.push(result.t[i]);
    for (const key of keys) trace[key].push(result[key][i]);
  }
  return trace;
}

/**
 * One value per track sample (index i ↔ distance i·ds) taken from the first time the train passes
 * that point — the table the g-force comb and other on-track overlays are drawn from. Samples the
 * train never reaches are NaN.
 * @param {import("./track.mjs").Track} track
 * @param {ReturnType<typeof simulateCoaster>} result
 * @param {"gVert"|"gLat"|"gLong"|"v"|"y"} [key]
 * @returns {Float32Array}
 */
export function profileAlongTrack(track, result, key = "gVert") {
  const out = new Float32Array(track.n).fill(NaN);
  const src = result[key];
  let i = 0;
  for (let q = 0; q < track.n; q++) {
    const target = q * track.ds;
    while (i < result.n - 1 && result.sRaw[i] < target) i++;
    if (result.sRaw[i] < target) break;
    if (i === 0) {
      out[q] = src[0];
      continue;
    }
    const span = result.sRaw[i] - result.sRaw[i - 1];
    const w = span > 1e-9 ? clamp((target - result.sRaw[i - 1]) / span, 0, 1) : 1;
    out[q] = src[i - 1] + (src[i] - src[i - 1]) * w;
  }
  return out;
}
