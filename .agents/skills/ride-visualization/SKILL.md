---
name: ride-visualization
description: Build, extend or fix an interactive 3D explainer of a roller coaster or theme-park ride in this repository. Use this whenever someone here asks to visualize, explain, simulate, animate or "show" a ride — "how does a drop tower work", "why are loops teardrops", "add a Ferris wheel example", "make a page about airtime" — and also when they ask to change, fix, re-review or add a preset to one of the pages in examples/, even if they never say "explainer" or "visualization". Covers choosing the ride family, the physics model and its tests, the 3D scene, the narrated storyboard, the checks to run before spending a review round, the independent review and what to report at the end.
compatibility: Works inside a checkout of the visualize-rides repository. Needs Node.js 22+, `npm install` run once at the repository root, and Chrome or Chromium for screenshots and the gate. The review step needs an agent that can start sub-agents.
metadata:
  version: "1.0.0"
---

# Ride visualization

This repository is a kit for one job: turn a question about a ride into a single HTML file that
someone can orbit, step through, listen to and play with. This skill is how to do that job well
here. All paths are relative to the repository root.

The root `SKILL.md` and `references/` are the manuals for the kit's API. This folder adds what the
manuals do not have: what to build for each kind of ride, how to write a storyboard that stays
true, and the mistakes that have already cost a review round in this repository.

## First, decide which job this is

| the request | do this |
| --- | --- |
| a ride the kit can model | follow **New ride** below |
| a change to a page in `examples/` | follow **Changing a shipped example** |
| "something about rides", no ride named | ask which ride; offer two or three the kit does well |
| a dark ride, simulator, bumper cars, queues | say the kit has no physics for it; offer the nearest ride it can explain |
| a named real ride, or a record | explain the ride *type*; do not quote facts about the real one unless you have verified them |

`node src/studio/router.mjs "<the request>"` gives the first four answers: a family, `out-of-kit`,
or `null`. When it does not give a family, the honest reply is a short message, not a page.
`examples/declining-and-asking.md` shows what those replies look like.

## New ride

Each step ends with a command that has to succeed. Read the reference named in a step when you
reach it, not before: they are long and each one matters at one moment.

### 1. Route, then read the family's playbook

```sh
node src/studio/router.mjs "<the request>"
```

Open `references/ride-families.md` at that family. It says which example to start from, which
physics calls give the numbers, what the page should teach, and which traps that family has.
`wheel` and `water` have no example of their own, so their sections matter most.

### 2. Scaffold

```sh
node scripts/new-ride.mjs <slug> --topic "<the request>"
```

This copies the family's example into `examples/<slug>/` as a draft that already builds. Work by
changing one thing at a time and keeping it running. If the scaffolder refuses, tell the user what
it said; pass `--family` only when you are sure.

### 3. Write the facts down before any code

At the top of `model.mjs`, in a comment: how this ride is really driven, braked and restrained; the
one idea the page teaches, as a sentence; three to five design numbers with the formula each comes
from. A page built on an invented mechanism fails review, and nothing later in the pipeline can
repair it. If you do not know how the hardware works, find out first.

### 4. Model and tests

```sh
node --test examples/<slug>/model.test.mjs
```

`simModel(params, variant, t)` is the only place physics happens. The scene, the readouts, the
chart, the captions and the challenge all read what it returns. Write the tests first; the list of
what to assert is in `references/ride-families.md` under each family, and
`examples/ferris-wheel/` is a small, complete model with its tests for a family that has no shipped
example.

### 5. Scene

```sh
node examples/<slug>/build.mjs
node scripts/shoot.mjs dist/<slug>.html --steps 0,2,4
```

The scene draws the model's output and computes nothing. Look at the screenshots as you go. If you
cannot see a step's mechanism in the picture, the step is not finished, however good the caption is.

### 6. Storyboard

Read `references/storyboard-craft.md`, then write the steps in `build.mjs`. The rule that matters
most: every number a slider or preset can move is written as a live placeholder such as
`{topSpeedKmh}`, never typed, because the sliders are open on every step and a typed number goes
wrong the moment someone moves one. Delete the `draft` line when the storyboard is yours.

### 7. Check it yourself before anyone else does

