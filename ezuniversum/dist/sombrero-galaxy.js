import { Matrix4, Quaternion, Vector3 } from './vendor/three.module.min.js';

export const SOMBRERO_RADIUS_LY = 46000;
export const SOMBRERO_HALF_THICKNESS_LY = 26000;
export const SOMBRERO_RING_LY = 21000;
const MAP_RADIUS_LY = 36000;
const BULGE_FLATTENING = .8;
const STAR_LAYER_LY = 480;
const DUST_LAYER_LY = 170;
const LAYER_REACH_LY = 3500;
const STEP_FOCUS_LY = 700;
const DISK_SCALE_LY = 7600;
const DISK_LIGHT = .17;
const CLUSTER_SPREAD_LY = 8500;
const LIGHT_RANGE = 2;
const DUST_DEPTH_RANGE = 1.3;
const bulge = [
  { brightness: 5, radius: 1100, tint: [1, .84, .6] },
  { brightness: 1.9, radius: 4800, tint: [1, .87, .67] },
  { brightness: .62, radius: 13000, tint: [1, .9, .76] },
];

const float = value => value.toFixed(6);

export function sombreroLayout({ position, north }, sun) {
  const nearSide = new Vector3().subVectors(sun.position, position).projectOnPlane(north).normalize();
  const side = new Vector3().crossVectors(nearSide, north);
  return { rotation: new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(nearSide, north, side)) };
}

export const sombreroBakeFragment = noise => `
  varying vec2 vUv;
  ${noise}
  const float RING = ${SOMBRERO_RING_LY.toFixed(1)};
  float band(float r, float center, float width) {
    float offset = (r - center) / width;
    return exp(-offset * offset);
  }
  void main() {
    vec2 p = (vUv * 2.0 - 1.0) * ${MAP_RADIUS_LY.toFixed(1)};
    float r = length(p) + 1100.0 * (fbm(p / 6000.0 + 4.0) - 0.5);
    float turn = 5.5 * log(max(r, 1500.0) / 10000.0);
    vec2 wound = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * p;
    float strands = smoothstep(0.3, 0.72, fbm(wound / 2600.0 + 3.1));
    float threads = smoothstep(0.34, 0.7, fbm(wound / 900.0 + 8.7));
    float ring = band(r, RING, 2300.0);
    float shoulder = smoothstep(RING - 3000.0, RING, r) * exp(-max(r - RING, 0.0) / 4200.0);
    float edge = 1.0 - smoothstep(30000.0, 35000.0, length(p));
    float inner = smoothstep(2500.0, 7000.0, r) * (1.0 - smoothstep(RING - 4500.0, RING - 2000.0, r));
    float dust = ring * (0.5 + 0.55 * strands + 0.3 * threads)
      + 0.5 * shoulder * strands * (0.35 + 0.65 * threads)
      + 0.06 * inner * strands * threads;
    float knots = pow(noise(wound / 300.0 + 31.0), 8.0) * 7.0 * (ring + 0.5 * shoulder) * strands;
    vec3 light = vec3(0.7, 0.82, 1.0) * (0.05 * ring + 0.085 * shoulder) * (0.4 + 0.9 * threads)
      + vec3(0.62, 0.78, 1.0) * 0.2 * knots
      + vec3(1.0, 0.45, 0.55) * 0.18 * knots * noise(p / 900.0);
    gl_FragColor = vec4(sqrt(clamp(light * edge / ${LIGHT_RANGE.toFixed(1)}, 0.0, 1.0)), clamp(dust * edge / ${DUST_DEPTH_RANGE.toFixed(2)}, 0.0, 1.0));
  }
`;

const bulgeTerms = bulge.map(({ brightness, radius, tint }) => `
    ratio = inversesqrt(${float(radius ** 2)} + closestSquared);
    v = travel * ratio;
    ratio *= ${float(radius)};
    ratio *= ratio;
    falloff = inversesqrt(1.0 + v * v);
    total += vec3(${tint.map(float).join(', ')}) * (${float(brightness * .75)} * ratio * ratio * v * (1.0 + 0.666667 * v * v) * falloff * falloff * falloff);`).join('');

