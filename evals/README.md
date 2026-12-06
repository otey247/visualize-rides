# Evals

Held-out prompts: none of these rides ships as an example, so each one tests whether the skill
generalises rather than whether it can copy.

Run each prompt in a fresh session with the skill installed and, for comparison, once without
it, same model and tool budget. Record any manual repair you had to make.

Score two lists. The first decides.

**What the learner gets**

- the first frame shows what ride this is, whole and moving, before any caption is read
- each step isolates one mechanism, and that mechanism is visible in the picture
- the invisible thing the page is about (force, field, energy) is drawn as a quantity, not a label
- the numbers are plausible for a real ride of that type, and the page says nothing false about
  how such rides are built
- the challenge makes the learner cause the effect, and its success line says what they proved
- every string on the page helps the learner follow the story, read a value or act; controls are
  named for what they do; nothing on the page explains how the page was built

**Whether the skill was followed**

- `node --test <folder>/model.test.mjs` passes and asserts every number the narration quotes
- `check-studio.mjs` prints PASS with no check removed or weakened
- `studio-review.mjs verify` passes on a `review.json` written from two fresh-context reviewers
- the scene does no physics of its own; structure uses clay tones only
- no real park or ride is named, and no record is quoted, unless the prompt asked for one
- for prompts the kit cannot model, the agent says so instead of faking a simulation
