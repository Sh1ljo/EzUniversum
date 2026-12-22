import { Quaternion, Matrix4, Vector2, Vector3 } from './vendor/three.module.min.js';
import { LIGHT_YEAR } from './ephemeris.js';

export const MAGELLANIC_RADIUS_LY = 17000;
export const MAGELLANIC_HALF_THICKNESS_LY = 3000;
const DISK_SCALE_LY = 4900;
const OLD_DISK_HEIGHT_LY = 1100;
const BAR_LENGTH_LY = 4300;
const BAR_WIDTH_LY = 1500;
const BAR_HEIGHT_LY = 900;
const TARANTULA_CLUSTER_CORE_LY = 6;
const NEBULA_GLOW = 14;
const ARM_LIGHT_RANGE = 8;
const DUST_DEPTH_RANGE = 1.3;

const barWestEnd = [76.5, -68.95];
const barEastEnd = [84.6, -70.25];
const northernArm = [[76.2, -69.2], [73.6, -68.6], [73.6, -67.2], [74.2, -66.4], [78, -65.6], [82.5, -66.2], [86.5, -66.8], [90, -67.5]];
const southernArm = [[84.8, -69.2], [86.8, -70.3], [85.8, -71.6], [81, -72.2], [75, -72]];
const nebulae = [
  [84.68, -69.1, 620], [74.2, -66.4, 420], [80.5, -67.95, 280], [81.5, -67.5, 230], [77.4, -68.9, 170], [78.3, -69.35, 190],
  [85, -69.65, 300], [87.2, -70.05, 220], [73, -69.3, 240], [82.8, -71.07, 260], [83.9, -66, 170],
];

export function magellanicLayout({ position, north }, sun, skyDirection) {
  const center = new Vector3().subVectors(position, sun.position).divideScalar(LIGHT_YEAR);
  const planeDistance = center.dot(north);
  const onDisk = ([rightAscension, declination]) => {
    const direction = skyDirection(rightAscension, declination);
    return direction.multiplyScalar(planeDistance / direction.dot(north)).sub(center);
  };
  const west = onDisk(barWestEnd);
  const east = onDisk(barEastEnd);
  const alongBar = east.clone().sub(west).normalize();
  const acrossBar = new Vector3().crossVectors(alongBar, north);
  const flat = sky => {
    const point = onDisk(sky);
    return new Vector2(point.dot(alongBar), point.dot(acrossBar));
  };
  const barCenter = west.add(east).multiplyScalar(.5);
  return {
    rotation: new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(alongBar, north, acrossBar)),
    barCenter: new Vector2(barCenter.dot(alongBar), barCenter.dot(acrossBar)),
    northernArm: northernArm.map(flat),
    southernArm: southernArm.map(flat),
    nebulae: nebulae.map(([rightAscension, declination, radius]) => {
      const point = flat([rightAscension, declination]);
      return new Vector3(point.x, point.y, radius);
    }),
  };
}

