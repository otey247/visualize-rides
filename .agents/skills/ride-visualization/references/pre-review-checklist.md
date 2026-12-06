# Before you ask for a review

The independent review allows two rounds. Every item below is something a reviewer in this
repository has raised as a blocker. Each is cheap to find yourself and expensive to leave for a
reviewer, because a blocker in round 2 means the page ships unreviewed.

Run the report and the contact sheet first; most items are answered by reading their output.

```sh
node .agents/skills/ride-visualization/scripts/storyboard-report.mjs <slug>
node scripts/check-studio.mjs dist/<slug>.html
node .agents/skills/ride-visualization/scripts/contact-sheet.mjs <slug>
node scripts/shoot.mjs dist/<slug>.html --out <scratch folder>     # every step, not only four
```

## What the page says

The physics reviewer reads the model, the tests and the storyboard, and recomputes the numbers.

- [ ] **Every caption is true at both ends of every slider and on every preset.** Read the
      report's slider-extreme sections as if you had never seen the page. Look hardest at the
      numbers the report lists as typed.
- [ ] **The challenge's success text is true across the whole range its check accepts.** The
      report prints it at both ends of that range.
- [ ] **Every quoted number has a test,** including typed constants and "about" figures.
- [ ] **Each rule is stated with its condition.** A sentence that is true at one speed, one
      angle or one seat says which.
- [ ] **Where riders go light or negative, the restraint is mentioned.**
- [ ] **Nothing sounds like a safety claim the model cannot support.** No "the only connection",
      no "cannot fail". Describe the hardware instead.
- [ ] **Numbers that come from the model's simplifications are labelled as such,** and the caption
      says how real rides differ where that matters.
- [ ] **The ride is called what it is.** If the model leaves out something the name promises, the
      first caption says so.
- [ ] **Halves and doubles are of the right quantity.** Half the angle is not half the height;
      twice the speed is four times the force.
- [ ] **The hardware is real and generic.** No named park or ride, no records, no invented
      mechanism.
- [ ] **Rider forces stay inside what a person could take at every slider position,** over the
      whole ride and not only the part the page is about. If a preset deliberately goes beyond,
      the caption says no real ride runs that way.

## What the page shows

The visual reviewer sees the four gate screenshots and may shoot more steps.

- [ ] **The opening view shows the whole ride, clear of the chart card and the caption,** in both
      themes and at both window sizes.
- [ ] **The first frame says what kind of ride this is** without reading the caption.
- [ ] **On every step, the mechanism the caption names is visible** and is the brightest thing in
      the frame.
- [ ] **Nothing in the background runs through the title, the buttons or the chart card.** Check
      the close views especially: a far track at the top of the frame is easy to miss.
- [ ] **Each label's dot sits on the thing the label names,** for most of the step and not only at
      one instant.
- [ ] **The invisible quantity is drawn as a quantity.** A force is an arrow whose length follows
      the model; a profile is a comb. A step about drag with no drag on screen was a blocker.
- [ ] **Small hardware that a step is about is large enough to see** (buffers, fins, latch hooks),
      with a camera of its own if needed.
- [ ] **Color means something.** Structure is clay; orange is drive, cobalt is field and ordinary
      g, ember is heavy g and heat, teal is airtime, gold is energy.

## What you do with the result

- A blocker is fixed, not argued with. If the reviewer misread the page, change the page so that
  the misreading cannot happen.
- After round 2, stop. Fix what remains, and report the page as "blockers fixed, not re-reviewed".
  For a page that ships in this repository, write that in `examples/REVIEW-STATUS.md`.
- Never write a verdict yourself, and never start a new "round 1" to get past the limit. Starting
  the count again is the user's decision.
