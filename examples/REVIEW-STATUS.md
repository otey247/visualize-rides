# Review status of the shipped examples

Every example passes its model tests and the headless Chrome gate. The independent review is a
separate thing, and it is capped at two rounds per page, after that the rule is to say what is
open, not to keep asking new reviewers until one agrees. This file is that statement.

`npm run check` prints the same status for each example; `review.json` in each folder is the last
record the reviewers left.

**No example carries a valid review at present.** The shared page shell was changed to follow the
project's human-centered design rules ([docs/ux-review.md](../docs/ux-review.md)): the controls,
their wording, the layout on narrow windows and the keyboard behavior. That changed all five built
pages and their screenshots after the second review cycle below had finished, so four reviews that
were valid on `main` are void again. No physics, scene or storyboard text changed in that pass.

| example | independent review | what that means |
| --- | --- | --- |
| `wave-swinger` | **not valid.** Both reviewers passed it (first cycle) | The story they passed is unchanged. The page chrome they saw is not the chrome that ships. |
| `launch-loop-coaster` | **not valid.** Both reviewers passed it (second cycle, round 1) | Same: only the shared page shell differs from what they saw. |
| `lift-hill-coaster` | **not valid.** Both reviewers passed it (second cycle, round 2) | Same. |
| `drop-tower` | **not valid.** Both reviewers passed it (second cycle, round 2) | Same. |
| `swinging-ship` | **not valid.** Visual passed, physics had 1 blocker in round 2 of the second cycle | The blocker was fixed afterwards, and the page shell has changed since. Neither has been seen by a reviewer. |

For all five, `review.json` is locked to the page the reviewers saw, which is no longer the page
that ships. `verify` rejects each for changed files, and `swinging-ship` also for its open blocker.

## The second review cycle

The person who owns this repository asked for a second cycle on the four pages that had no valid
review, which restarts the two-round count for them. Each round used two new fresh-context
reviewers per page, one for physics and one for visuals, and none of them had seen an earlier round.

### Round 1

- `launch-loop-coaster`: both passed.
- `lift-hill-coaster`: physics had 1 blocker and visual had 3.
  - *The banked-turn speed was printed with no unit, next to a different speed with one.* It now
    reads "kilometres an hour".
  - *The brakes step talked about fins that could not be seen.* A fin under each car is drawn and
    lit on that step, and the magnets have their own label.
  - *The 58° bank was in the text but not on screen.* A gauge at the middle of the turn (a level
    line, the tilted track line and the angle between them) carries a "58° bank" label.
  - *The top of the lift sat under the chart card, and the anti-rollback label pointed at the
    wrong thing.* The lift view was reframed. The hook under the front car and the dogs under each
    car are drawn, and the label points at the dogs.
- `drop-tower`: visual had 1 blocker. *The fail-safe step was about the buffers, but none could
  be seen, and its two labels sat 13 px apart.* The step's loop now opens just after the brakes
  take hold, so the gondola is seen braking down onto the extended buffers. The magnets label is
  anchored on the other side of the tower. (A first attempt opened the loop earlier, in free fall;
  a probe of the model caught it before the gate was run.)
- `swinging-ship`: visual had 1 blocker. *The end-row marker was a bare dot in empty air, joined
  to the pivot by a long line.* It is now a faded copy of the end row (bench and riders) at its
  turning point, with an angle arc from straight down.

### Round 2

- `lift-hill-coaster`: both passed.
- `drop-tower`: both passed.
- `swinging-ship`: visual passed. Physics had 1 blocker. *"A full boat and an empty one keep
  almost exactly the same beat" is untested, and the model cannot show it: it has no mass in it.*
  The round-1 physics reviewer had passed the page and listed the same sentence as a nit. **Fixed
  after the last round:** the sentence now says "Longer arms make a slower beat", which a test
  asserts (the period grows with the square root of the arm length). No reviewer has seen this
  wording.

There is no round 3, so the cycle ends with `swinging-ship` not valid.

## The first review cycle

### launch-loop-coaster (first cycle)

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

### lift-hill-coaster (first cycle)

- *"Riders float free of the seat" with no mention of restraints.* The airtime step and the
  challenge now say riders are held in by their lap bars.
- *"The tilt sends the load down through the seat" stated as a rule; it is true at one speed.* The
  step now names the speed the bank suits and quotes the sideways load this train actually has,
  live from the model.

### drop-tower (first cycle)

- *"Latch hooks: the only connection" read as a single point of failure.* The step now describes
  the hooks under the catch car and the shoulder restraints, and makes no "only" claim.
- *The slow final approach and the buffer stop follow from the simplified brake model, but were
  presented as how real towers behave.* The step now says "on this simplified tower" and that real
  towers arrive much slower.
- *The buffers could not be seen on the fail-safe step.* They are drawn larger and the camera
  frames the catch.

### swinging-ship (first cycle)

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
