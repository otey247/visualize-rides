# Using the skill

The repository is the skill folder: it follows the [Agent Skills](https://agentskills.io) layout, with `SKILL.md` at the root. Installed in an agent, it turns a question about a ride into a finished explainer page.

## Install it

| Agent | Put the folder here | Then ask |
| --- | --- | --- |
| Claude Code | `~/.claude/skills/visualize-rides`, or `.claude/skills/visualize-rides` inside a project | `/visualize-rides how does a drop tower work?` |
| Codex and other Agent Skills hosts | That host's skills folder | Invoke the `visualize-rides` skill |

```bash
git clone https://github.com/otey247/visualize-rides.git ~/.claude/skills/visualize-rides
```

```bash
cd ~/.claude/skills/visualize-rides && npm install
```

## What the agent does

The agent follows [SKILL.md](../SKILL.md):

1. **Route.** `src/studio/router.mjs` places the question in a ride family, or reports that the physics kit has no model for it.
2. **Scaffold.** `scripts/new-ride.mjs` forks that family's passing example as a draft.
3. **Model and tests.** `model.mjs` uses the physics in `src/sim/`; `model.test.mjs` asserts every number the narration will quote.
4. **Scene.** `scene.mjs` draws a clay scale model with the engine in `src/studio/engine/`.
5. **Storyboard.** `build.mjs` holds the story in four to nine steps and builds one standalone HTML file.
6. **Gate.** `scripts/check-studio.mjs` checks the page in headless Chrome and writes four screenshots.
7. **Review.** `scripts/studio-review.mjs` briefs two reviewers with fresh context and locks their verdicts to the page.
8. **Narration.** `scripts/studio-voice.mjs` can record clips. This step is optional.

The agent gives you the HTML file and one line on what to try in it. If the gate or a reviewer still has an open problem after two review rounds, the agent is instructed to tell you what is unresolved.

## Working in this repository

A second skill, [`.agents/skills/ride-visualization`](../.agents/skills/ride-visualization/SKILL.md), is for agents working inside a checkout: adding a ride, changing a shipped page, getting one reviewed. It holds per-family playbooks, notes on writing a storyboard that stays true when a slider moves, a checklist of what reviewers here have blocked, worked examples, two helper scripts and test prompts.

```bash
node .agents/skills/ride-visualization/scripts/storyboard-report.mjs lift-hill-coaster
```

```bash
node .agents/skills/ride-visualization/scripts/contact-sheet.mjs lift-hill-coaster
```

The first prints every caption at every slider end. The second puts the four review screenshots on one sheet. Agents that read `.agents/skills/` find the skill on their own. If yours does not list `ride-visualization`, link the folder once: `mkdir -p .claude && ln -s ../.agents/skills .claude/skills`.

To upload the root skill as a single package (claude.ai, the Skills API), leave `.agents/` out, because a package may hold only one `SKILL.md`. Cloning into a skills folder is unaffected.

## Prompts to try

```text
how does a roller coaster work?
why are coaster loops shaped like teardrops?
how does a drop tower stop without touching anything?
why do the chairs on a swing ride fly outward, and does a heavier rider fly further?
how does a pirate ship ride get so high from one little wheel?
why don't you feel anything on a Ferris wheel?
how do magnetic brakes work with no power?
what is airtime, and how do designers make it?
```

Ride families the kit can model: coaster, launch, tower, pendulum, spinner, wheel and water. Dark rides, simulators and bumper cars are outside it, and the scaffolder says so.

## Build a ride by hand

```bash
node scripts/new-ride.mjs wooden-twister --topic "why do wooden coasters have so many small hills"
```

Edit `examples/wooden-twister/model.mjs`, `scene.mjs` and `build.mjs`, then run each check:

```bash
node --test examples/wooden-twister/model.test.mjs
```

```bash
node examples/wooden-twister/build.mjs
```

```bash
node scripts/check-studio.mjs dist/wooden-twister.html
```

The gate prints `PASS` when the page is ready for review. The storyboard format and the writing rules for viewer text are in [references/studio-director.md](../references/studio-director.md).

## Using a finished page

A built page is one HTML file. It can be opened from disk, attached to a message, or placed on any static host. It needs a browser with JavaScript and WebGL, and nothing else.

| Control | What it does |
| --- | --- |
| Step pills, Previous, Next | Move through the story. Left and Right arrow do the same |
| Play | Starts or pauses the narration. Space does the same |
| Presets | Switch between two versions of the ride, such as a warm and a cold day |
| Tune | Opens the sliders that change the ride |
| Challenge | Goes to the challenge step, or shows and hides its card |
| Chart | Shows or hides the live chart |
| Freeze ride | Holds the motion and the readings at the current moment |
| Reset view | Returns the camera to the step's view |
| Theme, Sound, Captions | Display and sound settings; each shows its current state |
| 3D view | Drag to orbit, scroll or pinch to zoom. With keyboard focus on it, arrow keys orbit and plus or minus zoom |

A link can open a page at a given state: `#step=3&variant=cold&theme=dark`.
