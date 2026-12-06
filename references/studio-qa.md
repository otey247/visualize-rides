# QA: the gate, the review, and how to fix what they find

Three things stand between a build and the user, in this order:

| check | command | proves |
| --- | --- | --- |
| model tests | `node --test <folder>/model.test.mjs` | the numbers are right |
| Chrome gate | `node scripts/check-studio.mjs <page.html>` | the page works and reads cleanly |
| independent review | `node scripts/studio-review.mjs brief` → two reviewers → `verify` | someone who did not build it agrees |

## Looking before checking: `shoot.mjs`

```sh
node scripts/shoot.mjs dist/<slug>.html --steps 0,2,4          # shots/<slug>/look/stepK-light.png
node scripts/shoot.mjs dist/<slug>.html --steps 3 --theme dark --variant circle --tune
node scripts/shoot.mjs dist/<slug>.html --steps 6 --sim '{"liftHeight":44}' --wait 4000 --size 1024x700
```

It prints each step's telemetry, the frame rate and any runtime issue. Use it constantly while
building; it is ten times faster than the gate. Its files are scratch, kept in `look/` so they can
never be mistaken for the four screenshots the gate writes for review.

## The Chrome gate

`check-studio.mjs` opens the page in headless Chrome (software WebGL) at 1280×720 and 1024×700.
It fails on:

**Contract**
- no `STUDIO_CONFIG`, no `window.__studio`, scene failed to mount, `engineKind` is not `"ride"`
- `simModel` takes fewer than three arguments (the Director only animates time-driven models)
- the page is still a `draft`
- a blank or single-color canvas

**Storyboard** (also checked without a browser; see `auditStoryboard`)
- fewer than 4 or more than 9 steps; duplicate or over-long tabs; narration under 60 or over 340 characters
- more than two labels on a step, labels over 36 characters (a live number counts as four)
- `focus`, `reveal`, `accents`, label targets or camera presets that the scene never registered
- a focused or labelled part that the step's own `reveal` list hides
- a step that sets a parameter a preset owns (variant-key rule)
- no `tryOut` anywhere
- an em dash or an emoji in any text a viewer reads (title, labels, narration, challenge text)

**Every step, both window sizes**
- telemetry that is blank or contains `NaN`, `undefined`, `Infinity`
- a live number (`{field}`) in the narration, a label or the challenge text that the model does not
  return as a finite number
- any non-finite number in the model output
- a label that is off screen, clipped, hidden behind the HUD, or overlapping another label
- HUD panels colliding with each other (title, chart, caption, dock, challenge card)
- a trace chart with mismatched array lengths, no finite points, or a cursor outside its range
- a challenge that does not open on its step, or is already solved on arrival

**Interaction**
- a preset that does not change the model output
- a slider whose minimum, middle and maximum give the same model output
- a challenge that no single slider position (11 are tried per slider) and no preset can solve
- the Tune panel covering the caption
- the dark theme failing to apply
- any console error or runtime issue logged by the Director

On success it writes, into `shots/<slug>/`:

```
step0-light.png   step0-dark.png   mid-focus.png   final-step.png   .studio-check.json
```

The stamp records the SHA-256 of the page it checked, the hash of each screenshot, and every
step's caption and labels as the page rendered them (live numbers filled): the review brief quotes
those, so reviewers judge the words a viewer reads. `--no-shots` runs the audit only (no stamp).
`--keep-shots` re-checks a page without retaking its screenshots; it is refused if the page changed
in anything but embedded narration audio. `--json` prints the result as JSON.

### Fixing gate failures

| failure | usual cause | fix |
| --- | --- | --- |
| `no STUDIO_SCENE was mounted`, or the canvas is blank | exception in `mount()`, or the camera is pointed at nothing | run `shoot.mjs` and read the runtime issues it prints |
| `simModel returned non-finite numbers at sim.x` | divide by zero at `t = 0`, or a phase window with no samples | clamp in the model; add a test that calls `simModel` at `t = 0`, mid-window and `1e6` |
| `callouts "A" and "B" overlap` / `callout "A" overlaps the chart` | two labels on neighbouring parts, or a label under a HUD card | change `place` (`left`/`right`/`top`/`bottom`), move the camera, or drop a label |
| `callout on "x" is off screen or hidden` | the part is behind the camera, or not revealed on that step | pick a camera preset that shows it; add it to `reveal` |
| `callout "A" is clipped` | text too long for the chip | shorten it: the budget is 36 characters |
| `preset "X" gives exactly the same model output as "Y"` | the model ignores the preset's defaults | read the preset's keys from `params` |
| `slider "X" changes nothing in the model` | the design cache key does not include the slider | add it to the key |
| `the challenge is already solved on arrival` | the check is true at the defaults | tighten the threshold or move the default |
| `no single slider position or preset solves the challenge` | it needs two sliders at once, or lies outside the range | widen the range or rewrite the check around one control |
| `focus id "x" is hidden by this step's reveal list` | forgot to add the overlay to this step's `reveal` | add it |
| `step.sim sets "x", which a variant owns` | a step forces a parameter the preset pill also controls | drop it from `step.sim`; let the preset decide |
| `{x} in the narration is not a number the model returns` | a live number names a field `simModel` does not return, or one that is `NaN` on this step | return it from the model (spread the design stats into the output), or fix the name |
| `page is still a draft` | the forked starter has not been made yours | rewrite the storyboard, delete the `draft` line in `build.mjs` |

