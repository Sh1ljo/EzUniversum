import * as THREE from './vendor/three.module.min.js';
import { LIGHT_YEAR } from './ephemeris.js';
import {
  MAGELLANIC_HALF_THICKNESS_LY, MAGELLANIC_RADIUS_LY, magellanicBakeFragment, magellanicLayout, magellanicLight, magellanicSample, magellanicStars,
} from './magellanic-cloud.js';
import {
  SOMBRERO_HALF_THICKNESS_LY, SOMBRERO_RADIUS_LY, sombreroBakeFragment, sombreroLayout, sombreroLight, sombreroMarch, sombreroStars,
} from './sombrero-galaxy.js';

export const GALAXY_RADIUS_LY = 60000;
export const SUN_GALACTIC_RADIUS_LY = 26670;
const GALAXY_HALF_THICKNESS_LY = 3500;
const ARM_PITCH = THREE.MathUtils.degToRad(12);
const BAR_ANGLE = THREE.MathUtils.degToRad(27);
const SKY_FADE_START_LY = 1000;
const SKY_FADE_END_LY = 8000;
const GALAXY_FADE_START_LY = 500;
const GALAXY_FADE_END_LY = 7000;
const VOLUME_STEPS = 40;
const MAGELLANIC_VOLUME_STEPS = 28;
const SOMBRERO_VOLUME_STEPS = 22;
const HIDDEN_BELOW_PIXELS = 3;
const FULL_ABOVE_PIXELS = 8;
const STARS_RESOLVED_WITHIN_RADII = 4;
const INSIDE_STEPS = 32;
const NEAREST_STEP_LY = 1;
const FARTHEST_FIRST_STEP_LY = 60;
const FIRST_STEP_FRACTION = .02;
const VOLUME_RESOLUTION_SCALE = .4;
const MAX_VOLUME_PIXELS = 960 * 540;
const ARM_LIGHT_RANGE = 8;
const DUST_DEPTH_RANGE = 1.3;
const NOISE_SIZE = 64;
const NUCLEAR_CLUSTER_CORE_LY = 13;
const BLUR_SECONDS = .4;
const BLUR_SETTLE_SECONDS = .25;
const LONGEST_BLUR_LY = 9000;
const SHORTEST_BLUR_LY = .5;

const galaxyNoise = `
  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float sum = 0.0;
    float amplitude = 0.5;
    for (int i = 0; i < 6; i++) {
      sum += amplitude * noise(p);
      p = p * 2.03 + 17.1;
      amplitude *= 0.5;
    }
    return sum;
  }
`;

const bakeFragment = `
  uniform float sense;
  varying vec2 vUv;
  ${galaxyNoise}
  const float RADIUS = ${GALAXY_RADIUS_LY.toFixed(1)};
  const float SUN_RADIUS = ${SUN_GALACTIC_RADIUS_LY.toFixed(1)};
  const float WINDING = ${(1 / Math.tan(ARM_PITCH)).toFixed(6)};
  void main() {
    vec2 p = (vUv * 2.0 - 1.0) * RADIUS;
    float r = length(p);
    float phi = atan(sense * p.y, p.x);
    float bulge = exp(-r / 2300.0);
    float disk = exp(-r / 11500.0) * (1.0 - smoothstep(42000.0, 58000.0, r));
    float sunWind = log(SUN_RADIUS / 1000.0) * WINDING;
    float wind = phi + log(max(r, 600.0) / 1000.0) * WINDING - sunWind;
    wind += 0.55 * (fbm(p / 7000.0) - 0.5);
    float armMask = smoothstep(9000.0, 16000.0, r);
    float major = pow(0.5 + 0.5 * cos(2.0 * wind + 3.14159), 3.0);
    float minor = pow(0.5 + 0.5 * cos(4.0 * wind + 3.14159), 5.0);
    float arms = (major + 0.55 * minor) * armMask;
    float clouds = smoothstep(0.32, 0.82, fbm(p / 2100.0 + 3.7));
    float knots = pow(noise(p / 420.0), 9.0) * 14.0 * arms * clouds;
    float lane = pow(0.5 + 0.5 * cos(2.0 * wind + 3.14159 - 0.45), 9.0) * armMask;
    float dust = clamp(lane * smoothstep(0.3, 0.7, fbm(p / 1500.0 + 11.0)) * 1.4
      + 0.35 * smoothstep(0.55, 0.8, fbm(p / 900.0 + 5.0)) * disk * 6.0 * (1.0 - bulge), 0.0, 0.85);
    vec3 youngStars = vec3(0.66, 0.78, 1.0) * disk * arms * (0.4 + 1.6 * clouds) * 1.5;
    vec3 nebulae = vec3(1.0, 0.42, 0.62) * knots * disk * 6.0;
    vec3 light = youngStars + nebulae;
    float dustDepth = -log(1.0 - 0.85 * dust) * (0.25 + 0.75 * smoothstep(1500.0, 5000.0, r));
    gl_FragColor = vec4(sqrt(clamp(light / ${ARM_LIGHT_RANGE.toFixed(1)}, 0.0, 1.0)), dustDepth / ${DUST_DEPTH_RANGE.toFixed(2)});
  }
`;

