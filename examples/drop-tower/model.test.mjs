// Every number the narration, labels and success text quote is asserted here against the model.
import assert from "node:assert/strict";
import { test } from "node:test";
import { G0, freeFallSpeed, freeFallTime, terminalSpeed } from "../../src/sim/index.mjs";
import { liveKeys, shownLength, stepTexts, unfilledKeys } from "../../src/studio/live-text.mjs";
import {
  BRAKE_C,
  CATCH_HEIGHT,
  CONTROLS,
  DEFAULTS,
  HOLD_TOP,
  LIFT_SPEED,
  MAX_BUFFER_G,
  MAX_RIDER_G,
  SEATS,
  SLOW_MOTION,
  VARIANTS,
  design,
  loadFor,
  simModel,
} from "./model.mjs";
import { page } from "./build.mjs";

const base = design(DEFAULTS.releaseHeight, DEFAULTS.brakeHeight, DEFAULTS.riders);
const light = design(DEFAULTS.releaseHeight, DEFAULTS.brakeHeight, VARIANTS.find((v) => v.name === "light").defaults.riders);
const release = CONTROLS.find((c) => c.id === "releaseHeight");
const brake = CONTROLS.find((c) => c.id === "brakeHeight");
const tryOut = page.steps.find((s) => s.tryOut).tryOut;
const samplesOf = (run, phase) => run.phase.map((p, i) => (p === phase ? i : -1)).filter((i) => i >= 0);

test("every slider extreme and preset gives a finite cycle that ends parked on the buffers", () => {
  for (const h of [release.min, DEFAULTS.releaseHeight, release.max]) {
    for (const b of [brake.min, DEFAULTS.brakeHeight, brake.max]) {
      for (const v of VARIANTS) {
        const d = design(h, b, v.defaults.riders);
        const at = `release ${h} m, brakes ${b} m, ${v.label}`;
        for (const [k, value] of Object.entries(d.stats)) assert.ok(Number.isFinite(value), `${at}: ${k} = ${value}`);
        const m = d.run.marks;
        assert.ok(m.liftStart < m.holdStart && m.holdStart < m.release && m.release < m.brakeEntry, at);
        assert.ok(m.brakeEntry < m.cushion && m.cushion < m.end && m.end < d.run.duration, at);
        assert.equal(d.run.h[d.run.n - 1], 0, at);
        assert.equal(d.run.v[d.run.n - 1], 0, at);
        assert.ok(d.run.h.every((x) => x >= 0 && x <= h + 1e-9), at);
        assert.ok(d.stats.peakG > 1 && d.stats.peakG <= MAX_RIDER_G, `${at}: peak ${d.stats.peakG} g`);
      }
    }
  }
});

test("no setting a visitor can reach loads riders beyond what real towers do", () => {
  // Every position of both sliders, on both presets: magnets at most 5 g, buffers at most 3 g.
  assert.equal(MAX_RIDER_G, 5);
  assert.equal(MAX_BUFFER_G, 3);
  let worstPeak = 0;
  let worstBuffer = 0;
  for (let h = release.min; h <= release.max; h += release.step) {
    for (let b = brake.min; b <= brake.max; b += brake.step) {
      for (const v of VARIANTS) {
        const st = design(h, b, v.defaults.riders).stats;
        const at = `release ${h} m, brakes ${b} m, ${v.label}`;
        assert.ok(st.peakG <= MAX_RIDER_G, `${at}: magnets ${st.peakG} g`);
        assert.ok(st.bufferG <= MAX_BUFFER_G, `${at}: buffers ${st.bufferG} g`);
        const hardest = Math.max(...design(h, b, v.defaults.riders).run.g);
        assert.ok(hardest <= Math.max(st.peakG, st.bufferG) + 0.02, `${at}: a sample reads ${hardest} g`);
        worstPeak = Math.max(worstPeak, st.peakG);
        worstBuffer = Math.max(worstBuffer, st.bufferG);
      }
    }
  }
  // The ranges are not timid either: the hardest corner comes close to the limits.
  assert.ok(worstPeak > 4.5, `worst peak only ${worstPeak} g`);
  assert.ok(worstBuffer > 2.5, `worst buffer only ${worstBuffer} g`);
});

