#!/usr/bin/env node
// The independent review gate. The author of a ride explainer never signs off on their own work:
// two fresh-context reviewers do, and their verdicts are locked to the exact bytes they looked at.
//
//   node scripts/studio-review.mjs brief  dist/<slug>.html [--example examples/<slug>] [--shots shots/<slug>] [--round 1|2]
//   node scripts/studio-review.mjs seal   dist/<slug>.html --conceptual <reply.json> --visual <reply.json>
//   node scripts/studio-review.mjs verify dist/<slug>.html [--review examples/<slug>/review.json] [--example …] [--shots …]
//
// `brief` refuses to run unless scripts/check-studio.mjs has stamped this exact page. It prints two
// ready-to-send prompts — a Ride Physics & Concept Auditor and a Visual Design Director — and
// writes the review.json skeleton with SHA-256 locks for the page, the sources and each screenshot.
// `seal` drops the two reviewers' JSON replies into that skeleton (the locks stay as they were when
// the brief was written) and runs `verify`.
// `verify` passes only if the review is marked independent, both sections pass with zero blockers,
// and every lock still matches what is on disk. Edit anything and the review is void — with one
// exception: embedding recorded narration (voice.json) does not change what was reviewed.
//
// Pattern adapted from the Studio review gate of Visualize (MIT, © 2026 Aaryan).

import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { hasLive, stepTexts } from "../src/studio/live-text.mjs";
import { SHOT_NAMES, STAMP_NAME, defaultShotsDir, pageFingerprint, parseStudioConfigFromHtml } from "./check-studio.mjs";

export const MAX_REVIEW_ROUNDS = 2;
export const SOURCE_FILES = ["model.mjs", "model.test.mjs", "scene.mjs", "build.mjs"];

export const fileSha256 = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");

/** Resolve the conventional locations for a built page. */
export function reviewPaths(htmlPath, { example = null, shots = null, review = null } = {}) {
  const html = resolve(htmlPath);
  const slug = basename(html, ".html");
  const root = resolve(html, "../..");
  // Repo layout: <repo>/dist/<slug>.html + <repo>/examples/<slug>/. A ride folder elsewhere keeps
  // its sources beside dist/: <dir>/dist/<slug>.html + <dir>/model.mjs.
  const flat = existsSync(join(root, "model.mjs"));
  const exampleDir = example ? resolve(example) : flat ? root : join(root, "examples", slug);
  const shotsDir = shots ? resolve(shots) : defaultShotsDir(html);
  return {
    html,
    slug,
    exampleDir: existsSync(exampleDir) ? exampleDir : null,
    shotsDir,
    reviewPath: review ? resolve(review) : join(exampleDir, "review.json"),
  };
}

function stampRendered(paths) {
  try {
    return JSON.parse(readFileSync(join(paths.shotsDir, STAMP_NAME), "utf8")).rendered ?? [];
  } catch {
    return [];
  }
}

/** SHA-256 locks for everything a review vouches for. */
export function computeLocks(paths) {
  const problems = [];
  if (!existsSync(paths.html)) return { locks: null, problems: [`page not found: ${paths.html}`] };
  // The page lock ignores embedded narration audio, so recording voice.json after review is allowed.
  const locks = { html: pageFingerprint(readFileSync(paths.html)), sources: {}, shots: {} };

  const stampPath = join(paths.shotsDir, STAMP_NAME);
  if (!existsSync(stampPath)) {
    problems.push(`no gate stamp at ${stampPath} — run: node scripts/check-studio.mjs ${relative(process.cwd(), paths.html)}`);
  } else {
    const stamp = JSON.parse(readFileSync(stampPath, "utf8"));
    if (stamp.sha256 !== fileSha256(paths.html)) problems.push("the page changed after the Chrome gate stamped it — run check-studio.mjs again");
  }
  for (const name of SHOT_NAMES) {
    const p = join(paths.shotsDir, name);
    if (existsSync(p)) locks.shots[name] = fileSha256(p);
    else problems.push(`missing screenshot ${name} in ${paths.shotsDir}`);
  }
  if (paths.exampleDir) {
    for (const name of SOURCE_FILES) {
      const p = join(paths.exampleDir, name);
      if (existsSync(p)) locks.sources[name] = fileSha256(p);
      else problems.push(`missing source ${name} in ${paths.exampleDir}`);
    }
  }
  return { locks, problems };
}

