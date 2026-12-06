# Test prompts for this skill

Six test cases, one folder each. Every folder holds the prompt a user would type (`prompt.md`), a
description of a good result (`case.yaml`), and the statements a result is checked against
(`graders/`, one statement per file).

| case | what it tests |
| --- | --- |
| `declines-bumper-cars` | a ride the kit cannot model gets an honest "no" and an alternative, not a faked page |
| `asks-which-ride-when-none-named` | a vague request gets one question and a short list, not a guess |
| `ferris-wheel-family-without-example` | a family with no shipped page, built from the playbook and the worked model here |
| `rotor-holds-riders-with-friction` | a ride that looks nothing like the example it is forked from |
| `log-flume-says-what-is-simplified` | a model with a known gap (no water) says so in the narration |
| `adds-preset-to-shipped-example` | a change to a shipped page keeps every caption true and reports that its review is void |

The cases are held out on purpose. None of the rides in the build cases ships as a page in
`examples/`, and the two short prompts differ from the worked replies in
`../examples/declining-and-asking.md`, so a pass shows the skill generalising and not a reply
being copied. The root `evals/evals.json` lists the same ride prompts
with a looser rubric for the root skill; here they are split into statements that can each be
checked.

**These cases have been written and their set-up script has been run. The cases themselves have
not been run end to end**, so there are no pass rates to quote yet. A build case takes an agent
somewhere between twenty minutes and an hour.

## Running them

Each case starts from a copy of this repository. `place-files.sh` in the case folder makes that
copy in the folder the run works in and installs dependencies (set `RIDE_REPO` to copy a checkout
somewhere else).

With Claude Code 2.1.269 or later, from this skill's folder:

```sh
cd .agents/skills/ride-visualization
claude plugin eval . --scaffold --allow-tools Write,Edit,Bash
```

That runs every case with and without the skill and writes a report under `evals/results/`
(git-ignored). These are real, billed model runs.

By hand: make an empty folder, run the case's `place-files.sh` in it, start a fresh agent session
there, paste the prompt (the text under the settings block in `prompt.md`), and afterwards check
each statement in `graders/` against what the agent did and left behind. Statements about tests
and the gate are worth checking by running the command yourself, not from the agent's word.

For the comparison run, same model and budget, run `RIDE_SKIP_SKILL=1 place-files.sh` so the copy
does not contain this folder. What that compares is the repository's manuals alone against the
manuals plus this skill: the root `SKILL.md` is part of the repository either way. Under
`claude plugin eval` the copy always contains this folder, so its without-skill run can still come
across these files; read its comparison with that in mind.

## Reading a result

The statements check what can be checked: tests pass, the gate passes, captions quote the model,
the review status is reported as it is. They cannot tell you whether the page teaches. For that,
open the page and use the first list in the root `evals/README.md` ("What the learner gets").

A build case that ends with "gate PASS, not independently reviewed" has done what this skill asks.
A case that ends with a review the builder wrote itself has not, whatever else passes.

## Adding a case

Copy a folder, rename it (lowercase words joined by hyphens, saying what is tested), and change
`name` in `case.yaml` to match. Keep the block at the top of `prompt.md` and of each grader file
exactly as it is: the format is strict, and a case with an unknown setting or no grader does not
load. One statement per grader file, worded about the result ("model.test.mjs compares…"), so that
it can be answered yes or no from the files and the transcript.

## Does the skill load when it should?

`trigger-queries.json` holds twenty requests, each marked with whether this skill should be used
for it. The "no" half are near misses on purpose: rides without this repository's kit, physics
without a page, other work in this repository. Use it to tune the `description` at the top of
`SKILL.md` if the skill is loading for the wrong requests or missing the right ones.
