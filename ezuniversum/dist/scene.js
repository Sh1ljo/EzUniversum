import { worlds as catalog, worldOrder, mapFile, worldAsset } from './world-catalog.js';
import { surfaceOrientation } from './world-orientation.js';
import * as THREE from './vendor/three.module.min.js';
import { atmosphereScales, bodies, firstContact, galacticNorth, galacticRotation, largeMagellanicCloud, lightSource, skyDirection, sombreroGalaxy } from './flight.js';
import { ASTRONOMICAL_UNIT, PARSEC } from './ephemeris.js';
import { createBlackHole, createLensTargets } from './black-hole.js';
import { createGalaxies } from './galaxy.js';
import { createShip, shipModelKmPerUnit } from './ship.js';
import { createSurfaceMesh } from './surface-mesh.js';
import { crossRotation, crossSpanKm, detailSpanKm, rockyKeys } from './rocky-terrain.js';
import { createDownloadGroup, download, reportLoad } from './downloads.js';
import { createResolutionGovernor } from './resolution-governor.js';
import { detailTexture, detailVolume, layerSpansKm } from './ground-detail.js';
import { cloudFragment, globeMapping, groundTilesPerKm, skyFragment, skyVertex, terrainFragment, terrainVertex, waveDriftKmPerSecond, waveSpansKm } from './terrain-shaders.js';
import { createCometEffects } from './comet.js';

const WARP_FIELD_SIZE = 640;

const WARP_TRAIL_SECONDS = .14;

const surfaceVertex = `
  varying vec3 worldNormal;
  varying vec3 localNormal;
  varying vec3 toViewer;
  #ifdef LANDABLE
    uniform mat3 surfaceFrame;
    uniform float groundFocus;
  #endif
  #include <common>
  #include <logdepthbuf_pars_vertex>
  void main() {
    localNormal = normal;
    mat3 model = mat3(modelMatrix);
    #ifdef LANDABLE
      if (groundFocus < 1.0) {
        localNormal.xz *= 2.0 * groundFocus;
        localNormal.y = (1.0 + normal.y) - groundFocus * groundFocus * (1.0 - normal.y);
        localNormal = normalize(localNormal);
      }
      localNormal = surfaceFrame * localNormal;
    #endif
    vec3 inverseScaleSquared = 1.0 / vec3(dot(model[0], model[0]), dot(model[1], model[1]), dot(model[2], model[2]));
    worldNormal = normalize(model * (localNormal * inverseScaleSquared));
    toViewer = -(modelMatrix * vec4(localNormal, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(localNormal, 1.0);
    #include <logdepthbuf_vertex>
  }
`;

const atmosphereFragment = `
  uniform vec3 lightDirection;
  uniform vec3 dayGlow;
  uniform vec3 duskGlow;
  uniform float glowStrength;
  varying vec3 worldNormal;
  varying vec3 toViewer;
  #include <common>
  #include <logdepthbuf_pars_fragment>
  void main() {
    #include <logdepthbuf_fragment>
    vec3 n = normalize(worldNormal);
    vec3 v = normalize(toViewer);
    float rim = abs(dot(n, v));
    float sunHeight = dot(n, lightDirection);
    float lit = smoothstep(-0.26, 0.60, sunHeight);
    float dusk = smoothstep(-0.22, -0.02, sunHeight) * (1.0 - smoothstep(-0.02, 0.30, sunHeight));
    float backlight = pow(max(dot(v, -lightDirection), 0.0), 6.0);
    float dayWeight = 0.48 * lit;
    float duskWeight = dusk * (0.32 + 0.8 * backlight);
    float shell = 1.7 * pow(min(rim / 0.24, 1.0), 2.5) * (1.0 - smoothstep(0.24, 0.45, rim));
    vec3 glow = (dayGlow * dayWeight + duskGlow * duskWeight) / max(dayWeight + duskWeight, 1e-4);
    float opacity = min(1.0, (dayWeight + duskWeight) * shell * glowStrength);
    gl_FragColor = vec4(glow, opacity);
    #include <colorspace_fragment>
  }
`;

const sunFragment = `
  uniform float time;
  uniform float activity;
  uniform vec3 photosphereColor;
  varying vec3 worldNormal;
  varying vec3 localNormal;
  varying vec3 toViewer;
  #include <common>
  #include <logdepthbuf_pars_fragment>
  float randomAt(vec3 p) {
    return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
  }
  vec3 randomVectorAt(vec3 p) {
    return fract(sin(vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)),
                          dot(p, vec3(113.5, 271.9, 124.6)))) * 43758.5453);
  }
  float noise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(randomAt(i), randomAt(i + vec3(1,0,0)),f.x),
                   mix(randomAt(i + vec3(0,1,0)), randomAt(i + vec3(1,1,0)),f.x),f.y),
               mix(mix(randomAt(i + vec3(0,0,1)), randomAt(i + vec3(1,0,1)),f.x),
                   mix(randomAt(i + vec3(0,1,1)), randomAt(i + vec3(1,1,1)),f.x),f.y),f.z);
  }
  const float CENTER_DRIFT = 0.36;
  const float NEAREST_UNSEARCHED = 1.0 - CENTER_DRIFT;
  float granuleInterior(vec3 p, float phase) {
    p -= 0.5;
    vec3 cell = floor(p);
    vec3 inside = fract(p);
    float nearest = NEAREST_UNSEARCHED * NEAREST_UNSEARCHED;
    float second = nearest;
    for (int x = 0; x <= 1; x++) {
      for (int y = 0; y <= 1; y++) {
        for (int z = 0; z <= 1; z++) {
          vec3 offset = vec3(x, y, z);
          vec3 seed = randomVectorAt(cell + offset);
          vec3 toCenter = offset + CENTER_DRIFT * sin(phase + 6.2831853 * seed) - inside;
          float distance = dot(toCenter, toCenter);
          second = distance < nearest ? nearest : min(second, distance);
          nearest = min(nearest, distance);
        }
      }
    }
    return smoothstep(0.0, 0.34, sqrt(second) - sqrt(nearest));
  }
  void main() {
    #include <logdepthbuf_fragment>
    vec3 n = normalize(localNormal);
    float mu = clamp(dot(normalize(worldNormal), normalize(toViewer)), 0.0, 1.0);
    vec3 cellPosition = n * 64.0;
    float detail = 1.0 - smoothstep(0.3, 0.85, length(fwidth(cellPosition)));
    float granules = 0.0;
    if (detail > 0.0) {
      granules = granuleInterior(cellPosition, time * 0.21) * 0.7
               + granuleInterior(cellPosition * 2.6 + 17.0, time * 0.37) * 0.3 - 0.445;
    }
    float supergranules = noise(n * 9.0 + time * 0.0015) * 0.6 + noise(n * 23.0) * 0.4 - 0.5;
    float latitude = abs(n.y);
    float solarBand = smoothstep(0.08, 0.18, latitude) * (1.0 - smoothstep(0.38, 0.5, latitude));
    float convectiveBand = 0.6 + 0.4 * smoothstep(0.55, 0.85, latitude);
    float spotBand = mix(solarBand, convectiveBand, activity);
    float spotThreshold = 0.78 - 0.24 * activity;
    float activeRegions = smoothstep(spotThreshold, spotThreshold + 0.1, noise(n * 5.0 + 7.0)) * spotBand;
    float spotField = noise(n * mix(58.0, 30.0, activity)) * activeRegions;
    float penumbra = smoothstep(0.56, 0.62, spotField);
    float umbra = smoothstep(0.66, 0.72, spotField);
    float faculae = activeRegions * smoothstep(0.45, 0.7, noise(n * 19.0 + 3.0)) * (1.0 - mu) * (1.0 - penumbra);
    float flareCycle = time / 41.0;
    float flarePhase = fract(flareCycle);
    float flarePulse = smoothstep(0.0, 0.015, flarePhase) * exp(-flarePhase * 14.0);
    float flareSite = smoothstep(0.8, 0.9, noise(n * 9.0 + floor(flareCycle) * 1.7)) * activeRegions;
    float flare = activity * activity * flareSite * flarePulse;
    float brightness = 1.28 + granules * 0.17 * detail + supergranules * 0.08 + faculae * 0.4 + flare * 2.5;
    float hotStar = clamp((photosphereColor.b - photosphereColor.r) * 3.0, 0.0, 1.0);
    vec3 limbDarkening = pow(vec3(0.05 + 0.95 * mu), mix(vec3(0.38, 0.66, 1.1), vec3(0.34, 0.3, 0.24), hotStar));
    vec3 photosphere = photosphereColor * limbDarkening * brightness;
    photosphere *= mix(vec3(1.0), vec3(0.66, 0.44, 0.27), penumbra);
    photosphere *= mix(vec3(1.0), vec3(0.3, 0.17, 0.1), umbra);
    photosphere = mix(photosphere, vec3(brightness), flare * 0.6);
    gl_FragColor = vec4(photosphere, 1.0);
    #include <colorspace_fragment>
  }
`;

const coronaVertex = `
  uniform float coronaRadius;
  varying vec2 offset;
  #include <common>
  #include <logdepthbuf_pars_vertex>
  void main() {
    offset = position.xy * coronaRadius;
    vec4 center = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    gl_Position = projectionMatrix * vec4(center.xyz + vec3(offset, 0.0), 1.0);
    #include <logdepthbuf_vertex>
  }
`;

const coronaFragment = `
  uniform float coronaRadius;
  uniform float sunRadius;
  uniform float glare;
  uniform vec3 photosphereColor;
  varying vec2 offset;
  #include <common>
  #include <logdepthbuf_pars_fragment>
  void main() {
    #include <logdepthbuf_fragment>
    float distance = length(offset);
    float height = max(distance / sunRadius - 1.0, 0.0);
    float spread = distance / coronaRadius;
    float corona = 0.9 * exp(-height * 10.0) + 0.26 * exp(-height * 2.4) + 0.08 * exp(-height * 0.6);
    float halo = glare * (0.9 * exp(-spread * 10.0) + 0.32 * exp(-spread * 3.2));
    float light = (corona + halo) * (1.0 - smoothstep(0.7, 1.0, spread));
    vec3 outerTint = photosphereColor * photosphereColor * vec3(1.0, 0.69, 0.6);
    vec3 innerTint = min(photosphereColor * vec3(1.0, 1.035, 1.13), vec3(1.0));
    vec3 tint = mix(outerTint, innerTint, exp(-height * 3.0 - spread * 6.0));
    gl_FragColor = vec4(tint, min(light, 1.0));
    #include <colorspace_fragment>
  }
`;

