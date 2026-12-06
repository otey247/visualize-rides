// Ferris wheel: tests. Every number the storyboard quotes is asserted here against the model, and
// the model against the closed-form law it teaches. Run from the repository root:
//   node --test .agents/skills/ride-visualization/examples/ferris-wheel/model.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { G0 } from "../../../../../src/sim/index.mjs";
import { fillLive, shownLength, stepTexts, unfilledKeys } from "../../../../../src/studio/live-text.mjs";
import { CONTROLS, DEFAULTS, REAL_RPM, VARIANTS, challengeSolved, design, simModel } from "./model.mjs";
import { page } from "./storyboard.mjs";

const TWO_PI = Math.PI * 2;
const speed = CONTROLS.find((c) => c.id === "rpm");
const size = CONTROLS.find((c) => c.id === "radius");
const defaults = simModel(DEFAULTS, "adult", 0);
const range = (c) => Array.from({ length: Math.round((c.max - c.min) / c.step) + 1 }, (_, i) => Number((c.min + i * c.step).toFixed(6)));

// 1. The numbers the captions quote, at the defaults.
test("at the defaults the captions read 40 m, 60 s, 7.5 km/h, 0.98 g, 1.02 g, 4 percent", () => {
  assert.equal(defaults.diameter, 40);
  assert.equal(defaults.turnSeconds.toFixed(0), "60");
  assert.equal(defaults.rimSpeedKmh.toFixed(1), "7.5");
  assert.equal(defaults.rimSpeed.toFixed(1), "2.1");
  assert.equal(defaults.topG.toFixed(2), "0.98");
  assert.equal(defaults.bottomG.toFixed(2), "1.02");
  assert.equal(defaults.swingPct.toFixed(0), "4");
  assert.equal(defaults.realSwingPct.toFixed(0), "4");
  assert.equal(defaults.weightlessRpm.toFixed(1), "6.7");
  assert.equal(defaults.weightlessRatio.toFixed(1), "6.7");
});

// 2. The law the page teaches, against the model, at every slider position.
test("felt g at the top and bottom is 1 ∓ ω²r/g, and the rim moves at ω·r", () => {
  for (const rpm of range(speed)) {
    for (const radius of [size.min, DEFAULTS.radius, size.max]) {
      const omega = (rpm * TWO_PI) / 60;
      const c = (omega * omega * radius) / G0;
      const period = 60 / rpm;
      const top = simModel({ rpm, radius, phase: "turn" }, "adult", period / 2);
      const bottom = simModel({ rpm, radius, phase: "turn" }, "adult", 0);
      assert.ok(Math.abs(top.gVert - (1 - c)) < 1e-9 && Math.abs(top.topG - (1 - c)) < 1e-9, `top at ${rpm} rpm, ${radius} m`);
      assert.ok(Math.abs(bottom.gVert - (1 + c)) < 1e-9 && Math.abs(bottom.bottomG - (1 + c)) < 1e-9, `bottom at ${rpm} rpm, ${radius} m`);
      assert.ok(Math.abs(top.rimSpeed - omega * radius) < 1e-9);
      assert.ok(Math.abs(top.cabinHeight - bottom.cabinHeight - 2 * radius) < 1e-6, "the top is one diameter above the bottom");
    }
  }
});

test("the real-speed swing ignores the speed slider and stays under a tenth of body weight", () => {
  for (const radius of range(size)) {
    const fast = design(speed.max, radius).stats;
    assert.equal(fast.realSwingPct, design(DEFAULTS.rpm, radius).stats.swingPct);
    assert.ok(fast.realSwingPct < 10, `${radius} m: ${fast.realSwingPct} percent`);
  }
});

test("riders are weightless at the top exactly when ω²r = g", () => {
  for (const radius of range(size)) {
    const rpm = design(DEFAULTS.rpm, radius).stats.weightlessRpm;
    assert.ok(Math.abs(design(rpm, radius).stats.topG) < 1e-9, `${radius} m`);
    assert.ok(Math.abs(rpm - (Math.sqrt(G0 / radius) * 60) / TWO_PI) < 1e-9);
  }
});

test("felt g does not depend on who is riding; the seat force in newtons does", () => {
  const adult = simModel({ ...DEFAULTS, ...VARIANTS[0].defaults, phase: "top" }, "adult", 1);
  const child = simModel({ ...DEFAULTS, ...VARIANTS[1].defaults, phase: "top" }, "child", 1);
  assert.equal(adult.gVert, child.gVert);
  assert.ok(Math.abs(adult.seatForce / child.seatForce - 2) < 1e-9);
});

// 3. The challenge: unsolved on arrival for every preset, solved by the speed slider alone.
test("the challenge is unsolved at the defaults and only the speed slider solves it", () => {
  for (const v of VARIANTS) assert.equal(challengeSolved(simModel({ ...DEFAULTS, ...v.defaults }, v.name, 0)), false, v.label);
  const solving = range(speed).filter((rpm) => challengeSolved(simModel({ ...DEFAULTS, rpm }, "adult", 0)));
  assert.ok(solving.length > 3 && solving[0] > REAL_RPM * 3, `solved from ${solving[0]} rpm`);
  assert.ok(Math.abs(solving[0] - (Math.sqrt((0.5 * G0) / DEFAULTS.radius) * 60) / TWO_PI) < speed.step, "first solved just past √(g/2r)");
  for (const radius of range(size)) assert.equal(challengeSolved(simModel({ ...DEFAULTS, radius }, "adult", 0)), false, `radius ${radius} m alone`);
});

