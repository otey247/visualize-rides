// The Director shell and the build step, checked without a browser.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, describe, it } from "node:test";
import { buildStudio, bundleModel, REPO_ROOT } from "./build.mjs";
import { directorCss, esc, studioPage } from "./director.mjs";
import { parseStudioConfigFromHtml } from "../../scripts/check-studio.mjs";

const TMP = mkdtempSync(join(tmpdir(), "ride-director-test-"));
after(() => rmSync(TMP, { recursive: true, force: true }));

const narration = "The chain hauls the train up at walking pace, and every metre it climbs is energy stored for later.";
const page = () => ({
  title: 'How a "Demo" Ride Works',
  about: "One line under the title",
  variants: [{ name: "warm", label: "Warm day", defaults: { rolling: 1.2 } }],
  controls: [{ id: "liftHeight", label: "Lift height", min: 24, max: 44, step: 1, unit: " m" }],
  telemetry: [{ id: "speed", label: "Speed", format: (sim) => `${Math.round(sim.speedKmh)} km/h` }],
  steps: [
    {
      tab: "The ride",
      title: "A train with no engine",
      narration,
      focus: ["train"],
      camera: { preset: "hero" },
      callouts: [
        { target: "train", label: "One" },
        { target: "train", label: "Two" },
        { target: "train", label: "Three" },
      ],
    },
    { tab: "Tune it", title: "Your turn", narration, sim: { phase: "ride" }, tryOut: { prompt: "Raise the lift.", check: (sim) => sim.hillG <= 0, successText: "Weightless." } },
  ],
});

