// Tests for the parts of the Chrome gate that need no browser.
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";
import {
  LIMITS,
  SHOT_NAMES,
  auditStoryboard,
  boxesOverlap,
  checkCalloutChromeOverlap,
  computeVariantKeys,
  defaultShotsDir,
  findNonFinite,
  isBadValue,
  pageFingerprint,
  parseStudioConfigFromHtml,
  sha256,
} from "./check-studio.mjs";
import { studioPage } from "../src/studio/director.mjs";

const narration = "The chain hauls the train up at walking pace, and every metre it climbs is energy stored for later.";

function goodConfig() {
  const step = (tab, extra = {}) => ({ tab, title: `About ${tab}`, narration, focus: [], reveal: ["base", "train"], camera: { preset: "hero" }, ...extra });
  return {
    title: "How a Ride Works",
    variants: [
      { name: "warm", label: "Warm", defaults: { rolling: 1.2, liftHeight: 32 } },
      { name: "cold", label: "Cold", defaults: { rolling: 2.4, liftHeight: 32 } },
    ],
    controls: [{ id: "liftHeight", label: "Lift height", min: 24, max: 44, step: 1, unit: " m" }],
    telemetry: [{ id: "speed", label: "Speed" }],
    steps: [
      step("The ride"),
      step("Lift", { focus: ["train"], callouts: [{ target: "train", label: "Six cars, two rows each" }] }),
      step("Drop", { sim: { phase: "drop" } }),
      step("Tune it", { tryOut: { prompt: "Raise the lift until the hill is weightless.", successText: "Weightless." } }),
    ],
  };
}
const scene = { registeredIds: ["base", "train"], cameraPresets: ["hero", "side", "top"] };

describe("isBadValue", () => {
  it("flags blanks and broken numbers", () => {
    for (const v of ["", "   ", "NaN km/h", "undefined", "null", "Infinity m", "-Infinity", "[object Object]", "?", "??"]) {
      assert.equal(isBadValue(v), true, JSON.stringify(v));
    }
    assert.equal(isBadValue(null), true);
  });
  it("passes real readouts", () => {
    for (const v of ["86 km/h", "0.0 g", "−0.4 g", "3 s", "Nullarbor loop"]) assert.equal(isBadValue(v), false, v);
  });
});

describe("geometry helpers", () => {
  it("boxesOverlap", () => {
    const a = { x: 0, y: 0, w: 10, h: 10 };
    assert.equal(boxesOverlap(a, { x: 5, y: 5, w: 10, h: 10 }), true);
    assert.equal(boxesOverlap(a, { x: 10, y: 0, w: 5, h: 5 }), false);
    assert.equal(boxesOverlap(a, { x: 12, y: 0, w: 5, h: 5 }, 4), true);
  });
  it("checkCalloutChromeOverlap names the collision and ignores grazes", () => {
    const chrome = [{ name: "the dock", x: 0, y: 600, w: 1280, h: 80 }];
    const hits = checkCalloutChromeOverlap([{ label: "Brake fins", x: 100, y: 590, w: 120, h: 30 }], chrome);
    assert.equal(hits.length, 1);
    assert.match(hits[0], /"Brake fins" overlaps the dock by 120×20 px/);
    assert.deepEqual(checkCalloutChromeOverlap([{ label: "ok", x: 100, y: 571, w: 120, h: 30 }], chrome), []);
    assert.deepEqual(checkCalloutChromeOverlap([{ label: "hidden", x: 0, y: 0, w: 0, h: 0 }], chrome), []);
  });
});

describe("computeVariantKeys", () => {
  it("returns only the keys that differ between presets", () => {
    assert.deepEqual(computeVariantKeys(goodConfig().variants), ["rolling"]);
    assert.deepEqual(computeVariantKeys([{ name: "only", defaults: { a: 1 } }]), []);
    assert.deepEqual(computeVariantKeys([{ name: "a", defaults: { shape: "x" } }, { name: "b", defaults: {} }]), ["shape"]);
  });
});

describe("findNonFinite", () => {
  it("finds broken numbers at any depth, including the strings the Director reports", () => {
    assert.deepEqual(findNonFinite({ a: 1, b: { c: NaN, d: [0, "Infinity", "-Infinity"] }, e: "NaN", f: "fine" }), ["sim.b.c", "sim.b.d[1]", "sim.b.d[2]", "sim.e"]);
    assert.deepEqual(findNonFinite({ a: 1, b: "86 km/h" }), []);
  });
});

describe("parseStudioConfigFromHtml", () => {
  it("round-trips a page built by studioPage()", () => {
    const html = studioPage({ title: "T", sceneId: "t", steps: goodConfig().steps, modelSrc: "", engineBundle: "" });
    const config = parseStudioConfigFromHtml(html);
    assert.equal(config.title, "T");
    assert.equal(config.steps.length, 4);
    assert.equal(config.draft, null);
  });
  it("returns null when there is no config", () => {
    assert.equal(parseStudioConfigFromHtml("<html></html>"), null);
    assert.equal(parseStudioConfigFromHtml(null), null);
    assert.equal(parseStudioConfigFromHtml("const STUDIO_CONFIG = {broken\n"), null);
  });
});

describe("pageFingerprint", () => {
  const build = (extra) => studioPage({ title: "T", sceneId: "t", steps: goodConfig().steps, modelSrc: "", engineBundle: "", ...extra });
  it("ignores embedded narration audio and nothing else", () => {
    const silent = build({});
    const voiced = build({ voice: { voice: "af_heart", variants: { default: [{ duration: 5, type: "audio/wav", audio: "AAAA", text: "x" }] } } });
    assert.notEqual(sha256(silent), sha256(voiced));
    assert.equal(pageFingerprint(silent), pageFingerprint(voiced));
    assert.equal(pageFingerprint(Buffer.from(silent)), pageFingerprint(silent));
    assert.notEqual(pageFingerprint(silent), pageFingerprint(build({ title: "Other" })));
    assert.notEqual(pageFingerprint(silent), pageFingerprint(build({ engineBundle: "/* changed scene */" })));
  });
  it("falls back to a plain hash for a file that is not a studio page", () => {
    assert.equal(pageFingerprint("<html></html>"), sha256("<html></html>"));
  });
});

