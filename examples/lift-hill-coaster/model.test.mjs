// Every number the narration and labels quote is asserted here against the model.
import assert from "node:assert/strict";
import { test } from "node:test";
import { G0 } from "../../src/sim/index.mjs";
import { liveKeys, stepTexts, unfilledKeys } from "../../src/studio/live-text.mjs";
import { BANK_DEG, CONTROLS, DEFAULTS, LIFT_SPEED, TURN_RADIUS, VARIANTS, VALLEY_Y, design, simModel } from "./model.mjs";
import { page } from "./build.mjs";

const base = design(DEFAULTS.liftHeight, DEFAULTS.rolling);

test("the circuit closes and the train gets home under every slider extreme", () => {
  const lift = CONTROLS.find((c) => c.id === "liftHeight");
  const roll = CONTROLS.find((c) => c.id === "rolling");
  for (const h of [lift.min, DEFAULTS.liftHeight, lift.max]) {
    for (const r of [roll.min, DEFAULTS.rolling, roll.max]) {
      const d = design(h, r);
      assert.equal(d.track.closed, true);
      assert.equal(d.stats.completed, true, `lift ${h} m, drag ${r}% stalls`);
    }
  }
});

test("narration: the chain hauls the train at a steady four metres a second", () => {
  assert.equal(LIFT_SPEED, 4);
  const w = base.windows.lift;
  const mid = simModel({ ...DEFAULTS, phase: "lift" }, "warm", (w[1] - w[0]) / 2);
  assert.ok(mid.onLift, "mid-window is on the lift");
  assert.ok(Math.abs(mid.speed - 4) < 0.05, `lift speed ${mid.speed}`);
});

test("narration: a 30 m drop gives about 86 km/h, a little under the frictionless figure", () => {
  assert.ok(Math.abs(base.stats.dropHeight - 30.4) < 0.01);
  assert.ok(Math.abs(base.stats.topSpeedKmh - 86) < 1.5, `top speed ${base.stats.topSpeedKmh}`);
  assert.ok(base.stats.topSpeedKmh < base.stats.idealTopSpeedKmh);
  const ideal = Math.sqrt(base.stats.crestSpeed ** 2 + 2 * G0 * (DEFAULTS.liftHeight - VALLEY_Y)) * 3.6;
  assert.ok(Math.abs(base.stats.idealTopSpeedKmh - ideal) < 1e-9);
});

test("narration: the pull-out at the foot of the drop presses riders down at about three g", () => {
  assert.ok(base.stats.pullOutG > 2.9 && base.stats.pullOutG < 3.3, `pull-out g ${base.stats.pullOutG}`);
  assert.ok(Math.abs(base.stats.pullOutG - base.stats.maxG) < 0.01, "the pull-out is the heaviest moment of the lap");
});

test("narration: the airtime hill's lightest moment is about a fifth of a g", () => {
  assert.ok(base.stats.hillMinG > 0.15 && base.stats.hillMinG < 0.25, `hill min g ${base.stats.hillMinG}`);
  // It is read off the comb the scene draws, and it really is the lowest tooth over that hill.
  const m = base.track.marks;
  let lowest = Infinity;
  for (let i = 0; i < base.run.n; i++) {
    if (base.run.sRaw[i] >= m.dropBottom && base.run.sRaw[i] <= m.hillEnd) lowest = Math.min(lowest, base.run.gVert[i]);
  }
  assert.ok(Math.abs(lowest - base.stats.hillMinG) < 0.02, `run ${lowest} vs comb ${base.stats.hillMinG}`);
});

test("the airtime hill is the only place on the lap that comes close to weightless", () => {
  const lift = CONTROLS.find((c) => c.id === "liftHeight");
  assert.ok(base.stats.elsewhereMinG > base.stats.hillMinG + 0.05, `elsewhere ${base.stats.elsewhereMinG}`);
  for (let h = lift.min; h <= lift.max; h += 2) {
    const st = design(h, DEFAULTS.rolling).stats;
    // Riders stay in their seats over the first drop at every lift height …
    assert.ok(st.dropMinG > 0.25, `lift ${h}: first drop ${st.dropMinG} g`);
    // … and nowhere else goes weightless before the airtime hill does.
    assert.ok(st.elsewhereMinG > 0, `lift ${h}: ${st.elsewhereMinG} g away from the airtime hill`);
    if (h >= DEFAULTS.liftHeight) assert.ok(st.hillMinG < st.elsewhereMinG, `lift ${h}: hill ${st.hillMinG} vs elsewhere ${st.elsewhereMinG}`);
  }
});

