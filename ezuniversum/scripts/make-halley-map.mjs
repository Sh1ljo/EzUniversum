import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { packTerrain } from './pack-terrain.mjs';

const surfaceWidth = 2048;
const surfaceHeight = 1024;
const globeWidth = 360;
const globeHeight = 180;
const detailSize = 128;
const groundSize = 256;
const meanRadiusKm = 5.5;
const elevationOffset = 12000;

let state = 19860313;
const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;

function gaussian() {
  return Math.sqrt(-2 * Math.log(Math.max(1e-7, random()))) * Math.cos(Math.PI * 2 * random());
}

function hash3(ix, iy, iz, salt = 0) {
  let h = Math.imul(ix, 0x8da6b343) ^ Math.imul(iy, 0xd8163841) ^ Math.imul(iz, 0xcb1ab31f) ^ salt;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h ^= h >>> 15;
  return (h & 0xffff) / 65535;
}

function noise3(x, y, z, salt = 0) {
  x += 2048;
  y += 2048;
  z += 2048;
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const sz = fz * fz * (3 - 2 * fz);
  const a0 = hash3(ix, iy, iz, salt);
  const b0 = hash3(ix + 1, iy, iz, salt);
  const c0 = hash3(ix, iy + 1, iz, salt);
  const d0 = hash3(ix + 1, iy + 1, iz, salt);
  const a1 = hash3(ix, iy, iz + 1, salt);
  const b1 = hash3(ix + 1, iy, iz + 1, salt);
  const c1 = hash3(ix, iy + 1, iz + 1, salt);
  const d1 = hash3(ix + 1, iy + 1, iz + 1, salt);
  const lo = (a0 + (b0 - a0) * sx) * (1 - sy) + (c0 + (d0 - c0) * sx) * sy;
  const hi = (a1 + (b1 - a1) * sx) * (1 - sy) + (c1 + (d1 - c1) * sx) * sy;
  return lo + (hi - lo) * sz;
}

function fbm3(x, y, z, octaves, salt = 0) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise3(x * freq, y * freq, z * freq, salt + i * 97);
    norm += amp;
    amp *= 0.5;
    freq *= 2.07;
  }
  return sum / norm;
}

function ridged3(x, y, z, octaves, salt = 1000) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    const n = noise3(x * freq, y * freq, z * freq, salt + i * 131);
    const r = 1 - Math.abs(n * 2 - 1);
    sum += amp * r * r;
    norm += amp;
    amp *= 0.5;
    freq *= 2.13;
  }
  return sum / norm;
}

function unitVec(x, y, z) {
  const len = Math.hypot(x, y, z) || 1;
  return { x: x / len, y: y / len, z: z / len };
}

const pits = Array.from({ length: 68 }, (_, i) => {
  const y = random() * 2 - 1;
  const angle = random() * Math.PI * 2;
  const r = Math.sqrt(1 - y * y);
  const size = i < 12 ? 0.14 + 0.13 * random() : 0.03 + 0.10 * random() ** 1.8;
  return {
    x: Math.cos(angle) * r,
    y,
    z: Math.sin(angle) * r,
    size,
    depth: i < 12 ? 0.14 + 0.08 * random() : 0.07 + 0.08 * random(),
    flat: i < 18,
  };
});

export const halleyVents = [
  unitVec(0.82, 0.24, 0.52),
  unitVec(0.55, -0.35, -0.76),
  unitVec(-0.74, 0.36, 0.57),
  unitVec(-0.38, -0.62, 0.68),
  unitVec(0.18, 0.85, -0.49),
  unitVec(-0.88, -0.22, -0.42),
  unitVec(0.32, -0.78, 0.54),
].map((v, i) => ({ ...v, size: 0.075 + 0.035 * ((i * 37 % 10) / 10) }));

