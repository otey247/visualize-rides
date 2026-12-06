// Ride Studio Director — the frameless page shell every ride explainer runs in.
// Build-time module emitting a standalone, zero-external-dependency HTML page.
//
//   import { studioPage } from "./director.mjs";
//   writeFileSync(out, studioPage({ ... }));
//
// Most scenes should call buildStudio() from ./build.mjs instead, which bundles the model and the
// scene and then calls studioPage().
//
// Adapted from the Director shell of Visualize (MIT, © 2026 Aaryan). Added for rides: the live
// trace chart, browser speech narration when no recorded voice is embedded, narration-length step
// timing, preset-default camera zoom and a slimmed QA state.
//
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { fillLive } from "./live-text.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const FONTS = join(HERE, "fonts");

const fontBase64 = (name) => readFileSync(join(FONTS, name)).toString("base64");

export function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeJson(data) {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function safeScript(src) {
  return String(src ?? "").replace(/<\/(script)/gi, "<\\/$1");
}

function stripExports(src) {
  return String(src ?? "").replace(
    /^\s*export\s+(?:default\s+)?(?=(?:async\s+)?(?:function|const|let|var|class)\b)/gm,
    "",
  );
}

/** Inlines Manrope & IBM Plex Mono woff2 fonts as base64 into director.css. */
export function directorCss() {
  return readFileSync(join(HERE, "director.css"), "utf8").replace(
    /\$\{font\("([^"]+)"\)\}/g,
    (_, file) => fontBase64(file),
  );
}

const ICONS = {
  prev: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2.5h1.8v11H3zM13.5 2.5v11L5.8 8z"/></svg>`,
  next: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M11.2 2.5H13v11h-1.8zM2.5 2.5v11L10.2 8z"/></svg>`,
  play: `<svg class="i-play" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.2 2.4v11.2L13.4 8z"/></svg>`,
  pause: `<svg class="i-pause" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5h2.8v11H4zM9.2 2.5H12v11H9.2z"/></svg>`,
  tune: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4h3.5a1.5 1.5 0 0 0 3 0H14v1.4H8.5a1.5 1.5 0 0 0-3 0H2V4zm0 6.6h6.5a1.5 1.5 0 0 0 3 0H14V12h-2.5a1.5 1.5 0 0 0-3 0H2v-1.4z"/></svg>`,
  reset: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.8a5.2 5.2 0 1 1-5 6.5h1.6A3.6 3.6 0 1 0 8 4.4v2.3L4.4 3.6 8 .5z"/></svg>`,
  sound: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 6.2h2.6l3.4-2.8v9.2L5.1 9.8H2.5z"/><path class="sd-sound-wave" d="M11 5.3a3.8 3.8 0 0 1 0 5.4M12.9 3.6a6.2 6.2 0 0 1 0 8.8"/></svg>`,
  check: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.8"/></svg>`,
  captions: `<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.8" y="3.4" width="12.4" height="9.2" rx="2"/><path d="M4.6 9.6h3M9.4 9.6h2M4.6 7h1.6M8 7h3.4"/></svg>`,
  theme: `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3.4"/><path d="M8 1.6v1.4M8 13v1.4M1.6 8H3M13 8h1.4M3.5 3.5l1 1M11.5 11.5l1 1M12.5 3.5l-1 1M4.5 11.5l-1 1"/></svg>`,
};

function normalizeSteps(steps) {
  return (Array.isArray(steps) ? steps : []).map((s, idx) => {
    const rawCallouts = Array.isArray(s?.callouts) ? s.callouts : [];
    // HARD LABEL BUDGET: strictly cap at max 2 callouts per step in serialized output.
    const callouts = rawCallouts.slice(0, 2).map((c) => ({
      target: String(c?.target ?? ""),
      label: String(c?.label ?? ""),
      ...(c?.place ? { place: String(c.place) } : {}),
    }));

    let tryOut = null;
    if (s?.tryOut && typeof s.tryOut === "object") {
      const fnSrc =
        typeof s.tryOut.checkSrc === "function"
          ? s.tryOut.checkSrc.toString()
          : typeof s.tryOut.check === "function"
            ? s.tryOut.check.toString()
            : s.tryOut.checkSrc != null
              ? String(s.tryOut.checkSrc)
              : "() => false";
      tryOut = {
        prompt: String(s.tryOut.prompt ?? ""),
        successText: String(s.tryOut.successText ?? ""),
        checkSrc: fnSrc,
      };
    }

    return {
      step: typeof s?.step === "number" ? s.step : idx,
      tab: String(s?.tab ?? `Step ${idx + 1}`),
      title: String(s?.title ?? s?.tab ?? `Step ${idx + 1}`),
      narration: String(s?.narration ?? ""),
      focus: Array.isArray(s?.focus) ? s.focus.map(String) : null,
      accents: s?.accents && typeof s.accents === "object" ? { ...s.accents } : null,
      reveal: Array.isArray(s?.reveal) ? s.reveal.map(String) : null,
      camera: s?.camera && typeof s.camera === "object"
        ? { preset: String(s.camera.preset ?? "hero"), zoom: s.camera.zoom != null ? Number(s.camera.zoom) : null }
        : { preset: "hero", zoom: null },
      sim: s?.sim && typeof s.sim === "object" ? { ...s.sim } : {},
      rawCalloutCount: rawCallouts.length,
      callouts,
      tryOut,
    };
  });
}

function normalizeTelemetry(telemetry) {
  return (Array.isArray(telemetry) ? telemetry : []).map((t) => ({
    id: String(t?.id ?? ""),
    label: String(t?.label ?? t?.id ?? ""),
    formatSrc:
      typeof t?.formatSrc === "function"
        ? t.formatSrc.toString()
        : typeof t?.format === "function"
          ? t.format.toString()
          : t?.formatSrc != null
            ? String(t.formatSrc)
            : null,
  }));
}

function normalizeVariants(variants) {
  return (Array.isArray(variants) ? variants : []).map((v) => ({
    name: String(v?.name ?? "default"),
    label: String(v?.label ?? v?.name ?? "Default"),
    defaults: v?.defaults && typeof v.defaults === "object" ? { ...v.defaults } : {},
  }));
}

function normalizeControls(controls) {
  return (Array.isArray(controls) ? controls : []).map((c) => ({
    id: String(c?.id ?? ""),
    label: String(c?.label ?? c?.id ?? ""),
    min: Number(c?.min ?? 0),
    max: Number(c?.max ?? 1),
    step: Number(c?.step ?? 0.01),
    unit: String(c?.unit ?? ""),
  }));
}

// Browser-side Director runtime. Serialized via toString() into the standalone HTML page,
// so it must not reference any module-scoped identifiers outside its own body.
function directorRuntime(CONFIG, externalSimModel) {
  const $ = (id) => document.getElementById(id);
  const canvas = $("studio-canvas");
  const stepsNav = $("sd-steps");
  const telemetryEl = $("sd-telemetry");
  const themeBtn = $("sd-theme-btn");
  const soundBtn = $("sd-sound-btn");
  const calloutLayer = $("sd-callouts");
  const calloutSvg = $("sd-callout-svg");
  const challengeEl = $("sd-challenge");
  const challengePromptEl = $("sd-challenge-prompt");
  const challengeStatusEl = $("sd-challenge-status");
  const continueBtn = $("sd-continue-btn");
  const captionsBtn = $("sd-captions-btn");
  const freezeBtn = $("sd-freeze-btn");
  const chartBtn = $("sd-chart-btn");
  const noticeEl = $("sd-notice");
  const hintEl = $("sd-hint");
  const topEl = $("sd-top");
  const bottomEl = $("sd-bottom");
  const subtitleBox = $("sd-subtitle");
  const subtitleTextEl = $("sd-subtitle-text");
  const subProgressFill = $("sd-sub-progress-fill");
  const tunePanel = $("sd-tune");
  const tuneBtn = $("sd-tune-btn");
  const challengeBtn = $("sd-challenge-btn");
  const prevBtn = $("sd-prev");
  const playBtn = $("sd-play");
  const nextBtn = $("sd-next");
  const resetBtn = $("sd-reset-btn");
  const chartEl = $("sd-chart");
  const chartTitleEl = $("sd-chart-title");
  const chartRowsEl = $("sd-chart-rows");
  const chartFootEl = $("sd-chart-foot");

  const STEPS = CONFIG.steps || [];
  const VARIANTS = CONFIG.variants || [];
  const CONTROLS = CONFIG.controls || [];
  const TELEMETRY = CONFIG.telemetry || [];
  const VOICE = CONFIG.voice || null;

  // What the viewer can change to solve a challenge, named after the controls this page has.
  const HOW_TO_SOLVE =
    (CONTROLS.length && VARIANTS.length > 1
      ? "Change a preset or move a Tune slider."
      : CONTROLS.length
        ? "Move a Tune slider."
        : "Try another preset.") + " The ride model checks the result as you go.";

  const compileErrors = [];
  const runtimeIssues = [];
  const tryOutCompileErrors = new Set();

  const recordIssue = (kind, label, err) => {
    const message = err && typeof err === "object" && "message" in err ? String(err.message) : String(err);
    if (runtimeIssues.length < 100) {
      runtimeIssues.push({ kind, label, message });
    }
    return message;
  };

  const compileFn = (src, fallback, label) => {
    if (!src) return fallback;
    try {
      const fn = new Function("return (" + src + ");")();
      if (typeof fn === "function") return fn;
      const msg = `Expression for ${label} did not evaluate to a function`;
      console.error("[studio] failed to compile " + label + ":", msg);
      compileErrors.push({ label, message: msg });
      recordIssue("compile", label, msg);
      return fallback;
    } catch (err) {
      console.error("[studio] failed to compile " + label + ":", err);
      const message = recordIssue("compile", label, err);
      compileErrors.push({ label, message });
      return fallback;
    }
  };

  const telemetryFns = TELEMETRY.map((t) =>
    compileFn(
      t.formatSrc,
      (sim) => (sim && sim[t.id] != null ? String(sim[t.id]) : ""),
      `telemetry:${t.id}`,
    ),
  );
  const tryOutFns = STEPS.map((s, idx) => {
    if (!s.tryOut) return null;
    const beforeCount = compileErrors.length;
    const fn = compileFn(s.tryOut.checkSrc, () => false, `tryOut:step${idx}`);
    if (compileErrors.length > beforeCount) {
      tryOutCompileErrors.add(idx);
    }
    return fn;
  });

  // Identify keys whose values differ across variants so variant choice persists across steps.
  const variantKeys = new Set();
  if (VARIANTS.length > 1) {
    const allKeys = new Set();
    for (const v of VARIANTS) {
      for (const k of Object.keys(v.defaults || {})) allKeys.add(k);
    }
    for (const k of allKeys) {
      const first = VARIANTS[0].defaults?.[k];
      if (VARIANTS.some((v) => v.defaults?.[k] !== first)) variantKeys.add(k);
    }
  }

  const getVariantObj = (name) =>
    VARIANTS.find((v) => v.name === name) || VARIANTS[0] || { name: "default", label: "Default", defaults: {} };

  const initialVariant = VARIANTS[0]?.name || "default";
  const state = {
    step: 0,
    variant: initialVariant,
    theme: CONFIG.themeDefault === "dark" ? "dark" : "light",
    playing: false,
    soundOn: true,
    controlsOpen: false,
    captionsCollapsed: false,
    challengeDismissed: false,
    // The ride keeps moving unless the viewer freezes it or their system asks for less motion.
    frozen: Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches),
    // On a narrow window the chart would cover the model, so it starts closed there.
    chartOpen: (window.innerWidth || 1280) > 720,
    verifiedSteps: new Set(),
    userTouched: new Set(),
    params: { ...(VARIANTS[0]?.defaults || {}), ...(STEPS[0]?.sim || {}) },
    simOut: {},
    telemetrySnapshot: [],
    calloutBoxes: [],
  };

  let controller = null;
  let audioEl = null;
  let speech = null;
  let silentTimerStart = 0;
  let silentDuration = 5.5;
  const speechAvailable =
    CONFIG.speech !== false &&
    typeof window.speechSynthesis !== "undefined" &&
    typeof window.SpeechSynthesisUtterance === "function";

  // Narration may mark a reading as `[shown|spoken]`, e.g. `[LSM|L S M]`: captions print the first
  // half, a voice reads the second.
  const PAIR_RE = /\[([^\]|]+)\|([^\]]+)\]/g;
  const shownText = (raw) => String(raw || "").replace(PAIR_RE, "$1");
  const spokenText = (raw) => String(raw || "").replace(PAIR_RE, "$2");

  // Steps with no recorded clip run for about as long as the narration takes to read.
  function estimateDuration(text) {
    const words = String(text || "").trim().split(/\s+/).filter(Boolean).length;
    return Math.max(4.5, words / 2.6 + 1.5);
  }
  let lastFrameTime = performance.now();
  // Ride time stops while the ride is frozen; wall time does not.
  let frozenAt = state.frozen ? lastFrameTime : 0;
  let frozenTotal = 0;
  const rideNow = (now = performance.now()) => (state.frozen ? frozenAt : now) - frozenTotal;
  let stepStartTime = rideNow(lastFrameTime);
  let hudTop = 108;
  let calloutNodes = [];
  const loggedStepErrors = new Set();

  function logStepError(key, prefix, err) {
    if (loggedStepErrors.has(key)) return;
    loggedStepErrors.add(key);
    console.error(prefix, err);
    recordIssue("runtime", key, err);
  }

  function getSimFn() {
    return typeof externalSimModel === "function"
      ? externalSimModel
      : typeof globalThis.simModel === "function"
        ? globalThis.simModel
        : null;
  }

  function runSim(params, variantName, t = 0, throttlePerStep = false) {
    const fn = getSimFn();
    if (!fn) return { ...params };
    try {
      const out = fn({ ...params }, variantName, t);
      return out && typeof out === "object" ? out : { ...params };
    } catch (err) {
      if (throttlePerStep) {
        logStepError("simModel", "[studio] simModel threw:", err);
      } else {
        console.error("[studio] simModel threw:", err);
        recordIssue("runtime", "simModel", err);
      }
      return { ...params };
    }
  }

  function formatControlValue(ctrl, val) {
    const num = Number(val);
    if (!Number.isFinite(num)) return "";
    const stepStr = String(ctrl.step || 1);
    const decimals = stepStr.includes(".") ? stepStr.split(".")[1].length : 0;
    const isPercent01 = ctrl.unit === "%" && ctrl.max <= 1.0001 && ctrl.min >= 0;
    if (isPercent01) return `${Math.round(num * 100)}%`;
    const formatted =
      decimals > 0
        ? num.toFixed(Math.min(decimals, 2)).replace(/\.0+$/, "").replace(/(\.\d*[1-9])0+$/, "$1")
        : String(Math.round(num));
    return ctrl.unit ? `${formatted}${ctrl.unit}` : formatted;
  }

  function getVoiceClip(stepIdx, variantName) {
    if (!VOICE) return null;
    const map = VOICE.variants && typeof VOICE.variants === "object" ? VOICE.variants : VOICE;
    const list =
      (Array.isArray(map?.[variantName]) && map[variantName]) ||
      (Array.isArray(map?.[VARIANTS[0]?.name]) && map[VARIANTS[0]?.name]) ||
      (Array.isArray(VOICE) ? VOICE : null) ||
      (map && typeof map === "object" ? Object.values(map).find((v) => Array.isArray(v)) : null);
    if (!list) return null;
    return list[stepIdx] || null;
  }

  function stopAudio() {
    if (audioEl) {
      try {
        audioEl.pause();
        audioEl.onended = null;
        audioEl.onerror = null;
        audioEl.src = "";
      } catch {}
      audioEl = null;
    }
    if (speech) {
      const s = speech;
      speech = null;
      try {
        s.utter.onstart = null;
        s.utter.onend = null;
        s.utter.onerror = null;
        window.speechSynthesis.cancel();
      } catch {}
    }
  }

  function setProgress(ratio) {
    const clamped = Math.max(0, Math.min(1, Number(ratio) || 0));
    if (subProgressFill) subProgressFill.style.width = `${(clamped * 100).toFixed(1)}%`;
  }

  function updateThemeUI() {
    document.documentElement.dataset.theme = state.theme;
    document.body.dataset.theme = state.theme;
    if (themeBtn) {
      const label = themeBtn.querySelector("span");
      if (label) label.textContent = state.theme === "dark" ? "Theme: dark" : "Theme: light";
    }
  }

  function updateSoundUI() {
    if (!soundBtn) return;
    soundBtn.dataset.on = String(state.soundOn);
    const label = soundBtn.querySelector("span");
    if (label) label.textContent = state.soundOn ? "Sound: on" : "Sound: off";
    const wave = soundBtn.querySelector(".sd-sound-wave");
    if (wave) wave.style.display = state.soundOn ? "" : "none";
  }

  function updateFreezeUI() {
    if (freezeBtn) freezeBtn.setAttribute("aria-pressed", String(state.frozen));
  }

  function setFrozen(on) {
    const next = Boolean(on);
    if (next === state.frozen) return;
    const now = performance.now();
    if (next) frozenAt = now;
    else frozenTotal += now - frozenAt;
    state.frozen = next;
    updateFreezeUI();
  }

  function setChartOpen(open) {
    state.chartOpen = Boolean(open);
    if (chartBtn) chartBtn.setAttribute("aria-pressed", String(state.chartOpen));
    updateChart();
    layoutCallouts();
  }

  // The cards under the top bar start where the bar ends, however many rows it wraps to.
  function measureChrome() {
    if (!topEl) return;
    const next = Math.max(108, Math.ceil(topEl.getBoundingClientRect().bottom) + 12);
    if (next !== hudTop) {
      hudTop = next;
      document.documentElement.style.setProperty("--hud-top", `${hudTop}px`);
    }
  }

  function showNotice(text) {
    if (!noticeEl) return;
    noticeEl.textContent = text;
    noticeEl.hidden = !text;
  }

  function updatePlayUI() {
    if (!playBtn) return;
    playBtn.dataset.playing = String(state.playing);
    playBtn.setAttribute("aria-label", state.playing ? "Pause narration" : "Play narration");
    playBtn.title = state.playing ? "Pause narration (Space)" : "Play narration (Space)";
    const label = playBtn.querySelector(".sd-play-label");
    if (label) label.textContent = state.playing ? "Pause" : "Play";
  }

  function syncSlidersFromParams() {
    if (!tunePanel) return;
    for (const ctrl of CONTROLS) {
      const input = tunePanel.querySelector(`input[data-control="${ctrl.id}"]`);
      const out = tunePanel.querySelector(`[data-control-val="${ctrl.id}"]`);
      const val = state.params[ctrl.id];
      if (input && val != null) {
        input.value = String(val);
        input.setAttribute("aria-valuetext", formatControlValue(ctrl, val));
      }
      if (out && val != null) out.textContent = formatControlValue(ctrl, val);
    }
  }

  function syncVariantButtons() {
    for (const btn of document.querySelectorAll(".sd-variant-btn")) {
      btn.setAttribute("aria-pressed", String(btn.dataset.variant === state.variant));
    }
  }

  function syncStepPills() {
    if (!stepsNav) return;
    for (const btn of stepsNav.querySelectorAll(".sd-step")) {
      const idx = Number(btn.dataset.step);
      if (idx === state.step) btn.setAttribute("aria-current", "step");
      else btn.removeAttribute("aria-current");
    }
  }

  // "-0.0 g" is a rounding artefact, not a reading: show "0.0 g".
  const noMinusZero = (text) => String(text).replace(/(^|[^\d.])[-\u2212](0(?:\.0+)?)(?![\d.])/g, "$1$2");

  function updateTelemetry(throttlePerStep = false) {
    if (!telemetryEl) return;
    const snap = [];
    for (let i = 0; i < TELEMETRY.length; i++) {
      const item = TELEMETRY[i];
      let val = "";
      try {
        const res = telemetryFns[i](state.simOut, state.params, state.variant);
        val = res == null ? "" : noMinusZero(String(res));
      } catch (err) {
        if (throttlePerStep) {
          logStepError(
            `telemetry:${item.id}`,
            "[studio] telemetry formatter threw (" + item.id + "):",
            err,
          );
        } else {
          console.error("[studio] telemetry formatter threw (" + item.id + "):", err);
          recordIssue("runtime", `telemetry:${item.id}`, err);
        }
        val = "";
      }
      snap.push({ id: item.id, label: item.label, value: val });
    }
    const unchanged =
      snap.length === state.telemetrySnapshot.length &&
      snap.every((s, idx) => s.value === state.telemetrySnapshot[idx]?.value);
    if (unchanged && state.telemetrySnapshot.length > 0) return;

    const frag = document.createDocumentFragment();
    for (const item of snap) {
      const span = document.createElement("span");
      span.className = "sd-tel-item";
      const lbl = document.createElement("span");
      lbl.className = "sd-tel-label";
      lbl.textContent = item.label;
      const num = document.createElement("span");
      num.className = "sd-tel-val";
      num.textContent = item.value;
      span.append(lbl, num);
      frag.appendChild(span);
    }
    telemetryEl.replaceChildren(frag);
    state.telemetrySnapshot = snap;
  }

  function updateSubtitle() {
    const step = STEPS[state.step];
    const clip = getVoiceClip(state.step, state.variant);
    const text = (clip && clip.text) || fillLive(shownText(step?.narration), state.simOut) || step?.title || "";
    if (subtitleTextEl && subtitleTextEl.textContent !== text) subtitleTextEl.textContent = text;
    if (subtitleBox) subtitleBox.hidden = state.captionsCollapsed || !text;
    if (captionsBtn) {
      captionsBtn.dataset.on = String(!state.captionsCollapsed);
      const label = captionsBtn.querySelector("span");
      if (label) label.textContent = state.captionsCollapsed ? "Captions: off" : "Captions: on";
    }
  }

  function evaluateChallenge(throttlePerStep = false) {
    const step = STEPS[state.step];
    const tryOut = step?.tryOut;
    const hasTryOut = Boolean(tryOut);

    const cardOpen = hasTryOut && !state.challengeDismissed;
    if (challengeBtn) {
      // On a challenge step the button shows or hides the card. Anywhere else it goes to the challenge.
      const label = !hasTryOut ? "Go to the challenge step" : cardOpen ? "Hide the challenge" : "Show the challenge";
      if (challengeBtn.getAttribute("aria-label") !== label) challengeBtn.setAttribute("aria-label", label);
      if (hasTryOut) challengeBtn.setAttribute("aria-expanded", String(cardOpen));
      else challengeBtn.removeAttribute("aria-expanded");
    }
    if (!challengeEl) return;

    if (!hasTryOut) {
      challengeEl.hidden = true;
      challengeEl.dataset.verified = "false";
      return;
    }

    let ok = state.verifiedSteps.has(state.step);
    if (!ok && tryOutFns[state.step]) {
      try {
        ok = Boolean(tryOutFns[state.step](state.simOut, state.params, state.variant));
      } catch (err) {
        if (throttlePerStep) {
          logStepError(`tryOut:step${state.step}`, "[studio] tryOut check threw:", err);
        } else {
          console.error("[studio] tryOut check threw:", err);
          recordIssue("runtime", `tryOut:step${state.step}`, err);
        }
        ok = false;
      }
      if (ok) state.verifiedSteps.add(state.step);
    }

    if (challengeEl.hidden === cardOpen) challengeEl.hidden = !cardOpen;
    challengeEl.dataset.verified = String(ok);
    const promptText = fillLive(tryOut.prompt, state.simOut);
    if (challengePromptEl && challengePromptEl.textContent !== promptText) challengePromptEl.textContent = promptText;
    if (challengeStatusEl) {
      const statusText = ok
        ? fillLive(tryOut.successText, state.simOut) || "Target reached. The ride model confirms it."
        : HOW_TO_SOLVE;
      if (challengeStatusEl.textContent !== statusText) challengeStatusEl.textContent = statusText;
    }
    if (continueBtn) {
      continueBtn.textContent = state.step < STEPS.length - 1 ? "Next step" : "Close";
    }
  }

  function recomputeSim(syncSceneNow) {
    const elapsedSec = Math.max(0, (rideNow() - stepStartTime) / 1000);
    state.simOut = runSim(state.params, state.variant, elapsedSec);
    updateSubtitle(); // captions may quote live numbers
    updateTelemetry();
    updateChart();
    evaluateChallenge();
    if (syncSceneNow && controller?.update) {
      try {
        controller.update(0, state.simOut, { ...state.params }, STEPS[state.step], { frozen: state.frozen });
      } catch (err) {
        logStepError("controller.update", "[studio] controller.update threw:", err);
      }
    }
  }

  // ---- Live Trace Chart (sim.trace) ----
  // A model may return `trace: { key, title, xLabel, x: number[], cursor, series: [{ id, label,
  // unit, digits, color, values: number[], refs?: [{ value, label }] }] }`. The curves are rebuilt
  // only when `key` or the arrays change; the cursor and the readouts follow every frame.
  const CHART_W = 240;
  const CHART_H = 44;
  let chartSig = null;
  let chartRows = [];

  function chartRange(series) {
    let lo = Infinity;
    let hi = -Infinity;
    for (const v of series.values) {
      if (!Number.isFinite(v)) continue;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    for (const r of series.refs || []) {
      if (!Number.isFinite(r?.value)) continue;
      if (r.value < lo) lo = r.value;
      if (r.value > hi) hi = r.value;
    }
    if (Number.isFinite(series.min)) lo = Math.min(lo, series.min);
    if (Number.isFinite(series.max)) hi = Math.max(hi, series.max);
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { lo: 0, hi: 1 };
    if (hi - lo < 1e-9) {
      lo -= 0.5;
      hi += 0.5;
    }
    const pad = (hi - lo) * 0.1;
    return { lo: lo - pad, hi: hi + pad };
  }

  function rebuildChart(tr) {
    const NS = "http://www.w3.org/2000/svg";
    chartRows = [];
    if (!chartRowsEl) return;
    chartRowsEl.replaceChildren();
    if (chartTitleEl) chartTitleEl.textContent = String(tr.title || "Ride profile");
    if (chartFootEl) {
      chartFootEl.textContent = String(tr.xLabel || "");
      chartFootEl.style.display = tr.xLabel ? "" : "none";
    }
    const xs = tr.x;
    const x0 = xs[0];
    const x1 = xs[xs.length - 1];
    const xSpan = x1 - x0 || 1;
    for (const series of tr.series.slice(0, 3)) {
      const values = series.values;
      if (!values || values.length !== xs.length) continue;
      const { lo, hi } = chartRange(series);
      const px = (x) => ((x - x0) / xSpan) * CHART_W;
      const py = (v) => CHART_H - 3 - ((v - lo) / (hi - lo)) * (CHART_H - 6);
      let d = "";
      let pen = false;
      for (let i = 0; i < xs.length; i++) {
        const v = values[i];
        if (!Number.isFinite(v)) {
          pen = false;
          continue;
        }
        d += (pen ? "L" : "M") + px(xs[i]).toFixed(1) + "," + py(v).toFixed(1);
        pen = true;
      }
      const row = document.createElement("div");
      row.className = "sd-chart-row";
      row.dataset.series = String(series.id ?? "");
      row.dataset.color = String(series.color || "cobalt");
      const meta = document.createElement("div");
      meta.className = "sd-chart-meta";
      const label = document.createElement("span");
      label.className = "sd-chart-label";
      label.textContent = String(series.label ?? series.id ?? "");
      const val = document.createElement("span");
      val.className = "sd-chart-val";
      meta.append(label, val);
      const svg = document.createElementNS(NS, "svg");
      svg.setAttribute("aria-hidden", "true"); // the label and the live value beside it say what the curve shows
      svg.setAttribute("viewBox", `0 0 ${CHART_W} ${CHART_H}`);
      svg.setAttribute("width", String(CHART_W));
      svg.setAttribute("height", String(CHART_H));
      const taken = []; // label baselines already used in this row
      for (const r of series.refs || []) {
        if (!Number.isFinite(r?.value)) continue;
        const y = py(r.value).toFixed(1);
        const ref = document.createElementNS(NS, "line");
        ref.setAttribute("class", "sd-chart-ref");
        ref.setAttribute("x1", "0");
        ref.setAttribute("x2", String(CHART_W));
        ref.setAttribute("y1", y);
        ref.setAttribute("y2", y);
        svg.appendChild(ref);
        if (r.label) {
          // Two reference lines can sit a few pixels apart (0 g and 1 g). A label goes above its
          // line, or below it when that spot is taken; with no free spot it is left out, and the
          // line stays. List the reference that matters most first.
          const above = Math.max(8, Number(y) - 2.5);
          const below = Number(y) + 9;
          const free = (at) => at >= 8 && at <= CHART_H - 1 && taken.every((t) => Math.abs(t - at) >= 9);
          const at = free(above) ? above : free(below) ? below : null;
          if (at !== null) {
            taken.push(at);
            const t = document.createElementNS(NS, "text");
            t.setAttribute("class", "sd-chart-ref-label");
            t.setAttribute("x", String(CHART_W - 2));
            t.setAttribute("y", String(at));
            t.setAttribute("text-anchor", "end");
            t.textContent = String(r.label);
            svg.appendChild(t);
          }
        }
      }
      const line = document.createElementNS(NS, "path");
      line.setAttribute("class", "sd-chart-line");
      line.setAttribute("d", d);
      const cursor = document.createElementNS(NS, "line");
      cursor.setAttribute("class", "sd-chart-cursor");
      cursor.setAttribute("y1", "0");
      cursor.setAttribute("y2", String(CHART_H));
      const knob = document.createElementNS(NS, "circle");
      knob.setAttribute("class", "sd-chart-knob");
      knob.setAttribute("r", "3.2");
      svg.append(line, cursor, knob);
      row.append(meta, svg);
      chartRowsEl.appendChild(row);
      chartRows.push({ series, val, cursor, knob, px, py, lo, hi });
    }
  }

  function updateChart() {
    if (!chartEl) return;
    const tr = state.simOut?.trace;
    const ok = tr && tr.x && tr.x.length >= 2 && Array.isArray(tr.series) && tr.series.length > 0;
    if (chartBtn && chartBtn.hidden === Boolean(ok)) chartBtn.hidden = !ok;
    if (!ok) {
      if (!chartEl.hidden) chartEl.hidden = true;
      chartSig = null;
      chartRows = [];
      return;
    }
    if (chartEl.hidden === state.chartOpen) chartEl.hidden = !state.chartOpen;
    const sig = tr.x;
    if (sig !== chartSig?.x || tr.key !== chartSig?.key || tr.series.length !== chartSig?.count) {
      rebuildChart(tr);
      chartSig = { x: sig, key: tr.key, count: tr.series.length };
    }
    const xs = tr.x;
    const cx = Number(tr.cursor);
    const hasCursor = Number.isFinite(cx);
    let i = 0;
    let w = 0;
    if (hasCursor) {
      const c = Math.max(xs[0], Math.min(xs[xs.length - 1], cx));
      let a = 0;
      let b = xs.length - 1;
      while (b - a > 1) {
        const m = (a + b) >> 1;
        if (xs[m] <= c) a = m;
        else b = m;
      }
      i = a;
      w = xs[b] - xs[a] > 1e-12 ? (c - xs[a]) / (xs[b] - xs[a]) : 0;
    }
    for (const row of chartRows) {
      const v = row.series.values;
      const j = Math.min(v.length - 1, i + 1);
      const now = Number.isFinite(row.series.now)
        ? row.series.now
        : hasCursor
          ? v[i] + (v[j] - v[i]) * w
          : NaN;
      const digits = Number.isFinite(row.series.digits) ? row.series.digits : 1;
      const text = Number.isFinite(now) ? noMinusZero(now.toFixed(digits)) + (row.series.unit ? " " + row.series.unit : "") : "–";
      if (row.val.textContent !== text) row.val.textContent = text;
      if (hasCursor) {
        const x = row.px(Math.max(xs[0], Math.min(xs[xs.length - 1], cx))).toFixed(1);
        row.cursor.setAttribute("x1", x);
        row.cursor.setAttribute("x2", x);
        row.cursor.style.display = "";
        if (Number.isFinite(now)) {
          row.knob.setAttribute("cx", x);
          row.knob.setAttribute("cy", row.py(Math.max(row.lo, Math.min(row.hi, now))).toFixed(1));
          row.knob.style.display = "";
        } else {
          row.knob.style.display = "none";
        }
      } else {
        row.cursor.style.display = "none";
        row.knob.style.display = "none";
      }
    }
  }

  function chartSummary() {
    const tr = state.simOut?.trace;
    if (!tr || !tr.x || !Array.isArray(tr.series)) return null;
    return {
      key: tr.key ?? null,
      title: tr.title ?? null,
      points: tr.x.length,
      cursor: Number.isFinite(tr.cursor) ? tr.cursor : null,
      visible: Boolean(chartEl && !chartEl.hidden),
      rows: chartRows.length,
      series: tr.series.map((sr) => {
        let finite = 0;
        const n = sr.values ? sr.values.length : 0;
        for (let q = 0; q < n; q++) if (Number.isFinite(sr.values[q])) finite++;
        return { id: sr.id ?? null, label: sr.label ?? null, points: n, finite };
      }),
    };
  }

  // QA snapshots carry scalars and small structures only — never whole track or sample tables.
  function slimValue(v, depth) {
    if (v == null) return v;
    const t = typeof v;
    if (t === "number") return Number.isFinite(v) ? v : String(v);
    if (t === "string" || t === "boolean") return v;
    if (t === "function" || ArrayBuffer.isView(v)) return undefined;
    if (depth >= 4) return undefined;
    if (Array.isArray(v)) return v.length <= 24 ? v.map((x) => slimValue(x, depth + 1)) : undefined;
    if (t === "object") {
      const out = {};
      for (const k of Object.keys(v)) {
        if (k === "trace") continue;
        const sv = slimValue(v[k], depth + 1);
        if (sv !== undefined) out[k] = sv;
      }
      return out;
    }
    return undefined;
  }

  // ---- Collision-Aware Floating Callout Layer (HARD BUDGET: MAX 2) ----
  function rebuildCalloutDom() {
    if (!calloutLayer || !calloutSvg) return;
    for (const n of calloutNodes) n.chip.remove();
    calloutNodes = [];
    calloutSvg.replaceChildren();

    const step = STEPS[state.step];
    const list = (step?.callouts || []).slice(0, 2);
    const NS = "http://www.w3.org/2000/svg";

    for (const item of list) {
      const chip = document.createElement("div");
      chip.className = "sd-callout-chip";
      chip.dataset.target = item.target;
      chip.dataset.visible = "false";
      const text = fillLive(item.label, state.simOut);
      chip.textContent = text;
      calloutLayer.appendChild(chip);

      const line = document.createElementNS(NS, "path");
      line.setAttribute("class", "sd-callout-line");
      line.style.display = "none";
      const halo = document.createElementNS(NS, "circle");
      halo.setAttribute("class", "sd-callout-halo");
      halo.setAttribute("r", "5.5");
      halo.style.display = "none";
      const dot = document.createElementNS(NS, "circle");
      dot.setAttribute("class", "sd-callout-dot");
      dot.setAttribute("r", "3");
      dot.style.display = "none";

      calloutSvg.append(line, halo, dot);
      calloutNodes.push({ item, chip, line, halo, dot, text, live: item.label.includes("{") });
    }
  }

  function layoutCallouts() {
    if (!calloutNodes.length) {
      state.calloutBoxes = [];
      return;
    }
    const W = window.innerWidth || 1280;
    const H = window.innerHeight || 720;
    const marginX = 20;
    const minY = hudTop - 20;
    // Labels stay above the caption, the Tune panel and the dock, however tall that stack is.
    const stackTop = bottomEl ? bottomEl.getBoundingClientRect().top : H;
    const bottomReserve = Math.max(state.controlsOpen ? 196 : 144, H - stackTop + 6);
    const maxYBase = Math.max(minY + 40, H - bottomReserve);

    const visible = [];
    for (const node of calloutNodes) {
      if (node.live) {
        const text = fillLive(node.item.label, state.simOut);
        if (text !== node.text) {
          node.text = text;
          node.chip.textContent = text;
        }
      }
      let pos = null;
      try {
        pos = controller?.getCalloutPos?.(node.item.target) ?? null;
      } catch (err) {
        logStepError(
          `callout:${node.item.target}`,
          "[studio] getCalloutPos threw (" + node.item.target + "):",
          err,
        );
        pos = null;
      }
      let ax = NaN;
      let ay = NaN;
      let ok = false;
      if (Array.isArray(pos) && pos.length >= 2) {
        ax = Number(pos[0]);
        ay = Number(pos[1]);
        ok = Number.isFinite(ax) && Number.isFinite(ay);
      } else if (pos && typeof pos === "object" && pos.visible !== false) {
        ax = Number(pos.x);
        ay = Number(pos.y);
        ok = Number.isFinite(ax) && Number.isFinite(ay);
      }

      if (!ok || ax < -30 || ax > W + 30 || ay < -30 || ay > H + 30) {
        node.chip.dataset.visible = "false";
        node.line.style.display = "none";
        node.halo.style.display = "none";
        node.dot.style.display = "none";
        continue;
      }

      const w = node.chip.offsetWidth || Math.min(220, Math.max(90, node.item.label.length * 7.2 + 24));
      const h = node.chip.offsetHeight || 29;
      const place = node.item.place;
      let rawX;
      let rawY;
      if (place === "top") {
        rawX = ax - w / 2;
        rawY = ay - 52 - h;
      } else if (place === "bottom") {
        rawX = ax - w / 2;
        rawY = ay + 46;
      } else if (place === "left") {
        rawX = ax - 54 - w;
        rawY = ay - h / 2;
      } else if (place === "right") {
        rawX = ax + 54;
        rawY = ay - h / 2;
      } else {
        const side = ax < W * 0.5 ? -1 : 1;
        const dy = ay < H * 0.44 ? -44 : 36;
        rawX = side < 0 ? ax - 54 - w : ax + 54;
        rawY = ay + dy - h / 2;
      }

      const clampBox = (b) => {
        b.x = Math.max(marginX, Math.min(W - b.w - marginX, b.x));
        b.y = Math.max(minY, Math.min(maxYBase - b.h, b.y));
      };

      const box = { node, ax, ay, x: rawX, y: rawY, w, h };
      clampBox(box);
      // Keep labels off the HUD cards (challenge card top-left, trace chart top-right).
      for (const card of [challengeEl, chartEl]) {
        if (!card || card.hidden) continue;
        const r = card.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) continue;
        const hit = box.x < r.right + 10 && box.x + box.w > r.left - 10 && box.y < r.bottom + 10 && box.y + box.h > r.top - 10;
        if (!hit) continue;
        if (r.left + r.width / 2 > W / 2) box.x = r.left - 12 - box.w;
        else box.x = r.right + 12;
        clampBox(box);
        const still = box.x < r.right + 4 && box.x + box.w > r.left - 4 && box.y < r.bottom + 4 && box.y + box.h > r.top - 4;
        if (still) {
          box.y = r.bottom + 12;
          clampBox(box);
        }
      }
      visible.push(box);
    }

    // Deterministic 2D AABB repulsion when 2 callouts are visible
    if (visible.length === 2) {
      const pad = 14;
      const clamp = (b) => {
        b.x = Math.max(marginX, Math.min(W - b.w - marginX, b.x));
        b.y = Math.max(minY, Math.min(maxYBase - b.h, b.y));
      };
      const [a, b] = visible;
      for (let iter = 0; iter < 6; iter++) {
        const ox = Math.min(a.x + a.w + pad, b.x + b.w + pad) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h + pad, b.y + b.h + pad) - Math.max(a.y, b.y);
        if (ox <= 0 || oy <= 0) break;

        if (oy <= ox * 1.35) {
          const aFirst = a.ay < b.ay || (a.ay === b.ay && a.y <= b.y);
          const half = oy * 0.5 + 1;
          if (aFirst) {
            a.y -= half;
            b.y += half;
          } else {
            b.y -= half;
            a.y += half;
          }
          clamp(a);
          clamp(b);
        } else {
          const aLeft = a.ax < b.ax || (a.ax === b.ax && a.x <= b.x);
          const half = ox * 0.5 + 1;
          if (aLeft) {
            a.x -= half;
            b.x += half;
          } else {
            b.x -= half;
            a.x += half;
          }
          clamp(a);
          clamp(b);
        }

        // If still overlapping after clamping one axis, separate on the alternate axis
        const ox2 = Math.min(a.x + a.w + pad, b.x + b.w + pad) - Math.max(a.x, b.x);
        const oy2 = Math.min(a.y + a.h + pad, b.y + b.h + pad) - Math.max(a.y, b.y);
        if (ox2 > 0 && oy2 > 0) {
          const aLeft = a.ax <= b.ax;
          const shift = ox2 * 0.5 + 2;
          if (aLeft) {
            a.x -= shift;
            b.x += shift;
          } else {
            b.x -= shift;
            a.x += shift;
          }
          clamp(a);
          clamp(b);
        }
      }
    }

    const snap = [];
    for (const box of visible) {
      const { node, ax, ay, x, y, w, h } = box;
      node.chip.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      node.chip.dataset.visible = "true";

      // Attach leader hairline to the nearest horizontal edge of the chip
      let ex = x + w / 2;
      let ey = y + h / 2;
      let elbowX = ex;
      if (ax < x) {
        ex = x;
        elbowX = Math.max(ax, x - 12);
      } else if (ax > x + w) {
        ex = x + w;
        elbowX = Math.min(ax, x + w + 12);
      } else {
        ey = ay < y ? y : y + h;
        elbowX = ex;
      }

      const d = `M${ax.toFixed(1)},${ay.toFixed(1)} L${elbowX.toFixed(1)},${ey.toFixed(1)} L${ex.toFixed(1)},${ey.toFixed(1)}`;
      node.line.setAttribute("d", d);
      node.line.style.display = "";
      node.halo.setAttribute("cx", ax.toFixed(1));
      node.halo.setAttribute("cy", ay.toFixed(1));
      node.halo.style.display = "";
      node.dot.setAttribute("cx", ax.toFixed(1));
      node.dot.setAttribute("cy", ay.toFixed(1));
      node.dot.style.display = "";

      snap.push({
        target: node.item.target,
        label: node.text,
        x: Math.round(x),
        y: Math.round(y),
        w: Math.round(w),
        h: Math.round(h),
        ax: Math.round(ax),
        ay: Math.round(ay),
      });
    }
    state.calloutBoxes = snap;
  }

  // ---- Playback & Audio Sequencing ----
  function onStepMediaFinished() {
    if (!state.playing) return;
    const step = STEPS[state.step];
    // Pause cleanly on interactive micro-challenges until verified!
    if (step?.tryOut && !state.verifiedSteps.has(state.step)) {
      pausePlayback();
      setProgress(1);
      return;
    }
    if (state.step < STEPS.length - 1) {
      seekStep(state.step + 1, { keepPlaying: true });
    } else {
      pausePlayback();
      setProgress(1);
    }
  }

  function startCurrentStepMedia() {
    stopAudio();
    setProgress(0);
    if (!state.playing) return;

    let clip = getVoiceClip(state.step, state.variant);
    // A clip that quotes live numbers was recorded at its preset's defaults. If a slider has moved
    // those numbers since, the recording says something the caption no longer does: read the
    // caption instead.
    if (clip && typeof clip.live === "string") {
      const quoted = String(STEPS[state.step]?.narration || "").match(/\{[A-Za-z_]\w*(?::\d)?\}/g) || [];
      if (quoted.map((p) => fillLive(p, state.simOut)).join("|") !== clip.live) clip = null;
    }
    if (state.soundOn && clip && clip.audio) {
      const src = String(clip.audio).startsWith("data:")
        ? clip.audio
        : `data:${clip.type || "audio/mpeg"};base64,${clip.audio}`;
      const el = new Audio(src);
      audioEl = el;
      el.onended = () => {
        if (audioEl !== el) return;
        setProgress(1);
        onStepMediaFinished();
      };
      el.onerror = () => {
        if (audioEl !== el) return;
        audioEl = null;
        silentDuration = Number(clip.duration) || estimateDuration(clip.text);
        silentTimerStart = performance.now();
      };
      const p = el.play();
      if (p && typeof p.catch === "function") {
        p.catch(() => {
          if (audioEl !== el) return;
          audioEl = null;
          silentDuration = Number(clip.duration) || estimateDuration(clip.text);
          silentTimerStart = performance.now();
        });
      }
      return;
    }

    const text = (clip && clip.text) || fillLive(spokenText(STEPS[state.step]?.narration), state.simOut, true);
    silentDuration = Number(clip?.duration) || estimateDuration(text);
    silentTimerStart = performance.now();

    // No recorded clip: let the browser read the caption aloud. If no voice answers, the silent
    // timer above is already running and the step simply advances on time.
    if (state.soundOn && speechAvailable && text) {
      try {
        const utter = new window.SpeechSynthesisUtterance(text);
        const mine = { utter, started: false, startedAt: performance.now(), estimate: silentDuration };
        utter.onstart = () => {
          if (speech !== mine) return;
          mine.started = true;
          mine.startedAt = performance.now();
        };
        utter.onend = () => {
          if (speech !== mine) return;
          speech = null;
          setProgress(1);
          onStepMediaFinished();
        };
        utter.onerror = () => {
          if (speech !== mine) return;
          speech = null;
        };
        speech = mine;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utter);
      } catch {
        speech = null;
      }
    }
  }

  function startPlayback() {
    if (!STEPS.length) return;
    if (state.step >= STEPS.length - 1 && !STEPS[state.step]?.tryOut) {
      seekStep(0, { keepPlaying: true });
      return;
    }
    state.playing = true;
    updatePlayUI();
    startCurrentStepMedia();
  }

  function pausePlayback() {
    state.playing = false;
    stopAudio();
    updatePlayUI();
  }

  // ---- Director State Mutations ----
  function seekStep(k, opts = {}) {
    if (!STEPS.length) return;
    const clamped = Math.max(0, Math.min(STEPS.length - 1, Number(k) || 0));
    state.step = clamped;
    state.challengeDismissed = false;
    stepStartTime = rideNow();
    loggedStepErrors.clear();
    state.userTouched.clear();

    const step = STEPS[clamped];
    const vObj = getVariantObj(state.variant);
    const nextParams = { ...(vObj.defaults || {}), ...(step.sim || {}) };
    // Preserve active non-default variant's distinguishing parameters across steps
    if (VARIANTS.length > 1 && state.variant !== VARIANTS[0].name) {
      for (const vk of variantKeys) {
        if (vObj.defaults && vk in vObj.defaults) nextParams[vk] = vObj.defaults[vk];
      }
    }
    state.params = nextParams;

    if (!opts.keepPlaying) {
      pausePlayback();
      setProgress(0);
    }

    syncStepPills();
    syncSlidersFromParams();
    updateSubtitle();

    if (controller) {
      try {
        controller.setFocus?.(step.focus, step.accents || null);
      } catch (err) {
        console.error("[studio] setFocus threw:", err);
        recordIssue("runtime", "setFocus", err);
      }
      try {
        controller.setReveal?.(step.reveal);
      } catch (err) {
        console.error("[studio] setReveal threw:", err);
        recordIssue("runtime", "setReveal", err);
      }
      try {
        controller.setCamera?.(step.camera?.preset ?? "hero", step.camera?.zoom ?? undefined);
      } catch (err) {
        console.error("[studio] setCamera threw:", err);
        recordIssue("runtime", "setCamera", err);
      }
    }

    recomputeSim(true);
    rebuildCalloutDom();
    layoutCallouts();

    if (opts.keepPlaying) startCurrentStepMedia();
  }

  function setVariant(name) {
    const vObj = VARIANTS.find((v) => v.name === name);
    if (!vObj) return;
    state.variant = vObj.name;
    const next = { ...state.params };
    for (const [k, val] of Object.entries(vObj.defaults || {})) {
      if (variantKeys.has(k) || !state.userTouched.has(k)) next[k] = val;
    }
    state.params = next;
    syncVariantButtons();
    syncSlidersFromParams();
    updateSubtitle();
    recomputeSim(true);
    layoutCallouts();
    if (state.playing) startCurrentStepMedia();
  }

  function setSim(patch) {
    if (!patch || typeof patch !== "object") return;
    for (const [k, v] of Object.entries(patch)) {
      state.params[k] = v;
      state.userTouched.add(k);
    }
    syncSlidersFromParams();
    recomputeSim(true);
    layoutCallouts();
  }

  function setTheme(theme) {
    state.theme = theme === "dark" ? "dark" : "light";
    updateThemeUI();
    try {
      controller?.setTheme?.(state.theme);
    } catch (err) {
      console.error("[studio] setTheme threw:", err);
      recordIssue("runtime", "setTheme", err);
    }
  }

  function toggleControls(open) {
    state.controlsOpen = typeof open === "boolean" ? open : !state.controlsOpen;
    if (tunePanel) tunePanel.hidden = !state.controlsOpen;
    if (tuneBtn) tuneBtn.setAttribute("aria-expanded", String(state.controlsOpen));
    document.body.dataset.controlsOpen = String(state.controlsOpen);
    layoutCallouts();
  }

  function parseHash() {
    const raw = (window.location.hash || "").replace(/^#/, "");
    if (!raw) return {};
    const params = new URLSearchParams(raw);
    const out = {};
    if (params.has("theme")) out.theme = params.get("theme");
    if (params.has("variant")) out.variant = params.get("variant");
    if (params.has("step")) {
      const n = Number(params.get("step"));
      if (Number.isFinite(n)) out.step = n;
    }
    return out;
  }

  function applyHash() {
    const h = parseHash();
    if (h.theme === "dark" || h.theme === "light") setTheme(h.theme);
    if (h.variant && VARIANTS.some((v) => v.name === h.variant)) {
      state.variant = h.variant;
      syncVariantButtons();
    }
    if (typeof h.step === "number") {
      seekStep(h.step);
    } else if (h.variant) {
      setVariant(h.variant);
    }
  }

  // ---- Wire DOM Events ----
  if (stepsNav) {
    stepsNav.addEventListener("click", (e) => {
      const btn = e.target.closest(".sd-step");
      if (!btn) return;
      seekStep(Number(btn.dataset.step));
    });
  }

  if (themeBtn) {
    themeBtn.addEventListener("click", () => setTheme(state.theme === "dark" ? "light" : "dark"));
  }

  if (soundBtn) {
    soundBtn.addEventListener("click", () => {
      state.soundOn = !state.soundOn;
      updateSoundUI();
      if (!state.soundOn) stopAudio();
      else if (state.playing) startCurrentStepMedia();
    });
  }

  if (captionsBtn) {
    captionsBtn.addEventListener("click", () => {
      state.captionsCollapsed = !state.captionsCollapsed;
      updateSubtitle();
      layoutCallouts();
    });
  }

  if (freezeBtn) freezeBtn.addEventListener("click", () => setFrozen(!state.frozen));
  if (chartBtn) chartBtn.addEventListener("click", () => setChartOpen(!state.chartOpen));

  if (prevBtn) prevBtn.addEventListener("click", () => seekStep(state.step - 1));
  if (nextBtn) nextBtn.addEventListener("click", () => seekStep(state.step + 1));
  if (playBtn) {
    playBtn.addEventListener("click", () => {
      if (state.playing) pausePlayback();
      else startPlayback();
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      try {
        controller?.resetCamera?.();
      } catch (err) {
        console.error("[studio] resetCamera threw:", err);
        recordIssue("runtime", "resetCamera", err);
      }
      const cam = STEPS[state.step]?.camera;
      if (cam) {
        try {
          controller?.setCamera?.(cam.preset, cam.zoom ?? undefined);
        } catch (err) {
          console.error("[studio] setCamera threw:", err);
          recordIssue("runtime", "setCamera", err);
        }
      }
    });
  }

  if (tuneBtn) tuneBtn.addEventListener("click", () => toggleControls());

  if (tunePanel) {
    tunePanel.addEventListener("input", (e) => {
      const input = e.target.closest("input[data-control]");
      if (!input) return;
      const id = input.dataset.control;
      const val = Number(input.value);
      if (Number.isFinite(val)) setSim({ [id]: val });
    });
  }

  for (const btn of document.querySelectorAll(".sd-variant-btn")) {
    btn.addEventListener("click", () => setVariant(btn.dataset.variant));
  }

  if (challengeBtn) {
    challengeBtn.addEventListener("click", () => {
      const currHas = Boolean(STEPS[state.step]?.tryOut);
      if (currHas && challengeEl) {
        state.challengeDismissed = !state.challengeDismissed;
        evaluateChallenge();
        layoutCallouts();
        return;
      }
      const nextIdx = STEPS.findIndex((s, i) => i >= state.step && s.tryOut);
      const anyIdx = nextIdx >= 0 ? nextIdx : STEPS.findIndex((s) => s.tryOut);
      if (anyIdx >= 0) seekStep(anyIdx);
    });
  }

  if (continueBtn) {
    continueBtn.addEventListener("click", () => {
      if (state.step < STEPS.length - 1) {
        seekStep(state.step + 1);
      } else {
        state.challengeDismissed = true;
        evaluateChallenge();
        challengeBtn?.focus(); // the card and its button are gone: leave focus on the control that reopens it
      }
    });
  }

  // The 3D view takes the keyboard only while it has focus: arrows orbit, plus and minus zoom.
  if (canvas) {
    const KEY_HINT = "Arrow keys to orbit · Plus and minus to zoom";
    const pointerHint = hintEl ? hintEl.textContent : "";
    canvas.addEventListener("focus", () => {
      if (hintEl && controller?.orbit && canvas.matches(":focus-visible")) hintEl.textContent = KEY_HINT;
    });
    canvas.addEventListener("blur", () => {
      if (hintEl) hintEl.textContent = pointerHint;
    });
    canvas.addEventListener("keydown", (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !controller?.orbit) return;
      const turn = Math.PI / 24;
      if (e.key === "ArrowLeft") controller.orbit(-turn, 0);
      else if (e.key === "ArrowRight") controller.orbit(turn, 0);
      else if (e.key === "ArrowUp") controller.orbit(0, -turn);
      else if (e.key === "ArrowDown") controller.orbit(0, turn);
      else if (e.key === "+" || e.key === "=") controller.zoom?.(1.15);
      else if (e.key === "-" || e.key === "_") controller.zoom?.(1 / 1.15);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
  }

  // Page-wide keys are limited to arrows and Space. Single letters would fire while someone
  // dictates or types, so every other action is a button.
  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "CANVAS") return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      seekStep(state.step + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      seekStep(state.step - 1);
    } else if (e.key === " " && tag !== "BUTTON") {
      e.preventDefault();
      if (state.playing) pausePlayback();
      else startPlayback();
    }
  });

  window.addEventListener("resize", () => {
    try {
      controller?.resize?.();
    } catch (err) {
      console.error("[studio] resize threw:", err);
      recordIssue("runtime", "resize", err);
    }
    measureChrome();
    layoutCallouts();
  });
  if (topEl && typeof ResizeObserver === "function") new ResizeObserver(measureChrome).observe(topEl);

  window.addEventListener("hashchange", applyHash);

  // ---- Mount Scene Engine ----
  const initialHash = parseHash();
  if (initialHash.theme === "dark" || initialHash.theme === "light") {
    state.theme = initialHash.theme;
  }
  if (initialHash.variant && VARIANTS.some((v) => v.name === initialHash.variant)) {
    state.variant = initialHash.variant;
  }
  if (typeof initialHash.step === "number") {
    state.step = Math.max(0, Math.min(Math.max(0, STEPS.length - 1), initialHash.step));
  }

  updateThemeUI();
  updateSoundUI();
  updatePlayUI();
  updateFreezeUI();
  if (chartBtn) chartBtn.setAttribute("aria-pressed", String(state.chartOpen));
  syncVariantButtons();
  measureChrome();

  if (globalThis.STUDIO_SCENE && typeof globalThis.STUDIO_SCENE.mount === "function" && canvas) {
    try {
      controller = globalThis.STUDIO_SCENE.mount(canvas, {
        sceneId: CONFIG.sceneId,
        theme: state.theme,
        variant: state.variant,
        params: { ...state.params },
        step: STEPS[state.step] || null,
        steps: STEPS,
        simModel: runSim,
        getSize: () => ({
          width: canvas.clientWidth || window.innerWidth,
          height: canvas.clientHeight || window.innerHeight,
          dpr: Math.min(window.devicePixelRatio || 1, 2),
        }),
      });
    } catch (err) {
      console.error("[studio] scene mount failed:", err);
      showNotice("The 3D model could not start. This browser may have WebGL turned off. The steps, captions and readings still work.");
    }
  } else {
    showNotice("This page has no 3D model. The steps, captions and readings still work.");
  }

  // Apply initial step & theme to mounted scene
  if (controller?.setTheme) {
    try {
      controller.setTheme(state.theme);
    } catch (err) {
      console.error("[studio] setTheme threw:", err);
      recordIssue("runtime", "setTheme", err);
    }
  }
  seekStep(state.step);

  // ---- Main Render & Media Sync Loop ----
  function tick(now) {
    const dt = Math.min(0.1, Math.max(0, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    const simFn = getSimFn();
    if (simFn && simFn.length >= 3) {
      const elapsedSec = Math.max(0, (rideNow(now) - stepStartTime) / 1000);
      state.simOut = runSim(state.params, state.variant, elapsedSec, true);
      updateTelemetry(true);
      updateChart();
      evaluateChallenge(true);
    }

    if (controller?.update) {
      try {
        controller.update(dt, state.simOut, { ...state.params }, STEPS[state.step], { frozen: state.frozen });
      } catch (err) {
        logStepError("controller.update", "[studio] controller.update threw:", err);
      }
    }

    if (state.playing) {
      if (audioEl && Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
        setProgress(audioEl.currentTime / audioEl.duration);
      } else if (speech && speech.started) {
        const spoken = (now - speech.startedAt) / 1000;
        setProgress(Math.min(0.97, spoken / Math.max(0.5, speech.estimate)));
        if (spoken > speech.estimate * 2.5 + 6) {
          stopAudio(); // a voice that never reports its end must not stall the story
          onStepMediaFinished();
        }
      } else if (!audioEl) {
        const elapsed = (now - silentTimerStart) / 1000;
        if (speech && elapsed > 1.5) stopAudio(); // no voice answered: carry on silently
        setProgress(elapsed / Math.max(0.5, silentDuration));
        if (!speech && elapsed >= silentDuration) onStepMediaFinished();
      }
    }

    layoutCallouts();
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // ---- Deterministic Headless QA API ----
  window.__studio = {
    get steps() {
      return STEPS;
    },
    get currentStep() {
      return state.step;
    },
    get variant() {
      return state.variant;
    },
    seekStep: (k) => seekStep(k),
    setVariant: (name) => setVariant(name),
    setSim: (patch) => setSim(patch),
    setTheme: (t) => setTheme(t),
    toggleControls: (open) => toggleControls(open),
    setFrozen: (on) => setFrozen(on),
    setChartOpen: (open) => setChartOpen(open),
    diagnostics: () => ({
      engineKind: controller?.engineKind ?? "unknown",
      registeredIds: typeof controller?.getRegisteredIds === "function" ? controller.getRegisteredIds() : null,
      cameraPresets: typeof controller?.getCameraPresets === "function" ? controller.getCameraPresets() : null,
      variantKeys: Array.from(variantKeys),
      controls: CONTROLS.slice(),
      stepsMeta: STEPS.map((s, idx) => ({
        step: idx,
        rawCalloutCount: s.rawCalloutCount ?? (s.callouts || []).length,
        callouts: (s.callouts || []).map((c) => c.target),
        focus: s.focus,
        reveal: s.reveal,
        cameraPreset: s.camera?.preset ?? null,
        simKeys: Object.keys(s.sim || {}),
        hasTryOut: Boolean(s.tryOut),
        tryOutCompiledOk: s.tryOut ? !tryOutCompileErrors.has(idx) : true,
      })),
      compileErrors: compileErrors.slice(),
      runtimeIssues: runtimeIssues.slice(),
    }),
    state: () => ({
      sceneId: CONFIG.sceneId,
      step: state.step,
      stepTitle: STEPS[state.step]?.title ?? "",
      variant: state.variant,
      theme: state.theme,
      playing: state.playing,
      soundOn: state.soundOn,
      controlsOpen: state.controlsOpen,
      captionsOpen: !state.captionsCollapsed,
      frozen: state.frozen,
      chartOpen: state.chartOpen,
      caption: subtitleTextEl?.textContent ?? "",
      params: { ...state.params },
      sim: slimValue(state.simOut, 0),
      trace: chartSummary(),
      telemetry: state.telemetrySnapshot.slice(),
      callouts: state.calloutBoxes.slice(),
      challenge: {
        active: Boolean(STEPS[state.step]?.tryOut && challengeEl && !challengeEl.hidden),
        verified: state.verifiedSteps.has(state.step),
        prompt: STEPS[state.step]?.tryOut?.prompt ?? null,
      },
    }),
  };
}

/**
 * Generates a complete standalone HTML string for the frameless Cinema-Minimal Director shell.
 *
 * @param {object} o
 * @param {string} o.title
 * @param {string} [o.about]
 * @param {string} [o.sceneId]
 * @param {"light"|"dark"} [o.themeDefault="light"]
 * @param {{ name: string, label: string, defaults?: Record<string, number|string|boolean> }[]} [o.variants]
 * @param {{ id: string, label: string, min: number, max: number, step?: number, unit?: string }[]} [o.controls]
 * @param {object[]} [o.steps]
 * @param {{ id: string, label: string, formatSrc?: string|Function }[]} [o.telemetry]
 * @param {object|null} [o.voice]          recorded narration clips (see scripts/studio-voice.mjs)
 * @param {boolean} [o.speech=true]       read captions with the browser's own voice when no clip is embedded
 * @param {string} [o.draft]              marks an unfinished starter; scripts/check-studio.mjs fails while it is set
 * @param {string} [o.modelSrc]           script that defines a global `simModel(params, variant, t)`
 * @param {string} [o.engineBundle]       script that sets `globalThis.STUDIO_SCENE = { mount(canvas, ctx) }`
 */
export function studioPage(o = {}) {
  const title = String(o.title ?? "Studio");
  const about = String(o.about ?? "");
  const hint = o.hint === undefined ? "Drag to orbit · Scroll or pinch to zoom" : String(o.hint ?? "");
  const sceneId = String(o.sceneId ?? "studio");
  const themeDefault = o.themeDefault === "dark" ? "dark" : "light";
  const variants = normalizeVariants(o.variants);
  const controls = normalizeControls(o.controls);
  const steps = normalizeSteps(o.steps);
  const telemetry = normalizeTelemetry(o.telemetry);
  const hasAnyChallenge = steps.some((s) => Boolean(s.tryOut));

  const config = {
    title,
    about,
    sceneId,
    themeDefault,
    variants,
    controls,
    steps,
    telemetry,
    voice: o.voice ?? null,
    speech: o.speech !== false,
    // Set by scripts/new-ride.mjs on a forked starter. The gate refuses a page that still has it.
    draft: o.draft ? String(o.draft) : null,
  };

  const stepPillsHtml = steps
    .map(
      (s, i) =>
        `<button type="button" class="sd-step" data-step="${i}" aria-label="Step ${String(i + 1).padStart(2, "0")}: ${esc(s.tab)}" title="${esc(s.title)}"${i === 0 ? ' aria-current="step"' : ""}><span class="sd-step-num">${String(i + 1).padStart(2, "0")}</span><span class="sd-step-name">${esc(s.tab)}</span></button>`,
    )
    .join("");

  const variantsHtml = variants.length
    ? `<div class="sd-divider" aria-hidden="true"></div><div class="sd-variants" role="group" aria-label="What-if presets">${variants
        .map(
          (v, i) =>
            `<button type="button" class="sd-variant-btn" data-variant="${esc(v.name)}" aria-pressed="${i === 0}">${esc(v.label)}</button>`,
        )
        .join("")}</div>`
    : "";

  const controlsHtml = controls
    .map(
      (c) =>
        `<label class="sd-control"><span class="sd-control-label">${esc(c.label)}</span><input type="range" data-control="${esc(c.id)}" min="${c.min}" max="${c.max}" step="${c.step}" value="${c.min}" aria-label="${esc(c.label)}"><span class="sd-control-val" data-control-val="${esc(c.id)}"></span></label>`,
    )
    .join("");

  const tuneToggleHtml = controls.length
    ? `<button type="button" class="sd-btn sd-btn-toggle" id="sd-tune-btn" aria-expanded="false" aria-controls="sd-tune">${ICONS.tune}<span>Tune</span></button>`
    : "";

  const challengeToggleHtml = hasAnyChallenge
    ? `<button type="button" class="sd-btn sd-btn-toggle" id="sd-challenge-btn" aria-controls="sd-challenge" aria-label="Go to the challenge step"><span>Challenge</span></button>`
    : "";

  const extrasDivider = `<div class="sd-divider" aria-hidden="true"></div>`;
  const cleanedModel = safeScript(stripExports(o.modelSrc));
  const cleanedBundle = safeScript(o.engineBundle);

  return `<!doctype html>
<html lang="en" data-theme="${themeDefault}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
${directorCss()}
</style>
</head>
<body data-theme="${themeDefault}" data-scene="${esc(sceneId)}" data-controls-open="false">
  <main class="sd-stage">
    <canvas id="studio-canvas" tabindex="0" role="img" aria-label="3D scale model: ${esc(title)}. Arrow keys orbit the view, plus and minus zoom."></canvas>
    <p class="sd-notice" id="sd-notice" role="alert" hidden></p>
    <noscript><p class="sd-notice">This explainer needs JavaScript to run the ride model and draw the 3D view.</p></noscript>
  </main>

  <div class="sd-callouts" id="sd-callouts" aria-hidden="true">
    <svg class="sd-callout-svg" id="sd-callout-svg"></svg>
  </div>

  <header class="sd-top" id="sd-top">
    <div class="sd-brand">
      <h1 class="sd-title">${esc(title)}</h1>
      ${about ? `<p class="sd-about">${esc(about)}</p>` : ""}
      ${hint ? `<span class="sd-hint" id="sd-hint">${esc(hint)}</span>` : ""}
    </div>
    <nav class="sd-steps" id="sd-steps" aria-label="Story steps">${stepPillsHtml}</nav>
    <div class="sd-right">
      <div class="sd-telemetry" id="sd-telemetry" role="group" aria-label="Live readings"></div>
      <div class="sd-utils" role="group" aria-label="Display and sound settings">
        <button type="button" class="sd-util-btn" id="sd-theme-btn">${ICONS.theme}<span>${themeDefault === "dark" ? "Theme: dark" : "Theme: light"}</span></button>
        <button type="button" class="sd-util-btn" id="sd-sound-btn" data-on="true">${ICONS.sound}<span>Sound: on</span></button>
        <button type="button" class="sd-util-btn" id="sd-captions-btn" data-on="true">${ICONS.captions}<span>Captions: on</span></button>
      </div>
    </div>
  </header>

  <div class="sd-hud">
    <aside class="sd-challenge" id="sd-challenge" data-verified="false" aria-label="Challenge" hidden>
      <div class="sd-challenge-head">
        <span class="sd-challenge-kicker">Now you try</span>
        <span class="sd-challenge-badge">${ICONS.check}Solved</span>
      </div>
      <p class="sd-challenge-prompt" id="sd-challenge-prompt"></p>
      <p class="sd-challenge-status" id="sd-challenge-status" role="status"></p>
      <div class="sd-challenge-actions">
        <button type="button" class="sd-continue-btn" id="sd-continue-btn">Next step</button>
      </div>
    </aside>

    <aside class="sd-chart" id="sd-chart" aria-label="Live ride chart" hidden>
      <div class="sd-chart-title" id="sd-chart-title"></div>
      <div class="sd-chart-rows" id="sd-chart-rows"></div>
      <div class="sd-chart-foot" id="sd-chart-foot"></div>
    </aside>
  </div>

  <div class="sd-bottom" id="sd-bottom">
    <div class="sd-subtitle" id="sd-subtitle" role="region" aria-label="Captions">
      <p class="sd-subtitle-text" id="sd-subtitle-text"></p>
      <span class="sd-sub-progress" aria-hidden="true"><i id="sd-sub-progress-fill"></i></span>
    </div>

    <section class="sd-tune" id="sd-tune" aria-label="Tune the ride" hidden>${controlsHtml}</section>

    <footer class="sd-dock" role="group" aria-label="Playback and ride controls">
      <div class="sd-dock-group">
        <button type="button" class="sd-btn sd-btn-icon" id="sd-prev" aria-label="Previous step" aria-keyshortcuts="ArrowLeft" title="Previous step (Left arrow)">${ICONS.prev}</button>
        <button type="button" class="sd-btn sd-btn-play" id="sd-play" data-playing="false" aria-label="Play narration" aria-keyshortcuts="Space" title="Play narration (Space)">${ICONS.play}${ICONS.pause}<span class="sd-play-label">Play</span></button>
        <button type="button" class="sd-btn sd-btn-icon" id="sd-next" aria-label="Next step" aria-keyshortcuts="ArrowRight" title="Next step (Right arrow)">${ICONS.next}</button>
      </div>
      ${variantsHtml}
      ${extrasDivider}
      <div class="sd-dock-group">
        ${tuneToggleHtml}
        ${challengeToggleHtml}
        <button type="button" class="sd-btn sd-btn-toggle" id="sd-chart-btn" aria-pressed="true" aria-controls="sd-chart" hidden><span>Chart</span></button>
        <button type="button" class="sd-btn sd-btn-toggle" id="sd-freeze-btn" aria-pressed="false" title="Hold the ride still. Readings stay at this moment."><span>Freeze ride</span></button>
        <button type="button" class="sd-btn sd-btn-icon" id="sd-reset-btn" aria-label="Reset view" title="Reset view">${ICONS.reset}</button>
      </div>
    </footer>
  </div>

<script>
${cleanedModel}
${cleanedBundle}
const STUDIO_CONFIG = ${safeJson(config)};
${fillLive.toString()}
(${directorRuntime.toString()})(STUDIO_CONFIG, typeof simModel === "function" ? simModel : null);
</script>
</body>
</html>
`;
}
