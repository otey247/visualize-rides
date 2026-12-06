# Director contract: model, storyboard, build

A ride explainer is one folder:

```
examples/<slug>/
  model.mjs        simModel(params, variant, t) + VARIANTS, CONTROLS, DEFAULTS
  model.test.mjs   asserts every number the narration and labels quote
  scene.mjs        mount(canvas, ctx): draws the model (see ride-engine.md)
  build.mjs        the storyboard; exports `page`, calls buildStudio()
  voice.json       optional recorded narration (scripts/studio-voice.mjs)
  review.json      independent review record (scripts/studio-review.mjs)
```

`node examples/<slug>/build.mjs` writes `dist/<slug>.html`, a single file with no external requests.
A ride folder outside this repository (`new-ride.mjs --dir <folder>`) builds to `<folder>/dist/<slug>.html`
and keeps its screenshots in `<folder>/shots/`.

## 1. The model is the single source of truth

```js
export function simModel(params, variant, t) → object
```

- `params`: the current slider values merged with the active preset's defaults and the step's `sim`.
- `variant`: the active preset name.
- `t`: seconds since the current step began. The Director calls the model **every frame**.

Whatever it returns is what the scene draws, what telemetry prints, what the chart plots and what the
challenge checks. Rules:

1. **Pure and deterministic.** Same inputs, same output. No `Date.now()`, no `Math.random()`.
2. **Cache the expensive part.** Build the track and integrate the ride once per slider setting
   (key a `Map` on the rounded params), then sample it at `t`. See `design()` in the flagship.
3. **Loop each step's window.** Give steps a `phase` string in `step.sim`; the model maps it to a
   time window of the ride and loops `t` inside it, with a short hold at the end.
4. **Return geometry the scene needs** (`track`, sizes, angles) plus a `layoutKey` string that
   changes exactly when the geometry must be rebuilt.
5. **Only finite numbers.** The gate fails on `NaN`/`Infinity` anywhere in the scalar output.
6. Export `VARIANTS`, `CONTROLS` and `DEFAULTS` from the model so tests, storyboard and scene agree.

### The trace chart

Return `trace` to get the live chart (top-right):

```js
trace: {
  key,                         // rebuild curves when this (or the x array) changes
  title: "One lap of the circuit",
  xLabel: "distance along the track →",
  x: number[],                 // shared x values, ascending
  cursor: number,              // the "now" marker, in x units
  series: [                    // up to 3
    { id, label, unit, digits, color, values: number[], refs: [{ value, label }], min, max },
  ],
}
```

Keep the `x` and `values` arrays cached: return the **same array objects** every frame and change only
`cursor`. Colors are accent names (`gold`, `cobalt`, `teal`, `ember`, `orange`).

`refs` draw dashed reference lines (1 g, 0 g, a speed limit). When two lines are too close for both
labels, the one listed first keeps its label.

## 2. The storyboard

`build.mjs` exports `page` and builds it:

