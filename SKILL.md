---
name: visualize-rides
description: Build an interactive, narrated 3D explainer of a roller coaster or theme-park ride from a one-line request. Use whenever someone asks how a ride works, why it feels the way it does, or wants ride physics shown rather than described: lift hills, launches, loops, airtime, banked turns, magnetic brakes, drop towers, swinging ships, chair swings, carousels, Ferris wheels, log flumes. The page is driven by a tested physics model (one simModel function feeds the animation, the readouts, the live chart and a "now you try" challenge), drawn as a matte-clay 3D scale model, checked in headless Chrome, and signed off by two fresh-context reviewers. Output is one standalone HTML file that works offline.
license: MIT
compatibility: Claude Code, Codex and other agents that can run shell commands and spawn sub-agents. Needs Node.js 22+ and Chrome or Chromium for the checks. Run `npm install` once in this folder.
metadata:
  version: "1.0.0"
---

# Visualize Rides

One request in (*"how does a drop tower stop without touching anything?"*), one file out:
`dist/<slug>.html`, an explainer someone can open, orbit, listen to and play with.

`<skill>` below is this folder. Paths printed by the scripts are absolute; copy them as they are.

## What you are making

- **A scale model, not a diagram.** The ride stands on a plinth in neutral clay tones. Color is
  reserved for what the story is about: drive, magnetic fields, g-force, energy.
- **Six or seven steps.** The whole ride first, then one mechanism per step, then the controls are
  handed over with a challenge the learner has to cause themselves.
- **Numbers that are true.** Everything on screen comes from `simModel(params, variant, t)`, and
  every number the narration quotes is asserted in `model.test.mjs`. Numbers a preset or slider can
  move are written as live placeholders (`{topSpeedKmh}`, `{peakG:1}`) that the page fills from
  the model, so no caption goes stale.
- **Generic rides.** Explain the ride *type*. Do not name a real park or ride, and do not quote
  records, unless the user asked for one and you have verified it.

## The pipeline

Do the steps in order. Each one has a command that must succeed before the next.

### 1 · Route and scaffold

```sh
node <skill>/scripts/new-ride.mjs <slug> --topic "<the user's request>" [--dir <folder>]
```

The router (`src/studio/router.mjs`) places the topic in a ride family and forks that family's
example (a page that already passes every check) into the new folder as a `draft`.

| family | covers | forks |
| --- | --- | --- |
| `coaster` | lift hills, drops, airtime, banked turns, brakes, wheels, block zones | `examples/lift-hill-coaster` |
| `launch` | linear-motor and other launches, loops and inversions | `examples/launch-loop-coaster` |
| `tower` | drop towers, free fall, shot towers | `examples/drop-tower` |
| `pendulum` | swinging ships, giant pendulums, looping ships | `examples/swinging-ship` |
| `spinner` | chair swings, carousels, rotors, teacups | `examples/wave-swinger` |
| `wheel` | Ferris and observation wheels | nearest: `wave-swinger` |
| `water` | log flumes, water coasters | nearest: `lift-hill-coaster` |

If the scaffolder refuses (not a ride, a ride the kit cannot model (dark rides, simulators, bumper
cars), or two families tied), **do not force it silently**. Tell the user what it said; pass
`--family` only when you are sure.

### 2 · Get the ride right before you write anything

Write down, in a comment at the top of `model.mjs`:

1. how this ride type is really driven, braked and restrained;
2. the one idea the page will teach, as a sentence;
3. three to five realistic design numbers (heights, speeds, radii, g levels) and the formula each
   one comes from.

Use `references/ride-physics.md` for the formulas and typical ranges. If you are unsure how the
hardware works, look it up; an invented mechanism is a review blocker.

### 3 · Read the forked example end to end

The four files you now own are a complete, working ride. Read them with
`references/ride-engine.md` and `references/studio-director.md` open, then change them in this order.

### 4 · Build: model, then scene, then story

```sh
node --test <folder>/model.test.mjs      # after every model change
node <folder>/build.mjs                  # writes the page
node <skill>/scripts/shoot.mjs <page.html> --steps 0,2,4   # look at what you built
```

- **`model.mjs`**: the ride's geometry and physics from `src/sim/`. Cache the expensive run per
  slider setting, loop each step's `phase` window, return only finite numbers.
- **`model.test.mjs`**: first. Assert every number you intend to say, the law the page teaches,
  that the challenge is unsolved at the defaults and solvable within one slider, that every slider
  extreme still gives a complete ride with forces a real rider could take, and that every live
  number resolves at every preset.
- **`scene.mjs`**: draws what the model returns. No physics here. Register every part the
  storyboard names. Structure in clay tones only.
- **`build.mjs`**: the storyboard. Quote model results as live numbers (`{field}` or
  `{field:decimals}`; see `references/studio-director.md`). Write for the learner: every string
  helps them follow the story, read a value or act; no em dashes, no emoji, no subtitle that only
  repeats the title. When it is yours, **delete the `draft` line**.

Look at screenshots as you go (`shoot.mjs` takes `--theme dark`, `--variant`, `--tune`, `--sim`).
A step whose mechanism you cannot see in the picture is not finished.

### 5 · The Chrome gate

```sh
node <skill>/scripts/check-studio.mjs <page.html>
```

