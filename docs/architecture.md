# Architecture

## System context

Two kinds of people use the project. A viewer opens a built explainer in a browser and never touches the repository. A developer, usually working through a coding agent, uses the repository to build new explainers. The project depends on Node.js for building, on Chrome or Chromium for checking, and on nothing at view time except a browser with WebGL.

## Runtime overview

There are two runtimes: the build pipeline on a developer's machine or in CI, and the page in a viewer's browser.

### Build pipeline

```mermaid
flowchart TD
  Q["Question about a ride"] --> R["routeRide()<br/>src/studio/router.mjs"]
  R -->|"family found"| S["scripts/new-ride.mjs<br/>forks a passing example as a draft"]
  R -->|"no model in the kit"| X["Stops and says so"]
  S --> W["Author writes<br/>model.mjs, model.test.mjs, scene.mjs, build.mjs"]
  W --> T["node --test<br/>model tests"]
  T --> B["buildStudio()<br/>src/studio/build.mjs"]
  B --> H["dist/slug.html"]
  H --> G["scripts/check-studio.mjs<br/>headless Chrome, two window sizes"]
  G -->|"PASS: four screenshots and a stamp"| V["scripts/studio-review.mjs brief<br/>two prompts"]
  V --> A1["Physics and concept reviewer"]
  V --> A2["Visual reviewer"]
  A1 --> L["studio-review.mjs seal<br/>review.json locked by SHA-256"]
  A2 --> L
```

| Component | Location | Responsibility | Kind |
| --- | --- | --- | --- |
| Router | `src/studio/router.mjs` | Places a prompt in a ride family (coaster, launch, tower, pendulum, spinner, wheel, water), or reports that the kit has no model | Deterministic |
| Scaffolder | `scripts/new-ride.mjs` | Copies the family's passing example into a new folder and marks it `draft` | Deterministic |
| Ride physics | `src/sim/` | Track builder, coaster integrator, drop tower, pendulum and rotation models. Pure functions, SI units, no dependencies | Deterministic |
| 3D engine | `src/studio/engine/` | three.js stage, lighting, orbit, camera presets, track and ride parts, force overlays | Deterministic |
| Page shell | `src/studio/director.mjs`, `director.css` | Emits the HTML page and its browser runtime | Deterministic |
| Build | `src/studio/build.mjs` | Bundles the model and scene with esbuild and inlines everything into one file | Deterministic |
| Authoring | An agent or a person | Writes the model, its tests, the scene and the storyboard | Language model or human |
| Chrome gate | `scripts/check-studio.mjs` | Loads the built page and fails on defects a viewer would notice | Deterministic |
| Review | `scripts/studio-review.mjs` plus two reviewers | Reviewers judge physics and visuals; the script locks their verdicts to the files they saw | Reviewers are language models or humans; the lock is deterministic |
| Narration | `scripts/studio-voice.mjs` | Optional recorded clips with Kokoro | Local speech model |

The parts written or judged by a language model are the authoring step and the two reviews. Everything around them is ordinary code: model tests assert the quoted numbers, the gate inspects the rendered page, and `verify` rejects a review whose page, sources or screenshots have changed. The agent's instructions in [SKILL.md](../SKILL.md) forbid it from writing a verdict itself and cap review at two rounds.

### The page in the browser

```mermaid
flowchart LR
  U["Viewer input<br/>steps, presets, sliders, keys"] --> D["Director runtime"]
  D -->|"params, variant, t"| M["simModel()"]
  M -->|"one output object"| D
  D --> SC["3D scene"]
  D --> TE["Readings"]
  D --> CH["Chart"]
  D --> CA["Captions and labels"]
  D --> CL["Challenge check"]
```

`simModel(params, variant, t)` is called every frame. The Director passes its output to the scene, the readings, the chart, the live numbers in captions and labels, and the challenge check. No other code on the page computes a physical quantity. Freeze ride stops the time value `t`; the camera and the controls keep working.

## Data and integration paths

- **Inputs:** a ride folder with `model.mjs`, `scene.mjs` and `build.mjs`, and optionally `voice.json`.
- **Outputs:** `dist/<slug>.html`; four screenshots and `.studio-check.json` in `shots/<slug>/`; `review.json` in the ride folder.
- **Committed outputs:** `gallery/` holds the built examples so a clone can be opened without building. `shots/` holds the screenshots each review is locked to. `docs/readme/assets/` holds the README screenshots, retaken by `scripts/readme-shots.mjs`.
- **External services:** none. Built pages make no network requests.

## Identity and trust boundaries

There are no users, accounts or permissions. The one boundary that matters is code: a ride folder is executable. Its model and scene are bundled into the page, and its storyboard's `check` and `format` functions are compiled there. The check scripts run headless Chrome without its sandbox. Build and check only ride folders you trust. See [SECURITY.md](../SECURITY.md).

## Operational concerns

- **Failure behavior in the page:** if the 3D view cannot start, the page shows a message in place of the model and keeps its steps, captions and readings. A model or scene error is logged and recorded in `window.__studio.diagnostics()`, which the gate reads.
- **Failure behavior in the pipeline:** the gate exits non-zero and lists each problem with its step. `npm run check -- --review` also fails when an example lacks a valid review.
- **Performance:** the gate runs in software-rendered Chrome and takes about a minute per page. Engine primitives merge small pieces into single meshes to keep draw calls low.
- **CI:** `.github/workflows/ci.yml` runs `npm test` and `npm run check` and uploads the gate screenshots. `.github/workflows/readme-check.yml` validates the README and its linked documents.

## Decisions

- **Single source of truth.** One model function feeds everything on screen, so what is shown cannot disagree with what is computed.
- **Live numbers in text.** Storyboards quote model fields as placeholders, so captions stay true on every preset and slider position.
- **One standalone file.** A page can be opened from disk, sent as an attachment or hosted anywhere, with no build of its own.
- **Color carries meaning.** The ride is built in neutral clay tones. Saturated color is reserved for physical quantities in the scene and the chart, and the page chrome stays neutral.
- **No self-review, two rounds at most.** The author never writes a verdict, and an unresolved second round is reported to the person instead of retried.
- **Viewer-centered page rules.** The page follows the Human-Centered Application Design Standard 1.0.0; [ux-review.md](ux-review.md) records the checks and their results.

The manuals go deeper: [ride physics](../references/ride-physics.md), [3D engine](../references/ride-engine.md), [page and storyboard](../references/studio-director.md), [gate and review](../references/studio-qa.md).
