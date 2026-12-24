import { coarseLayers, layerSpansKm, heightLayers, preciseLayers, detailVolumeSize, gradientRange, groundDetailShader, beachHeightKm } from './ground-detail.js';
import { amplitudeCellKm, amplitudeRange, blendCellKm, crossRotation, crossSpanKm, detailSpanKm } from './rocky-terrain.js';
import { earthRuggedness } from './earth-terrain.js';
import { cubeFaceShader, morphEnd, morphStart, terrainSegments } from './surface-mesh.js';

export const waveSpansKm = [.26, .046, .0071];
export const waveDriftKmPerSecond = [.0085, .0034, .0011];
export const groundTilesPerKm = 240;
const waveSlopes = [.085, .11, .10];
const layerCount = layerSpansKm.length;
const glslNumber = value => value.toFixed(6);

const constants = `
  precision highp float;
  precision highp int;
  precision highp sampler2D;
  precision highp sampler3D;
  #define PI 3.141592653589793
  #define RECIPROCAL_PI 0.3183098861837907
  #define RECIPROCAL_PI2 0.15915494309189535
`;

const vertexHeader = `
  ${constants}
  uniform float logDepthBufFC;
  uniform mat4 modelMatrix;
  uniform mat4 viewMatrix;
  uniform mat4 modelViewMatrix;
  uniform mat4 projectionMatrix;
  in vec3 position;

  float logarithmicDepth(float distanceKm) {
    return log2(max(1.0 + distanceKm, 1e-6)) * logDepthBufFC - 1.0;
  }
`;

const fragmentHeader = `
  ${constants}
  layout(location = 0) out vec4 pixel;

  vec3 encoded(vec3 color) {
    return mix(1.055 * pow(max(color, 0.0), vec3(0.41666)) - 0.055, color * 12.92, vec3(lessThanEqual(color, vec3(0.0031308))));
  }
`;

export const globeMapping = `
  vec2 globeUV(vec3 normal) {
    return vec2(atan(normal.z, -normal.x) * RECIPROCAL_PI2,
                0.5 + asin(clamp(normal.y, -1.0, 1.0)) * RECIPROCAL_PI);
  }

  vec2 wrappedGradient(vec2 gradient) {
    gradient.x -= round(gradient.x);
    return gradient;
  }
`;

const crossRotationShader = `const mat3 crossRotation = mat3(${[0, 1, 2].flatMap(column => crossRotation.map(row => glslNumber(row[column]))).join(', ')});`;

const detailVariationShader = `
  ${crossRotationShader}

  float cellHash(uvec3 cell, uint salt) {
    uint h = (cell.x * 0x8da6b343u) ^ (cell.y * 0xd8163841u) ^ (cell.z * 0xcb1ab31fu) ^ salt;
    h = (h ^ (h >> 16u)) * 0x7feb352du;
    h ^= h >> 15u;
    return float(h & 0xffffu) / 65535.0;
  }

  float cellNoise(vec3 point, uint salt) {
    vec3 base = floor(point);
    vec3 f = point - base;
    f = f * f * (3.0 - 2.0 * f);
    uvec3 cell = uvec3(ivec3(base) + 4096);
    float bottom = mix(mix(cellHash(cell, salt), cellHash(cell + uvec3(1, 0, 0), salt), f.x),
                       mix(cellHash(cell + uvec3(0, 1, 0), salt), cellHash(cell + uvec3(1, 1, 0), salt), f.x), f.y);
    float top = mix(mix(cellHash(cell + uvec3(0, 0, 1), salt), cellHash(cell + uvec3(1, 0, 1), salt), f.x),
                    mix(cellHash(cell + uvec3(0, 1, 1), salt), cellHash(cell + uvec3(1, 1, 1), salt), f.x), f.y);
    return mix(bottom, top, f.z);
  }

  vec2 detailVariation(vec3 direction) {
    float blend = smoothstep(0.4, 0.6, cellNoise(direction * (radiusKm / ${glslNumber(blendCellKm)}), 1u));
    float strength = smoothstep(0.2, 0.8, cellNoise(direction * (radiusKm / ${glslNumber(amplitudeCellKm)}), 2u));
    return vec2(blend, ${glslNumber(amplitudeRange[0])} + ${glslNumber(amplitudeRange[1] - amplitudeRange[0])} * strength);
  }
`;

const earthRuggednessShader = `
  float earthRuggedness(float elevationKm) {
    return mix(${glslNumber(earthRuggedness.plains)}, ${glslNumber(earthRuggedness.peaks)},
               smoothstep(${glslNumber(earthRuggedness.from)}, ${glslNumber(earthRuggedness.to)}, elevationKm));
  }
`;

const globeSampling = `
  uniform sampler2D reliefMap;
  uniform float elevationOffset;

  float globeElevation(vec4 terrain) {
    return (dot(terrain.rg, vec2(65280.0, 255.0)) - elevationOffset) * 0.001;
  }

  vec3 globeSlope(vec3 direction, vec4 terrain) {
    vec2 gradient = (terrain.ba * 255.0 - 128.0) / 127.0;
    vec3 east = vec3(direction.z, 0.0, -direction.x) / max(length(direction.xz), 1e-6);
    return east * gradient.x + cross(direction, east) * gradient.y;
  }
`;

const terrainVaryings = direction => `
  ${direction} vec3 worldNormal;
  ${direction} vec3 localNormal;
  ${direction} vec3 toViewer;
  ${direction} vec3 groundOffset;
  ${direction} float baseElevation;
  ${direction} vec3 baseSlope;
  ${direction} float surfaceHeight;
  #ifdef ROCKY
    ${direction} vec2 detailMix;
  #endif
  #ifdef OCEAN
    ${direction} float vertexShore;
  #endif
`;

