import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { deflateSync } from 'node:zlib';

const permutation = new Uint8Array(512);
{
  let state = 0x2545f491;
  const order = Array.from({ length: 256 }, (_, index) => index);
  for (let i = 255; i > 0; i--) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    const j = (state >>> 0) % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  for (let i = 0; i < 512; i++) permutation[i] = order[i & 255];
}

const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = value => Math.max(0, Math.min(1, value));

function smoothstep(edge0, edge1, value) {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function gradient(hash, x, y, z) {
  const h = hash & 15;
  const u = h < 8 ? x : y;
  const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
  return ((h & 1) ? -u : u) + ((h & 2) ? -v : v);
}

function perlin(x, y, z) {
  const floorX = Math.floor(x), floorY = Math.floor(y), floorZ = Math.floor(z);
  const X = floorX & 255, Y = floorY & 255, Z = floorZ & 255;
  x -= floorX;
  y -= floorY;
  z -= floorZ;
  const u = fade(x), v = fade(y), w = fade(z);
  const A = permutation[X] + Y, AA = permutation[A] + Z, AB = permutation[A + 1] + Z;
  const B = permutation[X + 1] + Y, BA = permutation[B] + Z, BB = permutation[B + 1] + Z;
  const near = lerp(
    lerp(gradient(permutation[AA], x, y, z), gradient(permutation[BA], x - 1, y, z), u),
    lerp(gradient(permutation[AB], x, y - 1, z), gradient(permutation[BB], x - 1, y - 1, z), u), v);
  const far = lerp(
    lerp(gradient(permutation[AA + 1], x, y, z - 1), gradient(permutation[BA + 1], x - 1, y, z - 1), u),
    lerp(gradient(permutation[AB + 1], x, y - 1, z - 1), gradient(permutation[BB + 1], x - 1, y - 1, z - 1), u), v);
  return lerp(near, far, w);
}

const octaveRotation = [0, .8, .6, -.8, .36, -.48, -.6, -.48, .64];

function fbm(x, y, z, octaves, salt) {
  x += salt * 7.31;
  y += salt * 3.17;
  z += salt * 5.93;
  let sum = 0, amplitude = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amplitude * perlin(x, y, z);
    norm += amplitude;
    amplitude *= .5;
    const [a, b, c, d, e, f, g, h, k] = octaveRotation;
    const nextX = (a * x + b * y + c * z) * 2.02;
    const nextY = (d * x + e * y + f * z) * 2.02;
    z = (g * x + h * y + k * z) * 2.02;
    x = nextX;
    y = nextY;
  }
  return 2 * sum / norm;
}

function ridged(x, y, z, octaves, salt) {
  x += salt * 7.31;
  y += salt * 3.17;
  z += salt * 5.93;
  let sum = 0, amplitude = 1, norm = 0, weight = 1;
  for (let i = 0; i < octaves; i++) {
    let crest = clamp01(1 - 2.2 * Math.abs(perlin(x, y, z)));
    crest *= crest * weight;
    weight = clamp01(crest * 1.6);
    sum += amplitude * crest;
    norm += amplitude;
    amplitude *= .5;
    const [a, b, c, d, e, f, g, h, k] = octaveRotation;
    const nextX = (a * x + b * y + c * z) * 2.02;
    const nextY = (d * x + e * y + f * z) * 2.02;
    z = (g * x + h * y + k * z) * 2.02;
    x = nextX;
    y = nextY;
  }
  return sum / norm * 1.6;
}

function hash3(ix, iy, iz, salt) {
  let h = Math.imul(ix, 0x8da6b343) ^ Math.imul(iy, 0xd8163841) ^ Math.imul(iz, 0xcb1ab31f) ^ Math.imul(salt, 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

const cell = { gap: 0, id: 0, nearest: 0 };

function cellular(x, y, z, salt) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let first = 9, second = 9, id = 0;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
    const cx = ix + dx, cy = iy + dy, cz = iz + dz;
    const ox = cx + hash3(cx, cy, cz, salt) - x;
    const oy = cy + hash3(cx, cy, cz, salt + 1) - y;
    const oz = cz + hash3(cx, cy, cz, salt + 2) - z;
    const distance = ox * ox + oy * oy + oz * oz;
    if (distance < first) {
      second = first;
      first = distance;
      id = hash3(cx, cy, cz, salt + 3);
    } else if (distance < second) second = distance;
  }
  cell.nearest = Math.sqrt(first);
  cell.gap = Math.sqrt(second) - cell.nearest;
  cell.id = id;
  return cell;
}

const crater = { height: 0, fresh: 0 };

function craters(x, y, z, frequency, density, salt) {
  const px = x * frequency, py = y * frequency, pz = z * frequency;
  const ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz);
  let height = 0, fresh = 0;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
    const cx = ix + dx, cy = iy + dy, cz = iz + dz;
    if (hash3(cx, cy, cz, salt) > density) continue;
    const size = hash3(cx, cy, cz, salt + 4);
    const radius = .12 + .32 * size * size;
    const ox = cx + .25 + .5 * hash3(cx, cy, cz, salt + 1) - px;
    const oy = cy + .25 + .5 * hash3(cx, cy, cz, salt + 2) - py;
    const oz = cz + .25 + .5 * hash3(cx, cy, cz, salt + 3) - pz;
    const d = Math.sqrt(ox * ox + oy * oy + oz * oz) / radius;
    if (d > 2.2) continue;
    const bowl = d < 1 ? d * d - 1 : 0;
    const rim = .32 * Math.exp(-(((d - 1) / .22) ** 2));
    const ejecta = d > 1 ? .08 * (1 - smoothstep(1, 2.2, d)) : 0;
    const peak = size > .6 ? .3 * Math.exp(-((d / .16) ** 2)) : 0;
    height += (bowl + rim + ejecta + peak) * radius / .44;
    if (hash3(cx, cy, cz, salt + 5) > .72) fresh = Math.max(fresh, 1 - smoothstep(.7, 2.1, d));
  }
  crater.height = height;
  crater.fresh = fresh;
  return crater;
}

const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const scale = (color, factor) => [color[0] * factor, color[1] * factor, color[2] * factor];
const tint = (color, filter) => [color[0] * filter[0], color[1] * filter[1], color[2] * filter[2]];

function warped(x, y, z, frequency, amount, salt) {
  return [
    x + amount * fbm(x * frequency, y * frequency, z * frequency, 4, salt),
    y + amount * fbm(x * frequency, y * frequency, z * frequency, 4, salt + 1),
    z + amount * fbm(x * frequency, y * frequency, z * frequency, 4, salt + 2),
  ];
}

function aroundAxis(x, y, z, ax, ay, az, angle) {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const along = ax * x + ay * y + az * z;
  return [
    x * cos + (ay * z - az * y) * sin + ax * along * (1 - cos),
    y * cos + (az * x - ax * z) * sin + ay * along * (1 - cos),
    z * cos + (ax * y - ay * x) * sin + az * along * (1 - cos),
  ];
}

