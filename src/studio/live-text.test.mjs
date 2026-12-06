import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fillLive, hasLive, liveKeys, liveSignature, shownLength, stepTexts, unfilledKeys } from "./live-text.mjs";

const sim = { topSpeedKmh: 86.4, hillMinG: 0.21, dip: -0.34, tiny: -0.04, riders: 24, name: "warm", ok: true, bad: NaN };

describe("fillLive", () => {
  it("rounds to a whole number by default and to N decimals on request", () => {
    assert.equal(fillLive("about {topSpeedKmh} km/h", sim), "about 86 km/h");
    assert.equal(fillLive("Lightest moment: {hillMinG:1} g", sim), "Lightest moment: 0.2 g");
    assert.equal(fillLive("{topSpeedKmh:2}", sim), "86.40");
    assert.equal(fillLive("{riders} riders, {riders} seats", sim), "24 riders, 24 seats");
  });
  it("writes a real minus sign, says it aloud for speech, and never shows minus zero", () => {
    assert.equal(fillLive("{dip:1} g", sim), "−0.3 g");
    assert.equal(fillLive("{dip:1} g", sim, true), "minus 0.3 g");
    assert.equal(fillLive("{tiny:1} g", sim), "0.0 g");
    assert.equal(fillLive("{tiny}", sim, true), "0");
  });
  it("marks what the model cannot fill instead of printing NaN or undefined", () => {
    assert.equal(fillLive("{missing} and {bad} and {name} and {ok}", sim), "? and ? and ? and ?");
    assert.equal(fillLive("{topSpeedKmh}", null), "?");
  });
  it("leaves ordinary text and other braces alone", () => {
    assert.equal(fillLive("No numbers here.", sim), "No numbers here.");
    assert.equal(fillLive("{ not a field }, {}, {9lives}", sim), "{ not a field }, {}, {9lives}");
    assert.equal(fillLive(undefined, sim), "");
  });
  it("is self-contained, because the Director serializes it into the page", () => {
    const rebuilt = new Function(`return (${fillLive.toString()})`)();
    assert.equal(rebuilt("{dip:1} g at {topSpeedKmh} km/h", sim), "−0.3 g at 86 km/h");
  });
});

describe("helpers", () => {
  it("lists the fields a text quotes", () => {
    assert.deepEqual(liveKeys("{a} then {b:1} then {a}"), ["a", "b", "a"]);
    assert.equal(hasLive("plain"), false);
    assert.equal(hasLive("{x:2}"), true);
  });
  it("measures text as it will be shown", () => {
    assert.equal(shownLength("{topSpeedKmh:0} km/h"), "0000 km/h".length);
    assert.equal(shownLength("plain"), 5);
  });
  it("finds placeholders the model cannot fill, anywhere in a step", () => {
    const step = {
      narration: "Top speed {topSpeedKmh}, lightest {hillMinG:1}.",
      callouts: [{ target: "a", label: "{nope} m drop" }, { target: "b", label: "plain" }],
      tryOut: { prompt: "Reach {riders}", successText: "Done at {bad:1} g" },
    };
    assert.equal(stepTexts(step).length, 5);
    assert.deepEqual(unfilledKeys(step, sim).map((u) => u.key), ["nope", "bad"]);
    assert.deepEqual(unfilledKeys({ narration: "{topSpeedKmh}" }, sim), []);
    assert.equal(unfilledKeys({ narration: "{topSpeedKmh}" }, null).length, 1);
  });
});

describe("liveSignature", () => {
  it("is the quoted numbers as shown, and changes exactly when one of them would read differently", () => {
    const text = "It falls {drop} metres and reaches {topKmh} km/h at {peakG:1} g.";
    assert.equal(liveSignature(text, { drop: 31, topKmh: 86.3, peakG: 3.13 }), "31|86|3.1");
    assert.equal(liveSignature(text, { drop: 31, topKmh: 86.4, peakG: 3.14 }), "31|86|3.1", "same words on screen");
    assert.notEqual(liveSignature(text, { drop: 37, topKmh: 94, peakG: 3.6 }), "31|86|3.1");
    assert.equal(liveSignature("No numbers here.", {}), "");
  });
});
