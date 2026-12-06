// Retake the two screenshots the README shows, from the built lift-hill example.
//
//   npm run build && node scripts/readme-shots.mjs
//
// Run it again whenever the page shell or that example changes, so the README shows the app as it is.
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, openStudio, pause, settle } from "./lib/browser.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PAGE = join(ROOT, "dist", "lift-hill-coaster.html");
const OUT = join(ROOT, "docs", "readme", "assets");

const SHOTS = [
  // The primary task: following one step of the story, with its labels, readings and chart.
  { file: "hero.webp", width: 1600, height: 900, run: (s) => s.seekStep(2) },
  // A distinct outcome: the challenge solved with the Tune slider, confirmed by the model.
  {
    file: "feature-challenge-solved.webp",
    width: 1400,
    height: 790,
    run: (s) => {
      s.seekStep(s.steps.findIndex((step) => step.tryOut));
      s.toggleControls(true);
      s.setSim({ liftHeight: 44 });
    },
  },
];

mkdirSync(OUT, { recursive: true });
const browser = await launch();
try {
  for (const shot of SHOTS) {
    const { page, errors } = await openStudio(browser, PAGE, { width: shot.width, height: shot.height });
    await page.evaluate(`(${shot.run.toString()})(window.__studio)`);
    await pause(page, 2600); // camera move, reveal fade, and the train well into the step
    await page.evaluate(() => window.__studio.setFrozen(true));
    await settle(page, 4);
    await page.screenshot({ path: join(OUT, shot.file), type: "webp", quality: 86 });
    await page.close();
    if (errors.length) throw new Error(`${shot.file}: the page logged errors:\n${errors.join("\n")}`);
    console.log(`docs/readme/assets/${shot.file}`);
  }
} finally {
  await browser.close();
}
