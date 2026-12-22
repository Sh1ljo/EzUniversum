import { Data3DTexture, LinearFilter, LinearMipmapLinearFilter, MathUtils, RepeatWrapping, RGBAFormat } from './vendor/three.module.min.js';

export const detailVolumeSize = 64;
export const layerSpansKm = [88, 21, 5.1, 1.23, .297, .072, .0174, .0042];
export const preciseLayers = 2;
export const heightLayers = 7;
export const coarseLayers = 2;
export const crestGain = 1.3;
export const crestBase = .35;
export const beachHeightKm = .004;
export const coastNoiseStrength = 1.4;
const ridgeOffset = .3;
export const gradientRange = 4;
const texels = detailVolumeSize ** 3;
const wrap = detailVolumeSize - 1;

const profiles = {
  ridges: { shape: 'rolling', ridge: .45, slopes: [.03, .06, 0, .13, .13, .12, .11, .12] },
  craters: { shape: 'cratered', ridge: 0, slopes: [.02, .04, 0, .12, .13, .13, .12, .12] },
  volcanic: { shape: 'rolling', ridge: .6, slopes: [.03, .08, 0, .16, .16, .15, .13, .13] },
  scarps: { shape: 'cratered', ridge: 0, slopes: [.03, .07, 0, .13, .13, .12, .11, .12] },
  'ice-ridges': { shape: 'rolling', ridge: .8, slopes: [.03, .08, 0, .17, .16, .13, .10, .09] },
  dunes: { shape: 'dunes', ridge: 0, slopes: [.01, .02, 0, .06, .10, .12, .11, .07] },
  frost: { shape: 'rolling', ridge: .25, slopes: [.03, .07, 0, .14, .13, .10, .08, .08] },
  earth: { shape: 'rolling', ridge: .55, slopes: [.30, .36, .32, .24, .18, .13, .10, .10], crested: true },
};

function smoothstep(min, max, value) {
  const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
  return t * t * (3 - 2 * t);
}

