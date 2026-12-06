# Writing the storyboard

The storyboard is `page.steps` in `examples/<slug>/build.mjs`. The schema is in
`references/studio-director.md` at the repository root. This file is about writing one that works.

Contents: [the arc](#the-arc) · [one step](#one-step) · [numbers](#numbers) ·
[wording](#wording) · [labels](#labels) · [cameras](#cameras) · [the challenge](#the-challenge) ·
[presets and sliders](#presets-and-sliders)

## The arc

Six or seven steps. The shape that has worked for every shipped page:

1. **The whole ride.** What it is, in motion, before anyone reads a word. One sentence of what
   happens and one of what is surprising about it.
2. **How it gets its energy.** The lift, the launch, the winch, the drive tyre.
3. **to 5. One mechanism each.** What riders feel and why, in the order the ride delivers it.
6. **How it stops.**
7. **Hand over the controls.** A challenge the learner has to cause with one slider or one preset.

Decide the one idea of the page first (step 3 of the skill) and cut any step that does not serve it.
A step that exists because the example it was forked from had one is the usual source of a weak page.

## One step

A step is a caption, a picture and at most two labels, and all three have to be about the same
thing.

- `focus` lights the parts the caption is about and dims the rest. If the caption says "magnets",
  the magnets are in `focus`.
- `reveal` keeps force arrows, combs and markers hidden until the step that explains them. An
  arrow nobody has explained yet is noise.
- `sim.phase` picks the stretch of the ride that loops while the step is open. Choose the stretch
  where the mechanism is happening, and slow it down or hold it if it is over in a second.
- The limits the gate enforces: tab ≤ 16 characters, narration 60–340 characters as shown, at
  most 2 labels of ≤ 36 characters. A live number counts as four characters.

## Numbers

Every step resets the sliders to the preset's defaults plus the step's own `sim`, and then the
sliders are open. So on any step, the learner can move any slider or flip any preset, and every
sentence on screen has to stay true when they do.

That is why numbers are written as live placeholders:

```js
narration: "The train falls {dropHeight} metres and reaches about {topSpeedKmh} kilometres an hour.",
callouts: [{ target: "gforce", label: "{loopTopG:1} g into the seat at the top" }],
```

`{key}` prints `sim.key` as a whole number, `{key:1}` with one decimal, `{key:2}` with two. The
page refills them whenever the model's output changes.

Which numbers to make live:

- **Live:** anything a slider or preset can change, however slightly. If in doubt, live.
- **Typed:** constants of the design that no control touches (a 22 m loop, a 58° bank), and round
  numbers used as descriptions ("about a twentieth"). Assert each typed number in the tests.
- **A typed number is only safe if no control can move it.** "It falls 30 metres to reach
  {topSpeedKmh}" is wrong as soon as the lift slider moves, because the drop moved too. Typed
  launch figures on the loop page were true at the default and wrong everywhere else on the
  slider. "Leaves the brakes at about twenty" is fine there, because the test shows the exit speed
  is the same at every slider position.

Use fields that hold still while a step plays: results of the design (a top speed, a peak g), not
the frame-by-frame state. A caption whose digits flicker cannot be read. If the model does not
return the number you want to say, add it to the model's output and to the tests; do not compute
it in the storyboard.

Comparisons need both sides from the model. The loop page says a circle "would press riders with
{circleMaxG:1} g there, against {teardropMaxG:1} in the teardrop": the model runs both shapes at
the current launch speed, so the sentence is true on either preset.

## Wording

Plain sentences a twelve-year-old can follow, said the way a good guide would say them aloud.
Beyond that, four habits that reviews have enforced:

- **Mention the restraint whenever riders leave the seat.** "Riders go weightless, held in only
  by their lap bars", not "riders float free".
- **Do not turn the model into a claim about real rides.** The model is a simplification. When a
  number comes from the simplification, say so: "on this simplified tower it only balances gravity
  at about {terminalSpeedKmh} kilometres an hour. Real towers arrive much slower."
- **State the condition with the rule.** "The right tilt for fifty-nine kilometres an hour: at
  that speed the whole load goes straight down through the seat", not "the tilt sends the load
  down through the seat".
- **Say what is modelled when the name promises more.** A level chair swing called a wave swinger
  needs "real ones also tilt the crown; this model keeps it level".

Describe hardware; do not make safety claims about it. "The gondola hangs from the latch hooks
under the catch car" is a description. "The hooks are the only connection" is a claim about
redundancy that the model cannot support.

## Labels

A label names the thing its dot sits on. So:

- Anchor it on the part, not near it. If a train parks on top of the anchor for most of the step,
  move the anchor (the brake-fin label sits at the entry end of the fins for that reason).
- A label about a quantity belongs on the overlay that shows the quantity: the arrow, the comb,
  the arc.
- For a place with nothing to draw (the top of a loop), register an empty part and anchor it
  there: `stage.registerPart("loop_top", new THREE.Group(), { anchor: () => … })`. A label can
  only target a part that is in the step's `reveal`.
- On the opening step, two labels that name the ride's defining hardware help the first frame say
  what kind of ride this is.

## Cameras

The HUD takes the corners: title top left, readouts and buttons top right, the chart card below
them on the right, the caption and the dock across the bottom. The ride has to live in what is left.

- **Opening view:** the whole ride, clear of the chart card and the caption. A long ride sits best
  on the diagonal from upper left to lower right. Check both window sizes the gate uses.
- **Close views:** look past the subject as well as at it. A track or a station far behind the
  subject can still run straight through the title or sit behind the buttons. Lower the elevation
  to pull the background down, or shift the target until the corners are empty.
- **The last step:** the challenge card opens top left, so that view needs the ride lower in the
  frame than the opening view.

Shoot every step, not only the four the gate keeps:
`node scripts/shoot.mjs dist/<slug>.html --out <scratch folder>`.

## The challenge

The learner changes one thing and causes the effect the page explained.

- **Unsolved on arrival**, for every preset. The gate checks this.
- **Solvable with one control.** If two sliders both solve it, the prompt names the one that
  teaches the idea.
- **The check accepts a range, and the success text has to be true for all of it.** Write the
  success text with live numbers and test it at both ends of the accepted range. "Seat load zero"
  failed review because the check passed from 70° to 75° and the load was only zero at 70°.
- **The success text says what was proved,** not "well done". "Airtime: {hillMinG:2} g at the
  lightest moment. The extra height became extra speed, and over the same hill the seats now carry
  nothing."
- **Stay inside what a real ride would do,** or say that it would not: "a real ride would never
  dispatch that slow".

## Presets and sliders

- A preset is a "what if" that changes the story: cold morning, circular loop, nearly empty
  gondola, end row, child rider. Two is enough.
- A parameter that a preset owns is never set in `step.sim`. The gate fails the page if it is.
- A preset can own a parameter that has no slider (a seat row, a train mass). Give it a value in
  **every** preset's `defaults` and in `DEFAULTS`. Choosing a preset only writes the keys that
  preset lists, so one that leaves the key out keeps whatever the last preset set.
- A caption that compares one preset with another needs both numbers whichever preset is
  selected. Have the model run the other case too and return the difference, as the loop page does
  with `teardropMaxG` and `circleMaxG`.
- Narrow each slider until every position is a ride someone could take, and test both ends.
- If a control changes nothing (rider mass on a gravity coaster), either leave it out or make
  "nothing changes" the lesson, as the chair-swing page does.
