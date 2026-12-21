import * as THREE from './vendor/three.module.min.js';
import { ASTRONOMICAL_UNIT } from './ephemeris.js';

const PARTICLE_COUNT = 4200;
const DUST_FIELD_COUNT = 1400;
const DUST_FIELD_SIZE_KM = 4.0;
const TAIL_SEGMENTS = 28;
const MAX_VISIBLE_DISTANCE_KM = 400000;

const ventVectors = [
  [0.82, 0.24, 0.52],
  [0.55, -0.35, -0.76],
  [-0.74, 0.36, 0.57],
  [-0.38, -0.62, 0.68],
  [0.18, 0.85, -0.49],
  [-0.88, -0.22, -0.42],
  [0.32, -0.78, 0.54],
].map(([x, y, z]) => new THREE.Vector3(x, y, z).normalize());

const particleVertex = `
  uniform float uTime;
  uniform float uActivity;
  uniform float uPixelRatio;
  uniform float uPixelsPerRadian;
  uniform float uVisibility;
  uniform vec3 uSunDir;
  uniform vec3 uAntiSunDir;
  uniform vec3 uLagDir;
  uniform mat3 uNucleusBasis;
  attribute vec3 aLocalDir;
  attribute vec4 aSeed;
  attribute float aKind;
  varying float vAlpha;
  varying float vKind;
  varying float vForwardScatter;
  varying float vSoft;
  #include <common>
  #include <logdepthbuf_pars_vertex>

  vec3 nucleusPoint(vec3 d) {
    vec3 shaped = vec3(d.x * 7.4, d.y * 4.1, d.z * 3.8);
    return uNucleusBasis * shaped;
  }

  void main() {
    vKind = aKind;
    vSoft = step(0.68, fract(aSeed.w * 13.37));
    float rate = aKind < 0.5
      ? mix(0.055, 0.115, aSeed.y)
      : aKind < 1.5
        ? mix(0.038, 0.085, aSeed.y)
        : mix(0.11, 0.21, aSeed.y);
    float age = fract(uTime * rate + aSeed.z);
    float tailScale = mix(0.62, 1.35, uActivity);

    vec3 sideA = normalize(cross(uAntiSunDir, abs(uAntiSunDir.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
    vec3 sideB = cross(uAntiSunDir, sideA);
    float angle = aSeed.x * 6.2831853;
    vec3 radial = sideA * cos(angle) + sideB * sin(angle);

    vec3 localOffset;
    float alpha = 1.0;

    if (aKind < 0.5) {
      vec3 worldDir = normalize(uNucleusBasis * aLocalDir);
      bool freeSunlit = fract(aSeed.w * 5.71) > 0.72;
      if (freeSunlit && dot(worldDir, uSunDir) < 0.05) {
        worldDir = normalize(worldDir - 1.35 * dot(worldDir, uSunDir) * uSunDir + uSunDir * 0.35);
      }
      float sunDot = dot(worldDir, uSunDir);
      float ventStrength = freeSunlit
        ? smoothstep(-0.1, 0.45, sunDot) * 0.55
        : smoothstep(-0.04, 0.52, sunDot);
      vec3 origin = nucleusPoint(aLocalDir) * 0.92;
      if (freeSunlit) {
        vec3 localSun = transpose(uNucleusBasis) * worldDir;
        origin = nucleusPoint(localSun) * 0.95;
      }
      float v0 = mix(9.5, 17.5, aSeed.y) * (0.7 + 0.5 * uActivity);
      float aRad = mix(130.0, 240.0, fract(aSeed.w * 3.17)) * tailScale;
      float aLag = mix(24.0, 62.0, fract(aSeed.x * 4.73)) * tailScale;
      localOffset = origin
        + worldDir * (v0 * age)
        + uAntiSunDir * (0.5 * aRad * age * age)
        + uLagDir * (0.5 * aLag * age * age);
      alpha = ventStrength * smoothstep(0.0, 0.06, age) * (1.0 - smoothstep(0.55, 1.0, age));
    } else if (aKind < 1.5) {
      float width = mix(2.5, 12.0, aSeed.y) + mix(8.0, 44.0, fract(aSeed.w * 2.91)) * age;
      float clumping = 0.78 + 0.22 * sin(age * 16.0 + aSeed.x * 12.0);
      vec3 origin = radial * (1.8 + 4.5 * aSeed.y) + uSunDir * (1.5 - 3.5 * fract(aSeed.w * 7.1));
      float travel = mix(150.0, 310.0, fract(aSeed.w * 5.13)) * tailScale * age * (0.32 + 0.68 * age);
      float curve = mix(65.0, 145.0, fract(aSeed.y * 8.3)) * tailScale * age * age;
      localOffset = origin + uAntiSunDir * travel + uLagDir * curve + radial * width;
      alpha = clumping * smoothstep(0.0, 0.12, age) * (1.0 - smoothstep(0.45, 1.0, age));
    } else {
      vec3 ionAxis = normalize(uAntiSunDir + uLagDir * 0.042);
      float raySpread = mix(1.0, 5.5, aSeed.y) + mix(3.0, 15.0, fract(aSeed.w * 4.31)) * age;
      vec3 origin = radial * (1.2 + 3.2 * aSeed.y);
      float travel = mix(220.0, 420.0, fract(aSeed.w * 6.19)) * tailScale * age * (0.22 + 0.78 * age);
      localOffset = origin + ionAxis * travel + radial * raySpread;
      alpha = smoothstep(0.0, 0.1, age) * (1.0 - smoothstep(0.4, 1.0, age));
    }

    vec4 mvPosition = modelViewMatrix * vec4(localOffset, 1.0);
    float dist = max(-mvPosition.z, 0.2);
    float nearFade = smoothstep(0.65, 4.0, length(mvPosition.xyz));
    float baseSizeKm = vSoft > 0.5
      ? mix(0.45, 1.35, aSeed.w)
      : mix(0.07, 0.22, aSeed.w);
    float maxPx = vSoft > 0.5 ? 20.0 : 3.8;
    float sizePx = clamp(baseSizeKm * uPixelsPerRadian / dist, 1.1, maxPx) * uPixelRatio;
    float brightness = vSoft > 0.5 ? 0.055 : mix(0.22, 0.55, aSeed.w);
    vAlpha = alpha * nearFade * brightness * uVisibility * (0.55 + 0.45 * uActivity);

    vec3 toParticle = normalize((modelMatrix * vec4(localOffset, 1.0)).xyz);
    vForwardScatter = 1.0 + 0.65 * pow(max(0.0, dot(toParticle, uSunDir)), 3.0);

    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = vAlpha > 0.001 ? sizePx : 0.0;
    #include <logdepthbuf_vertex>
  }
`;

