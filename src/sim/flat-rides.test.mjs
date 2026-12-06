import assert from "node:assert/strict";
import { test } from "node:test";
import {
  G0,
  bottomG,
  chairSwing,
  cycleEnvelope,
  freeFallSpeed,
  freeFallTime,
  hourlyCapacity,
  pendulumAt,
  pendulumPeriod,
  rotorWall,
  rpmToRad,
  simulateDropTower,
  simulatePendulum,
  smallAnglePeriod,
  terminalSpeed,
  towerAt,
  wheelSeat,
} from "./index.mjs";

const near = (actual, expected, tol, msg) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${msg ?? "value"}: expected ${expected} ± ${tol}, got ${actual}`);

test("pendulum: period depends on length, grows with amplitude, and matches the integrator", () => {
  near(smallAnglePeriod(10), 2 * Math.PI * Math.sqrt(10 / G0), 1e-12);
  near(pendulumPeriod(10, 0.01), smallAnglePeriod(10), 1e-4, "small swings match the simple formula");
  assert.ok(pendulumPeriod(10, 1.3) > smallAnglePeriod(10) * 1.1, "big swings take longer");
  const amp = 1.2;
  const run = simulatePendulum({ length: 10, theta0: amp, damping: 0, duration: 20 });
  // Time between the first two downward zero crossings = one period.
  const crossings = [];
  for (let i = 1; i < run.n; i++) if (run.theta[i - 1] > 0 && run.theta[i] <= 0) crossings.push(run.t[i]);
  near(crossings[1] - crossings[0], pendulumPeriod(10, amp), 0.03, "simulated period");
});

test("pendulum: riders float at the top of a 90° swing and feel 3 g at the bottom", () => {
  const run = simulatePendulum({ length: 12, theta0: Math.PI / 2, damping: 0, duration: 12 });
  near(run.gSeat[0], 0, 1e-6, "weightless at 90°");
  near(run.summary.gSeatMax, 3, 0.01, "3 g at the bottom");
  near(bottomG(Math.PI / 2), 3, 1e-12);
  near(bottomG((75 * Math.PI) / 180), 1 + 2 * (1 - Math.cos((75 * Math.PI) / 180)), 1e-12);
  for (let i = 0; i < run.n; i += 25) near(run.gTan[i], 0, 1e-3, "a free point pendulum feels nothing along the swing");
});

test("pendulum: well-timed tyre pushes at the bottom build the swing up", () => {
  const drive = ({ theta, omega, lastPeak }) =>
    Math.abs(theta) < 0.18 && lastPeak < 1.2 ? Math.sign(omega || 1) * 0.5 : 0;
  const run = simulatePendulum({ length: 11, omega0: 0.05, damping: 0.03, drive, duration: 90 });
  assert.ok(pendulumAt(run, 10).peak < pendulumAt(run, 40).peak, "amplitude grows swing by swing");
  assert.ok(run.summary.amplitudeMax > 1.15 && run.summary.amplitudeMax < 1.45, `settles near the target (${run.summary.amplitudeMax.toFixed(2)} rad)`);
});

test("chair swing: angle follows tan θ = ω²·(R + L·sin θ)/g and ignores mass", () => {
  const omega = rpmToRad(11);
  const s = chairSwing({ omega, pivotRadius: 6, chainLength: 5 });
  near(Math.tan(s.theta), (omega * omega * (6 + 5 * Math.sin(s.theta))) / G0, 1e-9, "balance equation");
  near(s.gFelt, 1 / Math.cos(s.theta), 1e-12, "felt g");
  near(s.radius, 6 + 5 * Math.sin(s.theta), 1e-12);
  assert.ok(s.theta > 0.6 && s.theta < 1.0, `plausible flying angle (${((s.theta * 180) / Math.PI).toFixed(1)}°)`);
  const faster = chairSwing({ omega: rpmToRad(14), pivotRadius: 6, chainLength: 5 });
  assert.ok(faster.theta > s.theta && faster.gFelt > s.gFelt, "spin faster, fly higher");
  const still = chairSwing({ omega: 0, pivotRadius: 6, chainLength: 5 });
  near(still.theta, 0, 1e-12, "hangs straight down at rest");
  near(still.gFelt, 1, 1e-12);
});

test("rotor: the floor can drop only when friction on the wall force carries the rider", () => {
  const slow = rotorWall({ omega: rpmToRad(20), radius: 2.1, mu: 0.5 });
  const fast = rotorWall({ omega: rpmToRad(33), radius: 2.1, mu: 0.5 });
  assert.equal(slow.holds, false);
  assert.equal(fast.holds, true);
  near(fast.minOmega, Math.sqrt(G0 / (0.5 * 2.1)), 1e-12);
  near(fast.wallG, (rpmToRad(33) ** 2 * 2.1) / G0, 1e-12);
});

test("observation wheel: riders are slightly heavier at the bottom and lighter at the top", () => {
  const omega = rpmToRad(1.5);
  const bottom = wheelSeat({ omega, radius: 30, phi: 0 });
  const top = wheelSeat({ omega, radius: 30, phi: Math.PI });
  assert.ok(bottom.gVert > 1 && top.gVert < 1);
  near(bottom.gVert - 1, 1 - top.gVert, 1e-12, "symmetric about 1 g");
  near(top.height, 60, 1e-9);
  assert.ok(bottom.gVert - 1 < 0.1, "a gentle ride");
});

test("capacity and cycle envelope helpers", () => {
  near(hourlyCapacity(24, 90), 960, 1e-9);
  near(cycleEnvelope(-1), 0, 0);
  near(cycleEnvelope(4, { rampUp: 8 }), 0.5, 1e-9);
  near(cycleEnvelope(15, { rampUp: 8, hold: 20 }), 1, 0);
  near(cycleEnvelope(100), 0, 0);
});

test("drop tower: free fall is 0 g and reaches sqrt(2·g·h) at the brake fins", () => {
  const run = simulateDropTower({ topHeight: 60, brakeTop: 22, k: 1.6 });
  near(run.summary.entrySpeed, freeFallSpeed(38), 0.05, "speed at brake entry");
  near(run.summary.freeFallTime, freeFallTime(38), 0.02, "free-fall time");
  const mid = towerAt(run, (run.marks.release + run.marks.brakeEntry) / 2);
  near(mid.g, 0, 1e-9, "weightless while falling");
  assert.equal(mid.phase, "fall");
});

test("drop tower: magnetic brakes hit hardest at entry, fade with speed, and never fully stop the car", () => {
  const k = 1.6;
  const run = simulateDropTower({ topHeight: 60, brakeTop: 22, k });
  near(run.summary.peakG, (k * run.summary.entrySpeed) / G0, 0.02, "peak g = k·v/g at entry");
  near(run.summary.terminalSpeed, terminalSpeed(k), 1e-12);
  assert.ok(run.summary.cushionEntrySpeed >= terminalSpeed(k) - 1e-6, "still creeping at terminal speed or faster");
  assert.ok(run.summary.cushionEntrySpeed < run.summary.entrySpeed * 0.4, "most of the speed is gone before the cushion");
  near(run.h[run.n - 1], 0, 1e-9, "ends parked at the bottom");
  near(run.v[run.n - 1], 0, 1e-9);
  let maxH = 0;
  for (const h of run.h) maxH = Math.max(maxH, h);
  near(maxH, 60, 0.01, "reaches the top");
});

test("drop tower: a heavier gondola (smaller k) brakes more gently but arrives faster", () => {
  const light = simulateDropTower({ topHeight: 60, brakeTop: 22, k: 2.0 });
  const heavy = simulateDropTower({ topHeight: 60, brakeTop: 22, k: 1.3 });
  assert.ok(heavy.summary.peakG < light.summary.peakG);
  assert.ok(heavy.summary.cushionEntrySpeed > light.summary.cushionEntrySpeed);
  near(heavy.summary.entrySpeed, light.summary.entrySpeed, 1e-6, "free fall ignores mass");
});