const facets = Array.from({ length: 18 }, () => {
  const y = random() * 2 - 1;
  const angle = random() * Math.PI * 2;
  const r = Math.sqrt(1 - y * y);
  return { x: Math.cos(angle) * r, y, z: Math.sin(angle) * r, weight: 0.5 + 0.5 * random() };
});

function sampleShape(x, y, z) {
  const bendY = y - 0.14 * (x * x - 0.35);
  const bendZ = z + 0.09 * x;
  const lobeScale = x > 0 ? 1.0 + 0.06 * x : 1.0 + 0.02 * x;
  const waist = 1.0 - 0.14 * Math.exp(-(((x + 0.14) / 0.28) ** 2));
  const ax = 7.65;
  const ay = 4.25 * lobeScale * waist;
  const az = 3.98 * lobeScale * waist;
  const baseR = 1 / Math.sqrt((x / ax) ** 2 + (bendY / ay) ** 2 + (bendZ / az) ** 2);

  let nearestFacet = -1;
  let secondFacet = -1;
  for (const f of facets) {
    const d = x * f.x + y * f.y + z * f.z;
    if (d > nearestFacet) {
      secondFacet = nearestFacet;
      nearestFacet = d;
    } else if (d > secondFacet) {
      secondFacet = d;
    }
  }
  const facetWall = Math.tanh((nearestFacet - secondFacet) * 7.5);
  const warpX = x + 0.09 * (fbm3(x * 3.5, y * 3.5, z * 3.5, 3, 21) - 0.5);
  const warpY = y + 0.09 * (fbm3(x * 3.5, y * 3.5, z * 3.5, 3, 53) - 0.5);
  const warpZ = z + 0.09 * (fbm3(x * 3.5, y * 3.5, z * 3.5, 3, 89) - 0.5);
  const warpLen = Math.hypot(warpX, warpY, warpZ) || 1;
  const wx = warpX / warpLen, wy = warpY / warpLen, wz = warpZ / warpLen;

  const strata = Math.sin((x * 1.8 + bendY * 2.4 - bendZ * 1.1) * 6.5 + 2.5 * fbm3(x * 2, y * 2, z * 2, 3, 41));
  const hills = fbm3(x * 2.7, y * 2.7, z * 2.7, 5, 77) - 0.5;
  const ridges = ridged3(x * 4.6, y * 4.6, z * 4.6, 5, 303) - 0.35;
  const fineRock = fbm3(x * 16.0, y * 16.0, z * 16.0, 4, 811) - 0.5;

  let pitOffset = 0;
  let occlusion = 0;
  let rimExposure = 0;
  for (const pit of pits) {
    const dot = Math.max(-1, Math.min(1, wx * pit.x + wy * pit.y + wz * pit.z));
    const angular = Math.acos(dot) / pit.size;
    if (angular >= 1.55) continue;
    const ragged = fbm3(wx * 14 + pit.x * 7, wy * 14 + pit.y * 7, wz * 14 + pit.z * 7, 2, 701);
    const wAng = angular * (0.86 + 0.28 * ragged);
    if (wAng < 1.0) {
      const wall = pit.flat
        ? Math.min(1, (1 - wAng) / 0.25)
        : (1 - wAng * wAng);
      const shaped = wall * wall * (3 - 2 * wall);
      pitOffset -= pit.depth * (pit.size * 3.6) * shaped;
      occlusion = Math.max(occlusion, shaped * (0.48 + 0.22 * (1 - ragged)));
      if (wAng > 0.72) rimExposure = Math.max(rimExposure, ((wAng - 0.72) / 0.28) * ragged);
    } else {
      const rim = Math.exp(-(((wAng - 1.05) / 0.19) ** 2));
      pitOffset += pit.depth * pit.size * 1.1 * rim;
      rimExposure = Math.max(rimExposure, rim * ragged * 0.65);
    }
  }

  let ventFrost = 0;
  for (const vent of halleyVents) {
    const dot = Math.max(-1, Math.min(1, x * vent.x + y * vent.y + z * vent.z));
    const angular = Math.acos(dot) / vent.size;
    if (angular < 1.3) {
      const bowl = Math.max(0, 1 - angular * angular);
      pitOffset -= 0.14 * bowl;
      occlusion = Math.max(occlusion, bowl * 0.55);
      const pocket = Math.max(0, 1 - angular / 0.85);
      const patch = smoothstep(0.46, 0.78, fbm3(x * 26, y * 26, z * 26, 3, 555));
      ventFrost = Math.max(ventFrost, pocket * (0.45 + 0.55 * patch));
    }
  }

  const macroMeters = (baseR - meanRadiusKm) * 1000;
  const rockMeters = 280 * hills + 240 * ridges + 135 * facetWall + 38 * strata + 45 * fineRock + pitOffset * 1000;
  const meters = macroMeters + rockMeters;

  return { meters, hills, ridges, facetWall, strata, fineRock, occlusion, rimExposure, ventFrost, waist };
}

