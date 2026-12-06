#!/usr/bin/env node
// Start a new ride explainer from the closest shipped example.
//
//   node scripts/new-ride.mjs <slug> --topic "<what the user asked>" [--family <id>] [--from <example>]
//                                    [--dir <folder>] [--force]
//
// The topic is routed to a ride family (src/studio/router.mjs). The family's example — a page that
// already passes the tests and the Chrome gate — is forked into the new folder with its imports,
// slug and title rewritten, and the storyboard is stamped `draft`. A draft builds and its tests
// pass, so you can change one thing at a time and keep it running; the gate refuses it until the
// storyboard is yours and the `draft` line is gone.
//
// The scaffolder refuses to guess: a prompt that is not a ride, a ride the physics kit cannot
// model, or a low-confidence match needs an explicit --family (or --from).

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { FAMILIES, routeRide, slugFromPrompt } from "../src/studio/router.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const STARTER_FILES = ["model.mjs", "model.test.mjs", "scene.mjs", "build.mjs"];

export function parseArgs(argv) {
  const o = { slug: null, topic: null, family: null, from: null, dir: null, force: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--topic") o.topic = argv[++i] ?? null;
    else if (a === "--family") o.family = argv[++i] ?? null;
    else if (a === "--from") o.from = argv[++i] ?? null;
    else if (a === "--dir") o.dir = argv[++i] ?? null;
    else if (a === "--force") o.force = true;
    else if (a === "-h" || a === "--help") o.help = true;
    else if (!a.startsWith("--") && !o.slug) o.slug = a;
  }
  return o;
}