const VERDICT_SHAPE = `{
  "reviewedBy": "<who you are: e.g. 'fresh-context subagent' — never the author>",
  "verdict": "pass" | "blockers",
  "blockers": [{ "where": "<step / file / screenshot>", "problem": "<what is wrong>", "fix": "<what would resolve it>" }],
  "nits": [{ "where": "…", "note": "…" }]
}`;

/**
 * The storyboard as a reviewer should read it. `rendered` (from the gate stamp) is what each step
 * actually showed in Chrome, with live {placeholders} already filled in at the default settings.
 */
function storyboardDigest(config, rendered = []) {
  let live = false;
  const lines = (config?.steps ?? []).map((s, i) => {
    const shown = rendered[i] ?? {};
    const texts = stepTexts(s);
    if (texts.some((t) => hasLive(t.text))) live = true;
    const narration = shown.caption && hasLive(s.narration) ? shown.caption : s.narration;
    const labelList = (s.callouts ?? []).map((c, j) => `"${hasLive(c.label) && shown.labels?.[j] ? shown.labels[j] : c.label}"`);
    const labels = labelList.join(", ");
    const tryOut = s.tryOut ? `\n     challenge: ${s.tryOut.prompt}\n     on success: ${s.tryOut.successText}` : "";
    return `  ${i}. [${s.tab}] ${s.title}\n     narration: ${narration}${labels ? `\n     labels: ${labels}` : ""}${tryOut}`;
  });
  if (live) {
    lines.push(
      "  Note: some numbers above are live. In build.mjs they are written as {field} or {field:decimals} and the page fills them from the model's output, so they follow the presets and sliders. They are shown here as the page displays them at its default settings; any {field} still in braces is filled the same way.",
    );
  }
  return lines.join("\n");
}

/**
 * Build the two reviewer prompts and the review.json skeleton.
 * @returns {{ ok: boolean, problems: string[], conceptual?: string, visual?: string, skeleton?: object, paths?: object }}
 */