function proximaB(x, y, z) {
  const day = x;
  const [wx, wy, wz] = warped(x, y, z, 1.7, .22, 1);
  const continents = fbm(wx * 1.3, wy * 1.3, wz * 1.3, 8, 11);
  const rangeMask = smoothstep(-.1, .3, fbm(x * 1.1, y * 1.1, z * 1.1, 3, 13));
  const ranges = ridged(wx * 2.4, wy * 2.4, wz * 2.4, 8, 17) * rangeMask;
  const broad = continents * 3600;
  let height = broad + ranges * 3400;
  const floodLevel = -1300 + 500 * fbm(x * .9, y * .9, z * .9, 3, 19);
  const flooded = smoothstep(floodLevel + 260, floodLevel - 160, height);
  height += (floodLevel + 50 * fbm(x * 40, y * 40, z * 40, 3, 23) - height) * flooded * .94;
  const preserved = 1 - flooded * .7;
  const basins = craters(x, y, z, 4.5, .35, 31).height * 3000 * preserved;
  let fresh = crater.fresh;
  const large = craters(x, y, z, 13, .45, 37).height * 1500 * preserved;
  fresh = Math.max(fresh, crater.fresh);
  const small = craters(x, y, z, 38, .5, 41).height * 600;
  fresh = Math.max(fresh, crater.fresh * .7);
  const tiny = craters(x, y, z, 110, .55, 43).height * 220;
  height += basins + large + small + tiny + fbm(x * 90, y * 90, z * 90, 4, 47) * 140;

  const albedo = fbm(x * 6, y * 6, z * 6, 6, 53);
  let rock = mix([108, 80, 64], [162, 122, 94], smoothstep(-.5, .6, continents + albedo * .5));
  rock = mix(rock, [66, 51, 47], flooded * .85);
  rock = mix(rock, [88, 66, 56], smoothstep(.15, .7, ranges) * .55);
  rock = mix(rock, [194, 160, 128], fresh * .45);
  rock = scale(rock, .84 + .32 * (.5 + .5 * fbm(x * 48, y * 48, z * 48, 4, 59)));
  rock = mix(rock, tint(rock, [1.1, .95, .84]), smoothstep(.2, .9, day));

  const nightness = smoothstep(.16, -.55, day + .26 * fbm(x * 1.8, y * 1.8, z * 1.8, 5, 61));
  const iceSurface = broad + 6200 * nightness - 2600 + 180 * fbm(x * 6, y * 6, z * 6, 5, 67);
  const iceDepth = iceSurface - height;
  const cover = smoothstep(-60, 160, iceDepth) * smoothstep(.3, .08, day);
  height = lerp(height, Math.max(height, iceSurface), cover);
  let ice = mix([228, 236, 246], [184, 200, 222], .5 + .5 * fbm(x * 7, y * 7, z * 7, 5, 71));
  const margin = cover * (1 - smoothstep(0, 1300, iceDepth));
  const crevasses = smoothstep(.55, .9, ridged(x * 34, y * 20, z * 34, 3, 73));
  ice = mix(ice, [140, 170, 208], margin * .5);
  ice = mix(ice, [92, 116, 152], crevasses * margin * .6);
  ice = mix(ice, [243, 246, 252], smoothstep(-.2, -.8, day) * .5);
  ice = scale(ice, .95 + .1 * (.5 + .5 * fbm(x * 120, y * 120, z * 120, 3, 79)));
  return [...mix(rock, ice, cover), height];
}

function trappist1e(x, y, z) {
  const day = x;
  const [wx, wy, wz] = warped(x, y, z, 1.6, .25, 101);
  const continents = fbm(wx * 1.5, wy * 1.5, wz * 1.5, 8, 107);
  const ranges = ridged(wx * 3, wy * 3, wz * 3, 7, 109) * smoothstep(0, .35, fbm(x * 1.3, y * 1.3, z * 1.3, 3, 111));
  const land = continents * 4800 + ranges * 2600 - 700;
  const coast = smoothstep(-30, 30, land);
  const relief = land + fbm(x * 80, y * 80, z * 80, 4, 113) * 110 + craters(x, y, z, 30, .3, 117).height * 260;
  const temperature = day + .12 * fbm(x * 2, y * 2, z * 2, 4, 115);
  const liquid = smoothstep(.3, .44, temperature);
  const height = Math.max(0, relief) * coast + (1 - liquid) * 4 * (1 - coast);

  const lapse = temperature - Math.max(0, land) / 14000;
  let rock = mix([134, 100, 76], [178, 146, 106], .5 + .5 * fbm(x * 5, y * 5, z * 5, 6, 121));
  rock = mix(rock, [146, 84, 62], smoothstep(.1, .6, fbm(x * 3, y * 3, z * 3, 5, 119)) * .55);
  rock = mix(rock, [78, 70, 66], smoothstep(.2, .65, fbm(x * 7, y * 7, z * 7, 5, 118)) * .5);
  rock = mix(rock, [92, 80, 72], smoothstep(.2, .7, ranges) * .6);
  rock = mix(rock, [188, 166, 128], smoothstep(350, 0, land) * .4);
  rock = scale(rock, .86 + .28 * (.5 + .5 * fbm(x * 60, y * 60, z * 60, 4, 125)));
  const snow = smoothstep(.34, .02, lapse + .16 * fbm(x * 6, y * 6, z * 6, 5, 123)) * (1 - .55 * smoothstep(.45, .8, ranges));
  const ground = mix(rock, [232, 238, 246], snow);

  let water = mix([32, 102, 128], [10, 36, 82], smoothstep(0, 2400, -land));
  water = scale(water, .94 + .12 * (.5 + .5 * fbm(x * 30, y * 30, z * 30, 3, 127)));
  const marginal = smoothstep(.2, .3, temperature);
  const floes = cellular(x * 90, y * 90, z * 90, 131);
  const lead = smoothstep(.06, .01, floes.gap);
  const brash = smoothstep(marginal * .8 - .1, marginal * .8, 1 - floes.id) * marginal;
  let seaIce = mix([226, 235, 245], [190, 207, 226], .5 + .5 * fbm(x * 9, y * 9, z * 9, 5, 137));
  seaIce = mix(seaIce, [247, 250, 253], smoothstep(.6, .9, ridged(x * 22, y * 22, z * 22, 3, 139)) * .5);
  seaIce = mix(seaIce, water, Math.max(lead * (.12 + .6 * marginal), brash * .8));
  const sea = mix(seaIce, water, liquid);
  let surface = mix(sea, ground, coast);

  const [, cy, cz] = aroundAxis(x, y, z, 1, 0, 0, 1.1 * (1 - day));
  const cloudField = fbm(x * 5, cy * 5, cz * 5, 7, 141) + .35 * fbm(x * 18, y * 18, z * 18, 4, 143);
  const deck = smoothstep(.35, .85, day) * smoothstep(.05, .6, cloudField);
  surface = mix(surface, [244, 246, 250], deck * .5 * (1 - coast * .5));
  return [...surface, height];
}

const lineae = [[2.2, .03, 320, .55, 211, [.8, .6, 0]], [3.6, .024, 240, .5, 212, [0, .6, .8]], [4.6, .022, 200, .45, 213, [.6, 0, -.8]],
  [9.5, .017, 110, .35, 217, [.36, .48, .8]], [21, .013, 50, .25, 219, [-.48, .8, .36]]];

function trappist1f(x, y, z) {
  const day = x;
  let height = fbm(x * 1.2, y * 1.2, z * 1.2, 6, 201) * 900;
  let ice = mix([216, 229, 243], [182, 199, 222], .5 + .5 * fbm(x * 4, y * 4, z * 4, 6, 203));
  const [wx, wy, wz] = warped(x, y, z, 2, .12, 205);
  let stain = 0;
  for (const [frequency, width, ridgeHeight, stainStrength, salt, [ax, ay, az]] of lineae) {
    const along = (wx * ax + wy * ay + wz * az) * -.8;
    const sx = (wx + along * ax) * frequency, sy = (wy + along * ay) * frequency, sz = (wz + along * az) * frequency;
    const offset = Math.abs(fbm(sx, sy, sz, 2, salt)) / width;
    if (offset > 4) continue;
    height += ridgeHeight * (Math.exp(-((offset - 1) ** 2) / .18) - .6 * Math.exp(-(offset * offset) / .12));
    stain = Math.max(stain, stainStrength * Math.exp(-((offset / 2.6) ** 2)));
  }
  ice = mix(ice, [164, 118, 92], stain);

  const chaos = smoothstep(.36, .6, fbm(x * 1.7, y * 1.7, z * 1.7, 5, 223));
  if (chaos > 0) {
    const blocks = cellular(x * 26, y * 26, z * 26, 227);
    const raft = smoothstep(.02, .1, blocks.gap);
    height += chaos * (raft * (60 + 220 * blocks.id) - (1 - raft) * 160 - 140);
    ice = mix(ice, mix([146, 108, 88], [206, 214, 228], raft), chaos * .8);
  }
  height += craters(x, y, z, 7, .18, 231).height * 700 + craters(x, y, z, 22, .25, 235).height * 220;
  const fresh = crater.fresh;
  ice = mix(ice, [236, 242, 250], fresh * .4);

  const melt = smoothstep(.78, .97, day + .05 * fbm(x * 3, y * 3, z * 3, 4, 237));
  const ponds = smoothstep(.1, .35, fbm(x * 9, y * 9, z * 9, 5, 233)) * melt;
  height = lerp(height, -40, ponds * .9);
  ice = mix(ice, [172, 204, 236], melt * .5);
  ice = mix(ice, [62, 104, 156], ponds * .85);
  ice = mix(ice, [241, 245, 251], smoothstep(-.1, -.7, day) * .55);
  ice = scale(ice, .94 + .12 * (.5 + .5 * fbm(x * 100, y * 100, z * 100, 3, 239)));
  return [...ice, height + fbm(x * 70, y * 70, z * 70, 4, 241) * 60];
}

