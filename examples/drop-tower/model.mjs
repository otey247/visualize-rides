// Drop tower — a ring gondola is hauled up a tower, let go, and caught by magnets.
//
// simModel(params, variant, t) is the single source of truth. It runs one full cycle of the tower
// through the physics library for the current slider values (cached), then returns the state at
// time `t` inside the stretch of the ride the current story step is looping. The same numbers feed
// the 3D scene, the telemetry strip, the trace chart and the "now you try" check.
//
// Simplifications, stated once:
//  - the brake rate k = c / m is constant over the whole fin rack, so the braking force is exactly
//    proportional to speed and peaks on the first fin. Real towers taper the first fins so that the
//    force builds over a few tenths of a second instead of arriving at once;
//  - air drag is ignored (it would take a few km/h off the speed at the fins);
//  - the final catch is a constant deceleration over the buffer stroke.

import { clamp, freeFallSpeed, simulateDropTower, smootherstep, towerAt } from "../../src/sim/index.mjs";

export const SEATS = 24; // outward-facing seats around the ring
export const GONDOLA_MASS = 12000; // empty gondola: ring, seats, restraints, magnet packs (kg)
export const RIDER_MASS = 75; // kg
export const BRAKE_C = 19320; // eddy-current brake constant c: newtons of drag per m/s of speed
export const LIFT_SPEED = 5; // catch-car hoist speed (m/s)
export const HOLD_TOP = 2.5; // seconds the gondola hangs at the top
export const CATCH_HEIGHT = 4.5; // stroke of the buffers that finish the stop (m)
export const MAX_RIDER_G = 5; // no setting a visitor can reach may load riders harder than this
export const MAX_BUFFER_G = 3; // … or let the buffers finish the stop harder than this
export const RETURN_SPEED = 8; // fastest the empty catch car travels on its way back down (m/s)
export const BRAKE_REF_SPEED = 27; // speed at which the brake glow is fully lit (m/s)
export const SLOW_MOTION = 0.5; // playback rate of the two braking steps

export const DEFAULTS = Object.freeze({ releaseHeight: 60, brakeHeight: 26, riders: SEATS, phase: "ride" });

// The presets change only the load. The magnets and fins (c) stay the same, so k = c / m changes:
// a lighter gondola is braked harder. The gondola itself is most of the moving mass, which keeps
// that difference to about a tenth, as on a real tower.
export const VARIANTS = [
  { name: "full", label: "Full gondola", defaults: { riders: SEATS } },
  { name: "light", label: "Nearly empty", defaults: { riders: 4 } },
];

export const CONTROLS = [
  // The ranges stop where the ride would stop being rideable: with these magnets, a taller release
  // or a shorter fin rack would brake a lightly loaded gondola harder than MAX_RIDER_G.
  { id: "releaseHeight", label: "Release height", min: 45, max: 72, step: 1, unit: " m" },
  { id: "brakeHeight", label: "Brake zone", min: 24, max: 34, step: 1, unit: " m" },
];

const PHASE_LABELS = {
  load: "Loading",
  lift: "Lift",
  hold: "Hold",
  fall: "Free fall",
  brake: "Magnetic brake",
  settle: "Final catch",
};

/** Moving mass (kg) and brake rate k = c / m (1/s) for a number of riders. */
export function loadFor(riders) {
  const massKg = GONDOLA_MASS + RIDER_MASS * riders;
  return { massKg, k: BRAKE_C / massKg };
}

const cache = new Map();

/** Build one trace table (shared x axis + three series) from the samples in [i0, i1]. */
function buildTrace(run, key, { i0, i1, coarse, origin, title, xLabel, parkedUntil }) {
  const x = [];
  const height = [];
  const speedKmh = [];
  const felt = [];
  for (let i = i0; i <= i1; i++) {
    // The slow phases are thinned out; every sample of the fall, the brake and the catch is kept so
    // the chart shows the real peak.
    const slow = run.phase[i] === "load" || run.phase[i] === "lift" || run.phase[i] === "hold";
    if (slow && coarse > 1 && i % coarse !== 0 && i !== i0 && i !== i1) continue;
    x.push(run.t[i] - origin);
    height.push(run.h[i]);
    speedKmh.push(Math.abs(run.v[i]) * 3.6);
    felt.push(run.g[i]);
  }
  if (parkedUntil > run.duration) {
    // Parked at the bottom while the catch car comes back down: nothing moves, riders feel 1 g.
    x.push(parkedUntil - origin);
    height.push(0);
    speedKmh.push(0);
    felt.push(1);
  }
  let peak = 1;
  for (const g of felt) if (g > peak) peak = g;
  return {
    key,
    title,
    xLabel,
    x,
    series: [
      { id: "height", label: "Height", unit: "m", digits: 1, color: "gold", values: height, min: 0 },
      { id: "speed", label: "Speed", unit: "km/h", digits: 0, color: "cobalt", values: speedKmh, min: 0 },
      {
        id: "g",
        label: "Felt g",
        unit: "g",
        digits: 1,
        color: "teal",
        values: felt,
        min: -0.15 * peak, // leaves room under the 0 g line for its label, however tall the peak
        refs: [{ value: 1, label: "1 g" }, { value: 0, label: "0 g" }],
      },
    ],
  };
}