test("narration: sixty metres up, then more than two and a half seconds with nothing holding the riders", () => {
  assert.equal(base.stats.releaseHeight, 60);
  assert.ok(base.stats.freeFallSeconds > 2.5 && base.stats.freeFallSeconds < 2.75, `free fall ${base.stats.freeFallSeconds} s`);
  // Telemetry prints it with two decimals.
  assert.equal(base.stats.freeFallSeconds.toFixed(2), "2.63");
});

test("narration + label: the hoist climbs at five metres a second", () => {
  assert.equal(LIFT_SPEED, 5);
  const w = base.windows.lift;
  const mid = simModel({ ...DEFAULTS, phase: "lift" }, "full", (w.to - w.from) / 2);
  assert.equal(mid.ridePhase, "lift");
  assert.ok(Math.abs(mid.speed - 5) < 0.05 && mid.velocity > 0, `hoist speed ${mid.velocity}`);
  assert.ok(Math.abs(mid.gFelt - 1) < 0.01, "a steady climb feels like standing still");
  // The catch car carries the gondola: they are at the same height all the way up.
  assert.equal(mid.catchHeight, mid.height);
  assert.equal(mid.latchOpen, 0);
});

test("narration: the gondola hangs for two and a half seconds, then the latch lets go", () => {
  assert.equal(HOLD_TOP, 2.5);
  assert.ok(Math.abs(base.stats.holdSeconds - 2.5) < 0.01, `hold ${base.stats.holdSeconds} s`);
  const w = base.windows.release;
  const m = base.run.marks;
  const hanging = simModel({ ...DEFAULTS, phase: "release" }, "full", m.release - 1 - w.from);
  assert.equal(hanging.ridePhase, "hold");
  assert.equal(hanging.height, 60);
  assert.equal(hanging.latchOpen, 0);
  assert.equal(hanging.gFelt, 1);
  const falling = simModel({ ...DEFAULTS, phase: "release" }, "full", m.release + 1 - w.from);
  assert.equal(falling.ridePhase, "fall");
  assert.equal(falling.latchOpen, 1);
  assert.ok(falling.height < 56 && falling.catchHeight > 59.9, "the gondola falls away; the catch car stays at the top");
});

test("free fall is 0 g: seats and riders fall together", () => {
  const fall = samplesOf(base.run, "fall");
  assert.ok(fall.length > 100);
  assert.ok(fall.every((i) => base.run.g[i] === 0));
  const w = base.windows.fall;
  for (const t of [1.6, 2.2, 3, 4]) {
    const s = simModel({ ...DEFAULTS, phase: "fall" }, "full", t);
    assert.equal(s.ridePhase, "fall", `t=${t}`);
    assert.equal(s.gFelt, 0);
    assert.equal(s.weightless, 1);
    assert.equal(s.brakeLevel, 0);
  }
  // The step freezes on the last frame before the fins: top speed, still weightless.
  const frozen = simModel({ ...DEFAULTS, phase: "fall" }, "full", w.to - w.from + 0.4);
  assert.equal(frozen.gFelt, 0);
  assert.ok(Math.abs(frozen.speedKmh - base.stats.entrySpeedKmh) < 1.5, `freeze frame ${frozen.speedKmh} km/h`);
});

test("narration: thirty-four metres of free fall gives ninety-three km/h, exactly √(2gh)", () => {
  assert.equal(base.stats.fallHeight, 34);
  assert.ok(Math.abs(base.stats.entrySpeedKmh - 93) < 0.5, `entry ${base.stats.entrySpeedKmh} km/h`);
  assert.ok(Math.abs(base.stats.entrySpeed - Math.sqrt(2 * G0 * 34)) < 0.02);
  assert.ok(Math.abs(base.stats.entrySpeed - freeFallSpeed(34)) < 0.02);
  assert.ok(Math.abs(base.stats.freeFallSeconds - freeFallTime(34)) < 0.01);
  assert.ok(Math.abs(base.stats.idealEntrySpeedKmh - freeFallSpeed(34) * 3.6) < 1e-9);
});

