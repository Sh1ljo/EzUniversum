import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Quaternion, Vector3 } from '../dist/vendor/three.module.min.js';
import { createRockyTerrain, rockyKeys } from '../dist/rocky-terrain.js';
import { unpackTerrain } from '../dist/terrain-codec.js';
import { worldAsset } from '../dist/world-catalog.js';
import { bodies, createFlight, firstContact, recenterOn, systemAt } from '../dist/flight.js';
import { createSurfaceWalk } from '../dist/surface-walk.js';
import { gearMounts, gearClearance, shipModelKmPerUnit } from '../dist/ship.js';
import { createExpeditionTracker, expeditions } from '../dist/expeditions.js';

const terrains = new Map(await Promise.all(rockyKeys.map(async key => {
  const url = new URL('../dist/assets/' + worldAsset(key, 'terrain.bin'), import.meta.url);
  return [bodies[key], createRockyTerrain(key, await unpackTerrain(readFileSync(url)))];
})));

function directionAt(terrain, latitude, longitude) {
  const lat = latitude * Math.PI / 180;
  const lon = longitude * Math.PI / 180;
  return new Vector3(Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon))
    .applyQuaternion(terrain.rotation);
}

function landAt(flight, body, direction) {
  const start = body.position.clone().addScaledVector(direction, body.radius + 55);
  flight.matchMotion(start, direction.clone().multiplyScalar(-750));
  flight.advance(new Vector3(), .15);
  assert.equal(flight.contactBody, body);
}

test('New Horizons measures altitude above local relief and advances from Pluto to Charon', () => {
  const body = bodies.pluto;
  const terrain = terrains.get(body);
  const flight = createFlight(terrains);
  const progress = createExpeditionTracker(flight, terrains);
  progress.start('new-horizons');
  const direction = progress.siteDirection(progress.step, new Vector3());
  const surfaceRadius = body.radius + terrain.heightAt(direction);
  for (const altitude of [12500.001, 12499.999]) {
    flight.position.copy(body.position).addScaledVector(direction, surfaceRadius + altitude);
    const reading = progress.measureSite(progress.step);
    assert.ok(reading.distanceKm < .01);
    assert.ok(Math.abs(reading.altitudeKm - altitude) < .00001);
    assert.equal(progress.update(), altitude < 12500);
  }
  assert.equal(progress.step.body, 'charon');
  const charonSite = progress.siteDirection(progress.step, new Vector3());
  flight.position.copy(bodies.charon.position).addScaledVector(charonSite, bodies.charon.radius + 100);
  assert.equal(progress.update(), true);
  assert.ok(progress.complete);
});

test('Apollo 11 counts backtracking, travel after boarding, and forward motion during jumps toward 60 m', () => {
  const body = bodies.moon;
  const terrain = terrains.get(body);
  const flight = createFlight(terrains);
  const progress = createExpeditionTracker(flight, terrains);
  progress.start('apollo-11');
  const site = progress.siteDirection(progress.step, new Vector3());
  const east = new Vector3(0, 1, 0).applyQuaternion(terrain.rotation).cross(site).normalize();
  landAt(flight, body, site.clone().applyAxisAngle(east.clone().cross(site), 25 / body.radius));
  assert.ok(progress.surfaceDistance(progress.step, flight.position) > 24);
  assert.equal(progress.update(), false);
  landAt(flight, body, site.clone().applyAxisAngle(east.clone().cross(site), 15 / body.radius));
  assert.equal(progress.update(), true);
  assert.equal(progress.step.kind, 'walk');

  const walk = createSurfaceWalk(terrain, body.radius, body.position, body.gravitationalParameter / body.radius ** 2);
  const heading = new Quaternion();
  assert.ok(walk.enter(flight.position, heading));
  assert.ok(walk.jump());
  for (let frame = 0; frame < 240; frame++) {
    assert.equal(progress.update(walk.advance(heading, heading, 0, 0, 1 / 60)), false);
  }
  assert.equal(progress.walkedMeters, 0);

  const stepOut = walk.position.clone();
  for (const direction of [1, -1]) {
    for (let frame = 0; frame < 15 * 60; frame++) {
      assert.equal(progress.update(walk.advance(heading, heading, direction, 0, 1 / 60)), false);
    }
  }
  assert.ok(walk.position.distanceTo(stepOut) < .003);
  const walkedMeters = progress.walkedMeters;
  assert.ok(walkedMeters > 45 && walkedMeters < 49);
  walk.leave(heading);
  assert.equal(progress.update(), false);
  assert.equal(progress.walkedMeters, walkedMeters);
  assert.ok(walk.enter(flight.position, heading));
  assert.ok(walk.jump());
  for (let frame = 0; frame < 60; frame++) {
    assert.equal(progress.update(walk.advance(heading, heading, 1, 0, 1 / 60)), false);
  }
  assert.ok(progress.walkedMeters > walkedMeters + 1);
  for (let frame = 0; !progress.complete && frame < 10 * 60; frame++) {
    progress.update(walk.advance(heading, heading, 1, 0, 1 / 60));
  }
  assert.ok(progress.complete);
  assert.equal(progress.walkedMeters, 60);
  progress.start('apollo-11');
  assert.equal(progress.walkedMeters, 0);
});