const volumeVertex = `
  varying vec3 rayDirection;
  varying vec3 rayOrigin;
  void main() {
    vec3 viewRay = vec3((position.x + projectionMatrix[2][0]) / projectionMatrix[0][0], (position.y + projectionMatrix[2][1]) / projectionMatrix[1][1], -1.0);
    mat3 toFrame = transpose(mat3(modelMatrix));
    rayDirection = toFrame * (transpose(mat3(viewMatrix)) * viewRay);
    rayOrigin = toFrame * (cameraPosition - modelMatrix[3].xyz);
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const milkyWaySample = `
  uniform vec2 barAxis;
  const float CLUSTER_CORE = ${NUCLEAR_CLUSTER_CORE_LY.toFixed(1)};
  void sampleGalaxy(vec3 p, float stepLength, float footprint, out vec3 emission, out float extinction) {
    float radius = length(p.xz);
    float height = p.y;
    vec4 disk = mapLight(p.xz * (0.5 / RADIUS) + 0.5, log2(max(footprint * mapTexels * (0.5 / RADIUS), 1.0)));
    float clump = 0.35 + 1.3 * clumpNoise(p, 2400.0, 0.0, footprint);
    if (stepLength < 700.0) {
      float fine = clumpNoise(p, 310.0, 0.37, footprint);
      clump *= mix(1.0, 0.3 + 1.4 * fine, 1.0 - smoothstep(150.0, 700.0, stepLength));
    }
    float dustClump = clamp(clump * 1.2 - 0.25, 0.0, 3.0);
    float outerFade = 1.0 - smoothstep(42000.0, 58000.0, radius);
    emission = vec3(1.0, 0.9, 0.78) * (0.35 * exp(-radius / 11500.0) * outerFade * profile(height, 1000.0))
      + disk.rgb * disk.rgb * (${ARM_LIGHT_RANGE.toFixed(1)} * profile(height, 350.0) * clump);
    extinction = disk.a * ${DUST_DEPTH_RANGE.toFixed(2)} * profile(height, 300.0) * dustClump;
    if (radius > 16000.0 || abs(height) > 6000.0) return;

    vec3 oldStars = vec3(1.0, 0.8, 0.55);
    vec3 bar = vec3(dot(p.xz, barAxis) / 12500.0, dot(p.xz, vec2(-barAxis.y, barAxis.x)) / 3200.0, height / 1800.0);
    float bulgeDistance = length(vec3(p.x, height / 0.6, p.z));
    emission += oldStars * (1.1 / 3190.0 * exp(-dot(bar, bar)) + 2.4 / 2760.0 * exp(-bulgeDistance / 2300.0));
    if (radius > 3000.0 || abs(height) > 1500.0) return;

    if (stepLength < 50.0) {
      float tiny = clumpNoise(p, 23.0, 0.71, footprint);
      clump *= mix(1.0, 0.4 + 1.2 * tiny, 1.0 - smoothstep(12.0, 50.0, stepLength));
    }
    float cluster = 1.0 / (1.0 + dot(p, p) / (CLUSTER_CORE * CLUSTER_CORE));
    float ringWidth = max(130.0, nearbyBlur);
    float ringOffset = (radius - 330.0) / ringWidth;
    float molecularRing = exp(-ringOffset * ringOffset) * profile(height, max(60.0, nearbyBlur)) * 130.0 / ringWidth;
    emission += vec3(1.0, 0.84, 0.62) * (1.5 * exp(-radius / 500.0) * profile(height, 150.0))
      + vec3(1.0, 0.88, 0.74) * (0.17 * cluster * cluster * sqrt(cluster))
      + vec3(1.0, 0.42, 0.6) * (0.5 * molecularRing * clump);
    extinction += 3.0 * molecularRing * dustClump;
  }
