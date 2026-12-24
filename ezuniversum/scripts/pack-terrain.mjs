import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { encodeTerrain } from '../dist/terrain-codec.js';

export function packTerrain(bytes) {
  return gzipSync(encodeTerrain(bytes), { level: 9 });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [source, target] = process.argv.slice(2);
  if (!source || !target) {
    console.error('Usage: node scripts/pack-terrain.mjs <raw 16-bit grid> <terrain.bin>');
    process.exit(2);
  }
  const packed = packTerrain(readFileSync(source));
  writeFileSync(target, packed);
  console.log('Wrote ' + target + ', ' + (packed.length / 1e6).toFixed(2) + ' MB');
}
