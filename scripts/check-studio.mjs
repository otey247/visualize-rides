#!/usr/bin/env node
// The Chrome gate. Opens a built ride explainer in headless Chrome and refuses to pass it unless the
// page is correct as a product: every step lands, every id resolves, labels sit clear of each other
// and of the HUD, telemetry and the trace chart carry real numbers, sliders and presets actually
// change the model, the challenge starts unsolved and can be solved, and nothing throws.
//
//   node scripts/check-studio.mjs dist/<slug>.html [--shots <dir>] [--no-shots] [--json]
//
// On success it writes four review screenshots and a stamp (<shots>/.studio-check.json) carrying the
// SHA-256 of the page. scripts/studio-review.mjs will not brief reviewers without a matching stamp.
//
// Pattern adapted from the Studio gate of Visualize (MIT, © 2026 Aaryan); rewritten for the ride
// engine: audits run at 1× so software-rendered Chrome stays fast, only the screenshots are 2×.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { shownLength, unfilledKeys } from "../src/studio/live-text.mjs";

export const STAMP_NAME = ".studio-check.json";
export const SHOT_NAMES = ["step0-light.png", "step0-dark.png", "mid-focus.png", "final-step.png"];
export const VIEWPORTS = [
  { label: "desktop 1280×720", width: 1280, height: 720 },
  { label: "compact 1024×700", width: 1024, height: 700 },
];
export const LIMITS = {
  minSteps: 4,
  maxSteps: 9,
  maxCallouts: 2,
  tabChars: 16,
  titleChars: 64,
  narrationMin: 60,
  narrationMax: 340,
  calloutChars: 36,
};

const COPY_BAN_RE = /\u2014|\p{Extended_Pictographic}/u;

/** Every string the page shows a viewer, as [where, text] pairs. */
export function viewerCopy(config) {
  const out = [
    ["title", config?.title],
    ["about", config?.about],
  ];
  for (const v of config?.variants ?? []) out.push([`preset "${v.name}"`, v.label]);
  for (const c of config?.controls ?? []) out.push([`control "${c.id}"`, c.label]);
  for (const t of config?.telemetry ?? []) out.push([`telemetry "${t.id}"`, t.label]);
  (config?.steps ?? []).forEach((s, k) => {
    out.push([`step ${k} tab`, s.tab], [`step ${k} title`, s.title], [`step ${k} narration`, s.narration]);
    for (const c of s.callouts ?? []) out.push([`step ${k} callout`, c.label]);
    if (s.tryOut) out.push([`step ${k} challenge prompt`, s.tryOut.prompt], [`step ${k} challenge success text`, s.tryOut.successText]);
  });
  return out;
}

const BAD_VALUE_RE = /(^\s*$)|\bNaN\b|\bundefined\b|\bnull\b|Infinity|\[object |^\s*\?+\s*$/;

/** True for a telemetry / readout string that is blank or carries a broken number. */
export function isBadValue(value) {
  return BAD_VALUE_RE.test(String(value ?? ""));
}

export function boxesOverlap(a, b, pad = 0) {
  return !(a.x + a.w + pad <= b.x || b.x + b.w + pad <= a.x || a.y + a.h + pad <= b.y || b.y + b.h + pad <= a.y);
}

/** Callout chips that intrude more than `tolerance` px into a HUD rectangle. */
export function checkCalloutChromeOverlap(callouts, chromeRects, tolerance = 2) {
  const conflicts = [];
  for (const box of callouts ?? []) {
    if (!box || !(box.w > 0) || !(box.h > 0)) continue;
    for (const chrome of chromeRects ?? []) {
      if (!chrome || !(chrome.w > 0) || !(chrome.h > 0)) continue;
      const ox = Math.min(box.x + box.w, chrome.x + chrome.w) - Math.max(box.x, chrome.x);
      const oy = Math.min(box.y + box.h, chrome.y + chrome.h) - Math.max(box.y, chrome.y);
      if (ox > tolerance && oy > tolerance) {
        conflicts.push(`callout "${box.label ?? box.target}" overlaps ${chrome.name} by ${Math.round(ox)}×${Math.round(oy)} px`);
      }
    }
  }
  return conflicts;
}

/** Keys whose default differs between variants — the keys a variant "owns". */
export function computeVariantKeys(variants) {
  if (!Array.isArray(variants) || variants.length < 2) return [];
  const all = new Set();
  for (const v of variants) for (const k of Object.keys(v?.defaults ?? {})) all.add(k);
  const first = variants[0]?.defaults ?? {};
  return [...all].filter((k) => variants.some((v) => v?.defaults?.[k] !== first[k]));
}

/** Paths of non-finite numbers inside a QA snapshot (the Director reports them as strings). */
export function findNonFinite(value, path = "sim", out = []) {
  if (typeof value === "string" && /^(NaN|-?Infinity)$/.test(value)) out.push(path);
  else if (typeof value === "number" && !Number.isFinite(value)) out.push(path);
  else if (Array.isArray(value)) value.forEach((v, i) => findNonFinite(v, `${path}[${i}]`, out));
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) findNonFinite(v, `${path}.${k}`, out);
  return out;
}

