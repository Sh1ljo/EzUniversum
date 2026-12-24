import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Quaternion, Vector3 } from '../dist/vendor/three.module.min.js';
import { createRockyTerrain, rockyKeys } from '../dist/rocky-terrain.js';
import { unpackTerrain } from '../dist/terrain-codec.js';
import { worldAsset } from '../dist/world-catalog.js';
import { bodies, createFlight } from '../dist/flight.js';
import { createSurfaceWalk } from '../dist/surface-walk.js';
import { createExpeditionTracker, expeditions } from '../dist/expeditions.js';

const terrains = new Map(await Promise.all(rockyKeys.map(async key => {
  const url = new URL('../dist/assets/' + worldAsset(key, 'terrain.bin'), import.meta.url);
  return [bodies[key], createRockyTerrain(key, await unpackTerrain(readFileSync(url)))];
})));

const dt = 1 / 60;
const noThrust = new Vector3();

function playGuidedStep(flight, tracker, step) {
  const body = bodies[step.body];
  const terrain = terrains.get(body);
  const approach = tracker.approachPosition(step, new Vector3());
  flight.startCourse(body, 0, 0, null, approach);
  for (let frame = 0; flight.destination && frame < 60 * 20; frame++) flight.advance(noThrust, dt);
  assert.equal(flight.destination, null, step.site + ': guidance finished');
  assert.equal(flight.viewingBody, body, step.site + ': arrival hold');
  assert.ok(flight.position.distanceTo(approach) < .001, step.site + ': stopped at approach point');
  assert.equal(tracker.update(), false, step.site + ': held at viewpoint does not complete the step');
  assert.ok(tracker.measureSite(step).distanceKm < .01, step.site + ': approach sits over the site');

  const siteDirection = tracker.siteDirection(step, new Vector3());
  const targetAltitudeKm = step.kind === 'flyby' ? step.altitudeKm * .5 : 0;
  const target = body.position.clone().addScaledVector(siteDirection, body.radius + terrain.heightAt(siteDirection) + targetAltitudeKm);
  const thrust = new Vector3();
  const gap = new Vector3();
  for (let frame = 0; tracker.step === step && frame < 60 * 3000; frame++) {
    gap.subVectors(target, flight.position);
    const speedKmPerSecond = Math.min(50, Math.max(.02, gap.length() * .05));
    thrust.copy(gap).normalize().multiplyScalar(speedKmPerSecond);
    if (step.kind === 'land' && gap.length() < .05) thrust.multiplyScalar(gap.length() * 20);
    flight.advance(thrust, dt);
    tracker.update();
  }
  assert.notEqual(tracker.step, step, step.site + ': manual descent completes the step');
}

function playWalkStep(flight, tracker, step) {
  const body = bodies[step.body];
  const walk = createSurfaceWalk(terrains.get(body), body.radius, body.position, body.gravitationalParameter / body.radius ** 2);
  const heading = new Quaternion();
  assert.ok(walk.enter(flight.position, heading), step.body + ': step out after landing');
  for (let frame = 0; tracker.step === step && frame < 60 * 600; frame++) {
    tracker.update(walk.advance(heading, heading, 0, 1, dt));
  }
  assert.notEqual(tracker.step, step, step.body + ': walking completes the step');
  walk.leave(heading);
}

test('every expedition plays through in sequence on one flight', () => {
  const flight = createFlight(terrains);
  const tracker = createExpeditionTracker(flight, terrains);
  for (const expedition of expeditions) {
    tracker.start(expedition.id);
    while (tracker.step) {
      if (tracker.step.kind === 'walk') playWalkStep(flight, tracker, tracker.step);
      else playGuidedStep(flight, tracker, tracker.step);
    }
    assert.ok(tracker.complete, expedition.id + ': finale reached');
    tracker.stop();
  }
});

const degrees = Math.PI / 180;

function siteOnTurnedWorld(step, phase) {
  const terrain = terrains.get(bodies[step.body]);
  terrain.resetRotation();
  terrain.rotateAboutPole(phase);
  return terrain;
}

test('spinning worlds bring a dark expedition site into daylight while the ship is far away', () => {
  const tracker = createExpeditionTracker(createFlight(terrains), terrains);
  let checked = 0;
  for (const step of expeditions.flatMap(expedition => expedition.steps.filter(entry => entry.site))) {
    const body = bodies[step.body];
    if (!terrains.get(body).spins) continue;
    const farAway = body.position.clone().add(new Vector3(body.radius * 5000, 0, 0));
    for (let phase = 0; phase < 2 * Math.PI; phase += Math.PI / 12) {
      const terrain = siteOnTurnedWorld(step, phase);
      tracker.turnSiteIntoDaylight(step, farAway);
      const height = tracker.sunHeight(step) / degrees;
      assert.ok(height > 24.9 && height < 50.1, step.site + ' at phase ' + phase.toFixed(2) + ': Sun at ' + height.toFixed(1) + '°');
      assert.equal(tracker.isDark(step), false);
      const restored = tracker.siteDirection(step, new Vector3()).applyQuaternion(terrain.inverseRotation);
      const mapped = tracker.siteDirection(step, new Vector3()).applyQuaternion(terrain.rotation.clone().invert());
      assert.ok(restored.distanceTo(mapped) < 1e-9, step.site + ': contact and drawing share one rotation');
      checked++;
    }
    terrains.get(body).resetRotation();
  }
  assert.ok(checked >= 24);
});

test('a world never turns while the ship is near it, and locked moons never turn', () => {
  const tracker = createExpeditionTracker(createFlight(terrains), terrains);
  for (const step of expeditions.flatMap(expedition => expedition.steps.filter(entry => entry.site))) {
    const body = bodies[step.body];
    const terrain = siteOnTurnedWorld(step, terrains.get(body).spins ? 3 : 0);
    const before = terrain.rotation.clone();
    const viewer = body.position.clone().add(new Vector3(body.radius * (terrain.spins ? 400 : 5000), 0, 0));
    assert.equal(tracker.turnSiteIntoDaylight(step, viewer), false, step.site);
    assert.ok(terrain.rotation.equals(before), step.site);
    terrain.resetRotation();
  }
});

test('the landing zone hint applies only low above the site', () => {
  const flight = createFlight(terrains);
  const tracker = createExpeditionTracker(flight, terrains);
  const [flyby, landing] = expeditions.find(expedition => expedition.id === 'curiosity').steps;
  const body = bodies.mars;
  const place = (altitudeKm, offsetKm) => {
    const direction = tracker.siteDirection(landing, new Vector3());
    direction.add(new Vector3(0, offsetKm / body.radius, 0)).normalize();
    flight.position.copy(body.position).addScaledVector(direction, body.radius + terrains.get(body).heightAt(direction) + altitudeKm);
  };
  place(.25, 3);
  assert.equal(tracker.aboveLandingZone(landing), true);
  assert.equal(tracker.aboveLandingZone(flyby), false);
  place(.25, 14);
  assert.equal(tracker.aboveLandingZone(landing), false);
  place(125, 0);
  assert.equal(tracker.aboveLandingZone(landing), false);
});

test('a walk step points back to the landing site before it', () => {
  const tracker = createExpeditionTracker(createFlight(terrains), terrains);
  assert.equal(tracker.siteStep, null);
  tracker.start('apollo-11');
  const [landing] = tracker.expedition.steps;
  assert.equal(tracker.siteStep, landing);
  tracker.stop();
});