test("narration + label: drag grows with speed, is strongest on arrival (about 3.7 g with a full gondola) and fades", () => {
  assert.ok(base.stats.peakG > 3.6 && base.stats.peakG < 3.8, `peak ${base.stats.peakG} g`);
  assert.equal(base.stats.riders, SEATS);
  assert.equal(base.stats.peakG.toFixed(1), "3.7"); // what the caption and the telemetry print
  assert.ok(Math.abs(base.stats.peakG - (base.stats.k * base.stats.entrySpeed) / G0) < 0.01);

  const b = samplesOf(base.run, "brake");
  // The peak is the very first sample inside the fins …
  assert.equal(Math.max(...base.run.g), base.run.g[b[0]]);
  assert.ok(base.run.g[b[0]] > base.stats.peakG - 0.15);
  // … the force only ever falls from there …
  for (let j = 1; j < b.length; j++) assert.ok(base.run.g[b[j]] < base.run.g[b[j - 1]]);
  // … and it stays proportional to speed: felt g = k·v / g.
  for (const i of b) {
    assert.ok(Math.abs(base.run.g[i] - (base.stats.k * Math.abs(base.run.v[i])) / G0) < 0.02, `sample ${i}`);
  }
  // The glow level follows the force: brightest on the first fin, dimmer on the last.
  const w = base.windows.brake;
  const m = base.run.marks;
  const early = simModel({ ...DEFAULTS, phase: "brake" }, "full", (m.brakeEntry + 0.1 - w.from) / w.rate);
  const late = simModel({ ...DEFAULTS, phase: "brake" }, "full", (m.cushion - 0.1 - w.from) / w.rate);
  assert.equal(early.ridePhase, "brake");
  assert.equal(late.ridePhase, "brake");
  assert.ok(early.brakeLevel > 0.75 && early.brakeLevel <= 1, `early glow ${early.brakeLevel}`);
  assert.ok(late.brakeLevel > 0.2 && late.brakeLevel < early.brakeLevel / 2, `late glow ${late.brakeLevel}`);
  assert.ok(early.brakeG > 3 && late.brakeG < 1.5);
});

test("narration: magnets alone can never stop the car — with a full gondola they only balance gravity at about 25 km/h", () => {
  assert.ok(Math.abs(base.stats.terminalSpeedKmh - 25.2) < 0.6, `terminal ${base.stats.terminalSpeedKmh} km/h`);
  assert.equal(Math.round(base.stats.terminalSpeedKmh), 25);
  assert.ok(Math.abs(base.stats.terminalSpeed - terminalSpeed(base.stats.k)) < 1e-9);
  assert.ok(Math.abs(base.stats.terminalSpeed - G0 / base.stats.k) < 1e-9);
  // At the terminal speed the drag equals the weight: felt g is exactly 1.
  assert.ok(Math.abs((base.stats.k * base.stats.terminalSpeed) / G0 - 1) < 1e-9);
  // The car is still moving faster than that when the fins end, in every preset and slider corner.
  for (const d of [base, light, design(release.max, brake.max, SEATS), design(release.min, brake.max, 4)]) {
    const slowest = Math.min(...samplesOf(d.run, "brake").map((i) => Math.abs(d.run.v[i])));
    assert.ok(slowest > d.stats.terminalSpeed, `${d.key}: ${slowest} vs ${d.stats.terminalSpeed}`);
    assert.ok(d.stats.bufferSpeed > d.stats.terminalSpeed);
  }
  assert.ok(base.stats.bufferSpeedKmh > 30 && base.stats.bufferSpeedKmh < 38, `handover ${base.stats.bufferSpeedKmh} km/h`);
});

test("narration + label: buffers absorb the last 4.5 metres", () => {
  assert.equal(CATCH_HEIGHT, 4.5);
  assert.equal(base.stats.bufferStroke, 4.5);
  const settle = samplesOf(base.run, "settle");
  assert.ok(settle.length > 10);
  assert.ok(base.run.h[settle[0]] <= 4.5 && base.run.h[settle[0]] > 4.1, `handover at ${base.run.h[settle[0]]} m`);
  assert.ok(base.stats.bufferG > 1.5 && base.stats.bufferG < 2.6, `buffer g ${base.stats.bufferG}`);
  // The buffer rods stand 4.5 m proud until the gondola lands on them, then follow it down.
  assert.equal(simModel({ ...DEFAULTS, phase: "fall" }, "full", 3).bufferHeight, 4.5);
  const w = base.windows.catch;
  const parked = simModel({ ...DEFAULTS, phase: "catch" }, "full", (w.to - w.from) / w.rate + w.hold / 2);
  assert.equal(parked.height, 0);
  assert.equal(parked.bufferHeight, 0);
  assert.equal(parked.gFelt, 1);
});

