// Every number the narration and labels quote is asserted here against the model.
import assert from "node:assert/strict";
import { test } from "node:test";
import { G0 } from "../../src/sim/index.mjs";
import { CONTROLS, DEFAULTS, LAUNCH_LENGTH, LOOP_HEIGHT, VARIANTS, buildLayout, design, simModel } from "./model.mjs";
import { page } from "./build.mjs";
import { liveKeys, stepTexts, unfilledKeys } from "../../src/studio/live-text.mjs";

const tear = design(DEFAULTS.launchSpeed, DEFAULTS.thrust, "clothoid");
const circle = design(DEFAULTS.launchSpeed, DEFAULTS.thrust, "circle");

test("both loop shapes close and complete the circuit at every slider extreme", () => {
  const v = CONTROLS.find((c) => c.id === "launchSpeed");
  const a = CONTROLS.find((c) => c.id === "thrust");
  for (const shape of ["clothoid", "circle"]) {
    assert.equal(buildLayout(shape).closed, true);
    for (const speed of [v.min, DEFAULTS.launchSpeed, v.max]) {
      for (const thrust of [a.min, DEFAULTS.thrust, a.max]) {
        const d = design(speed, thrust, shape);
        assert.equal(d.stats.completed, true, `${shape} ${speed} km/h ${thrust} g did not get home`);
        assert.ok(d.stats.loopTopKmh > 12, `${shape} ${speed} km/h crawls over the top at ${d.stats.loopTopKmh}`);
      }
    }
  }
});

test("narration: ninety km/h in a little over two seconds at 1 g", () => {
  assert.ok(Math.abs(tear.stats.reachedKmh - 90) < 0.5, `reached ${tear.stats.reachedKmh}`);
  assert.ok(tear.stats.launchSeconds > 2.1 && tear.stats.launchSeconds < 2.6, `launch ${tear.stats.launchSeconds} s`);
  // Constant 1 g from a 2.5 m/s rolling start: t = (v − v0) / g.
  assert.ok(Math.abs(tear.stats.launchSeconds - (25 - 2.5) / G0) < 0.08);
  // …and it fits on the motor track.
  assert.ok((25 * 25 - 2.5 * 2.5) / (2 * G0) < LAUNCH_LENGTH);
});

test("narration: the launch pushes riders back with their own weight", () => {
  const w = tear.windows.launch;
  const mid = simModel({ ...DEFAULTS, phase: "launch" }, "teardrop", (w[1] - w[0]) * 0.5);
  assert.ok(mid.motorPower > 0.9, `motor power ${mid.motorPower}`);
  assert.ok(Math.abs(mid.gLong - 1) < 0.08, `push ${mid.gLong} g`);
});

test("narration: about four and a half g near the bottom, 43 km/h and 0.9 g at the top", () => {
  assert.equal(LOOP_HEIGHT, 22);
  assert.ok(Math.abs(tear.stats.loopMaxG - 4.5) < 0.2, `loop max ${tear.stats.loopMaxG}`);
  assert.ok(Math.abs(tear.stats.loopTopKmh - 43) < 1, `top speed ${tear.stats.loopTopKmh}`);
  assert.ok(Math.abs(tear.stats.loopTopG - 0.9) < 0.06, `top g ${tear.stats.loopTopG}`);
});

test("narration: the circular loop needs almost seven g at the bottom for the same launch", () => {
  assert.ok(circle.stats.loopMaxG > 6.5 && circle.stats.loopMaxG < 7, `circle max ${circle.stats.loopMaxG}`);
  assert.ok(circle.stats.loopTopG < tear.stats.loopTopG);
  // A circle's bottom is always about 6 g heavier than its top (a little more with friction).
  const spread = circle.stats.loopMaxG - circle.stats.loopTopG;
  assert.ok(spread > 6 && spread < 6.6, `spread ${spread}`);
});

test("the teardrop is wide at the bottom and tight at the top", () => {
  const t = tear.track;
  const i = (s) => Math.round(s / t.ds);
  const rBase = 1 / t.kU[i(t.marks.loopIn) + 4];
  const rTop = 1 / t.kU[i(t.marks.loopTop)];
  assert.ok(rBase > 3 * rTop, `base radius ${rBase}, top radius ${rTop}`);
  assert.ok(rTop < LOOP_HEIGHT / 2);
});

test("narration: the brakes take the train from about seventy km/h to about twenty", () => {
  assert.ok(Math.abs(tear.stats.brakeEntryKmh - 70) < 2, `brake entry ${tear.stats.brakeEntryKmh}`);
  const w = tear.windows.brake;
  const out = simModel({ ...DEFAULTS, phase: "brake" }, "teardrop", w[1] - w[0]);
  assert.ok(Math.abs(out.speedKmh - 20) < 3, `brake exit ${out.speedKmh}`);
});

