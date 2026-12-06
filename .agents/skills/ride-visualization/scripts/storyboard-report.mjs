#!/usr/bin/env node
// Print a storyboard the way a learner will read it, at the settings a learner can reach.
//
//   node .agents/skills/ride-visualization/scripts/storyboard-report.mjs <slug | folder> [--brief]
//
// For every step it prints the caption, the labels and the challenge texts with their live numbers
// filled in: at the defaults of every preset, then at both ends of every slider (only the lines
// that changed). It lists the numbers that were typed by hand, because those are the ones that go
// wrong when a slider moves, and for each challenge it finds the range of each slider that solves
// it and prints the success text at both ends of that range.
//
// The Chrome gate checks that the page works. This is for reading: a sentence can pass every
// check and still be false at the far end of a slider.
//
// Exit code 1 when something is certainly wrong (a placeholder the model cannot fill, a number
// that is not finite, text over budget, a challenge that is solved on arrival or cannot be
// solved). --brief prints only the problems, the typed numbers and the challenge analysis.

import { existsSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { fillLive, shownLength, stepTexts, unfilledKeys } from "../../../../src/studio/live-text.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
export const LIMITS = Object.freeze({ narrationMin: 60, narrationMax: 340, labelChars: 36, labels: 2, tabChars: 16 });
/** Seconds into a step at which the model is sampled. Captions should quote values that hold still. */
const SAMPLE_T = 0.5;

const NUMBER_WORDS =
  "two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|" +
  "twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|half|quarter|twice|double|tenth|twentieth";
const TYPED = new RegExp(`\\d+(?:[.,]\\d+)?|\\b(?:${NUMBER_WORDS})(?:-(?:one|${NUMBER_WORDS}))?\\b`, "gi");

/** Numbers written by hand in a text: digits and number words, with live placeholders ignored. */
export function typedNumbers(text) {
  const bare = String(text ?? "").replace(/\{[A-Za-z_]\w*(?::\d)?\}/g, " ");
  return [...new Set((bare.match(TYPED) ?? []).map((m) => m.toLowerCase()))];
}

/** The params a step starts with for a preset, as the page computes them, plus any overrides. */
export function stepParams(variant, step, overrides = {}) {
  return { ...(variant?.defaults ?? {}), ...(step?.sim ?? {}), ...overrides };
}

/**
 * The texts of a step that are on screen as soon as it opens, filled from the model:
 * [{ where, raw, shown }]. The success text is left out: it only appears once the challenge is
 * solved, so it is read in the challenge analysis, at the settings that solve it.
 */
export function renderStep(step, sim) {
  return stepTexts(step)
    .filter(({ where }) => where !== "challenge success text")
    .map(({ where, text }) => ({ where: where.startsWith("label") ? "label" : where, raw: text, shown: fillLive(text, sim) }));
}

/** Names of scalar fields in a model output that are not finite numbers. */
export function nonFinite(sim) {
  return Object.entries(sim ?? {})
    .filter(([, v]) => typeof v === "number" && !Number.isFinite(v))
    .map(([k]) => k);
}

function sliderValues(control) {
  const step = control.step > 0 ? control.step : (control.max - control.min) / 50;
  const count = Math.min(400, Math.round((control.max - control.min) / step));
  const values = [];
  for (let i = 0; i <= count; i++) values.push(Number((control.min + i * step).toFixed(6)));
  if (values[values.length - 1] !== control.max) values.push(control.max);
  return values;
}

/**
 * For one challenge step and one preset: is it solved on arrival, and which values of each slider
 * solve it (the others left at their defaults)?
 */
export function scanChallenge(page, simModel, step, variant) {
  const check = step.tryOut.check;
  const run = (overrides) => {
    const params = stepParams(variant, step, overrides);
    const sim = simModel(params, variant.name, SAMPLE_T);
    let ok = false;
    try {
      ok = Boolean(check(sim, params, variant.name));
    } catch {
      ok = false;
    }
    return { ok, sim };
  };
  const onArrival = run({}).ok;
  const sliders = (page.controls ?? []).map((control) => {
    const accepted = sliderValues(control).filter((value) => run({ [control.id]: value }).ok);
    if (!accepted.length) return { id: control.id, label: control.label ?? control.id, unit: control.unit ?? "", accepted: null };
    const ends = [accepted[0], accepted[accepted.length - 1]];
    return {
      id: control.id,
      label: control.label ?? control.id,
      unit: control.unit ?? "",
      accepted: ends,
      count: accepted.length,
      successAt: ends.map((value) => ({ value, text: fillLive(step.tryOut.successText, run({ [control.id]: value }).sim) })),
    };
  });
  return { onArrival, sliders, solvable: sliders.some((s) => s.accepted) };
}

/** Build the whole report as data. `problems` are certain faults; everything else is for reading. */
export function buildReport(page, simModel) {
  const variants = page.variants?.length ? page.variants : [{ name: "default", label: "Default", defaults: {} }];
  const problems = [];
  const steps = page.steps.map((step, index) => {
    const at = `step ${index + 1} "${step.tab}"`;
    if (String(step.tab ?? "").length > LIMITS.tabChars) problems.push(`${at}: tab is longer than ${LIMITS.tabChars} characters`);
    const shown = shownLength(step.narration);
    if (shown < LIMITS.narrationMin || shown > LIMITS.narrationMax) problems.push(`${at}: narration is ${shown} characters as shown (allowed ${LIMITS.narrationMin}–${LIMITS.narrationMax})`);
    if ((step.callouts ?? []).length > LIMITS.labels) problems.push(`${at}: ${step.callouts.length} labels (allowed ${LIMITS.labels})`);
    for (const c of step.callouts ?? []) {
      if (shownLength(c.label) > LIMITS.labelChars) problems.push(`${at}: label "${c.label}" is longer than ${LIMITS.labelChars} characters`);
    }

    const byVariant = variants.map((variant) => {
      const sim = simModel(stepParams(variant, step), variant.name, SAMPLE_T);
      for (const { where, key } of unfilledKeys(step, sim)) problems.push(`${at}, ${variant.label}: {${key}} in the ${where} is not a number the model returns`);
      for (const key of nonFinite(sim)) problems.push(`${at}, ${variant.label}: the model returns a non-finite ${key}`);
      return { variant: variant.label, texts: renderStep(step, sim) };
    });

    // Both ends of every slider, first preset: keep only the lines that read differently.
    const base = byVariant[0].texts.map((t) => t.shown);
    const extremes = [];
    for (const control of page.controls ?? []) {
      for (const value of [control.min, control.max]) {
        const sim = simModel(stepParams(variants[0], step, { [control.id]: value }), variants[0].name, SAMPLE_T);
        for (const key of nonFinite(sim)) problems.push(`${at}, ${control.id} = ${value}: the model returns a non-finite ${key}`);
        const changed = renderStep(step, sim).filter((t, i) => t.shown !== base[i]);
        if (changed.length) extremes.push({ control: control.id, label: control.label ?? control.id, unit: control.unit ?? "", value, texts: changed });
      }
    }

    const typed = stepTexts(step).flatMap(({ text }) => typedNumbers(text));
    let challenge = null;
    if (step.tryOut) {
      challenge = variants.map((variant) => ({ variant: variant.label, ...scanChallenge(page, simModel, step, variant) }));
      for (const c of challenge) {
        if (c.onArrival) problems.push(`${at}, ${c.variant}: the challenge is already solved on arrival`);
        if (!c.solvable) problems.push(`${at}, ${c.variant}: no single slider solves the challenge`);
      }
    }
    return { index, tab: step.tab, title: step.title, byVariant, extremes, typed: [...new Set(typed)], challenge };
  });
  if (!page.steps.some((s) => s.tryOut)) problems.push("no step has a challenge (tryOut)");
  return { slug: page.slug, title: page.title, steps, problems };
}

export function formatReport(report, { brief = false } = {}) {
  const out = [`# ${report.title} (${report.slug})`, ""];
  out.push(report.problems.length ? `## Problems (${report.problems.length})` : "## Problems: none found by this report");
  for (const p of report.problems) out.push(`- ${p}`);
  out.push("");
  for (const step of report.steps) {
    out.push(`## ${step.index + 1}. ${step.tab}: ${step.title}`);
    if (!brief) {
      step.byVariant.forEach((v, i) => {
        // Later presets: only the lines that read differently from the first.
        const first = step.byVariant[0].texts;
        const lines = i === 0 ? v.texts : v.texts.filter((t, k) => t.shown !== first[k].shown);
        if (i > 0 && !lines.length) return;
        out.push(`  [${v.variant}]${i > 0 ? " (lines that differ)" : ""}`);
        for (const t of lines) out.push(`    ${t.where}: ${t.shown}`);
      });
      for (const e of step.extremes) {
        out.push(`  [${e.label} = ${e.value}${e.unit}]`);
        for (const t of e.texts) out.push(`    ${t.where}: ${t.shown}`);
      }
    }
    if (step.typed.length) out.push(`  typed by hand: ${step.typed.join(", ")}   <- true at every slider position and preset?`);
    for (const c of step.challenge ?? []) {
      out.push(`  challenge [${c.variant}]: ${c.onArrival ? "SOLVED ON ARRIVAL" : "unsolved on arrival"}`);
      for (const s of c.sliders) {
        if (!s.accepted) {
          out.push(`    ${s.label}: never solves it`);
          continue;
        }
        out.push(`    ${s.label}: solved from ${s.accepted[0]}${s.unit} to ${s.accepted[1]}${s.unit} (${s.count} positions). Success text at each end:`);
        for (const end of s.successAt) out.push(`      at ${end.value}${s.unit}: ${end.text}`);
      }
    }
    out.push("");
  }
  return out.join("\n");
}

/** Find the example folder for a slug or a path, and load its page and model. */
export async function loadRide(target) {
  const candidates = [isAbsolute(target) ? target : resolve(target), join(ROOT, "examples", target)];
  // A ride folder keeps its storyboard in build.mjs; a model-only example may keep it in storyboard.mjs.
  const names = ["build.mjs", "storyboard.mjs"];
  const dir = candidates.find((d) => names.some((n) => existsSync(join(d, n))));
  if (!dir) throw new Error(`no build.mjs found for "${target}" (looked in ${candidates.join(" and ")})`);
  const { page } = await import(pathToFileURL(join(dir, names.find((n) => existsSync(join(dir, n))))).href);
  const { simModel } = await import(pathToFileURL(join(dir, "model.mjs")).href);
  if (!page || typeof simModel !== "function") throw new Error(`${dir}: build.mjs must export \`page\` and model.mjs must export \`simModel\``);
  return { dir, page, simModel };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const args = process.argv.slice(2);
  const target = args.find((a) => !a.startsWith("--"));
  if (!target) {
    console.error("usage: node .agents/skills/ride-visualization/scripts/storyboard-report.mjs <slug | folder> [--brief]");
    process.exit(2);
  }
  const { page, simModel } = await loadRide(target);
  const report = buildReport(page, simModel);
  console.log(formatReport(report, { brief: args.includes("--brief") }));
  process.exit(report.problems.length ? 1 : 0);
}