test("a nearly empty gondola: same fall, same magnets, harder stop", () => {
  const full = loadFor(SEATS);
  const few = loadFor(4);
  assert.ok(Math.abs(full.k - 1.4) < 1e-9);
  // The gondola is most of the moving mass, so the load changes k by about a tenth, not a quarter.
  assert.ok(few.k / full.k > 1.08 && few.k / full.k < 1.16, `k ratio ${few.k / full.k}`);
  assert.ok(few.massKg < full.massKg && few.k > full.k);
  assert.ok(Math.abs(few.k * few.massKg - BRAKE_C) < 1e-6 && Math.abs(full.k * full.massKg - BRAKE_C) < 1e-6);
  // Mass does not change the fall …
  assert.equal(light.stats.freeFallSeconds, base.stats.freeFallSeconds);
  assert.equal(light.stats.entrySpeed, base.stats.entrySpeed);
  // … or the force the magnets make at a given speed …
  assert.equal(light.stats.peakBrakeKN, base.stats.peakBrakeKN);
  // … but the lighter car is slowed harder and creeps slower.
  assert.ok(light.stats.peakG > base.stats.peakG + 0.3, `light ${light.stats.peakG} g vs full ${base.stats.peakG} g`);
  assert.ok(light.stats.peakG < 5, "even nearly empty, the stop stays under 5 g");
  assert.ok(light.stats.terminalSpeed < base.stats.terminalSpeed);
  // The preset changes what the page shows.
  const a = simModel({ ...DEFAULTS, ...VARIANTS[0].defaults }, VARIANTS[0].name, 0);
  const b = simModel({ ...DEFAULTS, ...VARIANTS[1].defaults }, VARIANTS[1].name, 0);
  assert.notEqual(a.peakG.toFixed(1), b.peakG.toFixed(1));
  assert.equal(b.riders, 4);
});

test("every number the storyboard quotes live is one the model returns, at every preset and slider extreme", () => {
  const quoted = new Set(page.steps.flatMap((step) => stepTexts(step).flatMap((t) => liveKeys(t.text))));
  assert.ok(quoted.size >= 7, `only ${[...quoted]} are live`);
  for (const v of VARIANTS) {
    for (const h of [release.min, DEFAULTS.releaseHeight, release.max]) {
      for (const b of [brake.min, DEFAULTS.brakeHeight, brake.max]) {
        const sim = simModel({ ...DEFAULTS, ...v.defaults, releaseHeight: h, brakeHeight: b }, v.name, 0);
        for (const step of page.steps) assert.deepEqual(unfilledKeys(step, sim), [], `${v.label}, release ${h} m, brakes ${b} m`);
      }
    }
  }
});

test("the challenge starts unsolved and only a taller tower solves it", () => {
  for (const v of VARIANTS) {
    assert.equal(tryOut.check(simModel({ ...DEFAULTS, ...v.defaults }, v.name, 0)), false, `${v.label} solves it on arrival`);
    // It must not flicker while the ride plays.
    for (const t of [0.5, 2, 4.4, 9]) assert.equal(tryOut.check(simModel({ ...DEFAULTS, ...v.defaults, phase: "drop" }, v.name, t)), false);
  }
  const solved = [];
  for (let h = release.min; h <= release.max; h += release.step) {
    if (tryOut.check(simModel({ ...DEFAULTS, releaseHeight: h }, "full", 0))) solved.push(h);
  }
  assert.ok(solved.length > 0 && solved[0] > DEFAULTS.releaseHeight, `solved at ${solved}`);
  assert.equal(solved[0], 71);
  assert.equal(solved[solved.length - 1], release.max);
  // The brake-zone slider alone cannot do it: the prompt's instruction is the way through.
  for (let b = brake.min; b <= brake.max; b += brake.step) {
    assert.equal(tryOut.check(simModel({ ...DEFAULTS, brakeHeight: b }, "full", 0)), false, `brake zone ${b} m`);
  }
});