const vortices = [[.6, .66, 1.1, .2, 3.4], [-1.9, .62, -.9, .16, -3], [2.6, -.64, 1.3, .22, -3.6], [-.4, -.7, -2.2, .15, 3], [1.7, .2, -2.6, .1, 2.6]]
  .map(([lon, lat, , radius, strength], index) => {
    const ring = Math.cos(lat);
    return [ring * Math.cos(lon), Math.sin(lat), ring * Math.sin(lon), radius, strength, index];
  });

function hd189733b(x, y, z) {
  let px = x, py = y, pz = z, core = 0;
  for (const [cx, cy, cz, radius, strength] of vortices) {
    const distance = Math.acos(Math.max(-1, Math.min(1, px * cx + py * cy + pz * cz)));
    if (distance > radius * 2.6) continue;
    const swirl = Math.exp(-((distance / radius) ** 2));
    [px, py, pz] = aroundAxis(px, py, pz, cx, cy, cz, strength * swirl);
    core += Math.sign(strength) * smoothstep(radius * .7, radius * .2, distance);
  }
  const jet = 1 - smoothstep(.25, .45, Math.abs(py));
  const [jx, , jz] = aroundAxis(px, py, pz, 0, 1, 0, 2.4 * Math.abs(py) * jet);
  px = jx;
  pz = jz;
  const flowX = fbm(px * 2.2, py * 6, pz * 2.2, 5, 251);
  const flowY = fbm(px * 2.2 + 5.2, py * 6 + 1.3, pz * 2.2, 5, 253);
  const belts = fbm(3.1, py * 4.2 + .35 * flowY, 1.7, 5, 245);
  const streaks = fbm(px * 2.6 + 1.1 * flowX, py * 19 + 2.6 * flowY, pz * 2.6 + 1.1 * flowX, 7, 247);
  const fine = fbm(px * 9 + flowX, py * 40 + flowY * 4, pz * 9 + flowX, 5, 249);

  let gas = mix([12, 34, 102], [42, 98, 192], smoothstep(-.8, .8, belts + streaks * .55));
  gas = mix(gas, [100, 158, 232], smoothstep(.15, .7, streaks + fine * .3) * .55);
  gas = mix(gas, [9, 24, 74], smoothstep(-.2, -.75, streaks + fine * .3) * .5);
  gas = mix(gas, [136, 186, 244], jet * smoothstep(.35, .8, fine + streaks * .4) * .35);
  gas = mix(gas, [150, 196, 246], clamp01(core) * .35);
  gas = mix(gas, [8, 20, 64], clamp01(-core) * .45);

  const hotX = Math.cos(.5), hotZ = -Math.sin(.5);
  const hotspot = Math.max(0, x * hotX + z * hotZ);
  gas = mix(gas, tint(gas, [1.25, 1.25, 1.15]), smoothstep(.2, .95, hotspot) * .7);
  gas = mix(gas, [168, 206, 248], smoothstep(.85, 1, hotspot) * .22);
  gas = mix(gas, tint(gas, [.62, .58, .82]), smoothstep(0, -.7, x) * .5);
  const polar = smoothstep(.72, .97, Math.abs(y));
  gas = mix(gas, [10, 22, 66], polar * (.4 + .25 * fine));
  return [...scale(gas, .96 + .08 * fine), 0];
}

function k2141b(x, y, z) {
  const day = x;
  const [wx, wy, wz] = warped(x, y, z, 2, .16, 301);
  const shoreline = .55 + .07 * fbm(wx * 2.2, wy * 2.2, wz * 2.2, 5, 303);
  const magma = smoothstep(shoreline - .015, shoreline + .015, day);
  const heat = smoothstep(shoreline, 1, day);
  const cold = smoothstep(.15, -.35, day);
  const relief = fbm(wx * 1.6, wy * 1.6, wz * 1.6, 7, 305);
  const ranges = ridged(wx * 2.8, wy * 2.8, wz * 2.8, 7, 307) * smoothstep(-.1, .3, fbm(x * 1.2, y * 1.2, z * 1.2, 3, 309));
  let crust = 180 + Math.abs(relief) * 1500 + ranges * (1200 + 3600 * cold);
  crust += craters(x, y, z, 12, .4 * cold, 311).height * 1400 * cold;
  const fissures = smoothstep(.82, .97, ridged(wx * 9, wy * 9, wz * 9, 4, 313));
  const lavaReach = smoothstep(-.05, shoreline, day);
  crust -= fissures * lavaReach * 140;
  crust += fbm(x * 90, y * 90, z * 90, 4, 317) * 120;
  const height = lerp(crust, 0, magma);

  const { gap: raftGap, id: raftId } = cellular(wx * 24, wy * 24, wz * 24, 319);
  const rim = smoothstep(.09, .01, raftGap);
  const covered = raftId < .78 - .7 * heat ? 1 - rim : 0;
  const convection = cellular(x * 70, y * 70, z * 70, 323);
  let lava = mix([214, 70, 16], [255, 150, 48], heat);
  lava = mix(lava, [255, 218, 128], smoothstep(.035, 0, convection.gap) * (.25 + .5 * heat));
  lava = scale(lava, .9 + .16 * convection.nearest);
  lava = mix(lava, scale([52, 30, 24], .8 + .5 * raftId), covered);

  let basalt = mix([40, 32, 30], [76, 62, 56], .5 + .5 * fbm(x * 7, y * 7, z * 7, 6, 327));
  basalt = mix(basalt, [104, 46, 26], lavaReach * .35 * (.5 + .5 * relief));
  basalt = mix(basalt, [255, 120, 30], fissures * lavaReach * .9);
  const pools = smoothstep(.45, .7, fbm(x * 5, y * 5, z * 5, 5, 329)) * lavaReach * smoothstep(.1, .4, day);
  basalt = mix(basalt, [236, 98, 24], pools * .8);
  let night = mix([46, 50, 60], [82, 86, 98], .5 + .5 * fbm(x * 6, y * 6, z * 6, 6, 331));
  const condensate = smoothstep(.05, .45, fbm(x * 4, y * 4, z * 4, 5, 333)) * smoothstep(.05, -.2, day) * smoothstep(-.85, -.3, day);
  night = mix(night, [196, 198, 206], condensate * .75 + smoothstep(1500, -200, crust) * cold * .3);
  night = scale(night, .88 + .24 * (.5 + .5 * fbm(x * 110, y * 110, z * 110, 3, 337)));
  const ground = mix(basalt, night, smoothstep(.1, -.25, day + .06 * relief));
  return [...mix(ground, lava, magma), height];
}

