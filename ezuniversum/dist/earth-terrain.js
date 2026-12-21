import { surfaceContact, surfaceRotation } from './terrain-sampling.js';
import { Euler, Quaternion, Vector3 } from './vendor/three.module.min.js';

export const earthTerrainWidth = 1440;
export const earthTerrainHeight = 720;
export const earthElevationOffset = 12000;
export const earthTerrainAsset = new URL('./assets/worlds/earth/terrain.bin', import.meta.url);
export const earthReliefBands = [
  { x: 1510, y: 970, z: -830, amplitude: .32 },
  { x: 3080, y: -1790, z: 2270, amplitude: .19 },
  { x: -5900, y: 7400, z: 3950, amplitude: .08 },
];

const waterBit = 32768;
const elevationMask = waterBit - 1;
const turn = Math.PI * 2;
const degrees = Math.PI / 180;
const maximumLocalRelief = earthReliefBands.reduce((sum, band) => sum + band.amplitude, 0) * 2.2;

function smoothstep(min, max, value) {
  const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
  return t * t * (3 - 2 * t);
}

export async function loadEarthTerrain() {
  const response = await fetch(earthTerrainAsset);
  if (!response.ok) throw new Error('Earth terrain could not load (HTTP ' + response.status + ')');
  return createEarthTerrain(await response.arrayBuffer());
}

export function createEarthTerrain(buffer) {
  const width = earthTerrainWidth;
  const height = earthTerrainHeight;
  if (buffer.byteLength !== width * height * 2) throw new Error('Earth terrain has an unexpected grid size');
  const cells = new DataView(buffer);
  const pixels = new Uint8Array(width * height * 4);
  let minimumHeight = 0;
  let maximumHeight = 0;
  for (let i = 0; i < width * height; i++) {
    const cell = cells.getUint16(i * 2, true);
    const water = (cell & waterBit) !== 0;
    const elevation = (cell & elevationMask) - earthElevationOffset;
    const surface = water ? 0 : elevation;
    const packed = surface + earthElevationOffset;
    const pixel = i * 4;
    pixels[pixel] = packed >> 8;
    pixels[pixel + 1] = packed & 255;
    pixels[pixel + 2] = water ? 255 : 0;
    pixels[pixel + 3] = water ? Math.min(255, Math.max(0, Math.round(-elevation / 32))) : 0;
    minimumHeight = Math.min(minimumHeight, surface);
    maximumHeight = Math.max(maximumHeight, surface);
  }

  const baseRotation = new Quaternion().setFromEuler(new Euler(.23, -.10, -.10));
  const { rotation, inverseRotation, advanceRotation, resetRotation } = surfaceRotation(baseRotation, 86164, 12);
  const local = new Vector3();

  function sample(position, withRelief) {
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
    const u = x - column;
    const v = y - row;
    const water = interpolate(bottom + left, bottom + right, top + left, top + right, u, v, 2) / 255;
    if (!withRelief) return water;
    if (water >= .5) return 0;
    const land = 1 - smoothstep(.25, .5, water);
    const packed = interpolate(bottom + left, bottom + right, top + left, top + right, u, v, 0);
    const elevation = (packed - earthElevationOffset) / 1000;
    const ruggedness = .22 + 1.98 * smoothstep(.15, 2.4, elevation);
    let relief = 0;
    for (const { x, y, z, amplitude } of earthReliefBands) {
      relief += Math.sin(local.x * x + local.y * y + local.z * z) * amplitude;
    }
    const localHeight = Math.max(Math.min(elevation, 0), elevation + relief * ruggedness * land);
    const beachHeight = water > 0 ? .004 * smoothstep(0, .04, water) * (1 - smoothstep(.47, .5, water)) : 0;
    return localHeight * land + beachHeight;
  }

  function interpolate(bottomLeft, bottomRight, topLeft, topRight, u, v, component) {
    const a = readPixel(bottomLeft, component);
    const b = readPixel(bottomRight, component);
    const c = readPixel(topLeft, component);
    const d = readPixel(topRight, component);
    const lower = a + (b - a) * u;
    return lower + (c + (d - c) * u - lower) * v;
  }

  function readPixel(index, component) {
    const offset = index * 4;
    if (component === 2) return pixels[offset + 2];
    return pixels[offset] * 256 + pixels[offset + 1];
  }

  function heightAt(position) {
    return sample(position, true);
  }

  function isWater(position) {
    return sample(position, false) >= .5;
  }

  function directionAt(latitude, longitude, result) {
    const phi = latitude * degrees;
    const theta = longitude * degrees + Math.PI;
    const horizontal = Math.cos(phi);
    return result.set(-horizontal * Math.cos(theta), Math.sin(phi), horizontal * Math.sin(theta))
      .applyQuaternion(rotation);
  }

  return {
    rotation, pixels, resetRotation, advanceRotation, heightAt, isWater, directionAt, contactDistance: surfaceContact(heightAt),
    minimumHeight: minimumHeight / 1000 - maximumLocalRelief,
    maximumHeight: maximumHeight / 1000 + maximumLocalRelief + .004,
  };
}
