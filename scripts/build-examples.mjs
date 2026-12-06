#!/usr/bin/env node
// Build every shipped example (or the ones named), optionally gate them and refresh the gallery.
//
//   node scripts/build-examples.mjs                 build all → dist/<slug>.html
//   node scripts/build-examples.mjs drop-tower      build one
//   node scripts/build-examples.mjs --check         build, then run the Chrome gate on each (≈ 1 min per page)
//   node scripts/build-examples.mjs --check --review   …and fail unless each also carries a valid independent review
//   node scripts/build-examples.mjs --check --reshoot  …and retake the review screenshots even if the page is unchanged
//   node scripts/build-examples.mjs --gallery       build, then copy pages + preview images into gallery/
//
// Two build outputs are committed. gallery/ lets someone open a finished ride straight from a
// clone, before installing anything. shots/<slug>/ holds the four screenshots each example was
// reviewed on, plus the gate stamp: review.json is locked to those exact files, and Chrome does
// not render the same bytes on every machine, so --check keeps them whenever the page they show
// has not changed. Change an example and the gate retakes them, which voids its review, as it should.

import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildStudio } from "../src/studio/build.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const EXAMPLES = join(ROOT, "examples");

export function listExamples() {
  return readdirSync(EXAMPLES, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(EXAMPLES, d.name, "build.mjs")))
    .map((d) => d.name)
    .sort();
}

export async function buildExample(slug, { quiet = false } = {}) {
  const dir = join(EXAMPLES, slug);
  const mod = await import(pathToFileURL(join(dir, "build.mjs")).href);
  if (!mod.page) throw new Error(`examples/${slug}/build.mjs must export \`page\``);
  return buildStudio({ dir, quiet, ...mod.page });
}

async function refreshGallery(slugs) {
  const lib = await import("./lib/browser.mjs");
  const out = join(ROOT, "gallery");
  mkdirSync(join(out, "previews"), { recursive: true });
  const browser = await lib.launch();
  try {
    for (const slug of slugs) {
      const html = join(ROOT, "dist", `${slug}.html`);
      copyFileSync(html, join(out, `${slug}.html`));
      const { page } = await lib.openStudio(browser, html, { width: 1280, height: 720, scale: 1 });
      await page.evaluate(() => window.__studio.seekStep(0));
      await lib.pause(page, 2600);
      await page.screenshot({ path: join(out, "previews", `${slug}.webp`), type: "webp", quality: 82 });
      await page.close();
      console.log(`  gallery/${slug}.html  +  gallery/previews/${slug}.webp`);
    }
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const argv = process.argv.slice(2);
  const flags = new Set(argv.filter((a) => a.startsWith("--")));
  const named = argv.filter((a) => !a.startsWith("--"));
  const all = listExamples();
  const unknown = named.filter((n) => !all.includes(n));
  if (unknown.length) {
    console.error(`no such example: ${unknown.join(", ")}\navailable: ${all.join(", ")}`);
    process.exit(2);
  }
  const slugs = named.length ? named : all;
  let failed = 0;

  for (const slug of slugs) await buildExample(slug);

  if (flags.has("--check")) {
    const { checkStudio, shotsAreCurrent } = await import("./check-studio.mjs");
    const { verifyReview } = await import("./studio-review.mjs");
    let reviewed = 0;
    for (const slug of slugs) {
      const html = join(ROOT, "dist", `${slug}.html`);
      const keep = !flags.has("--reshoot") && !flags.has("--no-shots") && shotsAreCurrent(html);
      console.log(`\ncheck ${slug}${keep ? "  (page unchanged since its screenshots were taken: keeping them)" : ""}`);
      const res = await checkStudio(html, { shots: !flags.has("--no-shots"), keepShots: keep });
      for (const w of res.warnings) console.log(`  ! ${w}`);
      for (const f of res.failures) console.log(`  ✗ ${f}`);
      console.log(res.ok ? `PASS  ${slug}` : `FAIL  ${slug}`);
      if (!res.ok) {
        failed++;
        continue;
      }
      if (flags.has("--no-shots")) continue;
      const review = verifyReview(html);
      if (review.ok) {
        reviewed++;
        console.log(`  review: valid${review.nits.length ? `, ${review.nits.length} nit${review.nits.length === 1 ? "" : "s"} on record` : ""}`);
      } else {
        console.log(`  review: NOT valid — ${review.errors[0]}${review.errors.length > 1 ? ` (+${review.errors.length - 1} more)` : ""}`);
        if (flags.has("--review")) failed++;
      }
    }
    console.log(`\n${slugs.length - failed}/${slugs.length} examples pass${flags.has("--review") ? " the gate and carry a valid review" : " the gate"}`);
    if (!flags.has("--no-shots") && !flags.has("--review")) console.log(`${reviewed}/${slugs.length} carry a valid independent review`);
  }

  if (flags.has("--gallery") && !failed) await refreshGallery(slugs);
  process.exit(failed ? 1 : 0);
}
