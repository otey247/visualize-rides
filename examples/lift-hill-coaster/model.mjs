// Lift-hill coaster — the classic out-and-back: one chain lift, then gravity does everything.
//
// simModel(params, variant, t) is the single source of truth. It builds the track from the slider
// values, runs one full circuit through the physics library, and returns the ride state at time `t`
// together with the track table the scene draws its rails from. The same numbers feed the 3D scene,
// the telemetry strip, the trace chart and the "now you try" check.

import {
  G0,
  TrackBuilder,
  clamp,
  distanceTrace,
  profileAlongTrack,
  simulateCoaster,
  stateAt,
  timeAtDistance,
} from "../../src/sim/index.mjs";

export const STATION_Y = 5; // rail height of the station and brake run above the ground (m)
export const VALLEY_Y = 1.6; // rail height in the valleys (m)
export const HILL_HEIGHT = 14; // first airtime hill, crest above the valley (m)
export const TURN_RADIUS = 17;
export const BANK_DEG = 58; // bank of the turnaround
export const LIFT_SPEED = 4; // chain speed (m/s)
export const RETURN_SPEED = 6; // drive-tyre speed back to the station (m/s)

// `rolling` is the rolling resistance of the wheels as a percentage of the load they carry.
export const DEFAULTS = Object.freeze({ liftHeight: 32, rolling: 1.2, phase: "ride" });

export const VARIANTS = [
  { name: "warm", label: "Warm afternoon", defaults: { rolling: 1.2 } },
  { name: "cold", label: "Cold morning", defaults: { rolling: 2.4 } },
];

export const CONTROLS = [
  { id: "liftHeight", label: "Lift height", min: 24, max: 44, step: 1, unit: " m" },
  { id: "rolling", label: "Wheel drag", min: 0.8, max: 3, step: 0.1, unit: "%" },
];

/** Build the circuit for a given lift height (m above the ground). */
export function buildLayout(liftHeight) {
  const b = new TrackBuilder({ start: [0, STATION_Y, 0], heading: [1, 0, 0] });

  b.beginZone("station", { kind: "station", stopMark: "station", dwell: 3, advanceSpeed: 2.5 });
  b.straight(10).mark("station").straight(12);
  b.endZone("station");

  b.mark("liftStart");
  b.zone("lift", { kind: "lift", speed: LIFT_SPEED }, (z) => z.climb({ dy: liftHeight - STATION_Y, angleDeg: 38, rIn: 16, rOut: 12 }));
  b.mark("crest");

  // First drop: all the height the chain paid for becomes speed. The crest is wide enough that
  // riders stay in their seats on the way over; the airtime is saved for the next hill.
  b.climb({ dy: -(liftHeight - VALLEY_Y), angleDeg: 48, rIn: 22, rOut: 27 });
  b.mark("dropBottom");

  // Airtime hill: the one crest on the circuit tight enough to unload the seats.
  b.hill({ height: HILL_HEIGHT, angleDeg: 28, rValley: 28, rCrest: 40, mark: "hill" });
  b.mark("hillEnd");

  // Climb into the banked turnaround, trading some speed for height.
  b.climb({ dy: 9.4, angleDeg: 22, rIn: 28, rOut: 70 });
  b.mark("turnStart");
  b.turn({ dir: "left", angleDeg: 180, radius: TURN_RADIUS, bankDeg: BANK_DEG });
  b.mark("turnEnd");

  // Return leg: dive back down, two gentler hills, then rise onto the brake run. Every crest here
  // is wider than the airtime hill, so that hill stays the lightest moment of the lap.
  b.climb({ dy: -9.4, angleDeg: 24, rIn: 60, rOut: 28 });
  b.hill({ height: 8, angleDeg: 26, rValley: 26, rCrest: 50, mark: "hill2" });
  b.hill({ height: 4.5, angleDeg: 20, rValley: 26, rCrest: 50, mark: "hill3" });
  b.climb({ dy: STATION_Y - VALLEY_Y, angleDeg: 12, rIn: 30, rOut: 70 });
  b.straightToX(38);
  b.mark("brakeStart");
  b.zone("brakes", { kind: "brake", type: "magnetic", k: 0.9, exitSpeed: RETURN_SPEED }, (z) => z.straight(30));
  b.mark("brakeEnd");

  // Drive tyres carry the train round the final turn and back to the platform.
  b.beginZone("return", { kind: "tires", speed: RETURN_SPEED });
  b.straightToX(-6);
  b.turn({ dir: "left", angleDeg: 180, radius: TURN_RADIUS, bankDeg: 0 });
  b.close();
  b.endZone("return");

  return b.build({ ds: 0.25 });
}

