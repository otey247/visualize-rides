# What reviews changed: real before-and-after pairs

Every pair below comes from this repository. The "before" passed its tests and the Chrome gate.
A reviewer, or the storyboard report, found it anyway. The "before" lines are paraphrased from the
review records (`examples/<slug>/review.json` at the repository root); the "after" lines are what
ships. Read them for the pattern, not the wording.

## Things the page said

**A rule stated without its condition** (lift-hill coaster, banked turn)

- Before: "The track banks so that the tilt sends the load down through the seat."
- After: "The track banks fifty-eight degrees, the right tilt for fifty-nine kilometres an hour: at
  that speed the whole load goes straight down through the seat. This train takes the turn at
  {turnSpeedKmh}, which loads riders with {turnG:1} g and leaves {turnSideG:1} g pushing them
  sideways."
- Why: the first sentence is true at one speed. A physics reviewer recomputes it at the slider
  ends.

**Riders leaving the seat, no restraint in sight** (lift-hill coaster, airtime)

- Before: "Riders float free of the seat."
- After: "At zero they would be weightless, held in only by their lap bars."

**A safety-sounding claim** (drop tower, release)

- Before: label "Latch hooks: the only connection".
- After: label "Latch hooks hold the gondola", and the caption describes the hooks under the catch
  car and the shoulder restraints.
- Why: "the only connection" says the ride has a single point of failure. The model knows nothing
  about redundancy, so the page should not say anything about it.

**The model presented as the real thing** (drop tower, final approach)

- Before: the gondola "creeps" at 25 km/h and buffers stop it, stated as how drop towers work.
- After: "On this simplified tower it only balances gravity at about {terminalSpeedKmh} kilometres
  an hour, so buffers take the last few metres. Real towers arrive much slower, but need a final
  stop too."

**Success text true at one end of the accepted range** (swinging ship, challenge)

- Before: check passes from 70° to 75°; success text opens "Seat load zero".
- After: "Seat load gone: {endTopG:2} g. The end row now swings {endTopDeg} degrees round from
  straight down… Past ninety degrees the lap bars hold them in." A test walks the whole accepted
  range.

**Half of the wrong quantity** (swinging ship, period)

- Before: "a swing half as high takes barely less time". The test halved the angle.
- After: "a swing half as wide is only a little quicker".

**A caption false at the far end of a slider** (launch-and-loop, upside down). Found by the
storyboard report, after the physics reviewer had passed the page.

- Before: "…so riders stay pressed into their seats, here at {loopTopG:1} g." At the slow end of
  the launch slider that read "pressed into their seats, here at −0.3 g".
- After: "While the train is fast enough, the track has to push it round the curve, and that push
  presses riders into their seats: {loopTopG:1} g here. Launch too slowly and it falls below zero,
  and the harnesses hold the riders instead."
- Why: the number was live and the sentence around it was not. Making a number live is half the
  job; the words have to survive every value it can take.

**The name promising more than the model** (wave swinger)

- Before: a level chair swing presented as a wave swinger.
- After, in the first caption: "Real ones also tilt the crown to make the wave; this model keeps
  it level to show the swing itself."

## Things the page showed

**The subject too small to see** (drop tower, fail-safe step)

- Before: the buffers were a thin sliver under the gondola; the label's dot sat on nothing.
- After: thicker buffers, a camera framed on the catch, the label anchored on the rod.

**The background under the HUD** (launch-and-loop, brakes step)

- Before: a close view of the brake run. The launch track, far behind it, ran through the page
  title, and the station sat behind the buttons.
- After: lower elevation, lower zoom, target shifted until the corners were empty.

**The label on the wrong thing** (launch-and-loop, brakes step)

- Before: "Eddy-current brake fins" pointed at the middle of the brake run, where the train parks.
- After: anchored at the entry end of the fins, which the train has cleared for most of the step.

**A step about a force with no force drawn** (launch-and-loop, brakes step)

- Before: the caption said drag grows with speed; the picture showed a train on a blue strip.
- After: an arrow on the train, pointing backward, whose length is `sim.brakeG`. It is long as the
  train arrives and shrinks as it slows.

**The first frame under a card** (launch-and-loop, opening view)

- Before: the far end of the circuit ran under the chart card and the base ran under the caption.
- After: the view pulled back and shifted clear of both, and two labels name the launch track and
  the loop so the frame says "launch coaster" before the caption is read.

**A label about a place with nothing in it** (launch-and-loop, top of the loop)

- Before: "Top of loop" was attached to the loop's side, because the loop part's anchor was there.
- After: an empty part registered at the apex: `stage.registerPart("loop_top", new THREE.Group(),
  { anchor: () => at(track.marks.loopTop, -0.9) })`.
