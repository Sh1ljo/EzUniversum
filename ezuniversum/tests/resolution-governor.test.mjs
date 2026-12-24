import assert from 'node:assert/strict';
import test from 'node:test';
import { createResolutionGovernor } from '../dist/resolution-governor.js';

function play(governor, frameSecondsAt, startRatio, seconds) {
  let ratio = startRatio;
  for (let elapsed = 0; elapsed < seconds;) {
    const frame = frameSecondsAt(ratio);
    ratio = governor(frame) ?? ratio;
    elapsed += frame;
  }
  return ratio;
}

test('a 30 fps display cap ends at full resolution and stays there', () => {
  for (const [max, min] of [[1, .6], [1.75, .6]]) {
    const governor = createResolutionGovernor(max, min);
    assert.equal(play(governor, () => 1 / 30, max, 20), max);
    assert.equal(play(governor, () => 1 / 30, max, 120), max);
  }
});

test('a slow graphics card gets a lower resolution, also when frames wait for the display refresh', () => {
  const pixelCost = ratio => ratio ** 2;
  const free = createResolutionGovernor(1, .6);
  assert.ok(play(free, ratio => .036 * pixelCost(ratio), 1, 60) < .8);
  const synced = createResolutionGovernor(1, .6);
  const syncedFrame = ratio => Math.ceil(.028 * pixelCost(ratio) * 60) / 60;
  const ratio = play(synced, syncedFrame, 1, 60);
  assert.ok(ratio < 1 && syncedFrame(ratio) < 1 / 50, String(ratio));
});

test('a very slow graphics card stays near the lowest resolution', () => {
  const governor = createResolutionGovernor(1.75, .6);
  assert.ok(play(governor, ratio => .002 + .06 * ratio ** 2, 1.75, 120) < .7);
});

test('a capped display still lowers resolution when the scene becomes too heavy', () => {
  const governor = createResolutionGovernor(1, .6);
  assert.equal(play(governor, () => 1 / 30, 1, 30), 1);
  assert.ok(play(governor, ratio => Math.max(1 / 30, .07 * ratio ** 2), 1, 60) < 1);
});

test('a fast display never changes resolution', () => {
  const governor = createResolutionGovernor(1.75, .6);
  assert.equal(play(governor, () => 1 / 60, 1.75, 60), 1.75);
});