function lhs1140b(x, y, z) {
  const day = x;
  const edge = .983 + .004 * fbm(x * 6, y * 6, z * 6, 4, 401);
  const open = smoothstep(edge - .003, edge + .003, day);
  const packIce = smoothstep(.92, edge - .008, day);
  const thickness = smoothstep(edge, .55, day);
  const [wx, wy, wz] = warped(x, y, z, 1.5, .2, 403);
  const sheet = fbm(wx * 1.4, wy * 1.4, wz * 1.4, 7, 405) * 1100 + 1600 * thickness;
  const peaks = ridged(wx * 4.5, wy * 4.5, wz * 4.5, 8, 407) * smoothstep(-.1, .5, fbm(x * 1.3, y * 1.3, z * 1.3, 3, 409));
  const bedrock = peaks * 4600 - 1900 + fbm(x * 40, y * 40, z * 40, 4, 411) * 160;
  const nunatak = smoothstep(-40, 80, bedrock - sheet);
  const iceHeight = sheet * smoothstep(.0, .55, thickness) + fbm(x * 30, y * 30, z * 30, 4, 413) * 40;
  const height = lerp(Math.max(iceHeight, bedrock), 0, open);

  const distance = Math.sqrt(y * y + z * z) + 1e-6;
  const flow = fbm(y / distance * 7, z / distance * 7, Math.acos(Math.max(-1, Math.min(1, day))) * 2.5, 5, 415);
  const plateau = smoothstep(200, 2600, iceHeight);
  let ice = mix([196, 212, 232], [232, 238, 246], plateau);
  ice = mix(ice, [176, 196, 224], smoothstep(.1, .7, fbm(x * 5, y * 5, z * 5, 6, 417)) * .45);
  ice = mix(ice, [212, 222, 236], smoothstep(-.2, .5, flow) * (1 - thickness) * .6);
  ice = mix(ice, [126, 166, 210], smoothstep(.75, .93, day) * smoothstep(.1, .5, fbm(x * 9, y * 9, z * 9, 4, 419)) * .65);
  ice = mix(ice, [176, 162, 146], smoothstep(.3, .7, fbm(x * 3, y * 12, z * 3, 5, 421)) * smoothstep(.2, .8, day) * .32);
  ice = mix(ice, scale(ice, .82), smoothstep(.5, .85, ridged(x * 26, y * 26, z * 26, 4, 422)) * (1 - plateau) * .6);
  ice = mix(ice, [240, 245, 251], smoothstep(-.1, -.7, day) * .6);
  ice = scale(ice, .95 + .1 * (.5 + .5 * fbm(x * 110, y * 110, z * 110, 3, 423)));
  let rock = mix([92, 88, 88], [132, 124, 118], .5 + .5 * fbm(x * 30, y * 30, z * 30, 5, 425));
  rock = mix(rock, [226, 232, 240], smoothstep(.3, .8, fbm(x * 70, y * 70, z * 70, 4, 426)) * .55);
  let surface = mix(ice, rock, nunatak * (1 - open));

  const water = mix([22, 70, 112], [10, 36, 84], smoothstep(edge, 1, day));
  const floes = cellular(x * 140, y * 140, z * 140, 427);
  const floeIce = mix([230, 238, 246], [196, 214, 232], floes.id);
  const brash = smoothstep(.94, edge, day);
  const openWater = Math.max(smoothstep(brash - .08, brash, 1 - floes.id) * brash, smoothstep(.05, .01, floes.gap) * (.2 + .6 * brash));
  const pack = mix(floeIce, water, openWater * .85);
  surface = mix(surface, pack, packIce * (1 - open));
  surface = mix(surface, water, open);

  const [, cy, cz] = aroundAxis(x, y, z, 1, 0, 0, 5 * (1 - day));
  const cloud = smoothstep(.0, .5, fbm(x * 9, cy * 9, cz * 9, 6, 429)) * smoothstep(.93, .99, day);
  surface = mix(surface, [242, 245, 250], cloud * .45);
  return [...surface, height];
}

function k218b(x, y, z) {
  const day = x;
  const [wx, wy, wz] = warped(x, y, z, 1.8, .3, 501);
  let ocean = mix([12, 44, 92], [26, 84, 132], .5 + .5 * fbm(wx * 3, wy * 3, wz * 3, 6, 503));
  ocean = mix(ocean, [44, 112, 150], smoothstep(.3, .9, day) * .3);
  const flowX = fbm(x * 2, y * 5, z * 2, 5, 505);
  const flowY = fbm(x * 2 + 3.1, y * 5 + 1.7, z * 2, 5, 507);
  const bands = fbm(x * 2.4 + flowX, y * 11 + 2 * flowY, z * 2.4 + flowX, 7, 509);
  const [, cy, cz] = aroundAxis(x, y, z, 1, 0, 0, 1.4 * (1 - day));
  const storm = fbm(x * 4, cy * 4, cz * 4, 5, 511) + .3 * fbm(x * 14, y * 14, z * 14, 4, 512);
  const deck = smoothstep(.15, .85, day);
  const cumulus = smoothstep(.2, .55, fbm(x * 26, y * 26, z * 26, 5, 513) + storm * .5);
  const cloud = clamp01(smoothstep(.05, .55, bands) * .75 + deck * smoothstep(-.1, .4, storm) * (.55 + .45 * cumulus));
  const shadow = smoothstep(.05, .55, fbm(x * 2.4 + flowX + .02, y * 11 + 2 * flowY, z * 2.4 + flowX + .02, 7, 509));
  ocean = scale(ocean, 1 - .35 * shadow * (1 - cloud));
  let sky = mix(ocean, [236, 242, 250], cloud * .85);
  sky = mix(sky, [150, 192, 214], .14 + .2 * smoothstep(.7, .97, Math.abs(y)));
  return [...sky, 0];
}

function cancri55e(x, y, z) {
  const [day] = aroundAxis(x, y, z, 0, 1, 0, -.7);
  const [wx, wy, wz] = warped(x, y, z, 1.6, .2, 701);
  const shoreline = .16 + .1 * fbm(wx * 2, wy * 2, wz * 2, 5, 703);
  const magma = smoothstep(shoreline - .02, shoreline + .02, day);
  const heat = smoothstep(shoreline, 1, day);
  const far = smoothstep(-.1, -.7, x);
  const relief = fbm(wx * 1.8, wy * 1.8, wz * 1.8, 7, 705);
  const ranges = ridged(wx * 3.2, wy * 3.2, wz * 3.2, 7, 707) * smoothstep(-.2, .3, fbm(x * 1.1, y * 1.1, z * 1.1, 3, 709));
  let crust = 220 + Math.abs(relief) * 1300 + ranges * (900 + 2600 * far);
  crust += craters(x, y, z, 10, .3 * far, 711).height * 1000 * far;
  const fissures = smoothstep(.84, .97, ridged(wx * 8, wy * 8, wz * 8, 4, 713));
  crust -= fissures * 120;
  crust += fbm(x * 90, y * 90, z * 90, 4, 715) * 110;
  const height = lerp(crust, 0, magma);

  const swirl = fbm(wx * 6, wy * 6, wz * 6, 6, 717);
  const [sx, sy, sz] = warped(wx, wy, wz, 5, .12, 729);
  const currents = ridged(sx * 7, sy * 7, sz * 7, 5, 731);
  const convection = cellular(x * 55, y * 55, z * 55, 719);
  let lava = mix([176, 44, 12], [246, 128, 36], heat * .8 + .2 * (.5 + .5 * swirl));
  lava = mix(lava, [255, 206, 120], smoothstep(.55, .95, currents) * (.35 + .45 * heat));
  lava = mix(lava, [255, 238, 182], smoothstep(.85, 1, heat) * smoothstep(.3, .8, currents) * .5);
  lava = mix(lava, [96, 26, 12], smoothstep(.06, 0, convection.gap) * (1 - heat) * .7);
  const { gap: raftGap, id: raftId } = cellular(wx * 18, wy * 18, wz * 18, 733);
  const raft = raftId < .42 - .45 * heat ? smoothstep(.0, .08, raftGap) : 0;
  lava = mix(lava, scale([46, 30, 26], .8 + .5 * raftId), raft * .9);

  let rock = mix([28, 28, 32], [66, 63, 68], .5 + .5 * fbm(x * 8, y * 8, z * 8, 6, 721));
  rock = mix(rock, [96, 54, 34], smoothstep(-.25, shoreline, day) * .45 * (.5 + .5 * relief));
  const grains = cellular(x * 120, y * 120, z * 120, 723);
  rock = mix(rock, [188, 194, 208], smoothstep(.96, 1, grains.id) * smoothstep(.35, .1, grains.nearest) * .55);
  rock = mix(rock, [232, 96, 28], fissures * (.3 + .55 * smoothstep(-.6, shoreline, day)));
  rock = scale(rock, .9 + .2 * (.5 + .5 * fbm(x * 110, y * 110, z * 110, 3, 725)));
  const surface = mix(rock, lava, magma);
  const veil = smoothstep(.25, .85, fbm(x * 3, y * 9, z * 3, 5, 727)) * .14;
  return [...mix(surface, [214, 172, 138], veil), height];
}

