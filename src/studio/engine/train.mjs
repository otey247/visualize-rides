// Coaster train: articulated cars that ride the physics Track table. Each car sits on two bogies
// (road wheels above the rail, guide wheels outside, up-stop wheels underneath) and is oriented by
// the chord between them, so it banks, pitches and inverts with the track.

import * as THREE from "three";
import { frameAt } from "../../sim/track.mjs";
import { ballGeo, boxGeo, cylGeo } from "./solids.mjs";
import { addEdges, createClayMaterial } from "./tokens.mjs";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

function merged(geos, material, { edges = false, edgeDeg = 30 } = {}) {
  const geo = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (edges) addEdges(mesh, edgeDeg);
  return mesh;
}

/**
 * @param {{ cars?: number, carLength?: number, carGap?: number, rows?: number, seatsAcross?: number,
 *           gauge?: number, riders?: boolean, restraint?: "lap"|"shoulder" }} [opts]
 */
export function coasterTrain(opts = {}) {
  const o = { cars: 6, carLength: 2.3, carGap: 0.5, rows: 2, seatsAcross: 2, gauge: 1.2, riders: true, restraint: "lap", ...opts };
  const group = new THREE.Group();
  group.name = "train";
  const L = o.carLength;
  const W = Math.max(o.gauge + 0.3, o.seatsAcross * 0.62 + 0.26);
  const pitch = L + o.carGap;
  const wheelbase = L * 0.72;
  const half = o.gauge / 2;

  const mats = {
    body: createClayMaterial("clayLight"),
    trim: createClayMaterial("clayMid"),
    rider: createClayMaterial("clayDark"),
    metal: createClayMaterial("graphite", { roughness: 0.45, metalness: 0.4 }),
  };

  const buildCar = (index) => {
    const car = new THREE.Group();
    car.name = `car_${index}`;
    const body = [];
    const trim = [];
    const riders = [];
    const metal = [];

    // Chassis spine between the bogies, and the tub riders sit in.
    metal.push(boxGeo([L * 0.9, 0.14, 0.62], [0, 0.34, 0]));
    body.push(boxGeo([L, 0.46, W], [0, 0.68, 0]));
    if (index === 0) body.push(boxGeo([0.5, 0.3, W * 0.8], [L / 2 + 0.2, 0.6, 0]));
    // Coupler to the next car.
    if (index < o.cars - 1) metal.push(cylGeo(0.07, o.carGap + 0.3, [-L / 2 - o.carGap / 2, 0.36, 0], "x", 8));

    const rowPitch = L / o.rows;
    for (let r = 0; r < o.rows; r++) {
      const x = L / 2 - rowPitch * (r + 0.5);
      trim.push(boxGeo([0.14, 0.82, W - 0.12], [x - rowPitch * 0.36, 1.2, 0]));
      for (let c = 0; c < o.seatsAcross; c++) {
        const z = (c - (o.seatsAcross - 1) / 2) * 0.62;
        if (o.riders) {
          riders.push(boxGeo([0.3, 0.56, 0.42], [x - rowPitch * 0.16, 1.17, z]));
          riders.push(ballGeo(0.16, [x - rowPitch * 0.14, 1.63, z], 12));
        }
        if (o.restraint === "shoulder") {
          metal.push(boxGeo([0.1, 0.5, 0.1], [x - rowPitch * 0.02, 1.3, z - 0.17]));
          metal.push(boxGeo([0.1, 0.5, 0.1], [x - rowPitch * 0.02, 1.3, z + 0.17]));
        }
      }
      if (o.restraint === "lap") metal.push(cylGeo(0.05, W - 0.2, [x + rowPitch * 0.06, 1.04, 0], "z", 8));
    }

    // Bogies: road, guide and up-stop wheels wrapped around each rail.
    for (const bx of [wheelbase / 2, -wheelbase / 2]) {
      metal.push(cylGeo(0.06, o.gauge + 0.5, [bx, 0.3, 0], "z", 8)); // axle
      for (const side of [-1, 1]) {
        const z = side * half;
        metal.push(cylGeo(0.19, 0.16, [bx, 0.3, z], "z", 16)); // road wheel, on top of the rail
        metal.push(cylGeo(0.12, 0.12, [bx, 0, z + side * 0.24], "y", 12)); // guide wheel, outside the rail
        metal.push(cylGeo(0.1, 0.14, [bx, -0.22, z], "z", 12)); // up-stop wheel, under the rail
        metal.push(boxGeo([0.26, 0.62, 0.07], [bx, 0.06, z + side * 0.4])); // carrier plate
      }
    }

    car.add(merged(body, mats.body, { edges: true }));
    car.add(merged(trim, mats.trim, { edges: true }));
    if (riders.length) car.add(merged(riders, mats.rider));
    car.add(merged(metal, mats.metal));
    return car;
  };

  const cars = [];
  for (let i = 0; i < o.cars; i++) {
    const car = buildCar(i);
    cars.push(car);
    group.add(car);
  }
  const anchor = new THREE.Object3D();
  anchor.position.set(0, 1.5, 0);
  cars[Math.floor((o.cars - 1) / 2)].add(anchor);

  const X = new THREE.Vector3();
  const Y = new THREE.Vector3();
  const Z = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const center = new THREE.Vector3();
  const length = o.cars * L + (o.cars - 1) * o.carGap;

  /** Put the train on `track` with its centre at distance `s`. */
  const place = (track, s) => {
    center.set(0, 0, 0);
    for (let i = 0; i < cars.length; i++) {
      const offset = ((cars.length - 1) / 2 - i) * pitch;
      const front = frameAt(track, s + offset + wheelbase / 2);
      const rear = frameAt(track, s + offset - wheelbase / 2);
      X.set(front.p[0] - rear.p[0], front.p[1] - rear.p[1], front.p[2] - rear.p[2]);
      if (X.lengthSq() < 1e-8) X.set(front.t[0], front.t[1], front.t[2]);
      X.normalize();
      Y.set(front.u[0] + rear.u[0], front.u[1] + rear.u[1], front.u[2] + rear.u[2]);
      Y.addScaledVector(X, -Y.dot(X));
      if (Y.lengthSq() < 1e-8) Y.set(front.u[0], front.u[1], front.u[2]);
      Y.normalize();
      Z.crossVectors(X, Y);
      const car = cars[i];
      car.quaternion.setFromRotationMatrix(basis.makeBasis(X, Y, Z));
      car.position.set((front.p[0] + rear.p[0]) / 2, (front.p[1] + rear.p[1]) / 2, (front.p[2] + rear.p[2]) / 2);
      center.add(car.position);
    }
    center.multiplyScalar(1 / cars.length);
  };

  return { group, cars, anchor, center, length, pitch, width: W, place };
}