test("success text: three seconds needs forty-four metres, and the faster arrival brakes harder", () => {
  const need = (G0 * 3 * 3) / 2;
  assert.equal(Math.round(need), 44);
  assert.ok(Math.abs(freeFallTime(need) - 3) < 1e-9);
  const tall = simModel({ ...DEFAULTS, releaseHeight: 71 }, "full", 0);
  assert.ok(tall.fallHeight >= need && tall.fallHeight - need < 1);
  assert.ok(tall.freeFallSeconds >= 3 && tall.freeFallSeconds < 3.06);
  assert.ok(tall.entrySpeed > base.stats.entrySpeed + 3);
  assert.ok(tall.peakG > base.stats.peakG + 0.4, `tall ${tall.peakG} g`);
  // Fall time grows with the square root of height: doubling the fall is not double the time.
  assert.ok(Math.abs(freeFallTime(68) / freeFallTime(34) - Math.SQRT2) < 1e-9);
});

test("every phase window loops inside the cycle and the state stays finite", () => {
  const keys = ["rideT", "height", "velocity", "speed", "speedKmh", "gFelt", "brakeLevel", "brakeG", "catchHeight", "latchOpen", "bufferHeight", "weightless"];
  for (const v of VARIANTS) {
    const d = design(DEFAULTS.releaseHeight, DEFAULTS.brakeHeight, v.defaults.riders);
    for (const phase of Object.keys(d.windows)) {
      for (const t of [0, 0.016, 1.3, 7.7, 31, 250, 86400]) {
        const s = simModel({ ...DEFAULTS, ...v.defaults, phase }, v.name, t);
        for (const k of keys) assert.ok(Number.isFinite(s[k]), `${phase} t=${t}: ${k} = ${s[k]}`);
        assert.ok(s.rideT >= d.windows[phase].from - 1e-6 && s.rideT <= d.windows[phase].to + 1e-6, `${phase} t=${t}`);
        assert.ok(s.height >= 0 && s.height <= DEFAULTS.releaseHeight + 1e-9);
        assert.ok(s.catchHeight >= 0 && s.catchHeight <= DEFAULTS.releaseHeight + 1e-9);
        assert.ok(s.brakeLevel >= 0 && s.brakeLevel <= 1 && s.latchOpen >= 0 && s.latchOpen <= 1);
        assert.equal(typeof s.phaseLabel, "string");
      }
    }
  }
  // Unknown phases and junk inputs fall back instead of breaking.
  const odd = simModel({ releaseHeight: "tall", brakeHeight: null, riders: 9999, phase: "nope" }, "full", Number.NaN);
  assert.equal(odd.phase, "ride");
  assert.ok(Number.isFinite(odd.height) && Number.isFinite(odd.gFelt));
});

test("the catch car comes back down and re-latches before the cycle repeats", () => {
  const w = base.windows.cycle;
  const end = simModel({ ...DEFAULTS, phase: "cycle" }, "full", w.to - w.from);
  assert.equal(end.height, 0);
  assert.equal(end.catchHeight, 0);
  assert.equal(end.latchOpen, 0);
  const start = simModel({ ...DEFAULTS, phase: "cycle" }, "full", 0);
  assert.equal(start.catchHeight, 0);
  assert.equal(start.latchOpen, 0);
  // It never overtakes the gondola on the way down.
  for (let t = base.run.marks.release; t < w.to; t += 0.25) {
    const s = simModel({ ...DEFAULTS, phase: "cycle" }, "full", t);
    assert.ok(s.catchHeight >= s.height - 1e-9, `t=${t}: catch car ${s.catchHeight} m, gondola ${s.height} m`);
  }
});

test("chart: 'The stop, at half speed' really plays the two braking steps at half speed", () => {
  assert.equal(SLOW_MOTION, 0.5);
  for (const phase of ["brake", "catch"]) {
    assert.equal(base.windows[phase].rate, 0.5);
    const a = simModel({ ...DEFAULTS, phase }, "full", 0.4);
    const b = simModel({ ...DEFAULTS, phase }, "full", 1.4);
    assert.ok(Math.abs(b.rideT - a.rideT - 0.5) < 1e-9);
    assert.equal(a.playRate, 0.5);
    assert.equal(a.trace.title, "The stop, at half speed");
  }
  assert.equal(simModel({ ...DEFAULTS, phase: "fall" }, "full", 1).playRate, 1);
});

