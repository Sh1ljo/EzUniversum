import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { expeditions } from '../dist/expeditions.js';

const guide = readFileSync(new URL('../docs/AGENT-TESTING.md', import.meta.url), 'utf8');
const appSource = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
const launchSource = readFileSync(new URL('../dist/launch.js', import.meta.url), 'utf8');
const runnerSource = readFileSync(new URL('../scripts/browser-test.mjs', import.meta.url), 'utf8');
const worlds = JSON.parse(readFileSync(new URL('../dist/worlds.json', import.meta.url), 'utf8'));

test('agent testing guide lists every body, start, and expedition', () => {
  for (const key of Object.keys(worlds)) {
    assert.ok(guide.includes('| ' + key + ' |'), key + ' row in the bodies table');
  }
  for (const entry of expeditions) {
    assert.ok(guide.includes('`' + entry.id + '`'), entry.id + ' in the expeditions table');
  }
  for (const key of [...Object.keys(worlds).filter(key => worlds[key].orbit), 'iss']) {
    assert.ok(guide.includes('`' + key + '`'), key + ' start location');
  }
});

test('agent testing guide documents the full EZ API surface', () => {
  const methods = [
    'state', 'bodyInfo', 'start', 'reset', 'goTo', 'cancel', 'setCruise', 'hold', 'releaseAll',
    'key', 'steer', 'aimAtBody', 'aimAtSite', 'teleportToBody', 'teleportToSite', 'landAt', 'hover',
    'toggleWalk', 'jump', 'view', 'rearView', 'undock', 'autoDock', 'skipDocking',
    'startExpedition', 'stopExpedition', 'flyToStep', 'step', 'waitFor',
  ];
  const ezBlock = appSource.slice(appSource.indexOf('window.EZ = {'));
  assert.notEqual(ezBlock.indexOf('window.EZ = {'), -1, 'window.EZ assignment present');
  for (const method of methods) {
    assert.ok(guide.includes('EZ.' + method + '('), 'EZ.' + method + ' documented');
    assert.ok(ezBlock.includes(method + ':'), 'EZ.' + method + ' installed');
  }
});

test('test mode wiring stays in place', () => {
  assert.ok(appSource.includes("has('test')"), 'app.js gates EZ behind ?test');
  assert.ok(appSource.includes('window.EZ ='), 'app.js installs window.EZ');
  assert.ok(appSource.includes('applyTestScenario'), 'app.js exports the URL scenario hook');
  assert.ok(launchSource.includes('applyTestScenario'), 'launch.js applies URL scenarios in test mode');
  assert.ok(runnerSource.includes('Runtime.evaluate'), 'runner evaluates EZ calls over CDP');
  assert.ok(runnerSource.includes('captureScreenshot'), 'runner captures screenshots');
});