export const terrainVertex = `${vertexHeader}
  in vec4 surfaceTile;
  in vec4 surfaceSeams;
  uniform float radiusKm;
  uniform vec3 surfaceFooting;
  uniform vec3 footingDirection;
  uniform vec4 footingCube[6];
  uniform vec2 terrainLod;
  ${terrainVaryings('out')}
  ${globeMapping}
  ${cubeFaceShader}
  ${globeSampling}
  ${groundDetailShader}
  #ifdef ROCKY
    uniform sampler2D localRelief;
    uniform vec3 reliefOrigin;
    uniform vec3 crossOrigin;
    ${detailVariationShader}
  #else
    ${earthRuggednessShader}
  #endif
  #ifdef OCEAN
    uniform sampler2D waterMap;
  #endif

  float terrainAtan(float y, float x) {
    vec2 axis = abs(vec2(x, y));
    float ratio = min(axis.x, axis.y) / max(max(axis.x, axis.y), 1e-20);
    bool diagonal = ratio > 0.414213562373095;
    float t = diagonal ? (ratio - 1.0) / (ratio + 1.0) : ratio;
    float s = t * t;
    float polynomial = 1.0 / 17.0 - s / 19.0;
    polynomial = 1.0 / 13.0 + s * (-1.0 / 15.0 + s * polynomial);
    polynomial = 1.0 / 9.0 + s * (-1.0 / 11.0 + s * polynomial);
    polynomial = 1.0 / 5.0 + s * (-1.0 / 7.0 + s * polynomial);
    float angle = t * (1.0 + s * (-1.0 / 3.0 + s * polynomial));
    if (diagonal) angle += PI / 4.0;
    if (axis.y > axis.x) angle = PI / 2.0 - angle;
    if (x < 0.0) angle = PI - angle;
    return y < 0.0 ? -angle : angle;
  }

  vec2 terrainUV(vec3 direction) {
    if (terrainLod.x > 0.0004) return globeUV(direction);
    return vec2(terrainAtan(direction.z, -direction.x) * RECIPROCAL_PI2,
                0.5 + terrainAtan(direction.y, length(direction.xz)) * RECIPROCAL_PI);
  }

  vec4 surfaceSampleAt(sampler2D heightMap, vec2 coords) {
    if (terrainLod.x > 0.0004) return textureLod(heightMap, coords, 0.0);
    ivec2 size = textureSize(heightMap, 0);
    vec2 cell = vec2(fract(coords.x), coords.y) * vec2(size) - 0.5;
    ivec2 corner = ivec2(floor(cell));
    ivec2 columns = (ivec2(corner.x, corner.x + 1) + size.x) % size.x;
    ivec2 rows = clamp(ivec2(corner.y, corner.y + 1), 0, size.y - 1);
    vec2 portion = fract(cell);
    vec4 a = texelFetch(heightMap, ivec2(columns.x, rows.x), 0);
    vec4 b = texelFetch(heightMap, ivec2(columns.y, rows.x), 0);
    vec4 c = texelFetch(heightMap, ivec2(columns.x, rows.y), 0);
    vec4 d = texelFetch(heightMap, ivec2(columns.y, rows.y), 0);
    return mix(mix(a, b, portion.x), mix(c, d, portion.x), portion.y);
  }

  float preciseVolume(vec3 point) {
    vec3 cell = fract(point) * ${detailVolumeSize}.0 - 0.5;
    vec3 base = floor(cell);
    vec3 f = cell - base;
    ivec3 low = ivec3(base) & ${detailVolumeSize - 1};
    ivec3 high = (low + 1) & ${detailVolumeSize - 1};
    float a = mix(texelFetch(detailVolume, low, 0).r, texelFetch(detailVolume, ivec3(high.x, low.yz), 0).r, f.x);
    float b = mix(texelFetch(detailVolume, ivec3(low.x, high.y, low.z), 0).r, texelFetch(detailVolume, ivec3(high.xy, low.z), 0).r, f.x);
    float c = mix(texelFetch(detailVolume, ivec3(low.xy, high.z), 0).r, texelFetch(detailVolume, ivec3(high.x, low.y, high.z), 0).r, f.x);
    float d = mix(texelFetch(detailVolume, ivec3(low.x, high.yz), 0).r, texelFetch(detailVolume, high, 0).r, f.x);
    return mix(mix(a, b, f.y), mix(c, d, f.y), f.z) * 2.0 - 1.0;
  }

  float groundRelief(vec3 offsetKm, float distanceKm, out vec2 coarse) {
    float texelsPerStep = distanceKm * ${glslNumber(detailVolumeSize * 2 / (terrainSegments * morphEnd))};
    float height = 0.0;
    float factor = 1.0;
    coarse = vec2(0.0);
    for (int layer = 0; layer < ${heightLayers}; layer++) {
      if (layer == 2) factor = crestFactor(coarse);
      float lod = log2(texelsPerStep / layerSpan[layer]);
      if (lod > 3.5) break;
      if (layerSlope[layer] == 0.0) continue;
      vec3 point = layerOrigin[layer] + offsetKm / layerSpan[layer];
      float value = layer < ${preciseLayers} && distanceKm < 1.2 ? preciseVolume(point)
                  : textureLod(detailVolume, point, max(lod, 0.0)).r * 2.0 - 1.0;
      if (layer == 0) coarse.x = value;
      if (layer == 1) coarse.y = value;
      height += shapedHeight(value) * layerSlope[layer] * layerSpan[layer] * factor * (1.0 - smoothstep(2.0, 3.5, lod));
    }
    return height * detailHeightRange;
  }

  #ifdef ROCKY
    float tileHeight(vec2 coords, float lod) {
      vec4 texel = textureLod(localRelief, coords, lod);
      return texel.r + texel.a;
    }

    float triplanarRelief(vec3 direction, vec3 tile, float spanKm, float distanceKm) {
      float samplesPerKm = float(textureSize(localRelief, 0).x) / spanKm;
      float reliefLod = log2(max(1.0, distanceKm * samplesPerKm / ${glslNumber(terrainSegments * morphEnd / 2)}));
      vec3 w = direction * direction;
      w *= w;
      w *= w;
      w /= w.x + w.y + w.z;
      float relief = 0.0;
      if (w.x > 0.000005) relief += w.x * tileHeight(tile.yz, reliefLod);
      if (w.y > 0.000005) relief += w.y * tileHeight(tile.zx, reliefLod);
      if (w.z > 0.000005) relief += w.z * tileHeight(tile.xy, reliefLod);
      return relief;
    }
  #endif

  struct SurfacePoint {
    vec3 position;
    vec3 direction;
    vec3 offsetKm;
    vec3 slope;
    vec2 variation;
    float base;
    float height;
    float shore;
  };

  void elevate(inout SurfacePoint point, vec3 basePosition, vec3 radial) {
    vec2 uv = terrainUV(point.direction);
    vec4 terrain = surfaceSampleAt(reliefMap, uv);
    point.base = globeElevation(terrain);
    point.slope = globeSlope(point.direction, terrain);
    #ifdef OCEAN
      float coverage = surfaceSampleAt(waterMap, uv).r;
      if (coverage == 1.0) {
        point.shore = -0.5;
        point.height = 0.0;
        point.position = basePosition;
        #ifdef ROCKY
          point.variation = vec2(0.0, 1.0);
        #endif
        return;
      }
    #endif
    float distanceKm = sqrt(terrainLod.x * radiusKm * radiusKm + dot(point.offsetKm, point.offsetKm));
    vec2 coarse;
    float relief = groundRelief(point.offsetKm, distanceKm, coarse);
    #ifdef ROCKY
      point.variation = detailVariation(point.direction);
      float near = 0.0;
      float crossing = 0.0;
      if (point.variation.x < 1.0) near = triplanarRelief(point.direction, reliefOrigin + point.offsetKm / ${glslNumber(detailSpanKm)}, ${glslNumber(detailSpanKm)}, distanceKm);
      if (point.variation.x > 0.0) crossing = triplanarRelief(crossRotation * point.direction, crossOrigin + crossRotation * point.offsetKm / ${glslNumber(crossSpanKm)}, ${glslNumber(crossSpanKm)}, distanceKm);
      relief = (relief + mix(near, crossing, point.variation.x) * 0.001) * point.variation.y;
    #else
      relief *= earthRuggedness(point.base);
    #endif
    #ifdef OCEAN
      point.shore = shoreSignal(coverage, coarse);
      float land = smoothstep(0.01, 0.3, point.shore);
      point.height = point.shore <= 0.0 ? 0.0 : max(min(point.base, 0.0), point.base + relief) * land
                   + ${glslNumber(beachHeightKm)} * smoothstep(0.0, 0.04, point.shore);
    #else
      point.shore = 0.5;
      point.height = point.base + relief;
    #endif
    point.position = basePosition + radial * point.height;
  }

  SurfacePoint surfacePoint(vec2 coords, int face) {
    SurfacePoint point;
    vec3 cube = cubeFace(vec3(coords, 1.0), face);
    float cubeLength = length(cube);
    point.direction = cube / cubeLength;
    mat3 model = mat3(modelMatrix);
    vec3 radial = normalize(model * point.direction);
    float footingAxis = dot(footingDirection, cubeFace(vec3(0, 0, 1), face));
    vec3 basePosition = (modelMatrix * vec4(point.direction, 1.0)).xyz;
    vec3 fromFooting = point.direction - footingDirection;
    if (footingAxis > 0.25 && terrainLod.x < 0.0004) {
      vec4 footing = footingCube[face];
      vec3 delta = cubeFace(vec3((coords - footing.xy) - footing.zw, 0.0), face);
      float footingLength = 1.0 / footingAxis;
      float lengthChange = dot(cube + footingDirection * footingLength, delta) / (cubeLength + footingLength);
      fromFooting = (delta - footingDirection * lengthChange) / cubeLength;
      basePosition = surfaceFooting + model * fromFooting;
    }
    point.offsetKm = fromFooting * radiusKm;
    elevate(point, basePosition, radial);
    return point;
  }

  void fitTerrainMesh(inout SurfacePoint point, vec2 coords, int face) {
    vec2 steps = vec2(
      position.y == 0.0 ? surfaceSeams.z : position.y == 1.0 ? surfaceSeams.w : 0.0,
      position.x == 0.0 ? surfaceSeams.x : position.x == 1.0 ? surfaceSeams.y : 0.0);
    vec2 edge;
    float weight;
    float blend = 1.0;
    if (max(steps.x, steps.y) > 0.0) {
      vec2 portion = fract(coords / max(steps, vec2(1e-10)));
      if (steps.x > 0.0 && portion.x > 0.0) {
        edge = vec2(steps.x, 0.0);
        weight = portion.x;
      } else if (steps.y > 0.0 && portion.y > 0.0) {
        edge = vec2(0.0, steps.y);
        weight = portion.y;
      } else {
        return;
      }
    } else {
      if (surfaceTile.z >= terrainLod.y) return;
      vec3 delta = point.direction - footingDirection;
      float distanceRatioSquared = (terrainLod.x + dot(delta, delta)) * (1.0 + dot(coords, coords))
                                 / (surfaceTile.z * surfaceTile.z);
      blend = smoothstep(${(morphStart ** 2).toFixed(4)}, ${(morphEnd ** 2).toFixed(4)}, distanceRatioSquared);
      if (blend == 0.0) return;
      float parentStep = surfaceTile.z * ${glslNumber(2 / terrainSegments)};
      edge = 2.0 * fract(coords / parentStep) * parentStep;
      if (max(edge.x, edge.y) == 0.0) return;
      weight = 0.5;
    }
    SurfacePoint lower = surfacePoint(coords - edge * weight, face);
    SurfacePoint upper = surfacePoint(coords + edge * (1.0 - weight), face);
    point.position = mix(point.position, mix(lower.position, upper.position, weight), blend);
    point.shore = mix(point.shore, mix(lower.shore, upper.shore, weight), blend);
  }

  void main() {
    int face = int(surfaceTile.w);
    vec2 coords = surfaceTile.xy + position.xy * surfaceTile.z;
    SurfacePoint point = surfacePoint(coords, face);
    fitTerrainMesh(point, coords, face);
    localNormal = point.direction;
    worldNormal = normalize(mat3(modelMatrix) * point.direction);
    groundOffset = point.offsetKm;
    baseElevation = point.base;
    baseSlope = point.slope;
    surfaceHeight = point.height;
    #ifdef ROCKY
      detailMix = point.variation;
    #endif
    #ifdef OCEAN
      vertexShore = point.shore;
    #endif
    toViewer = -point.position;
    gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * point.position, 1.0);
    gl_Position.z = gl_Position.w * logarithmicDepth(gl_Position.w);
  }
`;

