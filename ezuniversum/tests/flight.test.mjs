import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Euler, PerspectiveCamera, Quaternion, Vector3 } from '../dist/vendor/three.module.min.js';
import { rollHeading, steerByDrag } from '../dist/steering.js';
import { screenBearing } from '../dist/scene.js';
import { berthFootPad, berthSeat, createDocking, createStationFrame, shipModelKmPerUnit, stationBerths, stationDestination, stationModelKmPerMeter, undockingSeconds } from '../dist/docking.js';
import { gearMounts, gearClearance } from '../dist/ship.js';
import { approachSpeedLimit, AUTO_CRUISE_GAP_SECONDS, autoCruiseTarget, AUTO_THROTTLE_SECONDS, MIN_AUTO_CRUISE_SPEED, stepAutoCruise, bodies, createFlight, firstContact, gravityAt, HOME, largeMagellanicCloud, MAX_ALIGNMENT_SECONDS, MAX_ARRIVAL_PHASE, MAX_AUTO_CRUISE_SPEED, MAX_CRUISE_SPEED, MAX_SWING_SECONDS, MAX_TRIP_DURATION, MIN_AUTO_THROTTLE_SPEED, MIN_TRIP_DURATION, lightSource, nearestBodyAt, orbitStartKeys, recenterOn, skyDirection, sombreroGalaxy, SPEED_OF_LIGHT, stationDepartureOffset, systemAt } from '../dist/flight.js';
import { encyclopedia, ENCYCLOPEDIA_ORDER, hasEditorialArticle } from '../dist/encyclopedia.js';
import { magellanicLayout } from '../dist/magellanic-cloud.js';
import { SOMBRERO_RADIUS_LY, sombreroLayout, sombreroLight, sombreroStars } from '../dist/sombrero-galaxy.js';
import { surfaceContact } from '../dist/terrain-sampling.js';
import { createRockyTerrain } from '../dist/rocky-terrain.js';
import { unpackTerrain } from '../dist/terrain-codec.js';
import { worldAsset } from '../dist/world-catalog.js';
import { ASTRONOMICAL_UNIT, centuriesSinceJ2000, heliocentricPosition, LIGHT_YEAR, satelliteOrbit } from '../dist/ephemeris.js';

const noThrust = new Vector3();

test('drag stays on the screen axes after pitching through vertical or rolling', () => {
  for (const pitch of [0, Math.PI / 2, Math.PI]) {
    for (const roll of [0, Math.PI / 2, -2.7]) {
      const start = new Quaternion().setFromEuler(new Euler(pitch, 2.4, roll));
      for (const [dx, dy] of [[0, 20], [0, -20], [20, 0], [-20, 0]]) {
        const turned = start.clone();
        steerByDrag(turned, dx, dy, .01);
        const look = new Vector3(0, 0, -1).applyQuaternion(turned).applyQuaternion(start.clone().invert());
        assert.ok(Math.abs(look.x - Math.sin(dx * .01)) < 1e-10);
        assert.ok(Math.abs(look.y + Math.sin(dy * .01)) < 1e-10);
      }
    }
  }
});

test('roll keeps the view direction and turns the screen up counterclockwise', () => {
  const start = new Quaternion().setFromEuler(new Euler(.7, 2.4, -.3));
  const rolled = start.clone();
  rollHeading(rolled, Math.PI / 2);
  const toLocal = start.clone().invert();
  const look = new Vector3(0, 0, -1).applyQuaternion(rolled).applyQuaternion(toLocal);
  const up = new Vector3(0, 1, 0).applyQuaternion(rolled).applyQuaternion(toLocal);
  assert.ok(look.distanceTo(new Vector3(0, 0, -1)) < 1e-10);
  assert.ok(up.distanceTo(new Vector3(-1, 0, 0)) < 1e-10);
});

test('the target arrow follows visible, off-screen and rearward bearings', () => {
  for (const width of [320, 1280]) {
    const height = 720;
    const camera = new PerspectiveCamera(54, width / height, .001, 1e15);
    const bearing = (x, y, z) => screenBearing(new Vector3(x, y, z), camera.projectionMatrix, width, height);
    assert.equal(bearing(0, 0, -1).x, width / 2);
    assert.ok(bearing(0, 0, -1).y < height / 2);
    for (const z of [-1, 0, 1]) {
      const left = bearing(-100, 0, z);
      assert.ok(left.x > 0 && left.x < width / 2);
      assert.ok(Math.cos(left.angle) < -.99);
      assert.ok(bearing(0, 100, z).y < height / 2);
      assert.equal(left.behind, z >= 0);
    }
    const rear = bearing(0, 0, 1);
    assert.ok(rear.behind && rear.x > width / 2 && rear.x < width);
  }
});

test('each body attracts the ship with inverse-square acceleration plus the tide of its neighbors, and a black hole with the Paczyński–Wiita pull', () => {
  for (const body of Object.values(bodies)) {
    recenterOn(systemAt(body.position));
    for (const radii of [2, 3]) {
      const distance = body.radius * radii;
      const position = body.position.clone().add(new Vector3(0, distance, 0));
      const acceleration = gravityAt(position, new Vector3());
      for (const neighbor of Object.values(bodies)) {
        if (neighbor === body) continue;
        const offset = neighbor.position.clone().sub(position);
        const magnitude = neighbor.gravitationalParameter / offset.lengthSq();
        acceleration.addScaledVector(offset.normalize(), -magnitude);
        if (!body.parent && !body.orbit) continue;
        const shared = neighbor.position.clone().sub(body.position);
        acceleration.addScaledVector(shared.clone().normalize(), neighbor.gravitationalParameter / shared.lengthSq());
      }
      const potentialDistance = body.blackHole ? distance - body.radius : distance;
      const expected = new Vector3(0, -body.gravitationalParameter / potentialDistance ** 2, 0);
      assert.ok(acceleration.distanceTo(expected) < 1e-12, body.name);
    }
  }
  recenterOn(bodies.sun);
});

test('nearest body lookup matches the closest surface and local terrain altitude', () => {
  for (const body of Object.values(bodies)) {
    recenterOn(systemAt(body.position));
    const position = body.position.clone().add(new Vector3(0, 0, body.radius + 100));
    const nearest = nearestBodyAt(position, null, null, {});
    assert.equal(nearest.body, body, body.name);
    assert.ok(Math.abs(nearest.surfaceDistanceKm - 100) < 1e-6, body.name);
    const expected = 100 - (body.landable ? body.clearance : 0);
    assert.ok(Math.abs(nearest.altitudeKm - expected) < 1e-6, body.name);
  }
  recenterOn(bodies.sun);
  const mars = bodies.mars;
  const above = mars.position.clone().add(new Vector3(0, 0, mars.radius + 50));
  const terrains = new Map([[mars, { heightAt: () => 2 }]]);
  const nearest = nearestBodyAt(above, terrains, null, {});
  assert.equal(nearest.body, mars);
  assert.ok(Math.abs(nearest.altitudeKm - (50 - mars.clearance - 2)) < 1e-6);
  const landed = nearestBodyAt(above, terrains, mars, {});
  assert.equal(landed.altitudeKm, 0);
  const jupiter = bodies.jupiter;
  const holding = jupiter.position.clone().add(new Vector3(0, 0, jupiter.radius + jupiter.clearance));
  assert.ok(Math.abs(nearestBodyAt(holding, null, jupiter, {}).altitudeKm - jupiter.clearance) < 1e-6);
});

test('unpowered flight curves around Earth consistently across frame rates', () => {
  function coast(fps) {
    const flight = createFlight();
    for (let frame = 0; frame < 60 * fps; frame++) flight.advance(noThrust, 1 / fps);
    return flight.position;
  }
  const position = coast(30);
  const startingSpeed = Math.sqrt(bodies.earth.gravitationalParameter / HOME.length());
  assert.ok(Math.abs(position.x - startingSpeed * 60) < .1);
  assert.ok(position.z < HOME.z - 1);
  assert.ok(Math.abs(position.length() - HOME.length()) < .1);
  assert.ok(position.distanceTo(coast(144)) < 1e-6);
});

