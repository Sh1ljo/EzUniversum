import * as THREE from './vendor/three.module.min.js';

const WEAK_FIELD_RADIUS = 30;
const ORBIT_STEP = .35;
const MAX_ORBIT_CLIMB = .16;
const MAX_ORBIT_STEPS = 45;
const LENS_START_EINSTEIN_PIXELS = 1;
const BACKGROUND_REFRESH_LY = .003;
const BACKGROUND_IMPACT_RADII = 100;
const CUBE_SIZE = 256;

const lensVertex = `
  uniform mat4 projection;
  varying vec3 viewRay;
  void main() {
    viewRay = vec3((position.x + projection[2][0]) / projection[0][0], (position.y + projection[2][1]) / projection[1][1], -1.0);
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const lensFragment = `
  uniform samplerCube background;
  uniform sampler2D screenSky;
  uniform mat4 projection;
  uniform mat3 cameraToHole;
  uniform mat3 holeToWorld;
  uniform vec3 holeCamera;
  uniform vec2 diskRadii;
  uniform float time;
  varying vec3 viewRay;

  const float WEAK_FIELD_RADIUS = ${WEAK_FIELD_RADIUS.toFixed(1)};
  const float PI = ${Math.PI};
  const float SEAM_BLEND = 0.7;
  const float PEAK_PROFILE = 0.4878;
  const float CAMERA_DISK_FADE = 0.03;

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
    for (int i = 0; i < 4; i++) {
      sum += amplitude * noise(p);
      p = p * 2.03 + 17.1;
      amplitude *= 0.5;
    }
    return sum;
  }

  float bendAngle(float impact) {
    return 2.0 / impact + 2.9452 / (impact * impact);
  }

  vec3 bend(vec3 position, vec3 direction, float angle) {
    vec3 toward = dot(position, direction) * direction - position;
    float distance = length(toward);
    if (distance < 1e-6) return direction;
    return cos(angle) * direction + sin(angle) * toward / distance;
  }

  float orbitAcceleration(float u) {
    return u * (1.5 * u - 1.0);
  }

  float escapeAngle(float u, float slope) {
    float amplitude = length(vec2(u, slope));
    float angle = atan(u, -slope);
    float cosine = cos(angle);
    return angle + 1.5 * amplitude * (2.0 / 3.0 - cosine + cosine * cosine * cosine / 3.0);
  }

  vec3 sky(vec3 localDirection) {
    vec3 view = transpose(cameraToHole) * localDirection;
    float onScreen = 0.0;
    vec2 uv = vec2(0.0);
    if (view.z < -1e-4) {
      vec2 ndc = vec2(projection[0][0] * view.x + projection[2][0] * view.z, projection[1][1] * view.y + projection[2][1] * view.z) / -view.z;
      uv = ndc * 0.5 + 0.5;
      vec2 outside = max(-uv, uv - 1.0);
      onScreen = 1.0 - smoothstep(0.0, 0.06, max(outside.x, outside.y));
      uv = clamp(uv, 0.0, 1.0);
    }
    vec3 screen = onScreen > 0.0 ? texture2D(screenSky, uv).rgb : vec3(0.0);
    if (onScreen >= 1.0) return screen;
    vec3 world = holeToWorld * localDirection;
    return mix(textureCube(background, vec3(-world.x, world.y, world.z)).rgb, screen, onScreen);
  }

  vec3 blackbody(float kelvin) {
    float t = clamp(kelvin, 1000.0, 40000.0) / 100.0;
    float red = t <= 66.0 ? 1.0 : clamp(1.29294 * pow(t - 60.0, -0.1332), 0.0, 1.0);
    float green = t <= 66.0 ? clamp(0.39008 * log(t) - 0.63184, 0.0, 1.0) : clamp(1.12989 * pow(t - 60.0, -0.0755), 0.0, 1.0);
    float blue = t >= 66.0 ? 1.0 : t <= 19.0 ? 0.0 : clamp(0.54321 * log(t - 10.0) - 1.19625, 0.0, 1.0);
    return vec3(red, green, blue);
  }

  vec4 diskLight(vec3 hit, float radius, float angularMomentum, float observerShift) {
    float inner = diskRadii.x;
    float profile = pow(inner / radius, 0.75) * pow(max(1.0 - sqrt(inner / radius), 0.0), 0.25) / PEAK_PROFILE;
    float orbitRate = sqrt(0.5 / (radius * radius * radius));
    float timeDilation = 1.0 / sqrt(1.0 - 1.5 / radius);
    float shift = observerShift / (timeDilation * (1.0 - orbitRate * angularMomentum));
    float angle = atan(hit.z, hit.x);
    float swirl = angle + time * 0.9 * pow(inner / radius, 1.5) + 2.2 * log(radius);
    float pattern = fbm(vec2(swirl * 3.0, radius * 1.4));
    float seam = (angle - PI + SEAM_BLEND) / SEAM_BLEND;
    if (seam > 0.0) pattern = mix(pattern, fbm(vec2((swirl - 2.0 * PI) * 3.0, radius * 1.4)), seam);
    float streaks = 0.3 + 0.7 * smoothstep(0.3, 0.75, pattern);
    float edge = smoothstep(inner, inner * 1.08, radius) * (1.0 - smoothstep(diskRadii.y * 0.5, diskRadii.y, radius));
    vec3 tint = pow(blackbody(4800.0 * profile * shift), vec3(2.2));
    float intensity = pow(shift, 4.0) * pow(profile, 4.0) * 1.4 + 0.12 * profile * shift;
    float glow = intensity * streaks * edge;
    return vec4(tint * glow, edge * clamp(0.15 + glow, 0.0, 0.95));
  }

  void main() {
    vec3 x = holeCamera;
    float startRadius = length(x);
    vec3 radial = x / startRadius;
    vec3 local = normalize(cameraToHole * viewRay);
    float lapse = sqrt(max(1.0 - 1.0 / startRadius, 1e-4));
    float localRadial = dot(local, radial);
    vec3 d = normalize(local - localRadial * radial * (1.0 - lapse));
    vec3 orbitNormal = cross(radial, -local);
    float angularMomentum = startRadius * orbitNormal.y / lapse;
    float observerShift = 1.0 / lapse;
    float impact = length(cross(x, d));
    float startCosine = dot(radial, d);

    if (startRadius > WEAK_FIELD_RADIUS && (impact > WEAK_FIELD_RADIUS || startCosine > 0.0)) {
      float angle = bendAngle(impact) * (1.0 - startCosine) * 0.5;
      gl_FragColor = vec4(sky(bend(x, d, angle)), 1.0);
      return;
    }

    vec3 across = d - startCosine * radial;
    float startSine = max(length(across), 1e-6);
    across /= startSine;
    float u = 1.0 / startRadius;
    float slope = -u * startCosine / startSine;
    float angle = 0.0;
    float diskAngle = atan(-radial.y, across.y);
    if (diskAngle <= 0.0) diskAngle += PI;
    vec3 disk = vec3(0.0);
    float transmittance = 1.0;
    bool escaped = false;
    for (int i = 0; i < ${MAX_ORBIT_STEPS}; i++) {
      float h = min(${ORBIT_STEP.toFixed(3)}, ${MAX_ORBIT_CLIMB} / max(abs(slope), 1e-3));
      float a = orbitAcceleration(u);
      float b = orbitAcceleration(u + h * (0.5 * slope + 0.125 * h * a));
      float c = orbitAcceleration(u + h * (slope + 0.5 * h * b));
      float nextU = u + h * (slope + h * (a + 2.0 * b) / 6.0);
      float nextSlope = slope + h * (a + 4.0 * b + c) / 6.0;
      if (diskAngle <= angle + h) {
        float t = (diskAngle - angle) / h;
        float remaining = 1.0 - t;
        float crossingU = remaining * remaining * ((1.0 + 2.0 * t) * u + t * h * slope)
                        + t * t * ((3.0 - 2.0 * t) * nextU - remaining * h * nextSlope);
        float radius = 1.0 / max(crossingU, 1e-6);
        if (radius > diskRadii.x && radius < diskRadii.y) {
          vec3 hit = (cos(diskAngle) * radial + sin(diskAngle) * across) * radius;
          vec4 emission = diskLight(hit, radius, angularMomentum, observerShift) * smoothstep(0.0, CAMERA_DISK_FADE, diskAngle);
          disk += transmittance * emission.rgb;
          transmittance *= 1.0 - emission.a;
        }
        diskAngle += PI;
      }
      if (nextU <= 0.0) {
        angle += escapeAngle(u, slope);
        escaped = true;
        break;
      }
      if (nextU >= 1.0 || transmittance < 0.02) break;
      u = nextU;
      slope = nextSlope;
      angle += h;
    }
    vec3 color = pow(1.0 - exp(-disk), vec3(1.0 / 2.2));
    if (escaped) color += transmittance * sky(cos(angle) * radial + sin(angle) * across);
    gl_FragColor = vec4(color, 1.0);
  }
