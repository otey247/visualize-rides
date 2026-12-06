// Ride-family router. Deterministic: the same prompt always lands in the same family.
//
//   import { routeRide } from "./router.mjs";
//   routeRide("how does a drop tower stop without touching anything?")
//   → { family: "tower", example: "drop-tower", confidence: "high", matched: ["drop tower"], … }
//
//   node src/studio/router.mjs "why are coaster loops teardrop shaped"
//
// A family decides three things: which part of the physics library the model uses, which engine
// primitives the scene is built from, and which shipped example is the closest starting point.
// Prompts that are not about a ride at all return `family: null` — this skill is not the tool.

export const FAMILIES = Object.freeze({
  coaster: Object.freeze({
    id: "coaster",
    name: "Gravity coaster",
    summary: "A train on a track, lifted once and then run by gravity: lift hills, drops, airtime hills, banked turns, brake runs.",
    example: "lift-hill-coaster",
    sim: ["TrackBuilder", "simulateCoaster", "profileAlongTrack", "timeAtDistance", "stateAt"],
    primitives: ["trackRails", "trackSupports", "stationPlatform", "chainLift", "brakeFins", "coasterTrain", "gForceComb", "vectorArrow"],
    beats: ["whole circuit", "chain lift and anti-rollback", "height becomes speed", "airtime over a crest", "banking in a turn", "magnetic brakes"],
    controls: ["lift height", "rolling resistance", "train mass has no effect — say so"],
    challenge: "change one design number until a crest goes weightless, or until the train only just makes it home",
  }),
  launch: Object.freeze({
    id: "launch",
    name: "Launched coaster and inversions",
    summary: "A coaster that is accelerated on the flat by linear motors (or tyres, or a cable) and usually goes upside down.",
    example: "launch-loop-coaster",
    sim: ["TrackBuilder", "simulateCoaster", "profileAlongTrack", "timeAtDistance"],
    primitives: ["trackRails", "trackSupports", "launchStators", "brakeFins", "coasterTrain", "gForceComb", "vectorArrow"],
    beats: ["whole circuit", "linear motor launch", "entering the loop", "the top of the loop", "why the loop is a teardrop", "brakes"],
    controls: ["launch speed", "launch thrust", "loop shape as a preset"],
    challenge: "find the slowest launch that still keeps riders in their seats at the top",
  }),
  tower: Object.freeze({
    id: "tower",
    name: "Drop tower",
    summary: "A gondola hauled up a tower, released into free fall and stopped by permanent-magnet brakes. Also shot towers.",
    example: "drop-tower",
    sim: ["simulateDropTower", "towerAt", "freeFallSpeed", "freeFallTime", "terminalSpeed"],
    primitives: ["plinth", "towerShaft", "radialFins", "ringGondola", "mergedSolid", "vectorArrow", "glowRing"],
    beats: ["whole tower", "the lift and the latch", "free fall is zero g", "magnetic brakes", "why it can never fully stop on magnets", "the catch"],
    controls: ["release height", "brake length or strength"],
    challenge: "raise the drop until the brakes peak at a target g, or shorten the brake zone until it is too harsh",
  }),
  pendulum: Object.freeze({
    id: "pendulum",
    name: "Pendulum ride",
    summary: "A boat or gondola swinging from a pivot, pumped by drive tyres: swinging ships, giant pendulums, looping ships.",
    example: "swinging-ship",
    sim: ["simulatePendulum", "pendulumAt", "pendulumPeriod", "smallAnglePeriod", "bottomG"],
    primitives: ["plinth", "aFrameGeos", "arcBandGeo", "clayFrom", "driveTyre", "swingArc", "vectorArrow"],
    beats: ["whole ride", "a pendulum keeps its own time", "the drive tyre pumps it", "weightless at the top of the swing", "heaviest at the bottom", "braking"],
    controls: ["swing angle", "arm length", "where you sit"],
    challenge: "swing high enough that the end seats go weightless",
  }),
  spinner: Object.freeze({
    id: "spinner",
    name: "Spinning ride",
    summary: "Seats carried around a vertical axis: chair swings, carousels, rotors, round-ups, teacups.",
    example: "wave-swinger",
    sim: ["chairSwing", "rotorWall", "rpmToRad", "radToRpm", "cycleEnvelope"],
    primitives: ["plinth", "swingTower", "swingCrown", "swingChairs", "angleArc", "vectorArrow", "glowRing"],
    beats: ["whole ride", "spin up", "why the chairs fly outward", "the angle does not depend on weight", "felt g along the chain", "the tilt or wave"],
    controls: ["rotation speed", "chain length"],
    challenge: "spin fast enough to reach a target chain angle or g",
  }),
  wheel: Object.freeze({
    id: "wheel",
    name: "Observation wheel",
    summary: "A slow vertical wheel with level cabins: Ferris wheels and observation wheels.",
    example: "wave-swinger",
    sim: ["wheelSeat", "rpmToRad", "hourlyCapacity"],
    primitives: ["plinth", "aFrameGeos", "strutField", "ringGeo", "mergedSolid", "driveTyre", "glowRing"],
    beats: ["whole wheel", "rim drive tyres", "cabins hang level", "why you feel almost nothing", "loading while turning", "capacity"],
    controls: ["rotation speed", "wheel diameter"],
    challenge: "find the speed where the top of the wheel would feel light — and see how far real wheels stay from it",
    note: "No wheel example ships yet. Start from the spinning-ride example for the stage and hub, and use wheelSeat() for the numbers.",
  }),
  water: Object.freeze({
    id: "water",
    name: "Water ride",
    summary: "A boat on a trough or slide: log flumes, shoot-the-chutes, water coasters.",
    example: "lift-hill-coaster",
    sim: ["TrackBuilder", "simulateCoaster", "timeAtDistance"],
    primitives: ["trackRails", "trackSupports", "chainLift", "trackRibbon", "mergedSolid", "vectorArrow"],
    beats: ["whole flume", "the lift", "the drop", "the splash is the brake", "floating back to the station"],
    controls: ["drop height", "boat load"],
    challenge: "raise the drop until the splash-down peaks at a target deceleration",
    note: "Model the trough as a track and the splash-down as a brake zone, and say so in the narration: the library does not simulate water.",
  }),
});