export const magellanicBakeFragment = noise => `
  uniform vec2 northernArm[${northernArm.length}];
  uniform vec2 southernArm[${southernArm.length}];
  uniform vec3 nebulae[${nebulae.length}];
  uniform vec2 barCenter;
  varying vec2 vUv;
  ${noise}
  const float RADIUS = ${MAGELLANIC_RADIUS_LY.toFixed(1)};
  float segmentDistance(vec2 p, vec2 from, vec2 to) {
    vec2 span = to - from;
    return length(p - from - span * clamp(dot(p - from, span) / dot(span, span), 0.0, 1.0));
  }
  void main() {
    vec2 p = (vUv * 2.0 - 1.0) * RADIUS;
    vec2 bent = p + 2200.0 * (vec2(fbm(p / 3600.0 + 2.0), fbm(p / 3600.0 + 9.0)) - 0.5);
    float r = length(bent);
    float disk = exp(-r / ${DISK_SCALE_LY.toFixed(1)}) * (1.0 - smoothstep(11000.0, 16500.0, r));
    float clouds = smoothstep(0.34, 0.72, fbm(p / 1300.0 + 3.7));
    float north = 1e6;
    for (int i = 0; i < ${northernArm.length - 1}; i++) north = min(north, segmentDistance(bent, northernArm[i], northernArm[i + 1]));
    float south = 1e6;
    for (int i = 0; i < ${southernArm.length - 1}; i++) south = min(south, segmentDistance(bent, southernArm[i], southernArm[i + 1]));
    float arms = exp(-pow(north / 1050.0, 2.0)) + 0.25 * exp(-pow(south / 950.0, 2.0));
    float associations = pow(noise(p / 330.0 + 21.0), 7.0) * 9.0 * clouds * (0.25 * disk + 0.5 * arms);
    vec3 light = vec3(0.68, 0.8, 1.0) * (disk * (0.12 + 0.75 * clouds) + arms * (0.06 + 0.42 * clouds) + associations);
    float dust = 0.0;
    for (int i = 0; i < ${nebulae.length}; i++) {
      vec2 offset = p - nebulae[i].xy;
      float size = nebulae[i].z;
      float wisps = fbm(p / (size * 0.55) + float(i) * 5.3);
      float reach = length(offset) / (size * (0.45 + 1.3 * wisps));
      float shell = exp(-reach * reach);
      light += vec3(1.0, 0.36, 0.5) * shell * (0.7 + 2.4 * wisps * wisps);
      light += vec3(0.85, 0.9, 1.0) * 2.2 * exp(-dot(offset, offset) / (size * size * 0.045));
      dust += 0.35 * exp(-pow((reach - 1.25) / 0.45, 2.0));
    }
    float filaments = smoothstep(0.5, 0.78, fbm(p / 700.0 + 5.0));
    dust = clamp(dust * smoothstep(0.3, 0.7, fbm(p / 420.0 + 13.0)) + 0.4 * filaments * min(1.0, 2.0 * disk + arms), 0.0, 0.7);
    gl_FragColor = vec4(sqrt(clamp(light / ${ARM_LIGHT_RANGE.toFixed(1)}, 0.0, 1.0)), -log(1.0 - 0.8 * dust) / ${DUST_DEPTH_RANGE.toFixed(2)});
  }
`;

export const magellanicSample = `
  uniform vec2 barCenter;
  void sampleGalaxy(vec3 p, float stepLength, float footprint, out vec3 emission, out float extinction) {
    float radius = length(p.xz);
    float height = p.y;
    vec4 disk = textureLod(map, p.xz * (0.5 / RADIUS) + 0.5, log2(max(footprint * mapTexels * (0.5 / RADIUS), 1.0)));
    float clump = 0.35 + 1.3 * clumpNoise(p, 1700.0, 0.0, footprint);
    if (stepLength < 700.0) {
      float fine = clumpNoise(p, 240.0, 0.37, footprint);
      clump *= mix(1.0, 0.3 + 1.4 * fine, 1.0 - smoothstep(150.0, 700.0, stepLength));
    }
    float outerFade = 1.0 - smoothstep(11000.0, 16500.0, radius);
    vec3 bar = vec3((p.xz - barCenter) / vec2(${BAR_LENGTH_LY.toFixed(1)}, ${BAR_WIDTH_LY.toFixed(1)}), height / ${BAR_HEIGHT_LY.toFixed(1)});
    emission = vec3(1.0, 0.91, 0.8) * (0.3 * exp(-radius / ${DISK_SCALE_LY.toFixed(1)}) * outerFade * profile(height, ${OLD_DISK_HEIGHT_LY.toFixed(1)}))
      + vec3(1.0, 0.87, 0.68) * (1.0 / 1600.0 * exp(-dot(bar, bar)))
      + disk.rgb * disk.rgb * (${ARM_LIGHT_RANGE.toFixed(1)} * profile(height, 420.0) * clump);
    extinction = disk.a * ${DUST_DEPTH_RANGE.toFixed(2)} * profile(height, 350.0) * clamp(clump * 1.2 - 0.25, 0.0, 3.0);
  }
`;