export function buildReviewBrief(htmlPath, opts = {}) {
  const paths = reviewPaths(htmlPath, opts);
  const { locks, problems } = computeLocks(paths);
  if (!locks || problems.length) return { ok: false, problems };
  const config = parseStudioConfigFromHtml(readFileSync(paths.html, "utf8"));
  if (!config) return { ok: false, problems: ["no STUDIO_CONFIG in the page"] };
  const round = Number(opts.round ?? 1);
  if (!(round >= 1 && round <= MAX_REVIEW_ROUNDS)) {
    return { ok: false, problems: [`round ${opts.round} is not allowed — at most ${MAX_REVIEW_ROUNDS} review rounds; after that, rethink the scene`] };
  }
  const rel = (p) => relative(process.cwd(), p) || ".";
  const sources = paths.exampleDir ? SOURCE_FILES.map((f) => rel(join(paths.exampleDir, f))) : [];
  const shots = SHOT_NAMES.map((n) => rel(join(paths.shotsDir, n)));
  const presets = (config.variants ?? []).map((v) => v.label).join(" / ") || "none";
  const sliders = (config.controls ?? []).map((c) => `${c.label} (${c.min}–${c.max}${c.unit})`).join(", ") || "none";
  const head = `You are an independent reviewer. You did not build this page and you owe its author nothing.
Page under review: "${config.title}" — an interactive 3D explainer of a theme-park ride.
Built file: ${rel(paths.html)} (sha256 ${fileSha256(paths.html).slice(0, 12)}…)
Presets: ${presets}. Sliders: ${sliders}.

Storyboard as shipped:
${storyboardDigest(config, stampRendered(paths))}
`;

  const conceptual = `${head}
ROLE: Ride Physics & Concept Auditor.
Read these files: ${sources.join(", ") || "(no sources given — judge from the storyboard above)"}.
You may run: node --test ${paths.exampleDir ? rel(join(paths.exampleDir, "model.test.mjs")) : "<model test>"}
You are read-only: do not edit any file. To probe the model, import it in a throwaway \`node -e\` one-liner.

Hunt for anything a ride engineer or a physics teacher would object to. Specifically:
1. Every number in narration, labels, telemetry and success text: is it produced by the model and asserted by a test? Recompute at least three of them yourself from first principles (energy, v²/r, period, tan θ = ω²r/g …) and compare.
2. Physics: are felt-g signs and magnitudes right? Is anything described as a force that is not one? Does the model conserve energy apart from stated losses? Are the simplifications (point-mass train, no wind …) harmless for what is claimed?
3. Hardware: does the page describe how this kind of ride is really built (drive, brakes, restraints, safety behaviour)? Flag anything invented or true only of one specific ride. No real park or ride should be named and no records quoted.
4. Teaching: does each step isolate one idea, in an order that builds? Does the challenge make the learner cause the effect the story is about, is it unsolved on arrival, and is the success text true?
5. Plausibility for riders: g levels and durations within what real rides do (sustained vertical g roughly −1 to +5).
A blocker is anything false, misleading, untested or unsafe-sounding. Style preferences are nits.

Reply with ONLY this JSON:
${VERDICT_SHAPE}`;

  const visual = `${head}
ROLE: Visual Design Director.
Look at these screenshots (1280×720 at 2×): ${shots.join(", ")}.
You may take more: node scripts/shoot.mjs ${rel(paths.html)} --steps <list> [--theme dark] [--variant <name>] [--tune] [--out <dir>]
(they land in a separate look/ folder beside the four review screenshots; leave those four untouched).
You are read-only otherwise: do not edit the page or its sources.

Judge it as a finished product someone will screen-share. Specifically:
1. First frame: is it obvious what ride this is, is the whole machine in frame, and does it sit clear of the title, the chart card (top right), the caption and the dock?
2. Each focused step: is the mechanism the narration talks about actually visible, lit in its accent, and big enough to read? Do labels point at the right thing and stay clear of each other and of the HUD?
3. Color Lock: structure in neutral clay tones only; saturated color only on focused parts and on forces, fields and energy. Flag any decoration.
4. Motion and overlays: do arrows, combs and glows read as quantities (length/height/brightness clearly tied to a number)? Anything floating, clipped, z-fighting or hidden inside geometry?
5. Dark theme: same legibility, no lost edges, no glare.
6. Craft: proportions believable for the ride, riders visible, nothing looks like a placeholder.
A blocker is anything that makes a step unreadable, misleading, or visibly broken. Taste is a nit.

Reply with ONLY this JSON:
${VERDICT_SHAPE}`;

  const skeleton = {
    sceneId: config.sceneId ?? paths.slug,
    reviewer: "independent",
    round,
    locks,
    conceptual: { reviewedBy: "", verdict: "", blockers: [], nits: [] },
    visual: { reviewedBy: "", verdict: "", blockers: [], nits: [] },
  };
  return { ok: true, problems: [], conceptual, visual, skeleton, paths };
}

/** Pull the reviewer's JSON object out of a reply that may have prose or a code fence around it. */
export function parseReply(text) {
  const raw = String(text ?? "");
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("no JSON object in the reply");
  const reply = JSON.parse(raw.slice(start, end + 1));
  return {
    reviewedBy: String(reply.reviewedBy ?? ""),
    verdict: String(reply.verdict ?? ""),
    blockers: Array.isArray(reply.blockers) ? reply.blockers : [],
    nits: Array.isArray(reply.nits) ? reply.nits : [],
  };
}