for (const id of ['huygens', 'curiosity']) {
  test(id + ' checks descent and landing limits before advancing', () => {
    const flight = createFlight(terrains);
    const progress = createExpeditionTracker(flight, terrains);
    progress.start(id);
    const entry = progress.step;
    const body = bodies[entry.body];
    const terrain = terrains.get(body);
    const site = progress.siteDirection(entry, new Vector3());
    const axis = new Vector3(0, 1, 0).cross(site).normalize();
    const outside = site.clone().applyAxisAngle(axis, (entry.rangeKm + 1) / body.radius);
    flight.position.copy(body.position).addScaledVector(outside, body.radius + terrain.heightAt(outside) + 10);
    assert.ok(progress.measureSite(entry).distanceKm > entry.rangeKm);
    assert.equal(progress.update(), false);
    flight.position.copy(body.position).addScaledVector(site, body.radius + terrain.heightAt(site) + entry.altitudeKm + 1);
    assert.ok(progress.measureSite(entry).altitudeKm > entry.altitudeKm);
    assert.equal(progress.update(), false);
    flight.position.addScaledVector(site, -2);
    assert.equal(progress.update(), true);
    assert.equal(progress.step.kind, 'land');
    landAt(flight, body, progress.siteDirection(progress.step, new Vector3()));
    assert.equal(progress.update(), true);

    if (id === 'curiosity') {
      assert.equal(progress.step.kind, 'walk');
      const walk = createSurfaceWalk(terrain, body.radius, body.position);
      const heading = new Quaternion();
      assert.ok(walk.enter(flight.position, heading));
      for (let frame = 0; !progress.complete && frame < 4 * 60; frame++) {
        progress.update(walk.advance(heading, heading, 1, 0, 1 / 60));
      }
      assert.equal(progress.walkedMeters, 4.5);
    }
    assert.ok(progress.complete);
  });
}

test('expedition sites sit on their mapped features', () => {
  const mars = terrains.get(bodies.mars);
  const curiosity = expeditions.find(entry => entry.id === 'curiosity');
  const progress = createExpeditionTracker(createFlight(terrains), terrains);
  const bradbury = mars.heightAt(progress.siteDirection(curiosity.steps[1], new Vector3()));
  const mountSharp = mars.heightAt(directionAt(mars, -5.08, 137.85));
  assert.ok(bradbury < -3.5);
  assert.ok(mountSharp - bradbury > 2);
  for (const entry of expeditions) {
    for (const step of entry.steps) {
      assert.ok(terrains.has(bodies[step.body]), entry.name + ' visits a body with terrain');
      if (step.kind !== 'walk') assert.ok(step.site && Number.isFinite(step.latitude) && Number.isFinite(step.longitude) && step.rangeKm > 0);
    }
  }
});

test('Dawn lands beside Cerealia Facula on the mapped Occator crater floor', () => {
  const body = bodies.ceres;
  const terrain = terrains.get(body);
  const flight = createFlight(terrains);
  const progress = createExpeditionTracker(flight, terrains);
  progress.start('dawn');
  const site = progress.siteDirection(progress.step, new Vector3());
  const southernWall = directionAt(terrain, 17, 239);
  assert.ok(terrain.heightAt(southernWall) - terrain.heightAt(site) > 1);
  assert.ok(terrain.heightAt(directionAt(terrain, -89, 0)) < -20);

  flight.position.copy(progress.approachPosition(progress.step, new Vector3()));
  assert.ok(Math.abs(progress.measureSite(progress.step).altitudeKm - 1.2) < .001);
  assert.equal(progress.update(), false);
  landAt(flight, body, southernWall);
  assert.equal(progress.update(), false);
  landAt(flight, body, site);
  assert.equal(progress.update(), true);
  assert.ok(progress.complete);
});

