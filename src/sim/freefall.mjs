// Drop towers: lift, hold, free fall, eddy-current (magnetic) braking, settle.
//
// Free fall:        a = −g                      riders feel 0 g
// Magnetic brake:   a = −g + k·|v|              k = c / m (1/s). The force is proportional to speed,
//                                               needs no power, and can never fully stop the car:
//                                               it settles at the terminal speed g / k.
// Felt g (seat):    gFelt = (a + g) / g  →  k·|v| / g while braking
//
// The fins and magnets fix c (N per m/s). A heavier, fuller gondola has a smaller k = c/m, so it brakes
// more gently and creeps down a little faster — which is why the brake zone is sized for the full load.

import { G0, clamp } from "./vec.mjs";

/** Speed after falling `height` metres from rest with no losses. */
export const freeFallSpeed = (height) => Math.sqrt(2 * G0 * Math.max(0, height));

/** Seconds to fall `height` metres from rest. */
export const freeFallTime = (height) => Math.sqrt((2 * Math.max(0, height)) / G0);

/** Terminal speed inside an eddy-current brake with rate `k` (1/s). */
export const terminalSpeed = (k) => G0 / k;

/**
 * One full cycle of a drop tower.
 * Heights are measured from the loading position (0) up to `topHeight`.
 *
 * @param {{
 *   topHeight: number,        release height (m)
 *   brakeTop: number,         height where the magnetic brake fins begin (m)
 *   k: number,                brake rate c/m (1/s)
 *   liftSpeed?: number,       m/s
 *   holdTop?: number,         seconds held at the top
 *   holdBottom?: number,      seconds parked before the lift
 *   cushionHeight?: number,   final stretch where the catch/air cushion brings the car to rest (m)
 *   dt?: number, sampleDt?: number,
 * }} o
 */
export function simulateDropTower(o) {
  const top = o.topHeight;
  const brakeTop = clamp(o.brakeTop, 0.5, top);
  const k = o.k;
  const liftSpeed = o.liftSpeed ?? 4;
  const holdTop = o.holdTop ?? 2.5;
  const holdBottom = o.holdBottom ?? 2;
  const cushion = o.cushionHeight ?? 1.2;
  const dt = o.dt ?? 0.002;
  const sampleDt = o.sampleDt ?? 0.02;
  const stride = Math.max(1, Math.round(sampleDt / dt));

  const t = [];
  const h = [];
  const v = [];
  const g = [];
  const phase = [];
  const marks = {};
  let time = 0;
  let height = 0;
  let speed = 0; // positive = upward
  let step = 0;
  const push = (felt, name) => {
    if (step % stride === 0) {
      t.push(time);
      h.push(height);
      v.push(speed);
      g.push(felt);
      phase.push(name);
    }
    step++;
    time += dt;
  };

  // 1. Parked at the bottom.
  for (let e = 0; e < holdBottom; e += dt) push(1, "load");
  // 2. Lift: ease up to speed, climb, ease to a stop at the top.
  marks.liftStart = time;
  const ramp = 1.2; // m/s² for the catch car
  while (height < top - 1e-6) {
    const remaining = top - height;
    const want = Math.min(liftSpeed, Math.sqrt(2 * ramp * Math.max(remaining, 0)) + 0.02);
    const a = clamp((want - speed) / 0.25, -ramp, ramp);
    speed = Math.max(0.02, speed + a * dt);
    height = Math.min(top, height + speed * dt);
    push(1 + a / G0, "lift");
  }
  speed = 0;
  height = top;
  // 3. Hold at the top.
  marks.holdStart = time;
  for (let e = 0; e < holdTop; e += dt) push(1, "hold");
  // 4. Release: free fall to the brake fins.
  marks.release = time;
  while (height > brakeTop) {
    speed -= G0 * dt;
    height += speed * dt;
    push(0, "fall");
  }
  marks.brakeEntry = time;
  const entrySpeed = Math.abs(speed);
  // 5. Magnetic braking down to the cushion (exact exponential step, stable for any k·dt).
  let peakG = 0;
  const vt = -G0 / k;
  while (height > cushion && time < 600) {
    const decay = Math.exp(-k * dt);
    const next = vt + (speed - vt) * decay;
    height += vt * dt + ((speed - vt) * (1 - decay)) / k;
    const felt = (k * Math.abs(speed)) / G0;
    peakG = Math.max(peakG, felt);
    speed = next;
    push(felt, "brake");
  }
  marks.cushion = time;
  const cushionEntrySpeed = Math.abs(speed);
  // 6. Settle: constant deceleration over the cushion height.
  const settleA = (speed * speed) / (2 * Math.max(height, 0.05));
  while (speed < -0.01 && height > 0) {
    speed = Math.min(0, speed + settleA * dt);
    height = Math.max(0, height + speed * dt);
    push(1 + settleA / G0, "settle");
  }
  speed = 0;
  height = 0;
  marks.end = time;
  for (let e = 0; e < 1.5; e += dt) push(1, "load");

  return {
    n: t.length,
    sampleDt: stride * dt,
    duration: t[t.length - 1],
    t,
    h,
    v,
    g,
    phase,
    marks,
    summary: {
      entrySpeed,
      peakG,
      terminalSpeed: G0 / k,
      cushionEntrySpeed,
      settleG: 1 + settleA / G0,
      freeFallHeight: top - brakeTop,
      freeFallTime: marks.brakeEntry - marks.release,
    },
  };
}

/** Interpolated tower state at `time` (clamped). */
export function towerAt(result, time) {
  const n = result.n;
  const f = clamp(time / result.sampleDt, 0, Math.max(0, n - 1));
  const i = Math.min(Math.max(0, n - 2), Math.floor(f));
  const j = Math.min(n - 1, i + 1);
  const w = f - i;
  const mix = (arr) => arr[i] + (arr[j] - arr[i]) * w;
  return { t: mix(result.t), h: mix(result.h), v: mix(result.v), g: mix(result.g), phase: result.phase[i] };
}
