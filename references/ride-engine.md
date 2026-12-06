# Ride engine cheat-sheet

Everything a `scene.mjs` needs comes from one import:

```js
import { createRideStage, rideController, plinth, trackRails, coasterTrain, THREE /* … */ }
  from "../../src/studio/engine/index.mjs";
```

World units are **metres**. Axes: **+x forward, +y up, +z to the rider's right**. Camera azimuth 0°
puts the camera on +z looking toward −z; positive azimuth swings it toward +x. Build coasters with
**left turns** so the outbound leg runs left→right nearest the camera.

## The scene contract

```js
export function mount(canvas, ctx) {
  // ctx: { theme, variant, params, step, steps, simModel(params, variant, t), getSize() }
  const first = ctx.simModel(ctx.params, ctx.variant, 0);   // initial model output (track, sizes …)
  const stage = createRideStage(canvas, { theme: ctx.theme, span, radius, center, cameraPresets });
  stage.registerPart("base", plinth({ size: [w, d], center: [x, z] }));
  // … build hardware, registerPart() every piece the storyboard names …
  return rideController(stage, {
    update(dt, sim, params, step) { /* move things from sim; never do physics here */ },
  });
}
```

`rideController` returns exactly the controller the Director expects (`engineKind: "ride"`,
`setFocus`, `setReveal`, `setCamera`, `getCalloutPos`, `update` …). The Director calls
`update(dt, sim, params, step)` every frame with the latest `simModel` output.

**Hard rule: the scene draws, the model decides.** Positions, angles, speeds and g values come from
`sim`. A scene that integrates its own motion will drift away from the telemetry and fail review.

## Stage

`createRideStage(canvas, opts)`

| option | meaning |
| --- | --- |
| `span` | metres visible top-to-bottom at zoom 1 |
| `frameWidth` | metres that must stay visible left-to-right at zoom 1 (narrow windows zoom out) |
| `radius` | scene radius — sizes lights, shadow map and clip planes. Use about half the longest dimension |
| `center` | `[x, y, z]` the lights aim at |
| `cameraPresets` | `{ name: { target, azimuthDeg, elevationDeg, zoom, follow } }` or `{ position, target, zoom }` |
| `initialCamera` | preset name, default `"hero"` (`hero`, `side`, `top` always exist) |

Stage methods a scene uses:

- `registerPart(id, object, { anchor, accent })` — makes `id` usable in `focus`, `reveal`, `accents`
  and `callouts`. `anchor` is where a callout points: `[x, y, z]` in the part's local space, an
  `Object3D`, or `() => [x, y, z]` in world space (use a function for anything that moves or is rebuilt).
  `accent` is the default focus tint (`orange | cobalt | ember | teal | gold`).
- `setCameraPreset(name, cfg)` — add or replace a preset (call it again when a slider reshapes the ride).
- `setFollowPoint(x, y, z)` — call every frame; presets with `follow: true` keep this point framed and
  treat their `target` as an offset from it.
- `refreshPart(id)` — re-scan a part after you **replace its materials**. Not needed when a primitive's
  `rebuild()` swaps geometry only.
- `onTheme(fn)`, `stage.theme`, `stage.scene`, `stage.camera`, `stage.renderer`.

What the stage does for you: orthographic camera with damped orbit/zoom/pan, four-point museum
lighting with soft shadows, light/dark theme, **Dim & Illuminate** (focused parts take their accent,
everything else fades back), **Progressive Reveal** (parts not in `step.reveal` fade out), smooth
camera moves that a user drag always cancels, and callout projection.

## Color Lock

Structure uses only the four clay tones. Saturated color is reserved for focus and for the invisible
things a ride is about.

| token | use |
| --- | --- |
| `clayLight`, `clayMid`, `clayDark`, `graphite` | track, supports, vehicles, towers, platforms |
| `orange` | drive: chains, tyres, motors, launch thrust |
| `cobalt` | magnetic fields, steady running, normal g |
| `ember` | high g, braking heat, limits |
| `teal` | airtime and weightlessness, verified-safe states |
| `gold` | stored energy, moderate g, latches |

`createClayMaterial(tone)`, `createGlowMaterial(color, { opacity })`, `solid(geometry, tone)`,
`addEdges(mesh)`, `gColor(g)` (teal → cobalt → gold → ember by vertical g).

Glow materials are unlit and never repainted by focus; set `material.userData.level` (0–1+) to
drive their intensity from the model. Do not hand-set `material.opacity` on a registered part — the
stage owns opacity (reveal × dim × level).

## Solids

| helper | makes |
| --- | --- |
| `plinth({ size: [w, d], center: [x, z], top, thickness, corner })` | the model-maker's base — **every ride stands on one** |
| `box({ size, at, tone })`, `cylinder({ radius, length, at, axis, tone })` | basic blocks |
| `strut(a, b, radius, tone)` / `aimStrut(mesh, a, b, baseLength)` | a rod between two points; re-aim it per frame |
| `strutField([[a, b], …], radius, tone)` | many rods in one draw call |
| `tubeAlong(points, radius, tone)` | smooth tube through points |
| `mergedSolid([boxGeo(...), cylGeo(...), ballGeo(...)], tone)` | many small pieces merged into one mesh — use for vehicles |
| `group(name, ...children)` | named `THREE.Group` |

