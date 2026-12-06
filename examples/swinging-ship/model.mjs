// Swinging ship — a boat on a pendulum, pumped up by a drive tyre under the keel.
//
// simModel(params, variant, t) is the single source of truth. For each slider setting it integrates
// one whole ride through the physics library — pump-up from rest, a few swings at full height, then
// braking back to rest — and returns the state at time `t` inside the window the current story step
// loops. The same numbers feed the 3D scene, the telemetry strip, the trace chart and the
// "now you try" check.
//
// The ship is modelled as a simple pendulum of length `arm` (pivot → the line the riders sit on).
// Mass never appears: gravity and the tyre's push are both taken per unit of the ship's weight.
// Every row sits on that line, with its seat square to the arm through it, so "seat load" means
// the part of what a rider feels that runs along that arm. A real, heavier-keeled hull swings a
// little differently, and a loaded one keeps almost, not exactly, the beat of an empty one.

import {
  DEG,
  G0,
  bottomG,
  clamp,
  pendulumAt,
  pendulumPeriod,
  simulatePendulum,
  smallAnglePeriod,
} from "../../src/sim/index.mjs";

// ---- The boat (metres). The scene builds its geometry from these same numbers. ----
export const KEEL_DROP = 1.5; // keel rail below the line the riders sit on
export const KEEL_HALF_ARC = 5.4; // half-length of the keel rail, measured along its own arc
export const HULL_HALF_ARC = 5.75; // half-length of the hull, measured along the seat line
export const TYRE_RADIUS = 0.85;
export const TYRE_TOP = 2.2; // crown of the drive tyre above the ground = lowest point of the keel
/** Rows either side of the centre line, as metres along the seat line. Row 0 is the middle, row 4 the end. */
export const ROW_ARCS = Object.freeze([0.55, 1.46, 2.37, 3.28, 4.19]);
export const MID_ROW = 0;
export const END_ROW = ROW_ARCS.length - 1;

// ---- The drive ----
export const TYRE_PUSH_G = 0.05; // the tyre's push on the keel, as a fraction of the ship's weight
export const DAMPING = 0.005; // bearings and air (1/s): about 2% of the swing's energy per half-swing
export const HOLD_SWINGS = 3; // full swings at the target height before the brake phase
const BRAKE_SOFT = 0.03; // rad/s: below this keel speed the brake eases off so the ship parks dead centre
const REST = 1.6; // seconds the ship hangs still at the end of the ride
const TRACE_POINTS = 520;

export const DEFAULTS = Object.freeze({ swing: 60, arm: 12, row: MID_ROW, phase: "cycle" });

export const VARIANTS = [
  { name: "middle", label: "Middle row", defaults: { row: MID_ROW } },
  { name: "end", label: "End row", defaults: { row: END_ROW } },
];

export const CONTROLS = [
  { id: "swing", label: "Swing angle", min: 20, max: 75, step: 1, unit: "°" },
  { id: "arm", label: "Arm length", min: 10, max: 14, step: 0.5, unit: " m" },
];

/** Geometry that follows from the arm length. Shared with the scene so both agree to the millimetre. */
export function layout(arm) {
  const keelRadius = arm + KEEL_DROP;
  return {
    arm,
    keelRadius,
    pivotHeight: keelRadius + TYRE_TOP,
    driveZone: KEEL_HALF_ARC / keelRadius, // the tyre can only touch the keel inside ±this angle (rad)
    hullHalfAngle: HULL_HALF_ARC / arm,
    rowAngles: ROW_ARCS.map((s) => s / arm), // each row's angle from the centre line of the boat (rad)
  };
}

/** ∫ω dθ over one free half-swing of amplitude A: damping takes `DAMPING` times this out of the swing. */
function halfSwingAction(k, amplitude) {
  const n = 96;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const u = -Math.PI / 2 + ((i + 0.5) * Math.PI) / n;
    const th = amplitude * Math.sin(u);
    sum += Math.sqrt(Math.max(0, 2 * k * (Math.cos(th) - Math.cos(amplitude)))) * amplitude * Math.cos(u);
  }
  return (sum * Math.PI) / n;
}

/**
 * The ride controller, as the drive function the integrator calls once per time step.
 *   pump   push the keel the way it is already moving, every pass, sized so the next peak lands on target
 *   hold   the same rule now only tops up what bearings and air took out
 *   brake  the same tyre pushes against the motion until the ship hangs still
 * The tyre only acts while the keel is over it (|θ| < zone).
 */
