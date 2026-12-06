# Worked plan: a rotor

The request: *"Show how the rotor ride pins people to the wall when the floor drops away."*

A plan is what you have before the first line of code: the route, the facts, what the model
returns, the steps and the challenge. This one is for a ride the router sends to the spinner
family, whose example (a chair swing) it barely resembles.

## Route

`node src/studio/router.mjs "…"` → `family: "spinner"`, `example: "wave-swinger"`,
`matched: ["rotor"]`, confidence high. Keep from the fork: the stage, the hub, the cycle envelope
(`cycleEnvelope`). Replace: chairs, chains, every caption.

## The facts

- **Driven** by a motor turning the drum on a central bearing. **Braked** by the same drive.
  **Restrained** by nothing but friction against the wall, which is the whole point, and by the
  floor, which only lowers once the drum is at speed and rises again before it slows.
- **The one idea:** the wall pushes inward on riders to keep them going round. Friction is a
  fraction of that push, so a hard enough push makes enough friction to hold a person's weight.
- **Numbers** (plausible, generic): drum radius 2.2 m; 33 rpm; wall push ω²·r/g ≈ 2.7 g; wall
  grip μ ≈ 0.5; riders hold when μ·ω²·r ≥ g, so the slowest holding speed is
  √(g/(μ·r)) ≈ 3.0 rad/s ≈ 28.5 rpm.

## What the model returns

From `rotorWall({ omega, radius, mu })` → `{ wallG, minOmega, holds, margin }`, cached per slider
setting:

`rpm`, `radius`, `mu`, `wallG`, `frictionG` (= μ·wallG, the most friction available, in units of
body weight), `minRpm`, `holds` as 0 or 1, `marginPct`; and per frame `drumAngle`, `floorDrop`
(0 to 1), `riderSlip` (how far a rider has slid if friction is not enough).

Presets: who is riding, adult or child. Mass cancels here too, and saying so is one step.
Sliders: rotation speed 20–36 rpm, wall grip 0.3–0.7.

The floor is part of the model, not the scene: `floorDrop` is 0 until the drum reaches the speed
the cycle holds at, so the floor cannot lower early however the scene is drawn.

## Steps

| # | tab | what it shows | live numbers |
| --- | --- | --- | --- |
| 1 | The ride | the drum spinning, riders against the wall, floor down | `{rpm}`, `{wallG:1}` |
| 2 | Spin up | floor still up, drum accelerating | `{rpm}` |
| 3 | The wall pushes | one rider, inward arrow from the wall | `{wallG:1}` |
| 4 | Friction holds | friction arrow up, weight arrow down, drawn to the same scale | `{frictionG:1}` against 1 |
| 5 | Mass cancels | switch rider: both arrows scale together | `{minRpm}` unchanged |
| 6 | The floor | floor lowers only above the holding speed | `{minRpm}`, `{marginPct}` |
| 7 | Tune it | challenge | `{rpm}`, `{minRpm}`, `{frictionG:2}` |

## Challenge

"Lower the rotation speed until friction only just holds: between 1.0 and 1.1 times the riders'
weight." Check: `sim.frictionG >= 1 && sim.frictionG <= 1.1`. Success text, written to be true
across that whole band: "Friction can now carry {frictionG:2} times the riders' weight, so they
are only just held. Below {minRpm:1} turns a minute they would start to slide. Real rotors run
well above this speed, and lower the floor only once they are there."

A first draft said "one turn a minute slower and they would start to slide". That is true at the
bottom of the band and false at the top of it, where one turn slower still holds. Quoting the
model's own threshold is true everywhere.

Unsolved at the defaults (at 33 rpm with μ = 0.5 friction can carry about 1.3 times body weight),
solvable with the speed slider between about 28.5 and 30 rpm. The grip slider also solves it; the
prompt names speed because speed is the lesson.

## Tests that matter

- `holds` flips exactly where μ·ω²·r = g, for three radii.
- `minRpm` does not change between the adult and child presets.
- `floorDrop` is 0 at every `t` for every slider setting where `holds` is 0.
- Felt g stays under 3.5 at the top of both sliders.

## Traps

- Riders do not "stick". They are held up by friction, and friction needs the wall's push. A
  caption that says "centrifugal force pins them" teaches the thing the page exists to correct.
- The lesson needs both arrows on screen at the same scale: friction up, weight down. A label
  saying "friction" is not a quantity.
- Never animate the floor dropping below the holding speed, even as a "what if". Show the rider
  beginning to slide with the floor still up.
