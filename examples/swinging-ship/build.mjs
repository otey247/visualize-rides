// Swinging ship — storyboard and build. Run: node examples/swinging-ship/build.mjs
import { buildStudio } from "../../src/studio/build.mjs";
import { CONTROLS, DEFAULTS, VARIANTS } from "./model.mjs";

const BASE = ["base", "frame", "axle", "platform", "drive", "tyre", "arms", "hull", "keel", "seats", "riders", "row_mid", "row_end"];

// Every step starts from the default sliders; `row` belongs to the presets and is never set here.
const at = (phase) => ({ swing: DEFAULTS.swing, arm: DEFAULTS.arm, phase });

export const page = {
  slug: "swinging-ship",
  title: "How a Swinging Ship Works",
  about: "A giant pendulum, pumped up by one small tyre",
  variants: VARIANTS,
  controls: CONTROLS,
  telemetry: [
    { id: "speedKmh", label: "Speed", format: (sim) => `${Math.round(sim.speedKmh)} km/h` },
    { id: "seatG", label: "Seat load", format: (sim) => `${(Math.round(sim.seatG * 10) / 10 + 0).toFixed(1)} g` },
    { id: "period", label: "Period", format: (sim) => `${sim.period.toFixed(1)} s` },
  ],
  steps: [
    {
      tab: "The ride",
      title: "A boat on a pendulum",
      narration:
        "A swinging ship is one big pendulum. The boat hangs on steel arms from a single axle, and a spinning tyre under the keel nudges it a little higher on every pass, until it swings {swing} degrees each way.",
      reveal: BASE,
      camera: { preset: "hero" },
      sim: at("cycle"),
      callouts: [
        { target: "axle", label: "Pivot axle", place: "right" },
        { target: "tyre", label: "Drive tyre", place: "left" },
      ],
    },
    {
      tab: "Pendulum",
      title: "The arms set the beat",
      narration:
        "Like any pendulum, the ship keeps its own time. With {arm:1} metre arms, one swing there and back takes about {period:1} seconds. A full boat and an empty one keep almost exactly the same beat, and a swing half as wide is only a little quicker.",
      focus: ["arms", "axle", "arc"],
      accents: { arms: "gold", axle: "gold" },
      reveal: [...BASE, "arc"],
      camera: { preset: "pivot" },
      sim: at("swing"),
      callouts: [
        { target: "arms", label: "Arm length: {arm:1} m", place: "right" },
        { target: "arc", label: "There and back: {period:1} s", place: "bottom" },
      ],
    },
    {
      tab: "Drive tyre",
      title: "Small pushes, in step",
      narration:
        "On a ride like this, a motor spins a rubber tyre against the keel. Its push is small, about a twentieth of the ship's weight, but it always pushes the way the boat is already moving. Like pushing a child on a swing, every pass adds a little height. About {pumpSwings} swings later the ship is at full height.",
      focus: ["tyre", "keel", "push"],
      accents: { tyre: "orange", keel: "gold" },
      reveal: [...BASE, "push"],
      camera: { preset: "tyre" },
      sim: at("pump"),
      callouts: [
        { target: "tyre", label: "Tyre push: up to 5% of ship weight", place: "right" },
        { target: "push", label: "Always with the motion", place: "top" },
      ],
    },
    {
      tab: "Bottom",
      title: "Heaviest at the bottom",
      narration:
        "All that height turns into speed. Through the bottom the boat moves at about {topSpeedKmh} kilometres an hour, and the seat has to swing every rider back upward. For a moment it presses on them with {rowBottomG:1} times their normal weight.",
      focus: ["gforce", "rider", "gscale", "arc"],
      reveal: [...BASE, "arc", "gforce", "rider", "gscale"],
      camera: { preset: "low" },
      sim: at("swing"),
      callouts: [
        { target: "arc", label: "Bottom: {topSpeedKmh} km/h, {rowBottomG:1} g", place: "bottom" },
        { target: "gscale", label: "This much arrow = 1 g", place: "left" },
      ],
    },
    {
      tab: "Top",
      title: "Lightest at the top",
      narration:
        "At each end the ship stops for an instant, and the seat carries only part of each rider's weight: {midTopG:2} of it in the middle row, {endTopG:2} in the end row, which sits further round the hull and climbs {endExtraRise:1} metres higher. The rest of their weight goes missing because boat and riders are falling back along the arc together.",
      focus: ["row_mid", "row_end", "gforce", "gforce_alt", "rider", "apex_mid", "apex_end", "plumb"],
      accents: { row_mid: "cobalt", row_end: "teal" },
      reveal: [...BASE, "arc", "gforce", "gforce_alt", "rider", "apex_mid", "apex_end", "plumb"],
      camera: { preset: "endrow" },
      sim: at("swing"),
      callouts: [
        { target: "apex_mid", label: "Middle row seat: {midTopG:2} g", place: "bottom" },
        { target: "apex_end", label: "End row seat: {endTopG:2} g", place: "right" },
      ],
    },
    {
      tab: "Braking",
      title: "The same tyre stops it",
      narration:
        "To end the ride, a ship like this one runs the same tyre backwards. Now it pushes against the keel on every pass and takes a little energy out each time. About {brakeSwings} swings later the boat hangs still beside the platform.",
      focus: ["tyre", "push", "arc"],
      accents: { tyre: "ember" },
      reveal: [...BASE, "push", "arc"],
      camera: { preset: "low" },
      sim: at("brake"),
      callouts: [
        { target: "tyre", label: "Same tyre, now a brake", place: "left" },
        { target: "push", label: "Against the motion", place: "top" },
      ],
    },
    {
      tab: "Tune it",
      title: "Take the weight off the end row",
      narration:
        "Now you run the ride. How hard the seat presses at the top depends only on how far round from straight down that seat gets. Raise the swing until the end row reaches ninety degrees, where its seats carry nothing at all.",
      focus: ["row_end", "gforce", "gforce_alt", "rider", "apex_end", "plumb", "arc"],
      accents: { row_end: "teal" },
      reveal: [...BASE, "arc", "gforce", "gforce_alt", "rider", "apex_end", "plumb"],
      camera: { preset: "tune" },
      sim: at("swing"),
      callouts: [{ target: "apex_end", label: "End row: {endTopDeg}° round, seat {endTopG:2} g", place: "top" }],
      tryOut: {
        prompt: "Open Tune and raise the swing angle until the end row's seat load at the top reaches zero.",
        check: (sim) => sim.endTopG <= 0.01,
        successText:
          "Seat load gone: {endTopG:2} g. The end row now swings {endTopDeg} degrees round from straight down, so none of its riders' weight presses into the seat. Past ninety degrees the lap bars hold them in. In all they feel just {endTopTotalG:2} g, because boat and riders are falling back along the arc together.",
      },
    },
  ],
};

if (import.meta.url === `file://${process.argv[1]}`) {
  await buildStudio({ dir: import.meta.dirname, ...page });
}
