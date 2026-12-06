<h1 align="center">Visualize Rides</h1>

<p align="center">
  <b>Turn a one-line question about a roller coaster or theme-park ride into an interactive, narrated 3D explainer you can trust.</b><br>
  A clay scale model of the ride · driven by a tested physics model · checked in headless Chrome · put in front of two independent reviewers.
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#gallery">Gallery</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#why-you-can-trust-the-numbers">Verification</a> ·
  <a href="#install-as-a-skill">Install</a> ·
  <a href="#prompts-to-try">Prompts</a>
</p>

<p align="center">
  <a href="gallery/lift-hill-coaster.html"><img src="gallery/previews/lift-hill-coaster.webp" width="820" alt="A clay scale model of a roller coaster circuit on a plinth: station, chain lift, first drop, airtime hill, banked turnaround and brake run, with a live chart of height, speed and felt g."></a>
</p>

<p align="center"><sub>Built from <code>how does a roller coaster work?</code> — orbit it, scrub through seven narrated steps, then raise the lift hill until the airtime hill floats riders clear of their seats.</sub></p>

---

This is a ride-specific rebuild of [Visualize](https://github.com/Aaryan1524/Visualize) by Aaryan. It
keeps what makes that project work — one `simModel` as the single source of truth, a frameless
Director shell, an automated Chrome gate and two fresh-context reviewers — and replaces everything
else with a kit made for one subject: a ride physics library, a 3D engine that builds track, trains,
towers and flat rides, and a router that knows a drop tower from a swinging ship.

## Gallery

Five finished explainers ship in `gallery/`. Each is one HTML file with no external requests —
download it and open it.

All five pass their model tests and the Chrome gate. One of them, the wave swinger, also carries a
valid independent review; the other four used both allowed review rounds, had the remaining
blockers fixed afterwards, and have not been re-reviewed since.
[examples/REVIEW-STATUS.md](examples/REVIEW-STATUS.md) lists what the reviewers found and what was
changed.

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="gallery/lift-hill-coaster.html"><img src="gallery/previews/lift-hill-coaster.webp" width="400" alt="Roller coaster circuit with chain lift and airtime hill."></a><br>
      <b>How a Roller Coaster Works</b><br>
      <sub>One chain lift, then gravity does everything. Energy, airtime, banking, magnetic brakes.<br><i>Challenge:</i> raise the lift until the airtime hill gives true airtime.</sub>
    </td>
    <td width="50%" valign="top">
      <a href="gallery/launch-loop-coaster.html"><img src="gallery/previews/launch-loop-coaster.webp" width="400" alt="Launched coaster with a teardrop-shaped vertical loop."></a><br>
      <b>Launch and Loop</b><br>
      <sub>A linear-motor launch into a vertical loop — and why real loops are teardrops, not circles.<br><i>Challenge:</i> find the slowest launch that still holds riders in their seats.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="gallery/drop-tower.html"><img src="gallery/previews/drop-tower.webp" width="400" alt="Drop tower with a ring gondola and magnetic brake fins."></a><br>
      <b>How a Drop Tower Works</b><br>
      <sub>Free fall is zero g. Permanent magnets stop the gondola without touching it — and can never quite finish the job.<br><i>Challenge:</i> raise the release until the fall lasts three full seconds.</sub>
    </td>
    <td width="50%" valign="top">
      <a href="gallery/swinging-ship.html"><img src="gallery/previews/swinging-ship.webp" width="400" alt="Swinging ship ride on an A-frame with a drive tyre under the keel."></a><br>
      <b>How a Swinging Ship Works</b><br>
      <sub>A giant pendulum pumped by one small tyre. Why it keeps its own time, and where riders float.<br><i>Challenge:</i> swing until the end row's seats carry no weight at the top.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="gallery/wave-swinger.html"><img src="gallery/previews/wave-swinger.webp" width="400" alt="Chair swing ride with chairs flying outward on chains."></a><br>
      <b>How a Wave Swinger Works</b><br>
      <sub>Every chair is a pendulum flying in a circle. Why it swings out — and why an adult and a child hang at the same angle.<br><i>Challenge:</i> spin until the chairs fly at 45°.</sub>
    </td>
    <td width="50%" valign="top">
      <br><b>Yours</b><br>
      <sub><code>node scripts/new-ride.mjs my-ride --topic "how does a log flume work"</code></sub>
    </td>
  </tr>
</table>

Every page has: drag-to-orbit 3D, light and dark themes, step-by-step narration (recorded, or read
by the browser), live telemetry, a live chart of the ride, "what-if" presets, Tune sliders, and a
**Now You Try** challenge that the physics model itself verifies.

## Quick start

```sh
git clone https://github.com/otey247/visualize-rides.git visualize-rides && cd visualize-rides
npm install
npm run build                 # writes dist/<slug>.html for every example
open dist/lift-hill-coaster.html
```

Or skip the build and open any file in `gallery/`.

To make a new one by hand:

```sh
node scripts/new-ride.mjs wooden-twister --topic "why do wooden coasters have so many small hills"
# edit examples/wooden-twister/{model,scene,build}.mjs, then:
node --test examples/wooden-twister/model.test.mjs
node examples/wooden-twister/build.mjs
node scripts/check-studio.mjs dist/wooden-twister.html
```

To have an agent do all of it, [install it as a skill](#install-as-a-skill) and ask.

## How it works

```text
 prompt ─▶ 1 ROUTE      src/studio/router.mjs places the topic in a ride family
        ─▶ 2 SCAFFOLD   scripts/new-ride.mjs forks that family's passing example as a draft
        ─▶ 3 MODEL      model.mjs: track / tower / pendulum / spin physics from src/sim, with tests
        ─▶ 4 SCENE      scene.mjs: a clay scale model built from src/studio/engine
        ─▶ 5 STORY      build.mjs: 6–7 steps → one standalone HTML (src/studio/director.mjs)
        ─▶ 6 GATE       scripts/check-studio.mjs: headless Chrome, two window sizes, four screenshots
        ─▶ 7 REVIEW     scripts/studio-review.mjs: two fresh-context reviewers, SHA-256 locked
        ─▶ 8 VOICE      scripts/studio-voice.mjs: optional recorded narration (Kokoro)
```

| layer | where | what it is |
| --- | --- | --- |
| **Ride physics** | `src/sim/` | `TrackBuilder` (straights, climbs, hills, banked turns, clothoid and circular loops, zones) and `simulateCoaster` (RK4 along the track: gravity, rolling resistance, drag, chain lifts, linear-motor launches, eddy-current and friction brakes, drive tyres). `simulateDropTower`, `simulatePendulum`, `chairSwing`, `rotorWall`, `wheelSeat`. Pure functions, SI units, no dependencies. |
| **3D engine** | `src/studio/engine/` | three.js. An orthographic stage with museum lighting, damped orbit, focus and reveal; track rails, supports, station, chain lift, launch stators, brake fins, trains with riders; towers, pendulum and swing-ride parts; force arrows, g-force combs, glowing fields. |
| **Director** | `src/studio/director.mjs` | The page: step dock, captions, narration, telemetry, live trace chart, presets, Tune panel, challenge card, collision-aware labels, and a `window.__studio` handle for QA. |
| **Pipeline** | `scripts/` | Scaffolder, screenshot loupe, Chrome gate, review gate, narrator, example builder. |

Three ideas carry the design:

- **Single source of truth.** `simModel(params, variant, t)` is called every frame. The scene draws
  its output, the telemetry prints it, the chart plots it, the challenge checks it. Nothing on screen
  can drift from the physics, because nothing else computes anything.
- **Color Lock.** The ride is built in four clay tones. Saturated color means something: orange is
  drive, cobalt is magnetic field and ordinary g, ember is heavy g and braking heat, teal is
  airtime, gold is stored energy.
- **One mechanism per step.** A step lights the parts it is about, dims the rest, shows at most two
  labels, and reveals force overlays only when the narration reaches them.

## Why you can trust the numbers

- **Tested physics.** The library's own tests check the integrator against closed forms — energy
  conservation, the 6 g bottom-to-top difference of a circular loop, pendulum period, chair-swing
  angle, magnetic-brake decay. Each example's `model.test.mjs` then asserts every number its
  narration quotes, and that rider forces stay survivable at every slider position.
- **Captions that cannot go stale.** A storyboard quotes the model, not a typed figure:
  `"reaching about {topSpeedKmh} kilometres an hour"`. The page fills the number from `simModel`,
  so flipping to *Cold morning* or dragging a slider changes the sentence along with the ride.
- **A gate that looks at the page.** `check-studio.mjs` loads the built file in Chrome and fails on
  runtime errors, blank frames, `NaN` readouts, labels that collide or leave the window, presets and
  sliders that change nothing, quoted numbers the model does not return, and challenges that are
  already solved or cannot be solved.
- **No self-review.** `studio-review.mjs` writes two prompts — a ride physics auditor and a visual
  design director — to be sent to sub-agents with no build context. Their verdicts are stored in
  `review.json`, locked by SHA-256 to the page, the sources and the screenshots. Two rounds, then
  stop and say what is open — which is what [examples/REVIEW-STATUS.md](examples/REVIEW-STATUS.md)
  does for the shipped examples.
- **Honest scope.** Ask it about a dark ride or bumper cars and the router says the physics kit does
  not cover that, instead of inventing a simulation.

What it does not claim: these are generic ride archetypes with plausible design numbers and a
point-mass train. They are teaching models, not engineering analyses of any particular ride.

## Install as a skill

The repository *is* the skill folder ([Agent Skills](https://agentskills.io) layout: `SKILL.md` at the root).

| agent | put it here | then ask |
| --- | --- | --- |
| Claude Code | `~/.claude/skills/visualize-rides` (or `.claude/skills/visualize-rides` in a project) | `/visualize-rides how does a drop tower work?` |
| Codex and other Agent Skills hosts | that host's skills folder | invoke the `visualize-rides` skill |

```sh
git clone https://github.com/otey247/visualize-rides.git ~/.claude/skills/visualize-rides
cd ~/.claude/skills/visualize-rides && npm install
```

The agent follows `SKILL.md`: route → scaffold → model + tests → scene → storyboard → Chrome gate →
two independent reviewers → optional narration → one HTML file.

### Working in this repository

A second skill, [`.agents/skills/ride-visualization`](.agents/skills/ride-visualization/SKILL.md),
is for agents working *inside* a checkout: adding a ride, changing a shipped page, getting one
reviewed. It holds what the manuals do not: a playbook for each ride family, how to write a
storyboard that stays true when a slider moves, a checklist of what reviewers here have blocked,
worked examples (including a tested Ferris wheel model), two helper scripts and test prompts.

```sh
node .agents/skills/ride-visualization/scripts/storyboard-report.mjs lift-hill-coaster   # every caption, at every slider end
node .agents/skills/ride-visualization/scripts/contact-sheet.mjs lift-hill-coaster       # the four review screenshots on one sheet
```

Agents that read `.agents/skills/` find it on their own. If yours does not list
`ride-visualization` among its skills (Claude Code looks in `.claude/skills/`), link the folder
once: `mkdir -p .claude && ln -s ../.agents/skills .claude/skills`.

To upload the root skill as a single package (claude.ai, the Skills API), leave `.agents/` out:
a package may hold only one `SKILL.md`. Cloning into a skills folder, as above, is unaffected.

## Prompts to try

```text
how does a roller coaster work?
why are coaster loops shaped like teardrops?
how does a drop tower stop without touching anything?
why do the chairs on a swing ride fly outward — and does a heavier rider fly further?
how does a pirate ship ride get so high from one little wheel?
why don't you feel anything on a Ferris wheel?
how do magnetic brakes work with no power?
what is airtime, and how do designers make it?
```

## Requirements

- Node.js 22 or newer.
- Chrome or Chromium for the gate and screenshots (set `CHROME_PATH` if it is somewhere unusual).
- Optional: `npm install --no-save kokoro-js` for recorded narration. Without it, pages read their
  captions aloud with the browser's built-in speech synthesis.

## Repository map

```
SKILL.md                     the pipeline an agent follows
.agents/skills/              ride-visualization: playbooks, craft notes, worked examples, helper scripts, test prompts
references/                  ride-physics · ride-engine · studio-director · studio-qa
src/sim/                     physics library + tests
src/studio/                  engine/ · director.mjs · build.mjs · router.mjs
scripts/                     new-ride · shoot · check-studio · studio-review · studio-voice · build-examples
examples/                    five rides: model · test · scene · storyboard · review, and REVIEW-STATUS.md
shots/                       each example's four review screenshots, plus the gate stamp
gallery/                     the same five, built
evals/                       held-out prompts for judging the skill
```

## Credits and license

MIT. The Director shell and the pipeline design are adapted from
[Visualize](https://github.com/Aaryan1524/Visualize) (MIT, © 2026 Aaryan); see [NOTICE.md](NOTICE.md)
for exactly what was taken and what is new. Fonts: Manrope and IBM Plex Mono (SIL OFL 1.1).
