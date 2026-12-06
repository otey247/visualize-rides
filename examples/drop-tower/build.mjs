// Drop tower — storyboard and build. Run: node examples/drop-tower/build.mjs
import { buildStudio } from "../../src/studio/build.mjs";
import { CONTROLS, DEFAULTS, VARIANTS } from "./model.mjs";

const BASE = ["base", "station", "tower", "crown", "fins", "buffers", "gondola", "magnets", "catchcar", "latch", "cables"];

// The tower every story step starts from. `riders` belongs to the presets, so it is never set here.
const TOWER = { releaseHeight: DEFAULTS.releaseHeight, brakeHeight: DEFAULTS.brakeHeight };

export const page = {
  slug: "drop-tower",
  title: "How a Drop Tower Works",
  about: "Let go at the top, caught by magnets at the bottom",
  variants: VARIANTS,
  controls: CONTROLS,
  telemetry: [
    { id: "speedKmh", label: "Speed", format: (sim) => `${Math.round(sim.speedKmh)} km/h` },
    { id: "gFelt", label: "Felt", format: (sim) => `${sim.gFelt.toFixed(1)} g` },
    { id: "freeFallSeconds", label: "Fall", format: (sim) => `${sim.freeFallSeconds.toFixed(2)} s` },
    { id: "peakG", label: "Peak", format: (sim) => `${sim.peakG.toFixed(1)} g` },
  ],
  steps: [
    {
      tab: "The ride",
      title: "Up slowly, down with nothing holding you",
      narration:
        "A drop tower hauls a ring of seats {releaseHeight} metres up, then simply lets go. For {freeFallSeconds:1} seconds nothing holds the riders up at all. Then magnets under the gondola sweep past metal fins on the tower and slow the fall without touching anything, and buffers finish the stop.",
      reveal: BASE,
      camera: { preset: "hero" },
      sim: { ...TOWER, phase: "ride" },
    },
    {
      tab: "The lift",
      title: "A catch car carries the gondola up",
      narration:
        "The gondola has no motor of its own. A catch car hooks onto its top, and a winch winds both of them up the tower on steel cables at five metres a second. Every metre they climb is energy stored for the fall.",
      focus: ["catchcar", "cables"],
      accents: { catchcar: "orange", cables: "orange" },
      reveal: BASE,
      camera: { preset: "chase" },
      sim: { ...TOWER, phase: "lift" },
      callouts: [
        { target: "cables", label: "Hoist cables · 5 m/s", place: "left" },
        { target: "catchcar", label: "Catch car", place: "left" },
      ],
    },
    {
      tab: "Release",
      title: "Hanging from the catch car",
      narration:
        "At the top the winch stops, and for two and a half seconds the gondola hangs from the latch hooks under the catch car, its riders locked into their seats by shoulder restraints. When the hooks swing open, nothing holds the gondola up any more. Gravity is the only force left.",
      focus: ["latch"],
      accents: { latch: "gold" },
      reveal: BASE,
      camera: { preset: "top" },
      sim: { ...TOWER, phase: "release" },
      callouts: [{ target: "latch", label: "Latch hooks hold the gondola", place: "left" }],
    },
    {
      tab: "Free fall",
      title: "Zero g: falling together",
      narration:
        "Riders and seats now fall at exactly the same rate, so the seats stop pushing on them. That is zero g, and the felt-force arrow shrinks to nothing. After {fallHeight} metres of free fall the gondola reaches the fins at {entrySpeedKmh} kilometres an hour.",
      focus: ["gondola", "float", "gforce"],
      accents: { gondola: "teal" },
      reveal: [...BASE, "gforce", "float"],
      camera: { preset: "chase", zoom: 4.4 },
      sim: { ...TOWER, phase: "fall" },
      callouts: [
        { target: "float", label: "0 g: seat and rider fall together", place: "left" },
        { target: "gforce", label: "Felt force on a rider", place: "right" },
      ],
    },
    {
      tab: "Magnetic brakes",
      title: "Speed itself makes the braking force",
      narration:
        "Magnets under the gondola straddle metal fins on the tower. Sweeping past stirs up electric currents in the fins, and those currents drag back on the magnets, turning the fall into heat. The faster the gondola, the harder the drag: about {peakG:1} g on arrival, fading as it slows. Real towers thin out the first fins to soften that arrival.",
      focus: ["fins", "magnets", "field", "gforce"],
      accents: { fins: "ember", magnets: "cobalt" },
      reveal: [...BASE, "gforce", "field"],
      camera: { preset: "brakes" },
      sim: { ...TOWER, phase: "brake" },
      callouts: [{ target: "fins", label: "Metal fins: drag fades with speed", place: "left" }],
    },
    {
      tab: "Fail-safe",
      title: "No power, no contact, and never a full stop",
      narration:
        "The brake itself cannot switch off: permanent magnets and plain metal fins work in a power cut. But a force that fades with speed can never finish the job. On this simplified tower it only balances gravity at about {terminalSpeedKmh} kilometres an hour, so buffers take the last few metres. Real towers arrive much slower, but need a final stop too.",
      focus: ["magnets", "buffers", "field", "gforce"],
      accents: { magnets: "cobalt", buffers: "teal" },
      reveal: [...BASE, "gforce", "field"],
      camera: { preset: "catch" },
      sim: { ...TOWER, phase: "catch" },
      callouts: [
        { target: "buffers", label: "Buffers: the last {bufferStroke:1} m", place: "right" },
        { target: "magnets", label: "Permanent magnets need no power", place: "left" },
      ],
    },
    {
      tab: "Tune it",
      title: "Buy more weightlessness",
      narration:
        "Now you are the designer. A taller tower means a longer fall, but also a faster arrival at the fins. Raise the release height until the riders float for three full seconds, and watch what that does to the braking force.",
      focus: ["crown", "fins", "gforce", "float", "field"],
      accents: { crown: "gold", fins: "cobalt" },
      reveal: [...BASE, "gforce", "float", "field"],
      camera: { preset: "tune" },
      sim: { ...TOWER, phase: "drop" },
      callouts: [
        { target: "crown", label: "Release height: {releaseHeight} m", place: "right" },
        { target: "fins", label: "Brake zone: {brakeHeight} m", place: "left" },
      ],
      tryOut: {
        prompt: "Open Tune and raise the release height until the free fall lasts three full seconds.",
        check: (sim) => sim.freeFallSeconds >= 3,
        successText:
          "Three seconds of free fall takes about forty-four metres of clear drop, because fall time grows only with the square root of height. The price is a faster arrival: the same magnets now brake at {peakG:1} g.",
      },
    },
  ],
};

if (import.meta.url === `file://${process.argv[1]}`) {
  await buildStudio({ dir: import.meta.dirname, ...page });
}
