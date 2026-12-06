// Every number the narration, labels and success text quote is asserted here against the model.
import assert from "node:assert/strict";
import { test } from "node:test";
import { G0, chairSwing, rpmToRad } from "../../src/sim/index.mjs";
import {
  CHAIRS,
  CONTROLS,
  CYCLE_SECONDS,
  DEFAULTS,
  HOLD,
  RAMP_UP,
  REST,
  REST_CLEARANCE,
  RIM_RADIUS,
  VARIANTS,
  WINDOWS,
  cycleAt,
  design,
  simModel,
} from "./model.mjs";
import { page } from "./build.mjs";
import { liveKeys, shownLength, stepTexts, unfilledKeys } from "../../src/studio/live-text.mjs";

const DEG = Math.PI / 180;
const rpmCtl = CONTROLS.find((c) => c.id === "rpm");
const chainCtl = CONTROLS.find((c) => c.id === "chainLength");
const child = VARIANTS.find((v) => v.name === "child");
const flying = (extra = {}, variant = "adult") => simModel({ ...DEFAULTS, phase: "flight", ...extra }, variant, 2);
const near = (value, target, tol, what) => assert.ok(Math.abs(value - target) <= tol, `${what}: ${value} is not within ${tol} of ${target}`);

const base = flying();

test("the law: tan θ = ω²·(R + L·sin θ) / g in steady flight, across both sliders", () => {
  for (const rpm of [rpmCtl.min, 6, DEFAULTS.rpm, 9.7, rpmCtl.max]) {
    for (const L of [chainCtl.min, DEFAULTS.chainLength, chainCtl.max]) {
      const s = flying({ rpm, chainLength: L });
      const omega = rpmToRad(rpm);
      const need = (omega * omega * (RIM_RADIUS + L * Math.sin(s.flightAngle))) / G0;
      near(Math.tan(s.flightAngle), need, 1e-6, `${rpm} rpm, ${L} m chain`);
      // The looping flight window has settled onto that same solution.
      near(s.chairAngle, s.flightAngle, 0.05 * DEG, "sampled flight angle");
      near(s.rpm, rpm, 1e-9, "flight rpm");
      near(s.orbitRadius, RIM_RADIUS + L * Math.sin(s.flightAngle), 1e-3, "orbit radius");
    }
  }
});

test("labels: 20 chairs on 5 m chains, hung 6 m from the centre", () => {
  assert.equal(base.chairs, 20);
  assert.equal(CHAIRS, 20);
  assert.equal(base.chainLength, 5);
  assert.equal(base.rimRadius, 6);
});

test("narration: at rest the chain pulls up exactly as hard as gravity pulls down — 785 N on an 80 kg adult", () => {
  const rest = simModel({ ...DEFAULTS, phase: "rest" }, "adult", 1);
  assert.equal(rest.chairAngle, 0);
  assert.equal(rest.rpm, 0);
  assert.equal(rest.inwardForce, 0);
  assert.equal(rest.gFelt, 1);
  assert.equal(rest.tension, rest.weight);
  assert.equal(rest.orbitRadius, 6);
  assert.equal(rest.riderMass, 80);
  near(rest.weight, 785, 0.5, "adult weight (N)");
});

test("narration: eight turns a minute flies the chairs at 32°, on a circle that grew from 6 m to 8.6 m", () => {
  assert.equal(DEFAULTS.rpm, 8);
  near(base.flightAngleDeg, 32, 0.5, "flight angle (deg)");
  near(base.chairAngleDeg, 32, 0.5, "telemetry angle (deg)");
  near(base.flightRadius, 8.6, 0.05, "orbit radius (m)");
  assert.ok(base.flightRadius > 8.5, "more than eight and a half metres");
  near(base.flightLapTime, 7.5, 1e-9, "lap time (s)");
  near(base.flightSpeedKmh, 26, 0.5, "rider speed (km/h)");
});