```js
import { buildStudio } from "../../src/studio/build.mjs";
import { CONTROLS, DEFAULTS, VARIANTS } from "./model.mjs";

export const page = {
  slug: "drop-tower",
  title: "How a Drop Tower Works",
  about: "One short line under the title",
  variants: VARIANTS,          // [{ name, label, defaults: { … } }]: "what-if" presets
  controls: CONTROLS,          // [{ id, label, min, max, step, unit }]: Tune sliders
  telemetry: [{ id, label, format: (sim) => `${sim.speedKmh.toFixed(0)} km/h` }],   // ≤ 4
  steps: [ /* 5–7 steps */ ],
};

if (import.meta.url === `file://${process.argv[1]}`) {
  await buildStudio({ dir: import.meta.dirname, ...page });
}
```

A step:

```js
{
  tab: "Free fall",                       // ≤ 16 characters, unique
  title: "Nothing is holding you",        // ≤ 64 characters
  narration: "Two or three plain sentences, 60–340 characters. It falls {fallHeight} metres in {freeFallSeconds:1} seconds.",
  focus: ["gondola", "magnets"],          // registered part ids to light up (others dim)
  accents: { magnets: "cobalt" },         // per-step accent override
  reveal: [...BASE, "arrow"],             // parts shown this step; omit to show everything
  camera: { preset: "tower", zoom: 2 },   // zoom optional: the preset's own zoom is the default
  sim: { phase: "fall" },                 // params this step forces
  callouts: [{ target: "magnets", label: "Brake zone: {brakeHeight} m", place: "left" }],   // max 2, ≤ 36 chars
  tryOut: {                               // the "now you try": at least one step, usually the last
    prompt: "Raise the release height until …",
    check: (sim, params, variant) => sim.peakG >= 3.5,
    successText: "What the learner just proved, in one sentence.",
  },
}
```

### Live numbers

A figure typed into a caption is wrong as soon as someone flips a preset or moves a slider. So
narration, labels, the challenge prompt and its success text may quote the model directly:

| write | the page shows | |
| --- | --- | --- |
| `{topSpeedKmh}` | `86` | `sim.topSpeedKmh`, rounded to a whole number |
| `{hillMinG:2}` | `0.20` | two decimals (`:0`–`:9`) |
| `{endTopG:1}` | `−0.3` | a real minus sign; read aloud as "minus 0.3"; never `−0.0` |

The Director fills them from `simModel`'s output whenever it changes, so the same sentence is true
on every preset and at every slider position. Rules:

- Quote **design results**: numbers that hold still while a step plays (a top speed, a peak g, a
  release height). A field that changes every frame makes a caption nobody can read; that is what
  the telemetry strip and the chart are for.
- The gate fails if a placeholder names something the model does not return as a finite number.
- Length budgets count each placeholder as four characters.
- Test it: `unfilledKeys(step, simModel(…))` from `src/studio/live-text.mjs` must be empty for
  every step at every preset and slider extreme, and the values at the defaults must read the way
  the story expects (see any shipped `model.test.mjs`).
- Write a number as words only when it cannot change (a fixed track length, "twenty-two metres up").

Rules the gate enforces:

- 4–9 steps; at least one `tryOut`; the challenge is **unsolved on arrival** and **solvable** with one
  slider or one preset.
- Every id in `focus`, `reveal`, `accents`, `callouts` is a registered part; every camera preset exists.
- Anything focused or labelled must be in the step's `reveal` list.
- **Variant-key rule:** never put a key in `step.sim` that differs between variants. The preset pill
  would show one thing while the model runs another.
- Max two callouts per step, they must be on screen, clear of each other and of the HUD.
- `format`, `check` are serialized with `toString()`: they must be self-contained (no closures over
  module variables). Read numbers from `sim`.
- A page forked by `new-ride.mjs` carries `draft: "forked from …"`. The gate fails while that line
  exists; delete it when the storyboard is your own.

Writing the story:

1. Step 1 shows the whole ride moving and states the one-sentence idea.
2. Middle steps each isolate **one mechanism** with focus + a close camera + at most two labels.
3. Reveal overlays (force arrows, g-comb, fields) only when the narration reaches them.
4. The last step hands over the controls with a `tryOut` that makes the learner cause the effect.
5. Narration is spoken: one idea per sentence, no parentheses. Quote only numbers the test file
   asserts, and quote anything a preset or slider can move as a live number.

Writing for the viewer. The page is for someone learning how a ride works, so every string on it
has to help them follow the story, read a value, or act:

- `about` is optional. Give one only when it states the idea of the ride in a line; the page
  reserves no space for it when it is absent. Do not add a subtitle that repeats the title.
- Keep the physics terms a learner needs (g, airtime, eddy current) and explain each once in the
  narration. Leave out how the page or the model is built.
- Labels name the part or state the quantity ("Lift chain · 4 m/s"). Challenge prompts name the
  control to use and the target to reach, with its number and unit.
- Success text says what the learner just showed, with live numbers. It makes no claim the model
  does not compute.
- No em dashes and no emoji in any viewer copy. The gate rejects both. Write plain sentences
  instead of slogans.

What the shell already provides, so a storyboard should not repeat it:

- Theme, Sound and Captions settings that show their current state in words.
- Play or Pause for the narration (Space), Previous and Next step (Left and Right arrow).
- Freeze ride, which holds the motion and the readings at the current moment. It starts on when
  the viewer's system asks for reduced motion.
- A Chart toggle. The chart starts closed on windows narrower than 720 px.
- Keyboard orbit: with the 3D view focused, arrow keys orbit and plus or minus zoom.
- The challenge card's instruction line, its Solved state, and Next step or Close.
- A message in place of the model when the 3D view cannot start.

`docs/ux-review.md` records the design standard these rules come from and what was checked.

## 3. Narration audio

With no `voice.json` the page shows captions and, when Sound is on, reads them with the browser's
built-in speech synthesis; steps advance when the reading ends (or on a timer sized to the text).
`node scripts/studio-voice.mjs dist/<slug>.html` records clips with Kokoro (optional:
`npm install --no-save kokoro-js`), writes `voice.json` beside the model, and the next build embeds
them. Live numbers are recorded per preset, filled from `model.mjs` at that preset's defaults; while
a slider is away from its default the page falls back to captions and browser speech for the steps
whose text changed. `--dry-run` prints the spoken script and timings without Kokoro. Pass `speech: false` in
`page` to disable the browser-speech fallback.

Write narration the way it is said. The narrator expands common notation for speech (`86 km/h`,
`3.1 g`, `58°`, `−0.4 g`, `11 rpm`) while the caption keeps the short form. Force a reading with
`[shown|spoken]`, e.g. `[LSM|L S M]`.

Embedding narration after review does not void the review: rebuild, run
`check-studio.mjs --keep-shots`, then `studio-review.mjs verify`.

## 4. The QA handle

Every page exposes `window.__studio`:

| call | does |
| --- | --- |
| `seekStep(k)`, `setVariant(name)`, `setSim(patch)`, `setTheme(t)`, `toggleControls(open)`, `setFrozen(on)`, `setChartOpen(open)` | drive the page |
| `state()` | `{ step, variant, theme, playing, frozen, chartOpen, captionsOpen, params, sim (scalars only), trace, telemetry, caption, callouts, challenge }`; `caption` and each callout's `label` are the text as shown, live numbers filled |
| `diagnostics()` | `{ engineKind, registeredIds, cameraPresets, variantKeys, stepsMeta, compileErrors, runtimeIssues }` |

URL hash: `#step=3&variant=cold&theme=dark`.
