// Launch-and-loop coaster — linear motors fling the train straight into a vertical loop.
//
// simModel(params, variant, t) is the single source of truth: it lays out the circuit for the chosen
// loop shape, runs one lap with the chosen launch speed and thrust, and returns the ride state at
// time `t` plus the track table the scene draws from.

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

export const STATION_Y = 4; // rail height of station, launch track and loop base (m)
export const LOOP_HEIGHT = 22; // loop top above its base (m)
export const LAUNCH_LENGTH = 52; // length of the motor track (m)
export const TURN_RADIUS = 20;
export const TURN_RISE = 9; // the turnaround sits this far above the loop base (m)
export const VALLEY_Y = 1.6; // rail height in the valley before the brakes (m)
export const RETURN_SPEED = 6; // drive-tyre speed back to the station (m/s)
const LOOP_SHIFT = 2.4; // the loop's exit passes this far beside its entry (m)

export const DEFAULTS = Object.freeze({ launchSpeed: 90, thrust: 1, loopShape: "clothoid", phase: "ride" });

export const VARIANTS = [
  { name: "teardrop", label: "Teardrop loop", defaults: { loopShape: "clothoid" } },
  { name: "circle", label: "Circular loop", defaults: { loopShape: "circle" } },
];

export const CONTROLS = [
  // 82–94 km/h keeps the teardrop inside what riders can take: at most 5 g at the bottom of the loop,
  // never below −0.4 g at its top. (The hill before the brakes is an airtime hill: about −0.5 g at 94.)
  { id: "launchSpeed", label: "Launch speed", min: 82, max: 94, step: 1, unit: " km/h" },
  { id: "thrust", label: "Motor thrust", min: 0.7, max: 1.3, step: 0.05, unit: " g" },
];

/** Build the circuit. `loopShape` is "clothoid" (teardrop) or "circle". */
export function buildLayout(loopShape) {
  const b = new TrackBuilder({ start: [0, STATION_Y, 0], heading: [1, 0, 0] });

  b.beginZone("station", { kind: "station", stopMark: "station", dwell: 3, advanceSpeed: 2.5 });
  b.straight(10).mark("station").straight(10);
  b.endZone("station");

  b.mark("launchStart");
  b.zone("launch", { kind: "launch", accel: G0, targetSpeed: 25 }, (z) => z.straight(LAUNCH_LENGTH));
  b.mark("launchEnd");
  b.straight(4);

  b.mark("loopIn");
  b.loop({ height: LOOP_HEIGHT, shape: loopShape === "circle" ? "circle" : "clothoid", ratio: 0.3, shift: LOOP_SHIFT, shiftDir: "left", mark: "loopTop" });
  b.mark("loopOut");
  b.straight(4);

  // Climb into the banked turnaround, trading speed for height.
  b.climb({ dy: TURN_RISE, angleDeg: 24, rIn: 30, rOut: 46 });
  b.mark("turnStart");
  b.turn({ dir: "left", angleDeg: 180, radius: TURN_RADIUS, bankDeg: 62 });
  b.mark("turnEnd");

  // Return leg: dive into a valley, then rise onto the brake run.
  b.climb({ dy: -(TURN_RISE + STATION_Y - VALLEY_Y), angleDeg: 28, rIn: 34, rOut: 30 });
  b.mark("valley");
  b.climb({ dy: STATION_Y - VALLEY_Y, angleDeg: 12, rIn: 30, rOut: 30 });
  b.straightToX(36);
  b.mark("brakeStart");
  b.zone("brakes", { kind: "brake", type: "magnetic", k: 0.9, exitSpeed: RETURN_SPEED }, (z) => z.straight(30));
  b.mark("brakeEnd");

  b.beginZone("return", { kind: "tires", speed: RETURN_SPEED });
  b.straightToX(-6);
  // The loop slid the outbound leg sideways, so the final turn is a little wider to line up again.
  b.turn({ dir: "left", angleDeg: 180, radius: TURN_RADIUS + LOOP_SHIFT / 2, bankDeg: 0 });
  b.close();
  b.endZone("return");

  return b.build({ ds: 0.25 });
}

const layouts = new Map();
const layout = (shape) => {
  if (!layouts.has(shape)) layouts.set(shape, buildLayout(shape));
  return layouts.get(shape);
};

const cache = new Map();

