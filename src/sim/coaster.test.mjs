import assert from "node:assert/strict";
import { test } from "node:test";
import { distanceTrace, dragPerMass, simulateCoaster, stateAt, timeAtDistance, timeWhere } from "./coaster.mjs";
import { TrackBuilder } from "./track.mjs";
import { G0 } from "./vec.mjs";

const near = (actual, expected, tol, msg) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${msg ?? "value"}: expected ${expected} ± ${tol}, got ${actual}`);

const FRICTIONLESS = { crr: 0, dragK: 0, control: () => ({ thrust: 0, brake: 0 }) };

function circuit({ lift = 26, crest2 = 12 } = {}) {
  const b = new TrackBuilder();
  b.zone("station", { kind: "station", stopMark: "stationStop", dwell: 2 }, (t) => {
    t.straight(8).mark("stationStop").straight(8);
  });
  b.zone("lift", { kind: "lift", speed: 3 }, (t) => t.climb({ dy: lift, angleDeg: 30, rIn: 14, rOut: 9 }));
  b.mark("crest");
  b.climb({ dy: -(lift - 1), angleDeg: 50, rIn: 9, rOut: 20 });
  b.mark("valley");
  b.hill({ height: crest2, rValley: 20, rCrest: 12, mark: "hill" });
  b.straight(6);
  b.turn({ dir: "right", angleDeg: 180, radius: 13, bankDeg: 50 });
  b.straight(20);
  b.zone("brakes", { kind: "brake", type: "magnetic", k: 0.9, exitSpeed: 2.5 }, (t) => t.straight(30));
  b.beginZone("return", { kind: "tires", speed: 3 });
  b.climb({ dy: -1, angleDeg: 4, rIn: 60 });
  b.straightToX(-15);
  b.turn({ dir: "right", angleDeg: 180, radius: 13, bankDeg: 8 });
  b.close();
  b.endZone("return");
  return b.build();
}

test("a stationary train on level track feels exactly 1 g and stays put", () => {
  const track = new TrackBuilder().straight(30).build();
  const run = simulateCoaster(track, { ...FRICTIONLESS, startS: 10, maxTime: 2 });
  near(run.gVert[0], 1, 1e-9, "vertical g");
  near(run.gLat[0], 0, 1e-9, "lateral g");
  near(run.v[run.n - 1], 0, 1e-9, "no motion");
});

test("a frictionless drop converts height to speed: v = sqrt(2·g·h)", () => {
  const h = 30;
  const track = new TrackBuilder().straight(2).climb({ dy: -h, angleDeg: 55, rIn: 10, rOut: 25 }).straight(60).build();
  const run = simulateCoaster(track, { ...FRICTIONLESS, startV: 2, maxTime: 12 });
  const expected = Math.sqrt(2 ** 2 + 2 * G0 * h);
  near(run.summary.vMax, expected, expected * 0.002, "bottom speed");
  near(run.summary.yMin, -h, 0.01, "reached the bottom");
});

test("speed at a given height does not depend on the path taken", () => {
  const steep = new TrackBuilder().straight(2).climb({ dy: -20, angleDeg: 70, rIn: 8, rOut: 14 }).straight(40).build();
  const gentle = new TrackBuilder().straight(2).climb({ dy: -20, angleDeg: 25, rIn: 30, rOut: 40 }).straight(40).build();
  const a = simulateCoaster(steep, { ...FRICTIONLESS, startV: 1, maxTime: 20 });
  const b = simulateCoaster(gentle, { ...FRICTIONLESS, startV: 1, maxTime: 20 });
  near(a.summary.vMax, b.summary.vMax, 0.03, "same height, same speed");
});

test("a valley of radius r adds v²/(g·r) to the 1 g riders already feel", () => {
  const r = 22;
  const b = new TrackBuilder().straight(2).climb({ dy: -25, angleDeg: 50, rIn: 9, rOut: r, ease: 0 });
  const track = b.straight(30).build();
  const run = simulateCoaster(track, { ...FRICTIONLESS, startV: 0.5, maxTime: 10 });
  const v = run.summary.vMax;
  near(run.summary.gVertMax, 1 + (v * v) / (G0 * r), 0.06, "valley g");
});

test("a circular loop costs 6 g: frictionless g(θ) = v₀²/(g·R) − 2 + 3·cos θ, so bottom − top = 6", () => {
  const H = 18;
  const R = H / 2;
  const v0 = 24;
  const b = new TrackBuilder().straight(30);
  const entry = b.s;
  b.loop({ height: H, shape: "circle", shift: 0, mark: "top" }).straight(30);
  const track = b.build();
  const run = simulateCoaster(track, { ...FRICTIONLESS, startV: v0, maxTime: 8, sampleDt: 0.01 });
  const formula = (deg) => (v0 * v0) / (G0 * R) - 2 + 3 * Math.cos((deg * Math.PI) / 180);
  for (const deg of [20, 90, 180, 270, 340]) {
    const at = stateAt(run, timeAtDistance(run, entry + (deg * Math.PI * R) / 180));
    near(at.gVert, formula(deg), 0.05, `g at ${deg}° round the loop`);
  }
  near(formula(0) - formula(180), 6, 1e-9, "bottom − top");
  assert.ok(run.summary.gVertMax > formula(0) - 0.1, "peak g sits at the base of the loop");
});

test("a clothoid loop of the same height pulls far fewer g at the base than a circle", () => {
  const peak = (shape) => {
    const b = new TrackBuilder().straight(30);
    const entry = b.s;
    b.loop({ height: 18, shape, shift: 0, mark: "top" }).straight(30);
    const track = b.build();
    const run = simulateCoaster(track, { ...FRICTIONLESS, startV: 22, maxTime: 8 });
    const top = stateAt(run, timeAtDistance(run, track.marks.top));
    return { max: run.summary.gVertMax, top: top.gVert, entry };
  };
  const circle = peak("circle");
  const clothoid = peak("clothoid");
  assert.ok(circle.max > 6, `circle peaks above 6 g (${circle.max.toFixed(2)})`);
  assert.ok(clothoid.max < circle.max - 1.2, `clothoid peak ${clothoid.max.toFixed(2)} g is well below the circle's ${circle.max.toFixed(2)} g`);
  assert.ok(clothoid.top > 0, `riders stay pressed into their seats at the top (${clothoid.top.toFixed(2)} g)`);
});

