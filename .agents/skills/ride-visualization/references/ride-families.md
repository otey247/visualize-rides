# Ride families: what to build for each one

The router (`src/studio/router.mjs`) names a family. This file says what a good page for that
family contains. Each section has the same parts:

- **Teach**: the one idea worth a page.
- **Start from**: the example the scaffolder forks, and what to keep from it.
- **Physics**: the calls in `src/sim/` that give the numbers (signatures are in
  `references/ride-physics.md` at the repository root).
- **Design numbers**: plausible ranges for a generic ride of this type. They are for sanity-checking
  your model, not facts about any named ride. Anything you want to state as a real-world fact needs
  checking first.
- **Tests that matter**: beyond the five every model needs (see "Every model" at the end).
- **Traps**: things that have gone wrong.

Contents: [coaster](#coaster) · [launch](#launch) · [tower](#tower) · [pendulum](#pendulum) ·
[spinner](#spinner) · [wheel](#wheel) · [water](#water) · [every model](#every-model) ·
[rider forces](#rider-forces)

---

## coaster

Gravity coasters: lift hills, drops, airtime hills, banked turns, brake runs, block zones.

- **Teach**: the lift is the only time energy goes in. Everything after it is height traded for
  speed and back, less what friction and air take.
- **Start from**: `examples/lift-hill-coaster`. Keep its `design()` cache, its phase windows and its
  energy readouts (`kineticPct`, `potentialPct`).
- **Physics**: `TrackBuilder` for the layout, `simulateCoaster` for the run, `stateAt` and
  `timeAtDistance` to sample it, `profileAlongTrack(track, run, "gVert")` for a g comb.
- **Design numbers**: lift 20–60 m; chain speed 2–4 m/s; first drop 45–60° on a family ride,
  steeper on a big one; top speed from energy, √(2·g·drop) less losses (a 30 m drop gives about
  86 km/h); pull-out 3–4 g; airtime hills between +0.3 g and −0.5 g; rolling resistance 1–3% of
  load.
- **Tests that matter**: energy at the bottom of the first drop against √(2·g·h) with the stated
  losses; crest g against 1 − v²/(g·r); the train gets home at every slider extreme and preset.
- **Traps**:
  - Banking. "The tilt sends the load straight down through the seat" is true at one speed only,
    tan φ = v²/(g·R). State the speed the bank suits and quote the sideways load this train
    actually has, live.
  - Airtime. Never say riders "float free" without the restraint: at 0 g and below they are held
    in by lap bars.
  - A circuit with magnetic brakes needs a `tires` zone after them. Magnets alone cannot bring a
    train home, and the simulation will show it stalling.
  - Train mass. Gravity and rolling resistance both scale with mass, so they cancel. Air drag
    does not: `dragPerMass({ cdA, massKg })` gives a heavier train less drag per kilogram, so it
    runs slightly faster. If the page has a "heavier train" control, show the size of the effect
    from the model: run the circuit at both masses and return the difference, so the sentence is
    true whichever one is selected. "Heavier is faster" and "mass makes no difference" are both
    wrong as flat statements.
  - Mass also reaches the brakes. A set of magnet fins gives the same force whatever the train
    weighs, so the brake zone's `k`, which is per kilogram, falls as mass rises. Scale it by the
    mass ratio, as `examples/drop-tower/model.mjs` does for a fuller gondola, and test that the
    heavier train still gets home.

## launch

Launched coasters and inversions.

- **Teach**: a launch replaces the lift, and a loop is shaped by the speed the train has at each
  point: wide where it is fast, tight where it is slow.
- **Start from**: `examples/launch-loop-coaster`. Keep the two loop shapes as presets and the
  `teardropMaxG` / `circleMaxG` pair, which lets one caption compare both shapes whatever the
  slider says.
- **Physics**: a `launch` zone (`accel`, `targetSpeed`) in `TrackBuilder`, `loop({ height, shape })`,
  `simulateCoaster`.
- **Design numbers**: launch thrust about 1 g, up to about 1.5 g for strong launches; 80–130 km/h
  in 2–4 s; vertical loop 20–35 m tall; 4–5 g at the bottom of a teardrop loop; about 0.5–1 g
  pressing into the seat at the top.
- **Tests that matter**: launch time against (v − v₀)/a; the top-of-loop g against v²/(r·g) − 1; a
  circular loop of the same height is always about 6 g heavier at the bottom than at the top; the
  loop stays rideable across the whole launch slider.
- **Traps**:
  - Narrow the launch-speed slider until every position is a ride someone could take. A slider
    that lets the train stall in the loop, or pull 7 g, teaches the wrong thing.
  - The ride-wide lightest point may not be in the loop. Test the whole lap.
  - "Nobody falls out" needs its reason in the same breath: the train is still fast enough that
    the track has to push it round the curve.

## tower

Drop towers and shot towers.

- **Teach**: free fall is 0 g, and a magnet brake is strongest when the gondola is fastest, which
  is exactly why it can never finish the stop.
- **Start from**: `examples/drop-tower`. Keep the slow-motion `rate` on the catch window and the
  `weightless` flag.
- **Physics**: `simulateDropTower({ topHeight, brakeTop, k, liftSpeed, holdTop })`, `towerAt`,
  `freeFallSpeed`, `freeFallTime`, `terminalSpeed(k) = g/k`.
- **Design numbers**: release 40–100 m; free fall 30–60 m, giving about 85–125 km/h at the brakes; peak
  braking 3–4.5 g; a fuller gondola has a smaller k, so it brakes more gently and arrives faster.
- **Tests that matter**: entry speed against √(2·g·h); free-fall time against √(2·h/g); peak g
  against k·v/g at the first fin; the terminal speed g/k.
- **Traps**:
  - The model's brake is a single constant k. Real towers shape their fins, so the last-metre
    speeds this model gives are higher than real ones. Say "on this simplified tower" wherever a
    caption quotes them.
  - Anything that sounds like a single point of failure ("the only connection") will be read as
    unsafe and unsupported. Describe the hardware; do not claim what is or is not redundant.
  - The catch at the bottom is small on screen. Give it its own camera and draw it large enough
    to see.

## pendulum

Swinging ships, giant pendulums, looping ships.

- **Teach**: a pendulum keeps its own time, so a small push at the right moment is enough to build
  a big swing.
- **Start from**: `examples/swinging-ship`. Keep the row presets: where you sit changes what you
  feel, and that is the most surprising thing on the page.
- **Physics**: `simulatePendulum({ length, riderRadius, theta0, omega0, damping, drive, duration })`,
  `pendulumAt`, `pendulumPeriod(L, amplitude)`, `smallAnglePeriod`, `bottomG`.
- **Design numbers**: arms 10–15 m; swing up to about 75° each way on a ship that does not go
  over; period 2π√(L/g), about 7 s for 12 m arms, a little longer at large angles; about 2 g at
  the bottom of a 60° swing.
- **Tests that matter**: period against the exact large-angle value; seat g at the ends against
  cos θ for that seat; bottom g against 1 + 2(1 − cos A) for a seat on the arc.
- **Traps**:
  - Halving the angle is not halving the height. The height gained is L(1 − cos A). Say "half as
    wide" if the test halves the angle.
  - A challenge check that accepts a range (say 70° to 75°) needs success text that is true for
    all of it. "Seat load zero" was only true at one end.
  - End-row riders sit further round the arc than the arms. Model their angle, not the arm's.

## spinner

Chair swings, carousels, rotors, round-ups, teacups.

- **Teach**: nothing pushes riders outward. Something has to pull them inward to make them go in
  a circle, and what they feel is that pull.
- **Start from**: `examples/wave-swinger`. For a rotor or carousel, keep its stage, hub and cycle
  envelope and replace the chairs; `examples/rotor-plan.md` in this folder walks through it.
- **Physics**: `chairSwing({ omega, pivotRadius, chainLength })`, `rotorWall({ omega, radius, mu })`,
  `rpmToRad`, `radToRpm`, `cycleEnvelope(t, { rampUp, hold, rampDown })`.
- **Design numbers**: chair swing 8–11 rpm, 4–6 m chains, 30–50° out, 1.2–1.5 g along the chain;
  carousel 4–6 rpm, about 0.2 g sideways on the outer row; rotor 24–33 rpm, wall force 2.5–3 g,
  wall grip (μ) 0.3–0.6.
- **Tests that matter**: chair angle against tan θ = ω²(R + L·sin θ)/g; the angle is identical for
  two rider masses; chain pull against m·g/cos θ; for a rotor, the holding speed against
  μ·ω²·r = g and its independence from mass.
- **Traps**:
  - "Only the chain pull changes with the rider" is loose: every force scales with mass, and the
    angle does not. Say which.
  - A wave swinger tilts its crown; a level chair swing does not. If the model is level, say so
    in the first caption.
  - The spin-up in the example is a smooth lag, not pendulum dynamics. Quote steady-state numbers
    only.

## wheel

Ferris wheels and observation wheels. No example of this family ships.

- **Teach**: you go in a circle and feel almost nothing, because the circle is big and slow.
  The same formula that pins riders to a rotor wall gives a few hundredths of a g here.
- **Start from**: the scaffolder forks `wave-swinger` for its stage and hub. Use
  `examples/ferris-wheel/` in this folder for the model and tests: they are complete and pass.
- **Physics**: `wheelSeat({ omega, radius, phi })` → `{ gVert, gHoriz, height, speed }`,
  `rpmToRad`, `hourlyCapacity(riders, cycleSeconds)`.
- **Design numbers**: fairground wheel 10–30 m radius at 1–2 rpm; large observation wheel 50–80 m
  radius turning once in 20–30 minutes; felt g swings by ω²·r/g either side of 1.
- **Tests that matter**: the g swing at top and bottom against ω²·r/g; the speed at which the top
  would be weightless, √(g/r); rim speed against ω·r.
- **Traps**:
  - Cabins hang level on their own pivots. Draw that, or the picture says riders tip over.
  - A slider that reaches "weightless at the top" is the challenge, not a ride setting. Keep the
    default at a realistic speed and say how far real wheels stay from the edge.
  - Big wheels load while turning. Do not animate a stop for loading unless the ride is a small one.

## water

Log flumes and other boat rides. No example of this family ships.

- **Teach**: the drop is an ordinary coaster drop, and the splash is the brake: the boat gives its
  speed to the water.
- **Start from**: `lift-hill-coaster`, for the lift and the track.
- **Physics**: the trough is a track (`TrackBuilder`), the splash-down is a `brake` zone, the float
  back is a `tires` zone at walking pace. The library does not simulate water.
- **Design numbers**: drop 8–25 m; speed at the bottom from energy (a 15 m drop gives about
  60 km/h before losses); splash deceleration 1–2 g over a couple of seconds.
- **Tests that matter**: bottom speed against √(2·g·h) with the stated losses; peak splash
  deceleration against the brake zone's law.
- **Traps**:
  - Say in the narration that the splash is modelled as a brake. Leaving it unsaid presents a
    simplification as hydrodynamics.
  - Draw water with `trackRibbon` or a flat tinted solid, not with accent colors: color on this
    page means force, field or energy.

---

## Every model

Whatever the family, `model.test.mjs` asserts:

1. every number the narration, labels and success text quote, within a stated tolerance;
2. the closed-form law the page teaches, against the simulated run;
3. the challenge is unsolved at the defaults of every preset and solvable inside one slider's range;
4. every slider extreme and every preset gives a finite, completed ride;
5. every `phase` window returns finite state for early, late and very large `t`;
6. every live placeholder in the storyboard resolves at every preset (`unfilledKeys` from
   `src/studio/live-text.mjs`);
7. the success text is true at both ends of the range the check accepts.

## Rider forces

The shipped models keep felt g between about −1 and +5 at every slider position, and test it.
Use the same envelope unless the ride is one where the point is to exceed it in a "what if" preset,
and then say plainly that no real ride runs that way. Sustained forces matter more than peaks: a
caption that quotes a peak should say it is brief.