test("narration: the angle runs away — under 7° at four turns a minute, 32° at eight", () => {
  const slow = flying({ rpm: 4 });
  assert.ok(slow.flightAngleDeg > 6 && slow.flightAngleDeg < 7, `4 rpm flies at ${slow.flightAngleDeg}°`);
  // Twice the speed is four times ω², yet the angle grows by more than that because the circle widens too.
  assert.ok(base.flightAngleDeg / slow.flightAngleDeg > 4.5, `ratio ${base.flightAngleDeg / slow.flightAngleDeg}`);
  assert.ok(Math.tan(base.flightAngle) / Math.tan(slow.flightAngle) > 4.05, "tan θ grows faster than ω²");
});

test("narration: the force triangle — up part cancels the weight, sideways part is the centripetal force", () => {
  const s = simModel({ ...DEFAULTS, phase: "freeze" }, "adult", 5);
  near(s.tension * Math.cos(s.chairAngle), s.weight, 1e-6, "vertical part of the chain pull");
  near(s.tension * Math.sin(s.chairAngle), s.inwardForce, 1e-6, "sideways part of the chain pull");
  near(s.inwardForce, s.centripetal, 0.1, "net inward force vs m·ω²·r");
  near(Math.hypot(s.weight, s.inwardForce), s.tension, 1e-6, "triangle closes");
  // Frozen means frozen: the same instant, whatever t is.
  const later = simModel({ ...DEFAULTS, phase: "freeze" }, "adult", 61.3);
  assert.equal(later.crownAngle, s.crownAngle);
  assert.equal(later.chairAngle, s.chairAngle);
  assert.equal(s.crownAngle, 0);
});

test("narration: mass cancels — adult and child hang at the same 32°; the child, half the mass, needs half the pull (920 N vs 460 N)", () => {
  const adult = flying({}, "adult");
  const kid = flying({ ...child.defaults }, "child");
  assert.equal(child.defaults.riderMass, 40);
  assert.equal(kid.riderMass * 2, adult.riderMass);
  assert.equal(kid.chairAngle, adult.chairAngle);
  assert.equal(kid.flightAngle, adult.flightAngle);
  assert.equal(kid.gFelt, adult.gFelt);
  assert.equal(kid.orbitRadius, adult.orbitRadius);
  near(adult.tension, 920, 5, "adult chain pull (N)");
  near(kid.tension, 460, 2.5, "child chain pull (N)");
  near(kid.tension / adult.tension, 0.5, 1e-12, "forces scale with mass");
  near(kid.inwardForce / adult.inwardForce, 0.5, 1e-12, "inward force scales with mass");
  near(kid.weight / adult.weight, 0.5, 1e-12, "weight scales with mass");
  // "Adult, child or empty: same angle" — a bare chair of a few kilograms flies exactly where a heavy adult does.
  for (const riderMass of [5, 12, 120, 200]) {
    const other = flying({ riderMass });
    assert.equal(other.chairAngle, adult.chairAngle, `${riderMass} kg hangs at a different angle`);
    assert.equal(other.orbitRadius, adult.orbitRadius, `${riderMass} kg flies a different circle`);
    near(other.tension / adult.tension, riderMass / adult.riderMass, 1e-12, "chain pull is proportional to mass");
  }
  // The presets must visibly do something: telemetry prints the chain pull.
  const pullReadout = page.telemetry.find((t) => t.id === "tension").format;
  assert.equal(pullReadout(adult), "922 N");
  assert.equal(pullReadout(kid), "461 N");
});

test("narration: riders feel 1 / cos θ along the chain — about 1.2 g at 32°", () => {
  near(base.gFelt, 1 / Math.cos(base.chairAngle), 1e-12, "felt g");
  near(base.gFelt, 1.2, 0.03, "felt g at the default speed");
  assert.equal(base.gFelt.toFixed(1), "1.2");
  near(base.tension / base.weight, base.gFelt, 1e-12, "seat force in body weights");
});

test("narration: longer chains fly steeper at the same speed", () => {
  const short = flying({ chainLength: chainCtl.min });
  const long = flying({ chainLength: chainCtl.max });
  assert.ok(long.flightAngleDeg > base.flightAngleDeg && base.flightAngleDeg > short.flightAngleDeg);
  assert.ok(long.flightRadius > short.flightRadius + 1.5);
});