const particleFragment = `
  varying float vAlpha;
  varying float vKind;
  varying float vForwardScatter;
  varying float vSoft;
  #include <common>
  #include <logdepthbuf_pars_fragment>

  void main() {
    #include <logdepthbuf_fragment>
    if (vAlpha <= 0.001) discard;
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r2 = dot(p, p);
    if (r2 >= 1.0) discard;
    float falloff = vSoft > 0.5
      ? exp(-3.4 * r2) * (1.0 - smoothstep(0.45, 1.0, r2))
      : exp(-6.2 * r2) * (1.0 - smoothstep(0.55, 1.0, r2));

    vec3 dustTint = mix(vec3(0.92, 0.85, 0.74), vec3(0.98, 0.94, 0.86), vSoft);
    vec3 jetTint = mix(vec3(0.84, 0.90, 0.94), dustTint, 0.65);
    vec3 ionTint = vec3(0.38, 0.66, 1.0);
    vec3 tint = vKind < 0.5 ? jetTint : vKind < 1.5 ? dustTint : ionTint;

    gl_FragColor = vec4(tint * vForwardScatter, falloff * vAlpha);
    #include <colorspace_fragment>
  }
`;

const comaVertex = `
  uniform float uComaRadius;
  varying vec2 vOffset;
  #include <common>
  #include <logdepthbuf_pars_vertex>

  void main() {
    vOffset = position.xy * uComaRadius;
    vec4 center = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    gl_Position = projectionMatrix * vec4(center.xyz + vec3(vOffset, 0.0), 1.0);
    #include <logdepthbuf_vertex>
  }
`;