test("narration: the 58° turnaround loads about two g with almost nothing sideways", () => {
  const m = base.track.marks;
  const midIndex = Math.round((m.turnStart + m.turnEnd) / 2 / base.track.ds);
  assert.equal(BANK_DEG, 58);
  const bank = (Math.acos(base.track.uy[midIndex]) * 180) / Math.PI;
  assert.ok(Math.abs(bank - 58) < 0.5, `bank ${bank}`);
  assert.ok(Math.abs(base.stats.turnG - 1.9) < 0.1, `turn g ${base.stats.turnG}`);
  assert.ok(base.stats.turnSideG < 0.1, `sideways g ${base.stats.turnSideG}`);
  // First principles: v²/r of lateral demand, shared between seat and side by the bank angle.
  // First principles: at the speed a 58° bank is exactly right for, the sideways demand is
  // tan 58° g, and seat force is the hypotenuse of that and 1 g of weight: 1/cos 58° ≈ 1.89 g.
  const ideal = Math.hypot(1, Math.tan((BANK_DEG * Math.PI) / 180));
  assert.ok(Math.abs(ideal - base.stats.turnG) < 0.12, `ideal ${ideal} vs ${base.stats.turnG}`);
});

test("label: the lift chain runs at 4 m/s", () => {
  const t = (base.windows.lift[0] + base.windows.lift[1]) / 2;
  const mid = simModel({ ...DEFAULTS, phase: "lift" }, "warm", t - base.windows.lift[0]);
  assert.ok(mid.onLift);
  assert.ok(Math.abs(mid.speed - 4) < 0.1, `lift speed ${mid.speed}`);
});

test("magnetic brakes take most of the speed off and never stop the train dead", () => {
  assert.ok(base.stats.brakeEntryKmh > 50);
  assert.ok(base.stats.brakeExitKmh > 15 && base.stats.brakeExitKmh < 30);
});

test("a cold morning runs slower everywhere, and the live numbers follow it", () => {
  const cold = design(DEFAULTS.liftHeight, VARIANTS.find((v) => v.name === "cold").defaults.rolling);
  assert.ok(cold.stats.topSpeedKmh < base.stats.topSpeedKmh);
  assert.ok(Math.abs(cold.stats.topSpeedKmh - 85) < 1, `cold top speed ${cold.stats.topSpeedKmh}`);
  assert.ok(cold.stats.brakeEntryKmh < base.stats.brakeEntryKmh - 5);
  assert.ok(cold.stats.hillMinG > base.stats.hillMinG + 0.05, `cold hill ${cold.stats.hillMinG}`);
  assert.ok(cold.stats.turnG < base.stats.turnG);
});

test("every number the storyboard quotes live is one the model returns, at every preset and slider extreme", () => {
  const lift = CONTROLS.find((c) => c.id === "liftHeight");
  const roll = CONTROLS.find((c) => c.id === "rolling");
  const quoted = new Set(page.steps.flatMap((step) => stepTexts(step).flatMap((t) => liveKeys(t.text))));
  assert.ok(quoted.size >= 5, `only ${[...quoted]} are live`);
  for (const h of [lift.min, DEFAULTS.liftHeight, lift.max]) {
    for (const r of [roll.min, ...VARIANTS.map((v) => v.defaults.rolling), roll.max]) {
      const sim = simModel({ ...DEFAULTS, liftHeight: h, rolling: r }, "warm", 0);
      for (const step of page.steps) assert.deepEqual(unfilledKeys(step, sim), [], `lift ${h}, drag ${r}`);
    }
  }
});

test("rider forces stay inside what real coasters do at every slider extreme", () => {
  const lift = CONTROLS.find((c) => c.id === "liftHeight");
  const roll = CONTROLS.find((c) => c.id === "rolling");
  for (const h of [lift.min, DEFAULTS.liftHeight, lift.max]) {
    for (const r of [roll.min, DEFAULTS.rolling, roll.max]) {
      const st = design(h, r).stats;
      assert.ok(st.maxG < 4.2, `lift ${h}, drag ${r}: ${st.maxG} g`);
      assert.ok(st.minG > -0.6, `lift ${h}, drag ${r}: ${st.minG} g`);
    }
  }
});

