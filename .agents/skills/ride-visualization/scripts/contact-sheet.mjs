#!/usr/bin/env node
// Put a ride's screenshots on one sheet, so they can be looked at together.
//
//   node .agents/skills/ride-visualization/scripts/contact-sheet.mjs <slug> [--dir <folder>] [--out <file.png>] [--columns 2]
//
// With a slug alone it uses the four screenshots the Chrome gate kept in shots/<slug>/ (exactly
// what the visual reviewer is shown) and writes shots/<slug>/look/contact-sheet.png, a folder git
// ignores. With --dir it uses every PNG in that folder, for example the per-step shots from
// scripts/shoot.mjs --out <folder>, and writes <folder>/contact-sheet.png.

import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
export const GATE_SHOTS = ["step0-light.png", "step0-dark.png", "mid-focus.png", "final-step.png"];

/** Which images go on the sheet, and where the sheet is written. */
export function planSheet({ slug, dir, out, root = ROOT }) {
  if (dir) {
    const folder = resolve(dir);
    const files = readdirSync(folder)
      .filter((f) => f.toLowerCase().endsWith(".png") && f !== "contact-sheet.png")
      .sort()
      .map((f) => join(folder, f));
    return { files, out: resolve(out ?? join(folder, "contact-sheet.png")) };
  }
  const folder = join(root, "shots", slug);
  return { files: GATE_SHOTS.map((f) => join(folder, f)), out: resolve(out ?? join(folder, "look", "contact-sheet.png")) };
}

/** The sheet as a self-contained HTML page: a grid of captioned images. */
export function sheetHtml(files, { columns = 2, cell = 960 } = {}) {
  const figures = files
    .map((f) => `<figure><img src="data:image/png;base64,${readFileSync(f).toString("base64")}"><figcaption>${basename(f)}</figcaption></figure>`)
    .join("");
  return (
    `<body style="margin:0;background:#888;display:grid;grid-template-columns:repeat(${columns},${cell}px);gap:6px;width:${columns * cell + (columns - 1) * 6}px">` +
    `${figures}<style>figure{margin:0;position:relative}img{width:${cell}px;display:block}` +
    `figcaption{position:absolute;left:4px;bottom:4px;font:12px monospace;background:#000a;color:#fff;padding:2px 6px}</style></body>`
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const argv = process.argv.slice(2);
  const flag = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
  const valued = new Set(["--dir", "--out", "--columns"]);
  const slug = argv.find((a, i) => !a.startsWith("--") && !valued.has(argv[i - 1]));
  const dir = flag("--dir");
  if (!slug && !dir) {
    console.error("usage: node .agents/skills/ride-visualization/scripts/contact-sheet.mjs <slug> [--dir <folder>] [--out <file.png>] [--columns 2]");
    process.exit(2);
  }
  const columns = Math.max(1, Number(flag("--columns") ?? 2) || 2);
  const plan = planSheet({ slug, dir, out: flag("--out") });
  const missing = plan.files.filter((f) => !existsSync(f));
  if (!plan.files.length || missing.length) {
    console.error(
      plan.files.length
        ? `missing: ${missing.join(", ")}\nRun the gate first: node scripts/check-studio.mjs dist/${slug}.html`
        : `no PNG files in ${resolve(dir)}`,
    );
    process.exit(1);
  }
  const { launch } = await import("../../../../scripts/lib/browser.mjs");
  mkdirSync(dirname(plan.out), { recursive: true });
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: columns * 960 + (columns - 1) * 6, height: 600 });
    await page.setContent(sheetHtml(plan.files, { columns }));
    await page.screenshot({ path: plan.out, fullPage: true });
  } finally {
    await browser.close();
  }
  console.log(plan.out);
}