test("weak motors run out of track before a high target speed", () => {
  const weak = design(100, 0.7, "clothoid");
  assert.ok(weak.stats.reachedKmh < 96, `reached ${weak.stats.reachedKmh}`);
  assert.ok(Math.abs(weak.stats.reachedKmh / 3.6 - Math.sqrt(2.5 * 2.5 + 2 * 0.7 * G0 * LAUNCH_LENGTH)) < 0.6);
});

test("the challenge starts unsolved and only a slower launch solves it, for either loop", () => {
  const tryOut = page.steps.find((s) => s.tryOut).tryOut;
  const speed = CONTROLS.find((c) => c.id === "launchSpeed");
  for (const v of VARIANTS) {
    const params = { ...DEFAULTS, ...v.defaults };
    assert.equal(tryOut.check(simModel(params, v.name, 0)), false, `${v.name} is solved on arrival`);
    const solved = [];
    for (let k = speed.min; k <= speed.max; k += speed.step) {
      if (tryOut.check(simModel({ ...params, launchSpeed: k }, v.name, 0))) solved.push(k);
    }
    assert.ok(solved.length >= 2 && solved.every((k) => k < DEFAULTS.launchSpeed), `${v.name} solved at ${solved}`);
  }
});

test("every phase window loops inside the run and the state stays finite", () => {
  for (const v of VARIANTS) {
    for (const phase of Object.keys(tear.windows)) {
      for (const t of [0, 0.9, 6.3, 40, 500]) {
        const s = simModel({ ...DEFAULTS, ...v.defaults, phase }, v.name, t);
        for (const k of ["s", "speed", "height", "gVert", "gLat", "gLong", "motorPower", "brakeG"]) {
          assert.ok(Number.isFinite(s[k]), `${v.name} ${phase} t=${t}: ${k} = ${s[k]}`);
        }
      }
    }
  }
});

test("the trace chart carries one finite sample per x for every series", () => {
  const s = simModel({ ...DEFAULTS }, "teardrop", 0);
  assert.equal(s.trace.series.length, 3);
  for (const series of s.trace.series) {
    assert.equal(series.values.length, s.trace.x.length);
    assert.ok(series.values.every(Number.isFinite), series.id);
  }
});

test("every number the storyboard quotes live is one the model returns, for both loops and every slider extreme", () => {
  const quoted = new Set(page.steps.flatMap((step) => stepTexts(step).flatMap((t) => liveKeys(t.text))));
  assert.ok(quoted.size >= 5, `only ${[...quoted]} are live`);
  const v = CONTROLS.find((c) => c.id === "launchSpeed");
  const th = CONTROLS.find((c) => c.id === "thrust");
  for (const variant of VARIANTS) {
    for (const launchSpeed of [v.min, DEFAULTS.launchSpeed, v.max]) {
      for (const thrust of [th.min, DEFAULTS.thrust, th.max]) {
        const sim = simModel({ ...DEFAULTS, ...variant.defaults, launchSpeed, thrust }, variant.name, 0);
        for (const step of page.steps) assert.deepEqual(unfilledKeys(step, sim), [], `${variant.name}, ${launchSpeed} km/h, ${thrust} g`);
      }
    }
  }
});

test("live numbers at the defaults read as the story expects: 90 km/h in 2.3 s, 4.6 g, 43 km/h, 0.9 g, 70 km/h", () => {
  const sim = simModel({ ...DEFAULTS }, "teardrop", 0);
  assert.equal(sim.launchSpeedKmh.toFixed(0), "90");
  assert.equal(sim.launchSeconds.toFixed(1), "2.3");
  assert.equal(sim.thrustG.toFixed(1), "1.0");
  assert.equal(sim.loopMaxG.toFixed(1), "4.6");
  assert.equal(sim.loopTopKmh.toFixed(0), "43");
  assert.equal(sim.loopTopG.toFixed(1), "0.9");
  assert.equal(sim.brakeEntryKmh.toFixed(0), "70");
});

test("the Upside down step climbs the loop and holds the train at the apex, where the label's force is the live one", () => {
  for (const d of [tear, circle]) {
    const [t0, t1] = d.windows.looptop;
    assert.ok(t1 - t0 > 1.5 && t1 - t0 < 3.5, `climb takes ${t1 - t0} s`);
    const shape = d === tear ? {} : { loopShape: "circle" };
    for (const t of [t1 - t0, t1 - t0 + 1, t1 - t0 + 1.9]) {
      const held = simModel({ ...DEFAULTS, ...shape, phase: "looptop" }, d === tear ? "teardrop" : "circle", t);
      assert.ok(Math.abs(held.s - d.track.marks.loopTop) < 0.5, `held at s=${held.s}`);
      assert.ok(Math.abs(held.gVert - d.stats.loopTopG) < 0.02, `${held.gVert} g against ${d.stats.loopTopG}`);
      assert.ok(Math.abs(held.speedKmh - d.stats.loopTopKmh) < 0.5);
    }
  }
});

