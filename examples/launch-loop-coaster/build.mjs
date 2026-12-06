// Launch-and-loop coaster — storyboard and build. Run: node examples/launch-loop-coaster/build.mjs
import { buildStudio } from "../../src/studio/build.mjs";
import { CONTROLS, VARIANTS } from "./model.mjs";

const BASE = [
  "base",
  "supports",
  "station",
  "track_station",
  "track_launch",
  "track_loop",
  "track_turn",
  "track_return",
  "track_brakes",
  "track_home",
  "motors",
  "brakes",
  "train",
];

export const page = {
  slug: "launch-loop-coaster",
  title: "Launch and Loop",
  about: "Magnets fling the train into a vertical loop",
  variants: VARIANTS,
  controls: CONTROLS,
  telemetry: [
    { id: "speedKmh", label: "Speed", format: (sim) => `${Math.round(sim.speedKmh)} km/h` },
    { id: "height", label: "Height", format: (sim) => `${sim.height.toFixed(1)} m` },
    { id: "gVert", label: "Felt", format: (sim) => `${sim.gVert.toFixed(1)} g` },
  ],
  steps: [
    {
      tab: "The ride",
      title: "No lift hill at all",
      narration:
        "This coaster has no lift hill. Magnets along a straight track fling the train from a rolling start to {reachedKmh} kilometres an hour in {launchSeconds:1} seconds, straight into a vertical loop.",
      accents: { motors: "cobalt" },
      reveal: [...BASE, "loop_top"],
      camera: { preset: "hero" },
      sim: { launchSpeed: 90, thrust: 1, phase: "ride" },
      callouts: [
        { target: "motors", label: "Magnetic launch track", place: "bottom" },
        { target: "loop_top", label: "Vertical loop, 22 m tall", place: "top" },
      ],
    },
    {
      tab: "Launch",
      title: "A magnetic wave pulls the train",
      narration:
        "Under the train, electromagnets switch on one after another, so a magnetic wave runs down the track. Magnets bolted to the train are dragged along with it, pressing riders back in their seats with {thrustG:1} times their own weight.",
      focus: ["motors", "track_launch", "thrust"],
      accents: { motors: "cobalt", track_launch: "cobalt" },
      reveal: [...BASE, "thrust"],
      camera: { preset: "launch" },
      sim: { launchSpeed: 90, thrust: 1, phase: "launch" },
      callouts: [
        { target: "motors", label: "Linear motor stators", place: "bottom" },
        { target: "thrust", label: "{thrustG:1} g push from the motors", place: "top" },
      ],
    },
    {
      tab: "Into the loop",
      title: "Speed becomes height",
      narration:
        "The loop trades that speed for height, less a little lost to friction and air. Near the bottom, the curve presses riders down with about {loopMaxG:1} g. By the top, twenty-two metres higher, the train has slowed to {loopTopKmh} kilometres an hour.",
      focus: ["track_loop", "train", "gforce"],
      accents: { track_loop: "gold", train: "orange" },
      reveal: [...BASE, "gforce"],
      camera: { preset: "loop" },
      sim: { launchSpeed: 90, thrust: 1, phase: "loop" },
      callouts: [
        { target: "track_loop", label: "22 m loop", place: "right" },
        { target: "gforce", label: "Force from the seat" },
      ],
    },
    {
      tab: "Upside down",
      title: "Why nobody falls out",
      narration:
        "Upside down, nobody falls out. While the train is fast enough, the track has to push it round the curve, and that push presses riders into their seats: {loopTopG:1} g here. Launch too slowly and it falls below zero, and the harnesses hold the riders instead.",
      focus: ["train", "gforce"],
      accents: { train: "orange" },
      reveal: [...BASE, "gforce"],
      camera: { preset: "looptop" },
      sim: { launchSpeed: 90, thrust: 1, phase: "looptop" },
      callouts: [{ target: "gforce", label: "Seat force at the top: {loopTopG:1} g", place: "left" }],
    },
    {
      tab: "Teardrop",
      title: "Why the loop is not a circle",
      narration:
        "The shape is the trick. A teardrop is wide at the bottom, where the train is fast, and tight at the top, where it is slow. The wide bottom keeps the force down: a circle of the same height would press riders with {circleMaxG:1} g there, against {teardropMaxG:1} in the teardrop. That is why real loops are not circles. Switch presets to see it.",
      focus: ["track_loop", "gcomb"],
      accents: { track_loop: "gold" },
      reveal: [...BASE, "gcomb"],
      camera: { preset: "loop" },
      sim: { launchSpeed: 90, thrust: 1, phase: "loop" },
      callouts: [{ target: "gcomb", label: "Comb height = felt g", place: "left" }],
    },
    {
      tab: "Brakes",
      title: "Magnets slow it too",
      narration:
        "Braking uses magnets as well. Metal fins and permanent magnets slide past each other without touching, and the faster they pass, the harder they drag. The train arrives at {brakeEntryKmh} kilometres an hour and leaves at about twenty. Drive tyres then roll it into the station.",
      focus: ["brakes", "track_brakes", "drag"],
      accents: { brakes: "cobalt", track_brakes: "cobalt" },
      reveal: [...BASE, "drag"],
      camera: { preset: "brakes" },
      sim: { launchSpeed: 90, thrust: 1, phase: "brake" },
      callouts: [
        { target: "brakes", label: "Eddy-current brake fins", place: "bottom" },
        { target: "drag", label: "Drag shrinks as the train slows", place: "top" },
      ],
    },
    {
      tab: "Tune it",
      title: "Find the edge",
      narration:
        "How slow can the launch be? Lower the launch speed and watch the force at the top of the loop shrink. Find a speed where the seats are barely pressing on the riders.",
      focus: ["track_loop", "motors", "gcomb"],
      accents: { track_loop: "gold", motors: "cobalt" },
      reveal: [...BASE, "loop_top", "gforce", "gcomb"],
      camera: { preset: "tune" },
      sim: { launchSpeed: 90, thrust: 1, phase: "ride" },
      callouts: [{ target: "loop_top", label: "Top of loop: {loopTopG:1} g", place: "top" }],
      tryOut: {
        prompt: "Open Tune and lower the launch speed until the seat force at the top of the loop is almost gone: between 0 and 0.5 g.",
        check: (sim) => sim.launchSpeedKmh < 90 && sim.loopTopG >= 0 && sim.loopTopG <= 0.5,
        successText:
          "Close to the edge: {loopTopG:1} g at the top. A little slower and that reaches zero. Below zero, riders hang in their harnesses, and a real ride would never dispatch that slow. Real rides keep a margin above the edge, so a headwind or a cold day never leaves the train short.",
      },
    },
  ],
};

if (import.meta.url === `file://${process.argv[1]}`) {
  await buildStudio({ dir: import.meta.dirname, ...page });
}