function smoothstep(min, max, v) {
  const t = Math.max(0, Math.min(1, (v - min) / (max - min)));
  return t * t * (3 - 2 * t);
}

function directionFor(col, row, w, h) {
  const phi = ((col + 0.5) / w) * Math.PI * 2;
  const lat = (0.5 - (row + 0.5) / h) * Math.PI;
  const c = Math.cos(lat);
  return { x: -c * Math.cos(phi), y: Math.sin(lat), z: c * Math.sin(phi) };
}

const globeMeters = new Float32Array(globeWidth * globeHeight);
for (let row = 0; row < globeHeight; row++) {
  const v = (row + 0.5) / globeHeight;
  const lat = (v - 0.5) * Math.PI;
  const c = Math.cos(lat);
  const y = Math.sin(lat);
  for (let col = 0; col < globeWidth; col++) {
    const phi = ((col + 0.5) / globeWidth) * Math.PI * 2;
    const x = -c * Math.cos(phi);
    const z = c * Math.sin(phi);
    globeMeters[row * globeWidth + col] = sampleShape(x, y, z).meters;
  }
}

for (const poleRow of [0, globeHeight - 1]) {
  const base = poleRow * globeWidth;
  let sum = 0;
  for (let col = 0; col < globeWidth; col++) sum += globeMeters[base + col];
  const avg = sum / globeWidth;
  for (let col = 0; col < globeWidth; col++) globeMeters[base + col] = avg;
}

function tileNoise(size, cells) {
  const grid = Array.from({ length: cells * cells }, () => gaussian());
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const py = (y * cells) / size;
    const iy = Math.floor(py) % cells;
    const jy = (iy + 1) % cells;
    const ty = py - Math.floor(py);
    const sy = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < size; x++) {
      const px = (x * cells) / size;
      const ix = Math.floor(px) % cells;
      const jx = (ix + 1) % cells;
      const tx = px - Math.floor(px);
      const sx = tx * tx * (3 - 2 * tx);
      const a = grid[iy * cells + ix];
      const b = grid[iy * cells + jx];
      const c = grid[jy * cells + ix];
      const d = grid[jy * cells + jx];
      out[y * size + x] = (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
    }
  }
  return out;
}

function buildDetailRelief(size) {
  const hills = tileNoise(size, 4);
  const folds = tileNoise(size, 9);
  const fine = tileNoise(size, 24);
  const relief = new Float32Array(size * size);
  for (let i = 0; i < relief.length; i++) {
    const y = Math.floor(i / size) / size;
    const x = (i % size) / size;
    const scarp = Math.tanh(2.4 * Math.sin(Math.PI * 2 * (x - y) + 0.7 * hills[i]));
    relief[i] = 16 * hills[i] + 9 * folds[i] + 3.2 * fine[i] + 15 * scarp;
  }
  for (let k = 0; k < 55; k++) {
    const rad = 0.20 * (0.014 / 0.20) ** (k / 54);
    const cx = random();
    const cy = random();
    for (let y = 0; y < size; y++) {
      let dy = y / size - cy;
      dy = dy - Math.round(dy);
      for (let x = 0; x < size; x++) {
        let dx = x / size - cx;
        dx = dx - Math.round(dx);
        const r = Math.hypot(dx, dy) / rad;
        if (r > 1.5) continue;
        const bowl = Math.max(0, 1 - r * r);
        const rim = Math.exp(-(((r - 1.0) / 0.16) ** 2));
        relief[y * size + x] += rad * (95 * rim - 360 * bowl);
      }
    }
  }
  return relief;
}