test("label: a faster entry makes the magnetic brakes pull harder", () => {
  const lift = CONTROLS.find((c) => c.id === "liftHeight");
  const slow = design(lift.min, DEFAULTS.rolling).stats;
  const fast = design(lift.max, DEFAULTS.rolling).stats;
  assert.ok(slow.brakeEntryKmh < base.stats.brakeEntryKmh && base.stats.brakeEntryKmh < fast.brakeEntryKmh);
  assert.ok(slow.brakePeakG < base.stats.brakePeakG, `${slow.brakePeakG} vs ${base.stats.brakePeakG}`);
  assert.ok(base.stats.brakePeakG <= fast.brakePeakG, `${base.stats.brakePeakG} vs ${fast.brakePeakG}`);
});

test("the challenge starts unsolved on both presets, and flips exactly when the comb reaches zero", () => {
  const tryOut = page.steps.find((s) => s.tryOut).tryOut;
  for (const v of VARIANTS) {
    assert.equal(tryOut.check(simModel({ ...DEFAULTS, ...v.defaults }, v.name, 0)), false, `${v.label} is already solved`);
  }
  const lift = CONTROLS.find((c) => c.id === "liftHeight");
  const solved = [];
  for (let h = lift.min; h <= lift.max; h += lift.step) {
    const sim = simModel({ ...DEFAULTS, liftHeight: h }, "warm", 0);
    const m = sim.track.marks;
    let lowest = Infinity;
    for (let q = Math.ceil(m.dropBottom / sim.track.ds); q <= Math.floor(m.hillEnd / sim.track.ds); q++) lowest = Math.min(lowest, sim.comb[q]);
    assert.equal(tryOut.check(sim), lowest <= 0, `lift ${h}: check disagrees with the comb (${lowest})`);
    if (tryOut.check(sim)) solved.push(h);
  }
  assert.equal(solved[0], 37, `first solved at ${solved[0]}`);
  assert.equal(solved.length, lift.max - 37 + 1, "once weightless, a taller lift stays weightless");
});

test("every phase window loops inside the run and the state stays finite", () => {
  for (const phase of Object.keys(base.windows)) {
    for (const t of [0, 1.3, 7.7, 31, 250]) {
      const s = simModel({ ...DEFAULTS, phase }, "warm", t);
      for (const k of ["s", "speed", "height", "gVert", "gLat", "kineticPct", "potentialPct"]) {
        assert.ok(Number.isFinite(s[k]), `${phase} t=${t}: ${k} = ${s[k]}`);
      }
      assert.ok(s.rideT >= base.windows[phase][0] - 1e-6 && s.rideT <= base.windows[phase][1] + 1e-6);
    }
  }
});

test("the trace chart carries one finite sample per x for every series", () => {
  const s = simModel({ ...DEFAULTS }, "warm", 0);
  for (const series of s.trace.series) {
    assert.equal(series.values.length, s.trace.x.length);
    assert.ok(series.values.every(Number.isFinite), series.id);
  }
});

test("the bank suits one speed, 59 km/h; faster or slower, the sideways force is what the tilt cannot absorb", () => {
  const beta = (BANK_DEG * Math.PI) / 180;
  const ideal = Math.sqrt(G0 * TURN_RADIUS * Math.tan(beta)) * 3.6;
  assert.ok(Math.abs(ideal - 59) < 0.5, `ideal speed ${ideal} km/h`);
  const lift = CONTROLS.find((c) => c.id === "liftHeight");
  const roll = CONTROLS.find((c) => c.id === "rolling");
  let worst = 0;
  for (const h of [lift.min, DEFAULTS.liftHeight, lift.max]) {
    for (const r of [roll.min, ...VARIANTS.map((v) => v.defaults.rolling), roll.max]) {
      const st = design(h, r).stats;
      const v = st.turnSpeedKmh / 3.6;
      const centripetal = (v * v) / (TURN_RADIUS * G0); // in g, horizontal
      const side = Math.abs(centripetal * Math.cos(beta) - Math.sin(beta));
      const seat = centripetal * Math.sin(beta) + Math.cos(beta);
      assert.ok(Math.abs(st.turnSideG - side) < 0.04, `lift ${h}, drag ${r}: sideways ${st.turnSideG} against ${side}`);
      assert.ok(Math.abs(st.turnG - seat) < 0.06, `lift ${h}, drag ${r}: seat ${st.turnG} against ${seat}`);
      worst = Math.max(worst, st.turnSideG);
    }
  }
  assert.ok(base.stats.turnSideG < 0.1 && Math.abs(base.stats.turnSpeedKmh - ideal) < 2.5, "the default train is close to the bank's speed");
  assert.ok(worst > 0.5, "a much faster train is pushed sideways, and the live label says so");
});
