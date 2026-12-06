# Ride physics library

`import { … } from "../../src/sim/index.mjs"` — plain ESM, no dependencies, runs in Node (tests) and
in the page (bundled into the model). SI units throughout; `G0 = 9.80665`.

**Felt g** is what the seat does to the rider, in units of body weight: 1 g sitting still, 0 g in
free fall, negative when the restraint has to hold the rider down. It is the number a ride is
designed around, so every model reports it.

## Coasters — `track.mjs`, `coaster.mjs`

### Lay out a track

```js
const b = new TrackBuilder({ start: [0, 5, 0], heading: [1, 0, 0] });
b.beginZone("station", { kind: "station", stopMark: "station", dwell: 3 });
b.straight(10).mark("station").straight(12);
b.endZone("station");
b.zone("lift", { kind: "lift", speed: 4 }, (z) => z.climb({ dy: 27, angleDeg: 38, rIn: 16, rOut: 12 }));
b.climb({ dy: -30.4, angleDeg: 58, rIn: 11, rOut: 27 });          // a drop is a negative climb
b.hill({ height: 14, angleDeg: 33, rValley: 28, rCrest: 34, mark: "hill" });
b.turn({ dir: "left", angleDeg: 180, radius: 17, bankDeg: 58 });
b.loop({ height: 22, shape: "clothoid", mark: "loopTop" });
b.close();                                                        // circuits only
const track = b.build({ ds: 0.25 });
```

| element | call |
| --- | --- |
| straight | `straight(len)`, `straightToX(x)` |
| vertical arc | `pitch(angleDeg, radius, { ease })` (+ = nose up) |
| exact height change | `climb({ dy, angleDeg, rIn, rOut })` |
| airtime hill | `hill({ height, angleDeg, rValley, rCrest, mark })` |
| banked turn | `turn({ dir, angleDeg, radius, bankDeg })` |
| vertical loop | `loop({ height, shape: "clothoid" \| "circle", ratio, shift, mark })` |
| names | `mark(name)`, `beginZone(name, props)` / `endZone(name)` / `zone(name, props, fn)` |

`Track` is a uniform arc-length table: `{ ds, n, length, closed, p, t, u, k, ty, uy, ry, kU, kR, marks, zones }`.
`frameAt(track, s)` → `{ p, t, u, r, k }`; `trackBounds(track)`.

### Run a train

```js
const run = simulateCoaster(track, { startS: track.marks.station, crr: 0.012 });
```

RK4 along the track with gravity, rolling resistance (`crr` × load) and aerodynamic drag
(`dragK` × v², per unit mass; `dragPerMass({ cdA, massKg })`). Zones drive the hardware:

| zone `kind` | behaviour |
| --- | --- |
| `station` | dwell, roll out on drive tyres, stop on the mark when the lap is done |
| `lift` | chain holds `speed`; anti-rollback never lets the train run back |
| `launch` | linear motors accelerate at `accel` up to `targetSpeed` |
| `brake` (`type: "magnetic"`) | eddy-current: deceleration = `k`·v, hands over at `exitSpeed` |
| `brake` (`type: "friction"`) | constant `decel` to a stop |
| `tires` | drive tyres hold `speed` |

A circuit needs a `tires` zone after magnetic brakes — magnets alone cannot bring a train home.

Result: sample arrays `t, s, sRaw, v, y, gVert, gLat, gLong, thrust, brake`, plus `duration`,
`completed`, `stalled`, `energy`, and `summary { vMax, gVertMax, gVertMin, gLatAbsMax, … }`.
Helpers: `stateAt(run, time)`, `timeAtDistance(run, s)`, `timeWhere(run, pred)`,
`distanceTrace(track, run)`, `timeTrace(run)`, `profileAlongTrack(track, run, "gVert")`.

Formulas the integrator implements (and the tests check against closed forms):

- Felt vertical g = (v²·κ_up + g·u_y) / g; lateral g = (v²·κ_right + g·r_y) / g.
- Energy: ½v² + g·y is conserved apart from rolling resistance, drag, drive and brakes.
- Circular loop: g(θ) = v₀²/(gR) − 2 + 3cosθ, so the bottom is always 6 g heavier than the top.
  This is why real loops are clothoid (teardrop) shaped.
- Crest of a hill: g = 1 − v²/(g·r). Zero-g radius = v²/g.
- Ideal bank angle: tan φ = v²/(g·R).

## Drop towers — `freefall.mjs`

`simulateDropTower({ topHeight, brakeTop, k, liftSpeed, holdTop })` → samples `t, h, v, g, phase`
(`load | lift | hold | fall | brake | settle`), `marks`, and
`summary { entrySpeed, peakG, terminalSpeed, freeFallTime, freeFallHeight, settleG }`.
`towerAt(result, time)`, `freeFallSpeed(h) = √(2gh)`, `freeFallTime(h) = √(2h/g)`, `terminalSpeed(k) = g/k`.

Free fall is 0 g. In the magnetic brake the deceleration is k·v (k = c/m), so the peak felt g is
k·v_entry/g at the first fin and decays exponentially; the brake can never fully stop the car
(terminal speed g/k), which is why a short air or friction catch finishes the job. A heavier gondola
has a smaller k.

## Pendulum rides — `pendulum.mjs`

`simulatePendulum({ length, riderRadius, theta0, omega0, damping, drive, duration })` → `t, theta,
omega, gSeat, gTan, drive, peak` and `summary { gSeatMax, gSeatMin, amplitudeMax }`.
`drive(ctx)` returns an angular acceleration (rad/s²) — a tyre pushing the keel near the bottom of
each swing is `ctx => Math.abs(ctx.theta) < 0.25 ? Math.sign(ctx.omega) * a : 0`.
`pendulumAt(result, time)`, `pendulumPeriod(L, amplitude)`, `smallAnglePeriod(L)`,
`bottomG(amplitude, riderRadius, length)`.

Seat g at angle θ with angular speed ω: g_seat = cosθ + r·ω²/g. At the end of a 90° swing it is 0;
past 90° it goes negative (riders hang in the restraint).

## Spinning rides — `rotation.mjs`

- `chairSwing({ omega, pivotRadius, chainLength })` → `{ theta, radius, speed, gFelt, heightGain }`.
  Solves tan θ = ω²·(R + L·sinθ)/g. Mass cancels: an empty chair and a full one hang at the same angle.
  Felt g = 1/cosθ, along the chain.
- `rotorWall({ omega, radius, mu })` → `{ wallG, minOmega, holds, margin }`. Riders stick when
  μ·ω²·r ≥ g.
- `wheelSeat({ omega, radius, phi })` → `{ gVert, gHoriz, height, speed }` for observation wheels.
- `rpmToRad`, `radToRpm`, `cycleEnvelope(t, { rampUp, hold, rampDown })`, `hourlyCapacity(riders, cycleSeconds)`.

## Testing a model

`model.test.mjs` sits beside the model and uses `node:test`. Assert:

1. every number the narration, labels and success text quote (within a stated tolerance);
2. the closed-form law the ride teaches (energy, period, angle), against the simulated run;
3. the challenge is false at the defaults and true somewhere inside one slider's range;
4. every slider extreme and preset yields a finite, completed run;
5. every `phase` window returns finite state for early, late and very large `t`.