export const sombreroMarch = `
  vec3 bulgeLightTo(float travel, float closestSquared) {
    vec3 total = vec3(0.0);
    float falloff;
    float ratio;
    float v;
    ${bulgeTerms}
    return total;
  }

  float layerShare(float height, float scale) {
    float q = height / scale;
    return (q / (1.0 + q * q) + atan(q)) / 3.141593;
  }

  float meanProfile(float from, float to, float scale) {
    float span = to - from;
    if (abs(span) < 0.05 * scale) return profile(0.5 * (from + to), scale);
    return (layerShare(to, scale) - layerShare(from, scale)) / span;
  }

  void marchGalaxy(vec3 origin, vec3 direction, float entry, float exit, float jitter, out vec3 light, out float opacity) {
    vec3 squash = vec3(1.0, ${float(1 / BULGE_FLATTENING)}, 1.0);
    vec3 flatDirection = direction * squash;
    float stretch = length(flatDirection);
    flatDirection /= stretch;
    vec3 flatOrigin = origin * squash;
    float closest = -dot(flatOrigin, flatDirection);
    vec3 nearestPoint = flatOrigin + flatDirection * closest;
    float closestSquared = dot(nearestPoint, nearestPoint);
    float bulgeFade = (1.0 - smoothstep(${float(.45 * SOMBRERO_HALF_THICKNESS_LY)}, ${float(SOMBRERO_HALF_THICKNESS_LY)}, sqrt(closestSquared))) / stretch;

    if (bulgeFade <= 0.0 && abs(direction.y) > 1e-6) {
      float low = (-${LAYER_REACH_LY.toFixed(1)} - origin.y) / direction.y;
      float high = (${LAYER_REACH_LY.toFixed(1)} - origin.y) / direction.y;
      entry = max(entry, min(low, high));
      exit = min(exit, max(low, high));
    }
    light = vec3(0.0);
    opacity = 0.0;
    if (exit <= entry) return;

    bool inside = entry <= 0.0;
    float nearest = inside ? firstStep : entry;
    float steps = inside ? insideSteps : float(STEPS);
    float stepRatio = pow(exit / nearest, 1.0 / steps);
    float entryHeight = origin.y + direction.y * entry;
    float exitHeight = origin.y + direction.y * exit;
    float entryFocus = asinh(entryHeight / ${STEP_FOCUS_LY.toFixed(1)});
    float exitFocus = asinh(exitHeight / ${STEP_FOCUS_LY.toFixed(1)});
    bool level = abs(exitHeight - entryHeight) < 40.0;

    vec3 transmittance = vec3(1.0);
    float start = entry;
    float end = nearest;
    float startHeight = entryHeight;
    vec3 startBulge = bulgeLightTo(start * stretch - closest, closestSquared);
    for (float i = 1.0; i <= steps; i++) {
      if (inside) end = i == 1.0 ? nearest * stepRatio : end * stepRatio;
      else if (level) end = mix(entry, exit, i / steps);
      else end = (${STEP_FOCUS_LY.toFixed(1)} * sinh(mix(entryFocus, exitFocus, i / steps)) - origin.y) / direction.y;
      float endHeight = origin.y + direction.y * end;
      vec3 endBulge = bulgeLightTo(end * stretch - closest, closestSquared);
      vec3 oldStars = (endBulge - startBulge) * bulgeFade;
      bool crosses = startHeight * endHeight < 0.0;
      if (crosses || min(abs(startHeight), abs(endHeight)) < ${LAYER_REACH_LY.toFixed(1)}) {
        float stepLength = end - start;
        float crossing = crosses ? -origin.y / direction.y : 0.0;
        float sheer = crosses ? smoothstep(0.5, 3.0, abs(endHeight - startHeight) / ${DUST_LAYER_LY.toFixed(1)}) : 0.0;
        float distance = mix(start + jitter * stepLength, crossing, sheer);
        vec3 p = origin + direction * distance;
        float radius = length(p.xz);
        float footprint = max(distance * pixelSpread, 0.25 * stepLength * (1.0 - sheer));
        vec4 disk = radius < ${MAP_RADIUS_LY.toFixed(1)}
          ? textureLod(map, p.xz * ${float(.5 / MAP_RADIUS_LY)} + 0.5, log2(max(footprint * mapTexels * ${float(.5 / MAP_RADIUS_LY)}, 1.0)))
          : vec4(0.0);
        float clump = 0.45 + 1.1 * clumpNoise(p, 1900.0, 0.0, footprint);
        if (footprint < 40.0) clump *= mix(1.0, 0.35 + 1.3 * clumpNoise(p, 260.0, 0.37, footprint), 1.0 - smoothstep(8.0, 40.0, footprint));
        float outerFade = 1.0 - smoothstep(30000.0, ${float(SOMBRERO_RADIUS_LY - 2000)}, radius);
        vec3 surface = vec3(1.0, 0.88, 0.7) * (${float(DISK_LIGHT)} * exp(-radius / ${DISK_SCALE_LY.toFixed(1)}) * outerFade + 0.9 * exp(-radius / 420.0))
          + disk.rgb * disk.rgb * (${LIGHT_RANGE.toFixed(1)} * clump);
        vec3 layerLight = surface * (meanProfile(startHeight, endHeight, ${STAR_LAYER_LY.toFixed(1)}) * stepLength);
        vec3 depth = vec3(0.72, 1.0, 1.36) * (disk.a * ${DUST_DEPTH_RANGE.toFixed(2)} * clump * meanProfile(startHeight, endHeight, ${DUST_LAYER_LY.toFixed(1)}) * stepLength);
        vec3 passed = exp(-depth);
        vec3 mixedShare = mix(vec3(1.0), (1.0 - passed) / max(depth, vec3(1e-4)), step(vec3(1e-4), depth));
        vec3 lit = (oldStars + layerLight) * mixedShare;
        if (sheer > 0.0) {
          vec3 inFront = (bulgeLightTo(crossing * stretch - closest, closestSquared) - startBulge) * bulgeFade;
          lit = mix(lit, inFront + (oldStars - inFront) * passed + 0.5 * layerLight * (1.0 + passed), sheer);
        }
        light += transmittance * lit;
        transmittance *= passed;
      } else {
        light += transmittance * oldStars;
      }
      start = end;
      startHeight = endHeight;
      startBulge = endBulge;
      if (transmittance.r < 0.01) break;
    }
    opacity = 1.0 - dot(transmittance, vec3(0.3, 0.55, 0.15));
  }
`;