/** Pull the embedded STUDIO_CONFIG out of a built page. */
export function parseStudioConfigFromHtml(html) {
  if (typeof html !== "string") return null;
  const marker = "const STUDIO_CONFIG = ";
  const start = html.indexOf(marker);
  if (start < 0) return null;
  const end = html.indexOf("\n", start);
  const json = html.slice(start + marker.length, end < 0 ? undefined : end).replace(/;\s*$/, "");
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/**
 * Where a page's review screenshots live. In this repo: <repo>/shots/<slug> for <repo>/dist/<slug>.html.
 * For a ride folder elsewhere (<dir>/dist/<slug>.html beside <dir>/model.mjs): <dir>/shots.
 */
export function defaultShotsDir(htmlPath) {
  const abs = resolve(htmlPath);
  const root = resolve(abs, "../..");
  return existsSync(join(root, "model.mjs")) ? join(root, "shots") : join(root, "shots", basename(abs, ".html"));
}

/**
 * Static audit of the storyboard — everything that can be judged without a browser.
 * @param {object} config   STUDIO_CONFIG
 * @param {{ registeredIds?: string[], cameraPresets?: string[] }} [scene]
 * @returns {{ failures: string[], warnings: string[] }}
 */
export function auditStoryboard(config, scene = {}) {
  const failures = [];
  const warnings = [];
  const steps = Array.isArray(config?.steps) ? config.steps : [];
  if (steps.length < LIMITS.minSteps) failures.push(`storyboard has ${steps.length} steps; a ride explainer needs at least ${LIMITS.minSteps}`);
  if (steps.length > LIMITS.maxSteps) failures.push(`storyboard has ${steps.length} steps; keep it to ${LIMITS.maxSteps} or fewer`);
  if (!String(config?.title ?? "").trim()) failures.push("page has no title");
  if (config?.draft) failures.push(`page is still a draft (${config.draft}). Rewrite the storyboard, then delete the \`draft\` line in build.mjs`);

  // House writing rules for everything a viewer reads: no em dashes and no emoji.
  // docs/ux-review.md records why; references/studio-director.md has the full copy rules.
  for (const [where, text] of viewerCopy(config)) {
    if (COPY_BAN_RE.test(String(text ?? ""))) failures.push(`${where}: "${String(text).slice(0, 48)}" uses an em dash or an emoji; write it in plain words`);
  }

  const ids = scene.registeredIds ? new Set(scene.registeredIds) : null;
  const presets = scene.cameraPresets ? new Set(scene.cameraPresets) : null;
  const variantKeys = new Set(computeVariantKeys(config?.variants));
  const controlIds = new Set((config?.controls ?? []).map((c) => c.id));
  const tabs = new Set();
  let tryOuts = 0;

  steps.forEach((s, k) => {
    const at = `step ${k}`;
    if (!String(s.tab ?? "").trim()) failures.push(`${at}: missing tab label`);
    if (String(s.tab ?? "").length > LIMITS.tabChars) failures.push(`${at}: tab "${s.tab}" is longer than ${LIMITS.tabChars} characters`);
    if (tabs.has(s.tab)) failures.push(`${at}: duplicate tab "${s.tab}"`);
    tabs.add(s.tab);
    if (String(s.title ?? "").length > LIMITS.titleChars) failures.push(`${at}: title is longer than ${LIMITS.titleChars} characters`);
    const narration = String(s.narration ?? "").trim();
    const shown = shownLength(narration);
    if (shown < LIMITS.narrationMin) failures.push(`${at}: narration is too short (${shown} chars) to explain anything`);
    if (shown > LIMITS.narrationMax) failures.push(`${at}: narration is ${shown} chars; keep it under ${LIMITS.narrationMax} so the caption fits`);
    if (isBadValue(narration)) failures.push(`${at}: narration contains a broken value`);

    const raw = typeof s.rawCalloutCount === "number" ? s.rawCalloutCount : (s.callouts ?? []).length;
    if (raw > LIMITS.maxCallouts) failures.push(`${at}: ${raw} callouts declared; the label budget is ${LIMITS.maxCallouts} per step`);
    for (const c of s.callouts ?? []) {
      if (!String(c.label ?? "").trim()) failures.push(`${at}: callout on "${c.target}" has no label`);
      if (shownLength(c.label) > LIMITS.calloutChars) failures.push(`${at}: callout "${c.label}" is longer than ${LIMITS.calloutChars} characters`);
      if (ids && !ids.has(c.target)) failures.push(`${at}: callout target "${c.target}" is not a registered part`);
    }
    for (const id of s.focus ?? []) if (ids && !ids.has(id)) failures.push(`${at}: focus id "${id}" is not a registered part`);
    for (const id of s.reveal ?? []) if (ids && !ids.has(id)) failures.push(`${at}: reveal id "${id}" is not a registered part`);
    for (const id of Object.keys(s.accents ?? {})) if (ids && !ids.has(id)) failures.push(`${at}: accent id "${id}" is not a registered part`);
    for (const id of s.focus ?? []) {
      if (Array.isArray(s.reveal) && !s.reveal.includes(id)) failures.push(`${at}: focus id "${id}" is hidden by this step's reveal list`);
    }
    for (const c of s.callouts ?? []) {
      if (Array.isArray(s.reveal) && !s.reveal.includes(c.target)) failures.push(`${at}: callout target "${c.target}" is hidden by this step's reveal list`);
    }
    const preset = s.camera?.preset;
    if (presets && preset && !presets.has(preset)) failures.push(`${at}: camera preset "${preset}" does not exist`);
    for (const key of Object.keys(s.sim ?? {})) {
      if (variantKeys.has(key)) failures.push(`${at}: step.sim sets "${key}", which a variant owns, so the preset pill would show the wrong state`);
    }
    if (s.tryOut) {
      tryOuts += 1;
      if (!String(s.tryOut.prompt ?? "").trim()) failures.push(`${at}: tryOut has no prompt`);
      if (!String(s.tryOut.successText ?? "").trim()) warnings.push(`${at}: tryOut has no successText`);
    }
  });

  if (tryOuts === 0) failures.push('no step has a tryOut; every explainer ends with a verified "now you try"');
  if (tryOuts > 0 && controlIds.size === 0 && (config?.variants ?? []).length < 2) {
    failures.push("a tryOut exists but there are no sliders or presets to solve it with");
  }
  for (const c of config?.controls ?? []) {
    if (!(Number(c.max) > Number(c.min))) failures.push(`control "${c.id}": max must be greater than min`);
    if (!String(c.label ?? "").trim()) failures.push(`control "${c.id}": missing label`);
  }
  for (const t of config?.telemetry ?? []) {
    if (!String(t.label ?? "").trim()) failures.push(`telemetry "${t.id}": missing label`);
  }
  if ((config?.telemetry ?? []).length > 4) warnings.push("more than 4 telemetry readouts crowd the top bar");
  return { failures, warnings };
}

export const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

/**
 * Hash of everything a reviewer judged: the page with its recorded narration clips removed.
 * Embedding voice.json after review therefore keeps the review valid; any other change voids it.
 */
export function pageFingerprint(html) {
  const text = Buffer.isBuffer(html) ? html.toString("utf8") : String(html ?? "");
  const marker = "const STUDIO_CONFIG = ";
  const start = text.indexOf(marker);
  const config = parseStudioConfigFromHtml(text);
  if (start < 0 || !config) return sha256(text);
  const end = text.indexOf("\n", start);
  config.voice = null;
  return sha256(text.slice(0, start) + marker + JSON.stringify(config) + text.slice(end < 0 ? text.length : end));
}

// ------------------------------------------------------------------------------------------------
// Browser audit
// ------------------------------------------------------------------------------------------------

const snapshotInPage = () => {
  const visible = (el) => {
    if (!el || el.hidden) return false;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const chromeRects = [];
  for (const [sel, name] of [
    ["#sd-subtitle", "the caption"],
    ["#sd-challenge", "the challenge card"],
    [".sd-dock", "the dock"],
    ["#sd-tune", "the tune panel"],
    ["#sd-chart", "the trace chart"],
    [".sd-brand", "the title block"],
    ["#sd-steps", "the step pills"],
    [".sd-right", "the telemetry strip"],
  ]) {
    const el = document.querySelector(sel);
    if (visible(el)) {
      const r = el.getBoundingClientRect();
      chromeRects.push({ name, x: r.left, y: r.top, w: r.width, h: r.height });
    }
  }
  const chips = [...document.querySelectorAll(".sd-callout-chip")].map((el) => ({
    label: el.textContent,
    visible: el.dataset.visible === "true",
    clipped: el.scrollWidth > el.clientWidth + 1,
  }));
  const hud = {};
  for (const [sel, name] of [[".sd-right", "telemetry strip"], ["#sd-steps", "step pills"], [".sd-dock", "dock"], ["#sd-subtitle", "caption"], ["#sd-chart", "trace chart"]]) {
    const el = document.querySelector(sel);
    if (visible(el)) {
      const r = el.getBoundingClientRect();
      hud[name] = { x: r.left, y: r.top, w: r.width, h: r.height };
    }
  }
  return {
    state: window.__studio.state(),
    diag: window.__studio.diagnostics(),
    vw: window.innerWidth,
    vh: window.innerHeight,
    chromeRects,
    chips,
    hud,
    subtitle: document.getElementById("sd-subtitle-text")?.textContent ?? "",
    chartValues: [...document.querySelectorAll(".sd-chart-val")].map((el) => el.textContent),
  };
};

/** Compare simModel outputs in-page, ignoring big tables and anything that is not a plain scalar. */
const modelFingerprintInPage = (params, variant) => {
  const fn = globalThis.simModel;
  if (typeof fn !== "function") return null;
  const out = fn({ ...params }, variant, 0);
  const scalars = {};
  for (const [k, v] of Object.entries(out ?? {})) {
    if (typeof v === "number") scalars[k] = Number.isFinite(v) ? Number(v.toPrecision(6)) : String(v);
    else if (typeof v === "string" || typeof v === "boolean") scalars[k] = v;
  }
  return JSON.stringify(scalars);
};

async function canvasLooksAlive(page) {
  const el = await page.$("#studio-canvas");
  if (!el) return "missing #studio-canvas";
  const box = await el.boundingBox();
  if (!box || box.width < 400 || box.height < 300) return `canvas is too small (${Math.round(box?.width ?? 0)}×${Math.round(box?.height ?? 0)})`;
  const b64 = await el.screenshot({ encoding: "base64" });
  const res = await page.evaluate(async (png) => {
    const img = new Image();
    img.src = `data:image/png;base64,${png}`;
    await new Promise((ok, bad) => {
      img.onload = ok;
      img.onerror = bad;
    });
    const w = 160;
    const h = 100;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    let diff = 0;
    const buckets = new Set();
    for (let i = 0; i < d.length; i += 4) {
      if (Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) + Math.abs(d[i + 2] - d[2]) > 14) diff++;
      buckets.add(((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4));
    }
    return { ratio: diff / (w * h), buckets: buckets.size };
  }, b64);
  if (res.ratio < 0.01 || res.buckets < 4) return `canvas looks blank (${(res.ratio * 100).toFixed(1)}% of pixels differ from the background)`;
  return null;
}

async function auditViewport(browser, file, vp, config, lib) {
  const failures = [];
  const warnings = [];
  const fail = (msg) => failures.push(`[${vp.label}] ${msg}`);
  const rendered = []; // what each step actually shows, with live numbers filled in
  const { page, errors } = await lib.openStudio(browser, file, { width: vp.width, height: vp.height, scale: 1 });
  try {
    const contract = await page.evaluate(() => {
      const s = window.__studio;
      const need = ["seekStep", "setVariant", "setSim", "setTheme", "toggleControls", "state", "diagnostics"];
      return {
        missing: need.filter((fn) => typeof s?.[fn] !== "function"),
        scene: Boolean(globalThis.STUDIO_SCENE),
        model: typeof globalThis.simModel === "function",
        modelArity: typeof globalThis.simModel === "function" ? globalThis.simModel.length : 0,
      };
    });
    if (contract.missing.length) fail(`missing Studio contract: ${contract.missing.join(", ")}`);
    if (!contract.scene) fail("no STUDIO_SCENE was mounted");
    if (!contract.model) fail("no global simModel(params, variant, t)");
    else if (contract.modelArity < 3) fail("simModel must take (params, variant, t) so the Director runs it every frame");
    if (failures.length) return { failures, warnings, errors };

    await lib.pause(page, 500);
    const first = await page.evaluate(snapshotInPage);
    if (first.diag.engineKind !== "ride") fail(`scene controller reports engineKind "${first.diag.engineKind}"; use rideController() from the engine`);
    for (const e of first.diag.compileErrors ?? []) fail(`could not compile ${e.label}: ${e.message}`);
    const board = auditStoryboard(config, { registeredIds: first.diag.registeredIds ?? [], cameraPresets: first.diag.cameraPresets ?? [] });
    if (vp === VIEWPORTS[0]) {
      failures.push(...board.failures);
      warnings.push(...board.warnings);
    }

    const blank = await canvasLooksAlive(page);
    if (blank) fail(blank);

    // ---- Walk every step ----
    const steps = config.steps;
    const tryOutSteps = [];
    for (let k = 0; k < steps.length; k++) {
      await page.evaluate((i) => window.__studio.seekStep(i), k);
      await lib.pause(page, 1100); // camera move + reveal fade
      await lib.settle(page, 3);
      const snap = await page.evaluate(snapshotInPage);
      const at = `step ${k} (${steps[k].tab})`;
      if (snap.state.step !== k) fail(`${at}: seekStep landed on step ${snap.state.step}`);

      for (const t of snap.state.telemetry) if (isBadValue(t.value)) fail(`${at}: telemetry "${t.label}" shows "${t.value}"`);
      if (isBadValue(snap.subtitle)) fail(`${at}: caption is blank or broken`);
      const bad = findNonFinite(snap.state.sim);
      if (bad.length) fail(`${at}: simModel returned non-finite numbers at ${bad.slice(0, 4).join(", ")}`);
      for (const u of unfilledKeys(steps[k], snap.state.sim)) fail(`${at}: {${u.key}} in the ${u.where} is not a number the model returns`);
      rendered.push({ caption: snap.state.caption ?? snap.subtitle ?? "", labels: (snap.state.callouts ?? []).map((c) => c.label) });

      const declared = (steps[k].callouts ?? []).slice(0, LIMITS.maxCallouts);
      const shown = snap.state.callouts ?? [];
      if (shown.length < declared.length) {
        const have = new Set(shown.map((c) => c.target));
        fail(`${at}: callout on ${declared.filter((c) => !have.has(c.target)).map((c) => `"${c.target}"`).join(", ")} is off screen or hidden`);
      }
      for (const b of shown) {
        if (b.x < 0 || b.y < 0 || b.x + b.w > snap.vw || b.y + b.h > snap.vh) fail(`${at}: callout "${b.label}" leaves the viewport`);
        if (b.ax < 0 || b.ay < 0 || b.ax > snap.vw || b.ay > snap.vh) fail(`${at}: callout "${b.label}" points at something off screen`);
      }
      for (let i = 0; i < shown.length; i++) {
        for (let j = i + 1; j < shown.length; j++) {
          if (boxesOverlap(shown[i], shown[j], 2)) fail(`${at}: callouts "${shown[i].label}" and "${shown[j].label}" overlap`);
        }
      }
      for (const msg of checkCalloutChromeOverlap(shown, snap.chromeRects)) fail(`${at}: ${msg}`);
      for (const chip of snap.chips) if (chip.visible && chip.clipped) fail(`${at}: callout "${chip.label}" is clipped`);

      // HUD pieces must not collide with each other either.
      const hudNames = Object.keys(snap.hud);
      for (let i = 0; i < hudNames.length; i++) {
        for (let j = i + 1; j < hudNames.length; j++) {
          if (boxesOverlap(snap.hud[hudNames[i]], snap.hud[hudNames[j]], -2)) fail(`${at}: the ${hudNames[i]} overlaps the ${hudNames[j]}`);
        }
      }
      for (const name of hudNames) {
        const r = snap.hud[name];
        if (r.x < -1 || r.x + r.w > snap.vw + 1) fail(`${at}: the ${name} is wider than the window`);
      }

      const tr = snap.state.trace;
      if (tr) {
        if (!tr.visible || tr.rows === 0) fail(`${at}: sim.trace is set but the chart drew nothing`);
        for (const s of tr.series) {
          if (s.points !== tr.points) fail(`${at}: trace series "${s.id}" has ${s.points} points for ${tr.points} x values`);
          else if (s.finite < s.points * 0.6) fail(`${at}: trace series "${s.id}" is mostly empty`);
        }
        for (const v of snap.chartValues) if (isBadValue(v)) fail(`${at}: trace chart readout shows "${v}"`);
      }

      if (steps[k].tryOut) {
        tryOutSteps.push(k);
        if (!snap.state.challenge.active) fail(`${at}: tryOut card did not open`);
        if (snap.state.challenge.verified) fail(`${at}: the challenge is already solved on arrival`);
      }
    }

    // ---- Presets ----
    const variants = config.variants ?? [];
    const defaultVariant = variants[0]?.name ?? "default";
    await page.evaluate(() => window.__studio.seekStep(0));
    await lib.settle(page, 3);
    const baseParams = await page.evaluate(() => window.__studio.state().params);
    if (variants.length > 1) {
      const prints = [];
      for (const v of variants) {
        await page.evaluate((n) => window.__studio.setVariant(n), v.name);
        await lib.settle(page, 4);
        const snap = await page.evaluate(snapshotInPage);
        if (snap.state.variant !== v.name) fail(`preset "${v.label}": page stayed on "${snap.state.variant}"`);
        for (const t of snap.state.telemetry) if (isBadValue(t.value)) fail(`preset "${v.label}": telemetry "${t.label}" shows "${t.value}"`);
        const bad = findNonFinite(snap.state.sim);
        if (bad.length) fail(`preset "${v.label}": non-finite model output at ${bad.slice(0, 4).join(", ")}`);
        prints.push(await page.evaluate(modelFingerprintInPage, { ...baseParams, ...v.defaults }, v.name));
      }
      for (let i = 1; i < prints.length; i++) {
        if (prints[i] === prints[0]) fail(`preset "${variants[i].label}" gives exactly the same model output as "${variants[0].label}"`);
      }
      await page.evaluate((n) => window.__studio.setVariant(n), defaultVariant);
    }

    // ---- Sliders ----
    const controls = config.controls ?? [];
    for (const c of controls) {
      const values = [c.min, (c.min + c.max) / 2, c.max];
      const prints = [];
      for (const v of values) {
        await page.evaluate((patch) => window.__studio.setSim(patch), { [c.id]: v });
        await lib.settle(page, 3);
        const snap = await page.evaluate(snapshotInPage);
        for (const t of snap.state.telemetry) if (isBadValue(t.value)) fail(`slider "${c.label}" = ${v}: telemetry "${t.label}" shows "${t.value}"`);
        const bad = findNonFinite(snap.state.sim);
        if (bad.length) fail(`slider "${c.label}" = ${v}: non-finite model output at ${bad.slice(0, 4).join(", ")}`);
        prints.push(await page.evaluate(modelFingerprintInPage, { ...baseParams, [c.id]: v }, defaultVariant));
      }
      if (prints[0] === prints[2]) fail(`slider "${c.label}" changes nothing in the model`);
      await page.evaluate((patch) => window.__studio.setSim(patch), { [c.id]: baseParams[c.id] });
    }

    // ---- The challenge must be solvable with what is on screen ----
    if (vp === VIEWPORTS[0]) {
      for (const k of tryOutSteps) {
        let solved = false;
        const tries = [];
        for (const v of variants.length ? variants : [{ name: defaultVariant }]) tries.push({ variant: v.name, patch: null });
        for (const c of controls) {
          for (let q = 0; q <= 10; q++) tries.push({ variant: defaultVariant, patch: { [c.id]: c.min + ((c.max - c.min) * q) / 10 } });
        }
        for (const t of tries) {
          await page.evaluate(
            (step, variant, patch) => {
              window.__studio.seekStep(step);
              window.__studio.setVariant(variant);
              if (patch) window.__studio.setSim(patch);
            },
            k,
            t.variant,
            t.patch,
          );
          await lib.settle(page, 2);
          if (await page.evaluate(() => window.__studio.state().challenge.verified)) {
            solved = true;
            break;
          }
        }
        if (!solved) fail(`step ${k}: no single slider position or preset solves the challenge`);
        await page.evaluate((n) => {
          window.__studio.setVariant(n);
          window.__studio.seekStep(0);
        }, defaultVariant);
      }
    }

    // ---- Tune panel open: caption must clear it ----
    if (controls.length) {
      await page.evaluate(() => window.__studio.toggleControls(true));
      await lib.pause(page, 350);
      const snap = await page.evaluate(snapshotInPage);
      const tune = snap.chromeRects.find((r) => r.name === "the tune panel");
      const cap = snap.chromeRects.find((r) => r.name === "the caption");
      if (!tune) fail("Tune panel did not open");
      else if (cap && boxesOverlap(tune, cap, -2)) fail("the caption overlaps the open Tune panel");
      if (tune && (tune.x < 0 || tune.x + tune.w > snap.vw)) fail("the Tune panel is wider than the window");
      await page.evaluate(() => window.__studio.toggleControls(false));
    }

    // ---- Dark theme ----
    await page.evaluate(() => window.__studio.setTheme("dark"));
    await lib.settle(page, 3);
    const darkBlank = await canvasLooksAlive(page);
    if (darkBlank) fail(`dark theme: ${darkBlank}`);
    await page.evaluate(() => window.__studio.setTheme("light"));

    const end = await page.evaluate(() => window.__studio.diagnostics());
    for (const issue of end.runtimeIssues ?? []) fail(`runtime issue in ${issue.label}: ${issue.message}`);
  } catch (err) {
    fail(`audit crashed: ${err?.message ?? err}`);
  } finally {
    await page.close();
  }
  for (const e of [...new Set(errors)]) failures.push(`[${vp.label}] ${e}`);
  return { failures, warnings, errors, rendered };
}

async function shoot(browser, file, config, shotsDir, lib) {
  const { page } = await lib.openStudio(browser, file, { width: 1280, height: 720, scale: 2 });
  const steps = config.steps;
  const focusSteps = steps.map((s, i) => (s.focus?.length ? i : -1)).filter((i) => i > 0 && i < steps.length - 1);
  const mid = focusSteps.length ? focusSteps[Math.floor(focusSteps.length / 2)] : Math.floor(steps.length / 2);
  const plan = [
    { name: SHOT_NAMES[0], step: 0, theme: "light" },
    { name: SHOT_NAMES[1], step: 0, theme: "dark" },
    { name: SHOT_NAMES[2], step: mid, theme: "light" },
    { name: SHOT_NAMES[3], step: steps.length - 1, theme: "light" },
  ];
  const written = [];
  try {
    for (const shot of plan) {
      await page.evaluate(
        (k, theme) => {
          window.__studio.setTheme(theme);
          window.__studio.seekStep(k);
        },
        shot.step,
        shot.theme,
      );
      await lib.pause(page, 2600);
      await lib.settle(page, 2);
      const out = join(shotsDir, shot.name);
      await page.screenshot({ path: out });
      written.push({ file: out, step: shot.step, theme: shot.theme });
    }
  } finally {
    await page.close();
  }
  return written;
}

/**
 * True when the screenshots already in the shots folder were taken of this very page (ignoring
 * embedded narration audio), so a re-check can keep them — and the review locked to them.
 */
export function shotsAreCurrent(file, { shotsDir = null } = {}) {
  const abs = resolve(file);
  const dir = resolve(shotsDir ?? defaultShotsDir(abs));
  const stampPath = join(dir, STAMP_NAME);
  if (!existsSync(abs) || !existsSync(stampPath) || SHOT_NAMES.some((n) => !existsSync(join(dir, n)))) return false;
  try {
    return JSON.parse(readFileSync(stampPath, "utf8")).fingerprint === pageFingerprint(readFileSync(abs));
  } catch {
    return false;
  }
}

/**
 * Run the whole gate on one built page.
 * @returns {Promise<{ ok: boolean, failures: string[], warnings: string[], stampPath: string|null, shots: object[] }>}
 */
export async function checkStudio(file, { shotsDir = null, shots = true, keepShots = false, quiet = false } = {}) {
  const abs = resolve(file);
  if (!existsSync(abs)) throw new Error(`no such file: ${file}`);
  const html = readFileSync(abs);
  const config = parseStudioConfigFromHtml(html.toString("utf8"));
  if (!config) return { ok: false, failures: ["no STUDIO_CONFIG found. Is this a page built by buildStudio()?"], warnings: [], stampPath: null, shots: [] };
  const lib = await import("./lib/browser.mjs");
  const dir = resolve(shotsDir ?? defaultShotsDir(abs));
  const failures = [];
  const warnings = [];
  let written = [];
  let rendered = [];
  let unchanged = false;
  const browser = await lib.launch();
  const t0 = Date.now();
  try {
    for (const vp of VIEWPORTS) {
      const res = await auditViewport(browser, abs, vp, config, lib);
      failures.push(...res.failures);
      warnings.push(...res.warnings);
      if (vp === VIEWPORTS[0]) rendered = res.rendered ?? [];
      if (!quiet) console.log(`  ${res.failures.length ? "✗" : "✓"} ${vp.label}  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    }
    if (failures.length === 0 && shots && keepShots) {
      // Re-stamp a page whose only change is embedded narration: the reviewed screenshots stay.
      const prior = existsSync(join(dir, STAMP_NAME)) ? JSON.parse(readFileSync(join(dir, STAMP_NAME), "utf8")) : null;
      const missing = SHOT_NAMES.filter((n) => !existsSync(join(dir, n)));
      if (!prior || missing.length) failures.push(`--keep-shots needs an earlier full run in ${dir} (no stamp or screenshots there)`);
      else if (prior.fingerprint !== pageFingerprint(html)) failures.push("--keep-shots: the page changed in more than its narration audio. Run the full gate");
      else {
        written = (prior.shots ?? []).map(({ sha256: _, name, ...shot }) => ({ file: join(dir, name), ...shot }));
        // Byte-for-byte the page that was stamped before: leave the stamp alone, so a re-check
        // of a clean clone changes no file.
        unchanged = prior.sha256 === sha256(html) && Array.isArray(prior.rendered);
      }
    } else if (failures.length === 0 && shots) {
      mkdirSync(dir, { recursive: true });
      written = await shoot(browser, abs, config, dir, lib);
    }
  } finally {
    await browser.close();
  }
  let stampPath = null;
  if (failures.length === 0 && shots && unchanged) {
    stampPath = join(dir, STAMP_NAME);
  } else if (failures.length === 0 && shots) {
    stampPath = join(dir, STAMP_NAME);
    writeFileSync(
      stampPath,
      JSON.stringify(
        {
          page: basename(abs),
          sha256: sha256(html),
          fingerprint: pageFingerprint(html),
          checkedAt: new Date().toISOString(),
          steps: config.steps.length,
          viewports: VIEWPORTS.map((v) => v.label),
          warnings,
          shots: written.map(({ file, ...s }) => ({ name: basename(file), ...s, sha256: sha256(readFileSync(file)) })),
          rendered,
        },
        null,
        2,
      ) + "\n",
    );
  }
  return { ok: failures.length === 0, failures: [...new Set(failures)], warnings: [...new Set(warnings)], stampPath, shots: written };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith("--"));
  if (!file) {
    console.error("usage: node scripts/check-studio.mjs dist/<slug>.html [--shots <dir>] [--no-shots] [--keep-shots] [--json]");
    process.exit(2);
  }
  const si = args.indexOf("--shots");
  const json = args.includes("--json");
  if (!json) console.log(`Checking ${file}`);
  const res = await checkStudio(file, { shotsDir: si >= 0 ? args[si + 1] : null, shots: !args.includes("--no-shots"), keepShots: args.includes("--keep-shots"), quiet: json });
  if (json) {
    console.log(JSON.stringify(res, null, 2));
  } else {
    for (const w of res.warnings) console.log(`  ! ${w}`);
    for (const f of res.failures) console.log(`  ✗ ${f}`);
    if (res.ok) {
      console.log(`PASS  ${file}`);
      if (res.stampPath) console.log(`  stamp  ${res.stampPath}\n  shots  ${res.shots.map((s) => basename(s.file)).join(", ")}`);
    } else {
      console.log(`FAIL  ${file}  (${res.failures.length} problem${res.failures.length === 1 ? "" : "s"})`);
    }
  }
  process.exit(res.ok ? 0 : 1);
}