export const airShader = `
  uniform vec3 airDepth;
  uniform vec3 airHorizon;
  uniform vec3 airDusk;
  uniform float airScaleKm;
  uniform float radiusKm;
  uniform float cameraHeightKm;
  uniform vec3 cameraUp;

  float airColumn(float heightKm, float upward) {
    float curve = sqrt(1.5708 * (radiusKm + heightKm) / airScaleKm);
    return exp(-heightKm / airScaleKm) * curve / ((curve - 1.0) * upward + 1.0);
  }

  float columnToViewer(vec3 toViewer, vec3 vertical, float heightKm) {
    float distanceKm = length(toViewer);
    vec3 v = toViewer / distanceKm;
    float from = heightKm / airScaleKm;
    float to = cameraHeightKm / airScaleKm;
    float difference = to - from;
    float average = abs(difference) < 0.01 ? exp(-0.5 * (from + to)) : (exp(-from) - exp(-to)) / difference;
    float reach = distanceKm / airScaleKm;
    float straight = average * reach;
    if (reach < 4.0) return straight;
    float curved = cameraHeightKm >= heightKm
      ? airColumn(heightKm, max(dot(vertical, v), 0.0)) - airColumn(cameraHeightKm, max(dot(cameraUp, v), 0.0))
      : airColumn(cameraHeightKm, max(-dot(cameraUp, v), 0.0)) - airColumn(heightKm, max(-dot(vertical, v), 0.0));
    return mix(straight, max(curved, 0.0), smoothstep(4.0, 8.0, reach));
  }

  float airDaylight(float sunHeight) {
    return smoothstep(-0.16, 0.22, sunHeight);
  }

  vec3 airLight(float column, float sunHeight, float sunward) {
    vec3 opacity = 1.0 - exp(-airDepth * column);
    float toward = max(sunward, 0.0);
    float low = 1.0 - smoothstep(-0.05, 0.32, sunHeight);
    vec3 tint = mix(vec3(1.0), airDusk, low * (0.35 + 0.65 * toward * toward));
    float glow = 0.30 * pow(toward, 6.0) + 0.55 * pow(toward, 48.0);
    return opacity * airHorizon * tint * (airDaylight(sunHeight) * (1.0 + glow));
  }
`;