```sh
node .agents/skills/ride-visualization/scripts/storyboard-report.mjs <slug>
```

The report prints every caption, label and challenge text with the numbers filled in: at the
defaults, for every preset, and at both ends of every slider. Read them. It also lists numbers you
typed by hand and shows what the success text says across the whole range that solves the
challenge. The typed list is a prompt to check each one, not a list of faults: a typed number is
fine when no slider or preset can move it and a test asserts it.

Then go through `references/pre-review-checklist.md`. The review allows two rounds and no more, so
a problem you could have found here is an expensive one to leave for a reviewer.

### 8. The Chrome gate

```sh
node scripts/check-studio.mjs dist/<slug>.html
node .agents/skills/ride-visualization/scripts/contact-sheet.mjs <slug>
```

The gate loads the page in headless Chrome at two window sizes and fails on anything a viewer would
notice. It takes a minute or two for one page, so give the command a long timeout. Fix the page,
not the check. The contact sheet puts the four review screenshots in one image so you can look at
exactly what the visual reviewer will see.

### 9. Independent review

```sh
node scripts/studio-review.mjs brief dist/<slug>.html
```

This prints two prompts: a physics auditor and a visual director. Send each to a separate sub-agent
that has none of your context, read-only, then `seal` their two replies (`references/studio-qa.md`
has the exact commands). You do not write a verdict yourself, because you know what the page is
meant to show and they only know what it shows.

Fix every blocker, gate again, and run round 2 with new reviewers. There is no round 3: if round 2
still has blockers, fix what you can and tell the user plainly that the fixed page has not been
re-reviewed. If you cannot start sub-agents at all, say the page is unreviewed. Both are fine
outcomes to report. A review you wrote yourself, or a fresh "round 1" started to get around the
limit, is not.

### 10. Hand it over

Give the user the file and a short report in this shape:

```
Page:    dist/<slug>.html
Try:     <one thing to do in it, usually the challenge>
Checks:  model tests <n>/<n> · gate PASS|FAIL · review valid | not valid: <why>
Simplified: <what the model leaves out that a real ride has>
```

If the ride is to ship in this repository, also add it to the tables in `README.md`, the root
`SKILL.md` and `examples/REVIEW-STATUS.md`, run `npm run gallery`, and commit `shots/<slug>/` with
`examples/<slug>/review.json`.

## Changing a shipped example

A review is locked to the exact page, its four source files and its four screenshots. So:

- Any change to `examples/<slug>/` voids that example's review. Rebuild, run the gate, then either
  get a new review or update `examples/REVIEW-STATUS.md` to say what changed and that it has not
  been re-reviewed.
- A change under `src/` is bundled into **every** page, so it voids every review at once. Prefer a
  change in the example's own `scene.mjs` or `model.mjs` when that does the job, and when `src/`
  really has to change, say in your report that all five reviews are now void.
- A new preset or slider changes what every caption has to stay true for. Run the storyboard
  report again and read the new columns.
- `npm run check` rebuilds and gates all five and prints each review's status. Run it before you
  report. It takes five to ten minutes: run it in the background or with a long timeout.

## What is in this folder

| path | read it when |
| --- | --- |
| `references/ride-families.md` | choosing what to build: per-family physics calls, parts, numbers, beats, tests and traps |
| `references/storyboard-craft.md` | writing steps, captions, labels, cameras and the challenge |
| `references/pre-review-checklist.md` | before the gate and before each review round |
| `examples/README.md` | looking for a pattern to copy: which shipped example shows what |
| `examples/ferris-wheel/` | a tested model for a family with no shipped example, with its plan |
| `examples/rotor-plan.md` | a second worked plan, for a ride the spinner example does not resemble |
| `examples/review-fixes.md` | real before-and-after pairs from this repository's reviews |
| `examples/declining-and-asking.md` | replies for requests that should not become a page |
| `scripts/storyboard-report.mjs` | step 7 |
| `scripts/contact-sheet.mjs` | step 8 |
| `evals/` | test prompts for this skill, with what a good result looks like |

The kit's own manuals, for API detail: `references/ride-physics.md`, `references/ride-engine.md`,
`references/studio-director.md`, `references/studio-qa.md` at the repository root.