const ringSampling = `
  uniform sampler2D ringMap;
  uniform vec2 ringRadii;

  float ringCoverage(float radius, out vec3 tint) {
    vec4 ring = texture2D(ringMap, vec2((radius - ringRadii.x) / (ringRadii.y - ringRadii.x), 0.5));
    tint = ring.rgb;
    return ring.a * step(ringRadii.x, radius) * step(radius, ringRadii.y);
  }
`;

const planetFragment = `
  uniform sampler2D dayMap;
  uniform vec3 lightDirection;
  uniform vec3 localSun;
  uniform vec3 haze;
  uniform float polarRatio;
  varying vec3 worldNormal;
  varying vec3 localNormal;
  varying vec3 toViewer;
  #include <common>
  #include <logdepthbuf_pars_fragment>
  ${globeMapping}
  #ifdef RINGED
    ${ringSampling}
  #endif

  void main() {
    #include <logdepthbuf_fragment>
    vec3 n = normalize(worldNormal);
    vec3 v = normalize(toViewer);
    vec3 local = normalize(localNormal);
    vec2 uv = globeUV(local);
    vec3 ground = textureGrad(dayMap, uv, wrappedGradient(dFdx(uv)), wrappedGradient(dFdy(uv))).rgb;
    float incidence = dot(n, lightDirection);
    vec3 color = ground * (0.015 + 1.05 * pow(max(incidence, 0.0), 0.75));
    #ifdef RINGED
      vec3 point = vec3(local.x, local.y * polarRatio, local.z);
      if (abs(localSun.y) > 1e-4) {
        float travel = -point.y / localSun.y;
        vec3 tint;
        float coverage = ringCoverage(length((point + localSun * travel).xz), tint);
        color *= 1.0 - 0.9 * coverage * step(0.0, travel);
      }
    #endif
    float edge = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    color += haze * edge * smoothstep(-0.2, 0.4, incidence);
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

const ringVertex = `
  varying vec3 ringPoint;
  #include <common>
  #include <logdepthbuf_pars_vertex>
  void main() {
    ringPoint = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    #include <logdepthbuf_vertex>
  }
`;

const ringFragment = `
  uniform vec3 localSun;
  uniform vec3 localViewer;
  uniform float polarRatio;
  varying vec3 ringPoint;
  #include <common>
  #include <logdepthbuf_pars_fragment>
  ${ringSampling}

  void main() {
    #include <logdepthbuf_fragment>
    vec3 tint;
    float coverage = ringCoverage(length(ringPoint.xz), tint);
    vec3 view = normalize(localViewer - ringPoint);
    float viewSlope = max(abs(view.y), 0.03);
    float sunSlope = abs(localSun.y);
    float opacity = 1.0 - pow(1.0 - min(coverage, 0.999), 1.0 / viewSlope);
    float reflected = min(2.0 * sunSlope / (sunSlope + viewSlope), 1.4);
    float transmitted = 1.4 * (1.0 - coverage);
    float light = view.y * localSun.y > 0.0 ? reflected : transmitted;
    vec3 ellipsoidSun = localSun / vec3(1.0, polarRatio, 1.0);
    float along = dot(ringPoint, ellipsoidSun);
    float missDistance = dot(ringPoint, ringPoint) - along * along / dot(ellipsoidSun, ellipsoidSun);
    light *= 1.0 - 0.96 * step(along, 0.0) * step(missDistance, 1.0);
    gl_FragColor = vec4(tint * (0.01 + light), opacity);
    #include <colorspace_fragment>
  }
`;

const RING_FIELD_SIZE_KM = 3;
const RING_FIELD_THICKNESS_KM = .4;
const RING_FIELD_COUNT = 5000;

const ringFieldVertex = `
  uniform vec3 fieldOffset;
  uniform vec3 fieldCenter;
  uniform float fieldSize;
  uniform float fieldThickness;
  uniform float planetRadius;
  uniform float polarRatio;
  uniform vec3 localSun;
  attribute vec4 seed;
  varying vec3 rockTint;
  varying float rockLight;
  #include <common>
  #include <logdepthbuf_pars_vertex>
  ${ringSampling}
  void main() {
    vec3 offset = vec3(
      mod(seed.x * fieldSize - fieldOffset.x, fieldSize) - fieldSize * 0.5,
      (seed.y - 0.5) * fieldThickness - fieldOffset.y,
      mod(seed.z * fieldSize - fieldOffset.z, fieldSize) - fieldSize * 0.5);
    vec3 point = fieldCenter + offset;
    float coverage = ringCoverage(length(point.xz) / planetRadius, rockTint);
    float edge = 1.0 - smoothstep(0.32, 0.5, length(offset) / fieldSize);
    float size = (0.002 + 0.025 * pow(seed.w, 6.0)) * smoothstep(0.03, 0.35, coverage) * edge;
    vec3 squash = vec3(1.0, 0.55 + 0.45 * fract(seed.w * 7.13), 0.7 + 0.3 * fract(seed.x * 11.7));
    vec3 rockNormal = normalize(position / squash);
    vec3 ellipsoidSun = localSun / vec3(1.0, polarRatio, 1.0);
    vec3 scaled = point / planetRadius;
    float along = dot(scaled, ellipsoidSun);
    float missDistance = dot(scaled, scaled) - along * along / dot(ellipsoidSun, ellipsoidSun);
    float shadow = 1.0 - 0.96 * step(along, 0.0) * step(missDistance, 1.0);
    rockLight = (0.03 + 1.25 * max(dot(rockNormal, localSun), 0.0)) * shadow;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(offset + position * squash * size, 1.0);
    #include <logdepthbuf_vertex>
  }
`;

const ringFieldFragment = `
  varying vec3 rockTint;
  varying float rockLight;
  #include <common>
  #include <logdepthbuf_pars_fragment>
  void main() {
    #include <logdepthbuf_fragment>
    gl_FragColor = vec4(mix(rockTint, vec3(0.92, 0.9, 0.86), 0.45) * rockLight, 1.0);
    #include <colorspace_fragment>
  }
