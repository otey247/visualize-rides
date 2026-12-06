import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import * as engine from "./engine/index.mjs";
import * as sim from "../sim/index.mjs";
import { FAMILIES, routeRide, slugFromPrompt } from "./router.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

const CASES = [
  ["How does a roller coaster work?", "coaster"],
  ["why do you float over the hills on a wooden coaster", "coaster"],
  ["explain the clicking sound on the lift hill", "coaster"],
  ["how do magnetic brakes stop a coaster train", "coaster"],
  ["what are block zones on a roller coaster", "coaster"],
  ["what do the up-stop wheels do", "coaster"],
  ["how does an LSM launch work", "launch"],
  ["Why are roller coaster loops teardrop shaped?", "launch"],
  ["how does a launched coaster reach 100 km/h in three seconds", "launch"],
  ["how do riders stay in their seats upside down", "launch"],
  ["hydraulic launch coaster", "launch"],
  ["How does a drop tower work?", "tower"],
  ["what stops a free fall ride", "tower"],
  ["space shot tower", "tower"],
  ["how does a pirate ship ride swing so high", "pendulum"],
  ["giant pendulum ride physics", "pendulum"],
  ["why don't you fall out of a looping ship", "pendulum"],
  ["why do the swings fly outward on a chair swing ride", "spinner"],
  ["how does a wave swinger work", "spinner"],
  ["how do you stick to the wall in a rotor", "spinner"],
  ["carousel horses going up and down", "spinner"],
  ["teacups ride", "spinner"],
  ["how does a Ferris wheel keep the cabins level", "wheel"],
  ["observation wheel drive", "wheel"],
  ["how does a log flume work", "water"],
  ["river rapids ride", "water"],
];

describe("routeRide", () => {
  for (const [prompt, family] of CASES) {
    it(`"${prompt}" → ${family}`, () => {
      const r = routeRide(prompt);
      assert.equal(r.family, family, JSON.stringify(r.scores));
      assert.equal(r.supported, true);
      assert.equal(r.example, FAMILIES[family].example);
      assert.ok(r.matched.length > 0);
    });
  }

  it("is deterministic and case-insensitive", () => {
    const a = routeRide("How Does A DROP TOWER Work");
    const b = routeRide("how does a drop tower work");
    assert.deepEqual(a, b);
    assert.equal(a.confidence, "high");
  });

  it("refuses topics that are not rides", () => {
    for (const prompt of ["how does a jet engine work", "explain raft consensus", "binary search", ""]) {
      const r = routeRide(prompt);
      assert.equal(r.family, null, prompt);
      assert.equal(r.supported, false);
      assert.match(r.note, /Not a ride topic/);
    }
  });

  it("asks which ride when the prompt only says 'ride'", () => {
    const r = routeRide("explain my favourite theme park ride");
    assert.equal(r.family, null);
    assert.match(r.note, /names no ride type/);
  });

  it("is honest about rides the physics kit cannot model", () => {
    for (const prompt of ["how does a trackless dark ride navigate", "how do bumper cars get power", "motion simulator ride", "how do animatronics move"]) {
      const r = routeRide(prompt);
      assert.equal(r.family, "out-of-kit", prompt);
      assert.equal(r.supported, false);
      assert.equal(r.example, null);
    }
  });

  it("reports low confidence when two families tie", () => {
    const r = routeRide("carousel or pendulum");
    assert.notEqual(r.confidence, "high");
    assert.ok(r.runnerUp);
  });
});

describe("FAMILIES", () => {
  it("only name helpers that exist", () => {
    for (const kit of Object.values(FAMILIES)) {
      for (const name of kit.sim) assert.equal(typeof sim[name], "function", `${kit.id}: sim.${name}`);
      for (const name of kit.primitives) assert.equal(typeof engine[name], "function", `${kit.id}: engine.${name}`);
    }
  });

  it("point at examples that ship", () => {
    for (const kit of Object.values(FAMILIES)) {
      for (const file of ["model.mjs", "model.test.mjs", "scene.mjs", "build.mjs"]) {
        assert.ok(existsSync(join(ROOT, "examples", kit.example, file)), `${kit.id}: examples/${kit.example}/${file}`);
      }
    }
  });
});

describe("slugFromPrompt", () => {
  it("drops filler words", () => {
    assert.equal(slugFromPrompt("How does a Drop Tower work?"), "drop-tower");
    assert.equal(slugFromPrompt("Why are coaster loops teardrop shaped?"), "coaster-loops-teardrop-shaped");
    assert.equal(slugFromPrompt("???"), "ride");
  });
});