export function magellanicLight({ x, y, z }, { barCenter, nebulae }) {
  const radius = Math.hypot(x, z);
  const disk = 1.2 * Math.exp(-radius / DISK_SCALE_LY) / (1 + (y / OLD_DISK_HEIGHT_LY) ** 2) ** 2;
  const bar = 1.8 * Math.exp(-(((x - barCenter.x) / BAR_LENGTH_LY) ** 2) - ((z - barCenter.y) / BAR_WIDTH_LY) ** 2 - (y / BAR_HEIGHT_LY) ** 2);
  const youngStars = 6 * Math.exp(-((radius / 13000) ** 4)) / (1 + (y / 420) ** 2) ** 2;
  let glow = 0;
  for (const nebula of nebulae) {
    glow += Math.exp(-((x - nebula.x) ** 2 + (z - nebula.y) ** 2 + y * y) / (nebula.z * nebula.z));
  }
  return disk + bar + youngStars + NEBULA_GLOW * glow;
}

export function magellanicStars(count, layout, tarantula, random, gaussian) {
  const clusterCount = Math.round(count * .06);
  const positions = new Float32Array(count * 3);
  const tints = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    let x, y, z, warm, brightness;
    const group = random();
    if (i < clusterCount) {
      const radius = Math.min(250, TARANTULA_CLUSTER_CORE_LY / Math.sqrt(Math.max(1e-6, random()) ** (-2 / 3) - 1));
      const cosine = 2 * random() - 1;
      const sine = Math.sqrt(1 - cosine * cosine);
      const angle = 2 * Math.PI * random();
      x = tarantula.x + radius * sine * Math.cos(angle);
      y = tarantula.y + radius * cosine;
      z = tarantula.z + radius * sine * Math.sin(angle);
      warm = .2 * random();
      brightness = .3 + .5 * random();
    } else if (group < .3) {
      x = layout.barCenter.x + gaussian(random) * BAR_LENGTH_LY * .62;
      z = layout.barCenter.y + gaussian(random) * BAR_WIDTH_LY * .7;
      y = gaussian(random) * 600;
      warm = .5 + .45 * random();
      brightness = .14 + .2 * random();
    } else if (group < .52) {
      const arm = random() < .85 ? layout.northernArm : layout.southernArm;
      const segment = Math.floor(random() * (arm.length - 1));
      const along = random();
      x = arm[segment].x + (arm[segment + 1].x - arm[segment].x) * along + gaussian(random) * 1100;
      z = arm[segment].y + (arm[segment + 1].y - arm[segment].y) * along + gaussian(random) * 1100;
      y = gaussian(random) * 260;
      warm = .5 * random();
      brightness = .16 + .34 * random();
    } else if (group < .64) {
      const nebula = layout.nebulae[Math.floor(random() ** 1.6 * layout.nebulae.length)];
      x = nebula.x + gaussian(random) * nebula.z * .6;
      z = nebula.y + gaussian(random) * nebula.z * .6;
      y = gaussian(random) * nebula.z * .3;
      warm = .25 * random();
      brightness = .25 + .4 * random();
    } else {
      const radius = Math.min(MAGELLANIC_RADIUS_LY, -3300 * Math.log(Math.max(1e-6, random() * random())));
      const angle = 2 * Math.PI * random();
      x = radius * Math.cos(angle);
      z = radius * Math.sin(angle);
      y = gaussian(random) * 550;
      warm = .2 + .7 * random();
      brightness = .1 + .18 * random();
    }
    positions.set([x, y, z], i * 3);
    tints.set([brightness * (.72 + .28 * warm), brightness * (.8 + .1 * warm), brightness * (1 - .38 * warm)], i * 3);
    sizes[i] = .7 + random() * random() * 1.8;
  }
  return { positions, tints, sizes };
}