function makeController({ arm, zone, accel, target }) {
  const k = G0 / arm;
  const eTarget = k * (1 - Math.cos(target));
  const loss = DAMPING * halfSwingAction(k, target);
  const fullPass = accel * 2 * Math.min(zone, target);
  const marks = { full: NaN, hold: NaN, brake: NaN };
  let stage = "pump";
  let swings = 0;
  let prevTheta = 0;

  const drive = ({ t, theta, omega, lastPeak }) => {
    const crossed = prevTheta < 0 && theta >= 0; // through the bottom, moving toward +x
    prevTheta = theta;
    if (stage === "pump" && lastPeak >= target * 0.98) {
      stage = "arrive";
      marks.full = t;
    } else if (stage === "arrive" && crossed) {
      stage = "hold";
      marks.hold = t;
    } else if (stage === "hold" && crossed) {
      swings += 1;
      if (swings >= HOLD_SWINGS) {
        stage = "brake";
        marks.brake = t;
      }
    }
    if (Math.abs(theta) >= zone) return 0;
    if (stage === "brake") return -accel * clamp(omega / BRAKE_SOFT, -1, 1);
    const eLast = k * (1 - Math.cos(lastPeak));
    const level = clamp((eTarget - eLast + loss) / fullPass, 0, 1);
    return (omega < 0 ? -1 : 1) * accel * level;
  };
  return { drive, marks };
}

const cache = new Map();

