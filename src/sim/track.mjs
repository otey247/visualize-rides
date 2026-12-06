// Track geometry for ride physics and ride scenes — ONE source of truth for both.
//
// A layout is written as a chain of analytic elements (straights, eased pitch arcs, banked turns,
// climbs, airtime hills, clothoid or circular loops). `TrackBuilder.build()` turns that chain into a
// `Track`: a dense, uniform arc-length table of position, tangent, rider-up vector and curvature.
// The coaster integrator (coaster.mjs) reads it to compute speed and g-forces; the 3D engine reads
// the same table to draw rails, supports and trains. The picture cannot disagree with the physics.
//
// Axes: +x forward at the start, +y up, +z to the rider's right. Units: metres, radians inside,
// degrees in the public element API.

import {
  DEG,
  addScaled,
  clamp,
  cross,
  dot,
  length as vlen,
  normalize,
  rotateAbout,
  scale,
  smootherstep,
  sub,
} from "./vec.mjs";

const WORLD_UP = [0, 1, 0];

/** Trapezoid curvature weight: ramps 0→1 over `ease`, holds, ramps 1→0 over `ease`. Area = 1 − ease. */
function trapezoid(u, ease) {
  if (ease <= 1e-9) return 1;
  if (u < ease) return u / ease;
  if (u > 1 - ease) return (1 - u) / ease;
  return 1;
}

/** Smooth version of the same envelope, used for banking so roll follows curvature. */
function smoothEnvelope(u, ease) {
  if (ease <= 1e-9) return 1;
  return smootherstep(Math.min(u, 1 - u) / ease);
}

function sinc(x) {
  return Math.abs(x) < 1e-6 ? 1 - (x * x) / 6 : Math.sin(x) / x;
}

export class TrackBuilder {
  /**
   * @param {{ start?: number[], heading?: number[], step?: number }} [opts]
   */
  constructor(opts = {}) {
    this.step = opts.step ?? 0.1;
    this.P = [...(opts.start ?? [0, 0, 0])];
    this.T = normalize(opts.heading ?? [1, 0, 0]);
    this.N = normalize(sub(WORLD_UP, scale(this.T, dot(WORLD_UP, this.T))));
    this.roll = 0;
    this.s = 0;
    this.pts = [];
    this.marks = {};
    this.zones = [];
    this._openZones = new Map();
    this.closed = false;
    this._push(this.P, this.T);
  }

  /** Current height above the datum (m). */
  get y() {
    return this.P[1];
  }

  /** Current pitch of the track in degrees (positive = climbing). */
  get pitchDeg() {
    return Math.asin(clamp(this.T[1], -1, 1)) / DEG;
  }

  _push(p, t) {
    this.pts.push({ p: [...p], t: [...t], n: [...this.N], roll: this.roll, s: this.s });
  }

  _clone() {
    const c = new TrackBuilder({ start: this.P, heading: this.T, step: this.step });
    c.N = [...this.N];
    c.roll = this.roll;
    c.pts = [{ p: [...this.P], t: [...this.T], n: [...this.N], roll: this.roll, s: 0 }];
    return c;
  }

  _rotate(pitch, yaw) {
    if (pitch !== 0) {
      const axis = normalize(cross(this.T, this.N));
      this.T = rotateAbout(this.T, axis, pitch);
      this.N = rotateAbout(this.N, axis, pitch);
    }
    if (yaw !== 0) {
      this.T = rotateAbout(this.T, WORLD_UP, yaw);
      this.N = rotateAbout(this.N, WORLD_UP, yaw);
    }
    this.T = normalize(this.T);
    this.N = normalize(sub(this.N, scale(this.T, dot(this.T, this.N))));
  }