function wasp76b(x, y, z) {
  const day = x;
  const [hot] = aroundAxis(x, y, z, 0, 1, 0, -.45);
  const flowX = fbm(x * 2, y * 7, z * 2, 5, 601);
  const flowY = fbm(x * 2 + 4.1, y * 7 + 2.3, z * 2, 5, 603);
  const bands = fbm(2.3, y * 5 + .4 * flowY, 1.1, 5, 605);
  const streaks = fbm(x * 2.4 + flowX, y * 22 + 2.2 * flowY, z * 2.4 + flowX, 7, 607);
  const fine = fbm(x * 10 + flowX, y * 44 + flowY * 4, z * 10 + flowX, 5, 609);

  const zonal = Math.sin(y * 11 + flowY * 1.4 + .6 * streaks);
  let dayGas = mix([206, 116, 58], [250, 196, 128], smoothstep(-.8, .8, zonal * .7 + bands * .6 + streaks * .3));
  dayGas = mix(dayGas, [168, 78, 40], smoothstep(.35, .95, -zonal) * smoothstep(.1, .6, Math.abs(y)) * .4);
  dayGas = mix(dayGas, [255, 230, 186], smoothstep(.55, 1, hot) * .55);
  dayGas = mix(dayGas, [176, 86, 46], smoothstep(.2, -.7, streaks + fine * .3) * .3);

  const evening = smoothstep(-.3, .7, z);
  const condensing = smoothstep(.15, -.25, day + .08 * fine);
  const ironCloud = smoothstep(-.05, .5, streaks * .6 + .4 * zonal + .5 * fbm(x * 3, y * 26, z * 3, 5, 611)) * condensing * (.35 + .65 * evening);
  let night = mix([54, 26, 22], [92, 46, 34], .5 + .3 * bands + .2 * zonal);
  night = mix(night, [146, 146, 156], ironCloud * .75);
  night = mix(night, [196, 198, 212], ironCloud * smoothstep(.4, .9, fine + streaks) * .4);

  let gas = mix(dayGas, night, smoothstep(.15, -.2, day + .05 * streaks));
  gas = mix(gas, [164, 66, 34], Math.exp(-(((day - .02) / .12) ** 2)) * .35);
  gas = mix(gas, scale(gas, .74), smoothstep(.75, .97, Math.abs(y)) * .5);
  return [...scale(gas, .96 + .08 * fine), 0];
}

function barnardB(x, y, z) {
  const [wx, wy, wz] = warped(x, y, z, 1.6, .18, 801);
  const provinces = fbm(wx * 1.4, wy * 1.4, wz * 1.4, 7, 803);
  const plains = smoothstep(.02, .22, fbm(wx * 1.9, wy * 1.9, wz * 1.9, 5, 805));
  const wrinkles = smoothstep(.6, .95, ridged(wx * 5, wy * 5, wz * 5, 4, 807)) * plains;
  const preserved = 1 - .75 * plains;
  let height = provinces * 1500 * (1 - .7 * plains) - 500 * plains + wrinkles * 260;
  height += craters(x, y, z, 3.2, .4, 809).height * 3200 * (1 - .4 * plains);
  let fresh = crater.fresh;
  height += craters(x, y, z, 9, .55, 815).height * 1700 * preserved;
  fresh = Math.max(fresh, crater.fresh * .9);
  height += craters(x, y, z, 27, .6, 821).height * 760 * preserved;
  fresh = Math.max(fresh, crater.fresh);
  height += craters(x, y, z, 85, .6, 827).height * 260 + fbm(x * 90, y * 90, z * 90, 4, 833) * 90;

  let rock = mix([112, 92, 82], [158, 132, 114], smoothstep(-.6, .6, provinces + .5 * fbm(x * 7, y * 7, z * 7, 6, 835)));
  rock = mix(rock, [86, 70, 66], plains * .75);
  rock = mix(rock, [130, 88, 68], smoothstep(.1, .5, fbm(x * 3, y * 3, z * 3, 5, 837)) * .4);
  rock = mix(rock, [118, 98, 88], wrinkles * .5);
  rock = mix(rock, [214, 190, 168], fresh * .6);
  return [...scale(rock, .84 + .32 * (.5 + .5 * fbm(x * 55, y * 55, z * 55, 4, 839))), height];
}

function gj367b(x, y, z) {
  const day = x;
  const [wx, wy, wz] = warped(x, y, z, 1.8, .16, 851);
  const shoreline = .8 + .07 * fbm(wx * 3, wy * 3, wz * 3, 5, 853);
  const melt = smoothstep(shoreline - .012, shoreline + .012, day);
  const plates = cellular(wx * 3.4, wy * 3.4, wz * 3.4, 855);
  const plateId = plates.id;
  const seam = smoothstep(.05, .005, plates.gap);
  const scarp = smoothstep(.16, .02, plates.gap);
  const relief = fbm(wx * 2.2, wy * 2.2, wz * 2.2, 7, 857);
  let crust = 420 + 900 * plateId + 700 * Math.abs(relief) + scarp * 500 - seam * 900;
  crust += craters(x, y, z, 6, .35, 859).height * 1500;
  let fresh = crater.fresh;
  crust += craters(x, y, z, 24, .5, 865).height * 560 + fbm(x * 90, y * 90, z * 90, 4, 871) * 80;
  fresh = Math.max(fresh, crater.fresh);
  const height = lerp(Math.max(crust, 25), 0, melt);

  const oxide = smoothstep(.0, .5, fbm(wx * 2.6, wy * 2.6, wz * 2.6, 6, 873));
  let metal = mix([74, 74, 80], [128, 124, 124], .5 * plateId + .5 * (.5 + .5 * fbm(x * 6, y * 6, z * 6, 6, 875)));
  metal = mix(metal, [120, 64, 44], oxide * .7);
  metal = mix(metal, [54, 40, 40], smoothstep(.2, .6, fbm(x * 4, y * 4, z * 4, 5, 877)) * .5);
  metal = mix(metal, [198, 194, 190], fresh * .55 + smoothstep(.75, .95, ridged(x * 18, y * 18, z * 18, 3, 879)) * .25);
  const heat = smoothstep(.2, .85, day);
  metal = mix(metal, [92, 34, 22], heat * .45);
  metal = mix(metal, [255, 122, 36], seam * smoothstep(.25, .7, day) * .9);
  metal = scale(metal, .86 + .28 * (.5 + .5 * fbm(x * 70, y * 70, z * 70, 4, 881)));

  const slag = cellular(wx * 30, wy * 30, wz * 30, 883);
  let liquid = mix([232, 104, 34], [255, 196, 108], smoothstep(shoreline, 1, day));
  liquid = mix(liquid, [255, 232, 176], smoothstep(.55, .95, ridged(wx * 9, wy * 9, wz * 9, 4, 889)) * .5);
  liquid = mix(liquid, [70, 38, 32], (slag.id < .3 ? smoothstep(.02, .1, slag.gap) : 0) * .85);
  return [...mix(metal, liquid, melt), height];
}

function trappist1b(x, y, z) {
  const day = x;
  const [wx, wy, wz] = warped(x, y, z, 1.7, .24, 901);
  const broad = fbm(wx * 1.3, wy * 1.3, wz * 1.3, 7, 903);
  const flows = fbm(wx * 4 + broad, wy * 4, wz * 4 - broad, 7, 905);
  const rifts = smoothstep(.72, .96, ridged(wx * 3.1, wy * 3.1, wz * 3.1, 5, 907));
  let height = broad * 2600 + Math.round(flows * 6) / 6 * 420 - rifts * 900;
  const vents = cellular(x * 5, y * 5, z * 5, 909);
  const shield = vents.id > .62 ? smoothstep(.42, 0, vents.nearest) : 0;
  const caldera = shield ? smoothstep(.07, .04, vents.nearest) : 0;
  height += shield * shield * 4200 - caldera * 1500;
  height += craters(x, y, z, 14, .22, 913).height * 900 + craters(x, y, z, 46, .3, 919).height * 320;
  height += fbm(x * 85, y * 85, z * 85, 4, 925) * 130;

  let basalt = mix([44, 39, 40], [92, 80, 74], smoothstep(-.6, .7, flows + .4 * fbm(x * 9, y * 9, z * 9, 5, 927)));
  basalt = mix(basalt, [72, 80, 62], smoothstep(.1, .5, fbm(x * 2.4, y * 2.4, z * 2.4, 5, 929)) * .5);
  basalt = mix(basalt, [28, 25, 28], rifts * .8);
  const halo = shield * smoothstep(-.2, .4, fbm(x * 14, y * 14, z * 14, 4, 931));
  basalt = mix(basalt, [176, 132, 72], halo * .5);
  basalt = mix(basalt, [30, 24, 26], caldera * .8);
  basalt = mix(basalt, [118, 84, 66], smoothstep(.3, .95, day) * .3);
  return [...scale(basalt, .82 + .36 * (.5 + .5 * fbm(x * 60, y * 60, z * 60, 4, 933))), height];
}