function randomSequence(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function addGradientNoise(heights, cells, amplitude, random) {
  const lattice = new Float32Array(cells ** 3 * 3);
  for (let corner = 0; corner < lattice.length; corner += 3) {
    const vertical = random() * 2 - 1;
    const angle = random() * 2 * Math.PI;
    const horizontal = Math.sqrt(1 - vertical * vertical);
    lattice[corner] = horizontal * Math.cos(angle);
    lattice[corner + 1] = vertical;
    lattice[corner + 2] = horizontal * Math.sin(angle);
  }
  const step = cells / detailVolumeSize;
  const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
  let index = 0;
  for (let z = 0; z < detailVolumeSize; z++) {
    const cellZ = Math.floor(z * step), fz = z * step - cellZ, weightZ = fade(fz);
    for (let y = 0; y < detailVolumeSize; y++) {
      const cellY = Math.floor(y * step), fy = y * step - cellY, weightY = fade(fy);
      for (let x = 0; x < detailVolumeSize; x++) {
        const cellX = Math.floor(x * step), fx = x * step - cellX, weightX = fade(fx);
        let sum = 0;
        for (let corner = 0; corner < 8; corner++) {
          const dx = corner & 1, dy = corner >> 1 & 1, dz = corner >> 2;
          const offset = 3 * ((((cellZ + dz) % cells) * cells + (cellY + dy) % cells) * cells + (cellX + dx) % cells);
          const weight = (dx ? weightX : 1 - weightX) * (dy ? weightY : 1 - weightY) * (dz ? weightZ : 1 - weightZ);
          sum += weight * (lattice[offset] * (fx - dx) + lattice[offset + 1] * (fy - dy) + lattice[offset + 2] * (fz - dz));
        }
        heights[index++] += amplitude * sum;
      }
    }
  }
}

function addCraters(heights, count, random) {
  for (let crater = 0; crater < count; crater++) {
    const radius = 11 * (3.2 / 11) ** (crater / (count - 1));
    const depth = .09 * radius;
    const reach = Math.ceil(radius * 1.6);
    const centerX = random() * detailVolumeSize, centerY = random() * detailVolumeSize, centerZ = random() * detailVolumeSize;
    for (let z = Math.floor(centerZ) - reach; z <= centerZ + reach; z++) {
      for (let y = Math.floor(centerY) - reach; y <= centerY + reach; y++) {
        for (let x = Math.floor(centerX) - reach; x <= centerX + reach; x++) {
          const distance = Math.hypot(x - centerX, y - centerY, z - centerZ) / radius;
          if (distance > 1.6) continue;
          const index = ((z & wrap) * detailVolumeSize + (y & wrap)) * detailVolumeSize + (x & wrap);
          const inside = 1 - smoothstep(.7, 1.1, distance);
          const bowl = distance < 1 ? distance * distance - 1 : 0;
          heights[index] = heights[index] * (1 - .75 * inside) + depth * (bowl + .38 * Math.exp(-(((distance - 1) / .24) ** 2)));
        }
      }
    }
  }
}

const shapes = {
  rolling(heights) {
    const random = randomSequence(71);
    addGradientNoise(heights, 8, 1, random);
    addGradientNoise(heights, 16, .5, random);
  },
  cratered(heights) {
    const random = randomSequence(72);
    addGradientNoise(heights, 8, .7, random);
    addGradientNoise(heights, 16, .4, random);
    addCraters(heights, 190, random);
  },
  dunes(heights) {
    const random = randomSequence(73);
    addGradientNoise(heights, 4, 1, random);
    let index = 0;
    for (let z = 0; z < detailVolumeSize; z++) {
      for (let y = 0; y < detailVolumeSize; y++) {
        for (let x = 0; x < detailVolumeSize; x++, index++) {
          const phase = 2 * Math.PI * (6 * x + 3 * y + 2 * z) / detailVolumeSize + 3.2 * heights[index];
          heights[index] = Math.sin(phase) - .28 * Math.sin(2 * phase) + .5 * heights[index];
        }
      }
    }
  },
};

const volumes = new Map();

export function detailVolume(shape) {
  if (volumes.has(shape)) return volumes.get(shape);
  const heights = new Float32Array(texels);
  shapes[shape](heights);
  const gradients = new Float32Array(texels * 3);
  let mean = 0;
  let squared = 0;
  for (let index = 0; index < texels; index++) {
    const x = index & wrap, y = index >> 6 & wrap, z = index >> 12;
    const at = (i, j, k) => heights[((k & wrap) << 12) + ((j & wrap) << 6) + (i & wrap)];
    gradients[3 * index] = (at(x + 1, y, z) - at(x - 1, y, z)) * detailVolumeSize / 2;
    gradients[3 * index + 1] = (at(x, y + 1, z) - at(x, y - 1, z)) * detailVolumeSize / 2;
    gradients[3 * index + 2] = (at(x, y, z + 1) - at(x, y, z - 1)) * detailVolumeSize / 2;
    mean += heights[index] / texels;
    squared += (gradients[3 * index] ** 2 + gradients[3 * index + 1] ** 2 + gradients[3 * index + 2] ** 2) / texels;
  }
  const scale = 1 / Math.sqrt(squared);
  let heightRange = 0;
  for (let index = 0; index < texels; index++) heightRange = Math.max(heightRange, Math.abs(heights[index] - mean) * scale);
  const pixels = new Uint8Array(texels * 4);
  const encode = value => Math.round(127.5 + 127.5 * Math.max(-1, Math.min(1, value)));
  for (let index = 0; index < texels; index++) {
    pixels[4 * index] = encode((heights[index] - mean) * scale / heightRange);
    for (let axis = 0; axis < 3; axis++) pixels[4 * index + 1 + axis] = encode(gradients[3 * index + axis] * scale / gradientRange);
  }

  function sample(x, y, z) {
    x = (x - Math.floor(x)) * detailVolumeSize - .5;
    y = (y - Math.floor(y)) * detailVolumeSize - .5;
    z = (z - Math.floor(z)) * detailVolumeSize - .5;
    const column = Math.floor(x), row = Math.floor(y), slice = Math.floor(z);
    const fx = x - column, fy = y - row, fz = z - slice;
    const left = (column & wrap) << 2, right = (column + 1 & wrap) << 2;
    const front = (slice & wrap) << 14, back = (slice + 1 & wrap) << 14;
    const bottom = (row & wrap) << 8, top = (row + 1 & wrap) << 8;
    const line = offset => pixels[offset + left] + (pixels[offset + right] - pixels[offset + left]) * fx;
    const near = line(front + bottom) * (1 - fy) + line(front + top) * fy;
    const far = line(back + bottom) * (1 - fy) + line(back + top) * fy;
    return (near + (far - near) * fz) / 127.5 - 1;
  }

  const volume = { pixels, heightRange, gradientRange, sample };
  volumes.set(shape, volume);
  return volume;
}

export function detailTexture(volume, anisotropy = 1) {
  if (volume.texture) return volume.texture;
  const texture = new Data3DTexture(volume.pixels, detailVolumeSize, detailVolumeSize, detailVolumeSize);
  texture.format = RGBAFormat;
  texture.wrapS = texture.wrapT = texture.wrapR = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  volume.texture = texture;
  return texture;
}

export function createGroundDetail(profile, radiusKm) {
  const { shape, ridge, slopes: profileSlopes, crested = false } = profiles[profile];
  const volume = detailVolume(shape);
  const slopes = profileSlopes.map((slope, layer) => layerSpansKm[layer] < radiusKm * .6 ? slope : 0);
  const heightsKm = slopes.slice(0, heightLayers).map((slope, layer) => slope * layerSpansKm[layer] * volume.heightRange);
  const crestRange = crested ? 1 : 0;
  const coarse = new Float64Array(coarseLayers);
  const highestFactor = 1 + crestRange * (crestBase + crestGain - 1);
  const limitKm = heightsKm.reduce((sum, height, layer) => sum + height * (layer < coarseLayers ? 1 : highestFactor), 0);

  function shaped(value) {
    return value + (ridgeOffset - Math.abs(value) - value) * ridge;
  }

  function sampleCoarse(x, y, z) {
    for (let layer = 0; layer < coarseLayers; layer++) {
      const scale = radiusKm / layerSpansKm[layer];
      coarse[layer] = volume.sample(x * scale, y * scale, z * scale);
    }
    return coarse;
  }

  function heightAt(x, y, z) {
    sampleCoarse(x, y, z);
    let height = 0;
    for (let layer = 0; layer < coarseLayers; layer++) height += shaped(coarse[layer]) * heightsKm[layer];
    let factor = 1;
    if (crestRange) {
      const crest = smoothstep(-.5, .5, shaped(coarse[0]) + shaped(coarse[1]));
      factor = crestBase + crestGain * crest;
    }
    for (let layer = coarseLayers; layer < heightLayers; layer++) {
      if (!heightsKm[layer]) continue;
      const scale = radiusKm / layerSpansKm[layer];
      height += shaped(volume.sample(x * scale, y * scale, z * scale)) * heightsKm[layer] * factor;
    }
    return height;
  }

  return { volume, ridge, slopes, heightsKm, crested, limitKm, sampleCoarse, heightAt, coarse };
}

export function shoreSignal(coverage, coarse) {
  const wander = MathUtils.clamp(coarse[0] * .6 + coarse[1] * .4, -.6, .6);
  return .5 - coverage + wander * coastNoiseStrength * coverage * (1 - coverage) * 2;
}

export function coastalHeight(elevationKm, reliefKm, shore) {
  if (shore <= 0) return 0;
  const land = smoothstep(.01, .3, shore);
  return Math.max(Math.min(elevationKm, 0), elevationKm + reliefKm) * land + beachHeightKm * smoothstep(0, .04, shore);
}

export const groundDetailShader = `
  uniform sampler3D detailVolume;
  uniform vec3 layerOrigin[${layerSpansKm.length}];
  uniform float layerSlope[${layerSpansKm.length}];
  uniform float layerRidge;
  uniform float detailHeightRange;
  const float layerSpan[${layerSpansKm.length}] = float[${layerSpansKm.length}](${layerSpansKm.map(span => span.toFixed(5)).join(', ')});

  float shapedHeight(float value) {
    return mix(value, ${ridgeOffset.toFixed(2)} - abs(value), layerRidge);
  }

  float crestFactor(vec2 coarse) {
    #ifdef CRESTED
      return ${crestBase.toFixed(3)} + ${crestGain.toFixed(3)} * smoothstep(-0.5, 0.5, shapedHeight(coarse.x) + shapedHeight(coarse.y));
    #else
      return 1.0;
    #endif
  }

  float shoreSignal(float coverage, vec2 coarse) {
    float wander = clamp(coarse.x * 0.6 + coarse.y * 0.4, -0.6, 0.6);
    return 0.5 - coverage + wander * ${(coastNoiseStrength * 2).toFixed(3)} * coverage * (1.0 - coverage);
  }
`;