test("the challenge starts unsolved and only more speed solves it", () => {
  const tryOut = page.steps.find((s) => s.tryOut).tryOut;
  const step = page.steps.find((s) => s.tryOut);
  for (const v of VARIANTS) {
    assert.equal(tryOut.check(simModel({ ...v.defaults, ...step.sim }, v.name, 0)), false, `${v.name} solves it on arrival`);
  }
  const solved = [];
  for (let i = 0; i <= Math.round((rpmCtl.max - rpmCtl.min) / rpmCtl.step); i++) {
    const rpm = rpmCtl.min + i * rpmCtl.step;
    if (tryOut.check(simModel({ ...DEFAULTS, ...step.sim, rpm }, "adult", 0))) solved.push(Number(rpm.toFixed(1)));
  }
  assert.ok(solved.length > 0 && solved[0] > DEFAULTS.rpm, `solved at ${solved}`);
  assert.equal(solved[0], 9.7);
  // The gate probes eleven evenly spaced slider positions; at least one of them must solve it.
  const probes = Array.from({ length: 11 }, (_, q) => rpmCtl.min + ((rpmCtl.max - rpmCtl.min) * q) / 10);
  assert.ok(probes.some((rpm) => tryOut.check(simModel({ ...DEFAULTS, ...step.sim, rpm }, "adult", 0))));
  // Chain length alone cannot do it, so the lesson is about speed.
  for (let L = chainCtl.min; L <= chainCtl.max + 1e-9; L += chainCtl.step) {
    assert.equal(tryOut.check(simModel({ ...DEFAULTS, ...step.sim, chainLength: L }, "adult", 0)), false, `chain ${L} m solves it`);
  }
});

test("success text: at 45° the inward pull equals the rider's weight and the seat pushes with 1.4 g", () => {
  const exact = chairSwing({ omega: Math.sqrt(G0 / (RIM_RADIUS + DEFAULTS.chainLength * Math.SQRT1_2)), pivotRadius: RIM_RADIUS, chainLength: 5 });
  near(exact.theta / DEG, 45, 1e-6, "45° solution");
  near(exact.gFelt, Math.SQRT2, 1e-6, "felt g at 45°");
  const s = flying({ rpm: 9.7 });
  near(s.flightAngleDeg, 45, 0.2, "first solving speed");
  near(s.flightG, 1.4, 0.02, "felt g when solved");
  near(s.flightInward / s.weight, 1, 0.01, "inward pull in body weights");
  const more = flying({ rpm: rpmCtl.max });
  assert.ok(more.flightInward > more.weight && more.flightG > s.flightG, "past 45° both keep climbing");
});

test("spin-up: the chairs lag the crown, never overshoot, and settle on the steady angle", () => {
  const d = design(DEFAULTS.rpm, DEFAULTS.chainLength);
  let prev = -1;
  for (let t = REST; t <= REST + RAMP_UP + 5; t += 0.25) {
    const now = cycleAt(d, t);
    const settled = chairSwing({ omega: now.omega, pivotRadius: RIM_RADIUS, chainLength: DEFAULTS.chainLength }).theta;
    assert.ok(now.theta <= settled + 1e-9, `t=${t}: chairs lead the crown`);
    assert.ok(now.theta >= prev - 1e-12, `t=${t}: chairs swing back during spin-up`);
    prev = now.theta;
  }
  near(cycleAt(d, REST + RAMP_UP + 5).theta, d.stats.flightAngle, 0.05 * DEG, "settled angle");
  near(cycleAt(d, CYCLE_SECONDS).theta, 0, 0.05 * DEG, "back to straight at the end of the cycle");
  assert.equal(cycleAt(d, REST).theta, 0);
  // The spin-up window shows it all: standstill first, settled flight last.
  const [a, b] = WINDOWS.spinup;
  assert.equal(cycleAt(d, a).omega, 0);
  near(cycleAt(d, b).theta, d.stats.flightAngle, 0.05 * DEG, "end of the spin-up window");
});