/** Everything about one configuration that does not depend on time. Cached per slider setting. */
export function design(swing, arm) {
  const key = `${swing.toFixed(2)}|${arm.toFixed(2)}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const lay = layout(arm);
  const target = swing * DEG;
  // Tyre force F = TYRE_PUSH_G · m·g at the keel radius, on a ship of inertia m·arm²: mass cancels.
  const accel = (TYRE_PUSH_G * G0 * lay.keelRadius) / (arm * arm);

  let run = null;
  let marks = null;
  let stop = NaN;
  for (const duration of [240, 480, 960]) {
    const ctl = makeController({ arm, zone: lay.driveZone, accel, target });
    run = simulatePendulum({ length: arm, riderRadius: arm, damping: DAMPING, drive: ctl.drive, duration, dt: 0.005, sampleDt: 0.02 });
    marks = ctl.marks;
    if (!Number.isFinite(marks.brake)) continue;
    // The ride is over after the last sample that still moves.
    let last = run.n - 1;
    while (last > 0 && Math.abs(run.theta[last]) < 0.003 && Math.abs(run.omega[last]) < 0.003) last--;
    stop = run.t[last];
    if (stop > marks.brake && stop + REST < run.duration) break;
  }
  const completed = Number.isFinite(stop) && stop + REST < run.duration;
  if (!completed) {
    // Never reached in the slider range; keep every window finite all the same.
    marks = { full: run.duration * 0.4, hold: run.duration * 0.45, brake: run.duration * 0.6 };
    stop = run.duration - REST - 0.1;
  }
  const total = stop + REST;
  const sampleIndex = (time) => clamp(Math.round(time / run.sampleDt), 0, run.n - 1);
  const i0 = sampleIndex(marks.hold);
  const i1 = sampleIndex(marks.brake);

  // Measured over the swings at full height.
  let amplitude = 0;
  let omegaMax = 0;
  for (let i = i0; i <= i1; i++) {
    amplitude = Math.max(amplitude, Math.abs(run.theta[i]));
    omegaMax = Math.max(omegaMax, Math.abs(run.omega[i]));
  }
  // What a rider feels has two parts. Through the seat, along the arm: cos(angle from straight
  // down) + r·ω²/g. Along the swing: nothing for a seat on the centre line, because boat and rider
  // fall back along the arc together; a row further round the hull is pulled along the arc a
  // little harder than the boat as a whole accelerates, and the lap bar makes up that difference.
  const rowG = (i, phi) => Math.cos(run.theta[i] + phi) + (arm * run.omega[i] * run.omega[i]) / G0;
  const rowSideG = (i, phi) => run.gTan[i] + Math.sin(run.theta[i] + phi) - Math.sin(run.theta[i]);
  const rows = lay.rowAngles.map((phi) => {
    let top = Infinity;
    let topIndex = i0;
    let bottom = -Infinity;
    for (let i = i0; i <= i1; i++) {
      const g = rowG(i, phi);
      if (g < top) {
        top = g;
        topIndex = i;
      }
      if (g > bottom) bottom = g;
    }
    const side = Math.abs(rowSideG(topIndex, phi));
    return {
      angle: phi,
      topG: top, // lightest moment through the seat, at the high end of the swing
      topSideG: side, // what the lap bar carries at that moment
      topTotalG: Math.hypot(top, side), // everything the rider feels at that moment
      bottomG: bottom, // heaviest moment, through the bottom
      rise: arm * (Math.cos(phi) - Math.cos(amplitude + phi)), // metres climbed from hanging still to the top
      topAngle: amplitude + phi, // how far round from straight down the row gets
    };
  });

  // Count the passes over the tyre during pump-up (each pass is half a swing).
  let pumpPasses = 0;
  for (let i = 1; i <= i0; i++) if (run.theta[i - 1] < 0 !== run.theta[i] < 0) pumpPasses++;
  let brakePasses = 0;
  for (let i = i1 + 1; i < run.n && run.t[i] <= stop; i++) {
    if (run.theta[i - 1] < 0 !== run.theta[i] < 0 && Math.abs(run.omega[i]) > 0.05) brakePasses++;
  }

  const period = (marks.brake - marks.hold) / HOLD_SWINGS;
  const windows = {
    cycle: [0, total], // the whole ride; the loop is entered at full swing (see simModel)
    pump: [0, marks.hold + period],
    swing: [marks.hold, marks.brake],
    brake: [marks.brake - 1, total],
  };

  // Chart: the whole ride against time. The g series depends on the tracked row, so it is built on demand.
  const x = new Array(TRACE_POINTS);
  const angle = new Array(TRACE_POINTS);
  const push = new Array(TRACE_POINTS);
  const samples = new Array(TRACE_POINTS);
  for (let i = 0; i < TRACE_POINTS; i++) {
    x[i] = (total * i) / (TRACE_POINTS - 1);
    const st = pendulumAt(run, x[i]);
    samples[i] = st;
    angle[i] = st.theta / DEG;
    push[i] = ((st.omega < 0 ? -st.drive : st.drive) / accel) * 100;
  }
  const traces = new Map();
  const traceFor = (row) => {
    let tr = traces.get(row);
    if (!tr) {
      const phi = lay.rowAngles[row];
      tr = {
        key: `${key}|${row}`,
        title: "One ride, start to stop",
        xLabel: "time →",
        x,
        series: [
          { id: "angle", label: "Swing angle", unit: "°", digits: 0, color: "gold", values: angle, refs: [{ value: 0, label: "0°" }] },
          {
            id: "g",
            label: row === END_ROW ? "Seat load (end row)" : row === MID_ROW ? "Seat load (middle row)" : "Seat load",
            unit: "g",
            digits: 2,
            color: "teal",
            values: samples.map((st) => Math.cos(st.theta + phi) + (arm * st.omega * st.omega) / G0),
            refs: [{ value: 1, label: "1 g" }, { value: 0, label: "0 g" }],
          },
          { id: "push", label: "Tyre push", unit: "%", digits: 0, color: "orange", values: push, refs: [{ value: 0, label: "brake ↓" }], min: -100, max: 100 },
        ],
      };
      traces.set(row, tr);
    }
    return tr;
  };

  const mid = rows[MID_ROW];
  const end = rows[END_ROW];
  const built = {
    key,
    lay,
    run,
    marks,
    stop,
    total,
    accel,
    windows,
    rows,
    traceFor,
    stats: {
      swing,
      arm,
      completed,
      swingDeg: amplitude / DEG, // what the ride actually holds
      period, // measured: one full swing, there and back
      periodExact: pendulumPeriod(arm, amplitude),
      periodSmall: smallAnglePeriod(arm),
      topSpeed: arm * omegaMax,
      topSpeedKmh: arm * omegaMax * 3.6,
      idealBottomG: bottomG(amplitude, arm, arm),
      midTopG: mid.topG,
      midBottomG: mid.bottomG,
      midRise: mid.rise,
      midTopTotalG: mid.topTotalG,
      endTopG: end.topG,
      endTopSideG: end.topSideG,
      endTopTotalG: end.topTotalG,
      endBottomG: end.bottomG,
      endRise: end.rise,
      endExtraRise: end.rise - mid.rise,
      rowGapDeg: (end.angle - mid.angle) / DEG, // how much further round the hull the end row sits
      endTopDeg: end.topAngle / DEG,
      endRowDeg: end.angle / DEG,
      pumpSeconds: marks.hold,
      pumpSwings: pumpPasses / 2,
      brakeSeconds: stop - marks.brake,
      brakeSwings: brakePasses / 2,
      rideSeconds: total,
      tyrePushG: TYRE_PUSH_G,
      driveZoneDeg: lay.driveZone / DEG,
      pivotHeight: lay.pivotHeight,
      keelRadius: lay.keelRadius,
    },
  };
  if (cache.size > 24) cache.delete(cache.keys().next().value);
  cache.set(key, built);
  return built;
}

const num = (v, fallback) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

/**
 * @param {{ swing?: number, arm?: number, row?: number, phase?: string }} params
 * @param {string} variant
 * @param {number} t   seconds since the current step began
 */
export function simModel(params = {}, variant = "middle", t = 0) {
  const swing = clamp(num(params.swing, DEFAULTS.swing), 15, 80);
  const arm = clamp(num(params.arm, DEFAULTS.arm), 9, 15);
  const row = clamp(Math.round(num(params.row, DEFAULTS.row)), 0, ROW_ARCS.length - 1);
  const d = design(swing, arm);
  const lay = d.lay;

  // Each story step loops its own stretch of the ride.
  const phase = d.windows[params.phase] ? params.phase : "cycle";
  const [t0, t1] = d.windows[phase];
  const span = Math.max(0.5, t1 - t0);
  const local = Math.max(0, num(t, 0)) % span;
  // The whole-ride loop is entered at full swing: rest → pump → hold → brake → rest is seamless anywhere.
  const rideT = phase === "cycle" ? (d.marks.hold + local) % span : t0 + local;
  const st = pendulumAt(d.run, rideT);

  const phi = lay.rowAngles[row];
  const other = row === END_ROW ? MID_ROW : END_ROW;
  const phiOther = lay.rowAngles[other];
  const spin = (arm * st.omega * st.omega) / G0;
  const seatG = Math.cos(st.theta + phi) + spin;
  const stage = rideT >= d.stop ? "rest" : rideT >= d.marks.brake ? "brake" : rideT >= d.marks.hold ? "hold" : "pump";
  // +1 = pushing the way the keel moves, −1 = pushing against it.
  const driveLevel = clamp((st.omega < 0 ? -st.drive : st.drive) / d.accel, -1, 1);

  return {
    ...d.stats,
    variant,
    phase,
    stage,
    layoutKey: arm.toFixed(2),
    rideT,
    row,
    rowDeg: phi / DEG,
    rowAngle: phi,
    otherRowAngle: phiOther,
    theta: st.theta,
    thetaDeg: st.theta / DEG,
    omega: st.omega,
    speed: arm * Math.abs(st.omega),
    speedKmh: arm * Math.abs(st.omega) * 3.6,
    seatG,
    otherG: Math.cos(st.theta + phiOther) + spin,
    tanG: st.gTan + Math.sin(st.theta + phi) - Math.sin(st.theta),
    rowTopG: d.rows[row].topG,
    rowBottomG: d.rows[row].bottomG,
    rowRise: d.rows[row].rise,
    driveLevel,
    driveDir: st.drive > 1e-6 ? 1 : st.drive < -1e-6 ? -1 : 0, // which way the tyre shoves the keel (±x)
    contact: Math.abs(st.theta) < lay.driveZone,
    tyreSpin: -(lay.keelRadius * st.theta) / TYRE_RADIUS, // rim speed matched to the keel
    peak: st.peak,
    peakDeg: st.peak / DEG,
    trace: liveTrace(d.traceFor(row), rideT, st.theta / DEG, seatG, driveLevel * 100),
  };
}

const tidy = (v, digits) => {
  const f = 10 ** digits;
  return Math.round(v * f) / f + 0; // never "-0"
};

/** The cached chart with this frame's cursor and readouts. The arrays are never copied. */
function liveTrace(tr, cursor, angleDeg, g, pushPct) {
  tr.series[0].now = tidy(angleDeg, 0);
  tr.series[1].now = tidy(g, 2);
  tr.series[2].now = tidy(pushPct, 0);
  return { ...tr, cursor };
}
