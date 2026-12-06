import assert from "node:assert/strict";
import { test } from "node:test";
import { TrackBuilder, frameAt, trackBounds, wrapS, zoneAt } from "./track.mjs";
import { dot } from "./vec.mjs";

const near = (actual, expected, tol, msg) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${msg ?? "value"}: expected ${expected} ± ${tol}, got ${actual}`);

test("straight track is level, unit-tangent and exactly as long as asked", () => {
  const track = new TrackBuilder().straight(40).build();
  near(track.length, 40, 1e-6, "length");
  const f = frameAt(track, 25);
  near(f.p[0], 25, 1e-6, "x");
  near(f.p[1], 0, 1e-9, "y");
  assert.deepEqual(f.t.map((v) => Math.round(v * 1e6) / 1e6), [1, 0, 0]);
  assert.deepEqual(f.u.map((v) => Math.round(v * 1e6) / 1e6), [0, 1, 0]);
  assert.deepEqual(f.r.map((v) => Math.round(v * 1e6) / 1e6), [0, 0, 1]);
});

test("a 90° pitch arc of radius R ends R forward and R up, with curvature 1/R toward the centre", () => {
  const R = 12;
  const track = new TrackBuilder().pitch(90, R).build();
  near(track.length, (Math.PI / 2) * R, 1e-3, "arc length");
  const end = frameAt(track, track.length);
  near(end.p[0], R, 2e-3, "x");
  near(end.p[1], R, 2e-3, "y");
  const mid = frameAt(track, track.length / 2);
  near(Math.hypot(...mid.k), 1 / R, 2e-3, "curvature magnitude");
  near(dot(mid.k, mid.u), 1 / R, 2e-3, "curvature points along rider-up in a valley");
});

test("eased pitch arcs turn through the exact angle and start with zero curvature", () => {
  const track = new TrackBuilder().straight(5).pitch(40, 20, { ease: 0.3 }).straight(5).build();
  const end = frameAt(track, track.length);
  near(Math.asin(end.t[1]) * (180 / Math.PI), 40, 0.02, "final pitch");
  const justIn = frameAt(track, 5.5);
  assert.ok(Math.hypot(...justIn.k) < 0.02, "curvature ramps in from zero");
});

test("climb() hits the requested height exactly, up and down, and ends level", () => {
  for (const dy of [28, -31.5, 4, -3]) {
    const b = new TrackBuilder().straight(6).climb({ dy, angleDeg: 38, rIn: 14, rOut: 10 });
    near(b.y, dy, 5e-3, `dy ${dy}`);
    near(b.pitchDeg, 0, 1e-6, "ends level");
  }
});

test("hill() peaks at the requested height, returns to the start height and marks its apex", () => {
  const b = new TrackBuilder().straight(4).hill({ height: 14, rValley: 16, rCrest: 11, mark: "apex" }).straight(4);
  near(b.y, 0, 5e-3, "returns to start height");
  const track = b.build();
  near(trackBounds(track).max[1], 14, 0.02, "apex height");
  near(frameAt(track, track.marks.apex).p[1], 14, 0.02, "apex mark sits on the crest");
  const apex = frameAt(track, track.marks.apex);
  assert.ok(dot(apex.k, apex.u) < 0, "crest curves away from rider-up");
});

test("turn() changes heading by the angle, banks into the turn and unbanks on exit", () => {
  const track = new TrackBuilder().straight(10).turn({ dir: "right", angleDeg: 180, radius: 12, bankDeg: 45 }).straight(10).build();
  const end = frameAt(track, track.length);
  near(end.t[0], -1, 1e-4, "heading reversed");
  near(end.u[1], 1, 1e-4, "unbanked at exit");
  near(end.p[1], 0, 1e-6, "turn stays level");
  assert.ok(end.p[2] > 20, "a right turn carries the track toward +z");
  const mid = frameAt(track, track.length / 2);
  near(Math.acos(mid.u[1]) * (180 / Math.PI), 45, 0.5, "bank at mid-turn");
  assert.ok(dot(mid.u, mid.k) > 0, "riders lean toward the turn centre");
});

test("a circular loop has radius height/2 everywhere and inverts the riders at the top", () => {
  const H = 20;
  const track = new TrackBuilder().straight(8).loop({ height: H, shape: "circle", shift: 0, mark: "top" }).straight(8).build();
  near(trackBounds(track).max[1], H, 0.02, "loop height");
  const top = frameAt(track, track.marks.top);
  near(top.p[1], H, 0.02, "top mark");
  near(top.u[1], -1, 1e-3, "inverted at the top");
  near(dot(top.k, top.u), 2 / H, 2e-3, "top curvature");
  const end = frameAt(track, track.length);
  near(end.p[1], 0, 5e-3, "exits at entry height");
  near(end.u[1], 1, 1e-4, "upright after the loop");
});

test("a clothoid loop is gentle at the base, tight at the top, and reaches the same height", () => {
  const H = 20;
  const b = new TrackBuilder().straight(8);
  const entryS = b.s;
  b.loop({ height: H, shape: "clothoid", ratio: 0.3, shift: 2.4, mark: "top" }).straight(8);
  const track = b.build();
  near(trackBounds(track).max[1], H, 0.03, "loop height");
  const top = frameAt(track, track.marks.top);
  const base = frameAt(track, entryS + 1.5);
  const kTop = dot(top.k, top.u);
  const kBase = dot(base.k, base.u);
  assert.ok(kTop > 2 / H, `top is tighter than a circle of the same height (${kTop})`);
  assert.ok(kBase < 0.45 * kTop, `base is far gentler than the top (${kBase} vs ${kTop})`);
  const end = frameAt(track, track.length);
  near(end.p[1], 0, 0.02, "exits at entry height");
  near(end.p[2], 2.4, 0.02, "exit is shifted sideways to clear the entry");
});

test("an out-and-back layout closes into a circuit with no seam", () => {
  const b = new TrackBuilder();
  b.zone("station", { kind: "station" }, (t) => t.straight(20));
  b.zone("lift", { kind: "lift", speed: 3 }, (t) => t.climb({ dy: 24, angleDeg: 30, rIn: 14, rOut: 9 }));
  b.mark("crest");
  b.climb({ dy: -23, angleDeg: 50, rIn: 9, rOut: 18 });
  b.straight(10);
  b.turn({ dir: "right", angleDeg: 180, radius: 12, bankDeg: 40 });
  b.climb({ dy: -1, angleDeg: 5, rIn: 40 });
  b.straightToX(-14);
  b.turn({ dir: "right", angleDeg: 180, radius: 12, bankDeg: 20 });
  b.close();
  const track = b.build();
  assert.equal(track.closed, true);
  const a = frameAt(track, 0);
  const z = frameAt(track, track.length - 1e-6);
  near(Math.hypot(a.p[0] - z.p[0], a.p[1] - z.p[1], a.p[2] - z.p[2]), 0, 1e-3, "seam gap");
  near(dot(a.t, z.t), 1, 1e-4, "seam tangent");
  near(wrapS(track, track.length + 5), 5, 1e-9, "distance wraps");
  assert.equal(zoneAt(track, 10).name, "station");
  assert.equal(zoneAt(track, track.zones[1].from + 1).kind, "lift");
  near(frameAt(track, track.marks.crest).p[1], 24, 0.01, "crest mark");
  // No curvature spike anywhere, including across the seam.
  let worst = 0;
  for (let i = 0; i < track.n; i++) worst = Math.max(worst, Math.hypot(track.k[i * 3], track.k[i * 3 + 1], track.k[i * 3 + 2]));
  assert.ok(worst < 1 / 8.5, `tightest curvature stays near the smallest design radius (1/${(1 / worst).toFixed(1)} m)`);
});

test("close() refuses a layout that does not line up", () => {
  const b = new TrackBuilder().straight(20).turn({ dir: "right", angleDeg: 90, radius: 10 }).straight(5);
  assert.throws(() => b.close(), /does not line up/);
});

test("frames stay orthonormal along a banked, looping layout", () => {
  const track = new TrackBuilder()
    .straight(10)
    .loop({ height: 18 })
    .turn({ dir: "left", angleDeg: 120, radius: 14, bankDeg: 50 })
    .climb({ dy: 9, angleDeg: 25, rIn: 15 })
    .build();
  for (let s = 0; s < track.length; s += 1.7) {
    const f = frameAt(track, s);
    near(Math.hypot(...f.t), 1, 1e-9, "unit tangent");
    near(Math.hypot(...f.u), 1, 1e-9, "unit up");
    near(dot(f.t, f.u), 0, 1e-9, "up ⟂ tangent");
    near(Math.hypot(...f.r), 1, 1e-9, "unit right");
  }
});
