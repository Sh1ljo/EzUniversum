import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { packTerrain } from '../scripts/pack-terrain.mjs';
import { decodeTerrain, encodeTerrain, unpackTerrain } from '../dist/terrain-codec.js';
import { rockyKeys, worldAsset } from '../dist/world-catalog.js';

test('packing keeps every sample of each grid layout, including extreme steps', async () => {
  for (const byteLength of [2073600, 2204672, 162368]) {
    const bytes = new Uint8Array(byteLength);
    let state = byteLength;
    for (let index = 0; index < bytes.length; index++) {
      state = Math.imul(state, 1103515245) + 12345 | 0;
      bytes[index] = index % 4096 < 64 ? 255 * (index >> 1 & 1) : state >>> 24;
    }
    assert.ok(Buffer.from(await unpackTerrain(packTerrain(bytes))).equals(Buffer.from(bytes)), String(byteLength));
  }
});

test('every shipped terrain file unpacks to a known grid and encodes back to the same planes', async () => {
  for (const key of ['earth', ...rockyKeys]) {
    const packed = readFileSync(new URL('../dist/assets/' + worldAsset(key, 'terrain.bin'), import.meta.url));
    const bytes = new Uint8Array(await unpackTerrain(packed));
    assert.ok(packed.length < bytes.length * .65, key);
    assert.deepEqual(decodeTerrain(encodeTerrain(bytes)), bytes, key);
  }
});

test('an unknown grid size and a damaged file are reported', async () => {
  assert.throws(() => encodeTerrain(new Uint8Array(100)), /unexpected grid size/);
  const packed = packTerrain(new Uint8Array(162368));
  await assert.rejects(unpackTerrain(packed.subarray(0, packed.length - 20)));
});