`;

const sampledMarch = sample => `
  ${sample}

  void marchGalaxy(vec3 origin, vec3 direction, float entry, float exit, float jitter, out vec3 light, out float opacity) {
    bool inside = entry <= 0.0;
    float nearest = inside ? firstStep : entry;
    float steps = inside ? insideSteps : float(STEPS);
    float stepRatio = pow(exit / nearest, 1.0 / steps);
    float uniformStep = (exit - entry) / float(STEPS);
    light = vec3(0.0);
    float transmittance = 1.0;
    float start = inside ? 0.0 : entry;
    float end = nearest;
    for (float i = 0.0; i < steps; i++) {
      end = inside ? end * stepRatio : start + uniformStep;
      float stepLength = end - start;
      vec3 emission;
      float extinction;
      float distance = start + jitter * stepLength;
      nearbyBlur = max(travelBlur - distance, 0.0);
      float footprint = max(max(distance * pixelSpread, 0.25 * stepLength), nearbyBlur);
      sampleGalaxy(origin + direction * distance, stepLength, footprint, emission, extinction);
      float opticalDepth = extinction * stepLength;
      float absorbed = 1.0 - exp(-opticalDepth);
      light += transmittance * emission * (opticalDepth > 1e-4 ? absorbed / extinction : stepLength);
      transmittance *= 1.0 - absorbed;
      start = end;
      if (transmittance < 0.01) break;
    }
    opacity = 1.0 - transmittance;
  }
