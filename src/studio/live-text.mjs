// Live numbers in storyboard text.
//
// A figure typed into a caption goes stale the moment someone flips a preset or moves a slider.
// So narration, labels and challenge text may carry placeholders that the page fills from the
// model's output every time it changes:
//
//   "reaching about {topSpeedKmh} kilometres an hour"      → "reaching about 86 kilometres an hour"
//   "Lightest moment: {hillMinG:1} g"                      → "Lightest moment: 0.2 g"
//
// `{key}` prints sim[key] rounded to a whole number, `{key:N}` to N decimals (0–9). Use fields that
// stay fixed while a step plays (design results such as a top speed), not ones that change every
// frame — a caption that flickers cannot be read.

const PLACEHOLDER = /\{([A-Za-z_]\w*)(?::(\d))?\}/g;

/**
 * Replace every placeholder in `raw` with the matching number from `sim`.
 * Self-contained on purpose: the Director serializes this function into the page.
 * @param {string} raw
 * @param {object|null} sim     the model's output
 * @param {boolean} [spoken]    true → "minus 0.3" instead of "−0.3", for text-to-speech
 */
export function fillLive(raw, sim, spoken) {
  return String(raw ?? "").replace(/\{([A-Za-z_]\w*)(?::(\d))?\}/g, (whole, key, digits) => {
    const value = sim && typeof sim[key] === "number" ? sim[key] : NaN;
    if (!Number.isFinite(value)) return "?";
    const text = Math.abs(value).toFixed(digits === undefined ? 0 : Number(digits));
    if (value >= 0 || Number(text) === 0) return text; // never "−0.0"
    return (spoken ? "minus " : "−") + text;
  });
}

/**
 * The numbers a text quotes, as shown, joined: "86|3.1". Stored with a recorded narration clip so
 * the page can tell when a slider has since moved those numbers and the recording is no longer true.
 */
export function liveSignature(raw, sim) {
  return (String(raw ?? "").match(PLACEHOLDER) ?? []).map((p) => fillLive(p, sim)).join("|");
}

/** Names of the model fields a text quotes. */
export function liveKeys(raw) {
  return [...String(raw ?? "").matchAll(PLACEHOLDER)].map((m) => m[1]);
}

export function hasLive(raw) {
  return liveKeys(raw).length > 0;
}

/** Length of a text as it will be shown, counting each placeholder as a four-character number. */
export function shownLength(raw) {
  return String(raw ?? "").replace(PLACEHOLDER, "0000").length;
}

/** Every text of a step that may carry placeholders, with a name for error messages. */
export function stepTexts(step) {
  const out = [{ where: "narration", text: step?.narration ?? "" }];
  for (const c of step?.callouts ?? []) out.push({ where: `label "${c.label}"`, text: c.label ?? "" });
  if (step?.tryOut) {
    out.push({ where: "challenge prompt", text: step.tryOut.prompt ?? "" });
    out.push({ where: "challenge success text", text: step.tryOut.successText ?? "" });
  }
  return out;
}

/** Placeholders in a step that `sim` cannot fill: [{ where, key }]. */
export function unfilledKeys(step, sim) {
  const out = [];
  for (const { where, text } of stepTexts(step)) {
    for (const key of liveKeys(text)) {
      if (!(sim && typeof sim[key] === "number" && Number.isFinite(sim[key]))) out.push({ where, key });
    }
  }
  return out;
}