test('guided expedition approaches recover from a far-side orbit or touchdown and stop over the site', () => {
  for (const expedition of expeditions) {
    for (const step of expedition.steps.filter(step => step.kind !== 'walk')) {
      const body = bodies[step.body];
      const flight = createFlight(terrains);
      const progress = createExpeditionTracker(flight, terrains);
      const radial = progress.siteDirection(step, new Vector3());
      const approach = progress.approachPosition(step, new Vector3());
      if (step.kind === 'land') landAt(flight, body, radial.clone().negate());
      else flight.matchMotion(body.position.clone().addScaledVector(radial, -2 * body.radius), new Vector3());
      flight.startCourse(body, 0, 0, null, approach);
      const noThrust = new Vector3();
      for (let frame = 0; flight.destination && frame < 60 * 12; frame++) flight.advance(noThrust, 1 / 60);
      assert.equal(flight.viewingBody, body, step.site);
      assert.ok(flight.position.distanceTo(approach) < .001, step.site);
      const { distanceKm, altitudeKm } = progress.measureSite(step);
      assert.ok(distanceKm < .01, step.site);
      const approachAltitudeKm = step.kind === 'flyby' ? step.altitudeKm + 1 : 1.2;
      assert.ok(Math.abs(altitudeKm - approachAltitudeKm) < .001, step.site);
    }
  }
});

test('global relief places Olympus Mons, Hellas, Maxwell Montes and Copernicus in their mapped locations', () => {
  const mars = terrains.get(bodies.mars);
  const venus = terrains.get(bodies.venus);
  assert.ok(mars.heightAt(directionAt(mars, 18.65, -133.8)) > 18);
  assert.ok(mars.heightAt(directionAt(mars, -42, 70)) < -6);
  assert.ok(venus.heightAt(directionAt(venus, 65, 3)) > 7);
  const moon = terrains.get(bodies.moon);
  const floor = moon.heightAt(directionAt(moon, 10.1, -20.08));
  const rim = moon.heightAt(directionAt(moon, 11.15, -20.08));
  assert.ok(rim - floor > 2);
});

test('assisted descent carries approach speed and forward thrust builds before liftoff ends', () => {
  const noThrust = new Vector3();
  for (const key of ['venus', 'mars', 'moon', 'europa', 'phobos']) {
    const body = bodies[key];
    const terrain = terrains.get(body);
    const radial = directionAt(terrain, 18.65, -133.8);
    const tangent = new Vector3(0, 1, 0).cross(radial).normalize();
    const approachSpeed = key === 'phobos' ? .65 : 3.4;
    const descent = radial.clone().negate().addScaledVector(tangent, .1).setLength(approachSpeed);
    const thrust = tangent.clone().addScaledVector(radial, .22).setLength(1000 / 3600);
    const relative = new Vector3();
    const velocity = new Vector3();
    const height = body.radius + terrain.heightAt(radial) + body.clearance + approachSpeed;
    for (const seconds of [1 / 120, 1 / 30]) {
      const flight = createFlight(terrains);
      flight.matchMotion(body.position.clone().addScaledVector(radial, height), descent);
      let speedBeforeAssist = approachSpeed;
      let wasLanding = false;
      for (let elapsed = 0; elapsed < 4 && !flight.contactBody; elapsed += seconds) {
        flight.advance(noThrust, seconds);
        const speed = velocity.addVectors(flight.driveVelocity, flight.driftVelocity).length();
        if (flight.landingBody) {
          if (!wasLanding) assert.ok(speed > speedBeforeAssist * .8, key);
          else assert.ok(speed <= speedBeforeAssist, key);
          wasLanding = true;
        }
        speedBeforeAssist = speed;
        relative.subVectors(flight.position, body.position);
        assert.ok(relative.length() - body.radius - terrain.heightAt(relative) - body.clearance > -.00001, key);
      }
      assert.equal(wasLanding, true, key);
      assert.equal(flight.contactBody, body, key);
      assert.equal(flight.driveVelocity.length(), 0, key);
      const parked = flight.position.clone();

      flight.advance(thrust, seconds);
      assert.equal(flight.liftoffBody, body, key);
      assert.ok(flight.position.clone().sub(parked).dot(radial) > 0, key);
      assert.equal(flight.driveVelocity.length(), 0, key);
      let easedForward = false;
      for (let elapsed = seconds; elapsed < 1.5; elapsed += seconds) {
        flight.advance(thrust, seconds);
        assert.equal(flight.contactBody, null, key);
        if (flight.liftoffBody && flight.driveVelocity.dot(tangent) > .025) easedForward = true;
      }
      assert.equal(easedForward, true, key);
      assert.equal(flight.liftoffBody, null, key);
      assert.ok(flight.position.clone().sub(parked).dot(radial) > .032, key);
    }
  }
});

