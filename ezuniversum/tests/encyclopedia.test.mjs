import test from 'node:test';
import assert from 'node:assert/strict';
import { encyclopedia, ENCYCLOPEDIA_ORDER } from '../dist/encyclopedia.js';
import { bestNameMatch, normalizeSearchText } from '../dist/text-search.js';
import { worlds } from '../dist/world-catalog.js';

test('search text ignores accents, punctuation styles and hyphens between words', () => {
  assert.equal(normalizeSearchText('Halley’s Comet'), normalizeSearchText("halley's comet"));
  assert.equal(normalizeSearchText('Añañuca'), 'ananuca');
  assert.equal(normalizeSearchText('Wolf–Rayet'), normalizeSearchText('wolf-rayet'));
  assert.equal(normalizeSearchText('K2-18 b'), normalizeSearchText('k2 18 b'));
  assert.ok(normalizeSearchText('K2-18 b').startsWith(normalizeSearchText('k2-')));
  assert.equal(normalizeSearchText('−180 °C'), '-180 °c');
});

test('an exact name wins over earlier entries that mention it', () => {
  const nameOf = key => encyclopedia[key].name;
  for (const key of ENCYCLOPEDIA_ORDER) {
    assert.equal(bestNameMatch(ENCYCLOPEDIA_ORDER, nameOf, normalizeSearchText(nameOf(key))), key);
  }
  assert.equal(bestNameMatch(ENCYCLOPEDIA_ORDER, nameOf, 'tita'), 'titan');
  assert.equal(bestNameMatch(['mars', 'venus'], nameOf, 'no such name'), 'mars');
  assert.equal(bestNameMatch([], nameOf, 'mars'), undefined);
});

test('size comparisons use the flattened volume of the giant planets', () => {
  const volume = key => encyclopedia[key].size.rows.find(([label]) => label === 'Volume')[1];
  assert.equal(volume('jupiter'), '1,320× Earth');
  assert.equal(volume('saturn'), '764× Earth');
  assert.equal(volume('uranus'), '63.1× Earth');
  assert.equal(volume('neptune'), '57.7× Earth');
});

test('generated entries stay readable and match what the surface allows', () => {
  for (const key of ENCYCLOPEDIA_ORDER) {
    const entry = encyclopedia[key];
    const text = JSON.stringify([entry.highlights, entry.data, entry.size]);
    assert.doesNotMatch(text, /undefined|NaN|null|\d(,\d{3}){5}/, key);
    assert.ok(!entry.highlights.some(([label]) => label === 'Gravitational parameter'), key);
  }
  const access = key => encyclopedia[key].data.find(group => group.title === 'Flight').rows.find(([label]) => label === 'Surface access')[1];
  assert.equal(access('k2-18b'), 'Landing on water');
  assert.equal(access('kepler-186f'), 'Landing and walking');
  assert.equal(worlds['k2-18b'].terrain.heightmap, undefined);
});
