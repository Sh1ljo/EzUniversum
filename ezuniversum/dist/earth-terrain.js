import { beachHeightKm, coastalHeight, createGroundDetail, shoreSignal } from './ground-detail.js';
import { download } from './downloads.js';
import { unpackTerrain } from './terrain-codec.js';
import { surfaceContact, surfaceRotation } from './terrain-sampling.js';
import { Euler, Quaternion, Vector3 } from './vendor/three.module.min.js';

export const earthTerrainWidth = 1440;
export const earthTerrainHeight = 720;
export const earthElevationOffset = 12000;
export const earthTerrainAsset = new URL('./assets/worlds/earth/terrain.bin', import.meta.url);
export const earthRuggedness = { plains: .07, peaks: 1.05, from: .1, to: 2.6 };
const earthRadiusKm = 6371;

const waterBit = 32768;
const elevationMask = waterBit - 1;
const turn = Math.PI * 2;
const degrees = Math.PI / 180;

function smoothstep(min, max, value) {
  const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
  return t * t * (3 - 2 * t);
}

export async function loadEarthTerrain(onShare) {
  try {
    return createEarthTerrain(await unpackTerrain(await download(earthTerrainAsset, onShare)));
  } catch (error) {
    throw new Error('Earth terrain could not load', { cause: error });
  }
}

export function createEarthTerrain(buffer) {
  const width = earthTerrainWidth;
  const height = earthTerrainHeight;
  if (buffer.byteLength !== width * height * 2) throw new Error('Earth terrain has an unexpected grid size');
  const cells = new DataView(buffer);
  const bytes = new Uint8Array(width * height * 2);
  const heights = new Int32Array(width * height);
  const waterPixels = new Uint8Array(width * height * 2);
  const ground = createGroundDetail('earth', earthRadiusKm);
  let minimumHeight = 0;
  let maximumHeight = 0;
  for (let i = 0; i < width * height; i++) {
    const cell = cells.getUint16(i * 2, true);
    const water = (cell & waterBit) !== 0;
    const elevation = (cell & elevationMask) - earthElevationOffset;
    const surface = water ? 0 : elevation;
    const packed = surface + earthElevationOffset;
    heights[i] = surface;
    bytes[i * 2] = packed >> 8;
    bytes[i * 2 + 1] = packed & 255;
    waterPixels[i * 2] = water ? 255 : 0;
    waterPixels[i * 2 + 1] = water ? Math.min(255, Math.max(0, Math.round(-elevation / 32))) : 0;
    minimumHeight = Math.min(minimumHeight, surface);
    maximumHeight = Math.max(maximumHeight, surface);
  }

  const baseRotation = new Quaternion().setFromEuler(new Euler(.23, -.10, -.10));
  const { rotation, inverseRotation, advanceRotation, resetRotation } = surfaceRotation(baseRotation, 86164, 12);
  const local = new Vector3();

  const cell = { bottomLeft: 0, bottomRight: 0, topLeft: 0, topRight: 0, u: 0, v: 0 };

  function locate(position) {
    local.copy(position).applyQuaternion(inverseRotation).normalize();
    const x = (Math.atan2(local.z, -local.x) / turn + 1) * width - .5;
    const latitude = Math.asin(Math.max(-1, Math.min(1, local.y)));
    const y = Math.max(0, Math.min(height - 1, (.5 + latitude / Math.PI) * height - .5));
    const column = Math.floor(x);
    const row = Math.floor(y);
    const left = column % width;
    const right = (left + 1) % width;
    const bottom = row * width;
    const top = Math.min(height - 1, row + 1) * width;
    cell.bottomLeft = bottom + left;
    cell.bottomRight = bottom + right;
    cell.topLeft = top + left;
    cell.topRight = top + right;
    cell.u = x - column;
    cell.v = y - row;
  }

  function interpolate(values, stride) {
    const { bottomLeft, bottomRight, topLeft, topRight, u, v } = cell;
    const lower = values[bottomLeft * stride] + (values[bottomRight * stride] - values[bottomLeft * stride]) * u;
    const upper = values[topLeft * stride] + (values[topRight * stride] - values[topLeft * stride]) * u;
    return lower + (upper - lower) * v;
  }

  function shoreAt(position) {
    locate(position);
    const coverage = interpolate(waterPixels, 2) / 255;
    if (coverage === 0) return .5;
    return shoreSignal(coverage, ground.sampleCoarse(local.x, local.y, local.z));
  }

  function heightAt(position) {
    const shore = shoreAt(position);
    if (shore <= 0) return 0;
    const elevation = interpolate(heights, 1) / 1000;
    const { plains, peaks, from, to } = earthRuggedness;
    const ruggedness = plains + (peaks - plains) * smoothstep(from, to, elevation);
    return coastalHeight(elevation, ground.heightAt(local.x, local.y, local.z) * ruggedness, shore);
  }

  function isWater(position) {
    return shoreAt(position) <= 0;
  }

  function directionAt(latitude, longitude, result) {
    const phi = latitude * degrees;
    const theta = longitude * degrees + Math.PI;
    const horizontal = Math.cos(phi);
    return result.set(-horizontal * Math.cos(theta), Math.sin(phi), horizontal * Math.sin(theta))
      .applyQuaternion(rotation);
  }

  return {
    rotation, ground, resetRotation, advanceRotation, heightAt, isWater, directionAt, contactDistance: surfaceContact(heightAt),
    globe: { bytes, heights, width, height, elevationOffset: earthElevationOffset },
    water: { pixels: waterPixels, width, height },
    minimumHeight: minimumHeight / 1000 - ground.limitKm * earthRuggedness.peaks,
    maximumHeight: maximumHeight / 1000 + ground.limitKm * earthRuggedness.peaks + beachHeightKm,
  };
}
