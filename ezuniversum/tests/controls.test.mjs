import assert from 'node:assert/strict';
import test from 'node:test';
import { gameKey } from '../dist/controls.js';

test('letter controls follow the typed Latin letter and fall back to the physical key', () => {
  assert.equal(gameKey({ key: 'w', code: 'KeyW' }), 'w');
  assert.equal(gameKey({ key: 'W', code: 'KeyW' }), 'w');
  assert.equal(gameKey({ key: 'z', code: 'KeyW' }), 'z');
  assert.equal(gameKey({ key: ',', code: 'KeyW' }), ',');
  for (const key of ['ц', 'ς', 'њ', 'Process', 'Dead']) assert.equal(gameKey({ key, code: 'KeyW' }), 'w');
  assert.equal(gameKey({ key: 'Escape', code: 'Escape' }), 'escape');
  assert.equal(gameKey({ key: 'é', code: 'Digit2' }), 'é');
  assert.equal(gameKey({}), '');
});