const comaFragment = `
  uniform float uComaRadius;
  uniform float uActivity;
  uniform float uVisibility;
  uniform vec3 uSunView;
  varying vec2 vOffset;
  #include <common>
  #include <logdepthbuf_pars_fragment>

  void main() {
    #include <logdepthbuf_fragment>
    float dist = length(vOffset);
    float normR = dist / uComaRadius;
    if (normR >= 1.0) discard;

    float chord = sqrt(max(uComaRadius * uComaRadius - dist * dist, 0.0));
    vec3 glowNormal = normalize(vec3(vOffset, chord));
    float sunAlign = max(dot(glowNormal, uSunView), 0.0);
    float parabolicEnv = 1.0 + 0.42 * sunAlign * (1.0 - smoothstep(0.18, 0.85, normR));
    float asym = 0.65 + 0.35 * sunAlign;

    float innerCore = exp(-dist * 0.16) * 0.44;
    float midComa = exp(-dist * 0.055) * 0.16;
    float outerHaze = exp(-normR * 2.8) * 0.055;
    float edgeFade = 1.0 - smoothstep(0.65, 1.0, normR);

    float density = (innerCore + midComa + outerHaze) * asym * parabolicEnv * edgeFade;
    density *= mix(0.45, 1.0, uActivity) * uVisibility;

    vec3 dustGlow = vec3(0.95, 0.90, 0.80);
    vec3 gasGlow = vec3(0.42, 0.78, 0.76);
    float gasMix = smoothstep(3.5, 14.0, dist) * (1.0 - smoothstep(14.0, 32.0, dist)) * 0.36;
    vec3 color = mix(dustGlow, gasGlow, gasMix);

    gl_FragColor = vec4(color, min(0.55, density));
    #include <colorspace_fragment>
  }
`;

const tailVertex = `
  uniform vec3 uAxisDir;
  uniform vec3 uCurveDir;
  uniform float uLength;
  uniform float uCurveAmount;
  uniform float uBaseWidth;
  uniform float uTipWidth;
  uniform vec3 uCameraFromComet;
  varying vec2 vUv;
  varying float vTiltFade;
  #include <common>
  #include <logdepthbuf_pars_vertex>

  void main() {
    float along = position.y;
    float across = position.x;
    vUv = vec2(across, along);

    vec3 spine = uAxisDir * (along * uLength) + uCurveDir * (along * along * uCurveAmount);
    vec3 tangent = normalize(uAxisDir * uLength + uCurveDir * (2.0 * along * uCurveAmount));
    vec3 toCam = normalize(uCameraFromComet - spine);
    vTiltFade = smoothstep(0.985, 0.72, abs(dot(tangent, toCam)));

    vec3 side = cross(tangent, toCam);
    float sideLen = length(side);
    side = sideLen > 1e-4 ? side / sideLen : vec3(1.0, 0.0, 0.0);

    float width = mix(uBaseWidth, uTipWidth, pow(along, 0.75));
    vec3 worldPos = spine + side * (across * width);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(worldPos, 1.0);
    #include <logdepthbuf_vertex>
  }
`;

const tailFragment = `
  uniform float uTime;
  uniform float uActivity;
  uniform float uVisibility;
  uniform vec3 uColor;
  uniform float uStrength;
  uniform float uRayContrast;
  uniform float uFlowSpeed;
  varying vec2 vUv;
  varying float vTiltFade;
  #include <common>
  #include <logdepthbuf_pars_fragment>

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash12(i);
    float b = hash12(i + vec2(1.0, 0.0));
    float c = hash12(i + vec2(0.0, 1.0));
    float d = hash12(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    #include <logdepthbuf_fragment>
    float across = vUv.x;
    float along = vUv.y;
    float crossProfile = exp(-4.8 * across * across) * (1.0 - smoothstep(0.65, 1.0, abs(across)));
    float headFade = smoothstep(0.0, 0.06, along);
    float tailDecay = exp(-2.35 * along) * (1.0 - smoothstep(0.75, 1.0, along));

    float rays = 0.65 + 0.35 * noise2(vec2(across * 9.5 + 3.1, along * 1.4 - uTime * uFlowSpeed));
    float fineRays = 0.72 + 0.28 * noise2(vec2(across * 22.0 + 7.7, along * 2.5 - uTime * uFlowSpeed * 1.5));
    float structure = mix(1.0, rays * fineRays, uRayContrast);

    float alpha = crossProfile * headFade * tailDecay * structure * uStrength * vTiltFade;
    alpha *= mix(0.45, 1.0, uActivity) * uVisibility;
    if (alpha <= 0.0005) discard;

    gl_FragColor = vec4(uColor, alpha);
    #include <colorspace_fragment>
  }
`;