function poweredFlight(key, altitude, pitchDegrees, kmPerHour, seconds) {
  const body = bodies[key];
  const terrain = terrains.get(body);
  const radial = directionAt(terrain, 18.65, -133.8);
  const tangent = new Vector3(0, 1, 0).cross(radial).normalize();
  const flight = createFlight(terrains);
  flight.matchMotion(body.position.clone().addScaledVector(radial, body.radius + terrain.heightAt(radial) + body.clearance + altitude), new Vector3());
  const relative = new Vector3();
  const up = new Vector3();
  const thrust = new Vector3();
  const pitch = pitchDegrees * Math.PI / 180;
  let lowest = Infinity;
  let assistAltitude = null;
  for (let elapsed = 0; elapsed < seconds && !flight.contactBody; elapsed += 1 / 60) {
    relative.subVectors(flight.position, body.position);
    const gap = relative.length() - body.radius - terrain.heightAt(relative) - body.clearance;
    up.copy(relative).normalize();
    thrust.copy(tangent).projectOnPlane(up).normalize().multiplyScalar(Math.cos(pitch))
      .addScaledVector(up, Math.sin(pitch)).multiplyScalar(kmPerHour / 3600);
    const wasLanding = flight.landingBody;
    flight.advance(thrust, 1 / 60);
    if (flight.landingBody && !wasLanding) assistAltitude = gap;
    relative.subVectors(flight.position, body.position);
    lowest = Math.min(lowest, relative.length() - body.radius - terrain.heightAt(relative) - body.clearance);
  }
  return { flight, body, lowest, assistAltitude };
}

test('level powered flight close to the ground holds altitude instead of landing', () => {
  for (const key of ['moon', 'mars', 'mercury', 'europa', 'ceres']) {
    for (const kmPerHour of [1000, 28000]) {
      const { flight, lowest } = poweredFlight(key, .3, 0, kmPerHour, 20);
      assert.equal(flight.landingBody, null, key);
      assert.equal(flight.contactBody, null, key);
      assert.ok(lowest > -1e-5, key);
    }
  }
});

test('a shallow powered descent skims the terrain and a steep one lands close to the ground', () => {
  for (const key of ['moon', 'mars', 'pluto', 'titan']) {
    const shallow = poweredFlight(key, 4, -10, 5000, 30);
    assert.equal(shallow.flight.contactBody, null, key);
    assert.ok(shallow.lowest > -1e-5, key);
    const steep = poweredFlight(key, 4, -30, 5000, 30);
    assert.equal(steep.flight.contactBody, steep.body, key);
    assert.ok(steep.assistAltitude > 0 && steep.assistAltitude <= .45, key);
  }
});

