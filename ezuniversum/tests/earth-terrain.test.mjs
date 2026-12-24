import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Quaternion, Vector3 } from '../dist/vendor/three.module.min.js';
import { createEarthTerrain, earthElevationOffset, earthTerrainAsset, earthTerrainHeight, earthTerrainWidth } from '../dist/earth-terrain.js';
import { bodies, createFlight, firstContact } from '../dist/flight.js';
import { unpackTerrain } from '../dist/terrain-codec.js';
import { createSurfaceWalk } from '../dist/surface-walk.js';

const terrain = createEarthTerrain(await unpackTerrain(readFileSync(earthTerrainAsset)));
const earth = bodies.earth;
const directionAt = (latitude, longitude) => terrain.directionAt(latitude, longitude, new Vector3());
const closeTo = (actual, expected, tolerance) => assert.ok(
  Math.abs(actual - expected) < tolerance, `${actual} differs from ${expected}`);

test('the terrain grid places mountains, sea level and the Adriatic coast in geographic coordinates', () => {
  const himalaya = directionAt(28, 87);
  const adriatic = directionAt(44, 14.7);
  const landingSite = directionAt(44.37, 15.26);
  assert.ok(terrain.heightAt(himalaya) > 5);
  assert.equal(terrain.isWater(himalaya), false);
  assert.equal(terrain.isWater(adriatic), true);
  assert.equal(terrain.heightAt(adriatic), 0);
  assert.equal(terrain.isWater(landingSite), false);
  assert.ok(terrain.heightAt(landingSite) > .15);
  closeTo(terrain.heightAt(directionAt(-83, -180)), terrain.heightAt(directionAt(-83, 180)), 1e-8);
});

test('local hills vary a flat elevation cell and fade into sea-level water', () => {
  const buffer = new ArrayBuffer(earthTerrainWidth * earthTerrainHeight * 2);
  const cells = new DataView(buffer);
  for (let row = 0; row < earthTerrainHeight; row++) {
    for (let column = 0; column < earthTerrainWidth; column++) {
      const elevation = column < earthTerrainWidth / 2 ? earthElevationOffset + 200 : (earthElevationOffset - 10) | 32768;
      cells.setUint16(2 * (row * earthTerrainWidth + column), elevation, true);
    }
  }
  const flat = createEarthTerrain(buffer);
  const height = (longitude) => flat.heightAt(flat.directionAt(0, longitude, new Vector3()));
  const samples = Array.from({ length: 21 }, (_, index) => height(-1.35 + index * .01));
  assert.ok(Math.max(...samples) - Math.min(...samples) > .02);
  assert.ok(height(-.2) > 0);
  assert.equal(height(.2), 0);
  assert.ok(flat.isWater(flat.directionAt(0, .2, new Vector3())));
  assert.ok(!flat.isWater(flat.directionAt(0, -.2, new Vector3())));
  let previous = height(-.2);
  for (let step = 1; step <= 4000; step++) {
    const next = height(-.2 + step * .0001);
    assert.ok(Math.abs(next - previous) < .012);
    previous = next;
  }
});

test('a fast Earth descent hits the sampled rock or sea surface and can lift off again', () => {
  for (const [latitude, longitude] of [[28, 87], [0, -150]]) {
    const radial = directionAt(latitude, longitude);
    const position = radial.clone().setLength(earth.radius + 100);
    const heading = radial.clone().negate();
    const altitude = terrain.heightAt(radial);
    const contact = firstContact(position, heading, 200, null, false, terrain);
    assert.equal(contact.body, earth);
    closeTo(contact.distance, 100 - altitude - earth.clearance, .0001);

    const flight = createFlight(terrain);
    flight.matchMotion(position, heading.clone().multiplyScalar(800));
    flight.advance(new Vector3(), .25);
    assert.equal(flight.contactBody, earth);
    closeTo(flight.position.length(), earth.radius + altitude + earth.clearance, .000002);
    flight.advance(radial.clone().multiplyScalar(10), .05);
    assert.equal(flight.contactBody, null);
    assert.ok(flight.position.length() > earth.radius + altitude + earth.clearance);
  }
});

test('walking keeps the player at eye height and the ship at touchdown', () => {
  const flight = createFlight(terrain);
  const radial = directionAt(44.37, 15.26);
  flight.matchMotion(radial.clone().setLength(earth.radius + 1), radial.clone().multiplyScalar(-10));
  const noThrust = new Vector3();
  for (let frame = 0; frame < 60 && !flight.contactBody; frame++) flight.advance(noThrust, 1 / 60);
  assert.equal(flight.contactBody, earth);
  const shipPosition = flight.position.clone();
  const shipHeading = new Quaternion();
  const walkingHeading = shipHeading.clone();
  const walk = createSurfaceWalk(terrain, earth.radius);
  assert.equal(walk.enter(shipPosition, walkingHeading), true);
  const start = walk.position.clone();
  walk.steer(walkingHeading, .4, -.3);
  const look = walkingHeading.clone();
  walk.advance(walkingHeading, look, 1, 1, 1);
  closeTo(start.distanceTo(walk.position), .0016 * (1 + Math.expm1(-6) / 6), .00002);
  closeTo(walk.position.length(), earth.radius + terrain.heightAt(walk.position) + .0017, 1e-8);
  assert.deepEqual(flight.position.toArray(), shipPosition.toArray());
  walk.leave(walkingHeading);
  assert.equal(walk.active, false);
  assert.deepEqual(walkingHeading.toArray(), shipHeading.toArray());

  const ocean = directionAt(0, -150).multiplyScalar(earth.radius);
  assert.equal(walk.enter(ocean, shipHeading), false);
});

