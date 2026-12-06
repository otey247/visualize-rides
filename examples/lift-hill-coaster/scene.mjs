// Lift-hill coaster — 3D scene. All geometry comes from the Track table the model returns, so the
// rails the train rides are the rails the physics was integrated along.

import {
  THREE,
  brakeFins,
  chainLift,
  coasterTrain,
  createRideStage,
  frameAt,
  gColor,
  gForceComb,
  plinth,
  rideController,
  stationPlatform,
  trackBounds,
  trackRails,
  trackSupports,
  vectorArrow,
} from "../../src/studio/engine/index.mjs";
import { CONTROLS, buildLayout } from "./model.mjs";

const G_ARROW_M = 2.6; // metres of arrow per g
const COMB_M = 2.4; // metres of comb per g

// Rail sections the storyboard can focus, as [id, from(track), to(track)].
const SECTIONS = [
  ["track_station", () => 0, (m) => m.liftStart],
  ["track_lift", (m) => m.liftStart, (m) => m.crest],
  ["track_drop", (m) => m.crest, (m) => m.dropBottom],
  ["track_hill", (m) => m.dropBottom, (m) => m.hillEnd],
  ["track_turn", (m) => m.hillEnd, (m) => m.turnEnd],
  ["track_return", (m) => m.turnEnd, (m) => m.brakeStart],
  ["track_brakes", (m) => m.brakeStart, (m) => m.brakeEnd],
  ["track_home", (m) => m.brakeEnd, (_m, L) => L],
];