describe("studioPage", () => {
  const html = studioPage({ ...page(), sceneId: "demo", modelSrc: "globalThis.simModel = function (p, v, t) { return {}; };", engineBundle: "/* scene */" });
  const config = parseStudioConfigFromHtml(html);

  it("is one self-contained document", () => {
    assert.match(html, /^<!doctype html>/);
    assert.doesNotMatch(html, /<script[^>]+src=/i, "no external scripts");
    assert.doesNotMatch(html, /<link[^>]+href=["']https?:/i, "no external stylesheets");
    assert.doesNotMatch(html, /url\(\s*["']?https?:/i, "no external fonts or images");
    assert.match(html, /@font-face/);
  });

  it("ships the live-number filler and keeps placeholders verbatim in the config", () => {
    const page = studioPage({
      title: "Live",
      steps: [{ tab: "Drop", title: "Drop", narration: "Reaching about {topSpeedKmh} km/h.", callouts: [{ target: "t", label: "{dropHeight} m drop" }] }],
      modelSrc: "",
      engineBundle: "",
    });
    assert.match(page, /function fillLive\(raw, sim, spoken\)/);
    const cfg = parseStudioConfigFromHtml(page);
    assert.equal(cfg.steps[0].narration, "Reaching about {topSpeedKmh} km/h.");
    assert.equal(cfg.steps[0].callouts[0].label, "{dropHeight} m drop");
  });

  it("escapes the title in markup and keeps it verbatim in the config", () => {
    assert.match(html, /<title>How a &quot;Demo&quot; Ride Works/);
    assert.equal(config.title, 'How a "Demo" Ride Works');
    assert.equal(esc(`<a href="x">&</a>`), "&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;");
  });

  it("carries the storyboard, presets and sliders", () => {
    assert.equal(config.sceneId, "demo");
    assert.equal(config.steps.length, 2);
    assert.deepEqual(config.variants[0].defaults, { rolling: 1.2 });
    assert.equal(config.controls[0].id, "liftHeight");
    assert.equal(config.steps[1].sim.phase, "ride");
    assert.equal(config.speech, true);
    assert.equal(config.voice, null);
    assert.equal(config.draft, null);
  });

  it("serializes check and format functions as source", () => {
    assert.match(config.steps[1].tryOut.checkSrc, /sim\.hillG <= 0/);
    assert.match(config.telemetry[0].formatSrc, /speedKmh/);
    assert.equal(typeof new Function(`return (${config.steps[1].tryOut.checkSrc})`)(), "function");
  });

  it("enforces the two-label budget but remembers how many were declared", () => {
    assert.equal(config.steps[0].callouts.length, 2);
    assert.equal(config.steps[0].rawCalloutCount, 3);
  });

  it("renders a tab per step and the controls the page needs", () => {
    assert.equal((html.match(/class="sd-step"/g) ?? []).length, 2);
    assert.match(html, /data-control="liftHeight"/);
    assert.match(html, /data-variant="warm"/);
    assert.match(html, /id="sd-challenge-btn"/);
    assert.match(html, /id="sd-chart"/);
  });

  it("exposes the QA handle and the ride controller contract", () => {
    assert.match(html, /window\.__studio\s*=/);
    for (const api of ["seekStep", "setVariant", "setSim", "setTheme", "toggleControls", "diagnostics"]) assert.match(html, new RegExp(`\\b${api}\\b`));
  });

  it("cannot be broken out of by text in the storyboard", () => {
    const evil = studioPage({ title: "x", steps: [{ tab: "a", title: "b", narration: "</script><script>alert(1)</script>" }], modelSrc: "", engineBundle: "" });
    assert.equal((evil.match(/<\/script>/g) ?? []).length, (html.match(/<\/script>/g) ?? []).length);
  });

  it("omits what a page does not use, and honours speech: false and draft", () => {
    const bare = studioPage({ title: "Bare", steps: [{ tab: "a", title: "b", narration }], speech: false, draft: "forked", modelSrc: "", engineBundle: "" });
    assert.doesNotMatch(bare, /id="sd-tune-btn"/);
    assert.doesNotMatch(bare, /id="sd-challenge-btn"/);
    const c = parseStudioConfigFromHtml(bare);
    assert.equal(c.speech, false);
    assert.equal(c.draft, "forked");
  });

  it("gives every control a name and keeps the shell's own copy plain", () => {
    // Everything outside the scripts and the stylesheet is the shell's markup and visible copy.
    const markup = html.replace(/<script>[\s\S]*<\/script>/, "").replace(/<style>[\s\S]*<\/style>/, "");
    assert.doesNotMatch(markup, /\u2014|\p{Extended_Pictographic}|[\u2713\u2714]/u);
    for (const button of markup.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? []) {
      const text = button.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, "").trim();
      assert.ok(text || /aria-label="[^"]+"/.test(button), `button has no accessible name: ${button.slice(0, 80)}`);
    }
    assert.match(markup, /<canvas[^>]*role="img"[^>]*aria-label="3D scale model: How a &quot;Demo&quot; Ride Works/);
    assert.match(markup, /aria-label="Step 01: [^"]+"/);
    assert.match(markup, /id="sd-tune-btn" aria-expanded="false"/);
    assert.match(markup, /id="sd-challenge-status" role="status"/);
    assert.doesNotMatch(markup, /aria-live/); // readings change every frame: they must not be announced
    assert.match(markup, /<noscript>/);
  });

  it("keeps page-wide keys to arrows and Space", () => {
    // Single-letter shortcuts fire while someone dictates or types (WCAG 2.1.4).
    assert.doesNotMatch(html, /e\.key === "[a-zA-Z]"/);
  });

  it("renders no subtitle or hint when a page gives none", () => {
    const plain = studioPage({ title: "Plain", hint: "", steps: [{ tab: "a", title: "b", narration }], modelSrc: "", engineBundle: "" });
    assert.doesNotMatch(plain, /class="sd-about"/);
    assert.doesNotMatch(plain, /class="sd-hint"/);
  });

  it("ships both themes in the stylesheet", () => {
    const css = directorCss();
    assert.match(css, /\[data-theme="dark"\]/);
    for (const accent of ["orange", "cobalt", "ember", "teal", "gold"]) assert.match(css, new RegExp(`--acc-${accent}`));
  });
});

describe("buildStudio", () => {
  const dir = join(TMP, "ride");
  const model = `export const DEFAULTS = { h: 10 };
export function simModel(params, variant, t) { return { h: params.h ?? 10, t }; }`;
  const scene = `export function mount(canvas, ctx) { return { engineKind: "ride", update() {}, dispose() {} }; }`;

  it("bundles a model into a real three-argument global", async () => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "model.mjs"), model);
    writeFileSync(join(dir, "scene.mjs"), scene);
    const src = await bundleModel(join(dir, "model.mjs"));
    const g = {};
    new Function("globalThis", src)(g);
    assert.equal(typeof g.simModel, "function");
    assert.equal(g.simModel.length, 3, "the Director only animates time-driven models");
    assert.deepEqual(g.simModel({ h: 4 }, "x", 2), { h: 4, t: 2 });
  });

  it("refuses a model with no simModel export", async () => {
    writeFileSync(join(dir, "empty.mjs"), "export const nothing = 1;");
    const src = await bundleModel(join(dir, "empty.mjs"));
    assert.throws(() => new Function("globalThis", src)({}), /must export simModel/);
  });

  it("writes one HTML file beside a ride folder that lives outside the repo", async () => {
    const res = await buildStudio({ dir, slug: "tmp-ride", quiet: true, ...page() });
    assert.equal(res.outPath, join(dir, "dist", "tmp-ride.html"));
    assert.equal(res.voiced, false);
    const html = readFileSync(res.outPath, "utf8");
    assert.equal(parseStudioConfigFromHtml(html).sceneId, "tmp-ride");
    assert.match(html, /STUDIO_SCENE/);
  });

  it("embeds voice.json when the folder has one", async () => {
    writeFileSync(join(dir, "voice.json"), JSON.stringify({ voice: "test", variants: { warm: [{ duration: 1, type: "audio/wav", audio: "AAAA", text: "hi" }, null] } }));
    const res = await buildStudio({ dir, slug: "tmp-voiced", quiet: true, ...page() });
    assert.equal(res.voiced, true);
    assert.equal(parseStudioConfigFromHtml(readFileSync(res.outPath, "utf8")).voice.voice, "test");
  });

  it("needs a folder and a slug", async () => {
    await assert.rejects(() => buildStudio({ slug: "x" }), /needs \{ dir, slug \}/);
  });

  it("knows where the repo is", () => {
    assert.equal(REPO_ROOT, resolve(import.meta.dirname, "../.."));
  });
});

it("a recorded clip that quotes live numbers is skipped once those numbers have moved", () => {
  const html = studioPage({
    title: "Demo",
    sceneId: "demo",
    steps: [{ tab: "One", title: "One", narration: "It reaches {topKmh} kilometres an hour, which is quick for a train with no engine." }],
    modelSrc: "",
    engineBundle: "",
  });
  assert.match(html, /typeof clip\.live === "string"/);
  assert.match(html, /fillLive\(p, state\.simOut\)\)\.join\("\|"\) !== clip\.live\) clip = null/);
});