function temperateWorld(x, y, z, { salt, land, liquidFrom, rockAt, waterColors, cloudShare }) {
  const day = x;
  const coast = smoothstep(-30, 30, land);
  const temperature = day + .12 * fbm(x * 2, y * 2, z * 2, 4, salt);
  const liquid = smoothstep(liquidFrom, liquidFrom + .14, temperature);
  const relief = land + fbm(x * 80, y * 80, z * 80, 4, salt + 2) * 110;
  const height = Math.max(0, relief) * coast + (1 - liquid) * 4 * (1 - coast);

  const lapse = temperature - Math.max(0, land) / 14000;
  const rock = scale(rockAt(lapse), .86 + .28 * (.5 + .5 * fbm(x * 60, y * 60, z * 60, 4, salt + 4)));
  const snow = smoothstep(liquidFrom + .04, liquidFrom - .28, lapse + .16 * fbm(x * 6, y * 6, z * 6, 5, salt + 6));
  const ground = mix(rock, [232, 238, 246], snow);
  const water = scale(mix(waterColors[0], waterColors[1], smoothstep(0, 2200, -land)), .94 + .12 * (.5 + .5 * fbm(x * 30, y * 30, z * 30, 3, salt + 8)));
  const floes = cellular(x * 80, y * 80, z * 80, salt + 10);
  const marginal = smoothstep(liquidFrom - .12, liquidFrom, temperature);
  const openLead = Math.max(smoothstep(.06, .01, floes.gap) * (.15 + .6 * marginal), floes.id < marginal * .8 ? .8 : 0);
  let seaIce = mix([226, 235, 245], [188, 206, 226], .5 + .5 * fbm(x * 9, y * 9, z * 9, 5, salt + 14));
  seaIce = mix(seaIce, water, openLead);
  let surface = mix(mix(seaIce, water, liquid), ground, coast);

  const [, cy, cz] = aroundAxis(x, y, z, 1, 0, 0, 1.6 * (1 - day));
  const cloudField = fbm(x * 5, cy * 5, cz * 5, 7, salt + 16) + .35 * fbm(x * 18, y * 18, z * 18, 4, salt + 18);
  const deck = smoothstep(.1, .8, day) * smoothstep(.08, .6, cloudField);
  surface = mix(surface, [244, 246, 250], deck * cloudShare * (1 - coast * .4));
  return [...surface, height];
}

function toi700d(x, y, z) {
  const [wx, wy, wz] = warped(x, y, z, 1.4, .3, 951);
  const continents = fbm(wx * 1.25, wy * 1.25, wz * 1.25, 8, 954);
  const ranges = ridged(wx * 2.6, wy * 2.6, wz * 2.6, 7, 956) * smoothstep(0, .35, continents);
  const land = continents * 4600 + ranges * 3400 + 250;
  return temperateWorld(x, y, z, {
    salt: 960, land, liquidFrom: -.12, cloudShare: .55, waterColors: [[38, 112, 122], [10, 40, 78]],
    rockAt: lapse => {
      let rock = mix([128, 116, 82], [186, 156, 108], .5 + .5 * fbm(x * 5, y * 5, z * 5, 6, 980));
      rock = mix(rock, [88, 98, 62], smoothstep(.0, .45, fbm(x * 3.2, y * 3.2, z * 3.2, 5, 982)) * smoothstep(1600, 100, land) * .75);
      rock = mix(rock, [202, 170, 122], smoothstep(.5, .95, lapse) * .6);
      return mix(rock, [104, 90, 80], smoothstep(.2, .7, ranges) * .7);
    },
  });
}

function kepler186f(x, y, z) {
  const [wx, wy, wz] = warped(x, y, z, 1.7, .2, 1001);
  const continents = fbm(wx * 1.6, wy * 1.6, wz * 1.6, 8, 1004);
  const ranges = ridged(wx * 3.4, wy * 3.4, wz * 3.4, 7, 1006) * smoothstep(.05, .4, continents);
  const land = continents * 4200 + ranges * 2600 - 150;
  return temperateWorld(x, y, z, {
    salt: 1010, land, liquidFrom: .46, cloudShare: .4, waterColors: [[46, 84, 104], [16, 34, 62]],
    rockAt: lapse => {
      let rock = mix([112, 74, 62], [150, 112, 90], .5 + .5 * fbm(x * 5, y * 5, z * 5, 6, 1030));
      rock = mix(rock, [116, 40, 38], smoothstep(-.1, .4, fbm(x * 4, y * 4, z * 4, 5, 1032)) * smoothstep(1500, 60, land) * smoothstep(.3, .7, lapse) * .85);
      return mix(rock, [92, 86, 88], smoothstep(.2, .7, ranges) * .7);
    },
  });
}

function bandedGas(x, y, z, { salt, bandCount, turbulence, dark, light, accent, hotColor, nightFilter, contrast }) {
  const flowX = fbm(x * 2.1, y * 6, z * 2.1, 5, salt);
  const flowY = fbm(x * 2.1 + 4.7, y * 6 + 1.9, z * 2.1, 5, salt + 2);
  const zonal = Math.sin(y * bandCount + turbulence * flowY + .8 * fbm(1.3, y * 5, 2.7, 4, salt + 4));
  const streaks = fbm(x * 2.5 + flowX, y * 20 + 2.4 * flowY, z * 2.5 + flowX, 7, salt + 6);
  const fine = fbm(x * 9 + flowX, y * 42 + 4 * flowY, z * 9 + flowX, 5, salt + 8);
  let gas = mix(dark, light, smoothstep(-1, 1, contrast * (zonal * .75 + streaks * .7)));
  gas = mix(gas, accent, smoothstep(.2, .8, streaks + .4 * fine) * .45 * contrast);
  const [hot] = aroundAxis(x, y, z, 0, 1, 0, -.5);
  gas = mix(gas, hotColor, smoothstep(.35, 1, hot) * .4);
  gas = mix(gas, tint(gas, nightFilter), smoothstep(.1, -.5, x) * .7);
  gas = scale(gas, 1 - .22 * smoothstep(.7, .98, Math.abs(y)));
  return [...scale(gas, .97 + .06 * fine * contrast), 0];
}

const pegasi51b = (x, y, z) => bandedGas(x, y, z, {
  salt: 1201, bandCount: 13, turbulence: 1.6, contrast: 1, dark: [142, 84, 58], light: [236, 204, 164], accent: [250, 236, 208], hotColor: [255, 226, 176], nightFilter: [.62, .52, .56],
});
const gj1214b = (x, y, z) => bandedGas(x, y, z, {
  salt: 1221, bandCount: 6, turbulence: 2.4, contrast: .5, dark: [150, 160, 188], light: [226, 228, 236], accent: [246, 240, 236], hotColor: [250, 240, 226], nightFilter: [.72, .74, .86],
});
const wasp39b = (x, y, z) => bandedGas(x, y, z, {
  salt: 1241, bandCount: 9, turbulence: 2.2, contrast: .85, dark: [168, 104, 44], light: [240, 200, 116], accent: [228, 214, 150], hotColor: [255, 220, 140], nightFilter: [.6, .44, .42],
});
const tres2b = (x, y, z) => bandedGas(x, y, z, {
  salt: 1261, bandCount: 11, turbulence: 1.5, contrast: 1, dark: [9, 7, 9], light: [27, 20, 22], accent: [44, 18, 14], hotColor: [92, 26, 14], nightFilter: [.8, .6, .6],
});