  /**
   * Integrate the track frame over `len` metres.
   * `rates(u)` returns { pitch, yaw } in rad/m and optional absolute { roll } in rad for progress u∈[0,1].
   * `shift` superimposes a smooth sideways displacement (used to let loop entry and exit pass each other).
   */
  _advance(len, rates, shift = null) {
    if (!(len > 1e-9)) return this;
    const n = Math.max(1, Math.ceil(len / this.step));
    const h = len / n;
    let pathP = [...this.P];
    for (let i = 0; i < n; i++) {
      const r = rates((i + 0.5) / n) || {};
      const dp = (r.pitch || 0) * h;
      const dy = (r.yaw || 0) * h;
      this._rotate(dp / 2, dy / 2);
      pathP = addScaled(pathP, this.T, h * sinc(Math.hypot(dp, dy) / 2));
      this._rotate(dp / 2, dy / 2);
      const uEnd = (i + 1) / n;
      const rEnd = rates(uEnd) || {};
      if (typeof rEnd.roll === "number") this.roll = rEnd.roll;
      this.s += h;
      if (shift) {
        const e = 1e-4;
        const w = smootherstep(uEnd);
        const dw = (smootherstep(Math.min(1, uEnd + e)) - smootherstep(Math.max(0, uEnd - e))) / (2 * e);
        this.P = addScaled(pathP, shift.dir, shift.amount * w);
        this._push(this.P, normalize(addScaled(this.T, shift.dir, (shift.amount * dw) / len)));
      } else {
        this.P = pathP;
        this._push(this.P, this.T);
      }
    }
    if (shift) this.P = addScaled(pathP, shift.dir, shift.amount);
    return this;
  }

  /**
   * Correction that makes the discrete (midpoint-rule) sum of an eased arc turn through exactly the
   * requested angle, so layouts end level and circuits close.
   */
  _exactAngleFactor(len, ease) {
    if (ease <= 1e-9) return 1;
    const n = Math.max(1, Math.ceil(len / this.step));
    let sum = 0;
    for (let i = 0; i < n; i++) sum += trapezoid((i + 0.5) / n, ease) / n;
    return (1 - ease) / sum;
  }

  /** Straight track of `len` metres along the current heading. */
  straight(len) {
    return this._advance(len, () => ({}));
  }

  /** Continue straight until the x coordinate reaches `x` (heading must run along ±x). */
  straightToX(x) {
    const dx = x - this.P[0];
    const tx = this.T[0];
    if (Math.abs(tx) < 0.5 || dx / tx < -1e-6) {
      throw new Error(`straightToX(${x}): heading ${this.T.map((v) => v.toFixed(2))} cannot reach it from x=${this.P[0].toFixed(2)}`);
    }
    return this.straight(dx / tx);
  }

  /**
   * Vertical-plane arc. Positive `angleDeg` pitches the nose up, negative pitches it down.
   * `radius` is the tightest radius; with `ease` > 0 curvature ramps in and out (clothoid ends).
   */
  pitch(angleDeg, radius, { ease = 0 } = {}) {
    const theta = angleDeg * DEG;
    if (Math.abs(theta) < 1e-9) return this;
    const len = (Math.abs(theta) * radius) / (1 - ease);
    const kappa = (Math.sign(theta) / radius) * this._exactAngleFactor(len, ease);
    return this._advance(len, (u) => ({ pitch: kappa * trapezoid(u, ease) }));
  }

  /**
   * Horizontal turn. Banking leans the riders into the turn and follows the curvature envelope,
   * so lateral g stays small through entry and exit.
   * @param {{ dir?: "left"|"right", angleDeg: number, radius: number, bankDeg?: number, ease?: number }} o
   */
  turn({ dir = "right", angleDeg, radius, bankDeg = 0, ease = 0.25 }) {
    const theta = Math.abs(angleDeg) * DEG;
    if (theta < 1e-9) return this;
    const sign = dir === "left" ? 1 : -1;
    const len = (theta * radius) / (1 - ease);
    const roll0 = this.roll;
    const rollPeak = -sign * Math.abs(bankDeg) * DEG; // right turn → lean right (positive roll)
    const kappa = (sign / radius) * this._exactAngleFactor(len, ease);
    return this._advance(len, (u) => ({
      yaw: kappa * trapezoid(u, ease),
      roll: roll0 + rollPeak * smoothEnvelope(u, Math.max(ease, 0.12)),
    }));
  }

  /** Net vertical gain of a probe sequence run on a scratch copy of the builder. */
  _probeRise(fn) {
    const probe = this._clone();
    fn(probe);
    let top = -Infinity;
    let bottom = Infinity;
    for (const pt of probe.pts) {
      top = Math.max(top, pt.p[1]);
      bottom = Math.min(bottom, pt.p[1]);
    }
    return { end: probe.P[1] - this.P[1], top: top - this.P[1], bottom: bottom - this.P[1] };
  }

