// Ferris wheel: model. A worked example for the `wheel` family, which has no shipped page.
// It is a complete model with tests, written the way a model in examples/<slug>/ is written. When
// you scaffold a real wheel page, copy this file over the forked model.mjs and fix the import path
// (from examples/<slug>/ it is "../../src/sim/index.mjs").
//
// THE FACTS (write these first, in every model)
//
// How it is driven: rubber tyres at the base press on the rim and roll the wheel round. Nothing
//   turns the axle.
// How it is braked: the same drive tyres, held or run backwards. There are no g-forces to manage.
// How riders are held: enclosed cabins hung from pivots on the rim, weight below the pivot, so the
//   floor stays level all the way round.
// The one idea: you travel in a circle and feel almost nothing, because the circle is big and
//   slow. The pull a circle needs is v²/r, and here it is a few hundredths of g.
// Design numbers:
//   radius 20 m, one turn a minute          a mid-sized fairground wheel (plausible, not a named ride)
//   rim speed = ω·r                         2.1 m/s
//   felt g = 1 ± ω²·r/g                     0.98 g at the top, 1.02 g at the bottom
//   weightless at the top when ω² r = g     ω = √(g/r) = 0.70 rad/s = 6.7 turns a minute

import { G0, rpmToRad, wheelSeat } from "../../../../../src/sim/index.mjs";

export const REAL_RPM = 1; // the speed a wheel like this really turns at
export const CABINS = 16;
export const HUB_CLEARANCE = 3; // lowest cabin floor above the ground (m)

export const DEFAULTS = Object.freeze({ rpm: REAL_RPM, radius: 20, riderMass: 80, phase: "turn" });

// Who is sitting in the tracked cabin. Felt g does not depend on mass; the seat force in newtons does.
export const VARIANTS = [
  { name: "adult", label: "Adult, 80 kg", defaults: { riderMass: 80 } },
  { name: "child", label: "Child, 40 kg", defaults: { riderMass: 40 } },
];

// The speed slider goes far past anything a real wheel does: finding out how far is the challenge.
// At every position riders stay between about −0.5 g and +2.5 g (tested).
export const CONTROLS = [
  { id: "rpm", label: "Rotation speed", min: 0.5, max: 6.5, step: 0.1, unit: " rpm" },
  { id: "radius", label: "Wheel radius", min: 10, max: 30, step: 1, unit: " m" },
];

const TWO_PI = Math.PI * 2;
const TRACE_POINTS = 73; // every 5° of a turn
const cache = new Map();

/** Everything that depends only on the slider settings. Cached, so the arrays keep their identity. */
export function design(rpm, radius) {
  const key = `${Number(rpm).toFixed(3)}|${Number(radius).toFixed(3)}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const omega = rpmToRad(rpm);
  const turnSeconds = TWO_PI / omega;
  const swing = (omega * omega * radius) / G0; // the centripetal term, in g
  const weightlessRpm = (Math.sqrt(G0 / radius) * 60) / TWO_PI;

  // One turn, angle measured from the bottom.
  const angles = Array.from({ length: TRACE_POINTS }, (_, i) => (i * 360) / (TRACE_POINTS - 1));
  const felt = angles.map((deg) => wheelSeat({ omega, radius, phi: (deg * Math.PI) / 180 }).gVert);

  const built = {
    key,
    omega,
    radius,
    stats: {
      rpm,
      radius,
      diameter: radius * 2,
      turnSeconds,
      rimSpeed: omega * radius,
      rimSpeedKmh: omega * radius * 3.6,
      gSwing: swing,
      swingPct: swing * 200, // top-to-bottom change in seat force, percent of body weight
      realSwingPct: ((rpmToRad(REAL_RPM) ** 2 * radius) / G0) * 200, // the same, at the real speed
      topG: 1 - swing,
      bottomG: 1 + swing,
      weightlessRpm,
      weightlessRatio: weightlessRpm / REAL_RPM,
      realRpm: REAL_RPM,
      speedRatio: rpm / REAL_RPM,
      cabins: CABINS,
    },
    // Looping stretches of one turn that story steps ask for with `sim.phase`, in seconds.
    windows: {
      turn: [0, turnSeconds],
      top: [turnSeconds * 0.4, turnSeconds * 0.6],
      bottom: [turnSeconds * 0.9, turnSeconds * 1.1],
    },
    trace: {
      key,
      title: "One turn of the wheel",
      xLabel: "angle from the bottom →",
      x: angles,
      series: [
        { id: "g", label: "Felt g (seat)", unit: "g", digits: 2, color: "teal", values: felt, refs: [{ value: 1, label: "1 g" }, { value: 0, label: "0 g" }], min: -0.6, max: 2.6 },
      ],
    },
  };
  cache.set(key, built);
  return built;
}

/** The challenge: riders at the top feel half their weight or less. Kept here so the tests can use it. */
export function challengeSolved(sim) {
  return sim.topG <= 0.5;
}

/**
 * The single source of truth. Called every frame.
 * @param {object} params   slider values merged with the preset's defaults and the step's `sim`
 * @param {string} variant  the active preset name
 * @param {number} t        seconds since the step began
 */
export function simModel(params = {}, variant = "adult", t = 0) {
  const p = { ...DEFAULTS, ...params };
  const d = design(p.rpm, p.radius);
  const phase = d.windows[p.phase] ? p.phase : "turn";
  const [from, to] = d.windows[phase];
  const span = to - from;
  const time = from + (((Number(t) || 0) % span) + span) % span;
  const phi = (d.omega * time) % TWO_PI;
  const seat = wheelSeat({ omega: d.omega, radius: d.radius, phi });
  const weight = p.riderMass * G0;

  return {
    ...d.stats,
    variant,
    phase,
    layoutKey: `wheel:${d.radius}`,
    riderMass: p.riderMass,
    weight,
    rideT: time,
    phi,
    phiDeg: (phi * 180) / Math.PI,
    wheelAngle: phi,
    cabinHeight: HUB_CLEARANCE + seat.height,
    gVert: seat.gVert,
    gHoriz: seat.gHoriz,
    seatForce: weight * seat.gVert,
    speed: seat.speed,
    speedKmh: seat.speed * 3.6,
    trace: { ...d.trace, cursor: (phi * 180) / Math.PI },
  };
}
