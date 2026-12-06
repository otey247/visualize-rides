# Contributing

## Before you contribute

Contributions are welcome: new ride examples, physics functions, engine parts, fixes to the page or the checks, and documentation. Open an issue first for a change that alters the storyboard format, the gate's rules or the review protocol, since every example depends on them.

Keep examples generic: a ride type with plausible numbers, no real park or ride names, and no record claims.

## Local setup

Follow the root [README quick start](README.md#quick-start). You need Node.js 22 or newer. The gate also needs Chrome or Chromium; `scripts/lib/browser.mjs` looks in the usual places and honours `CHROME_PATH`.

```bash
npm install
```

```bash
npm test
```

```bash
npm run check
```

`npm test` covers the physics, the page shell, the router, the scaffolder, the gate helpers, every example's model and the skill's scripts. `npm run check` builds every example, runs the headless Chrome gate on each (about a minute per page), and reports whether each still carries a valid review.

## Repository layout

```text
SKILL.md                 what an agent reads first: the pipeline
.agents/skills/ride-visualization/
                         the skill for working in this repository: per-family playbooks, storyboard craft,
                         pre-review checklist, worked examples, storyboard-report and contact-sheet, test prompts
references/              the four manuals SKILL.md points to
docs/                    architecture, configuration, troubleshooting, skill guide, UX review record
src/sim/                 ride physics: pure functions, no DOM, no three.js
src/studio/engine/       3D scale-model engine (three.js): stage, solids, track, train, flat-ride parts, overlays
src/studio/director.*    the page shell: steps, captions, readings, chart, Tune panel, challenge, QA handle
src/studio/build.mjs     buildStudio(): bundle model and scene, emit one HTML file
src/studio/router.mjs    prompt to ride family
scripts/                 new-ride, shoot, check-studio, studio-review, studio-voice, build-examples, readme-shots, validate_readme
examples/<slug>/         model.mjs, model.test.mjs, scene.mjs, build.mjs (plus review.json, voice.json)
shots/<slug>/            the four reviewed screenshots and the gate stamp, committed: review.json is locked to them
gallery/                 built examples, committed so a clone can be opened without building
evals/                   held-out prompts for judging the skill
```

## Changes and review

1. Create a focused branch and keep unrelated changes out of the pull request.
2. Follow the conventions for the area you are changing, listed below.
3. For an example whose captions, sliders, presets or model changed, run `node .agents/skills/ride-visualization/scripts/storyboard-report.mjs <slug>` and read what it prints. Then run `npm test` and `npm run check`. If you changed the README or a document it links to, also run `npm run check:readme`.
4. Include tests for behavior changes. A new physics function gets a test against a closed-form result, not a snapshot of its own output.
5. Include screenshots for page changes. If the change is visible in the README images, retake them with `node scripts/readme-shots.mjs` after `npm run build`.
6. Describe the reason for the change, the test and gate results you observed, and any breaking change.

Changing an example or the page shell retakes the gate screenshots and voids the affected reviews. Say so in [examples/REVIEW-STATUS.md](examples/REVIEW-STATUS.md), or get two new reviewers. `npm run check -- --review` fails until every example carries a valid review.

### Adding an example

1. Run `node scripts/new-ride.mjs <slug> --topic "<prompt>"` and follow the pipeline in [SKILL.md](SKILL.md).
   `.agents/skills/ride-visualization/` has the playbook for each ride family and the checklist to go through before a review round.
2. It ships only when `npm test` passes, `check-studio.mjs` prints PASS, and `studio-review.mjs verify` accepts a `review.json` from two reviewers with fresh context.
3. Add it to the tables in `SKILL.md`, `README.md` and `examples/REVIEW-STATUS.md`, run `npm run gallery`, and commit `shots/<slug>/` (four PNGs and `.studio-check.json`) together with `review.json`.

### Adding to the physics library

- Pure, deterministic, SI units. No `Math.random()`, no clocks.
- Every new function gets a test against a closed-form result (energy, period, angle, terminal speed).
- Document it in `references/ride-physics.md`.

### Adding an engine part

- It returns `{ group, … }` and builds from clay materials (`createClayMaterial`, `solid`) or glow materials (`createGlowMaterial`). Never a hard-coded hex color.
- Merge small pieces into one mesh. The gate runs in software-rendered Chrome, so draw calls matter.
- If its shape depends on the model, give it `rebuild()` that swaps geometry and keeps materials, so focus and reveal keep working.
- Export it from `src/studio/engine/index.mjs` and add a row to `references/ride-engine.md`.
- If a ride family should recommend it, list it in `src/studio/router.mjs`. `router.test.mjs` checks that every listed name exists.

### Changing the page shell or the gate

The page's runtime is one function serialized into every page, so it cannot import anything. After touching `director.mjs`, `director.css` or `check-studio.mjs`, run `npm run check`: all examples must still pass. A gate change that makes a shipped example fail is either a bug in the gate or a real defect in the example. Fix whichever it is. Do not loosen the check.

### Text and controls a viewer sees

The page follows the rules recorded in [docs/ux-review.md](docs/ux-review.md) and listed in [references/studio-director.md](references/studio-director.md):

- Every visible string helps the viewer follow the story, read a value, or act. Remove text that does none of these.
- Buttons name their action. Settings show their current state in words.
- Every control has an accessible name and works from the keyboard, with a visible focus ring.
- No em dashes and no emoji in viewer text or in documentation. The gate rejects them in storyboards.
- Page chrome stays neutral. Saturated color is for physical quantities in the scene and the chart.

### Documentation

The README follows a fixed reading order that `scripts/validate_readme.py` checks. Update it in the same pull request when a change affects installation, supported versions, commands, the page's controls, or the architecture. Update the manuals in `references/` for any API change.

## Security issues

Follow [SECURITY.md](SECURITY.md) instead of publishing details about suspected vulnerabilities in a public issue.