## The independent review

The builder is the worst judge of their own page: they know what it is supposed to show. The review
is done by two sub-agents that start with no context.

```sh
node scripts/studio-review.mjs brief dist/<slug>.html            # round 1
```

`brief` refuses unless the gate stamp matches the page. It prints:

1. **Prompt 1: Ride Physics & Concept Auditor.** Reads `model.mjs`, `model.test.mjs`,
   `scene.mjs`, `build.mjs`; may run the tests. Recomputes quoted numbers from first principles,
   checks g signs and magnitudes, checks the hardware is real and generic, checks the teaching order
   and the challenge.
2. **Prompt 2: Visual Design Director.** Looks at the four screenshots (and may shoot more).
   Judges first-frame clarity, whether each mechanism is visible, Color Lock, overlays, dark theme,
   craft.
3. **The `review.json` skeleton**, written beside the model with SHA-256 locks already filled in.
   The locks describe what the reviewers are about to be shown.

Dispatch both in parallel, each as a fresh-context sub-agent, read-only. Prefer a different or
stronger model for the reviewers when the harness lets you choose. Save each JSON reply to a file
and seal:

```sh
node scripts/studio-review.mjs seal dist/<slug>.html --conceptual reply-1.json --visual reply-2.json
```

`seal` copies the two replies into the skeleton without touching the locks, then runs `verify`. The
finished file looks like this:

```json
{
  "sceneId": "drop-tower",
  "reviewer": "independent",
  "round": 1,
  "locks": { "html": "…", "sources": { "model.mjs": "…" }, "shots": { "step0-light.png": "…" } },
  "conceptual": { "reviewedBy": "fresh-context subagent", "verdict": "pass", "blockers": [], "nits": [] },
  "visual":     { "reviewedBy": "fresh-context subagent", "verdict": "pass", "blockers": [], "nits": [] }
}
```

```sh
node scripts/studio-review.mjs verify dist/<slug>.html      # any time later: is the review still valid?
```

`verify` fails if the reviewer is not `independent`, if either section is missing, has an open
blocker or a verdict other than `pass`, if `round` is above 2, or if the page, any source file or
any screenshot no longer matches its lock.

**Blockers.** Fix them, rebuild, run the gate (new screenshots), then `brief --round 2`, send the
new prompts to *new* reviewers, and `seal` again. Do not argue with a blocker in `review.json`; either fix it or, if
the reviewer is wrong, change the page so the misunderstanding cannot happen.

**Two rounds, then stop.** If round 2 still has blockers the concept or the scene needs rethinking.
Tell the user what is unresolved. Never mark a section `pass` yourself.

**Nits** are recorded and printed by `verify` but do not block.

## After review

Recording narration (`scripts/studio-voice.mjs`) and rebuilding changes the page bytes but not what
was reviewed, so the review survives it: run `check-studio.mjs --keep-shots`, then `verify` again.
Any other edit (one word of narration, one line of the scene) voids the review.

## Shipped examples: what is committed, and `npm run check`

A review is locked to four PNG files, and Chrome does not render identical bytes on every machine.
So for each shipped example the repository carries `shots/<slug>/` (the four screenshots that were
reviewed and the gate stamp) next to `examples/<slug>/review.json`. (`shots/*/look/` is scratch and
ignored; `dist/` is rebuilt, and builds are byte-for-byte reproducible.)

```sh
npm run check                 # build all, gate all, report each review's status
npm run check -- --review     # …and fail unless every example carries a valid review
npm run check -- --reshoot    # retake the review screenshots even where the page is unchanged
```

`check` keeps an example's screenshots when the page they show has not changed, so running it on a
clean clone modifies nothing and a valid review stays valid. Change an example and the gate retakes
its screenshots; the review is then void until two new reviewers have seen the new page.

Not every shipped example carries a valid review: `examples/REVIEW-STATUS.md` says which do, what
the reviewers found in the last allowed round, and what was changed afterwards.

## Reading a page by hand

Open the file and use the QA handle in the console:

```js
__studio.seekStep(3); __studio.setVariant("circle"); __studio.setSim({ launchSpeed: 84 });
__studio.state().sim        // scalars from the model right now
__studio.state().caption    // the caption as shown, live numbers filled
__studio.state().challenge  // { active, verified }
__studio.diagnostics()      // registered parts, camera presets, runtime issues
```

URL hash works too: `dist/<slug>.html#step=3&variant=circle&theme=dark`.