Loads the page in headless Chrome at two window sizes and fails on anything a viewer would notice:
runtime errors, blank canvas, broken numbers, labels that collide with each other or the HUD,
presets and sliders that do nothing, live numbers the model does not return, a challenge that is
already solved or cannot be solved. On success it writes four review screenshots and a stamp. Fix and re-run until it prints `PASS`.

### 6 · Independent review: never review your own page

```sh
node <skill>/scripts/studio-review.mjs brief <page.html>
```

This prints two prompts. Send each to a **separate sub-agent with fresh context**, in parallel
(Claude Code: two `Agent` calls; Codex: `spawn_agent` with no forked turns). Give them nothing else.

- **Ride Physics & Concept Auditor**: reads the model, the tests and the storyboard; recomputes
  numbers; hunts for false physics, invented hardware, untested claims.
- **Visual Design Director**: looks only at the screenshots; judges framing, legibility, color
  discipline, both themes.

`brief` also writes `<folder>/review.json`: a skeleton locked to the exact page, sources and
screenshots the reviewers are about to see. Save each reviewer's JSON reply to a file, then:

```sh
node <skill>/scripts/studio-review.mjs seal <page.html> --conceptual <reply-1.json> --visual <reply-2.json>
```

`seal` puts the replies into the skeleton and verifies it. Never write a verdict yourself.

Any blocker: fix → rebuild → gate → `brief --round 2` → new reviewers → `seal`. **There is no round 3**: if
round 2 still has blockers, the design is wrong; tell the user what is unresolved instead of
shipping.

### 7 · Narration (optional) and delivery

Without a recording the page reads its captions with the browser's own voice. For recorded
narration:

```sh
node <skill>/scripts/studio-voice.mjs <page.html>            # needs: npm install --no-save kokoro-js
node <folder>/build.mjs
node <skill>/scripts/check-studio.mjs <page.html> --keep-shots
node <skill>/scripts/studio-review.mjs verify <page.html>
```

Embedding narration is the one change that does not void a review. Then give the user the HTML file
and one line on what to try in it.

## Rules the code enforces

1. **Single source of truth.** `simModel` is called every frame; scene, telemetry, chart,
   challenge and every live number in the text read its output. A scene that integrates its own
   motion fails review.
2. **Color Lock.** Structure: `clayLight`, `clayMid`, `clayDark`, `graphite`. Meaning: `orange`
   drive · `cobalt` fields and normal g · `ember` high g and heat · `teal` airtime · `gold` energy.
3. **Two labels per step**, at most 36 characters, never over each other or the HUD.
4. **Dim & Illuminate / Progressive Reveal.** `focus` lights the parts a step is about; `reveal`
   keeps overlays hidden until the narration reaches them.
5. **Variant-key rule.** A step never sets a parameter that a preset owns.
6. **A verified challenge.** Unsolved on arrival, solvable with one slider or one preset, and its
   success line states what the learner just proved.
7. **Draft guard.** A forked starter cannot pass the gate until its `draft` line is removed.
8. **Plain viewer copy.** No em dashes or emoji in anything the viewer reads. The shell supplies
   the settings, playback, Freeze ride, keyboard orbit and challenge wording; a storyboard does
   not restate them.
9. **Locked review.** `review.json` is tied by SHA-256 to the page, the four source files and the
   four screenshots. Change any of them and it is void.

## Manuals

- `references/ride-physics.md`: the physics library (`src/sim/`): tracks, trains, towers,
  pendulums, spinning rides; the formulas; how to test a model.
- `references/ride-engine.md`: the 3D engine (`src/studio/engine/`): stage, Color Lock, track
  hardware, trains, flat-ride parts, force overlays, performance rules.
- `references/studio-director.md`: the model contract, the trace chart, the storyboard schema, the
  QA handle.
- `references/studio-qa.md`: what the gate checks, the review protocol, and how to fix each failure.

When you are working inside a checkout of this repository, also read
`.agents/skills/ride-visualization/SKILL.md`. It adds a playbook for each ride family (including
the two with no shipped example), notes on writing a storyboard that stays true when a slider
moves, the checklist of what reviewers here have blocked, and two scripts:
`scripts/storyboard-report.mjs` prints every caption at both ends of every slider, and
`scripts/contact-sheet.mjs` puts the four review screenshots on one sheet. Run the report before
you spend a review round.

## Shipped examples

| example | teaches | challenge |
| --- | --- | --- |
| `lift-hill-coaster` | energy: one chain lift, then gravity; airtime; banking; magnetic brakes | raise the lift until the airtime hill gives true airtime, 0 g or less |
| `launch-loop-coaster` | linear-motor launch; why loops are teardrops, not circles | find the slowest launch that still holds riders in at the top |
| `drop-tower` | free fall is 0 g; eddy-current brakes; why magnets alone never stop it | raise the release until the fall lasts three full seconds |
| `swinging-ship` | a pendulum keeps its own time; a small tyre pumps it; light at the top, heavy at the bottom | swing until the end row's seat load at the top reaches zero |
| `wave-swinger` | why chairs fly outward; why rider weight does not change the angle | spin until the chairs fly at 45° |

Build them all with `npm run build`; open any of them from `gallery/` without building.
`npm run check` builds and gates all five and reports whether each carries a valid review;
their review screenshots are committed under `shots/` because `review.json` is locked to them.
`examples/REVIEW-STATUS.md` records where each example's review stands and what is open.