Draw hardware slightly chunky. A 5 cm pin is invisible at ride scale; make it read.

## Track hardware (coasters)

All of these take the physics `Track` table, so the rails are the path the physics integrated.

| helper | notes |
| --- | --- |
| `trackRails(track, { from, to, gauge, spine })` | two rails + spine + ties. One instance per focusable section |
| `trackSupports(track, { spacing, skip: [[s0, s1]], extra })` | columns, A-frames above 9 m; skips inverted track |
| `stationPlatform(track, { from, to, canopy })` | platforms either side of a level straight |
| `chainLift(track, { from, to })` | `.update(dt, chainSpeed)` |
| `launchStators(track, { from, to })` | LSM stator packs + travelling field; `.update(dt, { power, speed })` |
| `brakeFins(track, { from, to, color })` | magnet housings + glow; `.update(dt, { force })` (0–1) |
| `trackRibbon(track, { from, to, color, wavelength })` | glowing strip; `.level`, `.setColor()`, `.update(dt, speed)` |
| `gForceComb(track, values, { scale, from, to })` | ribbon whose height is felt g; `values` from `profileAlongTrack()` |
| `trackBand(track, { from, to })` | clay marker band under a section (block zones) |
| `coasterTrain({ cars, rows, seatsAcross, restraint })` | `.place(track, s)`, `.anchor`, `.center`, `.length` |

Every primitive returns `{ group, … }`; register `group`. Those that depend on the track shape have
`rebuild(track, range?)`. When the model's `layoutKey` changes, rebuild and re-register nothing —
materials are kept, so focus and reveal keep working.

## Flat-ride hardware

Rides with no track are built from the solids above plus three small families of parts. Like the
track helpers, each returns `{ group, … }` and its moving methods allocate nothing, so they are safe
to call every frame.

**Towers** — everything is centred on the y axis; angles run from +x toward +z.

| helper | notes |
| --- | --- |
| `towerShaft({ radius, maxHeight, rails })` | round shaft with flanges and guide rails; `.rebuild(height)` |
| `radialFins({ columns, inner, outer, plate, gap })` | columns of plates standing out from a shaft — brake fins; `.rebuild(y0, y1)` |
| `ringGondola({ seats, deckInner, deckOuter, scale })` | ring of outward-facing seats with restraints and riders; `.setRiders(n)` |
| `ringGeo(inner, outer, y0, y1)`, `polar(r, angle, y)`, `atAngle(geo, angle)` | geometry helpers for decks, collars and anything placed around the axis |

**Pendulums** — angles as in `src/sim/pendulum.mjs`: from straight down, positive toward +x, about an
axle along z.

| helper | notes |
| --- | --- |
| `aFrameGeos({ height, spread, depth })` | geometries for a pair of A-frame towers and bearing blocks; merge with `clayFrom()` |
| `arcBandGeo({ inner, outer, from, to, z0, z1 })` | a band swept around the pivot — hulls, keels, counterweights |
| `driveTyre({ radius, width })` | friction-drive tyre with tread; `.update(spin, level, color)` |
| `swingArc({ radius, color })` | the arc the pendulum sweeps; `.set(amplitude)`, `.setRadius(r)` |
| `glowRod({ color })` | thin glowing line between two points; `.set(from, to)` |
| `rodGeo(a, b, radius)`, `mergeGeo(list)`, `clayFrom(list, tone)`, `swapSolid(mesh, geometry)` | build one-mesh solids and reshape them when a slider changes |

**Swing rides** — put the crown and the chairs in one group at hang-point height and turn that group
about +y by the model's crown angle.

| helper | notes |
| --- | --- |
| `swingTower({ deckRadius, height })` | boarding deck, drive drum and mast; `.setHeight(y)` |
| `swingCrown({ rimRadius, chairs })` | rotating canopy with one hang bracket per chair |
| `swingChairs({ count, rimRadius, tracked, riderScale })` | chairs, riders and chains; `.set(theta, chainLength)`; `.tracked` is one separate chair to focus and hang arrows on |
| `angleArc({ radius, color })` | glowing wedge that opens to an angle; `.set(angle)` |

## Forces and overlays

- `vectorArrow({ color, radius, headLength, headRadius })` → `.set(origin, dir, lengthMetres)`,
  `.setColor()`, `.material`. Pick a scale (e.g. 2.5 m per g) and say so in a callout.
- `glowRing({ radius, arc, color, axis })`, `glowDot({ radius, color })`,
  `glowLine({ maxPoints, color })` → `.setPoints(float32, count)`.

## Performance rules

The QA gate runs in software-rendered Chrome. Keep scenes light:

- Merge small pieces (`mergedSolid`, `strutField`, `InstancedMesh`). Aim for under ~150 draw calls.
- No post-processing, no volumetric shaders, no per-frame geometry allocation.
- Rebuild geometry only when `sim.layoutKey` changes, never per frame.

## Skeleton

| ride | read |
| --- | --- |
| coaster with a chain lift | `examples/lift-hill-coaster/scene.mjs` |
| launch, loop, track that changes shape with a preset | `examples/launch-loop-coaster/scene.mjs` |
| tower | `examples/drop-tower/scene.mjs` |
| pendulum | `examples/swinging-ship/scene.mjs` |
| spinning ride | `examples/wave-swinger/scene.mjs` |
