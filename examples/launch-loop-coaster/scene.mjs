// Launch-and-loop coaster — 3D scene. Rails, motors, loop and train are all drawn from the Track
// table the model returns, so switching the loop shape rebuilds exactly what the physics ran on.

import {
  THREE,
  brakeFins,
  coasterTrain,
  createRideStage,
  frameAt,
  gColor,
  gForceComb,
  launchStators,
  plinth,
  rideController,
  stationPlatform,
  trackBounds,
  trackRails,
  trackSupports,
  vectorArrow,
} from "../../src/studio/engine/index.mjs";
import { LOOP_HEIGHT, STATION_Y, buildLayout } from "./model.mjs";

const G_ARROW_M = 2.2; // metres of arrow per g (seat force)
const PUSH_ARROW_M = 5; // metres of arrow per g (motor push)
const COMB_M = 1.3; // metres of comb per g (the loop is only 11 m across at its tightest)

const SECTIONS = [
  ["track_station", () => 0, (m) => m.launchStart],
  ["track_launch", (m) => m.launchStart, (m) => m.loopIn],
  ["track_loop", (m) => m.loopIn, (m) => m.loopOut],
  ["track_turn", (m) => m.loopOut, (m) => m.turnEnd],
  ["track_return", (m) => m.turnEnd, (m) => m.brakeStart],
  ["track_brakes", (m) => m.brakeStart, (m) => m.brakeEnd],
  ["track_home", (m) => m.brakeEnd, (_m, L) => L],
];