test("the crown angle is continuous through the looping cycle and through steady flight", () => {
  const omegaTop = rpmToRad(DEFAULTS.rpm);
  const dt = 1 / 60;
  const unwrap = (a) => Math.abs(a - Math.PI * 2 * Math.round(a / (Math.PI * 2)));
  for (const phase of ["cycle", "flight"]) {
    let prev = simModel({ ...DEFAULTS, phase }, "adult", 0).crownAngle;
    for (let t = dt; t < CYCLE_SECONDS * 2.2; t += dt) {
      const now = simModel({ ...DEFAULTS, phase }, "adult", t).crownAngle;
      assert.ok(unwrap(now - prev) <= omegaTop * dt + 1e-6, `${phase} t=${t.toFixed(2)}: crown jumps ${now - prev} rad`);
      prev = now;
    }
  }
  // The story opens with the ride already flying.
  const opening = simModel({ ...DEFAULTS, phase: "cycle" }, "adult", 0);
  near(opening.chairAngleDeg, opening.flightAngleDeg, 1, "opening angle");
  assert.ok(HOLD > 8, "enough steady flight to watch");
});

test("every slider extreme and preset gives a finite state", () => {
  for (const v of VARIANTS) {
    for (const rpm of [rpmCtl.min, DEFAULTS.rpm, rpmCtl.max, 0]) {
      for (const L of [chainCtl.min, DEFAULTS.chainLength, chainCtl.max]) {
        for (const phase of Object.keys(WINDOWS)) {
          const s = simModel({ ...DEFAULTS, ...v.defaults, rpm, chainLength: L, phase }, v.name, 3.3);
          for (const [k, val] of Object.entries(s)) {
            if (typeof val === "number") assert.ok(Number.isFinite(val), `${v.name} ${rpm} rpm ${L} m ${phase}: ${k} = ${val}`);
          }
          assert.ok(s.flightAngleDeg < 65, "chairs stay well below horizontal");
          assert.ok(s.riderHeight >= REST_CLEARANCE - 1e-9, "riders never dip below their parked height");
        }
      }
    }
  }
});

test("every phase window loops inside the cycle and the state stays finite", () => {
  for (const phase of Object.keys(WINDOWS)) {
    for (const t of [0, 0.016, 1.3, 7.7, 31, 250, 1e5]) {
      const s = simModel({ ...DEFAULTS, phase }, "adult", t);
      for (const k of ["rideT", "crownAngle", "rpm", "chairAngleDeg", "orbitRadius", "speedKmh", "gFelt", "tension", "inwardForce", "centripetal", "lapTime"]) {
        assert.ok(Number.isFinite(s[k]), `${phase} t=${t}: ${k} = ${s[k]}`);
      }
      assert.ok(s.rideT >= WINDOWS[phase][0] - 1e-6 && s.rideT <= WINDOWS[phase][1] + 1e-6, `${phase} t=${t}: rideT ${s.rideT}`);
      assert.ok(s.crownAngle >= 0 && s.crownAngle < Math.PI * 2 + 1e-9);
      assert.equal(s.trace.cursor, s.rideT);
    }
  }
  assert.equal(simModel({ ...DEFAULTS, phase: "nonsense" }, "adult", 1).phase, "cycle");
  assert.equal(simModel({}, undefined, undefined).phase, "cycle");
});

test("the model is deterministic and the geometry key follows the chain length only", () => {
  const a = simModel({ ...DEFAULTS, phase: "spinup" }, "adult", 6.4);
  const b = simModel({ ...DEFAULTS, phase: "spinup" }, "adult", 6.4);
  assert.deepEqual({ ...a, trace: null }, { ...b, trace: null });
  assert.equal(flying({ rpm: 10 }).layoutKey, base.layoutKey);
  assert.equal(flying({ ...child.defaults }, "child").layoutKey, base.layoutKey);
  assert.notEqual(flying({ chainLength: 6 }).layoutKey, base.layoutKey);
  near(flying({ chainLength: 6 }).pivotHeight - base.pivotHeight, 1, 1e-9, "a longer chain needs a taller mast");
});

