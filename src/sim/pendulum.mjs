// Pendulum rides: swinging ships, giant frisbees, looping pendulums.
//
//   θ'' = −(g / L)·sin θ − c·θ' + drive(state)
//
//   θ      swing angle from straight down (rad)
//   L      effective pendulum length: pivot → centre of oscillation (m)
//   c      viscous damping (1/s) for bearings and air
//   drive  angular acceleration from the drive tyres or motor (rad/s²)
//
// A rider sitting `riderRadius` from the pivot feels (in g):
//   seat (radial, toward the pivot)  gSeat = (r·θ'² + g·cos θ) / g
//   along the swing (tangential)     gTan  = (r·θ'' + g·sin θ) / g
// At the top of a 90° swing with no speed gSeat = 0: riders float. Mass never appears.

import { G0, clamp } from "./vec.mjs";

/** Small-swing period, 2π·sqrt(L/g). */
export function smallAnglePeriod(length) {
  return 2 * Math.PI * Math.sqrt(length / G0);
}

/** Exact period for a free swing of the given amplitude (rad), via the arithmetic–geometric mean. */
export function pendulumPeriod(length, amplitude) {
  let a = 1;
  let b = Math.cos(clamp(Math.abs(amplitude), 0, Math.PI - 1e-6) / 2);
  for (let i = 0; i < 40 && Math.abs(a - b) > 1e-15; i++) {
    const an = (a + b) / 2;
    b = Math.sqrt(a * b);
    a = an;
  }
  return smallAnglePeriod(length) / a;
}

/** Seat g at the bottom of a free swing released from `amplitude` (rad): 1 + 2·(r/L)·(1 − cos A). */
export function bottomG(amplitude, riderRadius = 1, length = 1) {
  return 1 + 2 * (riderRadius / length) * (1 - Math.cos(amplitude));
}

/**
 * Integrate a driven pendulum (RK4).
 * `drive(ctx)` gets { t, theta, omega, lastPeak } and returns angular acceleration in rad/s².
 * `lastPeak` is the amplitude (rad) of the most recent turning point.
 *
 * @param {{ length: number, riderRadius?: number, theta0?: number, omega0?: number, damping?: number,
 *           drive?: (ctx: object) => number, duration: number, dt?: number, sampleDt?: number }} o
 */
export function simulatePendulum(o) {
  const L = o.length;
  const r = o.riderRadius ?? L;
  const c = o.damping ?? 0.02;
  const dt = o.dt ?? 0.005;
  const sampleDt = o.sampleDt ?? 0.02;
  const stride = Math.max(1, Math.round(sampleDt / dt));
  const steps = Math.ceil(o.duration / dt);
  const cap = Math.floor(steps / stride) + 1;
  const out = {
    t: new Float32Array(cap),
    theta: new Float32Array(cap),
    omega: new Float32Array(cap),
    gSeat: new Float32Array(cap),
    gTan: new Float32Array(cap),
    drive: new Float32Array(cap),
    peak: new Float32Array(cap),
  };

  let theta = o.theta0 ?? 0;
  let omega = o.omega0 ?? 0;
  let t = 0;
  let lastPeak = Math.abs(theta);
  let n = 0;

  for (let i = 0; i <= steps; i++) {
    const push = o.drive ? Number(o.drive({ t, theta, omega, lastPeak })) || 0 : 0;
    const alphaOf = (th, om) => -(G0 / L) * Math.sin(th) - c * om + push;
    const alpha = alphaOf(theta, omega);
    if (i % stride === 0 && n < cap) {
      out.t[n] = t;
      out.theta[n] = theta;
      out.omega[n] = omega;
      out.gSeat[n] = (r * omega * omega + G0 * Math.cos(theta)) / G0;
      out.gTan[n] = (r * alpha + G0 * Math.sin(theta)) / G0;
      out.drive[n] = push;
      out.peak[n] = lastPeak;
      n++;
    }
    const k1o = alpha;
    const k1t = omega;
    const k2o = alphaOf(theta + (k1t * dt) / 2, omega + (k1o * dt) / 2);
    const k2t = omega + (k1o * dt) / 2;
    const k3o = alphaOf(theta + (k2t * dt) / 2, omega + (k2o * dt) / 2);
    const k3t = omega + (k2o * dt) / 2;
    const k4o = alphaOf(theta + k3t * dt, omega + k3o * dt);
    const k4t = omega + k3o * dt;
    const omegaNext = omega + ((k1o + 2 * k2o + 2 * k3o + k4o) * dt) / 6;
    const thetaNext = theta + ((k1t + 2 * k2t + 2 * k3t + k4t) * dt) / 6;
    if (omega !== 0 && Math.sign(omegaNext) !== Math.sign(omega)) lastPeak = Math.abs(thetaNext);
    theta = thetaNext;
    omega = omegaNext;
    t += dt;
  }

  const result = { n, sampleDt: stride * dt, duration: n ? out.t[n - 1] : 0, length: L, riderRadius: r };
  for (const [key, arr] of Object.entries(out)) result[key] = arr.subarray(0, n);
  let gMax = -Infinity;
  let gMin = Infinity;
  let peakMax = 0;
  for (let i = 0; i < n; i++) {
    gMax = Math.max(gMax, result.gSeat[i]);
    gMin = Math.min(gMin, result.gSeat[i]);
    peakMax = Math.max(peakMax, Math.abs(result.theta[i]));
  }
  result.summary = { gSeatMax: gMax, gSeatMin: gMin, amplitudeMax: peakMax };
  return result;
}

/** Interpolated pendulum state at `time`. */
export function pendulumAt(result, time) {
  const n = result.n;
  const f = clamp(time / result.sampleDt, 0, Math.max(0, n - 1));
  const i = Math.min(Math.max(0, n - 2), Math.floor(f));
  const j = Math.min(n - 1, i + 1);
  const w = f - i;
  const mix = (arr) => arr[i] + (arr[j] - arr[i]) * w;
  return {
    t: mix(result.t),
    theta: mix(result.theta),
    omega: mix(result.omega),
    gSeat: mix(result.gSeat),
    gTan: mix(result.gTan),
    drive: mix(result.drive),
    peak: result.peak[i],
  };
}