`;

function createRingField(body, ringMap, polarRatio, tilt, sunward) {
  const geometry = new THREE.InstancedBufferGeometry().copy(new THREE.IcosahedronGeometry(1, 0));
  const seeds = new Float32Array(RING_FIELD_COUNT * 4);
  let state = 90210;
  for (let i = 0; i < seeds.length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    seeds[i] = state / 4294967296;
  }
  geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
  geometry.instanceCount = RING_FIELD_COUNT;
  const field = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: {
      ringMap: { value: ringMap },
      ringRadii: { value: new THREE.Vector2(body.rings.inner, body.rings.outer).divideScalar(body.radius) },
      fieldOffset: { value: new THREE.Vector3() },
      fieldCenter: { value: new THREE.Vector3() },
      fieldSize: { value: RING_FIELD_SIZE_KM },
      fieldThickness: { value: RING_FIELD_THICKNESS_KM },
      planetRadius: { value: body.radius },
      polarRatio: { value: polarRatio },
      localSun: { value: sunward.clone().applyQuaternion(tilt.clone().invert()) },
    },
    vertexShader: ringFieldVertex, fragmentShader: ringFieldFragment,
  }));
  field.frustumCulled = false;
  field.quaternion.copy(tilt);
  const inverseTilt = tilt.clone().invert();
  const local = new THREE.Vector3();
  const reach = RING_FIELD_SIZE_KM / 2;

  function update(observer) {
    local.subVectors(observer, body.position).applyQuaternion(inverseTilt);
    const radius = Math.hypot(local.x, local.z);
    field.visible = Math.abs(local.y) < RING_FIELD_THICKNESS_KM / 2 + reach
      && radius > body.rings.inner - reach && radius < body.rings.outer + reach;
    if (!field.visible) return;
    const { fieldOffset, fieldCenter } = field.material.uniforms;
    fieldOffset.value.set(
      THREE.MathUtils.euclideanModulo(local.x, RING_FIELD_SIZE_KM), local.y,
      THREE.MathUtils.euclideanModulo(local.z, RING_FIELD_SIZE_KM));
    fieldCenter.value.copy(local);
  }

  return { field, update };
}

const DETAIL_ROWS_PER_FRAME = 128;
const BLACK_HOLE_DISK_TILT = THREE.MathUtils.degToRad(50);
const SPACE_COLOR = 0x03050b;
const MAX_CORONA_DISTANCE_KM = 2000 * ASTRONOMICAL_UNIT;
const NIGHT_FILL = .3;
const NIGHT_FILL_SECONDS = 1.5;

export async function createScene(viewport, terrains) {
  const earthTerrain = terrains.get(bodies.earth);
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { antialias: true, alpha: false });
  if (!context) throw new Error('WebGL 2 unavailable');
  const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true, logarithmicDepthBuffer: true });
  const maxPixelRatio = Math.min(window.devicePixelRatio || 1, 1.75);
  const minPixelRatio = Math.min(maxPixelRatio, .6);
  renderer.setPixelRatio(maxPixelRatio);
  renderer.autoClear = false;
  renderer.setClearColor(SPACE_COLOR);

  const scene = new THREE.Scene();
  const sky = new THREE.Scene();
  const shipScene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(54, 1, .0005, 1e15);
  const skyCamera = new THREE.PerspectiveCamera(54, 1, 1, 2000);
  const compactGalaxy = Math.min(viewport.clientWidth, viewport.clientHeight) <= 600 || navigator.deviceMemory <= 4;
  const galaxy = createGalaxies(renderer, {
    center: bodies['sgr-a'], sun: bodies.sun, north: galacticNorth, rotation: galacticRotation,
    cloud: largeMagellanicCloud, tarantula: bodies.r136a1, sombrero: sombreroGalaxy, skyDirection, compact: compactGalaxy,
  });
  const worldCameras = [camera, skyCamera, galaxy.camera];
  const shipCamera = new THREE.PerspectiveCamera(42, 1, .012, 30);
  const yieldToBrowser = () => new Promise(resolve => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => resolve();
    channel.port2.postMessage(null);
  });
  const safariVersion = /Version\/(\d+).*Safari/.exec(navigator.userAgent)?.[1];
  const firefoxVersion = /Firefox\/(\d+)/.exec(navigator.userAgent)?.[1];
  const decodesOffThread = typeof createImageBitmap !== 'undefined' && !(safariVersion < 17) && !(firefoxVersion < 98);
  const textureLoader = new THREE.TextureLoader();
  async function decodeOnMainThread(image) {
    const imageUrl = URL.createObjectURL(image);
    try {
      return await textureLoader.loadAsync(imageUrl);
    } finally {
      URL.revokeObjectURL(imageUrl);
    }
  }
  async function loadMap(name, colorSpace = THREE.SRGBColorSpace, onShare) {
    let map;
    try {
      const image = await download(new URL('./assets/' + name, import.meta.url), onShare);
      if (decodesOffThread) {
        map = new THREE.Texture(await createImageBitmap(image, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
        map.flipY = false;
        map.needsUpdate = true;
      } else {
        map = await decodeOnMainThread(image);
      }
    } catch (error) {
      throw new Error('Could not load scene texture ' + name, { cause: error });
    }
    map.colorSpace = colorSpace;
    map.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
    return map;
  }
  const trackTexture = createDownloadGroup('Loading textures', .35, .72);
  const texture = (name, colorSpace) => loadMap(name, colorSpace, trackTexture());
  const texturedPlanetKeys = worldOrder.filter(key => key !== 'earth' && catalog[key].orbit && !catalog[key].lockedTo);
  const lockedKeys = worldOrder.filter(key => catalog[key].parent || catalog[key].lockedTo);
  const compactMaps = Math.min(viewport.clientWidth, viewport.clientHeight) <= 600
    || navigator.deviceMemory <= 4 || renderer.capabilities.maxTextureSize < 4096;
  const streamsDetailMaps = !compactMaps && decodesOffThread;
  const globeTexture = key => texture((!compactMaps && !streamsDetailMaps && catalog[key].detailMap) || mapFile(key));
  let earthDay, earthNight, clouds, ringMap, planetMaps, lockedMaps, groundMaps;
  reportLoad(.35, 'Loading textures');
  try {
    [earthDay, earthNight, clouds, ringMap, ...planetMaps] = await Promise.all([
      globeTexture('earth'), texture(worldAsset('earth', 'night.jpg')), texture(worldAsset('earth', 'clouds.jpg'), THREE.NoColorSpace),
      texture(worldAsset('saturn', 'rings.png')),
      ...texturedPlanetKeys.map(globeTexture),
      ...lockedKeys.map(globeTexture),
      ...rockyKeys.map(key => texture(worldAsset(key, 'ground.jpg'))),
    ]);
    groundMaps = planetMaps.splice(texturedPlanetKeys.length + lockedKeys.length);
    lockedMaps = planetMaps.splice(texturedPlanetKeys.length);
  } catch (error) {
    renderer.dispose();
    throw error;
  }
  reportLoad(.73, 'Building the scene');
  await yieldToBrowser();
  const stars = createStarPoints();
  const galacticCenter = new THREE.Vector3().subVectors(bodies['sgr-a'].position, bodies.sun.position).normalize();
  stars.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
    galacticCenter, galacticNorth, new THREE.Vector3().crossVectors(galacticCenter, galacticNorth)));
  const warpStars = createWarpStars();
  sky.add(stars, warpStars);

  for (const map of [clouds, earthDay, earthNight, ...planetMaps, ...lockedMaps]) map.wrapS = THREE.RepeatWrapping;
  const geometry = new THREE.SphereGeometry(1, 128, 96);
  const cloudHeightKm = 12;
  const cloudRadiusRatio = (bodies.earth.radius + cloudHeightKm) / bodies.earth.radius;
  const cloudShift = { value: 0 };
  const earthSun = { value: bodies.sun.position.clone().normalize() };
  const localSun = { value: new THREE.Vector3() };
  const inverseEarthRotation = new THREE.Quaternion();
  const parkedShip = { value: new THREE.Vector4(0, 0, 0, 0) };
  const waveVolume = { value: detailTexture(detailVolume('rolling')) };
  const vectors = count => ({ value: Array.from({ length: count }, () => new THREE.Vector3()) });
  const airs = [];
  const rockyMaps = [];

  function makeAir(key) {
    const body = bodies[key];
    const { scale, day, dusk, depth, horizon } = catalog[key].atmosphere;
    const strongest = Math.max(...day);
    const clearDepth = new THREE.Vector3(...day).multiplyScalar(depth / strongest);
    const uniforms = {
      airDepth: { value: clearDepth.clone() }, airHorizon: { value: new THREE.Vector3(...horizon) },
      airDusk: { value: new THREE.Vector3(...dusk) }, airScaleKm: { value: body.radius * (scale - 1) / 8 },
      radiusKm: { value: body.radius }, cameraHeightKm: { value: 0 }, cameraUp: { value: new THREE.Vector3(0, 1, 0) },
    };
    const air = { key, body, depth, uniforms, clearDepth, surfaceHorizon: new THREE.Vector3(...horizon), deckHorizon: new THREE.Vector3(...day) };
    airs.push(air);
    return air;
  }

  function makeTerrain(key, dayMap, sunward, groundMap, defines, extraUniforms) {
    const body = bodies[key];
    const terrain = terrains.get(body);
    const { ground, water, globe } = terrain;
    const air = catalog[key].atmosphere ? makeAir(key) : null;
    const surface = createSurfaceMesh(1 + terrain.minimumHeight / body.radius, 1 + terrain.maximumHeight / body.radius);
    groundMap.wrapS = groundMap.wrapT = THREE.RepeatWrapping;
    groundMap.anisotropy = Math.min(groundMap.anisotropy, 4);
    const uniforms = {
      radiusKm: { value: body.radius }, altitudeKm: { value: 0 }, parkedShip,
      surfaceFooting: { value: new THREE.Vector3() }, footingDirection: { value: new THREE.Vector3() },
      footingCube: { value: surface.footing }, terrainLod: { value: surface.lod },
      terrainBasis: { value: new THREE.Matrix3() }, grainOrigin: { value: new THREE.Vector3() },
      dayMap: { value: dayMap }, groundMap: { value: groundMap }, lightDirection: { value: sunward }, nightFill: { value: 0 },
      haze: { value: new THREE.Vector3(...(body.haze ?? [0, 0, 0])) },
      reliefMap: { value: reliefTexture(globe, false, body.radius) }, elevationOffset: { value: globe.elevationOffset },
      detailVolume: { value: detailTexture(ground.volume) }, detailHeightRange: { value: ground.volume.heightRange },
      layerOrigin: vectors(layerSpansKm.length), layerSlope: { value: ground.slopes }, layerRidge: { value: ground.ridge },
      ...air?.uniforms, ...extraUniforms,
    };
    if (water) {
      uniforms.waterMap = { value: waterTexture(water) };
      uniforms.shoreScaleKm = { value: 2 * Math.PI * body.radius / water.width };
    }
    if (catalog[key].waterTint) {
      uniforms.waterTint = { value: new THREE.Vector3(...catalog[key].waterTint) };
      uniforms.waveVolume = waveVolume;
      uniforms.waveOrigin = vectors(waveSpansKm.length);
    }
    const mesh = new THREE.Mesh(surface.geometry, new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      defines: {
        ...defines, ...(air && { AIR: 1 }), ...(ground.crested && { CRESTED: 1 }),
        ...(water && { OCEAN: 1 }), ...(catalog[key].waterTint && { WATER: 1 }),
      },
      uniforms, vertexShader: terrainVertex, fragmentShader: terrainFragment,
    }));
    mesh.userData.terrain = terrain;
    mesh.userData.surfaceMesh = surface;
    mesh.userData.air = air;
    return mesh;
  }

  function waterTexture({ pixels, width: mapWidth, height: mapHeight }) {
    const map = new THREE.DataTexture(pixels, mapWidth, mapHeight, THREE.RGFormat);
    map.wrapS = THREE.RepeatWrapping;
    map.magFilter = map.minFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    rockyMaps.push(map);
    return map;
  }

  function globalReliefPixels(grid, radiusKm) {
    const { width: reliefWidth, height: reliefHeight } = grid;
    const pixels = new Uint8Array(reliefWidth * reliefHeight * 4);
    const northStep = Math.PI * radiusKm * 1000 / reliefHeight;
    for (let y = 0; y < reliefHeight; y++) {
      const row = y * reliefWidth;
      const north = Math.min(y + 1, reliefHeight - 1) * reliefWidth;
      const south = Math.max(y - 1, 0) * reliefWidth;
      const eastStep = northStep * Math.sin(Math.PI * (y + .5) / reliefHeight);
      for (let x = 0; x < reliefWidth; x++) {
        const east = row + (x + 1) % reliefWidth;
        const west = row + (x + reliefWidth - 1) % reliefWidth;
        const i = row + x;
        pixels[4 * i] = grid.bytes[2 * i];
        pixels[4 * i + 1] = grid.bytes[2 * i + 1];
        pixels[4 * i + 2] = THREE.MathUtils.clamp(Math.round(127 * (grid.heights[east] - grid.heights[west]) / (2 * eastStep)) + 128, 0, 255);
        pixels[4 * i + 3] = THREE.MathUtils.clamp(Math.round(127 * (grid.heights[north + x] - grid.heights[south + x]) / (2 * northStep)) + 128, 0, 255);
      }
    }
    return pixels;
  }

  function localReliefPixels({ heights, width: detailSize }) {
    const pixels = new Uint16Array(heights.length * 4);
    const slopeScale = detailSize / (2 * detailSpanKm * 1000);
    for (let y = 0; y < detailSize; y++) {
      const row = y * detailSize;
      const north = ((y + 1) % detailSize) * detailSize;
      const south = ((y + detailSize - 1) % detailSize) * detailSize;
      for (let x = 0; x < detailSize; x++) {
        const east = (x + 1) % detailSize;
        const west = (x + detailSize - 1) % detailSize;
        const index = (row + x) * 4;
        const wholeSteps = Math.floor(heights[row + x] / 8) * 8;
        pixels[index] = THREE.DataUtils.toHalfFloat(wholeSteps);
        pixels[index + 3] = THREE.DataUtils.toHalfFloat(heights[row + x] - wholeSteps);
        pixels[index + 1] = THREE.DataUtils.toHalfFloat((heights[row + east] - heights[row + west]) * slopeScale);
        pixels[index + 2] = THREE.DataUtils.toHalfFloat((heights[north + x] - heights[south + x]) * slopeScale);
      }
    }
    return pixels;
  }

  function localReliefMipmaps(grid) {
    const levels = [];
    let { heights, width: size } = grid;
    while (true) {
      levels.push({ data: localReliefPixels({ heights, width: size }), width: size, height: size });
      if (size === 1) return levels;
      const reducedSize = size / 2;
      const reduced = new Float32Array(reducedSize * reducedSize);
      for (let y = 0; y < reducedSize; y++) {
        const row = y * 2 * size;
        for (let x = 0; x < reducedSize; x++) {
          const sample = row + x * 2;
          reduced[y * reducedSize + x] = (heights[sample] + heights[sample + 1]
            + heights[sample + size] + heights[sample + size + 1]) * .25;
        }
      }
      heights = reduced;
      size = reducedSize;
    }
  }

  function reliefTexture(grid, repeatY, radiusKm) {
    const { width, height } = grid;
    const levels = repeatY ? localReliefMipmaps(grid) : null;
    const map = levels
      ? new THREE.DataTexture(levels[0].data, width, height, THREE.RGBAFormat, THREE.HalfFloatType)
      : new THREE.DataTexture(globalReliefPixels(grid, radiusKm), width, height, THREE.RGBAFormat);
    map.wrapS = THREE.RepeatWrapping;
    map.magFilter = THREE.LinearFilter;
    if (levels) {
      map.wrapT = THREE.RepeatWrapping;
      map.mipmaps = levels;
      map.minFilter = THREE.LinearMipmapLinearFilter;
    } else {
      map.minFilter = THREE.LinearFilter;
    }
    map.needsUpdate = true;
    rockyMaps.push(map);
    return map;
  }

  function makeRockySurface(key, dayMap, sunward) {
    const body = bodies[key];
    const { detail } = terrains.get(body);
    return makeTerrain(key, dayMap, sunward, groundMaps[rockyKeys.indexOf(key)], {
      ROCKY: 1,
      ...(body.terrain.cloudDeck && { CLOUD_DECK: 1 }),
      ...(body.terrain.elevationAlpha && { LUNAR_ELEVATION: 1 }),
      ...(body.volcanicSurface && { VOLCANIC: 1 }),
      ...(body.terrain.ocean === 'magma' && { MAGMA: 1 }),
    }, {
      localRelief: { value: reliefTexture(detail, true) },
      reliefOrigin: { value: new THREE.Vector3() }, crossOrigin: { value: new THREE.Vector3() },
    });
  }

  const earth = makeTerrain('earth', earthDay, earthSun.value, groundMaps[rockyKeys.indexOf('proxima-b')], { EARTH: 1 }, {
    nightMap: { value: earthNight }, clouds: { value: clouds }, cloudShift, localSun,
    cloudRadiusRatio: { value: cloudRadiusRatio },
  });
  const cloudLayer = new THREE.Mesh(geometry, new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: {
      ...earth.userData.air.uniforms, clouds: { value: clouds }, cloudVolume: waveVolume, cloudShift,
      cloudHeightKm: { value: cloudHeightKm }, nearSide: { value: true }, lightDirection: earthSun,
    },
    vertexShader: skyVertex, fragmentShader: cloudFragment,
    transparent: true, depthWrite: false,
  }));
  cloudLayer.scale.setScalar(bodies.earth.radius * cloudRadiusRatio);
  cloudLayer.renderOrder = 1;
  scene.add(cloudLayer);

  const sunTime = { value: 0 };
  const coronaGeometry = new THREE.PlaneGeometry(2, 2);
  const suns = worldOrder.filter(key => catalog[key].absoluteMagnitude !== undefined).map(key => {
    const body = bodies[key];
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      uniforms: { time: sunTime, activity: { value: body.activity ?? 0 }, photosphereColor: { value: new THREE.Vector3(...body.photosphere) } },
      vertexShader: surfaceVertex, fragmentShader: sunFragment,
    }));
    const corona = new THREE.Mesh(coronaGeometry, new THREE.ShaderMaterial({
      uniforms: { coronaRadius: { value: 1 }, sunRadius: { value: body.radius }, glare: { value: 0 }, photosphereColor: { value: new THREE.Vector3(...body.photosphere) } },
      vertexShader: coronaVertex, fragmentShader: coronaFragment,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    corona.frustumCulled = false;
    corona.renderOrder = 1;
    scene.add(corona);
    return { key, body, mesh, corona };
  });
  const lensTargets = createLensTargets();
  const blackHoles = worldOrder.filter(key => catalog[key].blackHole)
    .map(key => {
      const galaxyNorth = key === 'sombrero-core' ? sombreroGalaxy.north : galacticNorth;
      const towardSun = new THREE.Vector3().subVectors(bodies.sun.position, bodies[key].position).projectOnPlane(galaxyNorth).normalize();
      const diskAxis = galaxyNorth.clone().multiplyScalar(Math.cos(BLACK_HOLE_DISK_TILT)).addScaledVector(towardSun, Math.sin(BLACK_HOLE_DISK_TILT));
      return { key, lens: createBlackHole(bodies[key], diskAxis, lensTargets) };
    });
  function makeSky(air, sunward) {
    const sky = new THREE.Mesh(geometry, new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { ...air.uniforms, lightDirection: { value: sunward }, nearSide: { value: false }, shellRadiusKm: { value: air.body.radius * atmosphereScales[air.key] }, groundDipKm: { value: Math.max(0, -terrains.get(air.body).minimumHeight) + 6e-4 * air.body.radius } },
      vertexShader: skyVertex, fragmentShader: skyFragment,
      side: THREE.BackSide, transparent: true, depthWrite: false, premultipliedAlpha: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    air.sunward = sunward;
    return sky;
  }

  function makeAtmosphere(key, sunward) {
    const glow = catalog[key].atmosphere;
    return new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      uniforms: {
        lightDirection: { value: sunward }, glowStrength: { value: glow.strength },
        dayGlow: { value: new THREE.Vector3(...glow.day) }, duskGlow: { value: new THREE.Vector3(...glow.dusk) },
      },
      vertexShader: surfaceVertex, fragmentShader: atmosphereFragment,
      side: THREE.BackSide, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
  }
  const atmosphere = makeSky(earth.userData.air, earthSun.value);
  const hazeShells = [];
  function addHazeShell(key, mesh, sunward) {
    if (!catalog[key].atmosphere) return;
    const shell = mesh.userData.air ? makeSky(mesh.userData.air, sunward) : makeAtmosphere(key, sunward);
    shell.scale.copy(mesh.scale).multiplyScalar(atmosphereScales[key]);
    scene.add(shell);
    hazeShells.push({ shell, mesh });
  }
  const planets = {
    earth,
    ...Object.fromEntries(suns.map(({ key, mesh }) => [key, mesh])),
    ...Object.fromEntries(blackHoles.map(({ key, lens }) => [key, lens.group])),
  };
  for (const [key, object] of Object.entries(planets)) {
    object.scale.setScalar(bodies[key].radius);
    scene.add(object);
  }
  atmosphere.scale.setScalar(bodies.earth.radius * atmosphereScales.earth);
  scene.add(atmosphere);

  const up = new THREE.Vector3(0, 1, 0);
  const ringFields = [];
  const worlds = texturedPlanetKeys.map((key, index) => {
    const body = bodies[key];
    const polarRatio = (body.polarRadius ?? body.radius) / body.radius;
    const ringRadii = { value: new THREE.Vector2(body.rings?.inner ?? 0, body.rings?.outer ?? 0).divideScalar(body.radius) };
    const sunward = new THREE.Vector3().subVectors(lightSource(body).position, body.position).normalize();
    const tilt = surfaceOrientation(key, bodies);
    const mesh = terrains.has(body) ? makeRockySurface(key, planetMaps[index], sunward) : new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      defines: {
        LANDABLE: 1,
        ...(body.rings && { RINGED: 1 }),
      },
      uniforms: {
        groundFocus: { value: 1 }, surfaceFrame: { value: new THREE.Matrix3() }, dayMap: { value: planetMaps[index] },
        lightDirection: { value: sunward }, localSun: { value: new THREE.Vector3() },
        haze: { value: new THREE.Vector3(...(body.haze ?? [0, 0, 0])) }, polarRatio: { value: polarRatio },
        ringMap: { value: ringMap }, ringRadii,
      },
      vertexShader: surfaceVertex, fragmentShader: planetFragment,
    }));
    mesh.scale.set(body.radius, body.radius * polarRatio, body.radius);
    planets[key] = mesh;
    scene.add(mesh);
    addHazeShell(key, mesh, sunward);
    let ring = null;
    if (body.rings) {
      const ringGeometry = new THREE.RingGeometry(ringRadii.value.x, ringRadii.value.y, 256, 1).rotateX(-Math.PI / 2);
      ring = new THREE.Mesh(ringGeometry, new THREE.ShaderMaterial({
        uniforms: {
          ringMap: { value: ringMap }, ringRadii, polarRatio: { value: polarRatio },
          localSun: { value: sunward.clone().applyQuaternion(tilt.clone().invert()) },
          localViewer: { value: new THREE.Vector3() },
        },
        vertexShader: ringVertex, fragmentShader: ringFragment,
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
      }));
      ring.scale.setScalar(body.radius);
      ring.quaternion.copy(tilt);
      scene.add(ring);
      ringFields.push(createRingField(body, ringMap, polarRatio, tilt, sunward));
      scene.add(ringFields.at(-1).field);
    }
    return { body, mesh, ring, tilt, sunward };
  });

  const lockedWorlds = lockedKeys.map((key, index) => {
    const body = bodies[key];
    const sunward = new THREE.Vector3().subVectors(lightSource(body).position, body.position).normalize();
    let mesh;
    if (terrains.has(body)) {
      mesh = makeRockySurface(key, lockedMaps[index], sunward);
    } else {
      mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
        defines: { LANDABLE: 1 },
        uniforms: {
          groundFocus: { value: 1 }, surfaceFrame: { value: new THREE.Matrix3() }, dayMap: { value: lockedMaps[index] },
          lightDirection: { value: sunward }, localSun: { value: new THREE.Vector3() },
          haze: { value: new THREE.Vector3(...(body.haze ?? [0, 0, 0])) }, polarRatio: { value: 1 },
        },
        vertexShader: surfaceVertex, fragmentShader: planetFragment,
      }));
    }
    mesh.material.uniforms.lightDirection.value.copy(sunward);
    mesh.quaternion.copy(surfaceOrientation(key, bodies));
    mesh.scale.setScalar(body.radius);
    planets[key] = mesh;
    scene.add(mesh);
    addHazeShell(key, mesh, sunward);
    return { body, mesh };
  });

  const cometEffects = createCometEffects(planets.halley, bodies);
  scene.add(cometEffects.group, cometEffects.dustField);

  const beaconKeys = Object.keys(planets);
  const beaconPositions = new Float32Array(beaconKeys.length * 3);
  const beaconSizes = new Float32Array(beaconKeys.length);
  const beaconStrengths = new Float32Array(beaconKeys.length);
  const beaconGeometry = new THREE.BufferGeometry();
  beaconGeometry.setAttribute('position', new THREE.BufferAttribute(beaconPositions, 3).setUsage(THREE.DynamicDrawUsage));
  beaconGeometry.setAttribute('color', new THREE.Float32BufferAttribute(beaconKeys.flatMap(key => catalog[key].beacon ?? [1, 1, 1]), 3));
  beaconGeometry.setAttribute('diameter', new THREE.BufferAttribute(beaconSizes, 1).setUsage(THREE.DynamicDrawUsage));
  beaconGeometry.setAttribute('strength', new THREE.BufferAttribute(beaconStrengths, 1).setUsage(THREE.DynamicDrawUsage));
  const beacons = new THREE.Points(beaconGeometry, new THREE.ShaderMaterial({
    uniforms: { pixelRatio: { value: 1 } },
    vertexColors: true, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform float pixelRatio;
      attribute float diameter;
      attribute float strength;
      varying vec3 tint;
      varying float brightness;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main() {
        tint = color;
        brightness = strength;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = diameter * pixelRatio;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: `
      varying vec3 tint;
      varying float brightness;
      #include <common>
      #include <logdepthbuf_pars_fragment>
      void main() {
        #include <logdepthbuf_fragment>
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float radius2 = dot(p, p);
        float light = exp(-5.0 * radius2) * (1.0 - smoothstep(0.6, 1.0, radius2));
        gl_FragColor = vec4(tint, light * brightness);
        #include <colorspace_fragment>
      }
    `,
  }));
  beacons.frustumCulled = false;
  beacons.renderOrder = 2;
  scene.add(beacons);

  reportLoad(.75, 'Building the Pathfinder');
  await yieldToBrowser();
  const ship = createShip(renderer);
  const shipRig = new THREE.Group();
  shipRig.add(ship.model);
  shipScene.add(shipRig);
  const keyLight = new THREE.DirectionalLight(0xffeed9, 3.0);
  keyLight.position.set(-5, 6, 4);
  shipScene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0x63baff, 1.8);
  fillLight.position.set(6, 1, -3);
  shipScene.add(fillLight);
  const chaseEye = new THREE.Vector3(0, 2.05, 6.6);
  const chaseAim = new THREE.Vector3(0, .30, -.15);
  const seat = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const orbitAngles = new THREE.Euler(0, 0, 0, 'YXZ');
  const orbitTurn = new THREE.Quaternion();
  const aftTurn = new THREE.Quaternion().setFromEuler(new THREE.Euler(-.12, Math.PI, 0, 'YXZ'));
  let seatTravel = 0;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  let width, height, mobile;
  let lastFovBoost = 0;
  let stationFraming = 0;

  function updateWorldProjection() {
    const baseFov = mobile ? 85 : 54;
    let fov = baseFov + lastFovBoost;
    if (stationFraming) {
      const horizontalHalfAngle = THREE.MathUtils.degToRad(34);
      const stationFov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(horizontalHalfAngle) / camera.aspect));
      fov += Math.max(0, stationFov - baseFov) * stationFraming;
    }
    for (const view of worldCameras) {
      view.fov = fov;
      view.setViewOffset(width, height, 0, height * (mobile ? .09 : .05), width, height);
    }
  }

  function resize() {
    ({ clientWidth: width, clientHeight: height } = viewport);
    mobile = width <= 640;
    renderer.setSize(width, height, false);
    const pixelRatio = renderer.getPixelRatio();
    stars.material.uniforms.pixelRatio.value = beacons.material.uniforms.pixelRatio.value = warpStars.material.uniforms.pixelRatio.value = pixelRatio;
    galaxy.pixelRatio.value = pixelRatio;
    galaxy.resize(canvas.width, canvas.height);
    lensTargets.screen.setSize(Math.max(1, canvas.width), Math.max(1, canvas.height));
    warpStars.material.uniforms.resolution.value.set(Math.max(1, width * pixelRatio), Math.max(1, height * pixelRatio));
    stars.material.uniforms.resolution.value.copy(warpStars.material.uniforms.resolution.value);
    ship.model.scale.setScalar(mobile ? .47 : .57);
    camera.aspect = skyCamera.aspect = shipCamera.aspect = galaxy.camera.aspect = width / height;
    updateWorldProjection();
    shipCamera.setViewOffset(width, height, 0, -height * (mobile ? .12 : .193), width, height);
  }
  const detailTextures = new Set([waveVolume.value, ...Array.from(terrains.values(), terrain => detailTexture(terrain.ground.volume))]);
  viewport.append(renderer.domElement);
  new ResizeObserver(resize).observe(viewport);
  resize();
  galaxy.bake();
  const uploads = [earthDay, earthNight, clouds, ringMap, ...planetMaps, ...lockedMaps, ...groundMaps, ...rockyMaps, ...detailTextures, ...ship.textures, ...galaxy.textures];
  for (let i = 0; i < uploads.length; i++) {
    reportLoad(.77 + .15 * i / uploads.length, 'Uploading textures');
    await yieldToBrowser();
    renderer.initTexture(uploads[i]);
  }
  reportLoad(.92, 'Compiling shaders');
  await yieldToBrowser();
  const offscreenTargets = [...galaxy.targets, lensTargets.screen, lensTargets.background];
  for (const target of offscreenTargets) renderer.setRenderTarget(target);
  const offscreenCompiles = [sky, galaxy.volumeScene, galaxy.scene, galaxy.compositeScene]
    .map(content => renderer.compileAsync(content, galaxy.camera));
  renderer.setRenderTarget(null);
  const compiles = [
    ...offscreenCompiles,
    renderer.compileAsync(sky, skyCamera),
    renderer.compileAsync(galaxy.compositeScene, galaxy.camera),
    ...blackHoles.map(({ lens }) => renderer.compileAsync(lens.lensScene, camera)),
    renderer.compileAsync(scene, camera),
    renderer.compileAsync(shipScene, shipCamera),
  ];
  let compiled = 0;
  await Promise.all(compiles.map(async (compile) => {
    await compile;
    compiled++;
    reportLoad(.92 + .07 * compiled / compiles.length, 'Compiling shaders');
  }));
  galaxy.draw();
  for (const { lens } of blackHoles) {
    renderer.setRenderTarget(lensTargets.screen);
    renderer.render(sky, skyCamera);
    galaxy.draw();
    renderer.setRenderTarget(null);
    renderer.render(lens.lensScene, camera);
  }
  renderer.clear();

  const sampleFrame = createResolutionGovernor(maxPixelRatio, minPixelRatio);
  function adjustResolution(dt) {
    const pixelRatio = sampleFrame(dt);
    if (pixelRatio === null) return;
    renderer.setPixelRatio(pixelRatio);
    resize();
  }

  const surfaces = [earth, ...worlds.map(world => world.mesh), ...lockedWorlds.map(world => world.mesh)];
  const planetKeys = Object.keys(planets);
  const projected = new THREE.Vector3();
  const facing = new THREE.Vector3();
  const crossDirection = new THREE.Vector3();
  const frameRotation = new THREE.Quaternion();
  const frameMatrix = new THREE.Matrix4();
  const viewProjection = new THREE.Matrix4();
  const viewFrustum = new THREE.Frustum();
  const viewPlanes = Array.from({ length: 4 }, () => new THREE.Vector4());
  const planeNormal = new THREE.Vector3();
  const observer = new THREE.Vector3();
  const spin = new THREE.Quaternion();
  const inverseRotation = new THREE.Quaternion();
  const toSun = new THREE.Vector3();
  const toObserver = new THREE.Vector3();
  const warpFieldTravel = new THREE.Vector3();
  let stationLoading;
  let updateStation;

  function loadStation() {
    stationLoading ??= import('./station.js').then(async (station) => {
      updateStation = await station.loadStation(renderer, scene, camera);
    }).catch((error) => {
      stationLoading = null;
      throw error;
    });
    return stationLoading;
  }

  let earthSurfaceSeconds = 0;
  let waveSeconds = 0;
  let lastDrawSeconds = 0;

  function apparentMagnitude(body, offset, distance) {
    if (body.absoluteMagnitude !== undefined) return body.absoluteMagnitude + 5 * Math.log10(distance / PARSEC) - 5;
    const star = lightSource(body);
    if (!star) return Infinity;
    toSun.subVectors(star.position, body.position);
    toObserver.copy(offset).negate();
    const phase = toSun.angleTo(toObserver);
    const phaseLight = (Math.sin(phase) + (Math.PI - phase) * Math.cos(phase)) / Math.PI;
    const starLight = 10 ** (-.4 * (star.absoluteMagnitude - bodies.sun.absoluteMagnitude));
    const flux = body.albedo * (body.radius / distance) ** 2 * phaseLight * (ASTRONOMICAL_UNIT / toSun.length()) ** 2 * starLight;
    return -26.74 - 2.5 * Math.log10(Math.max(flux, 1e-30));
  }

  function updateWorlds(seconds) {
    for (const { body, mesh, ring, tilt, sunward } of worlds) {
      if (mesh.userData.terrain) {
        mesh.quaternion.copy(mesh.userData.terrain.rotation);
      } else {
        spin.setFromAxisAngle(up, seconds * Math.PI * 2 / body.rotationPeriod);
        mesh.quaternion.copy(tilt).multiply(spin);
        inverseRotation.copy(mesh.quaternion).invert();
        mesh.material.uniforms.localSun.value.copy(sunward).applyQuaternion(inverseRotation);
      }
      if (!ring) continue;
      ring.position.copy(mesh.position);
      inverseRotation.copy(tilt).invert();
      ring.material.uniforms.localViewer.value.copy(mesh.position).negate().applyQuaternion(inverseRotation).divideScalar(body.radius);
    }
  }

  const streamedWorlds = !streamsDetailMaps ? [] : worldOrder.filter(key => catalog[key].detailMap).map((key) => {
    const { dayMap } = planets[key].material.uniforms;
    return { key, dayMap, compactMap: dayMap.value, detailDiscPixels: dayMap.value.image.width / (2 * Math.PI), detail: null };
  });
  const uploadRegion = new THREE.Box2();
  const uploadCorner = new THREE.Vector2();
  let expectedWorld = null;

  function expectWorld(key) {
    expectedWorld = key;
  }

  let filledNight = null;
  let fadingNight = null;

  function fillNight(key) {
    const next = key ? planets[key].material.uniforms.nightFill : null;
    if (next === filledNight) return;
    if (fadingNight && fadingNight !== next) fadingNight.value = 0;
    fadingNight = filledNight;
    filledNight = next;
  }

  function fadeNightFill(dt) {
    const change = NIGHT_FILL * dt / NIGHT_FILL_SECONDS;
    if (filledNight && filledNight.value < NIGHT_FILL) filledNight.value = Math.min(NIGHT_FILL, filledNight.value + change);
    if (!fadingNight) return;
    fadingNight.value = Math.max(0, fadingNight.value - change);
    if (!fadingNight.value) fadingNight = null;
  }

  async function streamDetailMap(world) {
    const detail = { map: null, pixels: null, uploadedRows: 0 };
    world.detail = detail;
    try {
      const map = await loadMap(catalog[world.key].detailMap);
      if (world.detail !== detail) {
        map.image.close();
        return;
      }
      map.wrapS = THREE.RepeatWrapping;
      map.source.dataReady = false;
      renderer.initTexture(map);
      detail.pixels = new THREE.Texture(map.image);
      detail.map = map;
    } catch (error) {
      console.error(error);
    }
  }

  function uploadDetailRows({ dayMap, detail }) {
    const { map, pixels, uploadedRows } = detail;
    const { width: mapWidth, height: mapHeight } = map.image;
    const nextRow = Math.min(mapHeight, uploadedRows + DETAIL_ROWS_PER_FRAME);
    uploadRegion.min.set(0, uploadedRows);
    uploadRegion.max.set(mapWidth, nextRow);
    uploadCorner.set(0, uploadedRows);
    map.generateMipmaps = nextRow === mapHeight;
    renderer.copyTextureToTexture(pixels, map, uploadRegion, uploadCorner);
    detail.uploadedRows = nextRow;
    if (nextRow < mapHeight) return;
    map.source.dataReady = true;
    dayMap.value = map;
  }

  function releaseDetailMap(world) {
    const { map } = world.detail;
    world.dayMap.value = world.compactMap;
    world.detail = null;
    if (!map) return;
    map.dispose();
    map.image.close();
  }

  function updateDetailMaps() {
    const pixelsPerRadian = canvas.height / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    let uploading = null;
    for (const world of streamedWorlds) {
      const discPixels = 2 * bodies[world.key].radius / planets[world.key].position.length() * pixelsPerRadian;
      if (world.key === expectedWorld || discPixels > world.detailDiscPixels) {
        if (!world.detail) streamDetailMap(world);
      } else if (world.detail && discPixels < world.detailDiscPixels / 2) {
        releaseDetailMap(world);
      }
      if (world.detail?.map && world.detail.uploadedRows < world.detail.map.image.height) uploading ??= world;
    }
    if (uploading) uploadDetailRows(uploading);
  }

  function restartDetailUploads() {
    for (const { detail } of streamedWorlds) {
      if (!detail?.map || detail.map.source.dataReady) continue;
      renderer.initTexture(detail.map);
      detail.uploadedRows = 0;
    }
  }

  const contextNotice = document.createElement('p');
  contextNotice.className = 'context-notice panel';
  contextNotice.setAttribute('role', 'status');
  viewport.append(contextNotice);
  canvas.addEventListener('webglcontextlost', () => {
    contextNotice.textContent = 'The graphics driver stopped the 3D view. It should return in a moment. If it does not, reload the page.';
  });
  canvas.addEventListener('webglcontextrestored', () => {
    renderer.setClearColor(SPACE_COLOR);
    galaxy.bake();
    restartDetailUploads();
    contextNotice.textContent = '';
  });

  function updateBeacons() {
    const pixelsPerRadian = height / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    for (let i = 0; i < beaconKeys.length; i++) {
      const body = bodies[beaconKeys[i]];
      const offset = planets[beaconKeys[i]].position;
      const distance = offset.length();
      const discPixels = body.radius / distance * pixelsPerRadian;
      const magnitude = apparentMagnitude(body, offset, distance);
      const fade = 1 - THREE.MathUtils.smoothstep(discPixels, 1.5, 3.5);
      beaconSizes[i] = THREE.MathUtils.clamp(2.2 + (6 - magnitude) * .55, 2.2, 12);
      beaconStrengths[i] = Number.isFinite(magnitude) ? THREE.MathUtils.clamp((8.5 - magnitude) / 7, .3, 1) * fade : 0;
      const nearSide = 1 - 1.02 * body.radius / distance;
      beaconPositions[i * 3] = offset.x * nearSide;
      beaconPositions[i * 3 + 1] = offset.y * nearSide;
      beaconPositions[i * 3 + 2] = offset.z * nearSide;
    }
    for (const { mesh, ring, body } of worlds) {
      mesh.visible = body.radius / mesh.position.length() * pixelsPerRadian > .25;
      if (ring) ring.visible = mesh.visible;
    }
    for (const { mesh, body } of lockedWorlds) {
      mesh.visible = body.radius / mesh.position.length() * pixelsPerRadian > .25;
    }
    for (const { shell, mesh } of hazeShells) {
      shell.visible = mesh.visible;
      shell.position.copy(mesh.position);
    }
    for (const name of ['position', 'diameter', 'strength']) beaconGeometry.getAttribute(name).needsUpdate = true;
    for (const { body, mesh, corona } of suns) {
      const sunDistance = mesh.position.length();
      const sunPixels = body.radius / sunDistance * pixelsPerRadian;
      mesh.visible = sunPixels > .25;
      corona.visible = sunDistance < MAX_CORONA_DISTANCE_KM;
      corona.position.copy(mesh.position);
      corona.material.uniforms.coronaRadius.value = Math.max(body.radius * 5, sunDistance * .14);
      corona.material.uniforms.glare.value = 1 - THREE.MathUtils.smoothstep(sunPixels, 12, 140);
    }
  }

  function anchor(origin, direction, tilesAcrossRadius, drift = 0) {
    origin.set(
      (direction.x * tilesAcrossRadius + drift) % 1,
      (direction.y * tilesAcrossRadius + drift * .8) % 1,
      (direction.z * tilesAcrossRadius + drift * 1.1) % 1);
  }

  function anchorTiles(uniforms, radius) {
    const direction = uniforms.footingDirection.value;
    for (let layer = 0; layer < layerSpansKm.length; layer++) {
      anchor(uniforms.layerOrigin.value[layer], direction, radius / layerSpansKm[layer]);
    }
    if (uniforms.waveOrigin) {
      for (let wave = 0; wave < waveSpansKm.length; wave++) {
        anchor(uniforms.waveOrigin.value[wave], direction, radius / waveSpansKm[wave], waveSeconds * waveDriftKmPerSecond[wave] / waveSpansKm[wave]);
      }
    }
    if (uniforms.reliefOrigin) {
      anchor(uniforms.reliefOrigin.value, direction, radius / detailSpanKm);
      anchor(uniforms.crossOrigin.value, crossDirection.set(
        crossRotation[0][0] * direction.x + crossRotation[0][1] * direction.y + crossRotation[0][2] * direction.z,
        crossRotation[1][0] * direction.x + crossRotation[1][1] * direction.y + crossRotation[1][2] * direction.z,
        crossRotation[2][0] * direction.x + crossRotation[2][1] * direction.y + crossRotation[2][2] * direction.z), radius / crossSpanKm);
    }
    const grain = uniforms.grainOrigin.value;
    grain.set(
      direction.x * radius * groundTilesPerKm % 32,
      direction.y * radius * groundTilesPerKm % 32,
      direction.z * radius * groundTilesPerKm % 32);
  }

  function draw(position, orientation, showShip, response, seconds, dt = 0, contactBody = null, stationPosition = null, lookBack = false, dockedView = null, walk = null, hideShip = false) {
    observer.copy(position);
    const worldShip = walk || lookBack || dockedView || (showShip && stationPosition && position.distanceToSquared(stationPosition) < .2 ** 2);
    if (walk) {
      observer.copy(walk.position);
      shipRig.position.subVectors(walk.parkedPosition, observer);
      parkedShip.value.copy(shipRig.position);
      camera.quaternion.copy(orientation);
    } else if (dockedView) {
      const { elevation, blend } = dockedView;
      const yaw = dockedView.yaw * blend;
      const horizontal = THREE.MathUtils.lerp(.015, .014 * Math.cos(elevation), blend);
      const height = THREE.MathUtils.lerp(.0045, .014 * Math.sin(elevation), blend);
      seat.set(horizontal * Math.sin(yaw), height, horizontal * Math.cos(yaw)).applyQuaternion(orientation);
      observer.add(seat);
      orbitAngles.set(-elevation * blend, yaw, 0);
      camera.quaternion.copy(orientation).multiply(orbitTurn.setFromEuler(orbitAngles));
    } else {
      if (worldShip) observer.add(seat.set(0, lookBack ? .0058 : .0045, lookBack ? -.014 : .015).applyQuaternion(orientation));
      camera.quaternion.copy(orientation);
      if (lookBack) camera.quaternion.multiply(aftTurn);
    }
    parkedShip.value.w = walk ? 1 : 0;
    skyCamera.quaternion.copy(camera.quaternion);
    adjustResolution(dt);
    const warpIntensity = response.warp ?? 0;
    const motionScale = reducedMotion.matches ? .3 : 1;
    const effectiveWarp = warpIntensity * motionScale;
    const fovBoost = reducedMotion.matches ? 0 : Math.min(1, warpIntensity) * (mobile ? 8 : 11);
    const framing = mobile && stationPosition ? 1 - THREE.MathUtils.smoothstep(position.distanceTo(stationPosition), .15, .45) : 0;
    if (Math.abs(fovBoost - lastFovBoost) > 1e-4 || Math.abs(framing - stationFraming) > 1e-4) {
      lastFovBoost = fovBoost;
      stationFraming = framing;
      updateWorldProjection();
    }
    const guidedWarp = effectiveWarp * (response.guided ?? 0);
    const morphWarp = Math.min(1, guidedWarp);
    const warpDirection = stars.material.uniforms.warpDirection.value;
    if (response.warpDirection?.lengthSq() > 1e-12) warpDirection.copy(response.warpDirection).normalize();
    const fieldSpeed = (60 + 950 * warpIntensity * warpIntensity) * motionScale;
    if (warpIntensity > .001 && dt > 0) {
      warpFieldTravel.addScaledVector(warpDirection, fieldSpeed * dt);
      warpFieldTravel.set(
        THREE.MathUtils.euclideanModulo(warpFieldTravel.x, WARP_FIELD_SIZE),
        THREE.MathUtils.euclideanModulo(warpFieldTravel.y, WARP_FIELD_SIZE),
        THREE.MathUtils.euclideanModulo(warpFieldTravel.z, WARP_FIELD_SIZE));
    }
    stars.material.uniforms.stretch.value = .35 * morphWarp ** 1.5;
    warpStars.visible = guidedWarp > .001;
    warpStars.material.uniforms.fieldTravel.value.copy(warpFieldTravel);
    warpStars.material.uniforms.trailDirection.value.copy(warpDirection);
    warpStars.material.uniforms.trailLength.value = fieldSpeed * WARP_TRAIL_SECONDS;
    warpStars.material.uniforms.warpIntensity.value = guidedWarp;
    let nearestSize = 0;
    for (const key of planetKeys) {
      planets[key].position.subVectors(bodies[key].position, observer);
      nearestSize = Math.max(nearestSize, bodies[key].radius / planets[key].position.length());
    }
    let daylightGlare = 0;
    for (const { key, body, depth, uniforms, clearDepth, surfaceHorizon, deckHorizon, sunward } of airs) {
      const offset = planets[key].position;
      const distance = offset.length();
      const height = distance - body.radius;
      uniforms.cameraHeightKm.value = height;
      const upward = uniforms.cameraUp.value.copy(offset).multiplyScalar(-1 / distance);
      if (body.terrain?.cloudDeck) {
        const beneath = 1 - THREE.MathUtils.smoothstep(height, 35, 70);
        uniforms.airDepth.value.copy(clearDepth).multiplyScalar(THREE.MathUtils.lerp(.12, 1, beneath));
        uniforms.airHorizon.value.lerpVectors(deckHorizon, surfaceHorizon, beneath);
      }
      const overhead = Math.min(1, 8 * depth * Math.exp(-Math.max(height, 0) / uniforms.airScaleKm.value));
      daylightGlare = Math.max(daylightGlare, 2.2 * overhead * THREE.MathUtils.smoothstep(upward.dot(sunward), -.16, .1));
    }
    galaxy.update(observer, camera.quaternion, dt);
    stars.visible = daylightGlare < 2.2 && galaxy.skyFade > 0;
    stars.material.uniforms.fade.value = galaxy.skyFade;
    stars.material.uniforms.glare.value = Math.max(daylightGlare,
      THREE.MathUtils.smoothstep(nearestSize, .02, .45), .85 * morphWarp);
    const elapsed = seconds - lastDrawSeconds;
    waveSeconds += Math.max(0, elapsed);
    if (contactBody !== bodies.earth) earthSurfaceSeconds += Math.max(0, elapsed);
    lastDrawSeconds = seconds;
    earth.quaternion.copy(earthTerrain.rotation);
    updateWorlds(seconds);
    fadeNightFill(dt);
    sunTime.value = seconds % 3600;
    const radiansPerPixel = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / (height * renderer.getPixelRatio());
    for (const { lens } of blackHoles) lens.update(seconds, camera, radiansPerPixel);
    updateBeacons();
    updateDetailMaps();
    viewProjection.makeRotationFromQuaternion(camera.quaternion).transpose().premultiply(camera.projectionMatrix);
    viewFrustum.setFromProjectionMatrix(viewProjection);
    for (const surface of surfaces) {
      if (!surface.visible) continue;
      const { uniforms } = surface.material;
      const { terrain, surfaceMesh } = surface.userData;
      const radius = surface.scale.x;
      const altitude = surface.position.length() - radius;
      frameRotation.copy(surface.quaternion).invert();
      facing.copy(surface.position).negate();
      if (surfaceMesh) {
        const height = altitude < 150 ? terrain.heightAt(facing) : 0;
        const groundAltitude = altitude - height;
        uniforms.altitudeKm.value = groundAltitude;
        uniforms.terrainBasis.value.setFromMatrix4(frameMatrix.makeRotationFromQuaternion(surface.quaternion));
        uniforms.surfaceFooting.value.copy(surface.position).setLength(altitude);
        facing.applyQuaternion(frameRotation);
        facing.normalize();
        uniforms.footingDirection.value.copy(facing);
        anchorTiles(uniforms, radius);
        for (let index = 0; index < viewPlanes.length; index++) {
          const { normal, constant } = viewFrustum.planes[index];
          planeNormal.copy(normal).applyQuaternion(frameRotation);
          viewPlanes[index].set(planeNormal.x, planeNormal.y, planeNormal.z, (normal.dot(surface.position) + constant) / radius);
        }
        surfaceMesh.update(facing, groundAltitude, radius, viewPlanes);
        continue;
      }
      uniforms.groundFocus.value = .04 + .96 * THREE.MathUtils.smoothstep(altitude / radius, 0, .02);
      facing.normalize().applyQuaternion(frameRotation);
      frameRotation.setFromUnitVectors(up, facing);
      uniforms.surfaceFrame.value.setFromMatrix4(frameMatrix.makeRotationFromQuaternion(frameRotation));
    }
    inverseEarthRotation.copy(earth.quaternion).invert();
    localSun.value.copy(earthSun.value).applyQuaternion(inverseEarthRotation);
    cloudShift.value = earthSurfaceSeconds / 140000;
    cloudLayer.position.copy(earth.position);
    const aboveClouds = earth.position.length() > bodies.earth.radius + cloudHeightKm;
    cloudLayer.material.uniforms.nearSide.value = aboveClouds;
    cloudLayer.material.side = aboveClouds ? THREE.FrontSide : THREE.BackSide;
    cloudLayer.quaternion.copy(earth.quaternion);
    atmosphere.position.copy(earth.position);
    updateStation?.(observer, stationPosition);
    for (const ringField of ringFields) ringField.update(observer);
    cometEffects.update(seconds, dt, camera, height / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), renderer.getPixelRatio());
    for (const { lens } of blackHoles) lens.renderBackground(renderer, galaxy);
    renderer.setClearColor(SPACE_COLOR);
    renderer.clear();
    const lensing = blackHoles.find(({ lens }) => lens.active)?.lens;
    if (lensing) {
      renderer.setRenderTarget(lensTargets.screen);
      renderer.clear();
    }
    renderer.render(sky, skyCamera);
    if (galaxy.visible) galaxy.draw();
    if (lensing) {
      renderer.setRenderTarget(null);
      lensing.render(renderer, camera);
    }
    renderer.render(scene, camera);
    if (hideShip) return;
    seatTravel = THREE.MathUtils.clamp(seatTravel + (showShip ? -1 : 1) * (reducedMotion.matches ? 1 : dt / 1.1), 0, 1);
    const blend = THREE.MathUtils.smoothstep(seatTravel, 0, 1);
    ship.update(response, seconds);
    if (worldShip) {
      if (!walk) shipRig.position.subVectors(position, observer);
      shipRig.quaternion.copy(walk ? walk.shipOrientation : orientation);
      shipRig.scale.setScalar(shipModelKmPerUnit);
      ship.model.scale.setScalar(1);
      renderer.render(shipScene, camera);
      return;
    }
    shipRig.position.set(0, 0, 0);
    shipRig.quaternion.identity();
    shipRig.scale.setScalar(1);
    ship.model.scale.setScalar(mobile ? .47 : .57);
    shipRig.updateMatrixWorld(true);
    ship.model.localToWorld(seat.set(0, .45, -.22));
    shipCamera.position.lerpVectors(chaseEye, seat, blend);
    shipCamera.position.y += .45 * Math.sin(Math.PI * blend);
    ship.model.localToWorld(aim.set(0, .46, -3));
    shipCamera.lookAt(aim.lerp(chaseAim, 1 - blend));
    shipCamera.setViewOffset(width, height, 0, -height * (mobile ? .12 : .193) * (1 - blend), width, height);
    renderer.clearDepth();
    renderer.render(shipScene, shipCamera);
  }

  const bearing = {};
  function pointMarker(position, showBlocker = false) {
    projected.subVectors(position, observer);
    bearing.blocker = showBlocker
      ? firstContact(observer, facing.copy(projected).normalize(), projected.length(), null, true, terrains)?.body
      : null;
    projected.applyMatrix4(camera.matrixWorldInverse);
    return screenBearing(projected, camera.projectionMatrix, width, height, bearing);
  }

  function dockingAim(position, orientation, point, result) {
    projected.set(0, 0, 1).applyQuaternion(orientation);
    const range = Math.max(0, facing.subVectors(point, position).dot(projected));
    projected.multiplyScalar(range).add(position).sub(observer).applyMatrix4(camera.matrixWorldInverse)
      .applyMatrix4(camera.projectionMatrix);
    result.x = (projected.x + 1) * width / 2;
    result.y = (1 - projected.y) * height / 2;
  }

  function marker(key, surfaceDirection) {
    const body = bodies[key];
    const offset = planets[key].position;
    projected.copy(offset);
    if (surfaceDirection) {
      const elevation = terrains.get(body)?.heightAt(surfaceDirection) ?? 0;
      projected.addScaledVector(surfaceDirection, body.radius + elevation);
      bearing.blocker = projected.dot(surfaceDirection) > 0 ? body : null;
    } else {
      const blocker = firstContact(observer, facing.copy(offset).normalize(), offset.length() - body.radius, body, true, terrains);
      bearing.blocker = blocker?.body;
    }
    projected.applyMatrix4(camera.matrixWorldInverse);
    return screenBearing(projected, camera.projectionMatrix, width, height, bearing);
  }
  function viewingRadius(key) {
    const halfHeight = Math.tan(THREE.MathUtils.degToRad((camera.fov - lastFovBoost) / 2));
    const halfAngle = Math.atan(.76 * halfHeight * Math.min(1, camera.aspect));
    const body = bodies[key];
    return (body.rings?.outer ?? body.accretionDisk?.outer ?? (key === 'halley' ? 11.5 : body.radius)) / Math.sin(halfAngle);
  }
  return { draw, loadStation, expectWorld, fillNight, marker, pointMarker, dockingAim, viewingRadius };
}

export function screenBearing(cameraPoint, projection, width, height, bearing = {}) {
  bearing.behind = cameraPoint.z >= 0;
  let dx = cameraPoint.x;
  let dy = -cameraPoint.y;
  if (bearing.behind) {
    if (Math.hypot(dx, dy) <= Math.abs(cameraPoint.z) * 1e-8) dx = 1;
  } else {
    cameraPoint.applyMatrix4(projection);
    dx = cameraPoint.x * width / 2;
    dy = -cameraPoint.y * height / 2;
  }
  const marginX = width <= 640 ? 48 : 67;
  const scale = Math.max(Math.abs(dx) / (width / 2 - marginX), Math.abs(dy) / (height / 2 - 76));
  bearing.atEdge = bearing.behind || scale > 1;
  if (bearing.atEdge) {
    bearing.x = width / 2 + dx / scale;
    bearing.y = height / 2 + dy / scale;
    bearing.angle = Math.atan2(dy, dx);
  } else {
    const below = height / 2 + dy < 58;
    bearing.x = width / 2 + dx;
    bearing.y = height / 2 + dy + (below ? 24 : -24);
    bearing.angle = below ? -Math.PI / 2 : Math.PI / 2;
  }
  return bearing;
}

function createStarPoints() {
  const count = 26000;
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    -1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0,
  ], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const directions = new Float32Array(count * 3);
  const tints = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const magnitudes = new Float32Array(count);
  let seed = 7241;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2;

    const inBand = i >= count * .58;
    const y = inBand
      ? (random() + random() + random() - 1.5) * (.13 + .09 * Math.cos(angle * 3))
        + .045 * Math.sin(angle * 5)
      : random() * 2 - 1;
    const r = Math.sqrt(1 - y * y);
    directions[i * 3] = Math.cos(angle) * r;
    directions[i * 3 + 1] = y;
    directions[i * 3 + 2] = Math.sin(angle) * r;
    const magnitude = random() ** 5 * (inBand ? .52 : 1);
    const warmth = random();
    const glow = .12 + .88 * magnitude;
    tints[i * 3] = glow * (.69 + warmth * .31);
    tints[i * 3 + 1] = glow * (.82 + warmth * .09);
    tints[i * 3 + 2] = glow * (1 - warmth ** 4 * .42);
    sizes[i] = 1.35 + magnitude * 3.8;
    magnitudes[i] = magnitude;
  }
  geometry.setAttribute('starDirection', new THREE.InstancedBufferAttribute(directions, 3));
  geometry.setAttribute('starTint', new THREE.InstancedBufferAttribute(tints, 3));
  geometry.setAttribute('diameter', new THREE.InstancedBufferAttribute(sizes, 1));
  geometry.setAttribute('magnitude', new THREE.InstancedBufferAttribute(magnitudes, 1));
  geometry.instanceCount = count;
  const stars = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: {
      pixelRatio: { value: 1 },
      resolution: { value: new THREE.Vector2(1, 1) },
      warpDirection: { value: new THREE.Vector3(0, 0, -1) },
      stretch: { value: 0 },
      glare: { value: 0 },
      fade: { value: 1 },
    },
    transparent: true, depthTest: false, depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform float pixelRatio;
      uniform vec2 resolution;
      uniform vec3 warpDirection;
      uniform float stretch;
      uniform float glare;
      uniform float fade;
      attribute vec3 starDirection;
      attribute vec3 starTint;
      attribute float diameter;
      attribute float magnitude;
      varying vec3 tint;
      varying vec2 streakPx;
      varying float streakLength;
      varying float radiusPx;
      void main() {
        float visible = smoothstep(glare * .5 - .08, glare * .5, magnitude);
        vec3 head = normalize(mat3(modelMatrix) * starDirection);
        vec3 tail = normalize(head + stretch * warpDirection);
        vec4 headClip = projectionMatrix * viewMatrix * vec4(head * 830.0, 1.0);
        vec4 tailClip = projectionMatrix * viewMatrix * vec4(tail * 830.0, 1.0);
        float wMin = 1.0;
        if (visible <= 0.0 || (headClip.w < wMin && tailClip.w < wMin)) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        if (headClip.w < wMin) {
          headClip = mix(tailClip, headClip, (wMin - tailClip.w) / (headClip.w - tailClip.w));
        } else if (tailClip.w < wMin) {
          tailClip = mix(headClip, tailClip, (wMin - headClip.w) / (tailClip.w - headClip.w));
        }
        vec2 deltaPx = (headClip.xy / headClip.w - tailClip.xy / tailClip.w) * resolution * .5;
        streakLength = length(deltaPx);
        vec2 axis = streakLength > .001 ? deltaPx / streakLength : vec2(0.0, 1.0);
        vec2 side = vec2(axis.y, -axis.x);
        radiusPx = diameter * pixelRatio * .5;
        vec4 baseClip = mix(tailClip, headClip, position.y);
        float alongPx = (position.y * 2.0 - 1.0) * radiusPx;
        float acrossPx = position.x * radiusPx;
        streakPx = vec2(acrossPx, position.y * streakLength + alongPx);
        vec2 ndcOffset = (axis * alongPx + side * acrossPx) * 2.0 / resolution;
        gl_Position = baseClip + vec4(ndcOffset * baseClip.w, 0.0, 0.0);
        tint = starTint * visible * (1.0 - .35 * glare) * fade;
      }
    `,
    fragmentShader: `
      varying vec3 tint;
      varying vec2 streakPx;
      varying float streakLength;
      varying float radiusPx;
      void main() {
        float beyond = streakPx.y - clamp(streakPx.y, 0.0, streakLength);
        float radius2 = (streakPx.x * streakPx.x + beyond * beyond) / (radiusPx * radiusPx);
        float light = exp(-4.5 * radius2) * (1.0 - smoothstep(.5, 1.0, radius2));
        float trail = mix(.3, 1.0, clamp(streakPx.y / max(streakLength, 1e-3), 0.0, 1.0));
        light *= mix(1.0, trail, smoothstep(0.0, 6.0, streakLength));
        gl_FragColor = vec4(tint, light);
        #include <colorspace_fragment>
      }
    `,
  }));
  stars.frustumCulled = false;
  return stars;
}

