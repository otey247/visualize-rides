# Worked example: a Ferris wheel

The request: *"How does a Ferris wheel work, and why doesn't it feel like anything even though
you're going in a circle?"*

This folder is the first half of that page: the facts, the model, its tests and the storyboard.
The `wheel` family has no shipped example, so this is the reference for it. There is no scene
here; the last section says what the scene needs.

```sh
node --test .agents/skills/ride-visualization/examples/ferris-wheel/model.test.mjs
node .agents/skills/ride-visualization/scripts/storyboard-report.mjs .agents/skills/ride-visualization/examples/ferris-wheel
```

## 1. Route

```sh
node src/studio/router.mjs "How does a Ferris wheel work, and why doesn't it feel like anything?"
```

```json
{ "family": "wheel", "example": "wave-swinger", "supported": true, "confidence": "high",
  "matched": ["observation wheel"],
  "note": "No wheel example ships yet. Start from the spinning-ride example for the stage and hub, and use wheelSeat() for the numbers." }
```

The note matters. The scaffolder will copy the chair-swing page, which is the right stage and
the wrong ride: nearly all of its model and storyboard get replaced.

## 2. The facts, before any code

They are the comment at the top of `model.mjs`. Three things were settled there:

- **The one idea.** The question already contains it: you go in a circle and feel nothing. The
  page has to show that the same v²/r that flattens riders against a rotor wall is a few
  hundredths of a g here.
- **The hardware.** Rim drive tyres, cabins hung from pivots. Nothing exotic, nothing invented.
- **The numbers.** Radius 20 m and one turn a minute are plausible for a mid-sized fairground
  wheel. Everything else follows from ω²·r/g = 0.022.

## 3. The model

`model.mjs` is about 130 lines and shows every part of the contract:

| part of the contract | where |
| --- | --- |
| `DEFAULTS`, `VARIANTS`, `CONTROLS` exported | top of the file |
| the expensive part cached per slider setting | `design(rpm, radius)` |
| results that hold still, for captions | `stats`: `topG`, `bottomG`, `swingPct`, `weightlessRpm`, … |
| a stretch of the ride per step | `windows`: `turn`, `top`, `bottom`, looped in `simModel` |
| a `layoutKey` that changes when geometry does | `wheel:<radius>` |
| chart arrays that keep their identity | `trace` built once in `design()`, only `cursor` changes |
| the challenge as a function the tests can call | `challengeSolved(sim)` |

Two fields exist only because a caption needed them. `realSwingPct` is the top-to-bottom change at
the wheel's real speed whatever the slider says, and `weightlessRatio` is how many times faster the
wheel would have to turn. If a sentence needs a number, the model returns it.

## 4. The tests

`model.test.mjs` follows the list in `references/ride-families.md` ("Every model"), in that order.
The ones specific to a wheel: felt g at top and bottom against 1 ∓ ω²·r/g at every slider
position; weightlessness exactly at ω²·r = g; rim speed against ω·r; identical g for two rider
masses.

## 5. The storyboard, and what the report found in its first draft

`storyboard.mjs` holds the seven steps. The first draft passed its tests and was still wrong in
three places. The report showed each one at the fast end of the speed slider:

| first draft | at 6.5 rpm it read | now |
| --- | --- | --- |
| "…and the seat hardly changes how hard it pushes." | the same, while the seat force swung from 0.06 g to 1.94 g | "From top to bottom, the push of the seat changes by {swingPct} percent of their weight." |
| "so a little of gravity does that job" | nearly all of gravity was doing it | "so part of gravity does that job" |
| "…changes by {swingPct} percent of your weight. At the speed real wheels turn, that is too small to notice." | "changes by 189 percent… that is too small to notice" | the real-speed figure is its own live number, `{realSwingPct}`, in the next step |

None of these is a wrong number. Each is a typed *judgement* ("hardly", "a little", "too small")
sitting next to a live number. Judgements go stale exactly as numbers do.

The titles changed for the same reason: "A little lighter at the top" became "Lighter at the top".

## 6. What the scene needs

Fork with `node scripts/new-ride.mjs ferris-wheel --topic "…"`, copy `model.mjs` and the tests
over the forked ones (fix the import path), move the steps into `build.mjs`, then build the scene:

| part id | built from (see `references/ride-engine.md`) | notes |
| --- | --- | --- |
| `base` | `plinth` | sized for the 30 m wheel so it never changes |
| `frame` | `aFrameGeos` | two A-frames carrying the axle |
| `rim`, `spokes` | `ringGeo`, `strutField` | rebuilt when `layoutKey` changes |
| `cabins`, `cabin` | `mergedSolid` | each cabin counter-rotated by the wheel angle so its floor stays level; `cabin` is the tracked one |
| `pivot` | an empty group anchored at the tracked cabin's hanger | somewhere for the label to point |
| `drive` | `driveTyre` | at the bottom of the rim, accent `orange` |
| `gforce` | `vectorArrow` | from the tracked cabin, length from `sim.gVert` |
| `gcomb` | a comb around the rim, height from `trace.series[0].values` | shows how flat felt g is |

Cameras: `hero` (whole wheel, clear of the chart card), `drive` (base of the rim), `cabin`
(following the tracked cabin), `top`, `bottom`, `tune` (hero, lower in the frame for the
challenge card).

Then steps 7 to 10 of the skill: report, checklist, gate, review.
