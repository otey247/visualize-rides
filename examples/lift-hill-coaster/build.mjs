// Lift-hill coaster — storyboard and build. Run: node examples/lift-hill-coaster/build.mjs
import { buildStudio } from "../../src/studio/build.mjs";
import { CONTROLS, DEFAULTS, VARIANTS } from "./model.mjs";

const BASE = [
  "base",
  "supports",
  "station",
  "track_station",
  "track_lift",
  "track_drop",
  "track_hill",
  "track_turn",
  "track_return",
  "track_brakes",
  "track_home",
  "chain",
  "brakes",
  "train",
  "dogs",
  "hook",
];

export const page = {
  slug: "lift-hill-coaster",
  title: "How a Roller Coaster Works",
  about: "One chain lift, then gravity does everything",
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
      title: "A train with no engine",
      narration:
        "A classic roller coaster train has no engine. A chain hauls it up the first hill, and from the top, gravity alone carries it around the whole ride.",
      reveal: BASE,
      camera: { preset: "hero" },
      sim: { liftHeight: DEFAULTS.liftHeight, phase: "ride" },
    },
    {
      tab: "Chain lift",
      title: "The chain pays for the whole ride",
      narration:
        "On the lift, a moving chain catches a hook under the front car and drags the train up at a steady four metres a second. Every metre it climbs is energy stored for later. Dogs under each car click over a rack beside the chain, so if the chain stopped, the train could not roll back.",
      focus: ["chain", "track_lift", "hook", "dogs"],
      accents: { chain: "orange", track_lift: "gold", hook: "orange", dogs: "orange" },
      reveal: BASE,
      camera: { preset: "lift" },
      sim: { liftHeight: DEFAULTS.liftHeight, phase: "lift" },
      callouts: [
        { target: "chain", label: "Lift chain · 4 m/s", place: "left" },
        { target: "dogs", label: "Anti-rollback dogs on the rack", place: "left" },
      ],
    },
    {
      tab: "First drop",
      title: "Height turns into speed",
      narration:
        "Over the crest the chain lets go. The train falls {dropHeight} metres and trades that height for speed, reaching about {topSpeedKmh} kilometres an hour in the pull-out at the bottom, where the curve presses riders down at {pullOutG:1} g.",
      focus: ["track_drop", "train", "gforce"],
      accents: { track_drop: "gold", train: "orange" },
      reveal: [...BASE, "gforce"],
      camera: { preset: "drop" },
      sim: { liftHeight: DEFAULTS.liftHeight, phase: "drop" },
      callouts: [
        { target: "track_drop", label: "{dropHeight} m drop → {topSpeedKmh} km/h", place: "right" },
        { target: "gforce", label: "Felt force on riders" },
      ],
    },
    {
      tab: "Airtime",
      title: "Light in the seat",
      narration:
        "The next hill does the opposite of the pull-out. Its crest curves away beneath the train, so the seat presses less and less: at the lightest moment riders feel only {hillMinG:1} g. At zero they would be weightless, held in only by their lap bars. That lift out of the seat is called airtime.",
      focus: ["track_hill", "gcomb", "gforce"],
      accents: { track_hill: "teal" },
      reveal: [...BASE, "gforce", "gcomb"],
      camera: { preset: "hill" },
      sim: { liftHeight: DEFAULTS.liftHeight, phase: "hill" },
      callouts: [
        { target: "gcomb", label: "Comb height = felt g", place: "top" },
        { target: "track_hill", label: "Lightest moment: {hillMinG:1} g", place: "bottom" },
      ],
    },
    {
      tab: "Banked turn",
      title: "Tilting the track under the force",
      narration:
        "In the turnaround the track banks fifty-eight degrees, the right tilt for fifty-nine kilometres an hour: at that speed the whole load goes straight down through the seat. This train takes the turn at {turnSpeedKmh} kilometres an hour, which loads riders with {turnG:1} g and leaves {turnSideG:1} g pushing them sideways.",
      focus: ["track_turn", "train", "gforce", "bank"],
      accents: { track_turn: "cobalt", train: "orange" },
      reveal: [...BASE, "gforce", "bank"],
      camera: { preset: "turn" },
      sim: { liftHeight: DEFAULTS.liftHeight, phase: "turn" },
      callouts: [
        { target: "bank", label: "58° bank", place: "left" },
        { target: "gforce", label: "{turnG:1} g down, {turnSideG:1} g sideways" },
      ],
    },
    {
      tab: "Brakes",
      title: "Stopping with magnets",
      narration:
        "The brakes work without touching anything. A metal fin under each car passes between rows of permanent magnets, which stir up electric currents in the fin and drag the train down smoothly, with no power and almost no wear. Drive tyres then roll it home.",
      focus: ["brakes", "track_brakes", "fins"],
      accents: { brakes: "cobalt", track_brakes: "cobalt", fins: "ember" },
      reveal: [...BASE, "fins"],
      camera: { preset: "brakes" },
      sim: { liftHeight: DEFAULTS.liftHeight, phase: "brake" },
      callouts: [
        { target: "fins", label: "Metal fin under each car", place: "top" },
        { target: "brakes", label: "Magnets: faster in, harder drag", place: "bottom" },
      ],
    },
    {
      tab: "Tune it",
      title: "Design the airtime",
      narration:
        "Now you are the designer. A taller lift means more speed everywhere after the first drop. Raise it until riders go weightless over the airtime hill, held in only by their lap bars.",
      focus: ["track_hill", "track_lift", "gcomb"],
      accents: { track_hill: "teal", track_lift: "gold" },
      reveal: [...BASE, "gforce", "gcomb"],
      camera: { preset: "tune" },
      sim: { liftHeight: DEFAULTS.liftHeight, phase: "ride" },
      callouts: [{ target: "gcomb", label: "Airtime hill: {hillMinG:2} g" }],
      tryOut: {
        prompt: "Open Tune and raise the lift until the airtime hill gives true airtime: 0 g or less.",
        check: (sim) => sim.hillMinG <= 0,
        successText: "Airtime: {hillMinG:2} g at the lightest moment. The extra height became extra speed, and over the same hill the seats now carry nothing: riders rise against their lap bars.",
      },
    },
  ],
};

if (import.meta.url === `file://${process.argv[1]}`) {
  await buildStudio({ dir: import.meta.dirname, ...page });
}