function gliese12b(x, y, z) {
  const day = x;
  const [wx, wy, wz] = warped(x, y, z, 1.5, .26, 1301);
  const continents = fbm(wx * 1.3, wy * 1.3, wz * 1.3, 8, 1304);
  const uplift = smoothstep(.02, .32, continents);
  const ranges = ridged(wx * 3, wy * 3, wz * 3, 8, 1306) * uplift;
  const basin = smoothstep(-.16, -.3, continents + .05 * fbm(x * 14, y * 14, z * 14, 4, 1308));
  const [canyonX, canyonY, canyonZ] = warped(x, y, z, 5, .06, 1310);
  const canyons = smoothstep(.74, .95, ridged(canyonX * 5, canyonY * 5, canyonZ * 5, 4, 1312)) * uplift;
  const sand = (1 - uplift) * (1 - basin);
  const bend = .5 * fbm(x * 2.5, y * 2.5, z * 2.5, 4, 1314);
  const crests = .5 + .5 * Math.sin((y + bend * .22 + .05 * fbm(x * 9, y * 9, z * 9, 4, 1316)) * 210);
  let height = continents * 3400 + ranges * 3600 - canyons * 1300;
  height = lerp(height, -1050 + 18 * fbm(x * 30, y * 30, z * 30, 3, 1318), basin * .96);
  height += sand * crests * 90;
  height += craters(x, y, z, 11, .22, 1320).height * 1000 * (1 - basin) * (1 - .6 * sand);
  height += fbm(x * 80, y * 80, z * 80, 4, 1328) * 110 * (1 - basin * .9);

  let dunes = mix([196, 128, 74], [232, 178, 112], smoothstep(-.6, .7, fbm(x * 4, y * 4, z * 4, 6, 1330)));
  dunes = mix(dunes, [164, 92, 54], (1 - crests) * .42);
  const strata = .5 + .5 * Math.sin(height / 210 + 2.4 * fbm(x * 6, y * 6, z * 6, 4, 1332));
  let rock = mix([124, 74, 54], [176, 116, 80], strata);
  rock = mix(rock, [92, 68, 60], smoothstep(.25, .8, ranges) * .75);
  rock = mix(rock, [80, 48, 40], canyons * .8);
  const polygons = cellular(x * 85, y * 85, z * 85, 1334);
  let salt = mix([240, 232, 216], [214, 198, 176], .5 + .5 * fbm(x * 12, y * 12, z * 12, 5, 1338));
  salt = mix(salt, [184, 160, 138], smoothstep(.06, .01, polygons.gap) * .45);
  const shoreRings = .5 + .5 * Math.sin((continents + .3) * 260);
  salt = mix(salt, [206, 158, 122], smoothstep(-.34, -.24, continents) * shoreRings * .5);
  let surface = mix(mix(dunes, rock, smoothstep(.15, .7, uplift)), salt, basin);
  const frost = smoothstep(-.25, -.8, day + .2 * fbm(x * 3, y * 3, z * 3, 5, 1340)) * smoothstep(-.3, .4, fbm(x * 8, y * 8, z * 8, 5, 1342) + uplift * .4);
  surface = mix(surface, [222, 224, 228], frost * .55);
  surface = scale(surface, .86 + .28 * (.5 + .5 * fbm(x * 60, y * 60, z * 60, 4, 1344)));
  const [, cy, cz] = aroundAxis(x, y, z, 1, 0, 0, 1.3 * (1 - day));
  const dustStorm = smoothstep(.3, .75, fbm(x * 3, cy * 3, cz * 3, 7, 1346)) * smoothstep(-.1, .6, day);
  return [...mix(surface, [226, 176, 122], dustStorm * .4), height];
}

function l9859b(x, y, z) {
  const day = x;
  const [wx, wy, wz] = warped(x, y, z, 1.8, .2, 1401);
  const broad = fbm(wx * 1.4, wy * 1.4, wz * 1.4, 7, 1404);
  const plains = fbm(wx * 3.6, wy * 3.6, wz * 3.6, 7, 1406);
  let height = broad * 1500 + plains * 320;
  let surface = mix([206, 180, 92], [238, 220, 150], smoothstep(-.6, .6, plains + .4 * fbm(x * 11, y * 11, z * 11, 5, 1408)));
  surface = mix(surface, [242, 238, 222], smoothstep(.12, .5, fbm(wx * 2.6, wy * 2.6, wz * 2.6, 6, 1410)) * .8);
  surface = mix(surface, [188, 124, 62], smoothstep(.1, .55, fbm(wx * 2.1, wy * 2.1, wz * 2.1, 6, 1412)) * .7);
  surface = mix(surface, [150, 158, 96], smoothstep(.22, .55, fbm(x * 5, y * 5, z * 5, 6, 1414)) * .45);
  surface = mix(surface, [128, 66, 44], smoothstep(.55, .95, Math.abs(y) + .16 * fbm(x * 4, y * 4, z * 4, 5, 1416)) * .55);

  for (const [frequency, salt, share] of [[3.1, 1420, .42], [7.5, 1430, .34]]) {
    const vent = cellular(wx * frequency, wy * frequency, wz * frequency, salt);
    if (vent.id > share) continue;
    const { nearest } = vent;
    const vigor = 1 - vent.id / share;
    const ragged = nearest + .1 * fbm(x * frequency * 5, y * frequency * 5, z * frequency * 5, 5, salt + 5);
    const halo = Math.exp(-(((ragged - .4) / .07) ** 2)) * vigor;
    const apron = smoothstep(.36, .12, ragged);
    const flow = smoothstep(.27, .2, ragged + .09 * fbm(x * frequency * 11, y * frequency * 11, z * frequency * 11, 5, salt + 6));
    const caldera = smoothstep(.1, .075, nearest);
    const lake = smoothstep(.062, .045, nearest + .012 * fbm(x * 60, y * 60, z * 60, 3, salt + 7));
    surface = mix(surface, [190, 74, 40], halo * .75);
    surface = mix(surface, [244, 230, 176], apron * .35);
    surface = mix(surface, [58, 46, 40], flow * .86);
    surface = mix(surface, [34, 26, 26], caldera * .9);
    surface = mix(surface, mix([255, 112, 26], [255, 206, 98], vigor), lake * smoothstep(.2, .5, vigor));
    height += (apron * 2100 - caldera * 1500) * 3.1 / frequency;
  }
  const mountains = smoothstep(.3, .62, fbm(x * 2.7, y * 2.7, z * 2.7, 3, 1440));
  const peaks = ridged(wx * 6, wy * 6, wz * 6, 7, 1442) * mountains;
  height += peaks * 5200;
  surface = mix(surface, [142, 116, 84], smoothstep(.15, .6, peaks) * .65);
  const fissures = smoothstep(.86, .98, ridged(wx * 7, wy * 7, wz * 7, 4, 1444)) * smoothstep(-.1, .3, plains);
  height -= fissures * 180;
  surface = mix(surface, [70, 44, 34], fissures * .7);
  surface = mix(surface, [240, 240, 236], smoothstep(-.15, -.75, day + .2 * plains) * .5);
  height += fbm(x * 85, y * 85, z * 85, 4, 1446) * 100;
  return [...scale(surface, .87 + .26 * (.5 + .5 * fbm(x * 58, y * 58, z * 58, 4, 1448))), height];
}

function ltt9779b(x, y, z) {
  const day = x;
  const flowX = fbm(x * 2.2, y * 6, z * 2.2, 5, 1501);
  const flowY = fbm(x * 2.2 + 3.7, y * 6 + 2.1, z * 2.2, 5, 1503);
  const zonal = Math.sin(y * 9 + 1.8 * flowY);
  const streaks = fbm(x * 2.6 + flowX, y * 17 + 2.6 * flowY, z * 2.6 + flowX, 7, 1505);
  const fine = fbm(x * 9 + flowX, y * 38 + 4 * flowY, z * 9 + flowX, 5, 1507);
  const billows = fbm(x * 7 + 1.4 * flowX, y * 13 + 1.4 * flowY, z * 7, 7, 1509);

  let gas = mix([46, 50, 72], [104, 100, 116], smoothstep(-.9, .9, zonal * .6 + streaks));
  const [hot] = aroundAxis(x, y, z, 0, 1, 0, -.6);
  gas = mix(gas, [170, 104, 72], smoothstep(.35, 1, hot) * (.55 + .3 * streaks));
  const morning = z + .5 * day + .24 * zonal + .5 * streaks;
  const deck = smoothstep(-.1, .5, morning) * smoothstep(-.75, -.1, day + .3 * streaks);
  const thickness = smoothstep(-.55, .35, billows + .35 * zonal + (deck - .5) * 1.1);
  let cloud = mix([186, 194, 212], [250, 250, 252], smoothstep(-.4, .5, billows + .4 * fine));
  cloud = mix(cloud, [226, 214, 196], smoothstep(.1, .7, streaks) * .4);
  gas = mix(gas, cloud, clamp01(deck * thickness + .16 * smoothstep(.2, .7, streaks)));
  gas = mix(gas, tint(gas, [.6, .62, .78]), smoothstep(.05, -.6, day) * .7);
  gas = scale(gas, 1 - .2 * smoothstep(.75, .98, Math.abs(y)));
  return [...scale(gas, .97 + .06 * fine), 0];
}