/** Everything about one configuration that does not depend on time. */
export function design(launchSpeedKmh, thrustG, loopShape) {
  const shape = loopShape === "circle" ? "circle" : "clothoid";
  const key = `${shape}|${launchSpeedKmh.toFixed(1)}|${thrustG.toFixed(3)}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const track = layout(shape);
  const m = track.marks;
  const run = simulateCoaster(track, {
    startS: m.station,
    sampleDt: 0.03,
    maxTime: 160,
    overrides: { launch: { accel: thrustG * G0, targetSpeed: launchSpeedKmh / 3.6 } },
  });
  const comb = profileAlongTrack(track, run, "gVert");
  const at = (s) => timeAtDistance(run, s) ?? run.duration;
  const sampleAt = (s) => stateAt(run, at(s));
  const index = (s) => Math.round(s / track.ds);

  // Loop extremes, read straight off the per-sample g table.
  let loopMaxG = -Infinity;
  let loopMinG = Infinity;
  for (let i = index(m.loopIn); i <= index(m.loopOut); i++) {
    if (!Number.isFinite(comb[i])) continue;
    loopMaxG = Math.max(loopMaxG, comb[i]);
    loopMinG = Math.min(loopMinG, comb[i]);
  }
  const top = sampleAt(m.loopTop);
  const launchOut = sampleAt(m.launchEnd);
  const tLaunch0 = at(m.launchStart);
  let tThrustEnd = tLaunch0;
  for (let i = 0; i < run.n; i++) if (run.thrust[i] > 0.5 * G0 && run.sRaw[i] >= m.launchStart && run.sRaw[i] <= m.launchEnd) tThrustEnd = run.t[i];

  const windows = {
    full: [0, run.duration],
    ride: [Math.max(0, tLaunch0 - 1.5), run.duration],
    launch: [Math.max(0, tLaunch0 - 1.5), at(m.launchEnd) + 0.8],
    loop: [at(m.loopIn) - 0.9, at(m.loopOut) + 0.9],
    looptop: [at(m.loopIn) - 0.6, at(m.loopTop)], // climbs the loop and stops the clock at the apex
    brake: [at(m.brakeStart) - 1.6, at(m.brakeEnd) + 2.4],
  };

  const dist = distanceTrace(track, run, { points: 240 });
  // Forward push in g (launch positive, brakes negative) along the same x axis.
  const push = dist.x.map((x) => {
    const st = stateAt(run, at(Math.max(x, m.station)));
    return st.gLong;
  });
  const trace = {
    key,
    title: "One lap of the circuit",
    xLabel: "distance along the track →",
    x: dist.x,
    series: [
      { id: "speed", label: "Speed", unit: "km/h", digits: 0, color: "cobalt", values: dist.speedMs.map((v) => v * 3.6), min: 0 },
      {
        id: "g",
        label: "Felt g (seat)",
        unit: "g",
        digits: 1,
        color: "teal",
        values: dist.gVert,
        refs: [{ value: 1, label: "1 g" }, { value: 0, label: "0 g" }],
      },
      { id: "push", label: "Push (motors / brakes)", unit: "g", digits: 1, color: "orange", values: push, refs: [{ value: 0, label: "" }] },
    ],
  };

  const built = {
    key,
    shape,
    track,
    run,
    comb,
    windows,
    trace,
    stats: {
      loopShape: shape,
      launchSpeedKmh,
      thrustG,
      trackLength: track.length,
      rideSeconds: run.duration,
      completed: run.completed,
      reachedKmh: launchOut.v * 3.6,
      launchSeconds: tThrustEnd - tLaunch0,
      loopEntryKmh: sampleAt(m.loopIn).v * 3.6,
      loopTopKmh: top.v * 3.6,
      loopTopG: top.gVert,
      loopMaxG,
      loopMinG,
      loopSpreadG: loopMaxG - top.gVert,
      topSpeedKmh: run.summary.vMax * 3.6,
      maxG: run.summary.gVertMax,
      maxLateralG: run.summary.gLatAbsMax,
      brakeEntryKmh: sampleAt(m.brakeStart).v * 3.6,
    },
  };
  if (cache.size > 40) cache.delete(cache.keys().next().value);
  cache.set(key, built);
  return built;
}

const num = (v, fallback) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

/**
 * @param {{ launchSpeed?: number, thrust?: number, loopShape?: string, phase?: string }} params
 * @param {string} variant
 * @param {number} t   seconds since the current step began
 */
export function simModel(params = {}, variant = "teardrop", t = 0) {
  const launchSpeed = clamp(num(params.launchSpeed, DEFAULTS.launchSpeed), 78, 104);
  const thrust = clamp(num(params.thrust, DEFAULTS.thrust), 0.5, 1.5);
  const d = design(launchSpeed, thrust, params.loopShape ?? DEFAULTS.loopShape);

  // The same launch through the other loop shape, so the story can compare the two with live numbers.
  const other = design(launchSpeed, thrust, d.shape === "circle" ? "clothoid" : "circle");
  const [tear, round] = d.shape === "circle" ? [other, d] : [d, other];

  const phase = d.windows[params.phase] ? params.phase : "ride";
  const [t0, t1] = d.windows[phase];
  const span = Math.max(0.5, t1 - t0);
  const hold = phase === "looptop" ? 2 : phase === "loop" ? 0.8 : 1.2;
  const local = Math.max(0, num(t, 0)) % (span + hold);
  const rideT = t0 + Math.min(local, span);
  const st = stateAt(d.run, rideT);
  const m = d.track.marks;

  return {
    ...d.stats,
    teardropMaxG: tear.stats.loopMaxG,
    circleMaxG: round.stats.loopMaxG,
    variant,
    phase,
    layoutKey: d.shape,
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
    motorPower: clamp(st.thrust / (thrust * G0), 0, 1) * (st.s >= m.launchStart && st.s <= m.launchEnd ? 1 : 0),
    brakeG: st.brake / G0,
    inLoop: st.s >= m.loopIn && st.s <= m.loopOut,
    trace: { ...d.trace, cursor: Math.min(st.sRaw, d.track.length) },
  };
}