export function sombreroLight({ x, y, z }) {
  const radius = Math.hypot(x, z);
  const spheroidSquared = x * x + z * z + (y / BULGE_FLATTENING) ** 2;
  let light = 0;
  for (const { brightness, radius: scale } of bulge) light += .95 * brightness / (1 + spheroidSquared / scale ** 2) ** 1.5;
  return light + .7 * Math.exp(-radius / DISK_SCALE_LY) / (1 + (y / STAR_LAYER_LY) ** 2) ** 2;
}

export function sombreroStars(count, random, gaussian) {
  const clusterCount = Math.round(count * .13);
  const positions = new Float32Array(count * 3);
  const tints = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    let x, y, z, warm, brightness;
    const angle = 2 * Math.PI * random();
    if (i < clusterCount) {
      const radius = CLUSTER_SPREAD_LY / Math.sqrt(Math.max(1e-6, random()) ** (-2 / 3) - 1);
      if (radius > 42000) {
        i--;
        continue;
      }
      const cosine = 2 * random() - 1;
      const sine = Math.sqrt(1 - cosine * cosine);
      x = radius * sine * Math.cos(angle);
      y = radius * cosine * .85;
      z = radius * sine * Math.sin(angle);
      warm = .45 + .5 * random();
      brightness = .2 + .5 * random() ** 2;
    } else {
      const inRing = random() < .45;
      const radius = inRing ? SOMBRERO_RING_LY + 1500 + gaussian(random) * 3200 : -DISK_SCALE_LY * Math.log(Math.max(1e-6, random() * random()));
      if (radius > SOMBRERO_RADIUS_LY || radius < 0) {
        i--;
        continue;
      }
      x = radius * Math.cos(angle);
      z = radius * Math.sin(angle);
      y = gaussian(random) * (inRing ? 170 : 420);
      warm = inRing ? .55 * random() : .5 + .5 * random();
      brightness = .07 + .14 * random();
    }
    positions.set([x, y, z], i * 3);
    tints.set([brightness * (.72 + .28 * warm), brightness * (.8 + .1 * warm), brightness * (1 - .38 * warm)], i * 3);
    sizes[i] = .7 + random() * random() * 1.8;
  }
  return { positions, tints, sizes };
}