/** Topics the kit cannot honestly model. Routed here, the right move is to say so. */
export const OUT_OF_KIT = Object.freeze({
  id: "out-of-kit",
  name: "Outside the ride physics kit",
  summary: "Dark rides, simulators, animatronics, bumper cars, park operations: no physics helper covers these.",
});

const RULES = {
  coaster: [
    { label: "roller coaster", re: /\broller[- ]?coasters?\b/, weight: 5 },
    { label: "coaster", re: /\bcoasters?\b/, weight: 3 },
    { label: "lift hill", re: /\b(lift|chain)[- ]?(hill|lift)s?\b/, weight: 6 },
    { label: "anti-rollback", re: /\banti[- ]?roll[- ]?backs?\b|\bchain dogs?\b|\bclick(ing|s|ety)?\b.*\b(lift|hill)\b/, weight: 6 },
    { label: "airtime", re: /\bair[- ]?time\b|\bcamel ?backs?\b|\bbunny h(ill|op)s?\b|\bfloat(ing|er)?\b.*\bhill/, weight: 6 },
    { label: "first drop", re: /\bfirst drop\b|\bdrop\b.*\bcoaster\b/, weight: 4 },
    { label: "banked turn", re: /\bbank(ed|ing)\b|\bover-?bank(ed)?\b|\bhelix(es)?\b|\bturnaround\b/, weight: 5 },
    { label: "brake run", re: /\bbrake runs?\b|\b(magnetic|eddy[- ]current|fin) brakes?\b|\btrim brakes?\b/, weight: 4 },
    { label: "block zones", re: /\bblock (zones?|brakes?|sections?|system)\b/, weight: 5 },
    { label: "coaster wheels", re: /\b(up-?stop|road|side[- ]friction|guide) wheels?\b|\bwheel (assembly|carrier|bogie)s?\b/, weight: 5 },
    { label: "coaster type", re: /\b(wooden|steel|hyper|giga|strata|mine train|wild mouse|inverted|flying|wing|dive|bobsled|family|kiddie|hybrid)[- ]?coasters?\b/, weight: 5 },
    { label: "energy", re: /\b(potential|kinetic) energy\b.*\b(ride|track|hill)\b|\bno engine\b/, weight: 3 },
  ],
  launch: [
    { label: "launched coaster", re: /\blaunch(ed)?[- ]coasters?\b|\blaunch(es|ed)?\b.*\bcoaster\b|\bcoaster\b.*\blaunch(es|ed)?\b/, weight: 7 },
    { label: "linear motor", re: /\b(lsm|lim)s?\b|\blinear (synchronous|induction) motors?\b|\blinear motors?\b|\bmag(netic)?[- ]?launch\b/, weight: 7 },
    { label: "launch system", re: /\b(hydraulic|pneumatic|compressed[- ]air|flywheel|tyre|tire|catapult|cable) launch(es|ed)?\b|\baccelerator coasters?\b/, weight: 7 },
    { label: "vertical loop", re: /\b(vertical |coaster )?loops?\b(?!.*\bship)|\bloop[- ]the[- ]loop\b|\blooping coasters?\b/, weight: 6 },
    { label: "inversion", re: /\binversions?\b|\bupside[- ]down\b|\bcorkscrews?\b|\bcobra rolls?\b|\bimmelmanns?\b|\bzero[- ]g rolls?\b|\bbarrel rolls?\b|\bheartline\b/, weight: 6 },
    { label: "clothoid", re: /\bclothoids?\b|\btear[- ]?drop\b|\bcircular loops?\b/, weight: 7 },
  ],
  tower: [
    { label: "drop tower", re: /\bdrop[- ]?(tower|ride)s?\b|\bgiant drops?\b|\bdrop zone\b/, weight: 8 },
    { label: "free fall", re: /\bfree[- ]?fall(s|ing)?\b/, weight: 6 },
    { label: "shot tower", re: /\b(space|power|turbo) ?shots?\b|\bshot towers?\b|\blaunch towers?\b|\bbounce towers?\b/, weight: 7 },
    { label: "tower ride", re: /\btower rides?\b|\b(ride|gondola|carriage)\b.*\btower\b|\btower\b.*\b(drops?|falls?|brakes?)\b/, weight: 5 },
  ],
  pendulum: [
    { label: "swinging ship", re: /\b(pirate|viking|swinging|swing) (ship|boat)s?\b|\bgalleons?\b/, weight: 8 },
    { label: "pendulum ride", re: /\bpendulum( ride)?s?\b|\bgiant (swing|frisbee|discovery)s?\b|\bfrisbees?\b/, weight: 7 },
    { label: "looping ship", re: /\blooping (ship|starship)s?\b|\bkamikazes?\b|\bswings? (all the way|over the top)\b/, weight: 7 },
  ],
  spinner: [
    { label: "chair swing", re: /\b(chair|wave|swing) ?(swing|swinger|carousel)s?\b|\bchair[- ]?o[- ]?planes?\b|\bswing rides?\b|\bflying chairs?\b|\bstar ?flyers?\b|\bswings\b/, weight: 8 },
    { label: "carousel", re: /\bcarousels?\b|\bmerry[- ]go[- ]rounds?\b|\broundabouts?\b|\bgallopers?\b/, weight: 7 },
    { label: "rotor", re: /\brotors?\b|\bgravitrons?\b|\bround[- ]?ups?\b|\bstick to the wall\b|\bcentrifuge( ride)?s?\b|\bfloor drops? (away|out)\b/, weight: 7 },
    { label: "spinning flat ride", re: /\btea ?cups?\b|\bscramblers?\b|\btwisters?\b|\btilt[- ]a[- ]whirls?\b|\bwaltzers?\b|\boctopus( ride)?\b|\benterprise ride\b|\bspinning rides?\b/, weight: 7 },
  ],
  wheel: [
    { label: "observation wheel", re: /\b(ferris|observation|big|giant|panoramic) wheels?\b/, weight: 9 },
  ],
  water: [
    { label: "log flume", re: /\b(log )?flumes?\b|\bshoot[- ]the[- ]chutes?\b|\bsplash[- ]?downs?\b|\bwater coasters?\b/, weight: 9 },
    { label: "water ride", re: /\bwater (ride|slide)s?\b|\b(river )?rapids( ride)?\b|\braft rides?\b|\bsplash\b/, weight: 6 },
  ],
  "out-of-kit": [
    { label: "dark ride", re: /\bdark rides?\b|\bomni ?movers?\b|\btrackless\b|\bhaunted\b|\bpepper'?s ghost\b/, weight: 9 },
    { label: "simulator", re: /\b(motion|flight) simulators?\b|\bflying theat(er|re)s?\b|\bmotion base\b|\bvr (ride|coaster)\b|\b4d (ride|theat)/, weight: 9 },
    { label: "animatronics", re: /\banimatronics?\b|\bprojection mapping\b|\bfireworks?\b|\bparade\b/, weight: 9 },
    { label: "bumper cars", re: /\bbumper cars?\b|\bdodgems?\b|\bgo[- ]?karts?\b/, weight: 9 },
    { label: "park operations", re: /\bqueues?\b|\bvirtual queue\b|\bfast ?pass\b|\bticket(s|ing)?\b|\bwait times?\b/, weight: 8 },
  ],
};

// Words that show the prompt is about a ride at all, used only to break "nothing matched".
const RIDE_HINT = /\b(rides?|theme park|amusement park|fairground|funfair|carnival|midway|attraction|thrill)\b/;

const order = Object.keys(RULES);

/**
 * Route a prompt to a ride family.
 * @param {string} prompt
 * @returns {{
 *   family: string|null, kit: object|null, example: string|null, supported: boolean,
 *   confidence: "high"|"medium"|"low", score: number, runnerUp: string|null,
 *   matched: string[], scores: Record<string, number>, note: string
 * }}
 */
export function routeRide(prompt) {
  const text = ` ${String(prompt ?? "").toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ")} `;
  const scores = {};
  const labels = {};
  for (const family of order) {
    scores[family] = 0;
    labels[family] = [];
    for (const rule of RULES[family]) {
      if (rule.re.test(text)) {
        scores[family] += rule.weight;
        labels[family].push(rule.label);
      }
    }
  }
  // "launch" is a kind of coaster: when both match, the more specific family wins outright.
  if (scores.launch > 0) scores.launch += Math.min(scores.coaster, 3);

  const ranked = order.filter((f) => scores[f] > 0).sort((a, b) => scores[b] - scores[a] || order.indexOf(a) - order.indexOf(b));
  const top = ranked[0] ?? null;
  const second = ranked.find((f) => f !== top && !(top === "launch" && f === "coaster")) ?? null;

  if (!top) {
    const aboutRides = RIDE_HINT.test(text);
    return {
      family: null,
      kit: null,
      example: null,
      supported: false,
      confidence: "low",
      score: 0,
      runnerUp: null,
      matched: [],
      scores,
      note: aboutRides
        ? "This mentions rides but names no ride type the kit knows. Ask which ride, or pass --family."
        : "Not a ride topic. This skill explains roller coasters and theme-park rides; for anything else use a general explainer.",
    };
  }
  if (top === "out-of-kit") {
    return {
      family: "out-of-kit",
      kit: OUT_OF_KIT,
      example: null,
      supported: false,
      confidence: "high",
      score: scores[top],
      runnerUp: second,
      matched: labels[top],
      scores,
      note: "The physics library has no model for this. Say so rather than faking one; offer the nearest ride the kit can explain.",
    };
  }
  const margin = scores[top] - (second ? scores[second] : 0);
  const confidence = scores[top] >= 6 && margin >= 3 ? "high" : scores[top] >= 4 && margin >= 1 ? "medium" : "low";
  const kit = FAMILIES[top];
  return {
    family: top,
    kit,
    example: kit.example,
    supported: true,
    confidence,
    score: scores[top],
    runnerUp: second,
    matched: labels[top],
    scores,
    note: kit.note ?? "",
  };
}

/** `"How does a Drop Tower work?"` → `"drop-tower"`. */
export function slugFromPrompt(prompt) {
  const stop = new Set(["how", "does", "do", "a", "an", "the", "work", "works", "working", "why", "what", "is", "are", "explain", "show", "me", "of", "to", "and", "in", "on", "it", "its", "that", "this", "with", "for", "so", "at", "by", "visualize", "visualise", "make", "build", "create", "interactive", "explainer", "about"]);
  const words = String(prompt ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter((w) => w && !stop.has(w));
  return words.slice(0, 4).join("-") || "ride";
}

const isMain = typeof process !== "undefined" && process.argv?.[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const prompt = process.argv.slice(2).join(" ");
  if (!prompt) {
    console.error('usage: node src/studio/router.mjs "<what the user asked for>"');
    process.exit(2);
  }
  const r = routeRide(prompt);
  console.log(JSON.stringify({ ...r, kit: r.kit ? { ...r.kit } : null }, null, 2));
}