function kelt9b(x, y, z) {
  const day = x;
  const [hot] = aroundAxis(x, y, z, 0, 1, 0, -.3);
  const flowX = fbm(x * 2, y * 5, z * 2, 5, 1601);
  const flowY = fbm(x * 2 + 4.4, y * 5 + 1.2, z * 2, 5, 1603);
  const plume = fbm(x * 3 + flowX, y * 4.5 + flowY, z * 3 + flowX, 7, 1605);
  const streaks = fbm(x * 2.4 + flowX, y * 16 + 2.6 * flowY, z * 2.4 + flowX, 7, 1607);
  const fine = fbm(x * 10 + flowX, y * 36 + 4 * flowY, z * 10 + flowX, 5, 1609);
  const zonal = Math.sin(y * 10 + 1.7 * flowY);
  const heat = clamp01(.5 + .55 * hot + .16 * plume + .07 * zonal);
  let gas = mix([64, 14, 22], [176, 40, 26], smoothstep(.08, .4, heat));
  gas = mix(gas, [232, 92, 34], smoothstep(.34, .68, heat));
  gas = mix(gas, [255, 168, 78], smoothstep(.68, .96, heat));
  gas = mix(gas, [255, 232, 188], smoothstep(.93, 1.04, heat + .12 * plume) * .85);
  gas = mix(gas, scale(gas, .62), smoothstep(.0, .65, streaks + .35 * zonal) * (.7 - .2 * smoothstep(.6, 1, heat)));
  gas = mix(gas, [255, 214, 158], smoothstep(.25, .75, plume + .4 * fine) * smoothstep(.1, .6, day) * .35);
  gas = mix(gas, [112, 34, 58], smoothstep(-.1, .5, fine + streaks) * smoothstep(.05, -.5, day) * .5);
  return [...scale(gas, .96 + .08 * fine), 0];
}

const painters = { 'proxima-b': proximaB, 'trappist-1e': trappist1e, 'trappist-1f': trappist1f, 'hd-189733b': hd189733b, 'k2-141b': k2141b, 'lhs-1140b': lhs1140b, 'k2-18b': k218b, 'cancri-55e': cancri55e, 'wasp-76b': wasp76b,
  'barnard-b': barnardB, 'gj-367b': gj367b, 'trappist-1b': trappist1b, 'toi-700d': toi700d, 'kepler-186f': kepler186f,
  'pegasi-51b': pegasi51b, 'gj-1214b': gj1214b, 'wasp-39b': wasp39b, 'tres-2b': tres2b,
  'gliese-12b': gliese12b, 'l-98-59b': l9859b, 'ltt-9779b': ltt9779b, 'kelt-9b': kelt9b,
};

function paintRows({ key, kind, width, height, rowStart, rowEnd, elevationOffset }) {
  const paint = painters[key];
  const channels = kind === 'color' ? 3 : 1;
  const output = kind === 'color' ? new Uint8Array((rowEnd - rowStart) * width * 3) : new Uint16Array((rowEnd - rowStart) * width);
  for (let row = rowStart; row < rowEnd; row++) {
    const latitude = (.5 - (row + .5) / height) * Math.PI;
    const ring = Math.cos(latitude);
    const y = Math.sin(latitude);
    for (let col = 0; col < width; col++) {
      const longitude = (col + .5) / width * Math.PI * 2;
      const sample = paint(-ring * Math.cos(longitude), y, ring * Math.sin(longitude));
      const index = ((row - rowStart) * width + col) * channels;
      if (kind === 'color') {
        for (let channel = 0; channel < 3; channel++) output[index + channel] = Math.max(0, Math.min(255, Math.round(sample[channel])));
      } else {
        const stored = Math.round(sample[3]) + elevationOffset;
        if (!(stored >= 0 && stored <= 65535)) throw new Error(key + ' elevation ' + sample[3] + ' m exceeds the encoding range');
        output[index] = stored;
      }
    }
  }
  return output;
}

if (!isMainThread) {
  parentPort.on('message', task => {
    const rows = paintRows(task);
    parentPort.postMessage(rows, [rows.buffer]);
  });
} else {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });

  const pngChunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    let crc = 0xffffffff;
    for (const byte of body) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, body.length + 4);
    return out;
  };

  const paeth = (a, b, c) => {
    const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };

  const filteredRow = (type, row, previous, stride) => {
    const out = Buffer.alloc(row.length);
    let score = 0;
    for (let i = 0; i < row.length; i++) {
      const a = i >= stride ? row[i - stride] : 0, b = previous[i], c = i >= stride ? previous[i - stride] : 0;
      const prediction = type === 0 ? 0 : type === 1 ? a : type === 2 ? b : type === 3 ? (a + b) >> 1 : paeth(a, b, c);
      out[i] = (row[i] - prediction) & 255;
      score += out[i] < 128 ? out[i] : 256 - out[i];
    }
    return { out, score };
  };

  const encodePng = (width, height, colorType, bitDepth, stride, pixels) => {
    const rowBytes = width * stride;
    const rows = Buffer.alloc(height * (rowBytes + 1));
    let previous = Buffer.alloc(rowBytes);
    for (let row = 0; row < height; row++) {
      const raw = pixels.subarray(row * rowBytes, (row + 1) * rowBytes);
      let best = null, bestType = 0;
      for (let type = 0; type <= 4; type++) {
        const candidate = filteredRow(type, raw, previous, stride);
        if (!best || candidate.score < best.score) { best = candidate; bestType = type; }
      }
      rows[row * (rowBytes + 1)] = bestType;
      best.out.copy(rows, row * (rowBytes + 1) + 1);
      previous = raw;
    }
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header.set([bitDepth, colorType, 0, 0, 0], 8);
    return Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      pngChunk('IHDR', header),
      pngChunk('IDAT', deflateSync(rows, { level: 9 })),
      pngChunk('IEND', Buffer.alloc(0)),
    ]);
  };

  const workers = Array.from({ length: Math.max(1, availableParallelism() - 1) }, () => new Worker(new URL(import.meta.url)));
  const idle = [...workers];
  const waiting = [];
  const runTask = task => new Promise((resolve, reject) => {
    const start = worker => {
      const finish = result => {
        worker.off('error', fail);
        idle.push(worker);
        if (waiting.length) waiting.shift()(idle.pop());
        resolve(result);
      };
      const fail = error => {
        worker.off('message', finish);
        reject(error);
      };
      worker.once('message', finish);
      worker.once('error', fail);
      worker.postMessage(task);
    };
    if (idle.length) start(idle.pop());
    else waiting.push(start);
  });

  const paintMap = async (key, kind, width, height, elevationOffset) => {
    const band = 16;
    const tasks = [];
    for (let rowStart = 0; rowStart < height; rowStart += band) {
      tasks.push(runTask({ key, kind, width, height, rowStart, rowEnd: Math.min(height, rowStart + band), elevationOffset }));
    }
    const parts = await Promise.all(tasks);
    if (kind === 'color') return Buffer.concat(parts.map(part => Buffer.from(part.buffer, part.byteOffset, part.byteLength)));
    const samples = Buffer.alloc(width * height * 2);
    let offset = 0;
    for (const part of parts) for (const value of part) offset = samples.writeUInt16BE(value, offset);
    return samples;
  };

  const catalog = JSON.parse(readFileSync(new URL('../dist/worlds.json', import.meta.url), 'utf8'));
  const requested = process.argv.slice(2);
  const outputs = [['surface.png', 2048, 1024], ['detail.png', 4096, 2048]];
  try {
    for (const key of requested.length ? requested : Object.keys(painters)) {
      if (!painters[key]) throw new Error('No exoplanet map recipe for ' + key);
      const directory = new URL('../exoplanet-sources/' + key + '/', import.meta.url);
      mkdirSync(directory, { recursive: true });
      for (const [file, width, height] of outputs) {
        const started = Date.now();
        const pixels = await paintMap(key, 'color', width, height);
        writeFileSync(new URL(file, directory), encodePng(width, height, 2, 8, 3, pixels));
        console.log('Wrote', key, file, width + 'x' + height, ((Date.now() - started) / 1000).toFixed(1) + 's');
      }
      const heightmap = catalog[key]?.terrain?.heightmap;
      if (heightmap) {
        const started = Date.now();
        const offset = catalog[key].terrain.elevationOffset ?? 12000;
        const samples = await paintMap(key, 'height', 1440, 720, offset);
        writeFileSync(new URL('../exoplanet-sources/' + heightmap, import.meta.url), encodePng(1440, 720, 0, 16, 2, samples));
        console.log('Wrote', key, heightmap, '1440x720', ((Date.now() - started) / 1000).toFixed(1) + 's');
      }
    }
  } finally {
    await Promise.all(workers.map(worker => worker.terminate()));
  }
}
