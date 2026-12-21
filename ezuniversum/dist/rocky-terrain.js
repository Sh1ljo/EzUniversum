import { rockyKeys, worldAsset } from './world-catalog.js';
import { surfaceOrientation } from './world-orientation.js';
import { Vector3 } from './vendor/three.module.min.js';
import { bodies } from './flight.js';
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

export async function loadSurfaceTerrains(earthTerrain) {
  const entries = await Promise.all(rockyKeys.map(async key => {
    const response = await fetch(new URL('./assets/' + worldAsset(key, 'terrain.bin'), import.meta.url));
    if (!response.ok) throw new Error(key + ' terrain could not load (HTTP ' + response.status + ')');
    return [bodies[key], createRockyTerrain(key, await response.arrayBuffer())];
  }));
  return new Map([[bodies.earth, earthTerrain], ...entries]);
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
  const local = new Vector3();
  const tilt = surfaceOrientation(key, bodies);
  const reliefHigh = Math.max(detail.max * amplitudeRange[0], detail.max * amplitudeRange[1]);
  const reliefLow = Math.min(detail.min * amplitudeRange[0], detail.min * amplitudeRange[1]);
  const maximumHeight = (globe.max + reliefHigh) / 1000;
  const frame = surfaceRotation(tilt, body.parent || body.lockedTo ? 0 : body.rotationPeriod, maximumHeight + 4);
  const nearScale = body.radius / detailSpanKm;
  const crossScale = body.radius / crossSpanKm;
  const [rowX, rowY, rowZ] = crossRotation;

  function triplanarRelief(x, y, z, scale) {
    const wx = x ** 8, wy = y ** 8, wz = z ** 8;
    return (wx * detail.sample(y * scale, z * scale) + wy * detail.sample(z * scale, x * scale)
      + wz * detail.sample(x * scale, y * scale)) / (wx + wy + wz);
  }

  function heightAt(direction) {
    local.copy(direction).applyQuaternion(frame.inverseRotation).normalize();
    const { x, y, z } = local;
    const elevation = globe.sample(Math.atan2(z, -x) / turn, .5 + Math.asin(Math.max(-1, Math.min(1, y))) / Math.PI);
    const blend = detailBlend(x, y, z, body.radius);
    const amplitude = detailAmplitude(x, y, z, body.radius);
    const near = blend < 1 ? triplanarRelief(x, y, z, nearScale) : 0;
    const cross = blend > 0 ? triplanarRelief(rowX[0] * x + rowX[1] * y + rowX[2] * z, rowY[0] * x + rowY[1] * y + rowY[2] * z,
      rowZ[0] * x + rowZ[1] * y + rowZ[2] * z, crossScale) : 0;
    return (elevation + (near + (cross - near) * blend) * amplitude) / 1000;
  }

  return {
    ...frame, globe, detail, heightAt, isWater: () => false, contactDistance: surfaceContact(heightAt),
    maximumHeight, minimumHeight: (globe.min + reliefLow) / 1000,
  };
}