test("the trace chart carries one finite sample per x and is cached per slider setting", () => {
  const s = simModel({ ...DEFAULTS }, "adult", 0);
  const again = simModel({ ...DEFAULTS }, "adult", 9);
  assert.equal(s.trace.x, again.trace.x);
  assert.ok(s.trace.series.length >= 2 && s.trace.series.length <= 3);
  for (const series of s.trace.series) {
    assert.equal(series.values.length, s.trace.x.length);
    assert.ok(series.values.every(Number.isFinite), series.id);
    assert.equal(series.values, again.trace.series.find((x) => x.id === series.id).values);
  }
  assert.equal(s.trace.x[0], 0);
  near(s.trace.x.at(-1), CYCLE_SECONDS, 1e-9, "trace covers the whole cycle");
  assert.ok(s.trace.series.find((x) => x.id === "g").refs.some((r) => r.value === 1), "1 g reference line");
  assert.notEqual(simModel({ ...DEFAULTS, rpm: 9 }, "adult", 0).trace.key, s.trace.key);
});

test("storyboard: spoken lengths, label budgets, reveal lists and the variant-key rule", () => {
  const owned = new Set(VARIANTS.flatMap((v) => Object.keys(v.defaults)));
  const tabs = new Set();
  assert.ok(page.steps.length >= 6 && page.steps.length <= 7);
  for (const [k, step] of page.steps.entries()) {
    const where = `step ${k} (${step.tab})`;
    assert.ok(step.tab.length <= 16 && !tabs.has(step.tab), `${where}: tab`);
    tabs.add(step.tab);
    assert.ok(step.title.length <= 64, `${where}: title`);
    assert.ok(shownLength(step.narration) >= 60 && shownLength(step.narration) <= 340, `${where}: narration is ${shownLength(step.narration)} chars`);
    assert.ok(!/[()]/.test(step.narration), `${where}: narration has parentheses`);
    assert.ok((step.callouts ?? []).length <= 2, `${where}: callouts`);
    for (const c of step.callouts ?? []) {
      assert.ok(shownLength(c.label) <= 36, `${where}: label "${c.label}"`);
      assert.ok(step.reveal.includes(c.target), `${where}: label target ${c.target} is not revealed`);
    }
    for (const id of step.focus ?? []) assert.ok(step.reveal.includes(id), `${where}: focus ${id} is not revealed`);
    for (const key of Object.keys(step.sim)) assert.ok(!owned.has(key), `${where}: step.sim sets preset-owned "${key}"`);
    assert.ok(WINDOWS[step.sim.phase], `${where}: unknown phase`);
    assert.equal(step.sim.rpm, DEFAULTS.rpm);
    assert.equal(step.sim.chainLength, DEFAULTS.chainLength);
  }
  assert.ok(page.telemetry.length <= 4);
  for (const t of page.telemetry) {
    for (const v of VARIANTS) {
      for (const phase of Object.keys(WINDOWS)) {
        const text = t.format(simModel({ ...DEFAULTS, ...v.defaults, phase }, v.name, 2.2));
        assert.ok(/\d/.test(text) && !/NaN|undefined|Infinity/.test(text), `${t.id}: "${text}"`);
      }
    }
  }
});

test("every number the storyboard quotes live is one the model returns, for both riders and every slider extreme", () => {
  const quoted = new Set(page.steps.flatMap((step) => stepTexts(step).flatMap((t) => liveKeys(t.text))));
  assert.ok(quoted.size >= 5, `only ${[...quoted]} are live`);
  const speed = CONTROLS.find((c) => c.id === "rpm");
  const chain = CONTROLS.find((c) => c.id === "chainLength");
  for (const variant of VARIANTS) {
    for (const rpm of [speed.min, DEFAULTS.rpm, speed.max]) {
      for (const chainLength of [chain.min, DEFAULTS.chainLength, chain.max]) {
        const sim = simModel({ ...DEFAULTS, ...variant.defaults, rpm, chainLength }, variant.name, 0);
        for (const step of page.steps) assert.deepEqual(unfilledKeys(step, sim), [], `${variant.name}, ${rpm} rpm, ${chainLength} m`);
      }
    }
  }
});

