# Review status of the shipped examples

Every example passes its model tests and the headless Chrome gate. The independent review is a
separate thing, and it is capped at two rounds per page — after that the rule is to say what is
open, not to keep asking new reviewers until one agrees. This file is that statement.

`npm run check` prints the same status for each example; `review.json` in each folder is the last
record the reviewers left.

| example | independent review | what that means |
| --- | --- | --- |
| `wave-swinger` | **valid** — both reviewers passed it | `studio-review.mjs verify` accepts it. Their nits are in `review.json`. |
| `launch-loop-coaster` | **not valid** — physics passed, visual had 2 blockers in the last round | Both blockers were fixed afterwards, and one caption was corrected later (below). The page as it is now has not been seen by a reviewer. |
| `lift-hill-coaster` | **not valid** — visual passed, physics had 2 blockers in the last round | Both blockers were fixed afterwards. The fixed page has not been seen by a reviewer. |
| `drop-tower` | **not valid** — physics had 2 blockers and visual had 1 in the last round | All three were fixed afterwards. The fixed page has not been seen by a reviewer. |
| `swinging-ship` | **not valid** — visual passed, physics had 2 blockers in the last round | Both blockers were fixed afterwards. The fixed page has not been seen by a reviewer. |

For the four that are not valid, `review.json` is locked to the page the reviewers saw, which is no
longer the page that ships. `verify` rejects it for both reasons: open blockers, and changed files.

## What the last round found, and what was changed

### launch-loop-coaster

- *Brakes step: the camera pushed the scene under the title and buttons, the fins were hard to
  see, and nothing showed the drag.* The view was reframed, the label now points at the fins, and
  a drag arrow on the train shrinks as the train slows.
- *Opening view: the far end of the track ran under the chart card, the base ran under the
  caption, and nothing said "launch coaster".* The view was reframed clear of both, and the launch
  track and the loop are labelled.
- **Found after the review, by a script and not by a reviewer.** The "Upside down" step said the
  train is fast enough that riders "stay pressed into their seats". That is true at the default
  launch speed and false at the slow end of the slider, where the model gives −0.3 g at the top
  of the loop. `.agents/skills/ride-visualization/scripts/storyboard-report.mjs` prints every
  caption at both ends of every slider, and that is where it showed. The caption now states the
  condition and says the harnesses hold riders when it is not met, and the label reads "Seat force
  at the top". Both reviewers had read the earlier wording and neither raised it.

### lift-hill-coaster

- *"Riders float free of the seat" with no mention of restraints.* The airtime step and the
  challenge now say riders are held in by their lap bars.
- *"The tilt sends the load down through the seat" stated as a rule; it is true at one speed.* The
  step now names the speed the bank suits and quotes the sideways load this train actually has,
  live from the model.

### drop-tower

- *"Latch hooks: the only connection" read as a single point of failure.* The step now describes
  the hooks under the catch car and the shoulder restraints, and makes no "only" claim.
- *The slow final approach and the buffer stop follow from the simplified brake model, but were
  presented as how real towers behave.* The step now says "on this simplified tower" and that real
  towers arrive much slower.
- *The buffers could not be seen on the fail-safe step.* They are drawn larger and the camera
  frames the catch.

### swinging-ship

- *The success text said "seat load zero", which was only true at one end of the accepted range.*
  The check and the text now agree, the numbers are live, and a test covers the whole accepted
  range.
- *"A swing half as high takes barely less": the test halves the angle, not the height.* The
  narration now says "half as wide", and the test checks it at the slider extremes.

## How to make them valid

Each needs a new review cycle on the page as it is now:

```sh
node scripts/studio-review.mjs brief dist/<slug>.html       # two prompts, two fresh reviewers
node scripts/studio-review.mjs seal dist/<slug>.html --conceptual reply-1.json --visual reply-2.json
```

That is a decision for a person, not for the agent that built the pages: starting the count again
is exactly what the two-round rule exists to stop an agent from doing on its own.
