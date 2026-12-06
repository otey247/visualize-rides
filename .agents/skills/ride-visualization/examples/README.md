# Examples

Two kinds of example live here. For a complete, runnable page, look at the five in `examples/` at
the repository root; the table below says which of them shows what. The files in this folder are
the ones the shipped pages cannot give you.

## In this folder

| file | what it is |
| --- | --- |
| `ferris-wheel/` | a tested model and storyboard for the `wheel` family, with `PLAN.md` walking through it |
| `rotor-plan.md` | a plan for a ride whose family example it barely resembles |
| `review-fixes.md` | real before-and-after pairs: what reviews and the report changed |
| `declining-and-asking.md` | replies for requests that should not become a page |

## Where to look in the shipped pages

Paths are from the repository root.

| you need | look at |
| --- | --- |
| the design cache and phase windows for a tracked ride | `examples/lift-hill-coaster/model.mjs`, `design()` |
| energy readouts that add to 100% | `examples/lift-hill-coaster/model.mjs`, `kineticPct` / `potentialPct` |
| a preset that rebuilds the geometry | `examples/launch-loop-coaster/scene.mjs`, `rebuild()` and `layoutKey` |
| one caption comparing two designs the learner is not looking at | `examples/launch-loop-coaster/model.mjs`, `teardropMaxG` / `circleMaxG` |
| a g-force comb along the track | `examples/launch-loop-coaster/scene.mjs`, `gForceComb` |
| a force arrow whose length is the model's number | `examples/launch-loop-coaster/scene.mjs`, the `drag` arrow |
| a label for a place with nothing to draw | `examples/launch-loop-coaster/scene.mjs`, `loop_top` |
| slow motion for something that is over in a second | `examples/drop-tower/model.mjs`, the `catch` window's `rate` |
| holding the ride at one instant | `examples/wave-swinger/model.mjs`, the `freeze` window |
| a "where you sit" preset | `examples/swinging-ship/model.mjs`, `row` |
| a preset that proves something does not matter | `examples/wave-swinger/model.mjs`, rider mass |
| success text tested across the accepted range | `examples/swinging-ship/model.test.mjs` |
| live numbers checked at every preset | any `model.test.mjs`, the `unfilledKeys` test |
| a test of the whole ride's force envelope | `examples/launch-loop-coaster/model.test.mjs`, "stays rideable" |