`;

const volumeFragment = ({ radius, halfThickness, steps, march }) => `
  uniform sampler2D map;
  uniform sampler3D clumps;
  uniform float fade;
  uniform float exposure;
  uniform float pixelSpread;
  uniform float mapTexels;
  uniform float firstStep;
  uniform float insideSteps;
  uniform float travelBlur;
  varying vec3 rayDirection;
  varying vec3 rayOrigin;

  const float RADIUS = ${radius.toFixed(1)};
  const float HALF_THICKNESS = ${halfThickness.toFixed(1)};
  const int STEPS = ${steps};

  float nearbyBlur = 0.0;

  float profile(float height, float scale) {
    float q = height / scale;
    float u = 1.0 / (1.0 + q * q);
    return u * u / (1.5708 * scale);
  }

  bool galaxyBounds(vec3 origin, vec3 direction, out float entry, out float exit) {
    entry = 0.0;
    exit = 1e9;
    if (abs(direction.y) > 1e-9) {
      float low = (-HALF_THICKNESS - origin.y) / direction.y;
      float high = (HALF_THICKNESS - origin.y) / direction.y;
      entry = max(entry, min(low, high));
      exit = min(exit, max(low, high));
    } else if (abs(origin.y) > HALF_THICKNESS) {
      return false;
    }
    float a = dot(direction.xz, direction.xz);
    float b = dot(origin.xz, direction.xz);
    float c = dot(origin.xz, origin.xz) - RADIUS * RADIUS;
    if (a > 1e-12) {
      float discriminant = b * b - a * c;
      if (discriminant < 0.0) return false;
      float root = sqrt(discriminant);
      entry = max(entry, (-b - root) / a);
      exit = min(exit, (-b + root) / a);
    } else if (c > 0.0) {
      return false;
    }
    return exit > entry;
  }

  vec4 mapLight(vec2 uv, float level) {
    if (nearbyBlur <= 0.0) return textureLod(map, uv, level);
    return mix(textureLod(map, uv, floor(level)), textureLod(map, uv, floor(level) + 1.0), fract(level));
  }

  float clumpNoise(vec3 p, float period, float offset, float footprint) {
    vec3 cell = p / period + offset;
    float level = log2(max(footprint * ${NOISE_SIZE.toFixed(1)} / period, 1.0));
    if (nearbyBlur <= 0.0) return textureLod(clumps, cell, level).r;
    return mix(textureLod(clumps, cell, floor(level)).r, textureLod(clumps, cell, floor(level) + 1.0).r, fract(level));
  }

  ${march}

  void main() {
    vec3 direction = normalize(rayDirection);
    float entry;
    float exit;
    if (fade <= 0.0 || !galaxyBounds(rayOrigin, direction, entry, exit) || exit <= 0.0) {
      gl_FragColor = vec4(0.0);
      return;
    }
    float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec3 light;
    float opacity;
    marchGalaxy(rayOrigin, direction, entry, exit, jitter, light, opacity);
    vec3 exposed = 1.7 * exposure * light;
    float luminance = dot(exposed, vec3(0.3, 0.55, 0.15));
    vec3 color = min(exposed * ((1.0 - exp(-luminance)) / max(luminance, 1e-6)), 1.0);
    color = mix(color, vec3(dot(color, vec3(0.3, 0.55, 0.15))), 0.25 * smoothstep(1.0, 4.0, luminance));
    color += (jitter - 0.5) / 255.0 * min(1.0, 400.0 * luminance);
    gl_FragColor = vec4(max(color, 0.0), opacity) * fade;
  }
`;

const compositeFragment = `
  uniform sampler2D volume;
  uniform sampler2D starLight;
  uniform vec2 resolution;
  void main() {
    gl_FragColor = texture2D(volume, gl_FragCoord.xy / resolution);
    gl_FragColor.rgb += texelFetch(starLight, ivec2(gl_FragCoord.xy), 0).rgb;
  }
`;

const starVertex = `
  uniform float fade;
  uniform float pixelRatio;
  uniform float resolvedDistance;
  attribute float size;
  attribute vec3 tint;
  varying vec3 light;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    float distance = length(view.xyz);
    float near = smoothstep(0.02, 0.4, distance);
    float beyond = min(1.0, resolvedDistance / distance);
    light = tint * fade * near * beyond * beyond;
    gl_Position = projectionMatrix * view;
    gl_PointSize = clamp(size * 70000.0 / distance, 0.8, 3.5) * pixelRatio;
  }
`;

const starFragment = `
  varying vec3 light;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float spot = exp(-4.0 * dot(p, p));
    gl_FragColor = vec4(light * spot, 1.0);
  }