const detailMeters = buildDetailRelief(detailSize);
const terrainBuffer = Buffer.alloc((globeWidth * globeHeight + detailSize * detailSize) * 2);
for (let i = 0; i < globeMeters.length; i++) {
  const encoded = Math.max(0, Math.min(65535, Math.round(globeMeters[i]) + elevationOffset));
  terrainBuffer.writeUInt16BE(encoded, i * 2);
}
const detailOffset = globeMeters.length * 2;
for (let i = 0; i < detailMeters.length; i++) {
  const encoded = Math.max(0, Math.min(65535, Math.round(detailMeters[i]) + elevationOffset));
  terrainBuffer.writeUInt16BE(encoded, detailOffset + i * 2);
}
writeFileSync(new URL('../dist/assets/worlds/halley/terrain.bin', import.meta.url), packTerrain(terrainBuffer));

const shapeSamples = new Float32Array(surfaceWidth * surfaceHeight * 5);
for (let row = 0; row < surfaceHeight; row++) {
  for (let col = 0; col < surfaceWidth; col++) {
    const d = directionFor(col, row, surfaceWidth, surfaceHeight);
    const s = sampleShape(d.x, d.y, d.z);
    const idx = (row * surfaceWidth + col) * 5;
    shapeSamples[idx] = s.meters;
    shapeSamples[idx + 1] = s.occlusion;
    shapeSamples[idx + 2] = s.rimExposure;
    shapeSamples[idx + 3] = s.ventFrost;
    shapeSamples[idx + 4] = 0.55 * s.ridges + 0.45 * s.fineRock + 0.15 * s.strata;
  }
}

const surfaceRows = Buffer.alloc((surfaceWidth * 3 + 1) * surfaceHeight);
for (let row = 0; row < surfaceHeight; row++) {
  const northRow = Math.max(0, row - 1);
  const southRow = Math.min(surfaceHeight - 1, row + 1);
  surfaceRows[row * (surfaceWidth * 3 + 1)] = 0;
  for (let col = 0; col < surfaceWidth; col++) {
    const idx = (row * surfaceWidth + col) * 5;
    const westCol = (col + surfaceWidth - 1) % surfaceWidth;
    const eastCol = (col + 1) % surfaceWidth;
    const hCenter = shapeSamples[idx];
    const hEast = shapeSamples[(row * surfaceWidth + eastCol) * 5];
    const hWest = shapeSamples[(row * surfaceWidth + westCol) * 5];
    const hNorth = shapeSamples[(northRow * surfaceWidth + col) * 5];
    const hSouth = shapeSamples[(southRow * surfaceWidth + col) * 5];
    const slope = Math.hypot(hEast - hWest, hNorth - hSouth) * 0.015;

    const d = directionFor(col, row, surfaceWidth, surfaceHeight);
    const micro = fbm3(d.x * 54, d.y * 54, d.z * 54, 4, 919);
    const clasts = ridged3(d.x * 34, d.y * 34, d.z * 34, 3, 1409);
    const speckle = hash3(col, row, 17, 2026);
    const occlusion = shapeSamples[idx + 1];
    const rim = shapeSamples[idx + 2];
    const frost = shapeSamples[idx + 3];
    const rockPattern = shapeSamples[idx + 4];

    const exposure = smoothstep(0.18, 1.4, slope) * 0.48 + rim * 0.18;
    const dustFill = Math.max(0, 1 - slope * 1.6) * smoothstep(-320, 260, -hCenter * 0.15);
    const value = Math.max(0.05, Math.min(1.0,
      0.20
      + 0.11 * rockPattern
      + 0.08 * (micro - 0.5)
      + 0.065 * (clasts - 0.35)
      + 0.035 * (speckle - 0.5)
      + 0.12 * exposure
      - 0.055 * dustFill
      - 0.095 * occlusion
    ));

    const rBase = value * 238;
    const gBase = value * 222;
    const bBase = value * 204;

    const frostStrength = frost * 0.48;
    const outIdx = row * (surfaceWidth * 3 + 1) + 1 + col * 3;
    surfaceRows[outIdx] = Math.max(0, Math.min(255, Math.round(rBase * (1 - frostStrength) + 148 * frostStrength)));
    surfaceRows[outIdx + 1] = Math.max(0, Math.min(255, Math.round(gBase * (1 - frostStrength) + 162 * frostStrength)));
    surfaceRows[outIdx + 2] = Math.max(0, Math.min(255, Math.round(bBase * (1 - frostStrength) + 182 * frostStrength)));
  }
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function pngChunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  let crc = 0xffffffff;
  for (const byte of body) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, body.length + 4);
  return out;
}