/** Everything about one configuration that does not depend on time. Cached per slider setting. */
export function design(releaseHeight, brakeHeight, riders) {
  const key = `${releaseHeight.toFixed(2)}|${brakeHeight.toFixed(2)}|${riders}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const { massKg, k } = loadFor(riders);
  const run = simulateDropTower({
    topHeight: releaseHeight,
    brakeTop: brakeHeight,
    k,
    liftSpeed: LIFT_SPEED,
    holdTop: HOLD_TOP,
    cushionHeight: CATCH_HEIGHT,
  });
  const m = run.marks;
  const s = run.summary;

  // The empty catch car waits a moment, then eases back down to pick the gondola up again.
  const returnStart = m.release + 0.9;
  const returnSeconds = (1.875 * releaseHeight) / RETURN_SPEED; // smootherstep peaks at 1.875 × mean speed
  const relatch = returnStart + returnSeconds;
  const cycleSeconds = relatch + 1.2;

  // Each story step loops its own stretch of the cycle: [from, to] in ride seconds, played at
  // `rate` (the stop itself lasts under two seconds, so its two steps run at half speed), then
  // `hold` seconds frozen on the last frame. The free-fall window ends on the last sample before
  // the fins, so its freeze frame shows the top speed with the riders still weightless.
  const lastFall = (run.phase.indexOf("brake") - 1) * run.sampleDt;
  const windows = {
    cycle: { from: 0, to: cycleSeconds, rate: 1, hold: 1 },
    ride: { from: m.holdStart - 5, to: run.duration + 0.6, rate: 1, hold: 1.2 },
    lift: { from: m.liftStart - 1, to: m.holdStart + 0.4, rate: 1, hold: 1 },
    release: { from: m.holdStart - 2, to: m.release + 1.3, rate: 1, hold: 1.2 },
    fall: { from: m.release - 1.5, to: lastFall, rate: 1, hold: 0.9 },
    brake: { from: m.brakeEntry - 0.7, to: m.end + 0.5, rate: SLOW_MOTION, hold: 1 },
    // Mostly approach and buffer stroke, little time parked: the buffers only show while they work.
    // Opens just after the brakes take hold (never in free fall), so the step shows the
    // gondola coming down onto them.
    catch: { from: Math.max(m.brakeEntry + 0.05, m.cushion - 1.5), to: m.end + 0.1, rate: SLOW_MOTION, hold: 0.4 },
    drop: { from: m.release - 1.2, to: m.end + 1, rate: 1, hold: 1 },
  };

  const index = (time) => clamp(Math.round(time / run.sampleDt), 0, run.n - 1);
  const dropTrace = {
    i0: index(m.release - 1.2),
    i1: run.n - 1,
    coarse: 1,
    origin: m.release,
    xLabel: "seconds since release →",
  };
  const traces = {
    cycle: buildTrace(run, `${key}|cycle`, {
      i0: 0,
      i1: run.n - 1,
      coarse: 6,
      origin: 0,
      title: "One full cycle",
      xLabel: "time →",
      parkedUntil: cycleSeconds,
    }),
    drop: buildTrace(run, `${key}|drop`, { ...dropTrace, title: "The drop, second by second" }),
  };
  // Same curves, retitled for the steps that replay the stop in slow motion.
  traces.slow = { ...traces.drop, key: `${key}|slow`, title: "The stop, at half speed" };

  const fallHeight = releaseHeight - brakeHeight;
  const built = {
    key,
    layoutKey: `${releaseHeight.toFixed(2)}|${brakeHeight.toFixed(2)}`,
    run,
    windows,
    traces,
    returnStart,
    returnSeconds,
    relatch,
    stats: {
      releaseHeight,
      brakeHeight,
      bufferStroke: CATCH_HEIGHT,
      seats: SEATS,
      riders,
      massKg,
      k,
      fallHeight,
      freeFallSeconds: s.freeFallTime,
      entrySpeed: s.entrySpeed,
      entrySpeedKmh: s.entrySpeed * 3.6,
      idealEntrySpeedKmh: freeFallSpeed(fallHeight) * 3.6,
      peakG: s.peakG,
      peakBrakeKN: (BRAKE_C * s.entrySpeed) / 1000,
      terminalSpeed: s.terminalSpeed,
      terminalSpeedKmh: s.terminalSpeed * 3.6,
      brakeSeconds: m.cushion - m.brakeEntry,
      bufferSpeed: s.cushionEntrySpeed, // speed the magnets hand over to the buffers
      bufferSpeedKmh: s.cushionEntrySpeed * 3.6,
      bufferG: s.settleG,
      liftSeconds: m.holdStart - m.liftStart,
      holdSeconds: m.release - m.holdStart,
      rideSeconds: run.duration,
      cycleSeconds,
    },
  };
  if (cache.size > 32) cache.delete(cache.keys().next().value);
  cache.set(key, built);
  return built;
}

const num = (v, fallback) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

/**
 * @param {{ releaseHeight?: number, brakeHeight?: number, riders?: number, phase?: string }} params
 * @param {string} variant
 * @param {number} t   seconds since the current step began
 */
export function simModel(params = {}, variant = "full", t = 0) {
  const releaseHeight = clamp(num(params.releaseHeight, DEFAULTS.releaseHeight), 40, 80);
  const brakeHeight = clamp(num(params.brakeHeight, DEFAULTS.brakeHeight), 16, 36);
  const riders = clamp(Math.round(num(params.riders, DEFAULTS.riders)), 0, SEATS);
  const d = design(releaseHeight, brakeHeight, riders);
  const m = d.run.marks;

  const phase = d.windows[params.phase] ? params.phase : "ride";
  const win = d.windows[phase];
  const span = Math.max(0.5, win.to - win.from);
  const local = Math.max(0, num(t, 0)) % (span / win.rate + win.hold);
  const rideT = win.from + Math.min(local * win.rate, span);
  const st = towerAt(d.run, rideT);

  const speed = Math.abs(st.v);
  const braking = st.phase === "brake";
  const brakeForceKN = braking ? (BRAKE_C * speed) / 1000 : 0;

  // Catch car and latch. Until the release they travel with the gondola; afterwards the empty catch
  // car comes back down for the next cycle.
  const released = rideT > m.release;
  const down = smootherstep((rideT - d.returnStart) / d.returnSeconds);
  const catchHeight = released ? releaseHeight * (1 - down) : st.h;
  const latchOpen = released ? clamp((rideT - m.release) / 0.25, 0, 1) * (1 - clamp((rideT - d.relatch) / 0.5, 0, 1)) : 0;

  // The slow steps read against the whole cycle; the fall and the stop get the close-up of the drop.
  const wide = phase === "cycle" || phase === "ride" || phase === "lift" || phase === "release";
  const chart = wide ? "cycle" : win.rate < 1 ? "slow" : "drop";
  const trace = d.traces[chart];
  const cursor = clamp(chart === "cycle" ? rideT : rideT - m.release, trace.x[0], trace.x[trace.x.length - 1]);

  return {
    ...d.stats,
    variant,
    phase,
    layoutKey: d.layoutKey,
    rideT,
    playRate: win.rate,
    sinceRelease: rideT - m.release,
    ridePhase: st.phase,
    phaseLabel: PHASE_LABELS[st.phase] ?? st.phase,
    height: st.h,
    velocity: st.v, // signed, + is up
    speed,
    speedKmh: speed * 3.6,
    gFelt: st.g,
    weightless: st.phase === "fall" ? 1 : 0,
    brakeG: braking ? st.g : 0,
    brakeForceKN,
    brakeLevel: braking ? clamp(speed / BRAKE_REF_SPEED, 0, 1) : 0,
    catchHeight,
    latchOpen,
    bufferHeight: Math.min(CATCH_HEIGHT, st.h), // how far the buffer rods stand out of their housings (m)
    trace: { ...trace, cursor },
  };
}