  /**
   * Change height by exactly `dy` metres: ease into a slope of `angleDeg`, run straight, ease back out.
   * Works for lift hills (dy > 0) and drops (dy < 0). If `dy` is too small for the requested angle the
   * slope is flattened until the two transitions alone make the height change.
   */
  climb({ dy, angleDeg, rIn, rOut = rIn, ease = 0.3 }) {
    const sign = Math.sign(dy);
    if (sign === 0) return this;
    const target = Math.abs(dy);
    const rise = (a) =>
      Math.abs(
        this._probeRise((b) => {
          b.pitch(sign * a, rIn, { ease });
          b.pitch(-sign * a, rOut, { ease });
        }).end,
      );
    let angle = Math.abs(angleDeg);
    let h0 = rise(angle);
    if (h0 > target) {
      let lo = 0.01;
      let hi = angle;
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (rise(mid) > target) hi = mid;
        else lo = mid;
      }
      angle = lo;
      h0 = rise(angle);
    }
    const straightLen = Math.max(0, (target - h0) / Math.sin(angle * DEG));
    this.pitch(sign * angle, rIn, { ease });
    this.straight(straightLen);
    this.pitch(-sign * angle, rOut, { ease });
    return this;
  }

  /**
   * Airtime hill: valley transition up, straight, crest, straight, valley transition down. Ends level
   * at the starting height. A small `rCrest` at a given speed gives stronger airtime (g = 1 − v²/(g·r)).
   * @param {{ height: number, angleDeg?: number, rValley: number, rCrest: number, ease?: number, mark?: string }} o
   */
  hill({ height, angleDeg = 35, rValley, rCrest, ease = 0.3, mark = null }) {
    const apex = (a) =>
      this._probeRise((b) => {
        b.pitch(a, rValley, { ease });
        b.pitch(-2 * a, rCrest, { ease });
      }).top;
    let angle = Math.abs(angleDeg);
    let h0 = apex(angle);
    if (h0 > height) {
      let lo = 0.01;
      let hi = angle;
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (apex(mid) > height) hi = mid;
        else lo = mid;
      }
      angle = lo;
      h0 = apex(angle);
    }
    const straightLen = Math.max(0, (height - h0) / Math.sin(angle * DEG));
    this.pitch(angle, rValley, { ease });
    this.straight(straightLen);
    const crestLen = (2 * angle * DEG * rCrest) / (1 - ease);
    if (mark) this.marks[mark] = this.s + crestLen / 2;
    this.pitch(-2 * angle, rCrest, { ease });
    this.straight(straightLen);
    this.pitch(angle, rValley, { ease });
    return this;
  }

  /**
   * Vertical loop of the given `height`.
   *  - shape "circle": one constant radius (height / 2).
   *  - shape "clothoid": curvature rises linearly from the base to the top and falls again, so the base
   *    is wide and gentle and the top is tight. `ratio` = base curvature / top curvature (0.2–0.4 typical).
   * `shift` slides the exit sideways so entry and exit pass each other like a real loop.
   * @param {{ height: number, shape?: "clothoid"|"circle", ratio?: number, shift?: number, shiftDir?: "left"|"right", mark?: string }} o
   */
  loop({ height, shape = "clothoid", ratio = 0.3, shift = 2.4, shiftDir = "right", mark = null }) {
    let k0;
    let k1;
    let len;
    if (shape === "circle") {
      k0 = k1 = 2 / height;
      len = 2 * Math.PI * (height / 2);
    } else {
      // Unit teardrop (top curvature 1), measured numerically then scaled to the requested height.
      const unitLen = (4 * Math.PI) / (1 + ratio);
      const steps = 4000;
      let theta = 0;
      let y = 0;
      let top = 0;
      for (let i = 0; i < steps; i++) {
        const u = (i + 0.5) / steps;
        const k = ratio + (1 - ratio) * (1 - Math.abs(2 * u - 1));
        const dTheta = (k * unitLen) / steps;
        y += Math.sin(theta + dTheta / 2) * (unitLen / steps);
        theta += dTheta;
        top = Math.max(top, y);
      }
      const c = height / top;
      k0 = ratio / c;
      k1 = 1 / c;
      len = unitLen * c;
    }
    const right = normalize(cross(this.T, this.N));
    const dir = shiftDir === "left" ? scale(right, -1) : right;
    if (mark) this.marks[mark] = this.s + len / 2;
    return this._advance(
      len,
      (u) => ({ pitch: k0 + (k1 - k0) * (1 - Math.abs(2 * u - 1)) }),
      Math.abs(shift) > 1e-9 ? { dir, amount: Math.abs(shift) } : null,
    );
  }

  /** Name the current position (e.g. "crest", "loopTop"). */
  mark(name) {
    this.marks[name] = this.s;
    return this;
  }

  /** Open a named zone (lift, launch, brake, station …) at the current position. */
  beginZone(name, props = {}) {
    this._openZones.set(name, { name, kind: props.kind ?? name, ...props, from: this.s });
    return this;
  }

  endZone(name) {
    const z = this._openZones.get(name);
    if (!z) throw new Error(`endZone("${name}") without beginZone`);
    this._openZones.delete(name);
    this.zones.push({ ...z, to: this.s });
    return this;
  }

  /** Wrap a few elements in a zone: `b.zone("lift", { kind: "lift", speed: 3 }, (b) => b.climb(...))`. */
  zone(name, props, fn) {
    this.beginZone(name, props);
    fn(this);
    return this.endZone(name);
  }

  /** Join the end back to the start with a smooth blend. Throws if the layout does not line up. */
  close({ tolDeg = 3 } = {}) {
    const first = this.pts[0];
    const d = sub(first.p, this.P);
    const dist = vlen(d);
    if (dist < 1e-6) {
      this.closed = true;
      return this;
    }
    const dir = normalize(d);
    const cosTol = Math.cos(tolDeg * DEG);
    if (dot(dir, this.T) < cosTol || dot(dir, first.t) < cosTol || dot(this.N, first.n) < 0.999) {
      throw new Error(
        `close(): layout does not line up — gap ${dist.toFixed(2)} m, ` +
          `end heading [${this.T.map((v) => v.toFixed(3))}] vs start [${first.t.map((v) => v.toFixed(3))}], ` +
          `gap direction [${dir.map((v) => v.toFixed(3))}]`,
      );
    }
    const n = Math.max(2, Math.ceil(dist / this.step));
    const p0 = [...this.P];
    const m0 = scale(this.T, dist);
    const m1 = scale(first.t, dist);
    const s0 = this.s;
    for (let i = 1; i <= n; i++) {
      const u = i / n;
      const u2 = u * u;
      const u3 = u2 * u;
      const h00 = 2 * u3 - 3 * u2 + 1;
      const h10 = u3 - 2 * u2 + u;
      const h01 = -2 * u3 + 3 * u2;
      const h11 = u3 - u2;
      const d00 = 6 * u2 - 6 * u;
      const d10 = 3 * u2 - 4 * u + 1;
      const d01 = -6 * u2 + 6 * u;
      const d11 = 3 * u2 - 2 * u;
      const p = [0, 1, 2].map((a) => h00 * p0[a] + h10 * m0[a] + h01 * first.p[a] + h11 * m1[a]);
      const t = normalize([0, 1, 2].map((a) => d00 * p0[a] + d10 * m0[a] + d01 * first.p[a] + d11 * m1[a]));
      this.P = p;
      this.T = t;
      this.N = normalize(sub(this.N, scale(t, dot(t, this.N))));
      this.s = s0 + dist * u;
      this._push(p, t);
    }
    this.closed = true;
    return this;
  }

  /**
   * Resample to a uniform arc-length table.
   * @param {{ ds?: number }} [opts]
   * @returns {Track}
   */
  build({ ds = 0.25 } = {}) {
    if (this._openZones.size) {
      throw new Error(`build(): zone(s) still open: ${[...this._openZones.keys()].join(", ")}`);
    }
    const raw = this.pts;
    const m = raw.length;
    if (m < 2) throw new Error("build(): the track has no length");

    // True cumulative chord length of the raw polyline.
    const cum = new Float64Array(m);
    for (let i = 1; i < m; i++) cum[i] = cum[i - 1] + vlen(sub(raw[i].p, raw[i - 1].p));
    const total = cum[m - 1];

    const n = this.closed ? Math.max(8, Math.round(total / ds)) : Math.max(2, Math.round(total / ds) + 1);
    const step = this.closed ? total / n : total / (n - 1);

    const p = new Float64Array(n * 3);
    const t = new Float64Array(n * 3);
    const u = new Float64Array(n * 3);
    const k = new Float64Array(n * 3);
    const nrm = new Float64Array(n * 3);
    const roll = new Float64Array(n);

    // Cubic Hermite resample of positions; linear resample of the zero-roll normal and the roll.
    let j = 0;
    for (let i = 0; i < n; i++) {
      const s = Math.min(total, i * step);
      while (j < m - 2 && cum[j + 1] < s) j++;
      const h = cum[j + 1] - cum[j] || 1e-9;
      const w = clamp((s - cum[j]) / h, 0, 1);
      const w2 = w * w;
      const w3 = w2 * w;
      const h00 = 2 * w3 - 3 * w2 + 1;
      const h10 = w3 - 2 * w2 + w;
      const h01 = -2 * w3 + 3 * w2;
      const h11 = w3 - w2;
      const a = raw[j];
      const b = raw[j + 1];
      for (let c = 0; c < 3; c++) {
        p[i * 3 + c] = h00 * a.p[c] + h10 * h * a.t[c] + h01 * b.p[c] + h11 * h * b.t[c];
        nrm[i * 3 + c] = a.n[c] + (b.n[c] - a.n[c]) * w;
      }
      roll[i] = a.roll + (b.roll - a.roll) * w;
    }

    const at = (arr, i, c) => arr[i * 3 + c];
    const idx = (i) => (this.closed ? ((i % n) + n) % n : clamp(i, 0, n - 1));

    for (let i = 0; i < n; i++) {
      const ia = idx(i - 1);
      const ib = idx(i + 1);
      const span = this.closed || (i > 0 && i < n - 1) ? 2 * step : step;
      // Tangent: central difference of position.
      let tv = [0, 1, 2].map((c) => (at(p, ib, c) - at(p, ia, c)) / span);
      tv = normalize(tv);
      // Curvature vector dT/ds: second difference of position, tangential part removed.
      let kv;
      if (this.closed || (i > 0 && i < n - 1)) {
        kv = [0, 1, 2].map((c) => (at(p, ib, c) - 2 * at(p, i, c) + at(p, ia, c)) / (step * step));
        kv = sub(kv, scale(tv, dot(tv, kv)));
      } else {
        kv = [0, 0, 0];
      }
      // Rider-up: zero-roll normal made perpendicular to the tangent, then rolled about it.
      let nv = [at(nrm, i, 0), at(nrm, i, 1), at(nrm, i, 2)];
      nv = normalize(sub(nv, scale(tv, dot(tv, nv))));
      const rv = cross(tv, nv);
      const cr = Math.cos(roll[i]);
      const sr = Math.sin(roll[i]);
      const uv = normalize([0, 1, 2].map((c) => nv[c] * cr + rv[c] * sr));
      for (let c = 0; c < 3; c++) {
        t[i * 3 + c] = tv[c];
        k[i * 3 + c] = kv[c];
        u[i * 3 + c] = uv[c];
      }
    }
    if (!this.closed && n > 2) {
      for (let c = 0; c < 3; c++) {
        k[c] = k[3 + c];
        k[(n - 1) * 3 + c] = k[(n - 2) * 3 + c];
      }
    }

    // Per-sample scalars the integrator needs (no vector work in the hot loop).
    const ty = new Float64Array(n);
    const uy = new Float64Array(n);
    const ry = new Float64Array(n);
    const kU = new Float64Array(n);
    const kR = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const tv = [t[i * 3], t[i * 3 + 1], t[i * 3 + 2]];
      const uv = [u[i * 3], u[i * 3 + 1], u[i * 3 + 2]];
      const kv = [k[i * 3], k[i * 3 + 1], k[i * 3 + 2]];
      const rv = cross(tv, uv);
      ty[i] = tv[1];
      uy[i] = uv[1];
      ry[i] = rv[1];
      kU[i] = dot(kv, uv);
      kR[i] = dot(kv, rv);
    }

    // Map raw builder distances (marks, zones) onto the true arc length.
    const rawS = raw.map((pt) => pt.s);
    const mapS = (s) => {
      let lo = 0;
      let hi = m - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (rawS[mid] <= s) lo = mid;
        else hi = mid;
      }
      const span = rawS[hi] - rawS[lo] || 1e-9;
      return cum[lo] + (cum[hi] - cum[lo]) * clamp((s - rawS[lo]) / span, 0, 1);
    };
    const marks = {};
    for (const [name, s] of Object.entries(this.marks)) marks[name] = mapS(s);
    const zones = this.zones
      .map((z) => ({ ...z, from: mapS(z.from), to: mapS(z.to) }))
      .sort((a, b) => a.from - b.from);

    return {
      ds: step,
      n,
      length: total,
      closed: this.closed,
      p,
      t,
      u,
      k,
      ty,
      uy,
      ry,
      kU,
      kR,
      marks,
      zones,
    };
  }
}