test('every selectable planetary start clears the body and begins at tangential orbital speed', () => {
  const flight = createFlight();
  for (const key of orbitStartKeys) {
    const body = bodies[key];
    recenterOn(systemAt(body.position));
    flight.reset(key);
    const start = flight.position.clone();
    const radial = start.clone().sub(body.position);
    const radius = radial.length();
    assert.ok(radius > Math.max(body.radius + body.clearance, body.rings?.outer ?? 0), key);
    const timeStep = .01;
    flight.advance(noThrust, timeStep);
    const velocity = flight.position.clone().sub(start).divideScalar(timeStep);
    const expectedSpeed = Math.sqrt(body.gravitationalParameter / radius);
    assert.ok(Math.abs(velocity.length() - expectedSpeed) < 1e-4, key);
    assert.ok(Math.abs(velocity.dot(radial.normalize())) < 1e-4, key);
    flight.reset(key);
    assert.ok(flight.position.equals(start), key);
  }
  recenterOn(bodies.sun);
});

test('the ISS departure coasts in formation and reset restores both starting positions', () => {
  const station = createFlight();
  const ship = createFlight();
  station.reset('iss');
  ship.reset('iss', stationDepartureOffset);
  const stationStart = station.position.clone();
  const shipStart = ship.position.clone();
  assert.ok(Math.abs(stationStart.length() - bodies.earth.radius - 400) < 1e-9);
  assert.ok(Math.abs(shipStart.distanceTo(stationStart) - stationDepartureOffset.length()) < 1e-9);
  for (let frame = 0; frame < 60 * 30; frame++) {
    station.advance(noThrust, 1 / 60);
    ship.advance(noThrust, 1 / 60);
  }
  const coastingOffset = ship.position.clone().sub(station.position);
  assert.ok(coastingOffset.distanceTo(stationDepartureOffset) < .001);
  station.reset('iss');
  ship.reset('iss', stationDepartureOffset);
  assert.ok(station.position.equals(stationStart));
  assert.ok(ship.position.equals(shipStart));
});

test('all four berths seat the landing gear and keep direct approaches slow', () => {
  const station = createFlight();
  const ship = createFlight();
  const docking = createDocking(ship);
  station.reset('iss');
  const frame = createStationFrame()(station.position, new Quaternion());
  const up = new Vector3(0, 1, 0);
  const orientation = new Quaternion();
  const positionAt = (berth, rearMeters, lateralMeters = 0, heightMeters = 0) => {
    const position = berthSeat(berth, new Vector3());
    position.x += lateralMeters;
    position.z += rearMeters * berth.side;
    position.y += heightMeters;
    return position.multiplyScalar(stationModelKmPerMeter).applyQuaternion(frame).add(station.position);
  };
  for (const berth of stationBerths) {
    docking.reset(null, orientation);
    orientation.copy(frame).multiply(new Quaternion().setFromAxisAngle(up, berth.side > 0 ? Math.PI : 0));
    ship.matchMotion(positionAt(berth, 3), station.driftVelocity);
    assert.equal(docking.act(station, orientation), false, berth.name + ' low entry');
    ship.matchMotion(positionAt(berth, 3, 0, .7), station.driftVelocity);
    ship.driveVelocity.set(.006, 0, 0);
    assert.equal(docking.inspect(station, orientation).stage, 'slow');
    assert.equal(docking.act(station, orientation), false, berth.name + ' fast entry');
    ship.matchMotion(positionAt(berth, 66, 0, .7), station.driftVelocity);
    assert.equal(docking.act(station, orientation), false, berth.name + ' outside assist range');
    ship.matchMotion(positionAt(berth, 17, 0, .7), station.driftVelocity);
    ship.driveVelocity.set(0, 0, -.0015 * berth.side).applyQuaternion(frame);
    assert.equal(docking.act(station, orientation), true, berth.name);
    assert.equal(docking.phase, 'capturing');
    assert.equal(docking.liningUp, false);
    docking.advance(station, orientation, .5);
    assert.equal(docking.gear, 0);
    const hover = positionAt(berth, 0, 0, .7);
    let remaining = ship.position.distanceTo(hover);
    for (let step = 0; step < 120 && !docking.settling; step++) {
      docking.advance(station, orientation, .05);
      const next = ship.position.distanceTo(hover);
      assert.ok(next <= remaining + 1e-10);
      assert.ok(remaining - next < .00021);
      remaining = next;
    }
    assert.equal(docking.gear, 1);
    assert.ok(remaining < .00001);
    assert.equal(docking.settling, true);
    docking.advance(station, orientation, 2.5);
    assert.equal(docking.phase, 'docked');
    assert.equal(docking.berth, berth);
    assert.ok(ship.position.distanceTo(positionAt(berth, 0)) < 1e-8);
    for (const mount of gearMounts) {
      const foot = new Vector3(mount.x, -gearClearance, mount.z).multiplyScalar(shipModelKmPerUnit)
        .applyQuaternion(orientation).add(ship.position);
      const pad = berthFootPad(berth, mount, new Vector3()).multiplyScalar(stationModelKmPerMeter)
        .applyQuaternion(frame).add(station.position);
      assert.ok(foot.distanceTo(pad) < 1e-8, berth.name + ' foot rests on its pad');
    }
  }
});

test('auto-dock climbs clear before aligning an off-center ship facing the berth', () => {
  const station = createFlight();
  const ship = createFlight();
  const docking = createDocking(ship);
  station.reset('iss');
  const frame = createStationFrame()(station.position, new Quaternion());
  const inverse = frame.clone().invert();
  const up = new Vector3(0, 1, 0);
  for (const berth of stationBerths) {
    const berthAttitude = frame.clone().multiply(new Quaternion().setFromAxisAngle(up, berth.side > 0 ? Math.PI : 0));
    const orientation = berthAttitude.clone().multiply(new Quaternion().setFromAxisAngle(up, Math.PI));
    const seat = berthSeat(berth, new Vector3());
    const worldPosition = (local) => local.clone().multiplyScalar(stationModelKmPerMeter).applyQuaternion(frame).add(station.position);
    const start = seat.clone().add(new Vector3(6, .7, -3 * berth.side));
    docking.reset(null, orientation);
    ship.matchMotion(worldPosition(start), station.driftVelocity);
    const prompt = docking.inspect(station, orientation);
    assert.equal(prompt.berth, berth);
    assert.equal(prompt.stage, 'ready');
    assert.equal(docking.act(station, orientation), true);
    assert.equal(docking.liningUp, true);
    docking.advance(station, orientation, 0);
    assert.ok(ship.position.distanceTo(worldPosition(start)) < 1e-8);
    docking.advance(station, orientation, 1);
    const raised = ship.position.clone().sub(station.position).applyQuaternion(inverse).divideScalar(stationModelKmPerMeter);
    assert.ok(Math.abs(raised.x - start.x) < 1e-5 && Math.abs(raised.z - start.z) < 1e-5);
    assert.ok(raised.y > start.y);
    assert.ok(orientation.angleTo(berthAttitude) > 3);
    assert.equal(docking.gear, 0);
    docking.advance(station, orientation, 7);
    assert.ok(orientation.angleTo(berthAttitude) < .001);
    assert.equal(docking.gear, 0);
    docking.advance(station, orientation, 25);
    assert.equal(docking.phase, 'docked');
    assert.ok(ship.position.distanceTo(worldPosition(seat)) < 1e-8);
  }
});

test('undocking lifts off before retracting the gear and departing nose-first', () => {
  const station = createFlight();
  const ship = createFlight();
  const docking = createDocking(ship);
  const orientation = new Quaternion();
  station.reset('iss');
  docking.reset(station, orientation);
  assert.equal(docking.phase, 'docked');
  assert.equal(docking.berth, stationBerths[0]);
  const dockedPosition = ship.position.clone();
  assert.equal(docking.act(station, orientation), true);
  assert.equal(docking.act(station, orientation), false);
  docking.advance(station, orientation, .5);
  assert.ok(ship.position.distanceTo(dockedPosition) < 1e-8);
  assert.equal(docking.gear, 1);
  docking.advance(station, orientation, .85);
  const lift = new Vector3(0, 1, 0).applyQuaternion(orientation);
  assert.ok(ship.position.clone().sub(dockedPosition).normalize().distanceTo(lift) < 1e-8);
  assert.equal(docking.gear, 1);
  docking.advance(station, orientation, 2);
  assert.equal(docking.phase, 'undocking');
  assert.ok(ship.position.distanceTo(dockedPosition) > .001);
  assert.equal(docking.gear, 0);
  docking.advance(station, orientation, undockingSeconds);
  assert.equal(docking.phase, '');
  const departureTravel = new Vector3(0, .0007, -.017).applyQuaternion(orientation);
  assert.ok(ship.position.distanceTo(dockedPosition.add(departureTravel)) < 1e-8);
  assert.ok(ship.driftVelocity.equals(station.driftVelocity));
});