test('walking accelerates and brakes consistently across frame rates', () => {
  const flat = { heightAt: () => 0, isWater: () => false };
  function traverse(hz) {
    const walk = createSurfaceWalk(flat, earth.radius);
    const heading = new Quaternion();
    walk.enter(new Vector3(0, earth.radius, 0), heading);
    const start = walk.position.clone();
    for (let frame = 0; frame < hz; frame++) walk.advance(heading, heading, 1, 0, 1 / hz);
    const release = walk.position.clone();
    for (let frame = 0; frame < hz; frame++) walk.advance(heading, heading, 0, 0, 1 / hz);
    closeTo(start.distanceTo(release), .001334, .000002);
    closeTo(release.distanceTo(walk.position), .000177, .000002);
    return walk.position;
  }
  assert.ok(traverse(30).distanceTo(traverse(120)) < .000001);
});

test('sprint accelerates diagonally and eases back to walking at different frame rates', () => {
  for (const hz of [30, 120]) {
    const flat = { heightAt: () => 0, isWater: () => false };
    const walk = createSurfaceWalk(flat, earth.radius);
    const heading = new Quaternion();
    walk.enter(new Vector3(0, earth.radius, 0), heading);
    function stride(sprint, frames) {
      const start = walk.position.clone();
      for (let frame = 0; frame < frames; frame++) walk.advance(heading, heading, 1, 1, 1 / hz, sprint);
      return walk.position.distanceTo(start);
    }
    closeTo(stride(true, hz), .004002, .000002);
    closeTo(stride(true, hz), .0048, .000003);
    const firstWalkStep = stride(false, 1) * hz;
    assert.ok(firstWalkStep > .0016 && firstWalkStep < .0048);
    stride(false, hz);
    closeTo(stride(false, hz), .0016, .000002);
  }
});

test('jumps follow local gravity, land once and reset when boarding midair', () => {
  const flat = { heightAt: () => 0, isWater: () => false };
  for (const body of [earth, bodies.pluto, bodies.deimos]) {
    const gravity = body.gravitationalParameter / body.radius ** 2;
    const walk = createSurfaceWalk(flat, body.radius, body.position, gravity);
    const heading = new Quaternion();
    const ship = body.position.clone().add(new Vector3(0, body.radius, 0));
    const descent = Math.max(.0005, gravity);
    const timeToPeak = .003 / descent;
    assert.equal(walk.jump(), false);
    walk.enter(ship, heading);
    const ground = walk.position.distanceTo(body.position);
    for (const frames of [10, 120]) {
      assert.equal(walk.jump(), true);
      for (let i = 0; i < frames; i++) walk.advance(heading, heading, 0, 0, timeToPeak / frames);
      closeTo(walk.position.distanceTo(body.position) - ground, .003 ** 2 / (2 * descent), .000001);
      assert.equal(walk.jump(), false);
      walk.advance(heading, heading, 0, 0, timeToPeak + .001);
      closeTo(walk.position.distanceTo(body.position), ground, .000001);
    }
    assert.equal(walk.jump(), true);
    walk.advance(heading, heading, 1, 0, .1);
    walk.leave(heading);
    walk.enter(ship, heading);
    closeTo(walk.position.distanceTo(body.position), ground, .000001);
    assert.equal(walk.jump(), true);
  }
});

test('jumping along a slope lands on dry terrain even when pressing toward water', () => {
  const hill = { heightAt: point => -.5 * point.z, isWater: point => point.z < -.001 };
  const walk = createSurfaceWalk(hill, earth.radius);
  const heading = new Quaternion();
  walk.enter(new Vector3(0, earth.radius, 0), heading);
  walk.jump();
  for (let i = 0; i < 120; i++) walk.advance(heading, heading, 1, 0, 1 / 60);
  assert.ok(walk.position.z >= -.001 && walk.position.z < -.0009);
  closeTo(walk.position.length(), earth.radius + hill.heightAt(walk.position) + .0017, 1e-8);
  assert.equal(walk.jump(), true);
});

test('a hillside stride follows the slope and stops at the waterline', () => {
  const hill = { heightAt: point => -.6 * point.z, isWater: point => point.z < -.004 };
  const walk = createSurfaceWalk(hill, earth.radius);
  const heading = new Quaternion();
  walk.enter(new Vector3(0, earth.radius, 0), heading);
  const start = walk.position.clone();
  walk.advance(heading, heading, 1, 0, 1);
  closeTo(walk.position.distanceTo(start), .001334, .000002);
  assert.ok(walk.position.y > start.y);
  for (let frame = 0; frame < 240; frame++) walk.advance(heading, heading, 1, 0, 1 / 60);
  assert.ok(walk.position.z >= -.004 && walk.position.z < -.00395);
  closeTo(walk.position.length(), earth.radius + hill.heightAt(walk.position) + .0017, 1e-8);
});