const waterShader = `
  uniform sampler3D waveVolume;
  uniform vec3 waveOrigin[${waveSpansKm.length}];
  const float waveSpan[${waveSpansKm.length}] = float[${waveSpansKm.length}](${waveSpansKm.map(glslNumber).join(', ')});
  const float waveSlope[${waveSlopes.length}] = float[${waveSlopes.length}](${waveSlopes.map(glslNumber).join(', ')});

  vec3 waveSlopes(float footprintKm, float calm, out float variance, out float crest) {
    vec3 slope = vec3(0.0);
    variance = 0.0012;
    crest = 0.0;
    for (int wave = 0; wave < ${waveSpansKm.length}; wave++) {
      float steepness = waveSlope[wave] * calm;
      float lod = log2(footprintKm * ${detailVolumeSize}.0 / waveSpan[wave]);
      float resolved = 1.0 - smoothstep(0.5, 3.0, lod);
      variance += 0.5 * steepness * steepness * (1.0 - resolved * resolved);
      if (resolved == 0.0) continue;
      vec4 texel = textureLod(waveVolume, waveOrigin[wave] + groundOffset / waveSpan[wave], max(lod, 0.0)) * 2.0 - 1.0;
      float pointed = mix(1.0, -clamp(texel.r * 7.0, -1.0, 1.0), 0.45);
      slope += texel.gba * (${glslNumber(gradientRange)} * steepness * pointed * resolved);
      crest += (0.24 - abs(texel.r)) * steepness * resolved;
    }
    return slope;
  }
`;