test('skipping each ISS maneuver reaches the normal endpoint in the current station frame', () => {
  const station = createFlight();
  station.reset('iss');
  const crews = Array.from({ length: 2 }, () => {
    const ship = createFlight();
    const docking = createDocking(ship);
    const attitude = new Quaternion();
    docking.reset(station, attitude);
    return { ship, docking, attitude };
  });
  const [skipped, played] = crews;
  for (const finalPhase of ['', 'docked']) {
    for (const { docking, attitude } of crews) {
      assert.equal(docking.skip(station, attitude), false);
      assert.equal(docking.act(station, attitude), true);
      docking.advance(station, attitude, 1);
    }
    station.advance(new Vector3(), 1);
    assert.equal(skipped.docking.skip(station, skipped.attitude), true);
    played.docking.advance(station, played.attitude, 30);
    assert.equal(skipped.docking.phase, finalPhase);
    assert.equal(skipped.docking.phase, played.docking.phase);
    assert.equal(skipped.docking.gear, played.docking.gear);
    assert.deepEqual(skipped.attitude, played.attitude);
    assert.deepEqual(skipped.ship.position, played.ship.position);
    assert.deepEqual(skipped.ship.driftVelocity, played.ship.driftVelocity);
    assert.equal(skipped.docking.mainThrust, 0);
    assert.equal(skipped.docking.liftThrust, 0);
  }
});

test('a 250c cruise in deep space respects the distance limit and brakes when thrust is released', () => {
  assert.equal(MAX_CRUISE_SPEED, 1e12 * SPEED_OF_LIGHT);
  assert.equal(MAX_AUTO_CRUISE_SPEED, 250 * SPEED_OF_LIGHT);
  const flight = createFlight();
  const outward = HOME.clone().sub(bodies.sun.position).normalize();
  flight.position.copy(bodies.sun.position).addScaledVector(outward, 60 * ASTRONOMICAL_UNIT);
  flight.matchMotion(flight.position, noThrust);
  const limit = MAX_AUTO_CRUISE_SPEED / 3600;
  const cruise = outward.clone().multiplyScalar(limit);
  const dt = 1 / 30;
  const previous = new Vector3();
  let step = 0;
  for (let frame = 0; frame < 180; frame++) {
    previous.copy(flight.position);
    flight.advance(cruise, dt);
    step = flight.position.distanceTo(previous);
    assert.ok(step <= limit * dt + 1e-6);
  }
  assert.ok(step > .999 * limit * dt);
  for (let frame = 0; frame < 90; frame++) flight.advance(noThrust, dt);
  previous.copy(flight.position);
  flight.advance(noThrust, dt);
  assert.ok(flight.position.distanceTo(previous) < 1);
});

test('auto cruise scales with the surface gap and eases up from a planet without jumps', () => {
  assert.equal(autoCruiseTarget(HOME), (HOME.length() - bodies.earth.radius - bodies.earth.clearance) * 3600 / AUTO_CRUISE_GAP_SECONDS);
  const nearSurface = bodies.earth.position.clone().add(new Vector3(0, bodies.earth.radius + bodies.earth.clearance, 0));
  assert.equal(autoCruiseTarget(nearSurface), MIN_AUTO_CRUISE_SPEED);
  const deepSpace = bodies.sun.position.clone().add(new Vector3(0, 80 * ASTRONOMICAL_UNIT, 0));
  assert.equal(autoCruiseTarget(deepSpace), MAX_AUTO_CRUISE_SPEED);

  const cruise = { speed: MIN_AUTO_CRUISE_SPEED, rampRate: 0 };
  const dt = 1 / 60;
  let previousGrowth = 0;
  let largestGrowthChange = 0;
  for (let frame = 0; frame < 60 * 40; frame++) {
    const before = Math.log(cruise.speed);
    stepAutoCruise(cruise, MAX_AUTO_CRUISE_SPEED, dt);
    const growth = (Math.log(cruise.speed) - before) / dt;
    assert.ok(growth <= 1 + 1e-9);
    largestGrowthChange = Math.max(largestGrowthChange, Math.abs(growth - previousGrowth));
    previousGrowth = growth;
  }
  assert.ok(largestGrowthChange < .02);
  assert.ok(Math.abs(cruise.speed / MAX_AUTO_CRUISE_SPEED - 1) < 1e-6);

  stepAutoCruise(cruise, MIN_AUTO_CRUISE_SPEED, 2);
  assert.ok(cruise.speed < 1.01 * MIN_AUTO_CRUISE_SPEED);
  assert.equal(cruise.rampRate, 0);
});

test('a full-speed approach stops outside each body and reset restores orbital motion', () => {
  for (const body of Object.values(bodies)) {
    recenterOn(systemAt(body.position));
    const flight = createFlight();
    const clearanceRadius = body.radius + body.clearance;
    flight.position.copy(body.position);
    flight.position.z += clearanceRadius + 1000;
    flight.matchMotion(flight.position, noThrust);
    const inbound = new Vector3(0, 0, -MAX_CRUISE_SPEED / 3600);
    for (let elapsed = 0; elapsed < 30 && !flight.contactBody; elapsed += .25) flight.advance(inbound, .25);
    assert.equal(flight.contactBody, body, body.name);
    const altitude = flight.position.distanceTo(body.position) - clearanceRadius;
    assert.ok(altitude >= 0 && altitude < .01, body.name);
    recenterOn(bodies.sun);
    flight.reset();
    assert.deepEqual(flight.position, HOME);
    const fresh = createFlight();
    flight.advance(noThrust, .1);
    fresh.advance(noThrust, .1);
    assert.deepEqual(flight.position, fresh.position);
  }
});

test('auto-throttle slows a direct approach in proportion to the remaining gap', () => {
  const jupiter = bodies.jupiter;
  const clearanceRadius = jupiter.radius + jupiter.clearance;
  const toward = new Vector3(0, 0, -1);
  const position = jupiter.position.clone();
  position.z += clearanceRadius + 1e6;
  assert.ok(Math.abs(approachSpeedLimit(position, toward) - 1e6 / AUTO_THROTTLE_SECONDS) < 1);
  position.z = jupiter.position.z + clearanceRadius;
  assert.equal(approachSpeedLimit(position, toward), MIN_AUTO_THROTTLE_SPEED);

  const flight = createFlight();
  flight.position.copy(jupiter.position);
  flight.position.z += clearanceRadius + .2 * ASTRONOMICAL_UNIT;
  flight.matchMotion(flight.position, noThrust);
  const inbound = new Vector3(0, 0, -MAX_CRUISE_SPEED / 3600);
  const dt = 1 / 60;
  let elapsed = 0;
  let altitude = Infinity;
  while (!flight.contactBody && !flight.landingBody && elapsed < 40) {
    flight.advance(inbound, dt);
    elapsed += dt;
    altitude = flight.position.distanceTo(jupiter.position) - clearanceRadius;
    if (altitude > 1e5) assert.ok(flight.driveVelocity.length() < 1.5 * altitude / AUTO_THROTTLE_SECONDS);
  }
  assert.ok(elapsed < 40 && altitude >= 0);
});

test('auto-throttle leaves sideways, departing, and grazing thrust at full cruise speed', () => {
  const earth = bodies.earth;
  const surfaceRadius = earth.radius + earth.clearance;
  const distance = HOME.distanceTo(earth.position);
  const gap = distance - surfaceRadius;
  const outward = HOME.clone().sub(earth.position).normalize();
  const sideways = new Vector3(0, 1, 0).cross(outward).normalize();
  assert.equal(approachSpeedLimit(HOME, sideways), Infinity);
  assert.equal(approachSpeedLimit(HOME, outward), Infinity);
  assert.ok(Math.abs(approachSpeedLimit(HOME, outward.clone().negate()) - gap / AUTO_THROTTLE_SECONDS) < 1e-6);

  const grazingAngle = Math.asin(surfaceRadius / distance);
  const grazing = outward.clone().negate().applyAxisAngle(new Vector3(0, 1, 0), grazingAngle * 1.001);
  assert.equal(approachSpeedLimit(HOME, grazing), Infinity);
  const descent = outward.clone().negate().applyAxisAngle(new Vector3(0, 1, 0), grazingAngle * .5);
  const along = distance * Math.cos(grazingAngle * .5);
  const miss = distance * Math.sin(grazingAngle * .5);
  const pathToSurface = along - Math.sqrt(surfaceRadius ** 2 - miss ** 2);
  assert.ok(Math.abs(approachSpeedLimit(HOME, descent) - pathToSurface / AUTO_THROTTLE_SECONDS) < 1e-6);
});

