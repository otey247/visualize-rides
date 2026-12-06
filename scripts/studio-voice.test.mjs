import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, describe, it } from "node:test";
import { studioPage } from "../src/studio/director.mjs";
import { estimateSeconds, liveSignatures, narrationByVariant, normalizeDisplayText, normalizeSpokenText } from "./studio-voice.mjs";

const SCRIPT = resolve(import.meta.dirname, "studio-voice.mjs");
const TMP = mkdtempSync(join(tmpdir(), "ride-voice-test-"));
after(() => rmSync(TMP, { recursive: true, force: true }));

describe("normalizeSpokenText", () => {
  const cases = [
    ["reaching 86 km/h at the bottom", "reaching 86 kilometres per hour at the bottom"],
    ["at 1 km/h", "at 1 kilometre per hour"],
    ["falls at 24.5 m/s", "falls at 24.5 metres per second"],
    ["slows at 9.8 m/s²", "slows at 9.8 metres per second squared"],
    ["a 30 m drop", "a 30 metre drop"],
    ["the tower is 60 m tall", "the tower is 60 metres tall"],
    ["riders feel 3.1 g", "riders feel 3.1 gee"],
    ["down to 0 g at the crest", "down to 0 gee at the crest"],
    ["about −0.4 g", "about minus 0.4 gee"],
    ["zero g for two seconds", "zero gee for two seconds"],
    ["the g-forces stay low", "the gee forces stay low"],
    ["banked 58°", "banked 58 degrees"],
    ["losing 1.2% of its weight", "losing 1.2 percent of its weight"],
    ["spinning at 11 rpm", "spinning at 11 turns per minute"],
    ["in 2.3 s", "in 2.3 seconds"],
    ["v² over r", "v squared over r"],
    ["≈ 6 g heavier", "about 6 gee heavier"],
    ["height → speed", "height to speed"],
    ["a [LSM|L S M] launch", "a L S M launch"],
  ];
  for (const [input, expected] of cases) {
    it(`${input} → ${expected}`, () => assert.equal(normalizeSpokenText(input), expected));
  }
  it("leaves plain prose alone", () => {
    const s = "A chain hauls it up the first hill, and gravity does the rest.";
    assert.equal(normalizeSpokenText(s), s);
  });
});

describe("display text and timing", () => {
  it("shows the first half of a [shown|spoken] pair", () => {
    assert.equal(normalizeDisplayText("a [LSM|L S M]   launch"), "a LSM launch");
  });
  it("estimates a duration that grows with the text and stays bounded", () => {
    assert.equal(estimateSeconds(""), 4);
    assert.ok(estimateSeconds("word ".repeat(30)) > estimateSeconds("word ".repeat(10)));
    assert.equal(estimateSeconds("word ".repeat(500)), 30);
  });
});

describe("narrationByVariant", () => {
  const steps = [{ narration: "one" }, { narration: "two" }];
  it("fans the storyboard out per preset", () => {
    const out = narrationByVariant({ steps, variants: [{ name: "warm" }, { name: "cold" }] });
    assert.deepEqual(out, { warm: ["one", "two"], cold: ["one", "two"] });
  });
  it("uses a single default track when there are no presets", () => {
    assert.deepEqual(narrationByVariant({ steps }), { default: ["one", "two"] });
  });
  it("rejects a config with no steps", () => {
    assert.throws(() => narrationByVariant({}), /no steps/);
  });
  it("fills live numbers from the model, per preset, at each step's own settings", () => {
    const config = {
      variants: [{ name: "warm", defaults: { rolling: 1 } }, { name: "cold", defaults: { rolling: 2 } }],
      steps: [{ narration: "Top speed {top} km/h from {lift} m.", sim: { lift: 32 } }, { narration: "No numbers." }],
    };
    const simModel = (params, variant) => ({ top: 90 - params.rolling * 2, lift: params.lift ?? 0, variant });
    assert.deepEqual(narrationByVariant(config, simModel), {
      warm: ["Top speed 88 km/h from 32 m.", "No numbers."],
      cold: ["Top speed 86 km/h from 32 m.", "No numbers."],
    });
  });
  it("refuses to record a caption it cannot fill", () => {
    const config = { steps: [{ narration: "Top speed {top} km/h." }] };
    assert.throws(() => narrationByVariant(config), /no model was found/);
    assert.throws(() => narrationByVariant(config, () => ({})), /does not return every number/);
  });
});

describe("CLI", () => {
  it("--dry-run prints the spoken script and writes nothing", () => {
    const narration = "The train falls 30 m and reaches 86 km/h at the bottom, where the curve presses riders down at 3 g.";
    const html = join(TMP, "demo.html");
    writeFileSync(html, studioPage({ title: "Demo", steps: [{ tab: "Drop", title: "Drop", narration }], modelSrc: "", engineBundle: "" }));
    const out = execFileSync(process.execPath, [SCRIPT, html, "--dry-run"], { encoding: "utf8" });
    assert.match(out, /falls 30 metres and reaches 86 kilometres per hour/);
    assert.match(out, /at 3 gee/);
    assert.match(out, /Nothing written/);
  });
  it("fails clearly when the page does not exist", () => {
    assert.throws(() => execFileSync(process.execPath, [SCRIPT, join(TMP, "missing.html"), "--dry-run"], { encoding: "utf8", stdio: "pipe" }), /page not found/);
  });
});

describe("liveSignatures", () => {
  const config = {
    variants: [
      { name: "warm", defaults: { rolling: 1 } },
      { name: "cold", defaults: { rolling: 2 } },
    ],
    steps: [
      { narration: "A train with no engine at all, hauled once and then left to gravity for the whole lap.", sim: {} },
      { narration: "It reaches {topKmh} kilometres an hour at {peakG:1} g in the pull-out.", sim: { liftHeight: 31 } },
    ],
  };
  const simModel = (params) => ({ topKmh: 88 - params.rolling * 2, peakG: 3.2 - params.rolling * 0.1 });

  it("records, per preset, the numbers each clip was read with", () => {
    assert.deepEqual(liveSignatures(config, simModel), { warm: ["", "86|3.1"], cold: ["", "84|3.0"] });
  });
  it("has nothing to record without a model", () => {
    assert.deepEqual(liveSignatures(config, null), { warm: ["", ""], cold: ["", ""] });
  });
});