/**
 * Put the two reviewers' replies into the skeleton that `brief` wrote. The locks are not touched:
 * they describe what the reviewers were shown, not what is on disk now.
 */
export function sealReview(htmlPath, { conceptual, visual, ...opts } = {}) {
  const paths = reviewPaths(htmlPath, opts);
  if (!existsSync(paths.reviewPath)) throw new Error(`no skeleton at ${paths.reviewPath} — run \`brief\` first`);
  const review = JSON.parse(readFileSync(paths.reviewPath, "utf8"));
  if (!review.locks?.html) throw new Error(`${paths.reviewPath} has no locks — run \`brief\` again`);
  if (conceptual) review.conceptual = parseReply(readFileSync(resolve(conceptual), "utf8"));
  if (visual) review.visual = parseReply(readFileSync(resolve(visual), "utf8"));
  writeFileSync(paths.reviewPath, JSON.stringify(review, null, 2) + "\n");
  return verifyReview(htmlPath, opts);
}

/**
 * "the author", "same session" and the like. A reviewer who writes "not the author" or
 * "independent of the author" is saying the opposite, so those phrases are set aside first.
 */
export function looksLikeSelfReview(who) {
  const rest = String(who ?? "").replace(/\b(?:not|never|independent of|separate from|other than|unrelated to)\s+(?:the\s+|its\s+|this page's\s+)?author\b/gi, "");
  return /\b(author|self|myself|same (agent|context|session))\b/i.test(rest);
}

function checkSection(name, section, errors, nits) {
  if (!section || typeof section !== "object") {
    errors.push(`review has no "${name}" section`);
    return;
  }
  const who = String(section.reviewedBy ?? "").trim();
  if (!who) errors.push(`${name}: "reviewedBy" is empty`);
  if (looksLikeSelfReview(who)) errors.push(`${name}: reviewed by "${who}" — the author cannot review their own page`);
  if (!Array.isArray(section.blockers)) errors.push(`${name}: "blockers" must be an array`);
  else if (section.blockers.length) {
    for (const b of section.blockers) errors.push(`${name}: open blocker — ${b?.where ?? "?"}: ${b?.problem ?? JSON.stringify(b)}`);
  }
  if (section.verdict !== "pass") errors.push(`${name}: verdict is "${section.verdict}", not "pass"`);
  for (const n of Array.isArray(section.nits) ? section.nits : []) nits.push(`${name}: ${n?.where ?? ""} ${n?.note ?? JSON.stringify(n)}`.trim());
}

/**
 * Verify a review file against what is on disk now.
 * @returns {{ ok: boolean, errors: string[], nits: string[], paths: object }}
 */
export function verifyReview(htmlPath, opts = {}) {
  const paths = reviewPaths(htmlPath, opts);
  const errors = [];
  const nits = [];
  const { locks, problems } = computeLocks(paths);
  errors.push(...problems);
  if (!existsSync(paths.reviewPath)) {
    errors.push(`no review at ${paths.reviewPath}`);
    return { ok: false, errors, nits, paths };
  }
  let review;
  try {
    review = JSON.parse(readFileSync(paths.reviewPath, "utf8"));
  } catch (e) {
    errors.push(`review is not valid JSON: ${e.message}`);
    return { ok: false, errors, nits, paths };
  }
  if (review.reviewer !== "independent") errors.push(`"reviewer" must be "independent" (got ${JSON.stringify(review.reviewer)})`);
  if (!(Number(review.round) >= 1 && Number(review.round) <= MAX_REVIEW_ROUNDS)) errors.push(`"round" must be 1–${MAX_REVIEW_ROUNDS}`);
  if (locks) {
    const theirs = review.locks ?? {};
    if (theirs.html !== locks.html) errors.push("the page has changed since it was reviewed (html lock mismatch)");
    for (const [name, sha] of Object.entries(locks.sources)) {
      if (theirs.sources?.[name] !== sha) errors.push(`${name} has changed since it was reviewed`);
    }
    for (const [name, sha] of Object.entries(locks.shots)) {
      if (theirs.shots?.[name] !== sha) errors.push(`screenshot ${name} has changed since it was reviewed`);
    }
  }
  checkSection("conceptual", review.conceptual, errors, nits);
  checkSection("visual", review.visual, errors, nits);
  return { ok: errors.length === 0, errors, nits, paths };
}

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) out[a.slice(2)] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;
    else out._.push(a);
  }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const args = parseArgs(process.argv.slice(2));
  const [command, html] = args._;
  if (!["brief", "seal", "verify"].includes(command) || !html) {
    console.error(
      "usage:\n  node scripts/studio-review.mjs brief  dist/<slug>.html [--example dir] [--shots dir] [--round 1|2] [--json] [--no-write]\n" +
        "  node scripts/studio-review.mjs seal   dist/<slug>.html --conceptual <reply.json> --visual <reply.json>\n" +
        "  node scripts/studio-review.mjs verify dist/<slug>.html [--review file] [--example dir] [--shots dir]",
    );
    process.exit(2);
  }
  if (command === "brief") {
    const res = buildReviewBrief(html, args);
    if (!res.ok) {
      for (const p of res.problems) console.error(`✗ ${p}`);
      process.exit(1);
    }
    const write = !args["no-write"];
    if (write) writeFileSync(res.paths.reviewPath, JSON.stringify(res.skeleton, null, 2) + "\n");
    if (args.json) {
      console.log(JSON.stringify({ conceptual: res.conceptual, visual: res.visual, skeleton: res.skeleton, reviewPath: res.paths.reviewPath }, null, 2));
    } else {
      const bar = "─".repeat(96);
      const here = relative(process.cwd(), res.paths.reviewPath);
      console.log(`${bar}\nPROMPT 1 of 2 — send to a FRESH-CONTEXT reviewer (not the session that built the page)\n${bar}\n${res.conceptual}\n`);
      console.log(`${bar}\nPROMPT 2 of 2 — send to a SECOND fresh-context reviewer\n${bar}\n${res.visual}\n`);
      console.log(bar);
      console.log(write ? `Skeleton with locks written to ${here}` : `Skeleton (not written):\n${JSON.stringify(res.skeleton, null, 2)}`);
      console.log(`Save each reviewer's JSON reply to a file, then:`);
      console.log(`  node scripts/studio-review.mjs seal ${html} --conceptual <reply-1.json> --visual <reply-2.json>`);
      console.log(`Blockers? Fix, rebuild, re-run check-studio.mjs, then brief again with --round 2. There is no round 3.`);
    }
    process.exit(0);
  }
  if (command === "seal") {
    if (!args.conceptual && !args.visual) {
      console.error("seal needs --conceptual <reply.json> and/or --visual <reply.json>");
      process.exit(2);
    }
    let res;
    try {
      res = sealReview(html, args);
    } catch (err) {
      console.error(`✗ ${err.message}`);
      process.exit(1);
    }
    for (const n of res.nits) console.log(`  · nit — ${n}`);
    for (const e of res.errors) console.log(`  ✗ ${e}`);
    console.log(res.ok ? `REVIEW OK  ${html}` : `REVIEW NOT ACCEPTED  ${html}`);
    process.exit(res.ok ? 0 : 1);
  }
  const res = verifyReview(html, args);
  for (const n of res.nits) console.log(`  · nit — ${n}`);
  for (const e of res.errors) console.log(`  ✗ ${e}`);
  console.log(res.ok ? `REVIEW OK  ${html}` : `REVIEW NOT ACCEPTED  ${html}`);
  process.exit(res.ok ? 0 : 1);
}
