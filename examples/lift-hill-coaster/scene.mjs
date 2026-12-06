// Lift-hill coaster — 3D scene. All geometry comes from the Track table the model returns, so the
// rails the train rides are the rails the physics was integrated along.

import {
  THREE,
  angleArc,
  brakeFins,
  chainLift,
  coasterTrain,
  createClayMaterial,
  createRideStage,
  frameAt,
  gColor,
  gForceComb,
  glowRod,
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
const CAR_L = 2.3; // coasterTrain's car length (its default)
const GAUGE_M = 3.6; // length of the bank gauge's two lines (m)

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
    return {
      hero: { target: [cx, 2, cz], azimuthDeg: HERO_AZ, elevationDeg: 24, zoom: 1 },
      // Rides up the lift beside the train, close enough to see the hook, the dogs and the rack.
      lift: { target: [6.4, 0.3, 0], azimuthDeg: 14, elevationDeg: 8, zoom: 7.6, follow: true },
      drop: { target: [dropMid[0] + 4, dropMid[1] - 2, dropMid[2]], azimuthDeg: 18, elevationDeg: 10, zoom: 2.9 },
      hill: { target: [hillTop[0], hillTop[1] - 5, hillTop[2]], azimuthDeg: 6, elevationDeg: 7, zoom: 3 },
      // Looks along the track at the middle of the turn, so the tilt of the rails shows edge-on.
      turn: (() => {
        const f = frameAt(t, (m.turnStart + m.turnEnd) / 2);
        const tg = [f.p[0], f.p[1] - 0.6, f.p[2]];
        return { target: tg, position: [tg[0] + f.t[0] * 40, tg[1] + 7, tg[2] + f.t[2] * 40], zoom: 6.6 };
      })(),
      // Travels with the train through the brake run, ahead of it and to the outside.
      brakes: { target: [3.4, 1.3, 0], azimuthDeg: -38, elevationDeg: 13, zoom: 10, follow: true },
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
  // Where the train is now. The labels on the lift and the brake steps point just ahead of it.
  let trainS = m0.liftStart;
  const clampTo = (s, a, b) => Math.min(b, Math.max(a, s));
  const ahead = (a, b, gap) => clampTo(trainS + train.length / 2 + gap, a + 0.5, b - 0.5);
  stage.registerPart("chain", chain.group, { accent: "orange", anchor: () => at(ahead(track.marks.liftStart, track.marks.crest, 2.4), 0.05) });

  const brakes = brakeFins(track, { from: m0.brakeStart, to: m0.brakeEnd, color: "cobalt" });
  // The magnets: anchor on the outer row of housings, just ahead of the train's nose.
  stage.registerPart("brakes", brakes.group, {
    accent: "cobalt",
    anchor: () => {
      const f = frameAt(track, ahead(track.marks.brakeStart, track.marks.brakeEnd, 1.2));
      return [f.p[0] + f.r[0] * 0.2 + f.u[0] * 0.25, f.p[1] + f.r[1] * 0.2 + f.u[1] * 0.25, f.p[2] + f.r[2] * 0.2 + f.u[2] * 0.25];
    },
  });

  const train = coasterTrain({ cars: 5 });
  stage.registerPart("train", train.group, { anchor: train.anchor, accent: "orange" });

  // Hardware under the cars that two steps are about. The engine's train does not draw it, so it is
  // drawn here and moved with the cars every frame. Car axes: x forward, y up, z to the right
  // (the side the lift's rack is on).
  const lead = train.cars[0];
  const rear = train.cars[train.cars.length - 1];
  const underCars = (size, at, cars) => {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(...size), createClayMaterial("clayDark", { roughness: 0.5, metalness: 0.3 }), cars.length);
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    const local = new THREE.Matrix4().makeTranslation(...at);
    const tmp = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    return {
      group: mesh,
      sync() {
        cars.forEach((car, i) => mesh.setMatrixAt(i, tmp.multiplyMatrices(car.matrixWorld, local)));
        mesh.instanceMatrix.needsUpdate = true;
      },
      /** World position of this piece on one car, raised by `up` metres. */
      on: (car, up = 0) => () => car.localToWorld(pos.set(at[0], at[1] + up, at[2])).toArray(),
    };
  };
  // A metal fin hangs under every car; on the brake run it passes between the two rows of magnets.
  const fins = underCars([CAR_L * 0.7, 0.34, 0.05], [0, 0.1, 0], train.cars);
  stage.registerPart("fins", fins.group, { accent: "ember", anchor: fins.on(lead, 0.05) });
  // Anti-rollback dogs drop onto the lift's rack, which runs beside the chain on the right.
  const dogs = underCars([0.36, 0.26, 0.1], [-CAR_L * 0.3, 0.15, 0.3], train.cars);
  stage.registerPart("dogs", dogs.group, { accent: "orange", anchor: dogs.on(rear) });
  // The chain catches a hook under the front car.
  const hook = underCars([0.3, 0.3, 0.12], [CAR_L * 0.42, 0.1, 0], [lead]);
  stage.registerPart("hook", hook.group, { accent: "orange", anchor: hook.on(lead) });

  // Bank gauge at the middle of the turn: a level line, a line along the tilted cross-tie, and the
  // arc between them. All three lie under the cars, at rail height.
  const gaugeLevel = glowRod({ radius: 0.07, color: "cobalt", opacity: 0.8 });
  const gaugeTie = glowRod({ radius: 0.07, color: "cobalt", opacity: 0.8 });
  const gaugeArc = angleArc({ radius: GAUGE_M * 0.72, thickness: 0.14, color: "cobalt", opacity: 0.85 });
  const gauge = new THREE.Group();
  gauge.add(gaugeLevel.group, gaugeTie.group, gaugeArc.group);
  let gaugeMid = [0, 0, 0];
  const placeGauge = (t) => {
    const f = frameAt(t, (t.marks.turnStart + t.marks.turnEnd) / 2);
    // The outer rail is the high one: o points along the cross-tie toward it.
    const o = new THREE.Vector3(...f.r);
    if (o.y < 0) o.negate();
    const level = new THREE.Vector3(o.x, 0, o.z).normalize();
    const bank = Math.asin(Math.min(1, o.y));
    const p = new THREE.Vector3(...f.p);
    gaugeLevel.set(p.toArray(), p.clone().addScaledVector(level, GAUGE_M).toArray());
    gaugeTie.set(p.toArray(), p.clone().addScaledVector(o, GAUGE_M).toArray());
    // angleArc sweeps from its local −y toward local +x: start on the level line, turn upward.
    const x = new THREE.Vector3(0, 1, 0);
    const y = level.clone().negate();
    gaugeArc.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)));
    gaugeArc.group.position.copy(p);
    gaugeArc.set(bank);
    const half = level.clone().multiplyScalar(Math.cos(bank / 2)).addScaledVector(x, Math.sin(bank / 2));
    gaugeMid = p.clone().addScaledVector(half, GAUGE_M * 0.72).toArray();
  };
  placeGauge(track);
  stage.registerPart("bank", gauge, { accent: "cobalt", anchor: () => gaugeMid });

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
    placeGauge(track);
    for (const [name, cfg] of Object.entries(presetsFor(track))) stage.setCameraPreset(name, cfg);
  };

  const anchorPos = new THREE.Vector3();
  const upDir = new THREE.Vector3();

  return rideController(stage, {
    update(dt, sim) {
      if (!sim || !sim.track) return;
      if (sim.layoutKey !== layoutKey) rebuild(sim);

      train.place(track, sim.s);
      trainS = sim.s;
      stage.setFollowPoint(train.center.x, train.center.y, train.center.z);

      chain.update(dt, sim.chainSpeed);
      brakes.update(dt, { force: sim.brakeG / 1.2 });

      // Felt-force arrow: stands on the middle car, length and color follow the vertical g.
      train.group.updateMatrixWorld(true);
      fins.sync();
      dogs.sync();
      hook.sync();
      train.anchor.getWorldPosition(anchorPos);
      upDir.set(0, 1, 0).transformDirection(train.anchor.matrixWorld);
      const len = sim.gVert * G_ARROW_M;
      arrow.set(anchorPos.toArray(), upDir.toArray(), len);
      arrow.material.color.copy(gColor(sim.gVert));
      arrowTip.copy(anchorPos).addScaledVector(upDir, Math.max(0.4, len));
    },
  });
}
