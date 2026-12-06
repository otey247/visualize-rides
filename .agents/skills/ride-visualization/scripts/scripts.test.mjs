// Tests for this skill's helper scripts: node --test .agents/skills/ride-visualization/scripts/scripts.test.mjs
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { GATE_SHOTS, planSheet, sheetHtml } from "./contact-sheet.mjs";
import { LIMITS, buildReport, formatReport, loadRide, nonFinite, renderStep, stepParams, typedNumbers } from "./storyboard-report.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../../../..");
const SHIPPED = readdirSync(join(ROOT, "examples"), { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);

// A tiny ride: one slider (speed), one live number (double), solved when double reaches 10.
const control = { id: "speed", label: "Speed", min: 1, max: 8, step: 1, unit: " m/s" };
const model = (params) => ({ speed: params.speed, double: params.speed * 2 });
const narration = "The car rolls along at {speed} metres a second, and the readout shows {double}, which is its speed doubled.";
function ride(steps) {
  return { slug: "tiny", title: "Tiny", controls: [control], variants: [{ name: "a", label: "A", defaults: { speed: 2 } }], steps };
}
const challenge = { prompt: "Make the readout reach ten.", check: (sim) => sim.double >= 10, successText: "The readout says {double}." };

test("typedNumbers finds digits and number words and ignores live placeholders", () => {
  assert.deepEqual(typedNumbers("It falls 30 metres to reach {topSpeedKmh} km/h, twice as fast"), ["30", "twice"]);
  assert.deepEqual(typedNumbers("{loopTopG:1} g at the top"), []);
  assert.deepEqual(typedNumbers("twenty-two metres, 4.5 g, 4.5 g again"), ["twenty-two", "4.5"]);
  assert.deepEqual(typedNumbers(undefined), []);
});

test("stepParams layers the preset, the step and the overrides in that order", () => {
  const variant = { defaults: { speed: 2, mass: 80 } };
  assert.deepEqual(stepParams(variant, { sim: { speed: 5 } }, { mass: 40 }), { speed: 5, mass: 40 });
  assert.deepEqual(stepParams(undefined, undefined), {});
});

test("renderStep fills live numbers and leaves the success text out", () => {
  const step = { tab: "Go", title: "Go", narration, callouts: [{ target: "car", label: "{double} on the readout" }], tryOut: challenge };
  const texts = renderStep(step, model({ speed: 3 }));
  assert.ok(texts.some((t) => t.shown.includes("at 3 metres a second") && t.shown.includes("shows 6")));
  assert.ok(texts.some((t) => t.where === "label" && t.shown === "6 on the readout"));
  assert.ok(!texts.some((t) => t.shown.startsWith("The readout says")));
});

test("nonFinite names the fields that are not finite numbers", () => {
  assert.deepEqual(nonFinite({ a: 1, b: NaN, c: Infinity, d: "text", e: [NaN] }), ["b", "c"]);
});

test("a sound storyboard reports no problems and the range that solves the challenge", () => {
  const report = buildReport(ride([{ tab: "Go", title: "Go", narration, tryOut: challenge }]), model);
  assert.deepEqual(report.problems, []);
  const [scan] = report.steps[0].challenge;
  assert.equal(scan.onArrival, false);
  assert.deepEqual(scan.sliders[0].accepted, [5, 8]);
  assert.deepEqual(scan.sliders[0].successAt.map((s) => s.text), ["The readout says 10.", "The readout says 16."]);
  const text = formatReport(report);
  assert.match(text, /Problems: none found/);
  assert.match(text, /\[Speed = 8 m\/s\]/);
  assert.match(text, /solved from 5 m\/s to 8 m\/s/);
});

test("certain faults are reported as problems", () => {
  const problemsOf = (steps, sim = model) => buildReport(ride(steps), sim).problems.join("\n");
  assert.match(problemsOf([{ tab: "Go", title: "Go", narration }]), /no step has a challenge/);
  assert.match(problemsOf([{ tab: "Go", title: "Go", narration: "Too short.", tryOut: challenge }]), /narration is \d+ characters/);
  assert.match(problemsOf([{ tab: "Go", title: "Go", narration: narration.replace("{double}", "{missing}"), tryOut: challenge }]), /\{missing\}/);
  assert.match(problemsOf([{ tab: "A tab that is far too long", title: "Go", narration, tryOut: challenge }]), new RegExp(`longer than ${LIMITS.tabChars}`));
  assert.match(problemsOf([{ tab: "Go", title: "Go", narration, tryOut: { ...challenge, check: () => true } }]), /already solved on arrival/);
  assert.match(problemsOf([{ tab: "Go", title: "Go", narration, tryOut: { ...challenge, check: () => false } }]), /no single slider solves/);
  assert.match(problemsOf([{ tab: "Go", title: "Go", narration, tryOut: challenge }], (p) => ({ ...model(p), ratio: 1 / (p.speed - 8) })), /non-finite ratio/);
  const labels = [1, 2, 3].map((n) => ({ target: "car", label: `Label ${n}` }));
  assert.match(problemsOf([{ tab: "Go", title: "Go", narration, callouts: labels, tryOut: challenge }]), /3 labels/);
});

test("typed numbers are listed for each step", () => {
  const typed = "The car is 4 metres long and rolls at {speed} metres a second, twice as fast as walking pace, give or take.";
  const report = buildReport(ride([{ tab: "Go", title: "Go", narration: typed, tryOut: challenge }]), model);
  // The caption's own numbers, then the "ten" in the challenge prompt.
  assert.deepEqual(report.steps[0].typed, ["4", "twice", "ten"]);
  assert.match(formatReport(report, { brief: true }), /typed by hand: 4, twice, ten/);
});

for (const slug of SHIPPED) {
  test(`the report finds no certain problem in the shipped example ${slug}`, async () => {
    const { page, simModel } = await loadRide(slug);
    const report = buildReport(page, simModel);
    assert.deepEqual(report.problems, []);
    assert.equal(report.steps.length, page.steps.length);
  });
}

test("the worked Ferris wheel storyboard loads from its folder and has no certain problem", async () => {
  const { page, simModel } = await loadRide(join(HERE, "../examples/ferris-wheel"));
  assert.deepEqual(buildReport(page, simModel).problems, []);
});

test("loadRide says where it looked when there is nothing to load", async () => {
  await assert.rejects(() => loadRide("no-such-ride"), /no build\.mjs found/);
});

test("planSheet uses the four gate screenshots for a slug", () => {
  const plan = planSheet({ slug: "drop-tower", root: "/repo" });
  assert.deepEqual(plan.files, GATE_SHOTS.map((f) => join("/repo/shots/drop-tower", f)));
  assert.equal(plan.out, resolve("/repo/shots/drop-tower/look/contact-sheet.png"));
});

test("planSheet with --dir takes every PNG in the folder except an earlier sheet", () => {
  const dir = mkdtempSync(join(tmpdir(), "sheet-"));
  for (const name of ["b.png", "a.PNG", "contact-sheet.png", "notes.txt"]) writeFileSync(join(dir, name), "x");
  const plan = planSheet({ dir });
  assert.deepEqual(plan.files, [join(dir, "a.PNG"), join(dir, "b.png")]);
  assert.equal(plan.out, join(dir, "contact-sheet.png"));
  assert.equal(planSheet({ dir, out: join(dir, "x.png") }).out, join(dir, "x.png"));
});

test("sheetHtml lays the images out in a grid with their file names", () => {
  const dir = mkdtempSync(join(tmpdir(), "sheet-"));
  for (const name of ["one.png", "two.png", "three.png"]) writeFileSync(join(dir, name), name);
  const html = sheetHtml(["one.png", "two.png", "three.png"].map((n) => join(dir, n)), { columns: 3, cell: 400 });
  assert.match(html, /grid-template-columns:repeat\(3,400px\)/);
  assert.equal(html.match(/<figure>/g).length, 3);
  assert.match(html, /<figcaption>two\.png<\/figcaption>/);
  assert.match(html, new RegExp(Buffer.from("three.png").toString("base64")));
});