test("the trace charts carry one finite sample per x for every series", () => {
  const titles = new Set();
  for (const phase of ["ride", "lift", "release", "fall", "brake", "catch", "drop", "cycle"]) {
    const s = simModel({ ...DEFAULTS, phase }, "full", 1.1);
    titles.add(s.trace.title);
    assert.ok(s.trace.x.length > 100 && s.trace.series.length === 3);
    for (let i = 1; i < s.trace.x.length; i++) assert.ok(s.trace.x[i] > s.trace.x[i - 1], `${phase}: x not ascending at ${i}`);
    for (const series of s.trace.series) {
      assert.equal(series.values.length, s.trace.x.length);
      assert.ok(series.values.every(Number.isFinite), series.id);
    }
    assert.ok(s.trace.cursor >= s.trace.x[0] && s.trace.cursor <= s.trace.x[s.trace.x.length - 1]);
    // The same arrays come back every frame; only the cursor moves.
    const again = simModel({ ...DEFAULTS, phase }, "full", 1.6);
    assert.equal(again.trace.x, s.trace.x);
    assert.equal(again.trace.series[2].values, s.trace.series[2].values);
    assert.notEqual(again.trace.cursor, s.trace.cursor);
    // The felt-g curve shows the real peak, and the 0 g and 1 g reference lines.
    const g = s.trace.series.find((x) => x.id === "g");
    assert.ok(Math.max(...g.values) > base.stats.peakG - 0.15);
    assert.equal(Math.min(...g.values), 0);
    assert.deepEqual(g.refs.map((r) => r.value).sort(), [0, 1]);
  }
  assert.equal(titles.size, 3);
});

test("telemetry and the challenge check survive toString() and read only from sim", () => {
  const revive = (fn) => new Function(`return (${fn.toString()});`)();
  for (const v of VARIANTS) {
    for (const phase of ["ride", "fall", "brake"]) {
      const sim = simModel({ ...DEFAULTS, ...v.defaults, phase }, v.name, 2.2);
      for (const t of page.telemetry) {
        const text = revive(t.format)(sim);
        assert.ok(typeof text === "string" && text.length > 2 && !/NaN|undefined|Infinity/.test(text), `${t.id}: "${text}"`);
        assert.equal(text, t.format(sim));
      }
      assert.equal(revive(tryOut.check)(sim), tryOut.check(sim));
    }
  }
});

test("storyboard: spoken-length narration, short labels, nothing focused or labelled that is hidden", () => {
  const owned = new Set(VARIANTS.flatMap((v) => Object.keys(v.defaults)));
  const phases = new Set(Object.keys(base.windows));
  const tabs = new Set();
  assert.ok(page.steps.length >= 6 && page.steps.length <= 7);
  for (const [k, s] of page.steps.entries()) {
    const at = `step ${k} (${s.tab})`;
    assert.ok(s.tab.length <= 16 && !tabs.has(s.tab), at);
    tabs.add(s.tab);
    assert.ok(shownLength(s.narration) >= 60 && shownLength(s.narration) <= 340, `${at}: narration is ${shownLength(s.narration)} chars`);
    assert.ok(!/[()]/.test(s.narration), `${at}: narration is spoken, no parentheses`);
    assert.ok((s.callouts ?? []).length <= 2, at);
    for (const c of s.callouts ?? []) {
      assert.ok(shownLength(c.label) <= 36, `${at}: "${c.label}"`);
      assert.ok(s.reveal.includes(c.target), `${at}: label on hidden part ${c.target}`);
    }
    for (const id of s.focus ?? []) assert.ok(s.reveal.includes(id), `${at}: focus on hidden part ${id}`);
    for (const key of Object.keys(s.sim)) assert.ok(!owned.has(key), `${at}: step.sim sets preset-owned "${key}"`);
    assert.ok(phases.has(s.sim.phase), `${at}: unknown phase ${s.sim.phase}`);
    // Every step starts from the default tower so the sliders show real values.
    for (const c of CONTROLS) assert.equal(s.sim[c.id], DEFAULTS[c.id], `${at}: ${c.id}`);
  }
  assert.equal(page.steps.filter((s) => s.tryOut).length, 1);
  assert.ok(page.steps[page.steps.length - 1].tryOut, "the last step hands over the controls");
  assert.ok(page.telemetry.length <= 4);
});