/**
 * @typedef {object} Track
 * @property {number} ds        sample spacing (m)
 * @property {number} n         sample count
 * @property {number} length    total length (m)
 * @property {boolean} closed   true for a full circuit
 * @property {Float64Array} p   positions, xyz interleaved
 * @property {Float64Array} t   unit tangents
 * @property {Float64Array} u   unit rider-up vectors (includes banking)
 * @property {Float64Array} k   curvature vectors dT/ds (1/m)
 * @property {Float64Array} ty  tangent y            (per-sample scalars for the integrator)
 * @property {Float64Array} uy  up y
 * @property {Float64Array} ry  right y
 * @property {Float64Array} kU  curvature along up   (1/m)
 * @property {Float64Array} kR  curvature along right (1/m)
 * @property {Record<string, number>} marks
 * @property {{ name: string, kind: string, from: number, to: number }[]} zones
 */

/** Wrap (closed) or clamp (open) a distance onto the track. */
export function wrapS(track, s) {
  if (track.closed) {
    const w = s % track.length;
    return w < 0 ? w + track.length : w;
  }
  return clamp(s, 0, track.length);
}

/** Sample index pair and blend weight for distance `s`. */
export function locate(track, s) {
  const f = wrapS(track, s) / track.ds;
  let i = Math.floor(f);
  let w = f - i;
  if (track.closed) {
    i %= track.n;
    return { i, j: (i + 1) % track.n, w };
  }
  if (i >= track.n - 1) {
    i = track.n - 2;
    w = 1;
  }
  return { i, j: i + 1, w };
}