const dustFieldVertex = `
  uniform vec3 uFieldOffset;
  uniform float uFieldSize;
  uniform vec3 uSunDir;
  uniform float uFieldAlpha;
  attribute vec4 aSeed;
  varying vec3 vColor;
  varying float vAlpha;
  #include <common>
  #include <logdepthbuf_pars_vertex>

  void main() {
    vec3 offset = vec3(
      mod(aSeed.x * uFieldSize - uFieldOffset.x, uFieldSize) - uFieldSize * 0.5,
      mod(aSeed.y * uFieldSize - uFieldOffset.y, uFieldSize) - uFieldSize * 0.5,
      mod(aSeed.z * uFieldSize - uFieldOffset.z, uFieldSize) - uFieldSize * 0.5
    );
    float dist = length(offset);
    float edgeFade = (1.0 - smoothstep(0.30, 0.50, dist / uFieldSize)) * smoothstep(0.05, 0.28, dist);
    float isIce = step(0.70, aSeed.w);
    float size = mix(0.00045, 0.0032, pow(fract(aSeed.w * 7.91), 3.0));
    vec3 squash = vec3(1.0, 0.55 + 0.45 * fract(aSeed.w * 5.3), 0.65 + 0.35 * fract(aSeed.x * 9.7));
    vec3 normal = normalize(position / squash);
    float sunLight = 0.04 + 1.25 * max(dot(normal, uSunDir), 0.0);
    vec3 dustTone = mix(vec3(0.44, 0.40, 0.36), vec3(0.68, 0.62, 0.54), fract(aSeed.y * 11.3));
    vec3 iceTone = vec3(0.84, 0.91, 1.0);
    vColor = mix(dustTone, iceTone, isIce) * sunLight;
    vAlpha = edgeFade * uFieldAlpha;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(offset + position * squash * size, 1.0);
    #include <logdepthbuf_vertex>
  }
`;

const dustFieldFragment = `
  varying vec3 vColor;
  varying float vAlpha;
  #include <common>
  #include <logdepthbuf_pars_fragment>

  void main() {
    #include <logdepthbuf_fragment>
    if (vAlpha <= 0.005) discard;
    gl_FragColor = vec4(vColor, vAlpha);
    #include <colorspace_fragment>
  }
`;