`;

function gaussian(random) {
  return Math.sqrt(-2 * Math.log(Math.max(1e-9, random()))) * Math.cos(2 * Math.PI * random());
}

function createNoiseVolume(size) {
  let seed = 4127;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const total = new Float32Array(size ** 3);
  let amplitude = 1;
  for (const cells of [4, 8, 16, 32]) {
    const lattice = new Float32Array(cells ** 3);
    for (let i = 0; i < lattice.length; i++) lattice[i] = random();
    const at = (x, y, z) => lattice[(x % cells) + cells * ((y % cells) + cells * (z % cells))];
    const scale = cells / size;
    for (let z = 0, index = 0; z < size; z++) {
      const fz = z * scale;
      const z0 = Math.floor(fz);
      const tz = (fz - z0) * (fz - z0) * (3 - 2 * (fz - z0));
      for (let y = 0; y < size; y++) {
        const fy = y * scale;
        const y0 = Math.floor(fy);
        const ty = (fy - y0) * (fy - y0) * (3 - 2 * (fy - y0));
        for (let x = 0; x < size; x++, index++) {
          const fx = x * scale;
          const x0 = Math.floor(fx);
          const tx = (fx - x0) * (fx - x0) * (3 - 2 * (fx - x0));
          const bottom = THREE.MathUtils.lerp(
            THREE.MathUtils.lerp(at(x0, y0, z0), at(x0 + 1, y0, z0), tx),
            THREE.MathUtils.lerp(at(x0, y0 + 1, z0), at(x0 + 1, y0 + 1, z0), tx), ty);
          const top = THREE.MathUtils.lerp(
            THREE.MathUtils.lerp(at(x0, y0, z0 + 1), at(x0 + 1, y0, z0 + 1), tx),
            THREE.MathUtils.lerp(at(x0, y0 + 1, z0 + 1), at(x0 + 1, y0 + 1, z0 + 1), tx), ty);
          total[index] += amplitude * THREE.MathUtils.lerp(bottom, top, tz);
        }
      }
    }
    amplitude *= .5;
  }
  const data = new Uint8Array(total.length);
  for (let i = 0; i < total.length; i++) data[i] = THREE.MathUtils.clamp((total[i] / 1.875 - .5) * 2.2 + .5, 0, 1) * 255;
  const texture = new THREE.Data3DTexture(data, size, size, size);
  texture.format = THREE.RedFormat;
  texture.type = THREE.UnsignedByteType;
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapNearestFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

function seededRandom(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

function milkyWayStars(count, sense, random) {
  const clusterCount = Math.round(count * .1);
  const total = count + clusterCount;
  const positions = new Float32Array(total * 3);
  const tints = new Float32Array(total * 3);
  const sizes = new Float32Array(total);
  const winding = 1 / Math.tan(ARM_PITCH);
  const sunWind = Math.log(SUN_GALACTIC_RADIUS_LY / 1000) * winding;
  const barX = Math.cos(BAR_ANGLE);
  const barZ = sense * Math.sin(BAR_ANGLE);
  for (let i = 0; i < total; i++) {
    let x, y, z, brightness;
    let warm = random();
    if (i >= count) {
      const radius = NUCLEAR_CLUSTER_CORE_LY / Math.sqrt(Math.max(1e-6, random()) ** (-2 / 3) - 1);
      if (radius > 400) {
        i--;
        continue;
      }
      const cosine = 2 * random() - 1;
      const sine = Math.sqrt(1 - cosine * cosine);
      const angle = 2 * Math.PI * random();
      x = radius * sine * Math.cos(angle);
      y = radius * cosine * .8;
      z = radius * sine * Math.sin(angle);
      warm = .5 + .5 * warm;
      brightness = .25 + .35 * random();
    } else if (i < count * .32) {
      const along = gaussian(random) * 5500;
      const across = gaussian(random) * 1700;
      x = along * barX - across * barZ;
      z = along * barZ + across * barX;
      y = gaussian(random) * 1300;
      warm = .65 + .35 * warm;
      brightness = .16 + .2 * random();
    } else {
      const r = 3500 - 11500 * Math.log(Math.max(1e-6, random()));
      if (r > GALAXY_RADIUS_LY) {
        i--;
        continue;
      }
      const inArm = random() < .72;
      const arm = Math.floor(random() * 2) * Math.PI;
      const phi = inArm
        ? arm + Math.PI / 2 + sunWind - Math.log(r / 1000) * winding + gaussian(random) * .28
        : random() * 2 * Math.PI;
      x = r * Math.cos(phi);
      z = sense * r * Math.sin(phi);
      y = gaussian(random) * (250 + 250 * Math.exp(-r / 8000));
      warm = inArm ? warm * .55 : .35 + .5 * warm;
      brightness = inArm ? .2 + .35 * random() : .1 + .15 * random();
    }
    positions.set([x, y, z], i * 3);
    tints.set([brightness * (.72 + .28 * warm), brightness * (.8 + .1 * warm), brightness * (1 - .38 * warm)], i * 3);
    sizes[i] = .7 + random() * random() * 1.8;
  }
  return { positions, tints, sizes };
}

function createStarCloud({ positions, tints, sizes }, resolvedDistance, fade, pixelRatio) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('tint', new THREE.BufferAttribute(tints, 3));
  geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
  const cloud = new THREE.Points(geometry, new THREE.ShaderMaterial({
    uniforms: { fade, pixelRatio, resolvedDistance: { value: resolvedDistance } },
    vertexShader: starVertex, fragmentShader: starFragment,
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  cloud.frustumCulled = false;
  return cloud;
}

function verticalProfile(height, scale) {
  const flattening = 1 / (1 + (height / scale) ** 2);
  return flattening * flattening;
}

function surroundingLight({ x, y, z }) {
  const radius = Math.hypot(x, z);
  const disk = 2 * Math.exp(-radius / 11500) * verticalProfile(y, 1000);
  const bulge = 2 * Math.exp(-Math.hypot(radius, y / .6) / 2300);
  const nuclearDisk = 1.5 * Math.exp(-radius / 500) * verticalProfile(y, 150);
  const cluster = 1.47 / (1 + (radius * radius + y * y) / NUCLEAR_CLUSTER_CORE_LY ** 2);
  return disk + bulge + nuclearDisk + cluster;
}

function fullScreenTriangle(material) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

function clearTransparent(renderer, screenColor) {
  const alpha = renderer.getClearAlpha();
  renderer.getClearColor(screenColor);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.setClearColor(screenColor, alpha);
}

export function createGalaxies(renderer, { center, sun, north, rotation, cloud, tarantula, sombrero, skyDirection, compact }) {
  const scene = new THREE.Scene();
  const volumeScene = new THREE.Scene();
  const compositeScene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(54, 1, 1e-3, 1e6);
  const towardSun = new THREE.Vector3().subVectors(sun.position, center.position).projectOnPlane(north).normalize();
  const side = new THREE.Vector3().crossVectors(towardSun, north);
  const sense = Math.sign(side.dot(rotation)) || 1;
  const layout = magellanicLayout(cloud, sun, skyDirection);

  let modelFade = 0;
  const exposure = { value: 1 };
  const pixelSpread = { value: .001 };
  const pixelRatio = { value: 1 };
  const travelBlur = { value: 0 };
  const clumps = createNoiseVolume(NOISE_SIZE);
  const volumeTarget = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const starTarget = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const screenClearColor = new THREE.Color();

  function addGalaxy({ position, orientation, radius, halfThickness, steps, march, uniforms, mapSize, bakeFragment, bakeUniforms, stars, lightAt }) {
    const target = new THREE.WebGLRenderTarget(mapSize, mapSize, { generateMipmaps: true, minFilter: THREE.LinearMipmapNearestFilter });
    target.texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
    const fade = { value: 0 };
    const firstStep = { value: NEAREST_STEP_LY };
    const insideSteps = { value: INSIDE_STEPS };
    const volume = fullScreenTriangle(new THREE.ShaderMaterial({
      uniforms: {
        map: { value: target.texture }, clumps: { value: clumps }, fade, exposure, pixelSpread, firstStep, insideSteps, travelBlur, mapTexels: { value: mapSize }, ...uniforms,
      },
      vertexShader: volumeVertex, fragmentShader: volumeFragment({ radius, halfThickness, steps, march }),
      depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    volume.quaternion.copy(orientation);
    volumeScene.add(volume);
    const starCloud = createStarCloud(stars, STARS_RESOLVED_WITHIN_RADII * radius, fade, pixelRatio);
    starCloud.quaternion.copy(orientation);
    scene.add(starCloud);
    return {
      position, radius, fade, volume, starCloud, firstStep, insideSteps, target, bakeFragment, bakeUniforms, lightAt,
      inverse: orientation.clone().invert(), offset: new THREE.Vector3(), local: new THREE.Vector3(),
    };
  }

  const milkyWay = addGalaxy({
    position: center.position, orientation: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(towardSun, north, side)),
    radius: GALAXY_RADIUS_LY, halfThickness: GALAXY_HALF_THICKNESS_LY, steps: VOLUME_STEPS, march: sampledMarch(milkyWaySample),
    uniforms: { barAxis: { value: new THREE.Vector2(Math.cos(BAR_ANGLE), sense * Math.sin(BAR_ANGLE)) } },
    mapSize: compact ? 1024 : 2048, bakeFragment, bakeUniforms: { sense: { value: sense } },
    stars: milkyWayStars(compact ? 20000 : 45000, sense, seededRandom(26670)), lightAt: surroundingLight,
  });
  const cloudInverse = layout.rotation.clone().invert();
  const tarantulaPosition = new THREE.Vector3().subVectors(tarantula.position, cloud.position).divideScalar(LIGHT_YEAR).applyQuaternion(cloudInverse);
  const barCenter = { value: layout.barCenter };
  const magellanicCloud = addGalaxy({
    position: cloud.position, orientation: layout.rotation,
    radius: MAGELLANIC_RADIUS_LY, halfThickness: MAGELLANIC_HALF_THICKNESS_LY, steps: MAGELLANIC_VOLUME_STEPS, march: sampledMarch(magellanicSample),
    uniforms: { barCenter },
    mapSize: compact ? 512 : 1024, bakeFragment: magellanicBakeFragment(galaxyNoise),
    bakeUniforms: {
      barCenter, northernArm: { value: layout.northernArm }, southernArm: { value: layout.southernArm }, nebulae: { value: layout.nebulae },
    },
    stars: magellanicStars(compact ? 8000 : 18000, layout, tarantulaPosition, seededRandom(161700), gaussian), lightAt: point => magellanicLight(point, layout),
  });
  const sombreroGalaxy = addGalaxy({
    position: sombrero.position, orientation: sombreroLayout(sombrero, sun).rotation,
    radius: SOMBRERO_RADIUS_LY, halfThickness: SOMBRERO_HALF_THICKNESS_LY, steps: SOMBRERO_VOLUME_STEPS, march: sombreroMarch,
    mapSize: compact ? 512 : 1024, bakeFragment: sombreroBakeFragment(galaxyNoise), bakeUniforms: {},
    stars: sombreroStars(compact ? 7000 : 16000, seededRandom(4594), gaussian), lightAt: sombreroLight,
  });
  const galaxies = [milkyWay, magellanicCloud, sombreroGalaxy];

  const compositeResolution = { value: new THREE.Vector2(1, 1) };
  compositeScene.add(fullScreenTriangle(new THREE.ShaderMaterial({
    uniforms: { volume: { value: volumeTarget.texture }, starLight: { value: starTarget.texture }, resolution: compositeResolution },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: compositeFragment,
    transparent: true, depthTest: false, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  })));

  function bake() {
    const previous = renderer.getRenderTarget();
    for (const { target, bakeFragment: fragmentShader, bakeUniforms: uniforms } of galaxies) {
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
        uniforms,
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader,
        depthTest: false, depthWrite: false,
      }));
      quad.frustumCulled = false;
      const bakeScene = new THREE.Scene();
      bakeScene.add(quad);
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(bakeScene, camera);
      quad.geometry.dispose();
      quad.material.dispose();
    }
    renderer.setRenderTarget(previous);
  }

  function resize(width, height) {
    compositeResolution.value.set(width, height);
    starTarget.setSize(Math.max(1, width), Math.max(1, height));
    const scale = Math.min(VOLUME_RESOLUTION_SCALE, Math.sqrt(MAX_VOLUME_PIXELS / Math.max(1, width * height)));
    volumeTarget.setSize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
  }

  const lastOffset = new THREE.Vector3();
  let lastSpeed = 0;
  let steadyBlur = 0;
  function updateTravelBlur(seconds) {
    if (!(seconds > 0)) return;
    const speed = milkyWay.offset.distanceTo(lastOffset) / seconds;
    lastOffset.copy(milkyWay.offset);
    const sustained = Math.min(speed, lastSpeed) * BLUR_SECONDS;
    lastSpeed = speed;
    steadyBlur = Math.min(LONGEST_BLUR_LY, Math.max(sustained, steadyBlur * Math.exp(-seconds / BLUR_SETTLE_SECONDS)));
    travelBlur.value = steadyBlur < SHORTEST_BLUR_LY ? 0 : steadyBlur;
  }

  let skyFade = 1;
  function update(observer, orientation, seconds) {
    const fromSunLy = observer.distanceTo(sun.position) / LIGHT_YEAR;
    modelFade = THREE.MathUtils.smoothstep(fromSunLy, GALAXY_FADE_START_LY, GALAXY_FADE_END_LY);
    skyFade = 1 - THREE.MathUtils.smoothstep(fromSunLy, SKY_FADE_START_LY, SKY_FADE_END_LY);
    let frame = galaxies[0];
    for (const galaxy of galaxies) {
      if (observer.distanceToSquared(galaxy.position) < observer.distanceToSquared(frame.position)) frame = galaxy;
    }
    camera.position.subVectors(observer, frame.position).divideScalar(LIGHT_YEAR);
    camera.quaternion.copy(orientation);
    let light = 0;
    const pixelAngle = volumePixelAngle();
    for (const galaxy of galaxies) {
      const { offset, local, firstStep, insideSteps, volume, starCloud } = galaxy;
      volume.position.subVectors(galaxy.position, frame.position).divideScalar(LIGHT_YEAR);
      starCloud.position.copy(volume.position);
      offset.subVectors(observer, galaxy.position).divideScalar(LIGHT_YEAR);
      const distance = offset.length();
      const radiusPixels = galaxy.radius / distance / pixelAngle;
      galaxy.fade.value = modelFade * THREE.MathUtils.smoothstep(radiusPixels, HIDDEN_BELOW_PIXELS, FULL_ABOVE_PIXELS);
      volume.visible = starCloud.visible = galaxy.fade.value > 0;
      volume.renderOrder = -distance;
      firstStep.value = THREE.MathUtils.clamp(FIRST_STEP_FRACTION * distance, NEAREST_STEP_LY, FARTHEST_FIRST_STEP_LY);
      insideSteps.value = Math.ceil(INSIDE_STEPS * Math.log(galaxy.radius / firstStep.value) / Math.log(GALAXY_RADIUS_LY / NEAREST_STEP_LY));
      light += galaxy.lightAt(local.copy(offset).applyQuaternion(galaxy.inverse));
    }
    exposure.value = 1 / (1 + 2 * light);
    updateTravelBlur(seconds);
  }

  function volumePixelAngle() {
    return 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / volumeTarget.height;
  }

  function draw() {
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(volumeTarget);
    clearTransparent(renderer, screenClearColor);
    pixelSpread.value = volumePixelAngle();
    renderer.render(volumeScene, camera);
    renderer.setRenderTarget(starTarget);
    clearTransparent(renderer, screenClearColor);
    renderer.render(scene, camera);
    renderer.setRenderTarget(previous);
    renderer.render(compositeScene, camera);
  }

  function drawFace(faceCamera, faceSize) {
    pixelSpread.value = 2 / faceSize;
    const screenBlur = travelBlur.value;
    travelBlur.value = 0;
    clearTransparent(renderer, screenClearColor);
    renderer.render(volumeScene, faceCamera);
    renderer.render(scene, faceCamera);
    travelBlur.value = screenBlur;
  }

  return {
    scene, volumeScene, compositeScene, targets: [volumeTarget, starTarget], camera, bake, update, draw, drawFace, resize, pixelRatio,
    get visible() { return modelFade > 0; },
    get skyFade() { return skyFade; },
    textures: [...galaxies.map(({ target }) => target.texture), clumps],
  };
}