test("a turn banked for its speed cancels lateral g and raises vertical g to 1/cos(bank)", () => {
  const radius = 20;
  const v = 15;
  const bank = (Math.atan((v * v) / (G0 * radius)) * 180) / Math.PI;
  const track = new TrackBuilder().straight(20).turn({ dir: "left", angleDeg: 270, radius, bankDeg: bank, ease: 0.15 }).straight(20).build();
  const run = simulateCoaster(track, { ...FRICTIONLESS, startV: v, maxTime: 6 });
  const mid = stateAt(run, timeAtDistance(run, track.length / 2));
  near(mid.gLat, 0, 0.03, "lateral g");
  near(mid.gVert, 1 / Math.cos((bank * Math.PI) / 180), 0.03, "vertical g");
  const flat = new TrackBuilder().straight(20).turn({ dir: "left", angleDeg: 270, radius, bankDeg: 0, ease: 0.15 }).straight(20).build();
  const flatRun = simulateCoaster(flat, { ...FRICTIONLESS, startV: v, maxTime: 6 });
  near(flatRun.summary.gLatAbsMax, (v * v) / (G0 * radius), 0.03, "unbanked lateral g");
});

test("a full circuit dwells, climbs at chain speed, coasts, brakes and parks back in the station", () => {
  const track = circuit();
  const run = simulateCoaster(track, { startS: track.marks.stationStop });
  assert.equal(run.completed, true, "returns to the station");
  assert.equal(run.stalled, false);
  near(run.v[run.n - 1], 0, 1e-6, "parked at the end");
  near(run.sRaw[run.n - 1], track.length + track.marks.stationStop, 0.5, "stops on the station mark");
  // Dwell: no motion for the first 2 s.
  near(stateAt(run, 1.5).v, 0, 1e-9, "dwell");
  // Lift: steady chain speed half-way up.
  const lift = track.zones.find((z) => z.kind === "lift");
  const onLift = stateAt(run, timeAtDistance(run, (lift.from + lift.to) / 2));
  near(onLift.v, 3, 0.05, "chain speed");
  assert.ok(onLift.gLong > 0.3, "riders feel the chain's push up the incline");
  // Top speed sits just under the frictionless bound for the drop.
  const bound = Math.sqrt(2 * G0 * 25 + 3.2 ** 2);
  assert.ok(run.summary.vMax < bound && run.summary.vMax > bound * 0.93, `top speed ${run.summary.vMax.toFixed(1)} m/s vs bound ${bound.toFixed(1)}`);
  // Magnetic brakes slow the train but never stop it.
  const brakes = track.zones.find((z) => z.kind === "brake");
  const leaving = stateAt(run, timeAtDistance(run, brakes.to - 0.5));
  near(leaving.v, 2.5, 0.25, "brake exit speed");
  assert.ok(run.summary.gLongMin < -0.4, "braking is felt");
  assert.ok(run.duration > 40 && run.duration < 120, `lap time is plausible (${run.duration.toFixed(1)} s)`);
});

