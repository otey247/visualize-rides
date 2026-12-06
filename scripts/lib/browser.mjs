// Shared headless-Chrome helpers for the QA scripts.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import puppeteer from "puppeteer-core";

const CANDIDATES = [
  process.env.CHROME_PATH,
  process.env.PUPPETEER_EXECUTABLE_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/opt/pw-browsers/chromium",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
];

export function chromePath() {
  const found = CANDIDATES.find((p) => p && existsSync(p));
  if (!found) throw new Error("Chrome or Chromium not found. Set CHROME_PATH to its executable.");
  return found;
}

export async function launch() {
  try {
    return await puppeteer.launch({
      executablePath: chromePath(),
      headless: true,
      args: [
        "--no-sandbox",
        "--allow-file-access-from-files",
        "--font-render-hinting=none",
        "--enable-unsafe-swiftshader",
        "--ignore-gpu-blocklist",
        "--mute-audio",
      ],
    });
  } catch (e) {
    const hint =
      "Chrome could not start. If this runs inside an agent's sandbox, run this command outside it " +
      "(approve it when the agent asks), or run it yourself in a normal terminal. The page itself is built; only the checks need Chrome.";
    throw new Error(`${e?.message ?? e}\n${hint}`, { cause: e });
  }
}

/**
 * Open a built Studio page. Collects console errors and uncaught exceptions into `errors`.
 * @returns {Promise<{ page: import("puppeteer-core").Page, errors: string[] }>}
 */
export async function openStudio(browser, file, { width = 1280, height = 720, scale = 1, hash = "" } = {}) {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(`exception: ${e.message ?? e}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console: ${m.text()}`);
  });
  await page.setViewport({ width, height, deviceScaleFactor: scale });
  const base = file.startsWith("http") || file.startsWith("file:") ? file : pathToFileURL(resolve(file)).href;
  await page.goto(base + (hash ? `#${hash}` : ""), { waitUntil: "load" });
  await page.waitForFunction(() => Boolean(window.__studio), { timeout: 20000 });
  await page.evaluate(() => document.fonts.ready);
  return { page, errors };
}

/** Wait for `frames` animation frames (lets camera moves, reveals and callouts settle). */
export const settle = (page, frames = 2) =>
  page.evaluate(
    (n) =>
      new Promise((done) => {
        let left = n;
        const tick = () => (--left <= 0 ? done() : requestAnimationFrame(tick));
        requestAnimationFrame(tick);
      }),
    frames,
  );

/** Wait `ms` of wall-clock time inside the page. */
export const pause = (page, ms) => page.evaluate((d) => new Promise((r) => setTimeout(r, d)), ms);