function encodePng(width, height, rows) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(rows, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

writeFileSync(new URL('../dist/assets/worlds/halley/surface.png', import.meta.url), encodePng(surfaceWidth, surfaceHeight, surfaceRows));

function encodeJpeg(width, height, rgb, quality = 90) {
  const stdYQuant = [
    16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55,
    14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62,
    18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92,
    49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99,
  ];
  const stdCQuant = [
    17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99,
    24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99,
    99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99,
    99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99,
  ];
  const zigzag = [
    0, 1, 5, 6, 14, 15, 27, 28, 2, 4, 7, 13, 16, 26, 29, 42,
    3, 8, 12, 17, 25, 30, 41, 43, 9, 11, 18, 24, 31, 40, 44, 53,
    10, 19, 23, 32, 39, 45, 52, 54, 20, 22, 33, 38, 46, 51, 55, 60,
    21, 34, 37, 47, 50, 56, 59, 61, 35, 36, 48, 49, 57, 58, 62, 63,
  ];
  const scale = quality < 50 ? Math.floor(5000 / quality) : 200 - quality * 2;
  const makeQuant = table => {
    const out = new Uint8Array(64);
    for (let i = 0; i < 64; i++) out[zigzag[i]] = Math.max(1, Math.min(255, Math.floor((table[i] * scale + 50) / 100)));
    return out;
  };
  const yQuant = makeQuant(stdYQuant);
  const cQuant = makeQuant(stdCQuant);

  const stdDcLumNrcodes = [0, 0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
  const stdDcLumVals = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  const stdAcLumNrcodes = [0, 0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7d];
  const stdAcLumVals = [
    0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07,
    0x22, 0x71, 0x14, 0x32, 0x81, 0x91, 0xa1, 0x08, 0x23, 0x42, 0xb1, 0xc1, 0x15, 0x52, 0xd1, 0xf0,
    0x24, 0x33, 0x62, 0x72, 0x82, 0x09, 0x0a, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x25, 0x26, 0x27, 0x28,
    0x29, 0x2a, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49,
    0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69,
    0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89,
    0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7,
    0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5,
    0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe1, 0xe2,
    0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8,
    0xf9, 0xfa,
  ];
  const stdDcChrNrcodes = [0, 0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0];
  const stdDcChrVals = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  const stdAcChrNrcodes = [0, 0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 0x77];
  const stdAcChrVals = [
    0x00, 0x01, 0x02, 0x03, 0x11, 0x04, 0x05, 0x21, 0x31, 0x06, 0x12, 0x41, 0x51, 0x07, 0x61, 0x71,
    0x13, 0x22, 0x32, 0x81, 0x08, 0x14, 0x42, 0x91, 0xa1, 0xb1, 0xc1, 0x09, 0x23, 0x33, 0x52, 0xf0,
    0x15, 0x62, 0x72, 0xd1, 0x0a, 0x16, 0x24, 0x34, 0xe1, 0x25, 0xf1, 0x17, 0x18, 0x19, 0x1a, 0x26,
    0x27, 0x28, 0x29, 0x2a, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48,
    0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68,
    0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87,
    0x88, 0x89, 0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5,
    0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3,
    0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda,
    0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8,
    0xf9, 0xfa,
  ];

  function buildHuff(nrcodes, vals) {
    const table = [];
    let code = 0;
    let k = 0;
    for (let bits = 1; bits <= 16; bits++) {
      for (let j = 0; j < nrcodes[bits]; j++) {
        table[vals[k++]] = [code, bits];
        code++;
      }
      code <<= 1;
    }
    return table;
  }

  const dcLum = buildHuff(stdDcLumNrcodes, stdDcLumVals);
  const acLum = buildHuff(stdAcLumNrcodes, stdAcLumVals);
  const dcChr = buildHuff(stdDcChrNrcodes, stdDcChrVals);
  const acChr = buildHuff(stdAcChrNrcodes, stdAcChrVals);

  const aasf = [1, 1.387039845, 1.306562965, 1.175875602, 1, 0.785694958, 0.541196100, 0.275899379];
  const makeFdtbl = q => {
    const out = new Float64Array(64);
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        out[row * 8 + col] = 1 / (q[zigzag[row * 8 + col]] * aasf[row] * aasf[col] * 8);
      }
    }
    return out;
  };
  const fdtblY = makeFdtbl(yQuant);
  const fdtblC = makeFdtbl(cQuant);

  function fdctQuant(data, fdtbl) {
    for (let pass = 0; pass < 8; pass++) {
      const o = pass * 8;
      const t0 = data[o] + data[o + 7], t7 = data[o] - data[o + 7];
      const t1 = data[o + 1] + data[o + 6], t6 = data[o + 1] - data[o + 6];
      const t2 = data[o + 2] + data[o + 5], t5 = data[o + 2] - data[o + 5];
      const t3 = data[o + 3] + data[o + 4], t4 = data[o + 3] - data[o + 4];
      const t10 = t0 + t3, t13 = t0 - t3, t11 = t1 + t2, t12 = t1 - t2;
      data[o] = t10 + t11;
      data[o + 4] = t10 - t11;
      const z1 = (t12 + t13) * 0.707106781;
      data[o + 2] = t13 + z1;
      data[o + 6] = t13 - z1;
      const t10b = t4 + t5, t11b = t5 + t6, t12b = t6 + t7;
      const z5 = (t10b - t12b) * 0.382683433;
      const z2 = 0.541196100 * t10b + z5;
      const z4 = 1.306562965 * t12b + z5;
      const z3 = t11b * 0.707106781;
      const z11 = t7 + z3, z13 = t7 - z3;
      data[o + 5] = z13 + z2;
      data[o + 3] = z13 - z2;
      data[o + 1] = z11 + z4;
      data[o + 7] = z11 - z4;
    }
    for (let col = 0; col < 8; col++) {
      const t0 = data[col] + data[56 + col], t7 = data[col] - data[56 + col];
      const t1 = data[8 + col] + data[48 + col], t6 = data[8 + col] - data[48 + col];
      const t2 = data[16 + col] + data[40 + col], t5 = data[16 + col] - data[40 + col];
      const t3 = data[24 + col] + data[32 + col], t4 = data[24 + col] - data[32 + col];
      const t10 = t0 + t3, t13 = t0 - t3, t11 = t1 + t2, t12 = t1 - t2;
      data[col] = t10 + t11;
      data[32 + col] = t10 - t11;
      const z1 = (t12 + t13) * 0.707106781;
      data[16 + col] = t13 + z1;
      data[48 + col] = t13 - z1;
      const t10b = t4 + t5, t11b = t5 + t6, t12b = t6 + t7;
      const z5 = (t10b - t12b) * 0.382683433;
      const z2 = 0.541196100 * t10b + z5;
      const z4 = 1.306562965 * t12b + z5;
      const z3 = t11b * 0.707106781;
      const z11 = t7 + z3, z13 = t7 - z3;
      data[40 + col] = z13 + z2;
      data[24 + col] = z13 - z2;
      data[8 + col] = z11 + z4;
      data[56 + col] = z11 - z4;
    }
    const out = new Int32Array(64);
    for (let i = 0; i < 64; i++) {
      const v = data[i] * fdtbl[i];
      out[i] = v > 0 ? Math.floor(v + 0.5) : Math.ceil(v - 0.5);
    }
    return out;
  }

  const outBytes = [];
  const pushWord = w => outBytes.push((w >> 8) & 255, w & 255);
  const pushTable = (cls, id, nrcodes, vals) => {
    outBytes.push(0xff, 0xc4);
    pushWord(19 + vals.length);
    outBytes.push((cls << 4) | id);
    for (let i = 1; i <= 16; i++) outBytes.push(nrcodes[i]);
    for (const v of vals) outBytes.push(v);
  };

  pushWord(0xffd8);
  pushWord(0xffe0);
  pushWord(16);
  outBytes.push(0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0);
  pushWord(0xffdb);
  pushWord(132);
  outBytes.push(0, ...yQuant, 1, ...cQuant);
  pushWord(0xffc0);
  pushWord(17);
  outBytes.push(8, (height >> 8) & 255, height & 255, (width >> 8) & 255, width & 255, 3, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1);
  pushTable(0, 0, stdDcLumNrcodes, stdDcLumVals);
  pushTable(1, 0, stdAcLumNrcodes, stdAcLumVals);
  pushTable(0, 1, stdDcChrNrcodes, stdDcChrVals);
  pushTable(1, 1, stdAcChrNrcodes, stdAcChrVals);
  pushWord(0xffda);
  pushWord(12);
  outBytes.push(3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0);

  let bitBuf = 0;
  let bitPos = 0;
  function writeBits(code, size) {
    let pos = bitPos + size;
    bitBuf |= code << (24 - pos);
    while (pos >= 8) {
      const byte = (bitBuf >> 16) & 255;
      outBytes.push(byte);
      if (byte === 0xff) outBytes.push(0);
      bitBuf = (bitBuf << 8) & 0xffffff;
      pos -= 8;
    }
    bitPos = pos;
  }

  function bitCode(val) {
    const abs = val < 0 ? -val : val;
    let bits = 0;
    let n = abs;
    while (n > 0) {
      bits++;
      n >>= 1;
    }
    return [val < 0 ? val + (1 << bits) - 1 : val, bits];
  }

  function processBlock(data, fdtbl, dcPrev, dcTab, acTab) {
    const q = fdctQuant(data, fdtbl);
    const zz = new Int32Array(64);
    for (let i = 0; i < 64; i++) zz[zigzag[i]] = q[i];
    const diff = zz[0] - dcPrev;
    if (diff === 0) writeBits(dcTab[0][0], dcTab[0][1]);
    else {
      const [code, bits] = bitCode(diff);
      writeBits(dcTab[bits][0], dcTab[bits][1]);
      writeBits(code, bits);
    }
    let end = 63;
    while (end > 0 && zz[end] === 0) end--;
    if (end === 0) {
      writeBits(acTab[0][0], acTab[0][1]);
      return zz[0];
    }
    let pos = 1;
    while (pos <= end) {
      const start = pos;
      while (zz[pos] === 0 && pos <= end) pos++;
      let zeroRun = pos - start;
      while (zeroRun >= 16) {
        writeBits(acTab[0xf0][0], acTab[0xf0][1]);
        zeroRun -= 16;
      }
      const [code, bits] = bitCode(zz[pos]);
      const sym = (zeroRun << 4) | bits;
      writeBits(acTab[sym][0], acTab[sym][1]);
      writeBits(code, bits);
      pos++;
    }
    if (end !== 63) writeBits(acTab[0][0], acTab[0][1]);
    return zz[0];
  }

  let dcY = 0, dcU = 0, dcV = 0;
  const blockY = new Float64Array(64);
  const blockU = new Float64Array(64);
  const blockV = new Float64Array(64);
  for (let by = 0; by < height; by += 8) {
    for (let bx = 0; bx < width; bx += 8) {
      for (let py = 0; py < 8; py++) {
        const sy = Math.min(height - 1, by + py);
        for (let px = 0; px < 8; px++) {
          const sx = Math.min(width - 1, bx + px);
          const o = (sy * width + sx) * 3;
          const r = rgb[o], g = rgb[o + 1], b = rgb[o + 2];
          const k = py * 8 + px;
          blockY[k] = 0.299 * r + 0.587 * g + 0.114 * b - 128;
          blockU[k] = -0.16874 * r - 0.33126 * g + 0.5 * b;
          blockV[k] = 0.5 * r - 0.41869 * g - 0.08131 * b;
        }
      }
      dcY = processBlock(blockY, fdtblY, dcY, dcLum, acLum);
      dcU = processBlock(blockU, fdtblC, dcU, dcChr, acChr);
      dcV = processBlock(blockV, fdtblC, dcV, dcChr, acChr);
    }
  }
  if (bitPos > 0) writeBits((1 << (8 - bitPos)) - 1, 8 - bitPos);
  pushWord(0xffd9);
  return Buffer.from(outBytes);
}