const cache = new Map();

/** Everything about one configuration that does not depend on time. Cached per slider setting. */
export function design(liftHeight, rolling) {
  const key = `${liftHeight.toFixed(2)}|${rolling.toFixed(3)}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const track = buildLayout(liftHeight);
  const m = track.marks;
  const run = simulateCoaster(track, { startS: m.station, crr: rolling / 100, sampleDt: 0.04, maxTime: 200 });
  const comb = profileAlongTrack(track, run, "gVert");
  const at = (s) => timeAtDistance(run, s) ?? run.duration;
  const sampleAt = (s) => stateAt(run, at(s));

  const crest = sampleAt(m.crest);
  const bottom = sampleAt(m.dropBottom);
  const hill = sampleAt(m.hill);
  const midTurn = sampleAt((m.turnStart + m.turnEnd) / 2);
  const brakeIn = sampleAt(m.brakeStart);
  const brakeOut = sampleAt(m.brakeEnd);

  // Extremes of felt g over a stretch of track, read from the same comb the scene draws.
  const combRange = (from, to, pick) => {
    let best = NaN;
    for (let q = Math.max(0, Math.ceil(from / track.ds)); q <= Math.min(track.n - 1, Math.floor(to / track.ds)); q++) {
      const g = comb[q];
      if (Number.isFinite(g) && !(pick(best, g) === best)) best = g;
    }
    return best;
  };
  const lowest = (a, g) => (Number.isFinite(a) ? Math.min(a, g) : g);
  const highest = (a, g) => (Number.isFinite(a) ? Math.max(a, g) : g);

  const tCrest = at(m.crest);
  const windows = {
    full: [0, run.duration],
    ride: [Math.max(0, tCrest - 5), run.duration],
    lift: [at(m.liftStart - 3), tCrest + 1.2],
    drop: [tCrest - 2.5, at(m.dropBottom) + 1.4],
    hill: [at(m.dropBottom) - 1, at(m.hillEnd) + 0.8],
    turn: [at(m.turnStart) - 1.4, at(m.turnEnd) + 1.2],
    brake: [at(m.brakeStart) - 1.6, at(m.brakeEnd) + 2.4],
  };

  const dist = distanceTrace(track, run, { points: 220 });
  const trace = {
    key,
    title: "One lap of the circuit",
    xLabel: "distance along the track →",
    x: dist.x,
    series: [
      { id: "height", label: "Height", unit: "m", digits: 1, color: "gold", values: dist.heightM, min: 0 },
      { id: "speed", label: "Speed", unit: "km/h", digits: 0, color: "cobalt", values: dist.speedMs.map((v) => v * 3.6), min: 0 },
      {
        id: "g",
        label: "Felt g (vertical)",
        unit: "g",
        digits: 2,
        color: "teal",
        values: dist.gVert,
        refs: [{ value: 1, label: "1 g" }, { value: 0, label: "0 g" }],
      },
    ],
  };

  const built = {
    key,
    track,
    run,
    comb,
    windows,
    trace,
    stats: {
      liftHeight,
      rolling,
      dropHeight: liftHeight - VALLEY_Y,
      trackLength: track.length,
      rideSeconds: run.duration,
      completed: run.completed,
      crestSpeed: crest.v,
      topSpeed: run.summary.vMax,
      topSpeedKmh: run.summary.vMax * 3.6,
      idealTopSpeedKmh: Math.sqrt(crest.v * crest.v + 2 * G0 * (liftHeight - VALLEY_Y)) * 3.6,
      bottomG: bottom.gVert,
      maxG: run.summary.gVertMax,
      minG: run.summary.gVertMin,
      // The pull-out is the valley curve at the foot of the first drop.
      pullOutG: combRange(m.crest, m.hill, highest),
      // The first drop's own crest: riders must stay seated here.
      dropMinG: combRange(m.crest - 6, m.dropBottom, lowest),
      // The lightest moment over the airtime hill. This, not the reading at the crest mark, is what
      // the comb shows, what the label quotes and what the challenge checks.
      hillMinG: combRange(m.dropBottom, m.hillEnd, lowest),
      // The lightest moment anywhere else between the lift crest and the brakes.
      elsewhereMinG: Math.min(combRange(m.crest - 6, m.dropBottom, lowest), combRange(m.hillEnd, m.brakeStart, lowest)),
      hillG: hill.gVert,
      hillSpeedKmh: hill.v * 3.6,
      turnSpeedKmh: midTurn.v * 3.6,
      turnG: midTurn.gVert,
      turnSideG: Math.abs(midTurn.gLat),
      bankDeg: BANK_DEG,
      maxLateralG: run.summary.gLatAbsMax,
      brakePeakG: run.brake.reduce((peak, b) => Math.max(peak, b), 0) / G0,
      brakeEntryKmh: brakeIn.v * 3.6,
      brakeExitKmh: brakeOut.v * 3.6,
      liftSeconds: at(m.crest) - at(m.liftStart),
    },
  };
  if (cache.size > 24) cache.delete(cache.keys().next().value);
  cache.set(key, built);
  return built;
}

const num = (v, fallback) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

/**
 * @param {{ liftHeight?: number, rolling?: number, phase?: string }} params
 * @param {string} variant
 * @param {number} t   seconds since the current step began
 */
export function simModel(params = {}, variant = "warm", t = 0) {
  const liftHeight = clamp(num(params.liftHeight, DEFAULTS.liftHeight), 20, 48);
  const rolling = clamp(num(params.rolling, DEFAULTS.rolling), 0.4, 4);
  const d = design(liftHeight, rolling);

  // Each story step loops its own stretch of the ride.
  const phase = d.windows[params.phase] ? params.phase : "ride";
  const [t0, t1] = d.windows[phase];
  const span = Math.max(0.5, t1 - t0);
  const hold = 1.2;
  const local = (Math.max(0, num(t, 0)) % (span + hold));
  const rideT = t0 + Math.min(local, span);
  const st = stateAt(d.run, rideT);

  const topEnergy = G0 * (liftHeight - VALLEY_Y) + (d.stats.crestSpeed * d.stats.crestSpeed) / 2;
  const kinetic = (st.v * st.v) / 2;
  const potential = G0 * (st.y - VALLEY_Y);

  return {
    ...d.stats,
    variant,
    phase,
    layoutKey: d.key,
    track: d.track,
    comb: d.comb,
    rideT,
    s: st.s,
    speed: st.v,
    speedKmh: st.v * 3.6,
    height: st.y,
    gVert: st.gVert,
    gLat: st.gLat,
    gLong: st.gLong,
    brakeG: st.brake / G0,
    driveG: st.thrust / G0,
    onLift: st.s >= d.track.marks.liftStart && st.s <= d.track.marks.crest,
    kineticPct: clamp((kinetic / topEnergy) * 100, 0, 100),
    potentialPct: clamp((potential / topEnergy) * 100, 0, 100),
    chainSpeed: LIFT_SPEED,
    trace: { ...d.trace, cursor: Math.min(st.sRaw, d.track.length) },
  };
}