const rockyShading = `
  uniform sampler2D localRelief;
  uniform vec3 reliefOrigin;
  uniform vec3 crossOrigin;
  ${crossRotationShader}

  vec3 triplanarSlope(vec3 direction, vec3 tile, float spanKm, float footprintKm) {
    float lod = log2(max(1.0, footprintKm * float(textureSize(localRelief, 0).x) / spanKm));
    vec3 w = direction * direction;
    w *= w;
    w *= w;
    w /= w.x + w.y + w.z;
    vec2 yz = w.x > 0.004 ? textureLod(localRelief, tile.yz, lod).gb : vec2(0.0);
    vec2 zx = w.y > 0.004 ? textureLod(localRelief, tile.zx, lod).gb : vec2(0.0);
    vec2 xy = w.z > 0.004 ? textureLod(localRelief, tile.xy, lod).gb : vec2(0.0);
    return (w.x * vec3(0, yz) + w.y * vec3(zx.y, 0, zx.x) + w.z * vec3(xy, 0)) * (${glslNumber(detailSpanKm)} / spanKm);
  }

  vec3 reliefSlope(vec3 local, float footprintKm) {
    float resolved = 1.0 - smoothstep(2.5, 4.0, log2(max(1.0, footprintKm * float(textureSize(localRelief, 0).x) / ${glslNumber(detailSpanKm)})));
    if (resolved == 0.0) return vec3(0.0);
    vec3 near = vec3(0.0);
    vec3 crossing = vec3(0.0);
    if (detailMix.x < 1.0) near = triplanarSlope(local, reliefOrigin + groundOffset / ${glslNumber(detailSpanKm)}, ${glslNumber(detailSpanKm)}, footprintKm);
    if (detailMix.x > 0.0) crossing = transpose(crossRotation) * triplanarSlope(crossRotation * local, crossOrigin + crossRotation * groundOffset / ${glslNumber(crossSpanKm)}, ${glslNumber(crossSpanKm)}, footprintKm);
    return mix(near, crossing, detailMix.x) * resolved;
  }
`;

