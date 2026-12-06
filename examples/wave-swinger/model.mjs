// Wave swinger (chair swing) — every chair is a conical pendulum hung from a spinning crown.
//
// simModel(params, variant, t) is the single source of truth. For one slider setting it integrates a
// whole ride cycle once (spin-up, steady flight, spin-down), caches it, and returns the state at time
// `t`: how far the crown has turned, how far the chains have swung out, and the forces on one rider.
// The same numbers feed the 3D scene, the telemetry strip, the trace chart and the "now you try" check.
//
// Physics. In steady flight the chain's pull has exactly the sideways part that circling needs:
//
//   tan θ = ω²·(R + L·sin θ) / g          (chairSwing() in src/sim/rotation.mjs)
//
// R = radius of the hang points, L = chain length (hang point to the rider's centre of mass). Mass is
// on both sides and cancels. The crown speed ω(t) follows a smooth cycle envelope; the chair angle
// follows the steady solution through a short first-order lag, so the chairs drift out during spin-up
// instead of snapping. Forces are quasi-static: the chair rises slowly, so the upward part of the chain
// pull always carries the weight and riders feel 1 / cos θ along the chain.

import { G0, chairSwing, clamp, cycleEnvelope, radToRpm, rpmToRad } from "../../src/sim/index.mjs";

export const RIM_RADIUS = 6; // hang points, metres from the mast axis
export const CHAIRS = 20;
export const REST_CLEARANCE = 2.6; // rider's centre above the ground while the chains hang straight (m)

// One ride cycle, shortened so a story step can show all of it.
export const REST = 3; // parked at each end (s)
export const RAMP_UP = 10;
export const HOLD = 16;
export const RAMP_DOWN = 10;
export const CYCLE_SECONDS = REST + RAMP_UP + HOLD + RAMP_DOWN + REST;
export const LAG = 0.9; // time constant of the chairs following the crown (s)

const DT = 0.02; // integration step (s)
const T_UP = REST;
const T_HOLD = REST + RAMP_UP;
const T_DOWN = T_HOLD + HOLD;
const TWO_PI = Math.PI * 2;

/** Looping time windows of the cycle that story steps can ask for with `sim.phase`. */
export const WINDOWS = Object.freeze({
  cycle: [0, CYCLE_SECONDS], // the whole ride, entered in full flight
  rest: [0, REST - 0.5], // parked, chains straight
  spinup: [T_UP - 1, T_HOLD + 5], // from standstill to settled flight
  flight: [T_HOLD + 5, T_DOWN], // steady flight only
  freeze: [T_HOLD + HOLD / 2, T_HOLD + HOLD / 2], // one instant of steady flight, time stopped
});
const CYCLE_ENTRY = T_HOLD + 3; // the "cycle" window starts here so the ride is already flying

export const DEFAULTS = Object.freeze({ rpm: 8, chainLength: 5, riderMass: 80, phase: "cycle" });

// The presets change who is sitting in the tracked chair. Mass cancels out of the angle, so the chair
// hangs exactly where it did; only the forces scale.
export const VARIANTS = [
  { name: "adult", label: "Adult, 80 kg", defaults: { riderMass: 80 } },
  { name: "child", label: "Child, 40 kg", defaults: { riderMass: 40 } },
];

export const CONTROLS = [
  { id: "rpm", label: "Rotation speed", min: 4, max: 11, step: 0.1, unit: " rpm" },
  { id: "chainLength", label: "Chain length", min: 3.5, max: 6.5, step: 0.25, unit: " m" },
];

const cache = new Map();

