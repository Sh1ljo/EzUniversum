import { rockyKeys, worldAsset, worlds } from './world-catalog.js';
import { createDownloadGroup, download } from './downloads.js';
import { loadEarthTerrain } from './earth-terrain.js';
import { unpackTerrain } from './terrain-codec.js';
import { surfaceOrientation } from './world-orientation.js';
import { Vector3 } from './vendor/three.module.min.js';
import { bodies } from './flight.js';
import { beachHeightKm, coastalHeight, createGroundDetail, shoreSignal } from './ground-detail.js';
import { surfaceContact, surfaceRotation } from './terrain-sampling.js';

export { rockyKeys };
export const reliefWidth = 1440;
export const reliefHeight = 720;
export const detailSize = 256;
export const detailSpanKm = 6;
export const crossSpanKm = 9.7;
export const blendCellKm = 7;
export const amplitudeCellKm = 23;
export const amplitudeRange = [.45, 1.55];
export const crossRotation = [
  [-0.452272, -0.438675, 0.776540],
  [0.885527, -0.117132, 0.449579],
  [-0.106261, 0.890980, 0.441434],
];
export const reliefOffset = 12000;
const turn = 2 * Math.PI;
const cellOffset = 4096;
const measuredGridWeight = 15;

function smoothstep(min, max, value) {
  const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
  return t * t * (3 - 2 * t);
}

function cellHash(x, y, z, salt) {
  let h = Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ Math.imul(z, 0xcb1ab31f) ^ salt;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h ^= h >>> 15;
  return (h & 0xffff) / 65535;
}

function cellNoise(x, y, z, salt) {
  x += cellOffset;
  y += cellOffset;
  z += cellOffset;
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = smoothstep(0, 1, x - ix), fy = smoothstep(0, 1, y - iy), fz = smoothstep(0, 1, z - iz);
  const bottom = lerp(lerp(cellHash(ix, iy, iz, salt), cellHash(ix + 1, iy, iz, salt), fx),
    lerp(cellHash(ix, iy + 1, iz, salt), cellHash(ix + 1, iy + 1, iz, salt), fx), fy);
  const top = lerp(lerp(cellHash(ix, iy, iz + 1, salt), cellHash(ix + 1, iy, iz + 1, salt), fx),
    lerp(cellHash(ix, iy + 1, iz + 1, salt), cellHash(ix + 1, iy + 1, iz + 1, salt), fx), fy);
  return lerp(bottom, top, fz);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function detailBlend(x, y, z, radiusKm) {
  const blendScale = radiusKm / blendCellKm;
  return smoothstep(.4, .6, cellNoise(x * blendScale, y * blendScale, z * blendScale, 1));
}

function detailAmplitude(x, y, z, radiusKm) {
  const amplitudeScale = radiusKm / amplitudeCellKm;
  const strength = smoothstep(.2, .8, cellNoise(x * amplitudeScale, y * amplitudeScale, z * amplitudeScale, 2));
  return amplitudeRange[0] + (amplitudeRange[1] - amplitudeRange[0]) * strength;
}

export async function loadTerrains() {
  const track = createDownloadGroup('Loading terrain', .01, .35);
  const earth = loadEarthTerrain(track(measuredGridWeight));
  const entries = await Promise.all([
    earth.then(terrain => [bodies.earth, terrain]),
    ...rockyKeys.map(key => loadRockyTerrain(key, track('grid' in worlds[key].terrain || 'heightmap' in worlds[key].terrain ? measuredGridWeight : 1))),
  ]);
  return new Map(entries);
}

async function loadRockyTerrain(key, onShare) {
  try {
    const packed = await download(new URL('./assets/' + worldAsset(key, 'terrain.bin'), import.meta.url), onShare);
    return [bodies[key], createRockyTerrain(key, await unpackTerrain(packed))];
  } catch (error) {
    throw new Error(key + ' terrain could not load', { cause: error });
  }
}

function heightGrid(bytes, width, height, repeatY, elevationOffset = reliefOffset) {
  const heights = new Int32Array(width * height);
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < heights.length; i++) {
    const meters = bytes[i * 2] * 256 + bytes[i * 2 + 1] - elevationOffset;
    heights[i] = meters;
    min = Math.min(min, meters);
    max = Math.max(max, meters);
  }

  function sample(u, v) {
    const x = (u - Math.floor(u)) * width - .5;
    const y = repeatY ? (v - Math.floor(v)) * height - .5 : Math.max(0, Math.min(height - 1, v * height - .5));
    const col = Math.floor(x);
    const row = Math.floor(y);
    const left = (col + width) % width;
    const right = (left + 1) % width;
    const bottom = (row + height) % height * width;
    const top = (repeatY ? (row + 1) % height : Math.min(height - 1, row + 1)) * width;
    const a = heights[bottom + left] + (heights[bottom + right] - heights[bottom + left]) * (x - col);
    const b = heights[top + left] + (heights[top + right] - heights[top + left]) * (x - col);
    return a + (b - a) * (y - row);
  }
  return { bytes, heights, width, height, min, max, sample, elevationOffset };
}