function followCourse(flight, body, dt, alignmentAngle = 0) {
  const previous = new Vector3();
  const speeds = [];
  flight.startCourse(body, undefined, alignmentAngle);
  const expectedDuration = flight.courseDuration;
  assert.ok(expectedDuration >= MIN_TRIP_DURATION && expectedDuration <= MAX_TRIP_DURATION + MAX_ALIGNMENT_SECONDS + MAX_SWING_SECONDS);
  assert.equal(flight.courseProgress, 0);
  let progress = 0;
  while (flight.destination && speeds.length * dt <= expectedDuration + dt) {
    previous.copy(flight.position);
    flight.advance(noThrust, dt);
    speeds.push(flight.position.distanceTo(previous) / dt);
    assert.ok(flight.courseProgress >= progress && flight.courseProgress <= 1);
    progress = flight.courseProgress;
    for (const neighbor of Object.values(bodies)) {
      assert.ok(flight.position.distanceTo(neighbor.position) >= neighbor.radius + neighbor.clearance - 1e-6);
    }
  }
  assert.equal(flight.contactBody, null);
  assert.equal(flight.viewingBody, body);
  assert.equal(flight.courseProgress, 1);
  assert.equal(flight.driveVelocity.lengthSq(), 0, body.name);
  const roundingTolerance = 1e-9 + 1e-12 * body.position.length() / body.radius;
  assert.ok(Math.abs(flight.position.distanceTo(body.position) / body.radius - 2.8) < roundingTolerance);
  const duration = speeds.length * dt;
  assert.ok(duration >= expectedDuration - 1e-8 && duration <= expectedDuration + dt + 1e-8);
  return speeds;
}

test('guided flight holds at the viewing distance until the player applies thrust', () => {
  const flight = createFlight();
  const speeds = followCourse(flight, bodies.earth, 1 / 60);
  const peak = Math.max(...speeds);
  assert.ok(speeds[0] < peak * .001 && speeds.at(-1) < peak * .001);
  const arrived = flight.position.clone();
  for (let frame = 0; frame < 60; frame++) flight.advance(noThrust, 1 / 60);
  assert.deepEqual(flight.position, arrived);
  flight.advance(arrived.clone().setLength(-5), .1);
  assert.equal(flight.viewingBody, null);
  assert.ok(flight.position.length() < arrived.length());
});

test('gravity pulls powered flight inward near every body that dominates its own neighborhood', () => {
  const dt = 1 / 60;
  let tested = 0;
  for (const body of Object.values(bodies)) {
    const flight = createFlight();
    flight.position.copy(body.position).y += 1.25 * body.radius;
    const start = flight.position.clone();
    flight.matchMotion(start, new Vector3());
    const acceleration = gravityAt(start, new Vector3());
    const ownPull = body.gravitationalParameter / (1.25 * body.radius) ** 2;
    if (acceleration.clone().add(new Vector3(0, ownPull, 0)).length() * 10 > ownPull) continue;
    const positionResolution = start.length() * Number.EPSILON;
    if (ownPull * 20 * dt < 100 * positionResolution) continue;
    tested++;
    const cruise = Math.min(28000 / 3600, body.radius * .00122);
    const sidewaysCruise = new Vector3(cruise, 0, 0);
    const expectedDeflection = acceleration.y * 200;
    for (let frame = 0; frame < 1200; frame++) flight.advance(sidewaysCruise, dt);
    assert.ok(flight.position.x > start.x + cruise * 19, body.name);
    assert.ok(flight.position.y < start.y, body.name);
    assert.ok(Math.abs((flight.position.y - start.y) / expectedDeflection - 1) < .02, body.name);
  }
  assert.ok(tested >= 14);
});

test('a ship resting near any landable world is pulled down onto it, even beside its star', () => {
  for (const body of Object.values(bodies)) {
    if (!body.landable || (!body.parent && !body.orbit)) continue;
    const ownPull = body.gravitationalParameter / body.radius ** 2;
    for (const direction of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const normal = new Vector3(...direction);
      const pull = -gravityAt(normal.clone().multiplyScalar(body.radius).add(body.position), new Vector3()).dot(normal);
      assert.ok(pull > ownPull * .6 && pull < ownPull * 1.4, body.name + ' ' + pull / ownPull);
    }
  }
});

test('gravity helps an approach and slows a departure, with a stronger effect near Earth', () => {
  const cruiseSpeed = 28000 / 3600;
  const duration = 20;

  function inwardDeflection(radii, direction) {
    const flight = createFlight();
    const startRadius = bodies.earth.radius * radii;
    const cruise = new Vector3(0, 0, direction * cruiseSpeed);
    flight.position.set(0, 0, startRadius);
    flight.driveVelocity.copy(cruise);
    for (let frame = 0; frame < duration * 60; frame++) flight.advance(cruise, 1 / 60);
    assert.equal(flight.contactBody, null);
    return startRadius + cruise.z * duration - flight.position.z;
  }

  for (const direction of [-1, 1]) {
    const near = inwardDeflection(1.25, direction);
    const far = inwardDeflection(4, direction);
    assert.ok(near > 1 && near < 1.7);
    assert.ok(far > 0 && far < near / 8);
  }
});

test('a coasting ship falls at the body’s real gravity and thrust in an atmosphere adds no extra pull', () => {
  const startRadius = bodies.earth.radius + 60;
  const gravity = bodies.earth.gravitationalParameter / startRadius ** 2;
  function fall(requestedVelocity) {
    const flight = createFlight();
    flight.matchMotion(new Vector3(0, 0, startRadius), noThrust);
    flight.driveVelocity.copy(requestedVelocity);
    for (let frame = 0; frame < 600; frame++) flight.advance(requestedVelocity, 1 / 60);
    assert.equal(flight.contactBody, null);
    return startRadius - flight.position.z;
  }
  const expected = .5 * gravity * 100;
  assert.ok(Math.abs(fall(noThrust) / expected - 1) < .02);
  assert.ok(Math.abs(fall(new Vector3(0, .2, 0)) / expected - 1) < .02);
});

test('a fast free-roam flyby accounts for the Moon’s stronger pull during closest approach', () => {
  const body = bodies.moon;
  const sidewaysCruise = new Vector3(body.radius * 48, 0, 0);
  function deflection(steps) {
    const flight = createFlight();
    flight.position.copy(body.position).add(new Vector3(-6 * body.radius, 1.05 * body.radius, 0));
    flight.driveVelocity.copy(sidewaysCruise);
    const start = flight.position.clone();
    for (let step = 0; step < steps; step++) flight.advance(sidewaysCruise, .25 / steps);
    assert.equal(flight.contactBody, null);
    return start.y - flight.position.y;
  }
  const reference = deflection(512);
  assert.ok(reference > 0);
  assert.ok(Math.abs(deflection(1) / reference - 1) < .03);
});

test('guided trip times and speeds vary with distance and the ship glides smoothly into view', () => {
  const peaks = {};
  const durations = {};
  for (const key of ['earth', 'moon', 'mars', 'neptune']) {
    const flight = createFlight();
    const speeds = followCourse(flight, bodies[key], 1 / 60, Math.PI);
    const peak = Math.max(...speeds);
    durations[key] = speeds.length / 60;
    peaks[key] = peak;
    assert.ok(speeds[0] < peak * .001 && speeds.at(-1) < peak * .001, key);
  }
  assert.ok(peaks.neptune > peaks.mars && peaks.mars > peaks.moon && peaks.moon > peaks.earth);
  const travel = Object.fromEntries(Object.entries(durations).map(([key, duration]) => [key, duration - MAX_ALIGNMENT_SECONDS]));
  assert.ok(travel.earth >= 1 && travel.moon <= 2 + MAX_SWING_SECONDS && travel.moon >= travel.earth);
  assert.ok(travel.neptune <= MAX_TRIP_DURATION + MAX_SWING_SECONDS + 1 / 60 && travel.neptune > travel.mars && travel.mars > travel.moon);

  const marsFlight = createFlight();
  marsFlight.startCourse(bodies.mars);
  const warps = [];
  let approachedBeforeArrival = false;
  while (marsFlight.destination) {
    marsFlight.advance(noThrust, 1 / 60);
    warps.push(marsFlight.courseWarp);
    if (marsFlight.courseProgress < .95 && marsFlight.position.distanceTo(bodies.mars.position) < bodies.mars.radius * 60) {
      approachedBeforeArrival = true;
    }
  }
  assert.ok(approachedBeforeArrival);
  assert.ok(warps[0] < .01 && Math.max(...warps) > .7 && marsFlight.courseWarp === 0);
});