/** Interpolate one per-sample scalar table at distance `s`. */
export function scalarAt(track, table, s) {
  const { i, j, w } = locate(track, s);
  return table[i] + (table[j] - table[i]) * w;
}

/**
 * Full frame at distance `s`: position, tangent, rider-up, rider-right, curvature.
 * @returns {{ p: number[], t: number[], u: number[], r: number[], k: number[] }}
 */
export function frameAt(track, s) {
  const { i, j, w } = locate(track, s);
  const mix = (arr) => [
    arr[i * 3] + (arr[j * 3] - arr[i * 3]) * w,
    arr[i * 3 + 1] + (arr[j * 3 + 1] - arr[i * 3 + 1]) * w,
    arr[i * 3 + 2] + (arr[j * 3 + 2] - arr[i * 3 + 2]) * w,
  ];
  const t = normalize(mix(track.t));
  let u = mix(track.u);
  u = normalize(sub(u, scale(t, dot(t, u))));
  return { p: mix(track.p), t, u, r: cross(t, u), k: mix(track.k) };
}

/** The zone containing distance `s`, or null. */
export function zoneAt(track, s) {
  const w = wrapS(track, s);
  for (const z of track.zones) {
    if (w >= z.from && w <= z.to) return z;
  }
  return null;
}

/** Height range and footprint of a track. */
export function trackBounds(track) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < track.n; i++) {
    for (let c = 0; c < 3; c++) {
      const v = track.p[i * 3 + c];
      if (v < min[c]) min[c] = v;
      if (v > max[c]) max[c] = v;
    }
  }
  return { min, max, center: [0, 1, 2].map((c) => (min[c] + max[c]) / 2), size: [0, 1, 2].map((c) => max[c] - min[c]) };
}