export const terrainFragment = `${fragmentHeader}
  uniform sampler2D dayMap;
  uniform sampler2D groundMap;
  uniform vec3 lightDirection;
  uniform float nightFill;
  uniform vec3 haze;
  uniform mat3 terrainBasis;
  uniform vec3 grainOrigin;
  uniform float altitudeKm;
  uniform vec4 parkedShip;
  ${terrainVaryings('in')}
  ${globeMapping}
  ${globeSampling}
  ${groundDetailShader}
  #ifdef AIR
    ${airShader}
  #else
    uniform float radiusKm;
  #endif
  #ifdef ROCKY
    ${rockyShading}
  #else
    uniform sampler2D nightMap;
    uniform sampler2D clouds;
    uniform float cloudShift;
    uniform vec3 localSun;
    uniform float cloudRadiusRatio;
    ${earthRuggednessShader}
  #endif
  #ifdef OCEAN
    uniform sampler2D waterMap;
    uniform float shoreScaleKm;
  #endif
  #ifdef WATER
    uniform vec3 waterTint;
    ${waterShader}
  #endif

  float contactShade() {
    if (parkedShip.w == 0.0) return 1.0;
    vec3 offsetMeters = (parkedShip.xyz + toViewer) * 1000.0;
    return mix(0.42, 1.0, smoothstep(0.5, 15.0, dot(offsetMeters, offsetMeters)));
  }

  vec3 groundTexture(vec3 local, vec3 mean, float footprintKm) {
    vec3 tile = grainOrigin + groundOffset * ${glslNumber(groundTilesPerKm)};
    vec3 axis = abs(local);
    vec2 coords = axis.y > max(axis.x, axis.z) ? tile.xz : axis.x > axis.z ? tile.yz : tile.xy;
    vec2 dx = dFdx(coords);
    vec2 dy = dFdy(coords);
    vec2 turned = vec2(coords.x - coords.y, coords.x + coords.y) / 16.0;
    vec2 turnedDx = vec2(dx.x - dx.y, dx.x + dx.y) / 16.0;
    vec2 turnedDy = vec2(dy.x - dy.y, dy.x + dy.y) / 16.0;
    vec3 broad = textureGrad(groundMap, turned, turnedDx, turnedDy).rgb / mean;
    vec3 ratio = mix(vec3(1.0), broad, 0.5);
    if (footprintKm > 0.0015) return ratio;
    vec3 fine = textureGrad(groundMap, coords, dx, dy).rgb / mean;
    return ratio * mix(vec3(1.0), fine, 0.65 * (1.0 - smoothstep(0.0008, 0.0015, footprintKm)));
  }

  void main() {
    float distanceKm = length(toViewer);
    vec3 n = normalize(worldNormal);
    vec3 v = toViewer / distanceKm;
    vec3 local = normalize(localNormal);
    vec2 uv = globeUV(local);
    vec2 uvDx = wrappedGradient(dFdx(uv));
    vec2 uvDy = wrappedGradient(dFdy(uv));
    vec4 albedo = textureGrad(dayMap, uv, uvDx, uvDy);
    vec3 ground = albedo.rgb;
    float footprintKm = max(sqrt(length(dFdx(groundOffset)) * length(dFdy(groundOffset))), 1e-7);

    vec3 slope = baseSlope;
    float base = baseElevation;
    float wide = smoothstep(12.0, 60.0, distanceKm);
    if (wide > 0.0) {
      vec4 terrain = textureLod(reliefMap, uv, 0.0);
      slope = mix(slope, globeSlope(local, terrain), wide);
      base = mix(base, globeElevation(terrain), wide);
    }

    vec3 coarseSlope = vec3(0.0);
    vec2 coarse = vec2(0.0);
    float mottle = 0.0;
    float texelsPerPixel = footprintKm * ${glslNumber(detailVolumeSize * .7)};
    for (int layer = 0; layer < ${coarseLayers}; layer++) {
      float lod = log2(texelsPerPixel / layerSpan[layer]);
      if (lod > 3.5) break;
      if (layerSlope[layer] == 0.0) continue;
      vec4 texel = textureLod(detailVolume, layerOrigin[layer] + groundOffset / layerSpan[layer], max(lod, 0.0)) * 2.0 - 1.0;
      float resolved = 1.0 - smoothstep(2.0, 3.5, lod);
      if (layer == 0) coarse.x = texel.r;
      if (layer == 1) coarse.y = texel.r;
      float shaping = mix(1.0, -clamp(texel.r * 12.0, -1.0, 1.0), layerRidge);
      coarseSlope += texel.gba * (${glslNumber(gradientRange)} * layerSlope[layer] * shaping * resolved);
      mottle += texel.r * resolved * 0.7;
    }

    float land = 1.0;
    float shore = 0.5;
    #ifdef OCEAN
      vec2 water = textureLod(waterMap, uv, 0.0).rg;
      shore = mix(vertexShore, shoreSignal(water.r, coarse), smoothstep(8.0, 24.0, distanceKm));
      float shoreEdge = max(fwidth(shore), 1e-6);
      land = smoothstep(-shoreEdge, shoreEdge, shore);
    #endif

    float sunHeight = dot(n, lightDirection);
    float sunUp = smoothstep(-0.03, 0.05, sunHeight);
    vec3 sunTint = vec3(1.0);
    vec3 skyFill = vec3(0.015);
    #ifdef AIR
      float daylight = airDaylight(sunHeight);
      sunTint = mix(airDusk, vec3(1.0), smoothstep(0.0, 0.34, sunHeight)) * exp(-airDepth * 0.5);
      skyFill = airHorizon * (1.0 - exp(-airDepth * 3.5));
      skyFill = mix(skyFill, vec3(dot(skyFill, vec3(0.3, 0.5, 0.2))), 0.45) * (daylight * 0.5) + 0.012;
    #endif
    float cloudShade = 1.0;
    #ifdef EARTH
      float travel = sqrt(max(sunHeight, 0.0) * max(sunHeight, 0.0) + cloudRadiusRatio * cloudRadiusRatio - 1.0) - max(sunHeight, 0.0);
      vec2 shadowUV = globeUV(normalize(local + localSun * travel));
      shadowUV.x += round(uv.x - shadowUV.x) + cloudShift;
      cloudShade = 1.0 - 0.45 * smoothstep(0.2, 0.92, textureGrad(clouds, shadowUV, uvDx, uvDy).b);
    #endif
    vec3 color = vec3(0.0);
    vec3 nightGround = albedo.rgb;
    vec3 nightNormal = n;

    if (land > 0.0) {
      vec3 layered = coarseSlope;
      float factor = crestFactor(coarse);
      for (int layer = ${coarseLayers}; layer < ${layerCount}; layer++) {
        float lod = log2(texelsPerPixel / layerSpan[layer]);
        if (lod > 3.5) break;
        if (layerSlope[layer] == 0.0) continue;
        vec4 texel = textureLod(detailVolume, layerOrigin[layer] + groundOffset / layerSpan[layer], max(lod, 0.0)) * 2.0 - 1.0;
        float resolved = 1.0 - smoothstep(2.0, 3.5, lod);
        float shaping = mix(1.0, -clamp(texel.r * 12.0, -1.0, 1.0), layerRidge);
        layered += texel.gba * (${glslNumber(gradientRange)} * layerSlope[layer] * shaping * factor * resolved);
        mottle += texel.r * resolved * (layer < 5 ? 1.4 : 0.5);
      }
      #ifdef ROCKY
        layered = (layered + reliefSlope(local, footprintKm)) * detailMix.y;
      #else
        layered *= earthRuggedness(base);
      #endif
      #ifdef OCEAN
        layered *= smoothstep(0.01, 0.3, shore);
        slope *= smoothstep(0.0, 0.1, shore);
      #endif
      slope += layered;
      slope -= local * dot(local, slope);
      vec3 surface = normalize(n - terrainBasis * slope);
      #ifdef LUNAR_ELEVATION
        float orbital = smoothstep(80.0, 500.0, altitudeKm);
        if (orbital > 0.0) {
          vec3 dx = dFdx(n), dy = dFdy(n);
          vec3 across = cross(dy, n), up = cross(n, dx);
          float area = dot(dx, across);
          vec3 painted = (across * dFdx(albedo.a) + up * dFdy(albedo.a)) * sign(area) / max(abs(area), 1e-12);
          surface = normalize(mix(surface, n, orbital) - painted * (0.020 * orbital * smoothstep(0.04, 0.40, dot(n, v))));
        }
      #endif

      float luminance = dot(ground, vec3(0.299, 0.587, 0.114));
      #ifdef CLOUD_DECK
        float beneathClouds = 1.0 - smoothstep(35.0, 70.0, altitudeKm);
        ground = mix(ground, vec3(0.25, 0.143, 0.075) * (0.64 + 0.7 * luminance), beneathClouds);
      #endif
      #ifdef VOLCANIC
        ground = max(vec3(0.0), mix(vec3(luminance), ground, 1.1));
      #endif
      float steep = smoothstep(0.12, 0.62, length(slope));
      #ifdef EARTH
        float lowland = 1.0 - smoothstep(20.0, 180.0, altitudeKm);
        ground *= 1.0 + 0.45 * lowland;
        float sand = (1.0 - smoothstep(0.003, 0.010, shore)) * lowland;
        ground = mix(ground, vec3(0.42, 0.34, 0.21), sand * 0.8);
        float snow = smoothstep(0.34, 0.6, luminance);
        ground = mix(ground, vec3(0.17, 0.15, 0.13), steep * 0.75 * lowland * (1.0 - 0.6 * snow));
      #else
        ground *= mix(1.0, 0.72, steep);
      #endif
      ground *= clamp(1.0 + 0.30 * mottle, 0.62, 1.4);
      if (footprintKm < 0.02) {
        vec3 mean = max(textureLod(groundMap, vec2(0.5), 12.0).rgb, vec3(0.02));
        ground *= groundTexture(local, mean, footprintKm);
      }

      vec3 sunlight = sunTint * (1.05 * pow(max(dot(surface, lightDirection), 0.0), 0.8) * sunUp * cloudShade);
      color = ground * (sunlight + skyFill * (0.6 + 0.4 * dot(surface, n)));
      nightGround = ground;
      nightNormal = surface;
      #ifdef EARTH
        if (sunHeight < 0.10 && altitudeKm > 8.0) {
          vec3 lights = max(textureGrad(nightMap, uv, uvDx, uvDy).rgb - vec3(0.012, 0.018, 0.036), 0.0);
          color += lights * vec3(1.0, 0.78, 0.51) * (2.1 * (1.0 - smoothstep(-0.15, 0.10, sunHeight)) * smoothstep(8.0, 120.0, altitudeKm));
        }
      #endif

    }

    #ifdef WATER
      if (land < 1.0) {
        float offshoreKm = max(-shore, 0.0) * shoreScaleKm;
        float calm = mix(0.35, 1.0, smoothstep(0.02, 2.5, offshoreKm)) * (0.92 + 0.5 * coarse.y);
        float variance;
        float crest;
        vec3 waves = waveSlopes(footprintKm, calm, variance, crest);
        waves -= local * dot(local, waves);
        vec3 waterNormal = normalize(n - terrainBasis * waves);
        float facing = max(dot(waterNormal, v), 0.02);
        float spread = sqrt(variance);
        float fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0 * exp(-2.69 * spread)) / (1.0 + 22.7 * pow(spread, 1.5));
        vec3 reflected = reflect(-v, waterNormal);
        float rise = max(dot(reflected, n), 0.0) + 0.6 * spread;
        vec3 skyLight = airLight(airColumn(0.0, min(rise, 1.0)), sunHeight, dot(reflected, lightDirection));
        float deep = smoothstep(0.0, 1.0, offshoreKm / 2.2) * (0.7 + 0.3 * smoothstep(0.004, 0.10, water.g));
        vec3 body = mix(waterTint * vec3(2.6, 3.0, 1.7) + vec3(0.01, 0.03, 0.015), waterTint, sqrt(deep));
        body = mix(body, albedo.rgb, smoothstep(40.0, 500.0, altitudeKm) * 0.85);
        vec3 diffuse = body * (sunTint * sunUp * (0.35 + 0.65 * max(sunHeight, 0.0)) + skyFill * 2.0);
        diffuse += waterTint * vec3(1.2, 2.6, 1.6) * (max(crest, 0.0) * 6.0 * daylight);
        vec3 halfway = normalize(lightDirection + v);
        float cosine = max(dot(waterNormal, halfway), 1e-3);
        float cosineSquared = cosine * cosine;
        float tangentSquared = (1.0 - cosineSquared) / cosineSquared;
        float glint = exp(-tangentSquared / (2.0 * variance)) / (25.1327 * variance * cosineSquared * cosineSquared * facing);
        float glintFresnel = 0.02 + 0.98 * pow(1.0 - max(dot(halfway, v), 0.0), 5.0);
        vec3 sea = diffuse * (1.0 - fresnel) + skyLight * fresnel
                 + sunTint * (min(glint * glintFresnel, 3.5) * sunUp);
        #ifdef EARTH
          sea *= mix(1.0, cloudShade, 0.7);
        #endif
        float foamBand = 1.0 - smoothstep(0.0, 0.035, offshoreKm + crest * 0.5);
        float whitecaps = smoothstep(0.044, 0.056, crest) * calm * 0.35;
        float foam = clamp((foamBand * smoothstep(-0.02, 0.03, crest) + whitecaps), 0.0, 1.0) * (1.0 - smoothstep(0.004, 0.03, footprintKm));
        sea = mix(sea, vec3(0.78, 0.82, 0.84) * (sunTint * (0.85 * max(sunHeight, 0.0) * cloudShade) + skyFill * 1.6), foam * 0.85);
        color = mix(sea, color, land);
      }
    #endif
    #ifdef MAGMA
      if (land < 1.0) {
        float seams = 1.0 - smoothstep(0.0, 0.16, abs(coarse.y));
        float glow = seams * 0.5;
        for (int layer = 2; layer < 7; layer++) {
          float lod = log2(texelsPerPixel / layerSpan[layer]);
          if (lod > 3.0) break;
          float value = textureLod(detailVolume, layerOrigin[layer] + groundOffset / layerSpan[layer], max(lod, 0.0)).r * 2.0 - 1.0;
          glow += (1.0 - smoothstep(0.0, 0.09, abs(value))) * 0.34 * (1.0 - smoothstep(1.0, 3.0, lod));
        }
        glow = clamp(glow, 0.0, 1.3);
        vec3 crust = vec3(0.035, 0.026, 0.024) * (sunTint * (max(sunHeight, 0.0) * sunUp) + skyFill) * clamp(1.0 + 0.5 * mottle, 0.4, 1.8);
        vec3 melt = mix(vec3(0.55, 0.05, 0.004), vec3(1.0, 0.42, 0.07), smoothstep(0.35, 1.1, glow)) * glow;
        vec3 lava = mix(crust + melt, albedo.rgb, smoothstep(30.0, 400.0, altitudeKm) * 0.8);
        color = mix(lava, color, land);
      }
    #endif

    #ifdef AIR
      float column = columnToViewer(toViewer, n, surfaceHeight);
      color = color * exp(-airDepth * column) + airLight(column, sunHeight, -dot(v, lightDirection));
      float clarity = pow(dot(exp(-airDepth * column), vec3(0.3, 0.5, 0.2)), 1.5);
      nightGround = mix(albedo.rgb, nightGround, clarity);
      nightNormal = mix(n, nightNormal, clarity);
    #else
      color += haze * (pow(1.0 - max(dot(n, v), 0.0), 3.0) * smoothstep(-0.2, 0.4, sunHeight));
    #endif
    if (nightFill > 0.0) {
      vec3 raking = normalize(lightDirection + n * (0.6 - sunHeight));
      float relief = 0.15 + 0.85 * max(dot(normalize(nightNormal), raking), 0.0);
      nightGround = mix(vec3(dot(nightGround, vec3(0.299, 0.587, 0.114))), nightGround, 0.6) * vec3(0.82, 0.96, 1.12);
      color += nightGround * (nightFill * relief * (1.0 - smoothstep(-0.05, 0.20, sunHeight)));
    }
    color *= contactShade();
    pixel = vec4(encoded(color), 1.0);
  }
`;