test('a long trip travels for at most 10 seconds, plus a rate-limited alignment and sunlit swing', () => {
  const flight = createFlight();
  const body = bodies.earth;
  const sunward = bodies.sun.position.clone().sub(body.position).normalize();
  const approach = sunward.clone().applyAxisAngle(new Vector3(0, 1, 0), .25);
  flight.position.copy(body.position).addScaledVector(approach, -60 * ASTRONOMICAL_UNIT);
  const start = flight.position.clone();
  flight.startCourse(body, undefined, Math.PI);
  const duration = flight.courseDuration;
  assert.ok(duration > MAX_TRIP_DURATION + MAX_ALIGNMENT_SECONDS - 1e-9);
  assert.ok(duration <= MAX_TRIP_DURATION + MAX_ALIGNMENT_SECONDS + MAX_SWING_SECONDS + 1e-9);
  flight.advance(noThrust, MAX_ALIGNMENT_SECONDS / 2);
  assert.ok(flight.alignmentProgress > 0 && flight.alignmentProgress < 1);
  assert.ok(Math.abs(flight.courseProgress - MAX_ALIGNMENT_SECONDS / 2 / duration) < 1e-12);
  assert.deepEqual(flight.position, start);
  let swingRate = 0;
  while (flight.destination) {
    flight.advance(noThrust, 1 / 60);
    swingRate = Math.max(swingRate, flight.swingAngularVelocity.length());
  }
  assert.ok(swingRate > 0 && swingRate <= 45 * Math.PI / 180 + 1e-9);
  assert.equal(flight.destination, null);
  assert.equal(flight.viewingBody, body);
  assert.equal(flight.courseProgress, 1);
  assert.ok(flight.position.clone().sub(body.position).angleTo(sunward) <= MAX_ARRIVAL_PHASE + 1e-9);
});

test('touchdown slows the ship and fresh flight thrust lifts it clear of the surface', () => {
  const earth = bodies.earth;
  const descent = new Vector3(0, 0, -.5);
  const climb = new Vector3(0, .27, .06);
  const surface = earth.radius + earth.clearance;
  for (const step of [1 / 120, .25]) {
    const flight = createFlight();
    flight.matchMotion(new Vector3(0, 0, surface + .12), descent);
    flight.advance(descent, step);
    assert.equal(flight.landingBody, earth);
    assert.equal(flight.contactBody, null);

    let previousAltitude = flight.position.z;
    for (let elapsed = 0; elapsed < 2; elapsed += step) {
      flight.advance(descent, step);
      assert.ok(flight.position.z <= previousAltitude && flight.position.z >= surface);
      previousAltitude = flight.position.z;
    }
    assert.equal(flight.contactBody, earth);
    assert.equal(flight.driveVelocity.length(), 0);
    const parked = flight.position.clone();

    flight.advance(descent, step);
    assert.deepEqual(flight.position, parked);
    flight.advance(noThrust, step);
    flight.advance(climb, step);
    assert.equal(flight.liftoffBody, earth);
    assert.equal(flight.contactBody, null);
    assert.ok(flight.position.z > parked.z && flight.position.z < parked.z + .01);
    for (let elapsed = step; elapsed < 2; elapsed += step) flight.advance(climb, step);
    assert.equal(flight.liftoffBody, null);
    assert.ok(flight.position.z > parked.z + .032 && flight.position.y > .05);

    for (let elapsed = 0; elapsed < 3 && !flight.contactBody; elapsed += .25) flight.advance(new Vector3(0, 0, -100), .25);
    assert.equal(flight.contactBody, earth);
    followCourse(flight, earth, .25);
  }
});

test('guidance departs the far side of Earth and routes around it to the Moon', () => {
  for (const dt of [1 / 144, .25]) {
    const flight = createFlight();
    flight.position.copy(bodies.moon.position).setLength(-7000);
    followCourse(flight, bodies.earth, dt);
    const lineOfSight = bodies.moon.position.clone().sub(flight.position);
    const distance = lineOfSight.length() - bodies.moon.radius;
    assert.equal(firstContact(flight.position, lineOfSight.normalize(), distance, bodies.moon, true)?.body, bodies.earth);
    followCourse(flight, bodies.moon, dt);
    followCourse(flight, bodies.sun, dt);
    followCourse(flight, bodies.earth, dt);
  }
});

test('guided avoidance steers along a curved path and carries speed into the next leg', () => {
  const flight = createFlight();
  flight.position.copy(bodies.moon.position).setLength(-7000);
  flight.startCourse(bodies.moon);
  let turnRate = 0;
  let junctionSpeed = 0;
  while (flight.destination) {
    const detouring = flight.avoidingBody === bodies.earth;
    flight.advance(noThrust, 1 / 120);
    if (detouring && !flight.avoidingBody) junctionSpeed = flight.driveVelocity.length();
    if (!flight.avoidingBody || flight.driveVelocity.lengthSq() < 1e-8) continue;
    turnRate = Math.max(turnRate, flight.swingAngularVelocity.length());
    const towardTarget = bodies.moon.position.clone().sub(flight.position);
    const between = flight.heading.angleTo(flight.driveVelocity) + flight.heading.angleTo(towardTarget);
    assert.ok(between - flight.driveVelocity.angleTo(towardTarget) < 1e-6);
  }
  assert.ok(turnRate > .1);
  assert.ok(junctionSpeed > 100);
  assert.equal(flight.viewingBody, bodies.moon);
});

test('Go To ISS offers auto-dock immediately and releases the rendezvous hold', () => {
  const station = createFlight();
  const flight = createFlight();
  const docking = createDocking(flight);
  station.reset('iss');
  flight.position.copy(station.position).negate().setLength(7000);
  docking.updateRendezvous(station);
  const originalApproach = docking.rendezvous.position.clone();
  flight.startCourse(stationDestination, 0, Math.PI, docking.rendezvous);
  assert.equal(flight.avoidingBody, bodies.earth);

  function advance(thrust) {
    station.advance(noThrust, 1 / 30);
    docking.updateRendezvous(station);
    flight.advance(thrust, 1 / 30);
  }

  while (flight.destination) advance(noThrust);
  assert.equal(flight.contactBody, null);
  assert.equal(flight.viewingBody, stationDestination);
  assert.ok(originalApproach.distanceTo(flight.position) > 1);
  for (let frame = 0; frame < 60; frame++) advance(noThrust);
  assert.deepEqual(flight.position, docking.rendezvous.position);
  assert.deepEqual(flight.driftVelocity, docking.rendezvous.velocity);
  const orientation = docking.rendezvous.orientation.clone();
  const prompt = docking.inspect(station, orientation);
  assert.equal(prompt.berth, stationBerths[0]);
  assert.equal(prompt.stage, 'ready');
  assert.ok(prompt.range > 31 && prompt.range < 33);
  assert.equal(docking.act(station, orientation), true);
  assert.equal(flight.viewingBody, null);
  assert.equal(docking.skip(station, orientation), true);
  assert.equal(docking.phase, 'docked');
  assert.equal(docking.act(station, orientation), true);
  assert.equal(docking.skip(station, orientation), true);
  advance(noThrust);
  const departure = docking.inspect(station, orientation);
  assert.ok(departure.range > 16 && departure.range < 18);
  assert.equal(departure.stage, 'ready');
  assert.equal(docking.act(station, orientation), true);
});