function createWarpStars() {
  const count = 3200;
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    -1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0,
  ], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const offsets = new Float32Array(count * 3);
  const tints = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 2);
  let seed = 9187;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let i = 0; i < count; i++) {
    offsets[i * 3] = random();
    offsets[i * 3 + 1] = random();
    offsets[i * 3 + 2] = random();
    const warmth = random();
    const brightness = .3 + .7 * random() ** 2.2;
    tints[i * 3] = brightness * (.72 + warmth * .28);
    tints[i * 3 + 1] = brightness * (.85 + warmth * .11);
    tints[i * 3 + 2] = brightness * (1 - warmth ** 3 * .32);
    seeds[i * 2] = .6 + random() * 1.2;
    seeds[i * 2 + 1] = random();
  }
  geometry.setAttribute('starOffset', new THREE.InstancedBufferAttribute(offsets, 3));
  geometry.setAttribute('starTint', new THREE.InstancedBufferAttribute(tints, 3));
  geometry.setAttribute('starSeed', new THREE.InstancedBufferAttribute(seeds, 2));
  geometry.instanceCount = count;

  const warpStars = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: {
      pixelRatio: { value: 1 },
      fieldTravel: { value: new THREE.Vector3() },
      fieldSize: { value: WARP_FIELD_SIZE },
      trailDirection: { value: new THREE.Vector3(0, 0, -1) },
      trailLength: { value: 0 },
      warpIntensity: { value: 0 },
      resolution: { value: new THREE.Vector2(1, 1) },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform float pixelRatio;
      uniform vec3 fieldTravel;
      uniform float fieldSize;
      uniform vec3 trailDirection;
      uniform float trailLength;
      uniform float warpIntensity;
      uniform vec2 resolution;
      attribute vec3 starOffset;
      attribute vec3 starTint;
      attribute vec2 starSeed;
      varying vec3 tint;
      varying vec2 streakUV;
      varying float starAlpha;
      void main() {
        tint = starTint;
        streakUV = position.xy;
        vec3 headLocal = (fract(starOffset - fieldTravel / fieldSize) - 0.5) * fieldSize;
        float distance = length(headLocal);
        float shell = 1.0 - smoothstep(fieldSize * 0.3, fieldSize * 0.48, distance);
        float near = smoothstep(8.0, 45.0, distance);
        if (warpIntensity <= 0.001 || shell * near <= 0.0) {
          starAlpha = 0.0;
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        vec3 tailLocal = headLocal + trailDirection * trailLength * (0.85 + 0.3 * starSeed.y);
        vec4 headClip = projectionMatrix * modelViewMatrix * vec4(headLocal, 1.0);
        vec4 tailClip = projectionMatrix * modelViewMatrix * vec4(tailLocal, 1.0);
        float wMin = 1.0;
        if (headClip.w < wMin && tailClip.w < wMin) {
          starAlpha = 0.0;
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        if (headClip.w < wMin) {
          float cut = (wMin - tailClip.w) / (headClip.w - tailClip.w);
          headClip = mix(tailClip, headClip, cut);
        } else if (tailClip.w < wMin) {
          float cut = (wMin - headClip.w) / (tailClip.w - headClip.w);
          tailClip = mix(headClip, tailClip, cut);
        }
        vec2 headNDC = headClip.xy / headClip.w;
        vec2 tailNDC = tailClip.xy / tailClip.w;
        vec2 deltaPx = (headNDC - tailNDC) * resolution * 0.5;
        float lenPx = length(deltaPx);
        vec2 axis = lenPx > 0.001 ? deltaPx / lenPx : vec2(0.0, 1.0);
        vec2 perp = vec2(axis.y, -axis.x);
        float closeness = 1.0 - smoothstep(30.0, fieldSize * 0.35, distance);
        float widthPx = (0.9 + starSeed.x * 1.1) * (1.0 + 0.9 * closeness) * pixelRatio;
        vec4 baseClip = mix(tailClip, headClip, position.y);
        vec2 capOffset = axis * ((position.y * 2.0 - 1.0) * widthPx * 0.5);
        vec2 sideOffset = perp * (position.x * widthPx * 0.5);
        vec2 ndcOffset = (capOffset + sideOffset) * 2.0 / resolution;
        gl_Position = baseClip + vec4(ndcOffset * baseClip.w, 0.0, 0.0);
        float blurSpread = clamp(sqrt(40.0 * pixelRatio / max(lenPx, 1.0)), 0.35, 1.0);
        float appear = smoothstep(0.3, 0.8, warpIntensity);
        starAlpha = shell * near * appear * blurSpread * (0.35 + 0.65 * closeness) * (0.5 + 0.5 * warpIntensity);
      }
    `,
    fragmentShader: `
      varying vec3 tint;
      varying vec2 streakUV;
      varying float starAlpha;
      void main() {
        float across = exp(-3.8 * streakUV.x * streakUV.x);
        float headTip = smoothstep(0.65, 0.96, streakUV.y) * (1.0 - smoothstep(0.95, 1.0, streakUV.y));
        float trail = pow(clamp(streakUV.y, 1e-4, 1.0), 1.7) * (1.0 - smoothstep(0.92, 1.0, streakUV.y));
        float glow = across * (trail * 0.72 + headTip * 0.65);
        vec3 color = mix(tint, vec3(0.92, 0.98, 1.0), headTip * 0.55);
        gl_FragColor = vec4(color, glow * starAlpha);
        #include <colorspace_fragment>
      }
    `,
  }));
  warpStars.frustumCulled = false;
  warpStars.renderOrder = 1;
  return warpStars;
}