describe("auditStoryboard", () => {
  it("accepts a well-formed storyboard", () => {
    const { failures, warnings } = auditStoryboard(goodConfig(), scene);
    assert.deepEqual(failures, []);
    assert.deepEqual(warnings, []);
  });

  const cases = [
    ["too few steps", (c) => (c.steps = c.steps.slice(1)), /needs at least 4|no step has a tryOut/],
    ["too many steps", (c) => (c.steps = Array.from({ length: 10 }, (_, i) => ({ ...c.steps[3], tab: `Tab ${i}` }))), /keep it to 9 or fewer/],
    ["no title", (c) => (c.title = " "), /page has no title/],
    ["draft marker", (c) => (c.draft = "forked from examples/lift-hill-coaster"), /still a draft/],
    ["long tab", (c) => (c.steps[0].tab = "A tab label that is far too long"), /longer than 16 characters/],
    ["duplicate tab", (c) => (c.steps[1].tab = c.steps[0].tab), /duplicate tab/],
    ["short narration", (c) => (c.steps[0].narration = "Too short."), /too short/],
    ["long narration", (c) => (c.steps[0].narration = "word ".repeat(80)), /keep it under 340/],
    ["broken number in narration", (c) => (c.steps[0].narration = `${narration} It peaks at NaN g.`), /broken value/],
    ["three callouts", (c) => (c.steps[1].callouts = [1, 2, 3].map((n) => ({ target: "train", label: `Label ${n}` }))), /label budget is 2/],
    ["long callout", (c) => (c.steps[1].callouts[0].label = "Anti-rollback dogs click over the rack rail"), /longer than 36 characters/],
    ["unknown callout target", (c) => (c.steps[1].callouts[0].target = "ghost"), /"ghost" is not a registered part/],
    ["unknown focus id", (c) => (c.steps[1].focus = ["ghost"]), /focus id "ghost" is not a registered part/],
    ["unknown reveal id", (c) => c.steps[0].reveal.push("ghost"), /reveal id "ghost"/],
    ["unknown accent id", (c) => (c.steps[0].accents = { ghost: "teal" }), /accent id "ghost"/],
    ["focus hidden by reveal", (c) => (c.steps[1].reveal = ["base"]), /hidden by this step's reveal list/],
    ["unknown camera preset", (c) => (c.steps[2].camera = { preset: "orbit" }), /camera preset "orbit" does not exist/],
    ["variant-key rule", (c) => (c.steps[2].sim = { rolling: 2 }), /which a variant owns/],
    ["no tryOut", (c) => delete c.steps[3].tryOut, /no step has a tryOut/],
    ["tryOut without prompt", (c) => (c.steps[3].tryOut.prompt = ""), /tryOut has no prompt/],
    ["tryOut with nothing to turn", (c) => ((c.controls = []), (c.variants = [])), /no sliders or presets/],
    ["bad slider range", (c) => (c.controls[0].max = 24), /max must be greater than min/],
    ["em dash in narration", (c) => (c.steps[0].narration = `${narration} Gravity does the rest \u2014 all of it.`), /step 0 narration: .* em dash or an emoji/],
    ["emoji in a callout", (c) => (c.steps[1].callouts[0].label = "Lift chain \u{1F3A2}"), /step 1 callout: .* em dash or an emoji/],
    ["em dash in a preset label", (c) => (c.variants[0].label = "Warm \u2014 dry"), /preset ".*": .* em dash or an emoji/],
  ];
  for (const [name, mutate, expected] of cases) {
    it(`rejects: ${name}`, () => {
      const config = goodConfig();
      mutate(config);
      const { failures } = auditStoryboard(config, scene);
      assert.ok(failures.some((f) => expected.test(f)), `expected ${expected} in:\n${failures.join("\n")}`);
    });
  }

  it("skips id checks when the scene has not reported its parts", () => {
    const config = goodConfig();
    config.steps[1].focus = ["anything"];
    config.steps[1].reveal = ["anything", "train"];
    assert.deepEqual(auditStoryboard(config).failures, []);
  });

  it("warns, not fails, on crowded telemetry and a missing success line", () => {
    const config = goodConfig();
    config.telemetry = [1, 2, 3, 4, 5].map((n) => ({ id: `t${n}`, label: `T${n}` }));
    config.steps[3].tryOut.successText = "";
    const { failures, warnings } = auditStoryboard(config, scene);
    assert.deepEqual(failures, []);
    assert.equal(warnings.length, 2);
  });
});

describe("constants and paths", () => {
  it("keeps the review contract stable", () => {
    assert.deepEqual(SHOT_NAMES, ["step0-light.png", "step0-dark.png", "mid-focus.png", "final-step.png"]);
    assert.equal(LIMITS.maxCallouts, 2);
    assert.equal(sha256(Buffer.from("ride")).length, 64);
  });
  it("defaultShotsDir follows the repo layout", () => {
    const root = resolve(import.meta.dirname, "..");
    assert.equal(defaultShotsDir(join(root, "dist", "drop-tower.html")), join(root, "shots", "drop-tower"));
    // a ride folder elsewhere keeps model.mjs beside dist/
    const example = join(root, "examples", "lift-hill-coaster");
    assert.equal(defaultShotsDir(join(example, "dist", "x.html")), join(example, "shots"));
  });
});
