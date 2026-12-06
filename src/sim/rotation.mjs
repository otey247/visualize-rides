// Spinning rides: chair swings, rotors, observation wheels, carousels.
// All closed-form or a one-line root find — steady circular motion has no history to integrate.

import { G0, clamp } from "./vec.mjs";

export const rpmToRad = (rpm) => (rpm * 2 * Math.PI) / 60;
export const radToRpm = (omega) => (omega * 60) / (2 * Math.PI);

/**
 * Chair swing (conical pendulum hung from a rotating crown).
 * The chain swings out to the angle θ where the chair's circular motion is exactly provided by the
 * horizontal part of the chain tension:
 *
 *   tan θ = ω²·(R + L·sin θ) / g
 *
 * R = radius of the hanging point, L = chain length. Mass cancels: an empty chair and a full one fly at
 * the same angle. Riders feel 1 / cos θ along the chain.
 *
 * @param {{ omega: number, pivotRadius: number, chainLength: number }} o   omega in rad/s
 * @returns {{ theta: number, radius: number, speed: number, gFelt: number, heightGain: number }}
 */
export function chairSwing({ omega, pivotRadius, chainLength }) {
  const a = (omega * omega) / G0;
  const f = (th) => Math.tan(th) - a * (pivotRadius + chainLength * Math.sin(th));
  let lo = 0;
  let hi = Math.PI / 2 - 1e-9;
  if (a <= 0 || f(lo) >= 0) {
    return { theta: 0, radius: pivotRadius, speed: Math.abs(omega) * pivotRadius, gFelt: 1, heightGain: 0 };
  }
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) > 0) hi = mid;
    else lo = mid;
  }
  const theta = (lo + hi) / 2;
  const radius = pivotRadius + chainLength * Math.sin(theta);
  return {
    theta,
    radius,
    speed: Math.abs(omega) * radius,
    gFelt: 1 / Math.cos(theta),
    heightGain: chainLength * (1 - Math.cos(theta)),
  };
}

/**
 * Rotor / Gravitron: riders pinned to a spinning wall. The wall pushes inward with ω²·r; friction on
 * that push must carry the rider's weight, so the floor can drop only when ω²·r·μ ≥ g.
 * @returns {{ wallG: number, minOmega: number, holds: boolean, margin: number }}
 */
export function rotorWall({ omega, radius, mu }) {
  const wallG = (omega * omega * radius) / G0;
  const minOmega = Math.sqrt(G0 / (mu * radius));
  return { wallG, minOmega, holds: wallG * mu >= 1, margin: wallG * mu };
}

/**
 * Seat on a vertical wheel (observation wheel, Ferris wheel) at angle `phi` measured from the bottom.
 * The cabin hangs level, so riders feel 1 g plus the small centripetal term: heavier at the bottom,
 * lighter at the top.
 * @returns {{ gVert: number, gHoriz: number, height: number, speed: number }}
 */
export function wheelSeat({ omega, radius, phi }) {
  const c = (omega * omega * radius) / G0;
  return {
    gVert: 1 + c * Math.cos(phi),
    gHoriz: c * Math.sin(phi),
    height: radius * (1 - Math.cos(phi)),
    speed: Math.abs(omega) * radius,
  };
}

/** Riders per hour for a ride that sends `ridersPerCycle` every `cycleSeconds`. */
export function hourlyCapacity(ridersPerCycle, cycleSeconds) {
  return cycleSeconds > 0 ? (ridersPerCycle * 3600) / cycleSeconds : 0;
}

/**
 * Smooth spin-up / hold / spin-down envelope in [0, 1] for a ride cycle.
 * @param {number} t  seconds into the cycle
 */
export function cycleEnvelope(t, { rampUp = 8, hold = 20, rampDown = 8 } = {}) {
  const ease = (x) => {
    const u = clamp(x, 0, 1);
    return u * u * (3 - 2 * u);
  };
  if (t <= 0) return 0;
  if (t < rampUp) return ease(t / rampUp);
  if (t < rampUp + hold) return 1;
  if (t < rampUp + hold + rampDown) return 1 - ease((t - rampUp - hold) / rampDown);
  return 0;
}