for (const key of rockyKeys) {
  test(key + ' supports terrain contact, walking at eye height, and liftoff at its world position', (context) => {
    const body = bodies[key];
    recenterOn(systemAt(body.position));
    context.after(() => recenterOn(bodies.sun));
    const terrain = terrains.get(body);
    const radial = directionAt(terrain, 18.65, -133.8);
    const start = body.position.clone().addScaledVector(radial, body.radius + 55);
    const inward = radial.clone().negate();
    const relative = new Vector3();
    const ground = terrain.heightAt(radial);
    const hit = firstContact(start, inward, 100, null, false, terrains);
    assert.equal(hit.body, body);
    assert.ok(Math.abs(hit.distance - (55 - ground - body.clearance)) < .0001);

    const flight = createFlight(terrains);
    flight.matchMotion(start, inward.clone().multiplyScalar(750));
    flight.advance(new Vector3(), .15);
    assert.equal(flight.contactBody, body);
    const ship = flight.position.clone();
    const walk = createSurfaceWalk(terrain, body.radius, body.position);
    const heading = new Quaternion();
    if (terrain.isWater(radial)) {
      assert.equal(ground, 0);
      assert.ok(!walk.enter(ship, heading));
      return;
    }
    assert.ok(walk.enter(ship, heading));
    for (const mount of gearMounts) {
      const foot = new Vector3(mount.x, -gearClearance, mount.z).multiplyScalar(shipModelKmPerUnit)
        .applyQuaternion(walk.shipOrientation).add(walk.parkedPosition).sub(body.position);
      const gap = foot.length() - body.radius - terrain.heightAt(foot);
      assert.ok(Math.abs(gap) < .00004, key + ' pad clearance in meters ' + gap * 1000);
    }
    const stepOut = walk.position.clone();
    for (let frame = 0; frame < 60; frame++) walk.advance(heading, heading, 1, 0, 1 / 60);
    assert.ok(walk.position.distanceTo(stepOut) > .001);
    relative.subVectors(walk.position, body.position);
    assert.ok(Math.abs(relative.length() - body.radius - terrain.heightAt(relative) - .0017) < 1e-6);
    assert.deepEqual(flight.position, ship);
    const fixed = terrain.rotation.clone();
    terrain.advanceRotation(relative, body.radius, 5400);
    assert.deepEqual(terrain.rotation, fixed);
    walk.leave(heading);
    flight.advance(radial.clone().multiplyScalar(5), .1);
    assert.equal(flight.liftoffBody, body);
    assert.ok(flight.position.distanceTo(body.position) > ship.distanceTo(body.position));
  });
}

test('after a powered approach the ground stops sliding under the ship', () => {
  for (const key of ['mercury', 'moon', 'mars']) {
    const body = bodies[key];
    const flight = createFlight(terrains);
    flight.reset(key);
    const aim = body.position.clone().sub(flight.position).normalize().applyAxisAngle(new Vector3(0, 1, 0), .3);
    const altitude = () => flight.position.distanceTo(body.position) - body.radius;
    for (let frame = 0; frame < 3600 && altitude() > 10; frame++) flight.advance(aim.clone().multiplyScalar(1e6), 1 / 60);
    assert.ok(altitude() > 5 && !flight.contactBody, key);
    for (let frame = 0; frame < 120; frame++) flight.advance(new Vector3(), 1 / 60);
    const up = flight.position.clone().sub(body.position).normalize();
    const falling = -flight.driftVelocity.dot(up);
    const sideways = flight.driftVelocity.clone().addScaledVector(up, falling).length();
    assert.ok(sideways < .03, key + ' sideways ' + sideways);
    assert.ok(falling > .1, key + ' falling ' + falling);
  }
});

test('planets stop turning near their surface and orbits above it keep their speed', async () => {
  const body = bodies.mars;
  const marsUrl = new URL('../dist/assets/' + worldAsset('mars', 'terrain.bin'), import.meta.url);
  const terrain = createRockyTerrain('mars', await unpackTerrain(readFileSync(marsUrl)));
  const up = new Vector3(0, 0, 1);
  for (const [altitudeKm, turns] of [[60, false], [200, true]]) {
    terrain.resetRotation();
    const before = terrain.rotation.clone();
    terrain.advanceRotation(up.clone().multiplyScalar(body.radius + altitudeKm), body.radius, 60);
    assert.equal(terrain.rotation.angleTo(before) > 1e-6, turns, altitudeKm + ' km');
  }
  terrain.resetRotation();
  const flight = createFlight(terrains);
  const orbitAltitudeKm = body.radius * .05;
  const radius = body.radius + body.clearance + orbitAltitudeKm;
  flight.matchMotion(body.position.clone().addScaledVector(up, radius), new Vector3(1, 0, 0));
  flight.advance(new Vector3(), 1);
  assert.ok(Math.abs(flight.driftVelocity.x - 1) < .02);
});