test("energy is accounted for: work in = brake heat + friction losses + stored energy", () => {
  const track = circuit();
  const run = simulateCoaster(track, { startS: track.marks.stationStop });
  const last = run.n - 1;
  const stored = G0 * (run.y[last] - run.y[0]) + 0.5 * (run.v[last] ** 2 - run.v[0] ** 2);
  const balance = run.energy.in - run.energy.brake - run.energy.loss - stored;
  assert.ok(Math.abs(balance) < 0.02 * run.energy.in, `energy balance residual ${balance.toFixed(2)} J/kg of ${run.energy.in.toFixed(1)}`);
  assert.ok(run.energy.in > G0 * 26 && run.energy.in < G0 * 26 * 1.25, "most of the work goes into lifting the train");
});

test("a train with too little energy valleys instead of cresting the next hill", () => {
  const track = circuit({ lift: 12, crest2: 16 });
  const run = simulateCoaster(track, { startS: track.marks.stationStop, maxTime: 200 });
  assert.equal(run.completed, false);
  assert.equal(run.stalled, true, "comes to rest in the valley");
  assert.ok(run.sRaw[run.n - 1] < track.marks.hill, "never passes the hill crest");
  let reversed = false;
  for (let i = 0; i < run.n; i++) if (run.v[i] < -0.5) reversed = true;
  assert.ok(reversed, "rolls back before settling");
});

test("a heavier train keeps more speed because air drag matters less per kilogram", () => {
  const track = circuit();
  const light = simulateCoaster(track, { startS: track.marks.stationStop, dragK: dragPerMass({ massKg: 4000 }) });
  const heavy = simulateCoaster(track, { startS: track.marks.stationStop, dragK: dragPerMass({ massKg: 9000 }) });
  assert.ok(heavy.summary.vMax > light.summary.vMax, "heavier is faster");
  assert.ok(heavy.summary.vMax - light.summary.vMax < 1.0, "…but only slightly");
  const vacuumA = simulateCoaster(track, { startS: track.marks.stationStop, dragK: 0 });
  assert.ok(vacuumA.summary.vMax > heavy.summary.vMax);
});

test("airtime: a tight crest taken fast lifts riders out of their seats", () => {
  const track = circuit({ lift: 30, crest2: 12 });
  const run = simulateCoaster(track, { startS: track.marks.stationStop });
  const overHill = stateAt(run, timeAtDistance(run, track.marks.hill));
  assert.ok(overHill.gVert < 0.3, `near-weightless over the crest (${overHill.gVert.toFixed(2)} g)`);
  const floatTime = timeWhere(run, (i) => run.gVert[i] < 0.5);
  assert.ok(floatTime > 0.5, `some airtime (${floatTime.toFixed(2)} s)`);
});

test("distanceTrace gives a clean, finite profile along the circuit", () => {
  const track = circuit();
  const run = simulateCoaster(track, { startS: 0, control: undefined });
  const trace = distanceTrace(track, run, { points: 120 });
  assert.equal(trace.x.length, 120);
  for (const key of ["x", "heightM", "speedMs", "gVert", "gLat"]) {
    assert.equal(trace[key].length, 120);
    assert.ok(trace[key].every(Number.isFinite), `${key} is finite`);
  }
  assert.ok(Math.max(...trace.heightM) > 25, "profile includes the lift");
});
