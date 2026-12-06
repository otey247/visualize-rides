# Contributing

## Setup

```sh
npm install
npm test            # physics, Director, router, scaffolder, gate helpers, every example's model, the skill's scripts
npm run build       # build every example into dist/
npm run check       # build, run the headless Chrome gate on each example (about a minute per page),
                    # and report whether each still carries a valid review
```

Node 22 or newer. The gate needs Chrome or Chromium; `scripts/lib/browser.mjs` looks in the usual
places and honours `CHROME_PATH`.

## Layout

```
SKILL.md                 what an agent reads first: the pipeline
.agents/skills/ride-visualization/
                         the skill for working in this repository: per-family playbooks, storyboard craft,
                         pre-review checklist, worked examples, storyboard-report and contact-sheet, test prompts
references/              the four manuals SKILL.md points to
src/sim/                 ride physics — pure functions, no DOM, no three.js
src/studio/engine/       3D scale-model engine (three.js): stage, solids, track, train, flat-ride parts, overlays
src/studio/director.*    the page shell: steps, captions, telemetry, chart, Tune panel, challenge, QA handle
src/studio/build.mjs     buildStudio(): bundle model + scene, emit one HTML file
src/studio/router.mjs    prompt → ride family
scripts/                 new-ride, shoot, check-studio, studio-review, studio-voice, build-examples
examples/<slug>/         model.mjs · model.test.mjs · scene.mjs · build.mjs (+ review.json, voice.json)
shots/<slug>/            the four reviewed screenshots + gate stamp, committed: review.json is locked to them
gallery/                 built examples, committed so a clone can be opened without building
evals/                   held-out prompts for judging the skill
```

## Adding an example

1. `node scripts/new-ride.mjs <slug> --topic "<prompt>"` and follow the pipeline in `SKILL.md`.
   `.agents/skills/ride-visualization/` has the playbook for each ride family and the checklist
   to go through before a review round.
2. It ships only when `npm test` passes, `check-studio.mjs` prints PASS, and
   `studio-review.mjs verify` accepts a `review.json` from two fresh-context reviewers.
3. Add it to the tables in `SKILL.md`, `README.md` and `examples/REVIEW-STATUS.md`, run
   `npm run gallery`, and commit `shots/<slug>/` (four PNGs and `.studio-check.json`) together
   with `review.json`.

Keep examples generic: a ride *type*, with plausible numbers, no real park or ride names and no
record claims.

## Adding to the physics library

- Pure, deterministic, SI units. No `Math.random()`, no clocks.
- Every new function gets a test against a closed-form result (energy, period, angle, terminal
  speed) — not just a snapshot of its own output.
- Document it in `references/ride-physics.md`.

## Adding an engine primitive

- It returns `{ group, … }` and builds from clay materials (`createClayMaterial`, `solid`) or glow
  materials (`createGlowMaterial`). Never a hard-coded hex color.
- Merge small pieces into one mesh. The gate runs in software-rendered Chrome; draw calls matter.
- If its shape depends on the model, give it `rebuild()` that swaps geometry and keeps materials, so
  focus and reveal keep working.
- Export it from `src/studio/engine/index.mjs` and add a row to `references/ride-engine.md`.
- If a ride family should recommend it, list it in `src/studio/router.mjs` — `router.test.mjs`
  checks that every listed name exists.

## Changing the Director or the gate

The Director's runtime is one function serialized into every page, so it cannot import anything.
After touching `director.mjs`, `director.css` or `check-studio.mjs`, run `npm run check`: all
examples must still pass. A gate change that makes a shipped example fail is either a bug in the
gate or a real defect in the example — fix whichever it is; do not loosen the check.

## Commit checklist

- [ ] `npm test`
- [ ] `node .agents/skills/ride-visualization/scripts/storyboard-report.mjs <slug>` for any example
      whose captions, sliders, presets or model changed: read what it prints, not only its exit code
- [ ] `npm run check` (changing an example retakes its screenshots and voids its review: say so
      in `examples/REVIEW-STATUS.md`, or get two new reviewers; `npm run check -- --review` fails
      until every example carries a valid review)
- [ ] manuals updated for any API change
