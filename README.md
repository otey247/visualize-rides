# Visualize Rides

**Turn a one-line question about a roller coaster or theme-park ride into an interactive, narrated 3D explainer whose numbers come from a tested physics model.**

Visualize Rides is an [Agent Skill](https://agentskills.io) and the toolkit behind it. An agent routes the question to a ride family, writes a physics model with tests, draws a scale model of the ride, and builds one standalone HTML page. The page is then checked in headless Chrome and put in front of two reviewers who did not build it. Five finished explainers ship in `gallery/`.

**Built for:** people who want to see how a ride works (students, teachers, ride enthusiasts), and for developers who use a coding agent such as Claude Code or Codex to build explainers like these.

[Open a finished explainer](gallery/lift-hill-coaster.html) · [Use it as a skill](docs/using-the-skill.md) · [Report an issue](https://github.com/otey247/visualize-rides/issues)

## See it in action

![The roller coaster explainer on its First drop step: a clay scale model of the lift hill and drop with two labels, the narration caption, live speed, height and g readings, and a chart of one lap](docs/readme/assets/hero.webp)

The page built from `how does a roller coaster work?`. A viewer steps through seven narrated steps, orbits the model, switches presets, and reads speed, height and felt g as the train moves.

![The final step of the same explainer with the Tune sliders open and the challenge card showing Solved after the lift height was raised to 44 metres](docs/readme/assets/feature-challenge-solved.webp)

Each explainer ends with a challenge. The viewer changes a slider or a preset, and the physics model decides whether the target was reached.

The five shipped explainers open straight from a clone, with no build and no network access:

| Explainer | What it teaches | Challenge |
| --- | --- | --- |
| [How a Roller Coaster Works](gallery/lift-hill-coaster.html) | One chain lift, then gravity: energy, airtime, banking, magnetic brakes | Raise the lift until the airtime hill gives 0 g or less |
| [Launch and Loop](gallery/launch-loop-coaster.html) | A linear-motor launch, and why loops are teardrops and not circles | Find the slowest launch that still holds riders in at the top |
| [How a Drop Tower Works](gallery/drop-tower.html) | Free fall is 0 g; magnets stop the gondola without touching it | Raise the release until the fall lasts three seconds |
| [How a Swinging Ship Works](gallery/swinging-ship.html) | A pendulum pumped by one small tyre; light at the top, heavy at the bottom | Swing until the end row's seats carry no weight at the top |
| [How a Wave Swinger Works](gallery/wave-swinger.html) | Why chairs fly outward, and why rider weight does not change the angle | Spin until the chairs fly at 45° |

## Key capabilities

- **One model drives everything on the page:** `simModel(params, variant, t)` runs every frame. The 3D scene, the readings, the chart, the captions and the challenge all read its output, so a number on screen cannot differ from the physics.
- **Captions that follow the controls:** a storyboard writes `{topSpeedKmh}` instead of a typed figure. Switching a preset or moving a slider changes the sentence along with the ride.
- **A page a viewer can control:** step navigation, play and pause, light and dark themes, sound and caption settings, a Freeze ride control, drag or keyboard orbit, presets, sliders and a challenge. Narration is read by the browser's own voice, or by recorded clips when they are embedded.
- **Checks that look at the built page:** `scripts/check-studio.mjs` loads the HTML in headless Chrome at two window sizes and fails on runtime errors, blank frames, broken numbers, colliding labels, controls that change nothing, and challenges that are already solved or cannot be solved.
- **Review by someone other than the author:** `scripts/studio-review.mjs` writes prompts for a physics auditor and a visual reviewer, and locks their verdicts to the page, its sources and its screenshots by SHA-256.
- **Stated limits:** asked about a ride the physics kit cannot model, the scaffolder says so and stops:

  ```text
  $ node scripts/new-ride.mjs bumper-test --topic "how do bumper cars work"
  new-ride: The physics library has no model for this. Say so rather than faking one; offer the nearest ride the kit can explain.
  ```

The models are generic ride types with plausible design numbers and a point-mass train. They are teaching models, not engineering analyses of any particular ride. All five examples pass their tests and the Chrome gate; none currently carries a valid independent review, and [examples/REVIEW-STATUS.md](examples/REVIEW-STATUS.md) says why.

## Quick start

Build the five example explainers and open one.

```bash
# Clone the project
git clone https://github.com/otey247/visualize-rides.git
cd visualize-rides

# Install dependencies
npm install

# Build every example into dist/
npm run build
```

**Expected result:** one line per example, each ending like `dist/lift-hill-coaster.html  (949 KB, captions + browser speech)`. Open `dist/lift-hill-coaster.html` in a browser, press Play, and the narrated coaster starts its first step.

To skip the build, open any file in `gallery/`. To have an agent build a new explainer from a question, see [Using the skill](docs/using-the-skill.md). For prerequisites, see [Prerequisites and compatibility](#prerequisites-and-compatibility).

## Prerequisites and compatibility

| Requirement | Supported version or configuration |
| --- | --- |
| Runtime | Node.js 22 or newer (`engines` in `package.json`; CI runs Node 22) |
| Operating systems | Tested in CI on Ubuntu. The scripts also look for Chrome in the usual macOS and Windows locations; those platforms are not covered by CI |
| Package manager | npm (a `package-lock.json` is committed) |
| Required services | None. Building and viewing need no network access after `npm install` |
| For the checks | Chrome or Chromium, found automatically or through `CHROME_PATH` |
| For viewing | A current desktop or mobile browser with WebGL. Without WebGL the page says so and keeps its steps, captions and readings |

Recorded narration is optional and needs `npm install --no-save kokoro-js`. Without it, pages read their captions with the browser's speech synthesis.

## Architecture

```mermaid
flowchart LR
  Q["One-line question"] --> R["Router<br/>src/studio/router.mjs"]
  R --> S["Scaffolder<br/>scripts/new-ride.mjs"]
  S --> A["Agent writes<br/>model, tests, scene, storyboard"]
  A --> B["Build<br/>src/studio/build.mjs"]
  P["Ride physics<br/>src/sim"] --> A
  E["3D engine<br/>src/studio/engine"] --> B
  D["Page shell<br/>src/studio/director.mjs"] --> B
  B --> H["One HTML file"]
  H --> G["Chrome gate<br/>scripts/check-studio.mjs"]
  G --> V["Two independent reviewers<br/>scripts/studio-review.mjs"]
```

The router, scaffolder, build, tests and Chrome gate are deterministic code. Writing the model, scene and storyboard, and the two reviews, are done by language models, which is why the tests, the gate and the SHA-256 review lock sit around them. A built page is a single file with the model, the three.js scene, the fonts and the page shell inlined; it makes no network requests.

For component responsibilities, the page's runtime, and which steps are deterministic, see [Architecture](docs/architecture.md).

## Development and testing

```bash
# Install development dependencies
npm install

# Run the unit tests: physics, page shell, router, scaffolder, gate helpers, every example's model
npm test

# Build every example and run the headless Chrome gate on each (about a minute per page)
npm run check

# Check this README and the documents it links to
npm run check:readme

# Refresh the committed gallery pages and the README screenshots after a page change
npm run gallery
node scripts/readme-shots.mjs
```

**Tests:** `node --test` suites sit beside the code they cover: `src/sim/*.test.mjs` checks the physics against closed-form results, `src/studio/*.test.mjs` covers the page shell and router, `scripts/*.test.mjs` covers the scaffolder, gate and review tools, and each `examples/<slug>/model.test.mjs` asserts every number its narration quotes.

**Development conventions:** Read [Contributing](CONTRIBUTING.md) before submitting a change.

## Configuration and security

The project reads no `.env` file and needs no secrets. Two optional environment variables tell the check scripts where Chrome is:

| Variable | Required | Purpose |
| --- | --- | --- |
| `CHROME_PATH` | No | Path to a Chrome or Chromium executable for the gate and screenshots, when it is not in a standard location |
| `PUPPETEER_EXECUTABLE_PATH` | No | Used the same way when `CHROME_PATH` is not set |

**Authentication and authorization:** none. There is no server, account or stored user data. A built explainer is a static file that runs entirely in the viewer's browser.

**Sensitive data and secrets:** the repository holds none, and built pages contain only the ride model, the scene and the storyboard. The check scripts start headless Chrome with its sandbox turned off so that they run in containers and CI; use them on pages you built yourself.

See [Configuration](docs/configuration.md) for the full reference and [Security policy](SECURITY.md) for reporting vulnerabilities.

## Documentation and support

- [Using the skill](docs/using-the-skill.md): install it in an agent, work in this repository with the second skill, prompts to try, building a ride by hand
- [Architecture](docs/architecture.md)
- [Configuration reference](docs/configuration.md)
- [Troubleshooting](docs/troubleshooting.md)
- [UX review record](docs/ux-review.md): the design standard the page follows and what was checked
- [SKILL.md](SKILL.md): the pipeline an agent follows. [.agents/skills/ride-visualization](.agents/skills/ride-visualization/SKILL.md) is the skill for working inside a checkout
- Manuals: [ride physics](references/ride-physics.md), [3D engine](references/ride-engine.md), [page and storyboard](references/studio-director.md), [gate and review](references/studio-qa.md)
- [Review status of the shipped examples](examples/REVIEW-STATUS.md)
- [Issue tracker](https://github.com/otey247/visualize-rides/issues)

## Contributing

Contributions are welcome through pull requests. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, development standards, and the pull request process.

## License

MIT. See [LICENSE](LICENSE). The page shell and the pipeline design are adapted from [Visualize](https://github.com/Aaryan1524/Visualize) by Aaryan (MIT); [NOTICE.md](NOTICE.md) lists what was adapted and what is new, and the licenses of the embedded fonts and libraries.