function openSeaPixels({ heights }) {
  const pixels = new Uint8Array(heights.length * 2);
  for (let index = 0; index < heights.length; index++) {
    if (heights[index] !== 0) continue;
    pixels[index * 2] = 255;
    pixels[index * 2 + 1] = 32;
  }
  return pixels;
}

export function createRockyTerrain(key, buffer) {
  const body = bodies[key];
  const compact = buffer.byteLength === (360 * 180 + 128 * 128) * 2;
  const width = compact ? 360 : reliefWidth;
  const height = compact ? 180 : reliefHeight;
  const tileSize = compact ? 128 : detailSize;
  const globalBytes = width * height * 2;
  if (buffer.byteLength !== globalBytes + tileSize * tileSize * 2) throw new Error(key + ' terrain has an unexpected grid size');
  const globe = heightGrid(new Uint8Array(buffer, 0, globalBytes), width, height, false, body.terrain.elevationOffset);
  const detail = heightGrid(new Uint8Array(buffer, globalBytes), tileSize, tileSize, true);
  const ground = createGroundDetail(body.terrain.profile, body.radius);
  const water = body.terrain.ocean ? { pixels: openSeaPixels(globe), width, height } : null;
  const local = new Vector3();
  const tilt = surfaceOrientation(key, bodies);
  const reliefHigh = Math.max(detail.max * amplitudeRange[0], detail.max * amplitudeRange[1]);
  const reliefLow = Math.min(detail.min * amplitudeRange[0], detail.min * amplitudeRange[1]);
  const groundLimitKm = ground.limitKm * amplitudeRange[1];
  const maximumHeight = (globe.max + reliefHigh) / 1000 + groundLimitKm + (water ? beachHeightKm : 0);
  const frame = surfaceRotation(tilt, body.parent || body.lockedTo ? 0 : body.rotationPeriod, maximumHeight + 4);
  const nearScale = body.radius / detailSpanKm;
  const crossScale = body.radius / crossSpanKm;
  const [rowX, rowY, rowZ] = crossRotation;

  function triplanarRelief(x, y, z, scale) {
    const wx = x ** 8, wy = y ** 8, wz = z ** 8;
    return (wx * detail.sample(y * scale, z * scale) + wy * detail.sample(z * scale, x * scale)
      + wz * detail.sample(x * scale, y * scale)) / (wx + wy + wz);
  }

  function waterCoverage(u, v) {
    const x = (u - Math.floor(u)) * width - .5;
    const y = Math.max(0, Math.min(height - 1, v * height - .5));
    const column = Math.floor(x);
    const row = Math.floor(y);
    const left = (column + width) % width * 2;
    const right = (column + 1) % width * 2;
    const bottom = row * width * 2;
    const top = Math.min(height - 1, row + 1) * width * 2;
    const lower = water.pixels[bottom + left] + (water.pixels[bottom + right] - water.pixels[bottom + left]) * (x - column);
    const upper = water.pixels[top + left] + (water.pixels[top + right] - water.pixels[top + left]) * (x - column);
    return (lower + (upper - lower) * (y - row)) / 255;
  }

  function shoreAt(direction) {
    local.copy(direction).applyQuaternion(frame.inverseRotation).normalize();
    if (!water) return .5;
    const coverage = waterCoverage(Math.atan2(local.z, -local.x) / turn, .5 + Math.asin(Math.max(-1, Math.min(1, local.y))) / Math.PI);
    return coverage === 0 ? .5 : shoreSignal(coverage, ground.sampleCoarse(local.x, local.y, local.z));
  }

  function heightAt(direction) {
    const shore = shoreAt(direction);
    if (shore <= 0) return 0;
    const { x, y, z } = local;
    const elevation = globe.sample(Math.atan2(z, -x) / turn, .5 + Math.asin(Math.max(-1, Math.min(1, y))) / Math.PI);
    const blend = detailBlend(x, y, z, body.radius);
    const amplitude = detailAmplitude(x, y, z, body.radius);
    const near = blend < 1 ? triplanarRelief(x, y, z, nearScale) : 0;
    const cross = blend > 0 ? triplanarRelief(rowX[0] * x + rowX[1] * y + rowX[2] * z, rowY[0] * x + rowY[1] * y + rowY[2] * z,
      rowZ[0] * x + rowZ[1] * y + rowZ[2] * z, crossScale) : 0;
    const relief = ((near + (cross - near) * blend) / 1000 + ground.heightAt(x, y, z)) * amplitude;
    return water ? coastalHeight(elevation / 1000, relief, shore) : elevation / 1000 + relief;
  }

  return {
    ...frame, globe, detail, ground, water, heightAt, isWater: direction => body.terrain.ocean === 'water' && shoreAt(direction) <= 0, contactDistance: surfaceContact(heightAt),
    maximumHeight, minimumHeight: (globe.min + reliefLow) / 1000 - groundLimitKm,
  };
}
