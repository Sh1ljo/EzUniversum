import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import test from 'node:test';
import { catalogOrder, mapFile, rockyKeys, worldAsset, worldOrder, worlds } from '../dist/world-catalog.js';

test('catalog entries select the shipped globe, ground and terrain assets', () => {
  const size = file => statSync(new URL('../dist/assets/' + file, import.meta.url)).size;
  for (const key of worldOrder) {
    if (!worlds[key].photosphere && !worlds[key].blackHole) assert.ok(size(mapFile(key)) > 0, key);
    if (worlds[key].detailMap) assert.ok(size(worlds[key].detailMap) > 0, key);
  }
  for (const key of rockyKeys) {
    assert.ok(size(worldAsset(key, 'ground.jpg')) > 0, key);
    assert.ok(size(worldAsset(key, 'terrain.bin')) > 0, key);
  }
});

test('a circular-orbit planet and its moon register from catalog data in parent-first order', () => {
  const planet = { ...worlds.mars, orbit: { distanceAU: 2.8, longitudeDegrees: 110 } };
  const satellite = { ...worlds.phobos, parent: 'aster' };
  const definitions = { testmoon: satellite, aster: planet };
  assert.deepEqual(catalogOrder(definitions), ['aster', 'testmoon']);
  assert.throws(() => catalogOrder({ aster: { ...planet, orbit: { distanceAU: -1, longitudeDegrees: 0 } } }), /aster.*orbit/);
  assert.throws(() => catalogOrder({ aster: { ...planet, terrain: { profile: 'unknown', seed: 1 } } }), /aster.*terrain/);
  assert.throws(() => catalogOrder({ testmoon: satellite }), /unknown parent/);
});

test('every body that cannot be landed on defines the distance that holds the ship off', () => {
  for (const key of worldOrder) {
    if (worlds[key].landable === false) assert.ok(worlds[key].clearance >= 1000, key);
  }
});
