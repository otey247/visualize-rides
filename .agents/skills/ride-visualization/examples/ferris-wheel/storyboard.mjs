// Ferris wheel: storyboard. In a real page these steps are `page.steps` in build.mjs, next to
// buildStudio(). They are kept apart here because this example has no scene: the model and the
// storyboard are enough to show how the captions are tied to the numbers, and to test it.
//
// The part ids in `focus`, `reveal` and `callouts` are the ones the scene would register. PLAN.md
// lists them.
import { CONTROLS, DEFAULTS, VARIANTS, challengeSolved } from "./model.mjs";

const BASE = ["base", "frame", "rim", "spokes", "cabins", "cabin"];
// Every step starts from the same wheel; only the stretch of the turn it loops changes.
const at = (phase) => ({ rpm: DEFAULTS.rpm, radius: DEFAULTS.radius, phase });

export const page = {
  slug: "ferris-wheel",
  title: "How a Ferris Wheel Works",
  about: "A circle so big and slow you barely feel it",
  variants: VARIANTS,
  controls: CONTROLS,
  telemetry: [
    { id: "cabinHeight", label: "Height", format: (sim) => `${sim.cabinHeight.toFixed(0)} m` },
    { id: "rimSpeedKmh", label: "Speed", format: (sim) => `${sim.rimSpeedKmh.toFixed(1)} km/h` },
    { id: "gVert", label: "Felt", format: (sim) => `${sim.gVert.toFixed(2)} g` },
    { id: "seatForce", label: "Seat force", format: (sim) => `${Math.round(sim.seatForce)} N` },
  ],
  steps: [
    {
      tab: "The ride",
      title: "A wheel of level cabins",
      narration:
        "A Ferris wheel carries its cabins round a circle {diameter} metres across, once every {turnSeconds} seconds. Riders move at {rimSpeedKmh:1} kilometres an hour the whole way round. From top to bottom, the push of the seat changes by {swingPct} percent of their weight.",
      reveal: BASE,
      camera: { preset: "hero" },
      sim: at("turn"),
      callouts: [
        { target: "rim", label: "Wheel: {diameter} m across", place: "top" },
        { target: "cabin", label: "{cabins} cabins, always level", place: "right" },
      ],
    },
    {
      tab: "Drive",
      title: "Tyres turn the rim",
      narration:
        "On a wheel like this one, nothing turns the axle. Rubber tyres at the base press on the rim and roll it round, the way a hand spins a bicycle wheel by its tyre. The rim moves at {rimSpeed:1} metres a second.",
      focus: ["drive", "rim"],
      accents: { drive: "orange" },
      reveal: [...BASE, "drive"],
      camera: { preset: "drive" },
      sim: at("bottom"),
      callouts: [{ target: "drive", label: "Drive tyres on the rim", place: "bottom" }],
    },
    {
      tab: "Level cabins",
      title: "Why the floor stays flat",
      narration:
        "Each cabin hangs from its own pivot on the rim, with its weight below the pivot. As the wheel turns, gravity keeps the cabin hanging straight down, so the floor stays level all the way round, even over the top.",
      focus: ["cabin", "pivot"],
      reveal: [...BASE, "pivot"],
      camera: { preset: "cabin" },
      sim: at("turn"),
      callouts: [{ target: "pivot", label: "Pivot above the cabin's weight", place: "top" }],
    },
    {
      tab: "Top",
      title: "Lighter at the top",
      narration:
        "Going round a circle takes a pull toward its centre. At the top the centre is below you, so part of gravity does that job and the seat pushes less: {topG:2} g, where sitting still is 1.",
      focus: ["cabin", "gforce"],
      reveal: [...BASE, "gforce"],
      camera: { preset: "top" },
      sim: at("top"),
      callouts: [{ target: "gforce", label: "Seat force at the top: {topG:2} g", place: "left" }],
    },
    {
      tab: "Bottom",
      title: "Heavier at the bottom",
      narration:
        "At the bottom the centre is above you, so the seat has to push harder than your weight to bend your path upward: {bottomG:2} g. From top to bottom the seat force changes by {swingPct} percent of your weight.",
      focus: ["cabin", "gforce"],
      reveal: [...BASE, "gforce"],
      camera: { preset: "bottom" },
      sim: at("bottom"),
      callouts: [{ target: "gforce", label: "Seat force at the bottom: {bottomG:2} g", place: "left" }],
    },
    {
      tab: "Why so slow",
      title: "The same rule as a thrill ride",
      narration:
        "The pull a circle needs is speed squared divided by radius. A big circle taken slowly needs almost none: at the speed this wheel really runs, the seat force changes by only {realSwingPct} percent from top to bottom. For riders to float at the top, it would have to turn {weightlessRpm:1} times a minute, {weightlessRatio:1} times its real speed.",
      focus: ["rim", "gcomb"],
      reveal: [...BASE, "gcomb"],
      camera: { preset: "hero" },
      sim: at("turn"),
      callouts: [{ target: "gcomb", label: "Comb height = felt g", place: "left" }],
    },
    {
      tab: "Tune it",
      title: "Make the top feel light",
      narration:
        "Now you run the wheel. Speed it up and watch the force at the top fall. Find the speed where riders at the top feel only half their weight.",
      focus: ["cabin", "gforce", "gcomb"],
      reveal: [...BASE, "gforce", "gcomb"],
      camera: { preset: "tune" },
      sim: at("turn"),
      callouts: [{ target: "gforce", label: "Top of the wheel: {topG:2} g", place: "top" }],
      tryOut: {
        prompt: "Open Tune and raise the rotation speed until riders at the top feel 0.5 g or less.",
        check: (sim) => challengeSolved(sim),
        successText:
          "At {rpm:1} turns a minute, riders at the top feel {topG:2} g; below zero they would lift off their seats. The rim is moving at {rimSpeedKmh} kilometres an hour, {speedRatio:1} times this wheel's real speed. Real wheels stay far from this edge: the view is the ride.",
      },
    },
  ],
};