export function mount(canvas, ctx) {
  const first = ctx.simModel(ctx.params, ctx.variant, 0);
  let track = first.track;
  let layoutKey = null;

  // The base is sized once, for the tallest lift the slider allows.
  const maxLift = CONTROLS.find((c) => c.id === "liftHeight").max;
  const big = trackBounds(buildLayout(maxLift));
  const cx = (big.min[0] + big.max[0]) / 2;
  const cz = (big.min[2] + big.max[2]) / 2;
  const baseSize = [big.size[0] + 26, big.size[2] + 26];
  const HERO_AZ = 40;
  // Width of the base as the hero camera sees it — the page keeps this much in frame on any window.
  const heroWidth =
    baseSize[0] * Math.cos((HERO_AZ * Math.PI) / 180) + baseSize[1] * Math.sin((HERO_AZ * Math.PI) / 180) + 8;

  const at = (s, up = 0) => {
    const f = frameAt(track, s);
    return [f.p[0] + f.u[0] * up, f.p[1] + f.u[1] * up, f.p[2] + f.u[2] * up];
  };
  const mid = (a, b, lift = 0) => {
    const p = at((a + b) / 2);
    return [p[0], p[1] + lift, p[2]];
  };

  const presetsFor = (t) => {
    const m = t.marks;
    const p = (s) => frameAt(t, s).p;
    const liftMid = p((m.liftStart + m.crest) / 2);
    const dropMid = p((m.crest + m.dropBottom) / 2);
    const hillTop = p(m.hill);
    const turnMid = p((m.turnStart + m.turnEnd) / 2);
    const brakeMid = p((m.brakeStart + m.brakeEnd) / 2);
    return {
      hero: { target: [cx, 2, cz], azimuthDeg: HERO_AZ, elevationDeg: 24, zoom: 1 },
      lift: { target: [liftMid[0] - 6, liftMid[1] - 2, liftMid[2]], azimuthDeg: -24, elevationDeg: 13, zoom: 2.7 },
      drop: { target: [dropMid[0] + 4, dropMid[1] - 2, dropMid[2]], azimuthDeg: 18, elevationDeg: 10, zoom: 2.9 },
      hill: { target: [hillTop[0], hillTop[1] - 5, hillTop[2]], azimuthDeg: 6, elevationDeg: 7, zoom: 3 },
      turn: { target: [turnMid[0] - 12, turnMid[1] - 1, turnMid[2] + 4], azimuthDeg: 58, elevationDeg: 34, zoom: 2.9 },
      brakes: { target: [brakeMid[0], brakeMid[1] + 1, brakeMid[2]], azimuthDeg: 196, elevationDeg: 20, zoom: 3.6 },
      chase: { target: [0, 1.5, 0], azimuthDeg: 32, elevationDeg: 15, zoom: 5.2, follow: true },
      profile: { target: [cx, 12, cz], azimuthDeg: 0, elevationDeg: 4, zoom: 0.92 },
      // The hero view, set lower in the frame so the challenge card (top left) covers nothing.
      tune: { target: [cx, 16, cz], azimuthDeg: HERO_AZ, elevationDeg: 24, zoom: 0.94 },
    };
  };

  const stage = createRideStage(canvas, {
    theme: ctx.theme,
    span: 150,
    frameWidth: heroWidth,
    radius: big.size[0] * 0.56,
    center: [cx, 8, cz],
    cameraPresets: presetsFor(track),
    initialCamera: "hero",
  });

  // ---- Hardware ----
  stage.registerPart(
    "base",
    plinth({ size: baseSize, center: [cx, cz], corner: 10, thickness: 2.4 }),
  );

  const m0 = track.marks;
  const rails = SECTIONS.map(([id, from, to]) => {
    const part = trackRails(track, { from: from(m0, track.length), to: to(m0, track.length) });
    stage.registerPart(id, part.group, { anchor: () => mid(from(track.marks, track.length), to(track.marks, track.length), 1.5) });
    return { part, from, to };
  });

  const supports = trackSupports(track, { spacing: 10, skip: [[0, m0.liftStart]] });
  stage.registerPart("supports", supports.group);

  const station = stationPlatform(track, { from: 1, to: m0.liftStart - 1 });
  stage.registerPart("station", station.group, { anchor: () => [m0.station, 9.6, 0] });

  const chain = chainLift(track, { from: m0.liftStart, to: m0.crest });
  stage.registerPart("chain", chain.group, { accent: "orange", anchor: () => mid(track.marks.liftStart, track.marks.crest, 0.4) });

  const brakes = brakeFins(track, { from: m0.brakeStart, to: m0.brakeEnd, color: "cobalt" });
  stage.registerPart("brakes", brakes.group, { accent: "cobalt", anchor: () => mid(track.marks.brakeStart, track.marks.brakeEnd, 0.6) });

  const train = coasterTrain({ cars: 5 });
  stage.registerPart("train", train.group, { anchor: train.anchor, accent: "orange" });

  // The comb covers the gravity-driven out leg: first drop, airtime hill and the climb to the turn.
  const combRange = (m) => ({ from: m.crest - 6, to: m.turnStart });
  const comb = gForceComb(track, first.comb, { scale: COMB_M, base: 0.2, ...combRange(m0) });
  stage.registerPart("gcomb", comb.group, { anchor: () => at(track.marks.hill, COMB_M * 0.6) });

  const arrow = vectorArrow({ color: "cobalt", radius: 0.2, headLength: 1.3, headRadius: 0.52 });
  const arrowTip = new THREE.Vector3();
  stage.registerPart("gforce", arrow.group, { anchor: () => arrowTip.toArray() });

  const rebuild = (sim) => {
    track = sim.track;
    layoutKey = sim.layoutKey;
    const m = track.marks;
    for (const r of rails) r.part.rebuild(track, { from: r.from(m, track.length), to: r.to(m, track.length) });
    supports.rebuild(track);
    chain.rebuild(track, { from: m.liftStart, to: m.crest });
    brakes.rebuild(track, { from: m.brakeStart, to: m.brakeEnd });
    comb.rebuild(track, sim.comb, combRange(m));
    for (const [name, cfg] of Object.entries(presetsFor(track))) stage.setCameraPreset(name, cfg);
  };

  const anchorPos = new THREE.Vector3();
  const upDir = new THREE.Vector3();

  return rideController(stage, {
    update(dt, sim) {
      if (!sim || !sim.track) return;
      if (sim.layoutKey !== layoutKey) rebuild(sim);

      train.place(track, sim.s);
      stage.setFollowPoint(train.center.x, train.center.y, train.center.z);

      chain.update(dt, sim.chainSpeed);
      brakes.update(dt, { force: sim.brakeG / 1.2 });

      // Felt-force arrow: stands on the middle car, length and color follow the vertical g.
      train.group.updateMatrixWorld(true);
      train.anchor.getWorldPosition(anchorPos);
      upDir.set(0, 1, 0).transformDirection(train.anchor.matrixWorld);
      const len = sim.gVert * G_ARROW_M;
      arrow.set(anchorPos.toArray(), upDir.toArray(), len);
      arrow.material.color.copy(gColor(sim.gVert));
      arrowTip.copy(anchorPos).addScaledVector(upDir, Math.max(0.4, len));
    },
  });
}