const mottling = tileNoise(groundSize, 9);
const chips = tileNoise(groundSize, 46);
const groundTone = new Float32Array(groundSize * groundSize);
for (let i = 0; i < groundTone.length; i++) {
  groundTone[i] = 0.96 + 0.10 * mottling[i] + 0.12 * chips[i] + 0.06 * gaussian();
}
for (let k = 0; k < 720; k++) {
  const rad = 0.003 + 0.013 * random();
  const cx = random() * groundSize;
  const cy = random() * groundSize;
  const rx = rad * groundSize;
  const ry = rx * (0.55 + 0.45 * random());
  const shade = -0.26 + 0.44 * random();
  for (let y = Math.floor(cy - ry) - 1; y <= Math.ceil(cy + ry) + 1; y++) {
    const dy = (y - cy) / ry;
    const wy = ((y % groundSize) + groundSize) % groundSize;
    for (let x = Math.floor(cx - rx) - 1; x <= Math.ceil(cx + rx) + 1; x++) {
      const dx = (x - cx) / rx;
      const shape = Math.max(0, 1 - dx * dx - dy * dy);
      if (shape <= 0) continue;
      const wx = ((x % groundSize) + groundSize) % groundSize;
      groundTone[wy * groundSize + wx] += shape * (shade - 0.42 * dx - 0.28 * dy);
    }
  }
}
const groundRgb = new Uint8Array(groundSize * groundSize * 3);
for (let i = 0; i < groundTone.length; i++) {
  const t = Math.max(0.25, Math.min(2.2, groundTone[i]));
  groundRgb[i * 3] = Math.max(0, Math.min(255, Math.round(58 * t)));
  groundRgb[i * 3 + 1] = Math.max(0, Math.min(255, Math.round(53 * t)));
  groundRgb[i * 3 + 2] = Math.max(0, Math.min(255, Math.round(49 * t)));
}
writeFileSync(new URL('../dist/assets/worlds/halley/ground.jpg', import.meta.url), encodeJpeg(groundSize, groundSize, groundRgb, 89));
