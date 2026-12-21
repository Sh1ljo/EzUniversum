import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Quaternion, Vector3 } from '../dist/vendor/three.module.min.js';
import { createRockyTerrain, rockyKeys } from '../dist/rocky-terrain.js';
import { worldAsset } from '../dist/world-catalog.js';
import { bodies, createFlight } from '../dist/flight.js';
import { createSurfaceWalk } from '../dist/surface-walk.js';
import { createExpeditionTracker, expeditions } from '../dist/expeditions.js';

const terrains = new Map(rockyKeys.map(key => {
  const url = new URL('../dist/assets/' + worldAsset(key, 'terrain.bin'), import.meta.url);
  return [bodies[key], createRockyTerrain(key, Uint8Array.from(readFileSync(url)).buffer)];
}));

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
