#!/usr/bin/env node
// Quick look at a built page: one PNG per step (or the steps you list).
//
//   node scripts/shoot.mjs dist/lift-hill-coaster.html [--steps 0,2,5] [--theme dark] [--out dir]
//                          [--wait 2500] [--scale 1] [--size 1024x700] [--sim '{"liftHeight":40}']
//                          [--variant cold] [--tune]
//
// Writes shots/<slug>/look/stepK-<theme>.png unless --out says otherwise.
// Not a gate — use check-studio.mjs for that. This is the designer's loupe while building a scene.
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { defaultShotsDir } from "./check-studio.mjs";
import { launch, openStudio, pause, settle } from "./lib/browser.mjs";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--") && a.endsWith(".html"));
if (!file) {
  console.error("usage: node scripts/shoot.mjs <page.html> [--steps 0,1] [--theme light|dark] [--out dir] [--wait ms]");
  process.exit(2);
}
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};
const theme = opt("theme", "light");
const wait = Number(opt("wait", 2500));
const scale = Number(opt("scale", 1));
// Scratch shots go in their own folder so they can never overwrite the gate's review screenshots.
const outDir = resolve(opt("out", join(defaultShotsDir(file), "look")));
const simPatch = opt("sim", null);
const variant = opt("variant", null);
mkdirSync(outDir, { recursive: true });

const browser = await launch();
try {
  const [width, height] = opt("size", "1280x720").split("x").map(Number);
  const { page, errors } = await openStudio(browser, file, { width, height, scale, hash: `theme=${theme}` });
  const count = await page.evaluate(() => window.__studio.steps.length);
  const list = opt("steps", null);
  const steps = list ? list.split(",").map(Number) : [...Array(count).keys()];
  for (const k of steps) {
    const t0 = Date.now();
    await page.evaluate((i) => window.__studio.seekStep(i), k);
    if (variant) await page.evaluate((v) => window.__studio.setVariant(v), variant);
    if (simPatch) await page.evaluate((p) => window.__studio.setSim(p), JSON.parse(simPatch));
    if (args.includes("--tune")) await page.evaluate(() => window.__studio.toggleControls(true));
    await pause(page, wait);
    await settle(page, 2);
    const out = join(outDir, `step${k}-${theme}.png`);
    await page.screenshot({ path: out });
    const st = await page.evaluate(() => {
      const s = window.__studio.state();
      return { title: s.stepTitle, telemetry: s.telemetry.map((t) => `${t.label} ${t.value}`).join(" · "), callouts: s.callouts.length };
    });
    console.log(`${out}  [${st.title}]  ${st.telemetry}  callouts:${st.callouts}  ${Date.now() - t0} ms`);
  }
  const fps = await page.evaluate(
    () =>
      new Promise((done) => {
        let n = 0;
        const t0 = performance.now();
        const tick = () => (++n >= 20 ? done((n * 1000) / (performance.now() - t0)) : requestAnimationFrame(tick));
        requestAnimationFrame(tick);
      }),
  );
  console.log(`~${fps.toFixed(1)} fps in this browser`);
  const diag = await page.evaluate(() => window.__studio.diagnostics());
  if (diag.runtimeIssues.length) console.log("runtime issues:", JSON.stringify(diag.runtimeIssues, null, 1));
  if (errors.length) console.log("page errors:\n  " + errors.join("\n  "));
} finally {
  await browser.close();
}