test("the teardrop-against-circle comparison is live: both figures are the model's, on either preset and at every launch speed", () => {
  const speed = CONTROLS.find((c) => c.id === "launchSpeed");
  for (const launchSpeed of [speed.min, DEFAULTS.launchSpeed, speed.max]) {
    const t = design(launchSpeed, DEFAULTS.thrust, "clothoid").stats.loopMaxG;
    const c = design(launchSpeed, DEFAULTS.thrust, "circle").stats.loopMaxG;
    for (const v of VARIANTS) {
      const sim = simModel({ ...DEFAULTS, ...v.defaults, launchSpeed }, v.name, 0);
      assert.equal(sim.teardropMaxG, t);
      assert.equal(sim.circleMaxG, c);
    }
    assert.ok(c > t + 1.5, `${launchSpeed} km/h: circle ${c} g against teardrop ${t} g`);
  }
  const sim = simModel({ ...DEFAULTS }, "teardrop", 0);
  assert.equal(sim.circleMaxG.toFixed(1), "6.7");
  assert.equal(sim.teardropMaxG.toFixed(1), "4.6");
});

test("the launch figure quoted is the speed actually reached, also when weak motors run out of track", () => {
  assert.equal(simModel({ ...DEFAULTS }, "teardrop", 0).reachedKmh.toFixed(0), "90");
  const weak = simModel({ ...DEFAULTS, launchSpeed: 100, thrust: 0.7 }, "teardrop", 0);
  assert.ok(weak.reachedKmh < 96 && weak.launchSpeedKmh === 100);
});

test("the success text is true wherever the challenge accepts: barely loaded, and a little slower is zero or less", () => {
  const tryOut = page.steps.find((s) => s.tryOut).tryOut;
  const speed = CONTROLS.find((c) => c.id === "launchSpeed");
  for (const v of VARIANTS) {
    for (let k = speed.min; k <= speed.max; k += speed.step) {
      const sim = simModel({ ...DEFAULTS, ...v.defaults, launchSpeed: k }, v.name, 0);
      if (!tryOut.check(sim)) continue;
      assert.ok(sim.loopTopG >= 0 && sim.loopTopG <= 0.5, `${v.name} ${k}: ${sim.loopTopG} g`);
      const slower = simModel({ ...DEFAULTS, ...v.defaults, launchSpeed: k - 4 }, v.name, 0);
      assert.ok(slower.loopTopG < 0, `${v.name}: 4 km/h below ${k} still gives ${slower.loopTopG} g`);
    }
  }
});

test("the brakes hand over at about twenty km/h whatever the launch speed", () => {
  const speed = CONTROLS.find((c) => c.id === "launchSpeed");
  for (const v of VARIANTS) {
    for (const launchSpeed of [speed.min, speed.max]) {
      const d = design(launchSpeed, DEFAULTS.thrust, v.defaults.loopShape);
      const w = d.windows.brake;
      const out = simModel({ ...DEFAULTS, ...v.defaults, launchSpeed, phase: "brake" }, v.name, w[1] - w[0]);
      assert.ok(Math.abs(out.speedKmh - 20) < 3, `${v.name} ${launchSpeed}: brake exit ${out.speedKmh}`);
    }
  }
});

test("the teardrop stays rideable across the whole launch-speed slider: at most 5 g, never below -0.4 g", () => {
  const speed = CONTROLS.find((c) => c.id === "launchSpeed");
  const th = CONTROLS.find((c) => c.id === "thrust");
  for (let k = speed.min; k <= speed.max; k += speed.step) {
    for (const thrust of [th.min, DEFAULTS.thrust, th.max]) {
      const st = design(k, thrust, "clothoid").stats;
      assert.ok(st.completed, `${k} km/h, ${thrust} g does not complete`);
      assert.ok(st.maxG <= 5 && st.loopMinG >= -0.4, `${k} km/h, ${thrust} g: ${st.maxG} g / ${st.loopMinG} g`);
      assert.ok(Math.abs(st.reachedKmh - k) < 0.6, `${k} km/h, ${thrust} g: the launch only reaches ${st.reachedKmh}`);
      // The whole lap, not only the loop: the hill before the brakes is the lightest point of the ride.
      const felt = design(k, thrust, "clothoid").trace.series.find((series) => series.id === "g").values;
      const lightest = Math.min(...felt);
      assert.ok(lightest >= -0.6, `${k} km/h, ${thrust} g: ${lightest.toFixed(2)} g somewhere on the lap`);
    }
  }
});