`;

const FACE_COUNT = 6;

export function createLensTargets() {
  return {
    screen: new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }),
    background: new THREE.WebGLCubeRenderTarget(CUBE_SIZE, { generateMipmaps: false }),
  };
}

export function createBlackHole(body, up, { screen, background }) {
  const group = new THREE.Group();
  group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
  const inverseOrientation = group.quaternion.clone().invert();
  const cubeCamera = new THREE.CubeCamera(1e-4, 1e6, background);
  const uniforms = {
    background: { value: background.texture },
    projection: { value: new THREE.Matrix4() },
    cameraToHole: { value: new THREE.Matrix3() },
    holeToWorld: { value: new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(group.quaternion)) },
    holeCamera: { value: new THREE.Vector3() },
    diskRadii: { value: new THREE.Vector2(body.accretionDisk.inner, body.accretionDisk.outer).divideScalar(body.radius) },
    time: { value: 0 },
    screenSky: { value: null },
  };
  uniforms.screenSky.value = screen.texture;
  const triangle = new THREE.BufferGeometry();
  triangle.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const lens = new THREE.Mesh(triangle, new THREE.ShaderMaterial({
    uniforms, vertexShader: lensVertex, fragmentShader: lensFragment,
    depthTest: false, depthWrite: false,
  }));
  lens.frustumCulled = false;
  const lensScene = new THREE.Scene();
  lensScene.add(lens);
  const cameraRotation = new THREE.Quaternion();
  const rotationMatrix = new THREE.Matrix4();

  let active = false;
  let showsBackground = false;
  let pendingFaces = 0;
  const capturedAt = new THREE.Vector3(Infinity, 0, 0);

  function update(seconds, camera, pixelAngle) {
    uniforms.time.value = seconds % 3600;
    const holeCamera = uniforms.holeCamera.value.copy(group.position).negate().applyQuaternion(inverseOrientation).divideScalar(body.radius);
    const startRadius = holeCamera.length();
    active = Math.sqrt(2 / startRadius) > LENS_START_EINSTEIN_PIXELS * pixelAngle;
    const showedBackground = showsBackground;
    showsBackground = active && BACKGROUND_IMPACT_RADII / startRadius > pixelAngle;
    if (showsBackground && !showedBackground) capturedAt.set(Infinity, 0, 0);
    if (!active) return;
    uniforms.projection.value.copy(camera.projectionMatrix);
    cameraRotation.copy(inverseOrientation).multiply(camera.quaternion);
    uniforms.cameraToHole.value.setFromMatrix4(rotationMatrix.makeRotationFromQuaternion(cameraRotation));
  }

  function renderBackground(renderer, galaxy) {
    if (!showsBackground) return;
    if (cubeCamera.coordinateSystem !== renderer.coordinateSystem) {
      cubeCamera.coordinateSystem = renderer.coordinateSystem;
      cubeCamera.updateCoordinateSystem();
    }
    if (pendingFaces === 0 && !(capturedAt.distanceTo(galaxy.camera.position) < BACKGROUND_REFRESH_LY)) {
      capturedAt.copy(galaxy.camera.position);
      cubeCamera.position.copy(capturedAt);
      cubeCamera.updateMatrixWorld(true);
      pendingFaces = FACE_COUNT;
    }
    if (pendingFaces === 0) return;
    pendingFaces--;
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(background, pendingFaces);
    renderer.clear();
    galaxy.drawFace(cubeCamera.children[pendingFaces], CUBE_SIZE);
    renderer.setRenderTarget(previous);
  }

  function render(renderer, camera) {
    if (active) renderer.render(lensScene, camera);
  }

  return {
    group, update, renderBackground, render, lensScene,
    get active() { return active; },
  };
}