/** One ride cycle for a given top speed (rpm) and chain length (m). Cached per slider setting. */
export function design(rpm, chainLength) {
  const key = `${rpm.toFixed(2)}|${chainLength.toFixed(3)}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const omegaTop = rpmToRad(rpm);
  const n = Math.round(CYCLE_SECONDS / DT) + 1;
  const omega = new Float64Array(n); // crown speed (rad/s)
  const theta = new Float64Array(n); // chain angle from vertical (rad)
  const angle = new Float64Array(n); // how far the crown has turned (rad)
  const follow = 1 - Math.exp(-DT / LAG);
  for (let i = 1; i < n; i++) {
    const w = omegaTop * cycleEnvelope(i * DT - T_UP, { rampUp: RAMP_UP, hold: HOLD, rampDown: RAMP_DOWN });
    const settled = chairSwing({ omega: w, pivotRadius: RIM_RADIUS, chainLength }).theta;
    omega[i] = w;
    theta[i] = theta[i - 1] + (settled - theta[i - 1]) * follow;
    angle[i] = angle[i - 1] + ((omega[i - 1] + w) / 2) * DT;
  }

  const flight = chairSwing({ omega: omegaTop, pivotRadius: RIM_RADIUS, chainLength });
  // The same ride at half the speed: the story quotes both angles to show how steeply one follows the other.
  const halfSpeed = chairSwing({ omega: omegaTop / 2, pivotRadius: RIM_RADIUS, chainLength });

  // Trace chart: the whole cycle against time, five samples a second.
  const stride = Math.round(0.2 / DT);
  const x = [];
  const rpmTrace = [];
  const angleTrace = [];
  const gTrace = [];
  for (let i = 0; i < n; i += stride) {
    x.push(i * DT);
    rpmTrace.push(radToRpm(omega[i]));
    angleTrace.push((theta[i] * 180) / Math.PI);
    gTrace.push(1 / Math.cos(theta[i]));
  }
  const trace = {
    key,
    title: "One ride cycle",
    xLabel: "time: spin up, fly, spin down →",
    x,
    series: [
      { id: "rpm", label: "Crown speed", unit: "rpm", digits: 1, color: "orange", values: rpmTrace, min: 0, max: 11 },
      { id: "angle", label: "Chair angle", unit: "deg", digits: 0, color: "teal", values: angleTrace, min: 0, max: 60 },
      {
        id: "g",
        label: "Felt g (along the chain)",
        unit: "g",
        digits: 2,
        color: "cobalt",
        values: gTrace,
        refs: [{ value: 1, label: "1 g" }],
        max: 2,
      },
    ],
  };

  const built = {
    key,
    rpm,
    chainLength,
    omegaTop,
    n,
    omega,
    theta,
    angle,
    turnPerCycle: angle[n - 1],
    trace,
    stats: {
      rimRadius: RIM_RADIUS,
      chairs: CHAIRS,
      chainLength,
      pivotHeight: chainLength + REST_CLEARANCE,
      targetRpm: rpm,
      cycleSeconds: CYCLE_SECONDS,
      // Steady flight at the top speed — what the slider setting settles to.
      flightAngle: flight.theta,
      flightAngleDeg: (flight.theta * 180) / Math.PI,
      halfSpeedRpm: rpm / 2,
      halfSpeedAngleDeg: (halfSpeed.theta * 180) / Math.PI,
      flightRadius: flight.radius,
      flightSpeed: flight.speed,
      flightSpeedKmh: flight.speed * 3.6,
      flightG: flight.gFelt,
      flightHeight: REST_CLEARANCE + flight.heightGain,
      flightLapTime: omegaTop > 1e-6 ? TWO_PI / omegaTop : 0,
    },
  };
  if (cache.size > 32) cache.delete(cache.keys().next().value);
  cache.set(key, built);
  return built;
}

/** Crown speed, chain angle and crown rotation at `time` seconds into the cycle (linear interpolation). */
export function cycleAt(d, time) {
  const f = clamp(time, 0, CYCLE_SECONDS) / DT;
  const i = Math.min(d.n - 2, Math.floor(f));
  const w = f - i;
  return {
    omega: d.omega[i] + (d.omega[i + 1] - d.omega[i]) * w,
    theta: d.theta[i] + (d.theta[i + 1] - d.theta[i]) * w,
    angle: d.angle[i] + (d.angle[i + 1] - d.angle[i]) * w,
  };
}

const num = (v, fallback) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
const wrapTurn = (a) => a - Math.floor(a / TWO_PI) * TWO_PI;

/**
 * @param {{ rpm?: number, chainLength?: number, riderMass?: number, phase?: string }} params
 * @param {string} variant
 * @param {number} t   seconds since the current step began
 */
export function simModel(params = {}, variant = "adult", t = 0) {
  const rpm = clamp(num(params.rpm, DEFAULTS.rpm), 0, 14);
  const chainLength = clamp(num(params.chainLength, DEFAULTS.chainLength), 2.5, 8);
  const riderMass = clamp(num(params.riderMass, DEFAULTS.riderMass), 5, 200);
  const d = design(rpm, chainLength);

  // Each story step loops its own stretch of the cycle.
  const phase = WINDOWS[params.phase] ? params.phase : "cycle";
  const [t0, t1] = WINDOWS[phase];
  const span = t1 - t0;
  const time = Math.max(0, num(t, 0));
  let rideT;
  let crownAngle;
  if (phase === "cycle") {
    // The ride runs cycle after cycle; the step drops in while it is flying.
    const u = time + CYCLE_ENTRY;
    const laps = Math.floor(u / CYCLE_SECONDS);
    rideT = u - laps * CYCLE_SECONDS;
    crownAngle = cycleAt(d, rideT).angle + laps * d.turnPerCycle;
  } else if (phase === "flight") {
    // Steady flight never has to jump back: the crown just keeps turning at the top speed.
    rideT = t0 + (time % span);
    crownAngle = d.omegaTop * time;
  } else if (phase === "freeze") {
    rideT = t0;
    crownAngle = 0; // the tracked chair is held at the +x side, square-on to the close camera
  } else {
    rideT = t0 + (time % span);
    crownAngle = cycleAt(d, rideT).angle;
  }
  const now = cycleAt(d, rideT);

  // Forces on the rider in the tracked chair.
  const theta = now.theta;
  const orbitRadius = RIM_RADIUS + chainLength * Math.sin(theta);
  const speed = now.omega * orbitRadius;
  const weight = riderMass * G0;
  const gFelt = 1 / Math.cos(theta);

  return {
    ...d.stats,
    variant,
    phase,
    layoutKey: chainLength.toFixed(3),
    riderMass,
    rideT,
    crownAngle: wrapTurn(crownAngle), // rad, for the scene to rotate the crown
    omega: now.omega,
    rpm: radToRpm(now.omega),
    chairAngle: theta, // rad from vertical
    chairAngleDeg: (theta * 180) / Math.PI,
    orbitRadius,
    riderHeight: REST_CLEARANCE + chainLength * (1 - Math.cos(theta)),
    speed,
    speedKmh: speed * 3.6,
    lapTime: now.omega > 0.05 ? TWO_PI / now.omega : 0, // 0 = not turning
    gFelt,
    weight, // N, straight down
    tension: weight * gFelt, // N, along the chain
    inwardForce: weight * Math.tan(theta), // N, the sideways part of the chain pull: the net force
    centripetal: riderMass * now.omega * now.omega * orbitRadius, // N, what circling at this radius needs
    flightTension: weight * d.stats.flightG,
    flightInward: weight * Math.tan(d.stats.flightAngle),
    trace: { ...d.trace, cursor: rideT },
  };
}