export function mount(canvas, ctx) {
  const first = ctx.simModel(ctx.params, ctx.variant, 0);
  let track = first.track;
  let layoutKey = null;

  // Size the base for both loop shapes so it never changes.
  const a = trackBounds(buildLayout("clothoid"));
  const b = trackBounds(buildLayout("circle"));
  const min = a.min.map((v, i) => Math.min(v, b.min[i]));
  const max = a.max.map((v, i) => Math.max(v, b.max[i]));
  const cx = (min[0] + max[0]) / 2;
  const cz = (min[2] + max[2]) / 2;
  const baseSize = [max[0] - min[0] + 26, max[2] - min[2] + 26];
  const HERO_AZ = 38;
  const heroWidth =
    baseSize[0] * Math.cos((HERO_AZ * Math.PI) / 180) + baseSize[1] * Math.sin((HERO_AZ * Math.PI) / 180) + 8;

  const at = (s, up = 0) => {
    const f = frameAt(track, s);
    return [f.p[0] + f.u[0] * up, f.p[1] + f.u[1] * up, f.p[2] + f.u[2] * up];
  };
  const mid = (s0, s1, lift = 0) => {
    const p = at((s0 + s1) / 2);
    return [p[0], p[1] + lift, p[2]];
  };

  const presetsFor = (t) => {
    const m = t.marks;
    const p = (s) => frameAt(t, s).p;
    const launchMid = p((m.launchStart + m.launchEnd) / 2);
    const top = p(m.loopTop);
    const turnMid = p((m.turnStart + m.turnEnd) / 2);
    const brakeMid = p((m.brakeStart + m.brakeEnd) / 2);
    const loopY = STATION_Y + LOOP_HEIGHT / 2;
    return {
      hero: { target: [cx + 14.7, 1.5, cz - 6.8], azimuthDeg: HERO_AZ, elevationDeg: 25, zoom: 0.9 },
      launch: { target: [launchMid[0] + 4, launchMid[1] + 1, launchMid[2]], azimuthDeg: 22, elevationDeg: 16, zoom: 2.7 },
      loop: { target: [top[0] + 7, loopY - 2.5, top[2]], azimuthDeg: 14, elevationDeg: 8, zoom: 2.7 },
      looptop: { target: [top[0] + 3, top[1] - 5, top[2]], azimuthDeg: 20, elevationDeg: 10, zoom: 4.6 },
      turn: { target: [turnMid[0] - 12, turnMid[1] - 1, turnMid[2] + 4], azimuthDeg: 58, elevationDeg: 34, zoom: 2.6 },
      brakes: { target: [brakeMid[0] - 9.5, brakeMid[1] + 4, brakeMid[2] + 3.5], azimuthDeg: 200, elevationDeg: 12, zoom: 2.6 },
      chase: { target: [0, 1.5, 0], azimuthDeg: 32, elevationDeg: 15, zoom: 4.6, follow: true },
      // The hero view, set lower in the frame so the challenge card (top left) covers nothing.
      tune: { target: [cx + 6, 13, cz], azimuthDeg: HERO_AZ, elevationDeg: 25, zoom: 0.94 },
    };
  };

  const stage = createRideStage(canvas, {
    theme: ctx.theme,
    span: 104,
    frameWidth: heroWidth,
    radius: (max[0] - min[0]) * 0.6,
    center: [cx, 8, cz],
    cameraPresets: presetsFor(track),
    initialCamera: "hero",
  });

  stage.registerPart("base", plinth({ size: baseSize, center: [cx, cz], corner: 10, thickness: 2.2 }));

  const m0 = track.marks;
  const rails = SECTIONS.map(([id, from, to]) => {
    const part = trackRails(track, { from: from(m0, track.length), to: to(m0, track.length) });
    stage.registerPart(id, part.group, { anchor: () => mid(from(track.marks, track.length), to(track.marks, track.length), 1.5) });
    return { part, from, to };
  });
  // The loop label points at its side, not at the empty middle.
  stage.setAnchor("track_loop", () => at(track.marks.loopIn + (track.marks.loopOut - track.marks.loopIn) * 0.3));
  // A marker with nothing to draw: somewhere for a label about the apex to point.
  stage.registerPart("loop_top", new THREE.Group(), { anchor: () => at(track.marks.loopTop, -0.9) });

  // Bracing for the inverted part of the loop, which ordinary columns cannot reach.
  const loopBraces = (t) => {
    const m = t.marks;
    const len = m.loopOut - m.loopIn;
    const legs = [];
    for (const [frac, dx] of [[0.36, -5], [0.5, 0], [0.64, 5]]) {
      const s = m.loopIn + len * frac;
      const p = frameAt(t, s).p;
      for (const side of [-1, 1]) legs.push({ s, foot: [p[0] + dx, p[2] + side * 8.5] });
    }
    return legs;
  };
  const supports = trackSupports(track, { spacing: 10, skip: [[0, m0.launchStart]], extra: loopBraces });
  stage.registerPart("supports", supports.group);

  const station = stationPlatform(track, { from: 1, to: m0.launchStart - 1 });
  stage.registerPart("station", station.group, { anchor: () => [m0.station, STATION_Y + 4.6, 0] });

  const motors = launchStators(track, { from: m0.launchStart, to: m0.launchEnd });
  stage.registerPart("motors", motors.group, { accent: "cobalt", anchor: () => mid(track.marks.launchStart, track.marks.launchEnd, 0.4) });

  const brakes = brakeFins(track, { from: m0.brakeStart, to: m0.brakeEnd, color: "cobalt" });
  // The label points at the entry end of the fins, which the train has cleared for most of the step.
  stage.registerPart("brakes", brakes.group, {
    accent: "cobalt",
    anchor: () => at(track.marks.brakeStart + (track.marks.brakeEnd - track.marks.brakeStart) * 0.1, 0.25),
  });

  const train = coasterTrain({ cars: 5, restraint: "shoulder" });
  stage.registerPart("train", train.group, { anchor: train.anchor, accent: "orange" });

  const combRange = (m) => ({ from: m.launchEnd, to: m.loopOut + 6 });
  const comb = gForceComb(track, first.comb, { scale: COMB_M, base: 0.2, ...combRange(m0) });
  stage.registerPart("gcomb", comb.group, { anchor: () => at(track.marks.loopIn + (track.marks.loopOut - track.marks.loopIn) * 0.14, COMB_M * 3) });

  const arrow = vectorArrow({ color: "cobalt", radius: 0.2, headLength: 1.3, headRadius: 0.52 });
  const arrowTip = new THREE.Vector3();
  stage.registerPart("gforce", arrow.group, { anchor: () => arrowTip.toArray() });

  const push = vectorArrow({ color: "orange", radius: 0.22, headLength: 1.5, headRadius: 0.58 });
  const pushTip = new THREE.Vector3();
  stage.registerPart("thrust", push.group, { anchor: () => pushTip.toArray() });

  // Brake drag: pulls back on the train, drawn to the same scale as the motor push.
  const drag = vectorArrow({ color: "ember", radius: 0.22, headLength: 1.5, headRadius: 0.58 });
  const dragTip = new THREE.Vector3();
  const backDir = new THREE.Vector3();
  stage.registerPart("drag", drag.group, { anchor: () => dragTip.toArray() });

  const rebuild = (sim) => {
    track = sim.track;
    layoutKey = sim.layoutKey;
    const m = track.marks;
    for (const r of rails) r.part.rebuild(track, { from: r.from(m, track.length), to: r.to(m, track.length) });
    supports.rebuild(track);
    motors.rebuild(track, { from: m.launchStart, to: m.launchEnd });
    brakes.rebuild(track, { from: m.brakeStart, to: m.brakeEnd });
    for (const [name, cfg] of Object.entries(presetsFor(track))) stage.setCameraPreset(name, cfg);
  };

  const anchorPos = new THREE.Vector3();
  const upDir = new THREE.Vector3();
  const fwdDir = new THREE.Vector3();
  let combSource = null;

  return rideController(stage, {
    update(dt, sim) {
      if (!sim || !sim.track) return;
      if (sim.layoutKey !== layoutKey) rebuild(sim);
      // The g profile changes with launch speed even when the rails do not.
      if (sim.comb !== combSource) {
        combSource = sim.comb;
        comb.rebuild(track, sim.comb, combRange(track.marks));
      }

      train.place(track, sim.s);
      stage.setFollowPoint(train.center.x, train.center.y, train.center.z);
      motors.update(dt, { power: sim.motorPower, speed: Math.max(6, sim.speed) });
      brakes.update(dt, { force: sim.brakeG / 1.2 });

      train.group.updateMatrixWorld(true);
      train.anchor.getWorldPosition(anchorPos);
      upDir.set(0, 1, 0).transformDirection(train.anchor.matrixWorld);
      fwdDir.set(1, 0, 0).transformDirection(train.anchor.matrixWorld);

      // Seat force: along the riders' own "up", so it points to the loop's centre when inverted.
      const len = sim.gVert * G_ARROW_M;
      arrow.set(anchorPos.toArray(), upDir.toArray(), len);
      arrow.material.color.copy(gColor(sim.gVert));
      arrowTip.copy(anchorPos).addScaledVector(upDir, Math.max(0.5, len));

      // Motor push: along the direction of travel, only while the stators are driving.
      const pushLen = sim.motorPower > 0.02 ? Math.max(0, sim.gLong) * PUSH_ARROW_M : 0;
      const pushFrom = frameAt(track, sim.s + train.length / 2 + 0.6);
      const origin = [pushFrom.p[0] + pushFrom.u[0] * 0.9, pushFrom.p[1] + pushFrom.u[1] * 0.9, pushFrom.p[2] + pushFrom.u[2] * 0.9];
      push.set(origin, fwdDir.toArray(), pushLen);
      pushTip.set(origin[0], origin[1], origin[2]).addScaledVector(fwdDir, Math.max(1, pushLen));

      // Brake drag: from the back of the train, against the direction of travel.
      const dragLen = Math.max(0, sim.brakeG) * PUSH_ARROW_M;
      const dragFrom = frameAt(track, sim.s - train.length / 2 - 0.6);
      const tail = [dragFrom.p[0] + dragFrom.u[0] * 0.9, dragFrom.p[1] + dragFrom.u[1] * 0.9, dragFrom.p[2] + dragFrom.u[2] * 0.9];
      backDir.copy(fwdDir).negate();
      drag.set(tail, backDir.toArray(), dragLen);
      dragTip.set(tail[0], tail[1], tail[2]).addScaledVector(backDir, Math.max(1, dragLen));
    },
  });
}