test('cancel and reset release guidance and restore manual control', () => {
  const flight = createFlight();
  flight.startCourse(bodies.sun);
  flight.advance(noThrust, .25);
  flight.cancelCourse();
  assert.equal(flight.destination, null);
  assert.equal(flight.courseProgress, 0);
  const previous = flight.position.clone();
  flight.advance(new Vector3(1, 0, 0), .1);
  assert.ok(flight.position.distanceTo(previous) > 0);
  flight.startCourse(bodies.moon);
  flight.reset();
  assert.equal(flight.destination, null);
  assert.equal(flight.contactBody, null);
  assert.deepEqual(flight.position, HOME);
});

test('planet positions match JPL Horizons to within the published accuracy of the elements', () => {
  const horizons = {
    mercury: [-0.3936706192573343, -0.1174247638111904, 0.02650949432513248],
    venus: [-0.07577646540468096, 0.7152123793816425, 0.01420131547530826],
    earth: [0.3134050706403694, 0.9345680041165509, -0.00006011768768558622],
    mars: [-0.7082439938811761, 1.463168759086576, 0.04802856427845664],
    jupiter: [-3.845548534652155, 3.685949510319354, 0.07072771328350738],
    saturn: [9.165761499470634, 2.115139368184539, -0.4016899240176137],
    uranus: [8.704185143521274, 17.37084370317540, -0.04834500638378213],
    neptune: [29.82594085689357, 1.581824455742201, -0.7199086052988701],
  };
  const centuries = centuriesSinceJ2000(new Date(Date.UTC(2026, 11, 4) - 69184));
  const earth = heliocentricPosition('earth', centuries);
  const referenceEarth = new Vector3(...horizons.earth);
  for (const [key, reference] of Object.entries(horizons)) {
    if (key === 'earth') continue;
    const computed = heliocentricPosition(key, centuries).sub(earth);
    const expected = new Vector3(...reference).sub(referenceEarth);
    assert.ok(computed.angleTo(expected) < 6 / 60 * Math.PI / 180, key);
  }
});

test('moons sit where JPL Horizons places them around their planets', () => {
  const horizons = {
    phobos: [-7.205742805508885E+03, -5.155521872743091E+03, 3.092833655325851E+03],
    deimos: [1.245699186419242E+04, 1.942151818418039E+04, -4.204838906340792E+03],
    io: [4.133876483952038E+05, -8.809436843412671E+04, 2.696459595868750E+03],
    europa: [4.296073700938493E+05, 5.188380659498664E+05, 2.467930634576658E+04],
    ganymede: [-1.055994272583321E+06, 1.844004805541531E+05, -8.328109855419818E+03],
    callisto: [-1.872713868503092E+06, 2.941909849199667E+05, -1.601993017071161E+04],
    mimas: [5.773470596221576E+04, -1.595283250978713E+05, 7.225636652691072E+04],
    enceladus: [1.978047120523505E+05, -1.224266741307337E+05, 4.496022973621513E+04],
    tethys: [2.581836412045264E+05, -1.331830338438574E+05, 4.965157030932402E+04],
    dione: [3.094238664472876E+05, -2.027133493707477E+05, 7.620449122722003E+04],
    rhea: [1.507742150790024E+04, -4.660693316932844E+05, 2.453220255371641E+05],
    titan: [-1.016452749068451E+06, -5.935525670085808E+05, 4.072038031098585E+05],
    iapetus: [-3.279033987000268E+05, 3.454341105542882E+06, -7.290538425429413E+05],
    miranda: [9.223834738513615E+04, -1.357534264872147E+04, 9.031179400401961E+04],
    ariel: [1.800902941697231E+05, -4.548056302735613E+04, -4.398170712436987E+04],
    umbriel: [1.880678664376512E+05, -1.500643289586941E+04, 1.869584244357801E+05],
    titania: [7.386670211225428E+04, 4.366570697564544E+04, 4.288603540934448E+05],
    oberon: [-8.692217114208214E+04, -6.264527918826780E+04, -5.740438650439804E+05],
    triton: [1.616992860479106E+04, 2.697198952781934E+05, 2.298101077573412E+05],
  };
  const centuries = centuriesSinceJ2000(new Date(Date.UTC(2026, 5, 4) - 69184));
  for (const [key, reference] of Object.entries(horizons)) {
    const expected = new Vector3(...reference);
    const { offset } = satelliteOrbit(key, centuries);
    assert.ok(offset.angleTo(expected) < 6 * Math.PI / 180, key);
    assert.ok(Math.abs(offset.length() / expected.length() - 1) < .07, key);
    const parent = bodies[bodies[key].parent];
    assert.ok(Math.abs(bodies[key].position.distanceTo(parent.position) / offset.length() - 1) < .07, key);
  }
});

test('planets sit at heliocentric distances inside their orbits and the Sun keeps its direction', () => {
  assert.ok(bodies.sun.position.clone().normalize().distanceTo(new Vector3(-.75, .32, .62).normalize()) < 1e-12);
  const ranges = { mercury: [.30, .47], venus: [.71, .73], mars: [1.38, 1.67], jupiter: [4.94, 5.46], saturn: [9.0, 10.1], uranus: [18.2, 20.1], neptune: [29.8, 30.4] };
  for (const [key, [inner, outer]] of Object.entries(ranges)) {
    const distance = bodies[key].position.distanceTo(bodies.sun.position) / ASTRONOMICAL_UNIT;
    assert.ok(distance > inner && distance < outer, key);
    assert.ok(Math.abs(bodies[key].pole.length() - 1) < 1e-12, key);
  }
});