function createTailStripGeometry() {
  const positions = [];
  const indices = [];
  for (let i = 0; i <= TAIL_SEGMENTS; i++) {
    const along = i / TAIL_SEGMENTS;
    positions.push(-1, along, 0, 1, along, 0);
    if (i < TAIL_SEGMENTS) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

export function createCometEffects(halleyMesh, bodies) {
  const group = new THREE.Group();
  group.visible = false;

  const sunDir = new THREE.Vector3().subVectors(bodies.sun.position, bodies.halley.position);
  const solarDistanceAU = Math.max(0.5, sunDir.length() / ASTRONOMICAL_UNIT);
  sunDir.normalize();
  const antiSunDir = sunDir.clone().negate();

  const orbitalDir = bodies.halley.orbitalDirection ?? new THREE.Vector3(0, 0, 1);
  const lagDir = orbitalDir.clone().negate().addScaledVector(sunDir, orbitalDir.dot(sunDir));
  if (lagDir.lengthSq() < 1e-6) lagDir.set(0, 1, 0).cross(sunDir);
  lagDir.normalize();

  const activity = Math.max(0.42, Math.min(1.0, (1.55 / solarDistanceAU) ** 0.85));

  let rngState = 19860209;
  const nextRand = () => (rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0) / 4294967296;

  const particlePositions = new Float32Array(PARTICLE_COUNT * 3);
  const particleLocalDirs = new Float32Array(PARTICLE_COUNT * 3);
  const particleSeeds = new Float32Array(PARTICLE_COUNT * 4);
  const particleKinds = new Float32Array(PARTICLE_COUNT);

  const tmpDir = new THREE.Vector3();
  const tmpBasisA = new THREE.Vector3();
  const tmpBasisB = new THREE.Vector3();

  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const kind = i < 2200 ? 0 : i < 3400 ? 1 : 2;
    particleKinds[i] = kind;
    particleSeeds[i * 4] = nextRand();
    particleSeeds[i * 4 + 1] = nextRand();
    particleSeeds[i * 4 + 2] = nextRand();
    particleSeeds[i * 4 + 3] = nextRand();

    if (kind === 0) {
      const vent = ventVectors[i % ventVectors.length];
      tmpBasisA.set(0, 1, 0);
      if (Math.abs(vent.y) > 0.9) tmpBasisA.set(1, 0, 0);
      tmpBasisA.cross(vent).normalize();
      tmpBasisB.crossVectors(vent, tmpBasisA).normalize();
      const spread = (nextRand() ** 0.7) * 0.34;
      const phi = nextRand() * Math.PI * 2;
      tmpDir.copy(vent)
        .addScaledVector(tmpBasisA, Math.cos(phi) * spread)
        .addScaledVector(tmpBasisB, Math.sin(phi) * spread)
        .normalize();
      particleLocalDirs[i * 3] = tmpDir.x;
      particleLocalDirs[i * 3 + 1] = tmpDir.y;
      particleLocalDirs[i * 3 + 2] = tmpDir.z;
    }
  }

  const particleGeometry = new THREE.BufferGeometry();
  particleGeometry.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
  particleGeometry.setAttribute('aLocalDir', new THREE.BufferAttribute(particleLocalDirs, 3));
  particleGeometry.setAttribute('aSeed', new THREE.BufferAttribute(particleSeeds, 4));
  particleGeometry.setAttribute('aKind', new THREE.BufferAttribute(particleKinds, 1));

  const particleMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uActivity: { value: activity },
      uPixelRatio: { value: 1 },
      uPixelsPerRadian: { value: 900 },
      uVisibility: { value: 1 },
      uSunDir: { value: sunDir },
      uAntiSunDir: { value: antiSunDir },
      uLagDir: { value: lagDir },
      uNucleusBasis: { value: new THREE.Matrix3() },
    },
    vertexShader: particleVertex,
    fragmentShader: particleFragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const particles = new THREE.Points(particleGeometry, particleMaterial);
  particles.frustumCulled = false;
  particles.renderOrder = 2;
  group.add(particles);

  const comaMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uComaRadius: { value: 48 },
      uActivity: { value: activity },
      uVisibility: { value: 1 },
      uSunView: { value: new THREE.Vector3(0, 0, 1) },
    },
    vertexShader: comaVertex,
    fragmentShader: comaFragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const coma = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), comaMaterial);
  coma.frustumCulled = false;
  coma.renderOrder = 1;
  group.add(coma);

  const tailStripGeometry = createTailStripGeometry();
  const tailScale = 0.62 + 0.73 * activity;

  const dustTailMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uAxisDir: { value: antiSunDir },
      uCurveDir: { value: lagDir },
      uLength: { value: 260 * tailScale },
      uCurveAmount: { value: 115 * tailScale },
      uBaseWidth: { value: 11 },
      uTipWidth: { value: 52 * tailScale },
      uCameraFromComet: { value: new THREE.Vector3() },
      uTime: { value: 0 },
      uActivity: { value: activity },
      uVisibility: { value: 1 },
      uColor: { value: new THREE.Vector3(0.95, 0.89, 0.77) },
      uStrength: { value: 0.14 },
      uRayContrast: { value: 0.28 },
      uFlowSpeed: { value: 0.09 },
    },
    vertexShader: tailVertex,
    fragmentShader: tailFragment,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const dustTail = new THREE.Mesh(tailStripGeometry, dustTailMaterial);
  dustTail.frustumCulled = false;
  dustTail.renderOrder = 1;
  group.add(dustTail);

  const ionAxis = antiSunDir.clone().addScaledVector(lagDir, 0.042).normalize();
  const ionTailMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uAxisDir: { value: ionAxis },
      uCurveDir: { value: lagDir },
      uLength: { value: 380 * tailScale },
      uCurveAmount: { value: 0 },
      uBaseWidth: { value: 5.5 },
      uTipWidth: { value: 22 * tailScale },
      uCameraFromComet: { value: new THREE.Vector3() },
      uTime: { value: 0 },
      uActivity: { value: activity },
      uVisibility: { value: 1 },
      uColor: { value: new THREE.Vector3(0.35, 0.64, 1.0) },
      uStrength: { value: 0.11 },
      uRayContrast: { value: 0.78 },
      uFlowSpeed: { value: 0.24 },
    },
    vertexShader: tailVertex,
    fragmentShader: tailFragment,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const ionTail = new THREE.Mesh(tailStripGeometry, ionTailMaterial);
  ionTail.frustumCulled = false;
  ionTail.renderOrder = 1;
  group.add(ionTail);

  const dustFieldGeometry = new THREE.InstancedBufferGeometry().copy(new THREE.IcosahedronGeometry(1, 0));
  const fieldSeeds = new Float32Array(DUST_FIELD_COUNT * 4);
  for (let i = 0; i < fieldSeeds.length; i++) fieldSeeds[i] = nextRand();
  dustFieldGeometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(fieldSeeds, 4));
  dustFieldGeometry.instanceCount = DUST_FIELD_COUNT;

  const dustFieldMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uFieldOffset: { value: new THREE.Vector3() },
      uFieldSize: { value: DUST_FIELD_SIZE_KM },
      uSunDir: { value: sunDir },
      uFieldAlpha: { value: 0 },
    },
    vertexShader: dustFieldVertex,
    fragmentShader: dustFieldFragment,
    transparent: true,
    depthWrite: false,
  });
  const dustField = new THREE.Mesh(dustFieldGeometry, dustFieldMaterial);
  dustField.frustumCulled = false;
  dustField.visible = false;

  const basisMatrix = new THREE.Matrix4();
  const cameraRight = new THREE.Vector3();
  const cameraUp = new THREE.Vector3();
  const cameraForward = new THREE.Vector3();
  const radialOut = new THREE.Vector3();
  const fieldDrift = new THREE.Vector3();

  function update(seconds, dt, camera, pixelsPerRadian, pixelRatio) {
    const distance = halleyMesh.position.length();
    group.visible = distance < MAX_VISIBLE_DISTANCE_KM;
    if (!group.visible) {
      dustField.visible = false;
      return;
    }

    group.position.copy(halleyMesh.position);
    const farFade = 1 - THREE.MathUtils.smoothstep(distance, MAX_VISIBLE_DISTANCE_KM * 0.45, MAX_VISIBLE_DISTANCE_KM);
    const nearComaFade = THREE.MathUtils.smoothstep(distance, 4.5, 16);

    particleMaterial.uniforms.uTime.value = seconds;
    particleMaterial.uniforms.uPixelRatio.value = pixelRatio;
    particleMaterial.uniforms.uPixelsPerRadian.value = pixelsPerRadian;
    particleMaterial.uniforms.uVisibility.value = farFade;
    particleMaterial.uniforms.uNucleusBasis.value.setFromMatrix4(basisMatrix.makeRotationFromQuaternion(halleyMesh.quaternion));

    cameraRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
    cameraUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    cameraForward.set(0, 0, -1).applyQuaternion(camera.quaternion);
    comaMaterial.uniforms.uSunView.value.set(
      sunDir.dot(cameraRight),
      sunDir.dot(cameraUp),
      -sunDir.dot(cameraForward),
    );
    comaMaterial.uniforms.uVisibility.value = farFade * nearComaFade;

    dustTailMaterial.uniforms.uCameraFromComet.value.copy(halleyMesh.position).negate();
    dustTailMaterial.uniforms.uTime.value = seconds;
    dustTailMaterial.uniforms.uVisibility.value = farFade * nearComaFade;

    ionTailMaterial.uniforms.uCameraFromComet.value.copy(halleyMesh.position).negate();
    ionTailMaterial.uniforms.uTime.value = seconds;
    ionTailMaterial.uniforms.uVisibility.value = farFade * nearComaFade;

    const fieldAlpha = 1 - THREE.MathUtils.smoothstep(distance, 20, 48);
    dustField.visible = fieldAlpha > 0.01;
    if (dustField.visible) {
      if (dt > 0 && dt < 0.25) {
        radialOut.copy(halleyMesh.position).negate();
        if (radialOut.lengthSq() > 1e-4) radialOut.normalize();
        fieldDrift.addScaledVector(antiSunDir, 0.22 * dt).addScaledVector(radialOut, 0.14 * dt);
        fieldDrift.set(
          THREE.MathUtils.euclideanModulo(fieldDrift.x, DUST_FIELD_SIZE_KM),
          THREE.MathUtils.euclideanModulo(fieldDrift.y, DUST_FIELD_SIZE_KM),
          THREE.MathUtils.euclideanModulo(fieldDrift.z, DUST_FIELD_SIZE_KM),
        );
      }
      dustFieldMaterial.uniforms.uFieldOffset.value.set(
        THREE.MathUtils.euclideanModulo(-halleyMesh.position.x - fieldDrift.x, DUST_FIELD_SIZE_KM),
        THREE.MathUtils.euclideanModulo(-halleyMesh.position.y - fieldDrift.y, DUST_FIELD_SIZE_KM),
        THREE.MathUtils.euclideanModulo(-halleyMesh.position.z - fieldDrift.z, DUST_FIELD_SIZE_KM),
      );
      dustFieldMaterial.uniforms.uFieldAlpha.value = fieldAlpha * (0.65 + 0.35 * activity);
    }
  }

  return { group, dustField, update };
}