export function sanitizeSlug(raw) {
  return String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

export function titleFor(slug, topic) {
  const t = String(topic ?? "").trim().replace(/[?.!\s]+$/, "");
  if (t && t.length <= 56) return t[0].toUpperCase() + t.slice(1);
  return slug
    .split("-")
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

const posix = (p) => p.split(sep).join("/");

/** Import specifier that reaches `<skill>/src` from a file in `destDir`. */
export function srcSpecifier(destDir) {
  const inRepo = resolve(destDir).startsWith(ROOT + sep);
  if (!inRepo) return posix(join(ROOT, "src")); // absolute: the folder can live anywhere on this machine
  const rel = posix(relative(destDir, join(ROOT, "src")));
  return rel.startsWith(".") ? rel : `./${rel}`;
}

/** Rewrite one forked source file. Pure — exported for the tests. */
export function rewriteStarter(name, source, { from, slug, title, destDir, draft }) {
  const src = srcSpecifier(destDir);
  const runPath = resolve(destDir).startsWith(ROOT + sep) ? posix(relative(ROOT, destDir)) : posix(resolve(destDir));
  let out = source.replaceAll('"../../src/', `"${src}/`).replaceAll(`examples/${from}`, runPath);
  if (name === "build.mjs") {
    let seenSlug = false;
    out = out.replace(/^(\s*)slug:\s*(["'`])[^"'`]*\2,?[ \t]*$/m, (_, indent) => {
      seenSlug = true;
      return `${indent}slug: ${JSON.stringify(slug)},\n${indent}draft: ${JSON.stringify(draft)},`;
    });
    if (!seenSlug) throw new Error(`examples/${from}/build.mjs has no \`slug: "…"\` line to rewrite`);
    out = out.replace(/^(\s*)title:\s*(["'`])[^\n]*?\2,?[ \t]*$/m, (_, indent) => `${indent}title: ${JSON.stringify(title)},`);
  }
  return out;
}

/**
 * Decide what to fork. Throws with a human-readable reason when it would have to guess.
 * @returns {{ from: string, family: string, route: object, forced: boolean }}
 */
export function planScaffold({ topic, family, from }) {
  const route = routeRide(topic ?? "");
  if (from) {
    if (!existsSync(join(ROOT, "examples", from, "build.mjs"))) throw new Error(`--from ${from}: no such example in examples/`);
    return { from, family: family ?? route.family ?? "custom", route, forced: true };
  }
  if (family) {
    const kit = FAMILIES[family];
    if (!kit) throw new Error(`--family ${family}: unknown. Choose one of: ${Object.keys(FAMILIES).join(", ")}`);
    return { from: kit.example, family, route, forced: true };
  }
  if (!String(topic ?? "").trim()) throw new Error('give the request with --topic "<prompt>", or choose a family with --family');
  if (!route.supported) throw new Error(`${route.note}\n  (pass --family <id> to start anyway: ${Object.keys(FAMILIES).join(", ")})`);
  if (route.confidence === "low") {
    const scores = Object.entries(route.scores)
      .filter(([, v]) => v > 0)
      .map(([k, v]) => `${k} ${v}`)
      .join(", ");
    throw new Error(`"${topic}" could be more than one kind of ride (${scores}). Pass --family <id> to choose.`);
  }
  return { from: route.example, family: route.family, route, forced: false };
}

export function scaffold({ slug, topic, family, from, dir, force }) {
  const cleanSlug = sanitizeSlug(slug || slugFromPrompt(topic));
  if (!cleanSlug) throw new Error("a <slug> such as `wooden-coaster` is required");
  const plan = planScaffold({ topic, family, from });
  const destDir = resolve(dir ?? join(ROOT, "examples", cleanSlug));
  if (destDir === join(ROOT, "examples", plan.from)) throw new Error(`${cleanSlug} is the example itself — choose another slug`);
  if (existsSync(destDir) && readdirSync(destDir).length > 0 && !force) {
    throw new Error(`${destDir} is not empty (use --force to overwrite the four starter files)`);
  }
  mkdirSync(destDir, { recursive: true });
  const title = titleFor(cleanSlug, topic);
  const draft = `forked from examples/${plan.from}`;
  for (const name of STARTER_FILES) {
    const source = readFileSync(join(ROOT, "examples", plan.from, name), "utf8");
    writeFileSync(join(destDir, name), rewriteStarter(name, source, { from: plan.from, slug: cleanSlug, title, destDir, draft }));
  }
  const inRepo = destDir.startsWith(ROOT + sep);
  const html = inRepo ? join(ROOT, "dist", `${cleanSlug}.html`) : join(destDir, "dist", `${cleanSlug}.html`);
  return { slug: cleanSlug, title, destDir, html, ...plan };
}

function report(res) {
  const kit = FAMILIES[res.family];
  const s = (name) => join(ROOT, "scripts", name);
  const lines = [
    `Ride family: ${kit ? kit.name : res.family}${res.forced ? " (chosen explicitly)" : `  [${res.route.confidence} confidence: ${res.route.matched.join(", ")}]`}`,
    `Forked:      examples/${res.from}  →  ${res.destDir}`,
  ];
  if (kit) {
    lines.push(`Physics:     ${kit.sim.join(", ")}`);
    lines.push(`Primitives:  ${kit.primitives.join(", ")}`);
    lines.push(`Story beats: ${kit.beats.join(" → ")}`);
    lines.push(`Challenge:   ${kit.challenge}`);
    if (kit.note) lines.push(`Note:        ${kit.note}`);
  }
  lines.push(
    "",
    "The starter is a working copy of the example, stamped `draft`. Make it yours in this order:",
    `  1. model.mjs + model.test.mjs   the ride's layout, numbers and the test for every number you will quote`,
    `       node --test ${join(res.destDir, "model.test.mjs")}`,
    `  2. scene.mjs                    register every part the storyboard names`,
    `  3. build.mjs                    your storyboard — then delete the \`draft\` line`,
    `       node ${join(res.destDir, "build.mjs")}`,
    `  4. look at it                   node ${s("shoot.mjs")} ${res.html} --steps 0,2,4`,
    `  5. the gate                     node ${s("check-studio.mjs")} ${res.html}`,
    `  6. independent review           node ${s("studio-review.mjs")} brief ${res.html}`,
  );
  return lines.join("\n");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || (!args.slug && !args.topic)) {
    console.log(
      'usage: node scripts/new-ride.mjs <slug> --topic "<prompt>" [--family <id>] [--from <example>] [--dir <folder>] [--force]\n' +
        `families: ${Object.keys(FAMILIES).join(", ")}`,
    );
    process.exit(args.help ? 0 : 2);
  }
  try {
    console.log(report(scaffold(args)));
  } catch (err) {
    console.error(`new-ride: ${err.message}`);
    process.exit(1);
  }
}
