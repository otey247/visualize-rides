// Wave swinger — storyboard and build. Run: node examples/wave-swinger/build.mjs
import { buildStudio } from "../../src/studio/build.mjs";
import { CONTROLS, DEFAULTS, VARIANTS } from "./model.mjs";

// The whole ride: the fleet of chairs plus the tracked chair and the rider in it.
const BASE = ["base", "tower", "crown", "chains", "seats", "riders", "chair", "rider"];
// The freeze-frame steps isolate the tracked chair: the other nineteen are hidden.
const ONE = ["base", "tower", "crown", "chair", "rider"];
// Every step starts from the same hardware; only the stretch of the ride cycle it loops changes.
const at = (phase) => ({ rpm: DEFAULTS.rpm, chainLength: DEFAULTS.chainLength, phase });

export const page = {
  slug: "wave-swinger",
  title: "How a Wave Swinger Works",
  about: "Every chair is a pendulum flying in a circle",
  variants: VARIANTS,
  controls: CONTROLS,
  telemetry: [
    { id: "rpm", label: "Spin", format: (sim) => `${sim.rpm.toFixed(1)} rpm` },
    { id: "chairAngleDeg", label: "Angle", format: (sim) => `${sim.chairAngleDeg.toFixed(0)}°` },
    { id: "gFelt", label: "Felt", format: (sim) => `${sim.gFelt.toFixed(2)} g` },
    { id: "tension", label: "Chain pull", format: (sim) => `${Math.round(sim.tension)} N` },
  ],
  steps: [
    {
      tab: "The ride",
      title: "A pendulum that flies in a circle",
      narration:
        "A wave swinger hangs every rider on chains from a spinning crown. Real ones also tilt the crown to make the wave; this model keeps it level to show the swing itself. Nothing pushes the chairs outward. Each one is a pendulum that swings out until its chain can pull it around the circle.",
      reveal: BASE,
      camera: { preset: "hero" },
      sim: at("cycle"),
      callouts: [
        { target: "crown", label: "Rotating crown", place: "top" },
        { target: "chains", label: "{chairs} chairs on {chainLength:1} m chains", place: "left" },
      ],
    },
    {
      tab: "At rest",
      title: "Standing still, the chains hang straight",
      narration:
        "Before the ride starts, every chain hangs straight down. The chain pulls up on the rider exactly as hard as gravity pulls down: {weight} newtons for a rider of {riderMass} kilograms. Nothing pulls sideways, so nothing moves.",
      focus: ["rider", "pull", "weight"],
      reveal: [...BASE, "pull", "weight"],
      camera: { preset: "crown" },
      sim: at("rest"),
      callouts: [
        { target: "pull", label: "Chain pulls straight up", place: "right" },
        { target: "weight", label: "Gravity pulls straight down", place: "right" },
      ],
    },
    {
      tab: "Spin-up",
      title: "Speed swings the chairs outward",
      narration:
        "As the crown speeds up, each chair has to be pulled into a circle, and only a tilted chain can pull inward. So the chairs swing out. That widens the circle, which needs still more pull, so the angle climbs faster and faster: {halfSpeedAngleDeg:1} degrees at {halfSpeedRpm:1} turns a minute, {flightAngleDeg} degrees at {targetRpm:1}.",
      focus: ["chains", "orbit"],
      accents: { chains: "orange" },
      reveal: [...BASE, "orbit"],
      camera: { preset: "top" },
      sim: at("spinup"),
      callouts: [
        { target: "orbit", label: "Circle grows from {rimRadius} m to {flightRadius:1} m", place: "left" },
        { target: "chains", label: "Chains tilt out to {flightAngleDeg}°", place: "bottom" },
      ],
    },
    {
      tab: "Three forces",
      title: "Freeze one chair: the chain does two jobs",
      narration:
        "Freeze one chair in full flight. Only two things act on the rider: gravity, straight down, and the chain, pulling up along its length. The upward part of that pull cancels the weight. The sideways part is left over, and it points at the mast. That is the force that bends the path into a circle.",
      focus: ["rider", "pull", "weight", "inward", "lift", "angle"],
      reveal: [...ONE, "pull", "weight", "inward", "lift", "angle"],
      camera: { preset: "chair" },
      sim: at("freeze"),
      callouts: [
        { target: "pull", label: "Chain pull, along the chain", place: "right" },
        { target: "inward", label: "Left over: straight inward", place: "left" },
      ],
    },
    {
      tab: "Mass cancels",
      title: "Adult, child or empty, the angle is the same",
      narration:
        "Look around the ride. Adults, children and empty chairs all fly at the same {flightAngleDeg} degrees. A heavier rider needs more inward force, but pulls the chain tighter by the same factor, so, air drag aside, mass cancels. Switch the rider: only the chain pull changes, in step with mass. For this rider of {riderMass} kilograms it is {flightTension} newtons.",
      focus: ["riders", "rider", "orbit", "pull", "weight", "inward", "lift"],
      accents: { riders: "gold" },
      reveal: [...BASE, "orbit", "pull", "weight", "inward", "lift"],
      camera: { preset: "fleet" },
      sim: at("flight"),
      callouts: [
        { target: "riders", label: "Adult, child or empty: same angle", place: "left" },
        { target: "orbit", label: "One circle for every rider", place: "bottom" },
      ],
    },
    {
      tab: "What you feel",
      title: "Heavier in the seat, not pushed sideways",
      narration:
        "The chain's pull reaches the rider through the seat, and the chair tilts with the chain, so that push runs straight up the spine. It never feels like being flung outward. It feels like sitting heavier, and the steeper the chairs fly, the heavier: about {flightG:1} g at {flightAngleDeg} degrees.",
      focus: ["rider", "pull", "weight"],
      reveal: [...ONE, "pull", "weight", "angle"],
      camera: { preset: "chair" },
      sim: at("freeze"),
      callouts: [
        { target: "pull", label: "Seat force: {flightG:1} g, up the spine", place: "right" },
        { target: "weight", label: "Your own weight: 1 g", place: "right" },
      ],
    },
    {
      tab: "Tune it",
      title: "Run the ride yourself",
      narration:
        "Now you run the ride. Spin faster and the chairs fly higher and wider. Longer chains reach further out, so they fly steeper at the same speed. Find the speed where the chairs fly at forty-five degrees.",
      reveal: [...BASE, "orbit", "angle"],
      camera: { preset: "tune" },
      sim: at("flight"),
      callouts: [{ target: "orbit", label: "Flight circle", place: "bottom" }],
      tryOut: {
        prompt: "Open Tune and raise the rotation speed until the chairs fly at 45° or more.",
        check: (sim) => sim.flightAngleDeg >= 45,
        successText:
          "At 45° the chain's inward pull equals the rider's whole weight, and the seat pushes with 1.4 g. Past that, both keep climbing: these chairs now fly at {flightAngleDeg}° and {flightG:1} g.",
      },
    },
  ],
};

if (import.meta.url === `file://${process.argv[1]}`) {
  await buildStudio({ dir: import.meta.dirname, ...page });
}
