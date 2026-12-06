// Wave swinger — 3D scene. Everything that moves is driven by the model: the crown turns by
// `sim.crownAngle`, every chair hangs at `sim.chairAngle`, and the force arrows on the tracked chair
// are the model's newtons drawn to scale. Nothing here integrates or solves anything.

import {
  THREE,
  createGlowMaterial,
  createRideStage,
  glowRing,
  group,
  plinth,
  rideController,
  vectorArrow,
} from "../../src/studio/engine/index.mjs";
import { angleArc, swingChairs, swingCrown, swingTower } from "../../src/studio/engine/swing-ride.mjs";
import { CHAIRS, RIM_RADIUS } from "./model.mjs";

const FORCE_M = 3 / 1000; // metres of arrow per newton (3 m per kN)
const ADULT_KG = 80; // the figure the rider mesh is modelled on
const DEG = Math.PI / 180;

// Who sits where: adults, children and the odd empty chair, so "mass cancels" is on show all ride long.
const riderScale = (i) => (i % 5 === 3 ? 0 : i % 2 === 1 ? 0.74 : 1);

export function mount(canvas, ctx) {
  const first = ctx.simModel(ctx.params, ctx.variant, 0);
  let layoutKey = null;
  let sim = first;

  // Camera presets follow the hardware: a longer chain means a taller mast and a wider flight.
  // `aside` slides the target along the screen's horizontal, which moves the ride the other way.
  const presetsFor = (s) => {
    const H = s.pivotHeight;
    const aside = (azimuthDeg, metres, y) => [Math.cos(azimuthDeg * DEG) * metres, y, -Math.sin(azimuthDeg * DEG) * metres];
    return {
      // Wide shots keep the ride left of centre so the trace chart (top right) never covers it.
      hero: { target: aside(28, 5, H * 0.25), azimuthDeg: 28, elevationDeg: 16, zoom: 1.2 },
      fleet: { target: aside(-26, 3.2, H * 0.33), azimuthDeg: -26, elevationDeg: 11, zoom: 1.3 },
      top: { target: aside(28, 4.6, H * 0.3), azimuthDeg: 28, elevationDeg: 46, zoom: 1.16 },
      // Parked: the whole crown, seen from the side where the tracked chair is the nearest one.
      crown: { target: aside(72, 4.4, H * 0.45), azimuthDeg: 72, elevationDeg: 9, zoom: 1.62 },
      // Flying: square-on to the tracked chair, from the mast side so the rider is in view.
      chair: { target: [s.flightRadius + 1.1, H * 0.57, 0], azimuthDeg: -12, elevationDeg: 7, zoom: 1.98 },
      // Centred between the challenge card and the chart, with room for the widest flight.
      tune: { target: aside(28, -1.4, H * 0.3), azimuthDeg: 28, elevationDeg: 18, zoom: 1.02 },
    };
  };

  const stage = createRideStage(canvas, {
    theme: ctx.theme,
    span: 30,
    frameWidth: 50,
    radius: 16,
    center: [0, 4, 0],
    cameraPresets: presetsFor(first),
    initialCamera: "hero",
  });

  // ---- Hardware ----
  stage.registerPart("base", plinth({ size: [25, 25], corner: 8, thickness: 1.2 }));

  const tower = swingTower({ deckRadius: RIM_RADIUS + 1.4 });
  stage.registerPart("tower", tower.group, { anchor: () => [0, sim.pivotHeight * 0.45, 0] });

  const crown = swingCrown({ rimRadius: RIM_RADIUS, chairs: CHAIRS });
  const chairs = swingChairs({ count: CHAIRS, rimRadius: RIM_RADIUS, tracked: 0, riderScale });
  // Crown and chairs share one frame: on the axis, at hang-point height, turning with the model.
  const spinner = group("spinner", crown.group, chairs.group);
  stage.add(spinner);

  // Labels on spinning hardware point at a fixed spot in space that the chairs keep flying through:
  // `along` the chain line (0 = hang point, 1 = rider) at a compass bearing from the mast.
  const spot = (bearingDeg, along) => {
    const r = RIM_RADIUS + sim.chainLength * along * Math.sin(sim.chairAngle);
    const y = sim.pivotHeight - sim.chainLength * along * Math.cos(sim.chairAngle);
    return [Math.sin(bearingDeg * DEG) * r, y, Math.cos(bearingDeg * DEG) * r];
  };
  stage.registerPart("crown", crown.group, { anchor: () => [Math.sin(28 * DEG) * 3, sim.pivotHeight + 1.75, Math.cos(28 * DEG) * 3] });
  stage.registerPart("chains", chairs.chains, { accent: "orange", anchor: () => spot(-40, 0.5) });
  stage.registerPart("seats", chairs.seats, { anchor: () => spot(-40, 1) });
  stage.registerPart("riders", chairs.riders, { accent: "gold", anchor: () => spot(-100, 1) });
  // The tracked chair is two parts: its hardware, and the figure sitting in it (registered second so
  // it can be tinted on its own).
  stage.registerPart("chair", chairs.tracked.group, { accent: "teal", anchor: chairs.tracked.bob });
  stage.registerPart("rider", chairs.tracked.rider, { accent: "teal", anchor: chairs.tracked.bob });

  // ---- Overlays on the tracked chair, in its upright hang-point frame (+x outward, +y up) ----
  const frame = chairs.tracked.frame;
  const forceArrow = (id, color) => {
    const arrow = vectorArrow({ color, radius: 0.1, headLength: 0.66, headRadius: 0.27 });
    arrow.material.depthTest = false; // a force diagram is drawn over the body it acts on, not hidden inside it
    const tip = new THREE.Object3D();
    const holder = group(id, arrow.group, tip); // the stage owns the holder's visibility, the arrow its own
    frame.add(holder);
    stage.registerPart(id, holder, { anchor: tip, accent: color });
    return { arrow, tip };
  };
  const pull = forceArrow("pull", "cobalt"); // chain tension, along the chain
  const weight = forceArrow("weight", "gold"); // gravity, straight down
  const inward = forceArrow("inward", "orange"); // what is left over: the net force, toward the mast

  // The upward part of the chain pull, drawn from the tip of the net force to the tip of the pull.
  // It is exactly as long as the weight arrow — the whole balance in one picture.
  const rod = () => new THREE.CylinderGeometry(0.04, 0.04, 1, 8).translate(0, 0.5, 0);
  const lift = new THREE.Mesh(rod(), createGlowMaterial("gold", { opacity: 0.75 }));
  lift.renderOrder = 4;
  const liftMark = new THREE.Object3D();
  const liftPart = group("lift", lift, liftMark);
  frame.add(liftPart);
  stage.registerPart("lift", liftPart, { anchor: liftMark, accent: "gold" });

  // Plumb line from the hang point and the wedge between it and the chain.
  const plumb = new THREE.Mesh(rod().rotateZ(Math.PI), createGlowMaterial("teal", { opacity: 0.7 }));
  plumb.renderOrder = 4;
  const arc = angleArc({ radius: 2.1, thickness: 0.1, color: "teal" });
  const arcMark = new THREE.Object3D();
  const angle = group("angle", plumb, arc.group, arcMark);
  frame.add(angle);
  stage.registerPart("angle", angle, { anchor: arcMark, accent: "teal" });

  // The circle the riders fly. Unit radius, scaled to the model's orbit every frame.
  const ring = glowRing({ radius: 1, thickness: 0.022, color: "teal", opacity: 0.8 });
  stage.registerPart("orbit", ring, { accent: "teal", anchor: () => spot(-62, 1) });

  const rebuild = (s) => {
    layoutKey = s.layoutKey;
    spinner.position.y = s.pivotHeight;
    tower.setHeight(s.pivotHeight - crown.hubDrop);
    plumb.scale.y = s.chainLength;
    for (const [name, cfg] of Object.entries(presetsFor(s))) stage.setCameraPreset(name, cfg);
  };

  const origin = [0, 0, 0];
  const dir = [0, 0, 0];
  const place = (force, newtons, dx, dy) => {
    const len = newtons * FORCE_M;
    dir[0] = dx;
    dir[1] = dy;
    force.arrow.set(origin, dir, len);
    force.tip.position.set(origin[0] + dx * len, origin[1] + dy * len, 0);
  };

  return rideController(stage, {
    update(_dt, next) {
      if (!next || !Number.isFinite(next.chairAngle)) return;
      sim = next;
      if (sim.layoutKey !== layoutKey) rebuild(sim);

      const theta = sim.chairAngle;
      const sin = Math.sin(theta);
      const cos = Math.cos(theta);
      // Clockwise seen from above, so the riders (who face +z in their chairs) fly forwards.
      spinner.rotation.y = -sim.crownAngle;
      chairs.set(theta, sim.chainLength, Math.cbrt(sim.riderMass / ADULT_KG));

      // Force arrows start at the rider's centre of mass.
      origin[0] = sim.chainLength * sin;
      origin[1] = -sim.chainLength * cos;
      place(pull, sim.tension, -sin, cos);
      place(weight, sim.weight, 0, -1);
      place(inward, sim.inwardForce, -1, 0);
      const liftLength = pull.tip.position.y - inward.tip.position.y;
      lift.position.copy(inward.tip.position);
      lift.scale.y = liftLength;
      lift.visible = sim.inwardForce * FORCE_M > 0.05;
      liftMark.position.set(lift.position.x, lift.position.y + liftLength * 0.5, 0);

      arc.set(theta);
      arcMark.position.set(arc.radius * Math.sin(theta / 2), -arc.radius * Math.cos(theta / 2), 0);

      ring.scale.set(sim.orbitRadius, 1, sim.orbitRadius);
      ring.position.y = sim.riderHeight;
    },
  });
}