test('guidance reaches every planet in turn on its sunlit side', () => {
  const flight = createFlight();
  for (const key of ['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'moon', 'earth']) {
    const body = bodies[key];
    followCourse(flight, body, 1 / 30);
    const viewer = flight.position.clone().sub(body.position);
    const sunward = bodies.sun.position.clone().sub(body.position);
    assert.ok(viewer.angleTo(sunward) <= MAX_ARRIVAL_PHASE + 1e-9, key);
  }
});

test('guidance reaches every moon in turn on its sunlit side', () => {
  const flight = createFlight();
  const moons = Object.keys(bodies).filter(key => key === 'moon' || bodies[key].parent);
  assert.ok(moons.length >= 21);
  for (const key of moons) {
    const body = bodies[key];
    followCourse(flight, body, 1 / 30);
    const viewer = flight.position.clone().sub(body.position);
    const sunward = bodies.sun.position.clone().sub(body.position);
    assert.ok(viewer.angleTo(sunward) <= MAX_ARRIVAL_PHASE + 1e-9, key);
  }
});

test('guidance from directly behind a planet swings gradually around to its sunlit side while approaching', () => {
  const flight = createFlight();
  const sunward = bodies.sun.position.clone().sub(bodies.mars.position).normalize();
  flight.position.copy(bodies.mars.position).addScaledVector(sunward, -bodies.mars.radius * 40);
  flight.startCourse(bodies.mars);
  const viewingDistance = bodies.mars.radius * 2.8;
  let previousPhase = Math.PI;
  let largestTurn = 0;
  let phaseWhileApproaching = Math.PI;
  while (flight.destination) {
    flight.advance(noThrust, 1 / 60);
    const offset = flight.position.clone().sub(bodies.mars.position);
    const phase = offset.angleTo(sunward);
    largestTurn = Math.max(largestTurn, Math.abs(phase - previousPhase));
    previousPhase = phase;
    if (offset.length() > viewingDistance * 1.5) phaseWhileApproaching = phase;
  }
  assert.ok(phaseWhileApproaching < Math.PI * .95);
  assert.ok(largestTurn < 1 * Math.PI / 180);
  flight.position.copy(bodies.mars.position).addScaledVector(sunward, -bodies.mars.radius * 40);
  const speeds = followCourse(flight, bodies.mars, 1 / 60);
  const viewer = flight.position.clone().sub(bodies.mars.position);
  assert.ok(viewer.angleTo(sunward) <= MAX_ARRIVAL_PHASE + 1e-9);
  assert.ok(Math.max(...speeds) <= MAX_CRUISE_SPEED / 3600);
});

test('moving the world origin during a guided trip keeps the approach smooth and ends at the viewing distance', () => {
  recenterOn(bodies.sun);
  const flight = createFlight();
  const target = bodies['kepler-186f'];
  const viewingDistance = target.radius * 3;
  flight.startCourse(target, viewingDistance);
  const away = new Vector3();
  let previous = flight.position.distanceTo(target.position);
  let shifts = 0;
  while (flight.destination) {
    flight.advance(noThrust, 1 / 60);
    if (systemAt(flight.position) === systemAt(target.position)) {
      const before = away.subVectors(flight.position, target.position).length();
      const shift = recenterOn(systemAt(target.position));
      if (shift) {
        flight.shiftOrigin(shift);
        shifts++;
        assert.ok(Math.abs(flight.position.distanceTo(target.position) - before) <= before * 1e-9);
      }
    }
    const distance = flight.position.distanceTo(target.position);
    assert.ok(distance <= previous * (1 + 1e-9));
    previous = distance;
  }
  assert.equal(shifts, 1);
  assert.equal(flight.viewingBody, target);
  assert.ok(Math.abs(previous - viewingDistance) < 1);
  recenterOn(bodies.sun);
});

test('the Large Magellanic Cloud keeps its place through origin moves and its stars sit in its disk', () => {
  recenterOn(bodies.sun);
  const home = largeMagellanicCloud.position.clone();
  const layout = magellanicLayout(largeMagellanicCloud, bodies.sun, skyDirection);
  for (const key of ['r136a1', 'woh-g64']) {
    const offset = bodies[key].position.clone().sub(largeMagellanicCloud.position).divideScalar(LIGHT_YEAR);
    assert.ok(Math.abs(offset.dot(largeMagellanicCloud.north)) < 2, key);
    assert.ok(offset.length() < 17000, key);
  }
  const star = bodies.r136a1.position.clone().sub(largeMagellanicCloud.position).divideScalar(LIGHT_YEAR).applyQuaternion(layout.rotation.clone().invert());
  assert.ok(Math.hypot(star.x - layout.nebulae[0].x, star.z - layout.nebulae[0].y) < 50);
  recenterOn(bodies.r136a1);
  assert.ok(largeMagellanicCloud.position.length() < 17000 * LIGHT_YEAR);
  recenterOn(bodies.sun);
  assert.ok(largeMagellanicCloud.position.equals(home));
});

test('the Sombrero Galaxy is seen 6 degrees from edge-on and keeps its black hole at its center', () => {
  recenterOn(bodies.sun);
  const home = sombreroGalaxy.position.clone();
  const towardSun = bodies.sun.position.clone().sub(home).normalize();
  assert.ok(Math.abs(towardSun.angleTo(sombreroGalaxy.north) * 180 / Math.PI - 84) < .01);
  const nearSide = new Vector3(1, 0, 0).applyQuaternion(sombreroLayout(sombreroGalaxy, bodies.sun).rotation);
  assert.ok(Math.abs(nearSide.dot(sombreroGalaxy.north)) < 1e-9);
  assert.ok(nearSide.dot(towardSun) > .99);
  const northInSky = skyDirection(189.99763, 90 - 11.62309);
  assert.ok(nearSide.dot(northInSky) < 0);
  recenterOn(bodies['sombrero-core']);
  assert.equal(sombreroGalaxy.position.length(), 0);
  assert.equal(bodies['sombrero-core'].position.length(), 0);
  recenterOn(bodies.sun);
  assert.ok(sombreroGalaxy.position.equals(home));
});

test('Sombrero Galaxy star points stay finite and its light falls away from the core', () => {
  let state = 1;
  const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
  const gaussian = source => Math.sqrt(-2 * Math.log(Math.max(1e-9, source()))) * Math.cos(2 * Math.PI * source());
  const { positions, tints, sizes } = sombreroStars(2000, random, gaussian);
  assert.ok([positions, tints, sizes].every(values => values.every(Number.isFinite)));
  for (let i = 0; i < positions.length; i += 3) assert.ok(Math.hypot(positions[i], positions[i + 2]) <= SOMBRERO_RADIUS_LY);
  let previous = Infinity;
  for (const x of [0, 1000, 5000, 20000, 60000]) {
    const light = sombreroLight({ x, y: 0, z: 0 });
    assert.ok(light > 0 && light < previous);
    previous = light;
  }
});

test('encyclopedia covers every celestial body with highlights, full data, and fun facts', () => {
  assert.deepEqual(new Set(ENCYCLOPEDIA_ORDER), new Set(Object.keys(bodies)));
  for (const key of ENCYCLOPEDIA_ORDER) {
    const entry = encyclopedia[key];
    assert.ok(entry && entry.name === bodies[key].name, key);
    assert.ok(entry.type && entry.description && entry.compare, key);
    assert.ok(['earth', 'moon'].includes(entry.size.reference), key);
    assert.ok(entry.size.rows.length >= 2 && entry.size.caption.includes('true relative scale'), key);
    assert.equal(entry.highlights.length, 4, key);
    if (!hasEditorialArticle(key)) {
      assert.ok(entry.data.length >= 2 && entry.funFacts.length >= 1, key);
      continue;
    }
    assert.ok(entry.data.length >= 3, key);
    for (const group of entry.data) {
      assert.ok(group.title && group.rows.length >= 3, key + ' ' + group.title);
    }
    assert.ok(entry.funFacts.length >= 4, key);
    assert.ok(entry.source.startsWith('https://science.nasa.gov/'), key);
  }
});

test('trips from another galaxy end at the exact viewing distance without touching a body', () => {
  try {
    for (const key of ['earth', 'moon', 'phobos', 'proxima-b', 'cancri-55e', 'kelt-9b']) {
      recenterOn(bodies['sombrero-core']);
      const flight = createFlight();
      flight.reset('sombrero-core');
      const target = bodies[key];
      const viewingDistance = target.radius * 2.8;
      flight.startCourse(target, viewingDistance);
      for (let frame = 0; flight.destination && frame < 3600; frame++) {
        flight.advance(noThrust, 1 / 60);
        assert.equal(flight.contactBody, null, key);
        if (systemAt(flight.position) === systemAt(target.position)) {
          const shift = recenterOn(systemAt(target.position));
          if (shift) flight.shiftOrigin(shift);
        }
      }
      assert.equal(flight.viewingBody, target, key);
      assert.ok(Math.abs(flight.position.distanceTo(target.position) / viewingDistance - 1) < 1e-6, key);
    }
  } finally {
    recenterOn(bodies.sun);
  }
});

test('a landed ship finds a route to the parent body from every side of a close moon', () => {
  for (const key of ['mimas', 'enceladus', 'tethys', 'dione', 'phobos', 'io']) {
    const moon = bodies[key];
    const parent = bodies[moon.parent];
    const toParent = parent.position.clone().sub(moon.position).normalize();
    for (const angle of [0, 1, 2, 3, Math.PI]) {
      const flight = createFlight();
      const outward = toParent.clone().applyAxisAngle(new Vector3(0, 1, 0), angle);
      flight.position.copy(moon.position).addScaledVector(outward, moon.radius + moon.clearance + 1e-6);
      flight.startCourse(parent, parent.radius * 6);
      assert.equal(flight.destination, parent, key + ' at ' + angle);
    }
  }
});

function seededDirections(seed) {
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  return () => {
    const height = 2 * random() - 1;
    const angle = 2 * Math.PI * random();
    const width = Math.sqrt(1 - height ** 2);
    return new Vector3(width * Math.cos(angle), height, width * Math.sin(angle));
  };
}

async function loadTerrain(key) {
  const url = new URL('../dist/assets/' + worldAsset(key, 'terrain.bin'), import.meta.url);
  return createRockyTerrain(key, await unpackTerrain(readFileSync(url)));
}

function assertGuidedArrival(flight, from, outward, to, frameRate, terrain = null) {
  const body = bodies[from];
  const target = bodies[to];
  const label = from + ' to ' + to + ' from ' + outward.toArray().map(value => value.toFixed(4)) + ' at ' + frameRate + ' fps';
  recenterOn(systemAt(body.position));
  const height = terrain?.heightAt(outward) ?? 0;
  flight.holdAt(body.position.clone().addScaledVector(outward, body.radius + body.clearance + height + 1e-6), null);
  const viewingDistance = (target.rings?.outer ?? target.accretionDisk?.outer ?? target.radius) * 2.8;
  assert.doesNotThrow(() => flight.startCourse(target, viewingDistance), label);
  for (let frame = 0; flight.destination && frame < 60 * frameRate; frame++) {
    flight.advance(noThrust, 1 / frameRate);
    if (systemAt(flight.position) !== systemAt(target.position)) continue;
    const shift = recenterOn(systemAt(target.position));
    if (shift) flight.shiftOrigin(shift);
  }
  assert.equal(flight.contactBody, null, label);
  assert.equal(flight.viewingBody, target, label);
  assert.ok(Math.abs(flight.position.distanceTo(target.position) / viewingDistance - 1) < 1e-3, label);
  const star = lightSource(target);
  if (!star) return;
  const phase = flight.position.clone().sub(target.position).angleTo(star.position.clone().sub(target.position));
  assert.ok(phase <= MAX_ARRIVAL_PHASE + 1e-3, label);
}

const departureFrameRates = [60, 30, 20, 120];

test('trips from a landed moon reach the parent planet from anywhere on the moon', async () => {
  const direction = seededDirections(7);
  for (const key of ['dione', 'phobos', 'tethys', 'io', 'titan', 'moon', 'enceladus']) {
    const terrain = await loadTerrain(key);
    const flight = createFlight(new Map([[bodies[key], terrain]]));
    for (let i = 0; i < 24; i++) assertGuidedArrival(flight, key, direction(), bodies[key].parent ?? 'earth', departureFrameRates[i % 4], terrain);
  }
});

test('trips that leave a system around its star or black hole arrive without overshooting', () => {
  try {
    const flight = createFlight();
    const targets = ['earth', 'phobos', 'callisto', 'mimas', 'trappist-1e', 'proxima-b', 'kelt-9b', 'sgr-a'];
    for (const from of ['sombrero-core', 'woh-g64', 'r136a1', 'sgr-a']) {
      for (const to of targets) {
        if (to === from) continue;
        for (const rate of [60, 20]) {
          recenterOn(bodies.sun);
          const outward = bodies[from].position.clone().sub(bodies[to].position).normalize();
          assertGuidedArrival(flight, from, outward, to, rate);
        }
      }
    }
  } finally {
    recenterOn(bodies.sun);
  }
});

test('trips from Halley clear its uneven ground at every frame rate', async () => {
  try {
    const direction = seededDirections(77);
    const terrain = await loadTerrain('halley');
    const flight = createFlight(new Map([[bodies.halley, terrain]]));
    const targets = ['earth', 'saturn', 'proxima-b', 'sun', 'jupiter', 'ariel'];
    for (let i = 0; i < 240; i++) assertGuidedArrival(flight, 'halley', direction(), targets[i % targets.length], departureFrameRates[i % 4], terrain);
  } finally {
    recenterOn(bodies.sun);
  }
});

test('cancelling a trip during its departure restores contact with the ground', () => {
  const flight = createFlight();
  const outward = bodies.saturn.position.clone().sub(bodies.titan.position).normalize();
  flight.holdAt(bodies.titan.position.clone().addScaledVector(outward, bodies.titan.radius + bodies.titan.clearance + 1e-6), null);
  flight.startCourse(bodies.saturn);
  for (let frame = 0; frame < 5; frame++) flight.advance(noThrust, 1 / 60);
  flight.cancelCourse();
  const descent = new Vector3();
  for (let frame = 0; !flight.contactBody && frame < 3600; frame++) {
    descent.subVectors(bodies.titan.position, flight.position).normalize().multiplyScalar(500);
    flight.advance(descent, 1 / 60);
  }
  assert.equal(flight.contactBody, bodies.titan);
});

test('forward thrust at the touchdown cruise speed leaves stars, giants and black holes', () => {
  try {
    for (const key of ['sun', 'jupiter', 'trappist-1', 'sgr-a', 'sombrero-core']) {
      const body = bodies[key];
      recenterOn(systemAt(body.position));
      const flight = createFlight();
      const outward = new Vector3(1, .2, .1).normalize();
      flight.holdAt(body.position.clone().addScaledVector(outward, body.radius + body.clearance * 1.0001 + .01), body);
      const descent = outward.clone().multiplyScalar(-Math.max(1, body.clearance * .01));
      for (let frame = 0; !flight.contactBody && frame < 3600; frame++) flight.advance(descent, 1 / 60);
      assert.equal(flight.contactBody, body, key);
      flight.releaseThrust();
      const climb = new Vector3().crossVectors(outward, new Vector3(0, 1, 0)).normalize()
        .addScaledVector(outward, .22).normalize().multiplyScalar(1000 / 3600);
      const contactDistance = flight.position.distanceTo(body.position);
      for (let frame = 0; frame < 600; frame++) {
        flight.advance(climb, 1 / 60);
        assert.equal(flight.contactBody, null, key);
      }
      assert.ok(flight.position.distanceTo(body.position) > contactDistance + .3, key);
    }
  } finally {
    recenterOn(bodies.sun);
  }
});

test('a sight line to the ISS from galaxy distances finishes sampling the terrain', () => {
  const sampleLimit = 5000;
  let samples = 0;
  const heightAt = () => {
    if (++samples > sampleLimit) throw new Error('Terrain sampling did not advance');
    return 0;
  };
  const earthTerrain = { heightAt, minimumHeight: -10, maximumHeight: 10, contactDistance: surfaceContact(heightAt) };
  const terrains = new Map([[bodies.earth, earthTerrain]]);
  const home = createFlight();
  home.reset('iss');
  const direction = new Vector3();
  for (const lightYears of [1000, 4000, 30000, 140000, 3e7]) {
    for (let index = 0; index < 400; index++) {
      const y = 1 - 2 * (index + .5) / 400;
      const angle = index * 2.399963;
      const across = Math.sqrt(1 - y * y);
      const observer = new Vector3(across * Math.cos(angle), y, across * Math.sin(angle)).setLength(lightYears * LIGHT_YEAR);
      direction.subVectors(home.position, observer);
      const distance = direction.length();
      samples = 0;
      firstContact(observer, direction.divideScalar(distance), distance, null, true, terrains);
    }
  }
});

test('liftoff climbs away even when the nose is still turning up from straight down', () => {
  try {
    for (const key of ['sun', 'proxima', 'lhs-1140', 'jupiter', 'hd-189733b', 'kelt-9b', 'sgr-a']) {
      const body = bodies[key];
      recenterOn(systemAt(body.position));
      const outward = new Vector3(1, .2, .1).normalize();
      const level = new Vector3().crossVectors(outward, new Vector3(0, 1, 0)).normalize();
      for (const startDegrees of [-90, -170]) {
        const flight = createFlight();
        flight.holdAt(body.position.clone().addScaledVector(outward, body.radius + body.clearance * 1.0001 + .01), body);
        const descent = outward.clone().multiplyScalar(-Math.max(1, body.clearance * .01));
        for (let frame = 0; !flight.contactBody && frame < 3600; frame++) flight.advance(descent, 1 / 60);
        flight.releaseThrust();
        const contactDistance = flight.position.distanceTo(body.position);
        const thrust = new Vector3();
        for (let frame = 0; frame < 900; frame++) {
          const pitch = Math.min(12, startDegrees + frame * 1.5) * Math.PI / 180;
          thrust.copy(level).multiplyScalar(Math.cos(pitch)).addScaledVector(outward, Math.sin(pitch)).multiplyScalar(1000 / 3600);
          flight.advance(thrust, 1 / 60);
          assert.equal(flight.contactBody, null, key + ' from ' + startDegrees);
          if (frame > 60) assert.ok(flight.position.distanceTo(body.position) > contactDistance + .02, key + ' from ' + startDegrees);
        }
        assert.ok(flight.position.distanceTo(body.position) > contactDistance + .3, key);
      }
    }
  } finally {
    recenterOn(bodies.sun);
  }
});

test('cancelling a guided trip never throws the ship into its destination', () => {
  for (const key of ['moon', 'mars', 'jupiter']) {
    const body = bodies[key];
    for (const progress of [.3, .45, .6, .7, .8, .9, .97]) {
      const flight = createFlight();
      flight.startCourse(body);
      while (flight.destination && flight.courseProgress < progress) flight.advance(noThrust, 1 / 120);
      const start = flight.position.clone();
      const gap = start.distanceTo(body.position) - body.radius - body.clearance;
      flight.cancelCourse();
      assert.ok(flight.driveVelocity.length() <= gap / AUTO_THROTTLE_SECONDS + 1e-6, key + ' at ' + progress);
      for (let frame = 0; frame < 120; frame++) flight.advance(noThrust, 1 / 60);
      assert.equal(flight.contactBody, null, key + ' at ' + progress);
      assert.ok(flight.position.distanceTo(start) < gap / 4, key + ' at ' + progress);
    }
  }
});