test("live numbers at the defaults read as the story expects: 785 N, 80 kg, 32° at 8 rpm, 6 m to 8.6 m, 1.2 g", () => {
  const adult = simModel({ ...DEFAULTS }, "adult", 0);
  assert.equal(adult.weight.toFixed(0), "785");
  assert.equal(adult.riderMass.toFixed(0), "80");
  assert.equal(adult.flightAngleDeg.toFixed(0), "32");
  assert.equal(adult.targetRpm.toFixed(0), "8");
  assert.equal(adult.rimRadius.toFixed(0), "6");
  assert.equal(adult.flightRadius.toFixed(1), "8.6");
  assert.equal(adult.flightG.toFixed(1), "1.2");
  assert.equal(adult.chairs.toFixed(0), "20");
  assert.equal(adult.chainLength.toFixed(1), "5.0");
  const child = simModel({ ...DEFAULTS, riderMass: 40 }, "child", 0);
  assert.equal(child.weight.toFixed(0), "392");
  assert.equal(child.flightAngleDeg.toFixed(0), "32", "the angle does not depend on the rider");
});

test("live figures that used to be typed in: the chain pull for this rider, and the angle at half speed", () => {
  const speed = CONTROLS.find((c) => c.id === "rpm");
  const chain = CONTROLS.find((c) => c.id === "chainLength");
  for (const variant of VARIANTS) {
    for (const rpm of [speed.min, DEFAULTS.rpm, speed.max]) {
      for (const chainLength of [chain.min, DEFAULTS.chainLength, chain.max]) {
        const sim = simModel({ ...DEFAULTS, ...variant.defaults, rpm, chainLength }, variant.name, 0);
        const theta = (sim.flightAngleDeg * Math.PI) / 180;
        near(sim.flightTension, (sim.riderMass * G0) / Math.cos(theta), 0.5, `${variant.name} ${rpm} rpm ${chainLength} m chain pull`);
        const half = chairSwing({ omega: rpmToRad(rpm / 2), pivotRadius: sim.rimRadius, chainLength });
        near(sim.halfSpeedAngleDeg, (half.theta * 180) / Math.PI, 1e-6, "angle at half speed");
        assert.equal(sim.halfSpeedRpm, rpm / 2);
        // "climbs faster and faster": twice the speed is far more than twice the angle
        assert.ok(sim.flightAngleDeg > 3.5 * sim.halfSpeedAngleDeg, `${rpm} rpm, ${chainLength} m: ${sim.halfSpeedAngleDeg}° → ${sim.flightAngleDeg}°`);
      }
    }
  }
  const adult = simModel({ ...DEFAULTS }, "adult", 0);
  assert.equal(adult.flightTension.toFixed(0), "922");
  assert.equal(adult.halfSpeedAngleDeg.toFixed(1), "6.7");
  assert.equal(adult.halfSpeedRpm.toFixed(1), "4.0");
  assert.equal(simModel({ ...DEFAULTS, riderMass: 40 }, "child", 0).flightTension.toFixed(0), "461");
});

test("the success text is true wherever the challenge accepts: 45° or steeper, 1.4 g or more", () => {
  const tryOut = page.steps.find((s) => s.tryOut).tryOut;
  const speed = CONTROLS.find((c) => c.id === "rpm");
  for (let rpm = speed.min; rpm <= speed.max + 1e-9; rpm += speed.step) {
    const sim = simModel({ ...DEFAULTS, rpm }, "adult", 0);
    if (!tryOut.check(sim)) continue;
    assert.ok(sim.flightAngleDeg >= 45 && sim.flightG >= 1.41, `${rpm} rpm: ${sim.flightAngleDeg}°, ${sim.flightG} g`);
  }
  near(1 / Math.cos(Math.PI / 4), 1.414, 0.001, "seat force at 45° (g)");
});
