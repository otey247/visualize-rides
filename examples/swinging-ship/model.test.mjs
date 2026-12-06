// Every number the narration, labels and success text quote is asserted here against the model.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DEG, G0, bottomG, pendulumPeriod, smallAnglePeriod } from "../../src/sim/index.mjs";
import { liveKeys, stepTexts, unfilledKeys } from "../../src/studio/live-text.mjs";
import {
  CONTROLS,
  DEFAULTS,
  END_ROW,
  HOLD_SWINGS,
  MID_ROW,
  ROW_ARCS,
  TYRE_PUSH_G,
  VARIANTS,
  design,
  layout,
  simModel,
} from "./model.mjs";
import { page } from "./build.mjs";

const near = (actual, expected, tol, msg) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${msg ?? "value"}: expected ${expected} ± ${tol}, got ${actual}`);

const swingCtl = CONTROLS.find((c) => c.id === "swing");
const armCtl = CONTROLS.find((c) => c.id === "arm");
const base = design(DEFAULTS.swing, DEFAULTS.arm);
const stats = base.stats;
const run = base.run;
const indexAt = (time) => Math.round(time / run.sampleDt);

test("the ride reaches the swing angle on the slider, holds it, and stops again at every slider extreme", () => {
  for (const swing of [swingCtl.min, DEFAULTS.swing, swingCtl.max]) {
    for (const arm of [armCtl.min, DEFAULTS.arm, armCtl.max]) {
      const d = design(swing, arm);
      assert.equal(d.stats.completed, true, `swing ${swing}°, arm ${arm} m never comes to rest`);
      near(d.stats.swingDeg, swing, 0.15, `held swing at ${swing}° / ${arm} m`);
      assert.ok(d.marks.hold < d.marks.brake && d.marks.brake < d.stop && d.stop < d.total);
      const end = simModel({ swing, arm, phase: "brake" }, "middle", d.total - d.windows.brake[0] - 0.05);
      near(end.thetaDeg, 0, 0.3, "parked dead centre");
      near(end.speed, 0, 0.05, "parked and still");
    }
  }
});

test("narration: sixty degrees each way on twelve-metre arms", () => {
  assert.equal(DEFAULTS.swing, 60);
  assert.equal(DEFAULTS.arm, 12);
  near(stats.swingDeg, 60, 0.1, "held swing");
});

test("narration + label: one swing there and back takes about seven and a half seconds, set by the arm length", () => {
  near(stats.period, 7.5, 0.06, "measured period");
  // The simulated ride agrees with the exact pendulum law, which has no mass in it.
  near(stats.period, pendulumPeriod(DEFAULTS.arm, stats.swingDeg * DEG), 0.02, "simulated vs exact period");
  near(stats.periodExact, pendulumPeriod(12, 60 * DEG), 0.005);
  near(stats.periodSmall, 2 * Math.PI * Math.sqrt(12 / G0), 1e-9, "small-swing period");
  assert.equal((Math.round(stats.period * 10) / 10).toFixed(1), "7.5");
  // Longer arms, slower beat: the period goes with the square root of the length.
  const short = design(60, armCtl.min).stats;
  const long = design(60, armCtl.max).stats;
  near(long.period / short.period, Math.sqrt(armCtl.max / armCtl.min), 0.005, "period ∝ √length");
  for (const s of [short, long]) near(s.period, s.periodExact, 0.02, "simulated vs exact period");
});

test("narration: a swing half as wide is only a little quicker (30° against 60°: about 5% less)", () => {
  const half = design(30, 12).stats;
  near(half.swingDeg, 30, 0.1);
  assert.ok(half.period < stats.period, "smaller swings are a little quicker");
  assert.ok(half.period > stats.period * 0.93, `half-height period ${half.period} vs ${stats.period}`);
  near(half.period, 7.07, 0.03);
  assert.ok(half.period > smallAnglePeriod(12));
});

test("narration + label: the tyre pushes with a twentieth of the ship's weight, always with the motion", () => {
  assert.equal(TYRE_PUSH_G, 1 / 20);
  near(stats.tyrePushG * 100, 5, 1e-9, "label: 5% of the ship's weight");
  // F = 0.05·m·g at the keel radius on inertia m·arm²: the angular push the integrator saw.
  near(base.accel, (0.05 * G0 * base.lay.keelRadius) / 12 ** 2, 1e-12);
  let pushes = 0;
  for (let i = 0; i < indexAt(base.marks.brake); i++) {
    if (run.drive[i] === 0) continue;
    pushes++;
    assert.ok(Math.abs(run.theta[i]) < base.lay.driveZone + 1e-3, "the tyre only reaches the keel near the bottom");
    assert.ok(run.drive[i] * run.omega[i] >= -1e-9, `push against the motion at t=${run.t[i]}`);
    assert.ok(Math.abs(run.drive[i]) <= base.accel * (1 + 1e-6));
  }
  assert.ok(pushes > 100);
});

test("narration: small pushes in step build the swing up over seven swings", () => {
  assert.equal(stats.pumpSwings, 7);
  near(stats.pumpSeconds, 52, 2, "pump-up time");
  // Each turning point is higher than the last until the target is reached.
  const peaks = [];
  for (let i = 1; i < indexAt(base.marks.full); i++) if (run.peak[i] !== run.peak[i - 1]) peaks.push(run.peak[i]);
  assert.ok(peaks.length >= 12, `${peaks.length} turning points`);
  for (let i = 1; i < peaks.length; i++) assert.ok(peaks[i] > peaks[i - 1], `peak ${i} did not grow`);
  // One push is far too weak to do it alone: the first swing only reaches a few degrees.
  assert.ok(peaks[0] / DEG < 8, `first peak ${peaks[0] / DEG}°`);
});

test("narration + label: through the bottom at about forty km/h, riders feel twice their weight", () => {
  near(stats.topSpeedKmh, 40, 1.5, "top speed");
  assert.equal(Math.round(stats.topSpeedKmh), 39, "label: 39 km/h");
  near(stats.midBottomG, 2, 0.02, "middle row at the bottom");
  // Closed forms: energy conservation for the speed, 1 + 2(1 − cos A) for the load.
  near(stats.topSpeed, Math.sqrt(2 * G0 * 12 * (1 - Math.cos(stats.swingDeg * DEG))), 0.05, "speed from height");
  near(stats.midBottomG, bottomG(stats.swingDeg * DEG, 12, 12), 0.01, "bottom g vs closed form");
  near(stats.idealBottomG, 2, 0.001);
});

test("narration + labels: at the top the middle row keeps just under half, the end row a sixth", () => {
  near(stats.midTopG, 0.46, 0.005, "label: middle row 0.46 g");
  assert.ok(stats.midTopG < 0.5 && stats.midTopG > 0.42, "just under half");
  near(stats.endTopG, 0.17, 0.005, "label: end row 0.17 g");
  near(stats.endTopG, 1 / 6, 0.012, "a sixth");
  // The law: at the turning point the seat holds cos(angle from straight down).
  const lay = layout(12);
  near(stats.midTopG, Math.cos(stats.swingDeg * DEG + lay.rowAngles[MID_ROW]), 0.003);
  near(stats.endTopG, Math.cos(stats.swingDeg * DEG + lay.rowAngles[END_ROW]), 0.003);
});

test("narration: the end row sits twenty degrees further round and climbs almost three metres higher", () => {
  near(stats.endRowDeg, 20, 0.05, "end row offset");
  near(layout(12).rowAngles[END_ROW], ROW_ARCS[END_ROW] / 12, 1e-12);
  const extra = stats.endRise - stats.midRise;
  assert.ok(extra > 2.5 && extra < 3, `end row climbs ${extra} m more`);
  near(stats.endTopDeg, 80, 0.15, "end row is 80° from straight down at the top");
});

test("seat g is cos(angle from straight down) + r·ω²/g for the tracked row, at any moment", () => {
  for (const variant of VARIANTS) {
    for (const t of [0.4, 1.9, 3.1, 5.6]) {
      const s = simModel({ ...DEFAULTS, ...variant.defaults, phase: "swing" }, variant.name, t);
      near(s.seatG, Math.cos(s.theta + s.rowAngle) + (12 * s.omega ** 2) / G0, 1e-9, `${variant.name} t=${t}`);
      near(s.rowAngle, ROW_ARCS[variant.defaults.row] / 12, 1e-12);
    }
  }
});

test("narration: the same tyre, pushing against the motion, stops the ship within six swings", () => {
  assert.ok(stats.brakeSwings > 4.5 && stats.brakeSwings <= 6, `${stats.brakeSwings} swings to stop`);
  let brakes = 0;
  for (let i = indexAt(base.marks.brake) + 2; i < indexAt(base.stop); i++) {
    if (run.drive[i] === 0) continue;
    brakes++;
    assert.ok(run.drive[i] * run.omega[i] <= 1e-9, `brake pushing with the motion at t=${run.t[i]}`);
    assert.ok(Math.abs(run.drive[i]) <= base.accel * (1 + 1e-6), "no stronger than the drive push");
  }
  assert.ok(brakes > 100);
  // The drive level the scene colors the tyre with: + while pumping, − while braking.
  const pumping = simModel({ ...DEFAULTS, phase: "pump" }, "middle", 1);
  assert.ok(pumping.driveLevel > 0.9 && pumping.stage === "pump");
  const braking = simModel({ ...DEFAULTS, phase: "brake" }, "middle", 1.4);
  assert.ok(braking.driveLevel < -0.9 && braking.stage === "brake", `brake level ${braking.driveLevel}`);
  assert.equal(braking.driveDir * Math.sign(braking.omega), -1);
});

test("the two presets track different rows and change what the riders feel", () => {
  const mid = simModel({ ...DEFAULTS, ...VARIANTS[0].defaults }, VARIANTS[0].name, 0);
  const end = simModel({ ...DEFAULTS, ...VARIANTS[1].defaults }, VARIANTS[1].name, 0);
  assert.equal(mid.row, MID_ROW);
  assert.equal(end.row, END_ROW);
  assert.ok(end.rowTopG < mid.rowTopG - 0.25, "the end row is much lighter at the top");
  assert.ok(end.rowRise > mid.rowRise + 2.5, "and climbs higher");
  assert.notEqual(end.seatG, mid.seatG);
  assert.notEqual(end.trace.key, mid.trace.key);
  assert.equal(end.otherRowAngle, mid.rowAngle);
});

test("the challenge starts unsolved; raising the swing to seventy degrees solves it, and nothing else does", () => {
  const tryOut = page.steps.find((s) => s.tryOut).tryOut;
  for (const v of VARIANTS) {
    assert.equal(tryOut.check(simModel({ ...DEFAULTS, ...v.defaults }, v.name, 0)), false, `preset ${v.name} solves it on arrival`);
  }
  const solved = [];
  for (let a = swingCtl.min; a <= swingCtl.max; a += swingCtl.step) {
    if (tryOut.check(simModel({ ...DEFAULTS, swing: a }, "middle", 0))) solved.push(a);
  }
  assert.equal(solved[0], 70, `first solved at ${solved[0]}°`);
  assert.equal(solved.length, swingCtl.max - 70 + 1, "every swing from 70° up solves it");
  for (let arm = armCtl.min; arm <= armCtl.max; arm += armCtl.step) {
    assert.equal(tryOut.check(simModel({ ...DEFAULTS, arm }, "middle", 0)), false, `arm ${arm} m alone solves it`);
  }
  // Success text: the end row is ninety degrees round from straight down, and its seat load is zero.
  const s = simModel({ ...DEFAULTS, swing: 70 }, "middle", 0);
  near(s.endTopDeg, 90, 0.1, "end row angle at the top");
  near(s.endTopG, 0, 0.004, "end row seat g at the top");
});

test("what riders feel in total at the top: seat load plus a small lean on the lap bar, never a hidden 1 g", () => {
  // At the turn-round the boat's own acceleration along the arc is g·sin(swing angle), the same as
  // gravity's pull along the arc on a centre-line seat: nothing is left for a restraint to carry.
  near(stats.midTopTotalG, stats.midTopG, 0.005, "middle row: total vs seat load");
  // A row further round is pulled along the arc harder than the boat accelerates. The lap bar
  // carries the difference: sin(row's angle) − sin(boat's angle), per unit of weight.
  const side = Math.sin(stats.endTopDeg * DEG) - Math.sin(stats.swingDeg * DEG);
  near(stats.endTopSideG, side, 0.01, "end row lap-bar load at the top");
  near(stats.endTopSideG, 0.12, 0.01, "end row lap-bar load at 60°");
  near(stats.endTopTotalG, Math.hypot(stats.endTopG, stats.endTopSideG), 1e-9, "end row total");
  assert.ok(stats.endTopTotalG < 0.25, `end row feels ${stats.endTopTotalG} g in total at the top`);

  // Success text: with the seat load at zero, all that is left is about 0.06 g on the lap bar.
  const solved = design(70, DEFAULTS.arm).stats;
  near(solved.endTopSideG, Math.sin(90 * DEG) - Math.sin(70 * DEG), 0.01, "lap-bar load at the solution");
  near(solved.endTopTotalG, 0.06, 0.01, "total felt g at the solution");

  // The same rule holds wherever the sliders go, and the higher the swing the less the lap bar carries.
  for (const swing of [swingCtl.min, DEFAULTS.swing, 70, swingCtl.max]) {
    for (const arm of [armCtl.min, DEFAULTS.arm, armCtl.max]) {
      const st = design(swing, arm).stats;
      const at = `swing ${swing}°, arm ${arm} m`;
      near(st.endTopSideG, Math.abs(Math.sin(st.endTopDeg * DEG) - Math.sin(st.swingDeg * DEG)), 0.012, `${at}: lap-bar load`);
      if (swing >= DEFAULTS.swing) assert.ok(st.endTopSideG < 0.15, `${at}: ${st.endTopSideG} g on the lap bar`);
      assert.ok(st.endTopG > -0.2, `${at}: seat load ${st.endTopG} g`);
    }
  }
});

test("every number the storyboard quotes live is one the model returns, at every preset and slider extreme", () => {
  const quoted = new Set(page.steps.flatMap((step) => stepTexts(step).flatMap((t) => liveKeys(t.text))));
  assert.ok(quoted.size >= 8, `only ${[...quoted]} are live`);
  for (const v of VARIANTS) {
    for (const swing of [swingCtl.min, DEFAULTS.swing, swingCtl.max]) {
      for (const arm of [armCtl.min, DEFAULTS.arm, armCtl.max]) {
        const sim = simModel({ ...DEFAULTS, ...v.defaults, swing, arm }, v.name, 0);
        for (const step of page.steps) assert.deepEqual(unfilledKeys(step, sim), [], `${v.name}, swing ${swing}°, arm ${arm} m`);
      }
    }
  }
});

test("every slider extreme and preset gives finite output", () => {
  for (const v of VARIANTS) {
    for (const swing of [swingCtl.min, (swingCtl.min + swingCtl.max) / 2, swingCtl.max]) {
      for (const arm of [armCtl.min, (armCtl.min + armCtl.max) / 2, armCtl.max]) {
        for (const t of [0, 2.2, 400]) {
          const s = simModel({ swing, arm, ...v.defaults, phase: "cycle" }, v.name, t);
          for (const [k, val] of Object.entries(s)) {
            if (typeof val === "number") assert.ok(Number.isFinite(val), `${v.name} swing ${swing} arm ${arm} t=${t}: ${k} = ${val}`);
          }
          assert.ok(s.driveLevel >= -1 && s.driveLevel <= 1);
        }
      }
    }
  }
  // Out-of-range and missing inputs are clamped, never NaN.
  for (const params of [{}, { swing: 500, arm: -3, row: 99 }, { swing: "x", arm: null, phase: "nope" }]) {
    const s = simModel(params, "middle", 3);
    for (const k of ["theta", "seatG", "otherG", "tanG", "period", "tyreSpin"]) assert.ok(Number.isFinite(s[k]), `${k} = ${s[k]}`);
  }
});

test("every phase window loops inside the ride and the state stays finite", () => {
  assert.deepEqual(Object.keys(base.windows).sort(), ["brake", "cycle", "pump", "swing"]);
  for (const phase of Object.keys(base.windows)) {
    for (const t of [0, 0.01, 1.3, 7.7, 31, 250, 1e5]) {
      const s = simModel({ ...DEFAULTS, phase }, "middle", t);
      for (const k of ["theta", "thetaDeg", "omega", "speedKmh", "seatG", "otherG", "tanG", "driveLevel", "tyreSpin", "peakDeg"]) {
        assert.ok(Number.isFinite(s[k]), `${phase} t=${t}: ${k} = ${s[k]}`);
      }
      assert.ok(s.rideT >= base.windows[phase][0] - 1e-6 && s.rideT <= base.windows[phase][1] + 1e-6, `${phase} t=${t}: rideT ${s.rideT}`);
      assert.equal(s.trace.cursor, s.rideT);
    }
  }
  // Story steps open on the action they talk about.
  assert.equal(simModel({ ...DEFAULTS, phase: "cycle" }, "middle", 0).stage, "hold");
  assert.equal(simModel({ ...DEFAULTS, phase: "pump" }, "middle", 0).stage, "pump");
  assert.equal(simModel({ ...DEFAULTS, phase: "swing" }, "middle", 0).stage, "hold");
  assert.equal(simModel({ ...DEFAULTS, phase: "brake" }, "middle", 1.5).stage, "brake");
});

test("the looping windows are seamless where the story needs them to be", () => {
  // Full swing: the window is a whole number of swings, bottom to bottom.
  const [h0, h1] = base.windows.swing;
  near((h1 - h0) / stats.period, HOLD_SWINGS, 1e-9);
  const a = simModel({ ...DEFAULTS, phase: "swing" }, "middle", 0);
  const b = simModel({ ...DEFAULTS, phase: "swing" }, "middle", h1 - h0 - 1e-3);
  near(a.thetaDeg, b.thetaDeg, 0.6, "swing loop: angle");
  near(a.speedKmh, b.speedKmh, 0.5, "swing loop: speed");
  // Whole ride: it ends hanging still, exactly as it began.
  const start = simModel({ ...DEFAULTS, phase: "pump" }, "middle", 0);
  const finish = simModel({ ...DEFAULTS, phase: "brake" }, "middle", base.total - base.windows.brake[0] - 1e-3);
  near(start.thetaDeg, 0, 1e-9);
  near(finish.thetaDeg, 0, 0.2);
  near(finish.speedKmh, 0, 0.2);
});

test("the trace chart carries one finite sample per x for every series", () => {
  for (const v of VARIANTS) {
    const s = simModel({ ...DEFAULTS, ...v.defaults }, v.name, 0);
    assert.ok(s.trace.series.length >= 2 && s.trace.series.length <= 3);
    assert.equal(s.trace.x[0], 0);
    near(s.trace.x.at(-1), stats.rideSeconds, 1e-9);
    for (const series of s.trace.series) {
      assert.equal(series.values.length, s.trace.x.length);
      assert.ok(series.values.every(Number.isFinite), series.id);
    }
    const angle = s.trace.series.find((x) => x.id === "angle").values;
    near(Math.max(...angle), 60, 1.5, "chart peak swing");
    // Same arrays every frame: only the cursor moves.
    const again = simModel({ ...DEFAULTS, ...v.defaults }, v.name, 2);
    assert.equal(again.trace.x, s.trace.x);
    assert.equal(again.trace.series, s.trace.series);
    assert.notEqual(again.trace.cursor, s.trace.cursor);
  }
});

test("the storyboard never sets a preset-owned key and quotes the default sliders", () => {
  for (const step of page.steps) {
    assert.equal("row" in step.sim, false, `${step.tab} sets row`);
    assert.equal(step.sim.swing, DEFAULTS.swing);
    assert.equal(step.sim.arm, DEFAULTS.arm);
    assert.ok(step.sim.phase in base.windows, `${step.tab}: unknown phase ${step.sim.phase}`);
  }
});

test("a swing half as wide is only a little quicker at every swing the slider allows", () => {
  for (const arm of [armCtl.min, DEFAULTS.arm, armCtl.max]) {
    for (const swing of [swingCtl.min, DEFAULTS.swing, swingCtl.max]) {
      const full = pendulumPeriod(arm, swing * DEG);
      const half = pendulumPeriod(arm, (swing / 2) * DEG);
      assert.ok(half < full && half > 0.9 * full, `${arm} m, ${swing}°: ${half} s against ${full} s`);
    }
  }
});

test("the success text is true wherever the challenge accepts: seat load zero or below, held by the bar, almost nothing felt", () => {
  const tryOut = page.steps.find((s) => s.tryOut).tryOut;
  let accepted = 0;
  for (let arm = armCtl.min; arm <= armCtl.max; arm += armCtl.step) {
    for (let swing = swingCtl.min; swing <= swingCtl.max; swing += swingCtl.step) {
      for (const v of VARIANTS) {
        const sim = simModel({ ...DEFAULTS, ...v.defaults, arm, swing }, v.name, 0);
        if (!tryOut.check(sim)) continue;
        accepted++;
        assert.ok(sim.endTopG <= 0.01 && sim.endTopG > -0.2, `${arm} m, ${swing}°: seat load ${sim.endTopG} g`);
        assert.ok(sim.endTopDeg > 89.4, `${arm} m, ${swing}°: end row only ${sim.endTopDeg}° round`);
        assert.ok(sim.endTopTotalG < 0.2, `${arm} m, ${swing}°: total felt ${sim.endTopTotalG} g`);
      }
    }
  }
  assert.ok(accepted > 10);
  // Seat load at the top is cos(angle from straight down), whatever the arm length.
  for (const arm of [armCtl.min, armCtl.max]) {
    const sim = simModel({ ...DEFAULTS, arm, swing: swingCtl.max }, "end", 0);
    near(sim.endTopG, Math.cos(sim.endTopDeg * DEG), 0.01, `arm ${arm} m: seat load against cos(angle)`);
  }
});
