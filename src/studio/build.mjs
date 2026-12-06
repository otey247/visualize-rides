// buildStudio() — one call that turns a ride folder (model.mjs + scene.mjs + a storyboard) into a
// standalone HTML explainer.
//
//   import { buildStudio } from "../../src/studio/build.mjs";
//   await buildStudio({
//     dir: import.meta.dirname,          // folder holding model.mjs, scene.mjs and (optionally) voice.json
//     slug: "lift-hill-coaster",         // output file name → dist/lift-hill-coaster.html
//     title, about, variants, controls, steps, telemetry,
//   });
//
// model.mjs must export `simModel(params, variant, t)`; scene.mjs must export `mount(canvas, ctx)`
// (or set globalThis.STUDIO_SCENE itself). Both are bundled with esbuild, so they can import the
// physics library and the engine freely.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { studioPage } from "./director.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(HERE, "../..");

async function bundle(entry, { globalName, footer, minify }) {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: "iife",
    globalName,
    platform: "browser",
    target: "es2020",
    minify,
    legalComments: "none",
    logLevel: "silent",
    footer: { js: footer },
  });
  return result.outputFiles[0].text;
}

/** Bundle a model module into a script that defines the global `simModel(params, variant, t)`. */
export async function bundleModel(entry, { minify = true } = {}) {
  return bundle(entry, {
    globalName: "__rideModel",
    minify,
    // A real three-argument function: the Director only runs time-driven models every frame.
    footer:
      'if (typeof __rideModel.simModel !== "function") throw new Error("model must export simModel(params, variant, t)");\n' +
      "globalThis.simModel = function simModel(params, variant, t) { return __rideModel.simModel(params, variant, t); };",
  });
}

/** Bundle a scene module into a script that sets `globalThis.STUDIO_SCENE`. */
export async function bundleScene(entry, { minify = true } = {}) {
  return bundle(entry, {
    globalName: "__rideScene",
    minify,
    footer:
      'if (!globalThis.STUDIO_SCENE && typeof __rideScene.mount === "function") globalThis.STUDIO_SCENE = { mount: __rideScene.mount };',
  });
}

/**
 * @param {object} o
 * @param {string} o.dir                 ride folder
 * @param {string} o.slug                output name
 * @param {string} [o.model="model.mjs"] model entry, relative to `dir`
 * @param {string} [o.scene="scene.mjs"] scene entry, relative to `dir`
 * @param {string} [o.outDir]            defaults to <repo>/dist, or <dir>/dist for a folder outside this repo
 * @param {boolean} [o.minify=true]
 * @param {boolean} [o.quiet=false]
 * Every other field is passed to studioPage(): title, about, hint, themeDefault, variants, controls,
 * steps, telemetry, speech, draft.
 * @returns {Promise<{ outPath: string, bytes: number, voiced: boolean }>}
 */
export async function buildStudio(o) {
  if (!o?.dir || !o?.slug) throw new Error("buildStudio needs { dir, slug }");
  const at = (file) => (isAbsolute(file) ? file : join(o.dir, file));
  const minify = o.minify !== false;
  const [modelSrc, engineBundle] = await Promise.all([
    bundleModel(at(o.model ?? "model.mjs"), { minify }),
    bundleScene(at(o.scene ?? "scene.mjs"), { minify }),
  ]);

  let voice = null;
  const voicePath = at(o.voice ?? "voice.json");
  if (existsSync(voicePath)) voice = JSON.parse(readFileSync(voicePath, "utf8"));

  const { dir, slug, model, scene, outDir, quiet, ...page } = o;
  delete page.minify;
  delete page.voice;
  const html = studioPage({ sceneId: slug, ...page, voice, modelSrc, engineBundle });
  // Rides inside this repo build to <repo>/dist; a ride folder anywhere else builds beside itself.
  const inRepo = resolve(o.dir).startsWith(REPO_ROOT + sep);
  const targetDir = outDir ?? (inRepo ? join(REPO_ROOT, "dist") : join(resolve(o.dir), "dist"));
  mkdirSync(targetDir, { recursive: true });
  const outPath = join(targetDir, `${slug}.html`);
  writeFileSync(outPath, html);
  if (!quiet) {
    console.log(`${outPath}  (${(html.length / 1024).toFixed(0)} KB${voice ? ", narrated" : ", captions + browser speech"})`);
  }
  return { outPath, bytes: html.length, voiced: Boolean(voice) };
}