export const skyVertex = `${vertexHeader}
  uniform bool nearSide;
  out vec3 shellPoint;
  out vec3 shellNormal;
  out vec3 toViewer;
  void main() {
    shellPoint = position;
    shellNormal = mat3(modelMatrix) * position;
    toViewer = -(modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    float shellRadius = length(modelMatrix[0].xyz);
    vec3 center = modelViewMatrix[3].xyz;
    float depthKm = nearSide ? max(-center.z - shellRadius, 0.5 * (length(center) - shellRadius)) : length(center) + shellRadius;
    gl_Position.z = gl_Position.w * logarithmicDepth(depthKm);
  }
`;

export const skyFragment = `${fragmentHeader}
  uniform vec3 lightDirection;
  uniform float shellRadiusKm;
  uniform float groundDipKm;
  in vec3 shellPoint;
  in vec3 toViewer;
  ${airShader}
  void main() {
    vec3 ray = -normalize(toViewer);
    float upward = dot(cameraUp, ray);
    vec3 nearest = shellPoint - ray * dot(shellPoint, ray);
    float perigeeKm = length(nearest) * shellRadiusKm;
    float pixelKm = fwidth(perigeeKm);
    float column;
    float fade = 1.0;
    if (upward < 0.0) {
      if (perigeeKm + pixelKm < radiusKm - groundDipKm) discard;
      column = 2.0 * airColumn(max(perigeeKm - radiusKm, 0.0), 0.0) - airColumn(cameraHeightKm, -upward);
      fade = smoothstep(0.15, 1.6, (shellRadiusKm - perigeeKm) / airScaleKm);
    } else {
      column = airColumn(cameraHeightKm, upward);
      nearest = cameraUp * (radiusKm + cameraHeightKm) + ray * (2.0 * airScaleKm);
    }
    column = max(column, 0.0) * fade;
    float sunHeight = dot(normalize(nearest), lightDirection);
    vec3 light = airLight(column, sunHeight, dot(ray, lightDirection));
    float cover = dot(1.0 - exp(-airDepth * column), vec3(0.3, 0.5, 0.2)) * (0.3 + 0.7 * airDaylight(sunHeight));
    float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
    pixel = vec4(max(encoded(light) + grain / 255.0, 0.0), cover);
  }
`;