// 7. The success text is true over the whole range the check accepts: no claim that needs topG > 0.
test("the success text only says things that hold wherever the challenge is solved", () => {
  const step = page.steps.find((s) => s.tryOut);
  for (const rpm of range(speed)) {
    for (const radius of [size.min, DEFAULTS.radius, size.max]) {
      const sim = simModel({ ...DEFAULTS, rpm, radius }, "adult", 0);
      if (!step.tryOut.check(sim)) continue;
      const text = fillLive(step.tryOut.successText, sim);
      assert.ok(!text.includes("?"), text);
      assert.ok(sim.topG <= 0.5 && sim.speedRatio > 1, `${rpm} rpm, ${radius} m`);
      assert.ok(text.includes(`${sim.topG < 0 && sim.topG.toFixed(2) !== "-0.00" ? "−" : ""}${Math.abs(sim.topG).toFixed(2)} g`), text);
    }
  }
});

// 4. Every slider extreme and preset: a finite ride with forces a person could take.
test("every slider position gives finite numbers and felt g between -0.5 and +2.5", () => {
  for (const v of VARIANTS) {
    for (const rpm of [speed.min, DEFAULTS.rpm, speed.max]) {
      for (const radius of [size.min, DEFAULTS.radius, size.max]) {
        const sim = simModel({ ...v.defaults, rpm, radius }, v.name, 3);
        for (const [key, value] of Object.entries(sim)) if (typeof value === "number") assert.ok(Number.isFinite(value), `${key} at ${rpm} rpm, ${radius} m`);
        assert.ok(sim.topG >= -0.5 && sim.bottomG <= 2.5, `${rpm} rpm, ${radius} m: ${sim.topG} to ${sim.bottomG} g`);
      }
    }
  }
});

// 5. Every phase window, early, late and very large t.
test("every phase loops inside its own stretch of the turn for any t", () => {
  for (const phase of Object.keys(design(DEFAULTS.rpm, DEFAULTS.radius).windows)) {
    for (const t of [0, 0.01, 7.3, 59.99, 1e6]) {
      const sim = simModel({ ...DEFAULTS, phase }, "adult", t);
      assert.ok(Number.isFinite(sim.gVert) && Number.isFinite(sim.cabinHeight) && Number.isFinite(sim.trace.cursor), `${phase} at t=${t}`);
    }
  }
  const top = simModel({ ...DEFAULTS, phase: "top" }, "adult", 4);
  const bottom = simModel({ ...DEFAULTS, phase: "bottom" }, "adult", 4);
  assert.ok(top.cabinHeight > bottom.cabinHeight + DEFAULTS.radius, "the top window is near the top, the bottom window near the bottom");
});

test("the chart arrays keep their identity between frames, so the page does not redraw them", () => {
  const a = simModel(DEFAULTS, "adult", 1);
  const b = simModel(DEFAULTS, "adult", 2);
  assert.equal(a.trace.x, b.trace.x);
  assert.equal(a.trace.series[0].values, b.trace.series[0].values);
  assert.notEqual(a.trace.cursor, b.trace.cursor);
});

// 6. The storyboard: every live number resolves at every preset and slider extreme, within budget.
test("every live number in the storyboard resolves, and every text fits its budget", () => {
  assert.ok(page.steps.length >= 5 && page.steps.length <= 7);
  assert.equal(new Set(page.steps.map((s) => s.tab)).size, page.steps.length, "tabs are unique");
  for (const step of page.steps) {
    assert.ok(step.tab.length <= 16, step.tab);
    const shown = shownLength(step.narration);
    assert.ok(shown >= 60 && shown <= 340, `${step.tab}: narration is ${shown} characters`);
    assert.ok((step.callouts ?? []).length <= 2, step.tab);
    for (const c of step.callouts ?? []) assert.ok(shownLength(c.label) <= 36, c.label);
    for (const v of VARIANTS) {
      for (const over of [{}, { rpm: speed.min }, { rpm: speed.max }, { radius: size.min }, { radius: size.max }]) {
        const sim = simModel({ ...v.defaults, ...step.sim, ...over }, v.name, 0.5);
        assert.deepEqual(unfilledKeys(step, sim), [], `${step.tab}, ${v.label}`);
        for (const { text } of stepTexts(step)) assert.ok(!fillLive(text, sim).includes("?"), text);
      }
    }
  }
});

test("no step sets a parameter that a preset owns", () => {
  const owned = new Set(VARIANTS.flatMap((v) => Object.keys(v.defaults)));
  for (const step of page.steps) for (const key of Object.keys(step.sim ?? {})) assert.ok(!owned.has(key), `${step.tab} sets ${key}`);
});