export const cloudFragment = `${fragmentHeader}
  uniform sampler2D clouds;
  uniform sampler3D cloudVolume;
  uniform float cloudShift;
  uniform float cloudHeightKm;
  uniform vec3 lightDirection;
  in vec3 shellPoint;
  in vec3 shellNormal;
  in vec3 toViewer;
  ${globeMapping}
  ${airShader}

  void main() {
    vec3 n = normalize(shellNormal);
    vec3 v = normalize(toViewer);
    float upward = -dot(cameraUp, v);
    if (upward < 0.0 && cameraHeightKm < cloudHeightKm
        && length(cross(n, v)) * (radiusKm + cloudHeightKm) < radiusKm - 1.0) discard;
    vec3 local = normalize(shellPoint);
    vec2 uv = globeUV(local);
    float coverage = textureGrad(clouds, uv + vec2(cloudShift, 0.0), wrappedGradient(dFdx(uv)), wrappedGradient(dFdy(uv))).b;
    vec3 pointKm = local * radiusKm;
    float footprintKm = max(sqrt(length(dFdx(pointKm)) * length(dFdy(pointKm))), 1e-5);
    float noise = 0.0;
    float amplitude = 0.55;
    float spanKm = 190.0;
    for (int octave = 0; octave < 4; octave++) {
      float lod = log2(footprintKm * ${detailVolumeSize}.0 / spanKm);
      if (lod > 3.0) break;
      noise += (textureLod(cloudVolume, pointKm / spanKm + 0.37 * float(octave), max(lod, 0.0)).r * 2.0 - 1.0)
             * amplitude * (1.0 - smoothstep(1.5, 3.0, lod));
      amplitude *= 0.62;
      spanKm *= 0.27;
    }
    float density = smoothstep(0.2, 0.92, coverage + noise * 0.55 * smoothstep(0.04, 0.35, coverage) * (1.15 - coverage));
    float slant = max(abs(dot(n, v)), 0.27);
    float opacity = 1.0 - exp(-2.6 * density / slant);
    float sunHeight = dot(n, lightDirection);
    float sunlit = smoothstep(-0.055, 0.14, sunHeight);
    float reflected = 0.24 + 0.73 * pow(max(sunHeight, 0.0), 0.56);
    float beneath = step(cameraHeightKm, cloudHeightKm);
    float forward = pow(max(-dot(v, lightDirection), 0.0), 5.0);
    float shade = mix(0.75 + density * 0.25, mix(1.0, 0.52, density) + 0.4 * forward * (1.0 - density), beneath);
    vec3 tint = mix(airDusk, vec3(1.0), smoothstep(0.0, 0.3, sunHeight));
    vec3 color = vec3(0.004, 0.006, 0.012)
      + vec3(0.88, 0.93, 1.0) * tint * (sunlit * reflected * shade)
      + airDusk * (0.40 * smoothstep(-0.06, 0.04, sunHeight) * (1.0 - sunlit) * (0.4 + 0.6 * forward));
    float column = columnToViewer(toViewer, n, cloudHeightKm);
    color = color * exp(-airDepth * column) + airLight(column, sunHeight, -dot(v, lightDirection));
    pixel = vec4(encoded(color), opacity * smoothstep(0.5, 9.0, length(toViewer)));
  }
`;
