import { worlds as catalog, worldOrder, mapFile, worldAsset } from './world-catalog.js';
import { surfaceOrientation } from './world-orientation.js';
import * as THREE from './vendor/three.module.min.js';
import { atmosphereScales, bodies, firstContact, galacticNorth, galacticRotation, lightSource } from './flight.js';
import { ASTRONOMICAL_UNIT, PARSEC } from './ephemeris.js';
import { createBlackHole } from './black-hole.js';
import { createGalaxy } from './galaxy.js';
import { createShip, shipModelKmPerUnit } from './ship.js';
import { earthElevationOffset, earthReliefBands, earthTerrainHeight, earthTerrainWidth } from './earth-terrain.js';
import { createSurfaceMesh, cubeFaceShader, morphStart, morphEnd, terrainSegments } from './surface-mesh.js';

import { amplitudeCellKm, amplitudeRange, blendCellKm, crossRotation, crossSpanKm, detailSpanKm, rockyKeys } from './rocky-terrain.js';
import { createCometEffects } from './comet.js';

const WARP_FIELD_SIZE = 640;

const glslNumber = value => value.toFixed(6);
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
    point += 4096.0;
    vec3 base = floor(point);
    vec3 f = point - base;
    f = f * f * (3.0 - 2.0 * f);
    uvec3 cell = uvec3(base);
    float bottom = mix(mix(cellHash(cell, salt), cellHash(cell + uvec3(1, 0, 0), salt), f.x),
                       mix(cellHash(cell + uvec3(0, 1, 0), salt), cellHash(cell + uvec3(1, 1, 0), salt), f.x), f.y);
    float top = mix(mix(cellHash(cell + uvec3(0, 0, 1), salt), cellHash(cell + uvec3(1, 0, 1), salt), f.x),
                    mix(cellHash(cell + uvec3(0, 1, 1), salt), cellHash(cell + uvec3(1, 1, 1), salt), f.x), f.y);
    return mix(bottom, top, f.z);
  }

  vec2 detailVariation(vec3 direction, float radiusKm) {
    float blend = smoothstep(0.4, 0.6, cellNoise(direction * (radiusKm / ${glslNumber(blendCellKm)}), 1u));
    float strength = smoothstep(0.2, 0.8, cellNoise(direction * (radiusKm / ${glslNumber(amplitudeCellKm)}), 2u));
    return vec2(blend, ${glslNumber(amplitudeRange[0])} + ${glslNumber(amplitudeRange[1] - amplitudeRange[0])} * strength);
  }
`;
const WARP_TRAIL_SECONDS = .14;

const globeMapping = `
  vec2 globeUV(vec3 normal) {
    return vec2(atan(normal.z, -normal.x) * RECIPROCAL_PI2,
                0.5 + asin(clamp(normal.y, -1.0, 1.0)) * RECIPROCAL_PI);
  }

  vec2 wrappedGradient(vec2 gradient) {
    gradient.x -= round(gradient.x);
    return gradient;
  }
`;

const earthRelief = `
  uniform sampler2D earthTerrainMap;

  float elevationKm(vec4 terrain) {
    return (dot(terrain.rg, vec2(65280.0, 255.0)) - ${earthElevationOffset.toFixed(1)}) * 0.001;
  }

  float landCoverage(float water) {
    return 1.0 - smoothstep(0.25, 0.50, water);
  }
`;

const surfaceVertex = `
  varying vec2 mapUV;
  varying vec3 worldNormal;
  varying vec3 localNormal;
  varying vec3 toViewer;
  #if defined(LANDABLE) && !defined(DISPLACED)
    uniform mat3 surfaceFrame;
    uniform float groundFocus;
  #endif
  #ifdef DISPLACED
    attribute vec4 surfaceTile;
    attribute vec4 surfaceSeams;
    uniform vec3 surfaceFooting;
    uniform vec3 footingDirection;
    uniform vec4 footingCube[6];
    uniform vec2 terrainLod;
  #endif
  #ifdef EARTH_DETAIL
    varying float vertexWater;
  #endif
  #include <common>
  #include <logdepthbuf_pars_vertex>
  #ifdef DISPLACED
    ${globeMapping}
    ${cubeFaceShader}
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

  #endif
  #ifdef EARTH_DETAIL
    ${earthRelief}

    float surfaceElevation(vec3 direction, vec3 basePosition, vec3 radial) {
      vec2 coords = terrainUV(direction);
      vec4 terrain = surfaceSampleAt(earthTerrainMap, coords);
      vertexWater = terrain.b;
      float land = landCoverage(terrain.b);
      float elevation = elevationKm(terrain);
      if (land > 0.0) {
        float relief = ${earthReliefBands.map(({ x, y, z, amplitude }) =>
          `sin(dot(direction, vec3(${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}))) * ${amplitude}`
        ).join(' + ')};
        float ruggedness = 0.22 + 1.98 * smoothstep(0.15, 2.4, elevation);
        elevation = max(min(elevation, 0.0), elevation + relief * ruggedness * land);
      }
      float beachHeight = 0.004 * smoothstep(0.0, 0.04, terrain.b) * (1.0 - smoothstep(0.47, 0.5, terrain.b));
      return elevation * land + beachHeight;
    }
  #endif
  #ifdef ROCKY_DETAIL
    uniform sampler2D reliefMap;
    uniform sampler2D localRelief;
    varying vec3 globalSlope;
    varying vec2 detailMix;
    uniform float radiusKm;
    uniform float elevationOffset;
    ${detailVariationShader}

    float triplanarRelief(vec3 direction, float spanKm, float distanceKm) {
      vec3 tile = direction * (radiusKm / spanKm);
      float samplesPerKm = float(textureSize(localRelief, 0).x) / spanKm;
      float reliefLod = log2(max(1.0, distanceKm * samplesPerKm / ${terrainSegments * morphEnd / 2}));
      vec3 w = direction * direction;
      w *= w;
      w *= w;
      w /= w.x + w.y + w.z;
      return w.x * textureLod(localRelief, tile.yz, reliefLod).r
           + w.y * textureLod(localRelief, tile.zx, reliefLod).r
           + w.z * textureLod(localRelief, tile.xy, reliefLod).r;
    }

    float surfaceElevation(vec3 direction, vec3 basePosition, vec3 radial) {
      vec2 uv = terrainUV(direction);
      vec4 terrain = surfaceSampleAt(reliefMap, uv);
      vec2 gradient = (terrain.ba * 255.0 - 128.0) / 127.0;
      vec3 east = vec3(direction.z, 0, -direction.x) / max(length(direction.xz), 1e-6);
      globalSlope = east * gradient.x + cross(direction, east) * gradient.y;
      float globalKm = (dot(terrain.rg, vec2(65280.0, 255.0)) - elevationOffset) * .001;
      float distanceKm = length(basePosition + radial * globalKm);
      detailMix = detailVariation(direction, radiusKm);
      float near = 0.0;
      float crossing = 0.0;
      if (detailMix.x < 1.0) near = triplanarRelief(direction, ${glslNumber(detailSpanKm)}, distanceKm);
      if (detailMix.x > 0.0) crossing = triplanarRelief(crossRotation * direction, ${glslNumber(crossSpanKm)}, distanceKm);
      return globalKm + mix(near, crossing, detailMix.x) * detailMix.y * .001;
    }
  #endif
  #ifdef DISPLACED
    vec3 displacedPosition(vec2 coords, int face, out vec3 direction) {
      vec3 cube = cubeFace(vec3(coords, 1.0), face);
      float cubeLength = length(cube);
      direction = cube / cubeLength;
      mat3 model = mat3(modelMatrix);
      vec3 radial = normalize(model * direction);
      float footingAxis = dot(footingDirection, cubeFace(vec3(0, 0, 1), face));
      vec3 basePosition = (modelMatrix * vec4(direction, 1.0)).xyz;
      if (footingAxis > 0.25 && terrainLod.x < 0.0004) {
        vec4 footing = footingCube[face];
        vec3 delta = cubeFace(vec3((coords - footing.xy) - footing.zw, 0.0), face);
        float footingLength = 1.0 / footingAxis;
        float lengthChange = dot(cube + footingDirection * footingLength, delta) / (cubeLength + footingLength);
        vec3 fromFooting = (delta - footingDirection * lengthChange) / cubeLength;
        basePosition = surfaceFooting + model * fromFooting;
      }
      return basePosition + radial * surfaceElevation(direction, basePosition, radial);
    }

    vec3 fitTerrainMesh(vec3 point, vec2 coords, int face) {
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
          return point;
        }
      } else {
        if (surfaceTile.z >= terrainLod.y) return point;
        vec3 delta = localNormal - footingDirection;
        float distanceRatioSquared = (terrainLod.x + dot(delta, delta)) * (1.0 + dot(coords, coords))
                                   / (surfaceTile.z * surfaceTile.z);
        blend = smoothstep(${(morphStart ** 2).toFixed(4)}, ${(morphEnd ** 2).toFixed(4)}, distanceRatioSquared);
        if (blend == 0.0) return point;
        float parentStep = surfaceTile.z * ${2 / terrainSegments};
        edge = 2.0 * fract(coords / parentStep) * parentStep;
        if (max(edge.x, edge.y) == 0.0) return point;
        weight = 0.5;
      }
      #ifdef EARTH_DETAIL
        float water = vertexWater;
      #else
        vec3 slope = globalSlope;
        vec2 variation = detailMix;
      #endif
      vec3 unusedDirection;
      vec3 lower = displacedPosition(coords - edge * weight, face, unusedDirection);
      vec3 upper = displacedPosition(coords + edge * (1.0 - weight), face, unusedDirection);
      #ifdef EARTH_DETAIL
        vertexWater = water;
      #else
        globalSlope = slope;
        detailMix = variation;
      #endif
      return mix(point, mix(lower, upper, weight), blend);
    }
  #endif
  void main() {
    mapUV = uv;
    #ifdef DISPLACED
      int face = int(surfaceTile.w);
      vec2 coords = surfaceTile.xy + position.xy * surfaceTile.z;
      vec3 cameraRelative = displacedPosition(coords, face, localNormal);
      worldNormal = normalize(mat3(modelMatrix) * localNormal);
      cameraRelative = fitTerrainMesh(cameraRelative, coords, face);
      toViewer = -cameraRelative;
      gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * cameraRelative, 1.0);
      #include <logdepthbuf_vertex>
    #else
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
    #endif
  }
`;

const cloudSampling = `
  uniform sampler2D clouds;
  uniform float cloudShift;

  float cloudDensity(vec2 coords) {
    float coverage = texture2D(clouds, coords + vec2(cloudShift, 0.0)).b;
    return smoothstep(0.13, 0.92, coverage);
  }
`;

const parkedShipShade = `
  #ifdef DISPLACED
    uniform vec4 parkedShip;
    float contactShade(vec3 toViewer) {
      if (parkedShip.w == 0.0) return 1.0;
      vec3 offsetMeters = (parkedShip.xyz + toViewer) * 1000.0;
      return mix(0.42, 1.0, smoothstep(0.5, 15.0, dot(offsetMeters, offsetMeters)));
    }
  #endif
`;

const surfaceFragment = `
  ${parkedShipShade}
  #if defined(EARTH_DETAIL) || defined(MOON_GRAIN)
    uniform sampler2D closeDetail;
  #endif
  #ifdef MOON_GRAIN
    uniform float moonRadiusKm;
    uniform bool nearGround;
  #endif
  #ifdef EARTH_DETAIL
    uniform float ripplePhase;
    uniform float groundFocus;
    uniform vec3 grainOrigin;
    uniform mat3 terrainBasis;
    varying float vertexWater;
  #endif
  uniform sampler2D dayMap;
  uniform sampler2D nightMap;
  uniform vec3 lightDirection;
  uniform vec3 localSun;
  uniform float cloudRadiusRatio;
  uniform bool hasAtmosphere;
  varying vec2 mapUV;
  varying vec3 worldNormal;
  varying vec3 localNormal;
  varying vec3 toViewer;
  #include <common>
  #include <logdepthbuf_pars_fragment>
  ${cloudSampling}
  ${globeMapping}
  #ifdef EARTH_DETAIL
    ${earthRelief}
  #endif

  void main() {
    #include <logdepthbuf_fragment>
    vec3 n = normalize(worldNormal);
    vec3 v = normalize(toViewer);
    vec3 surface = n;
    vec2 uv = globeUV(normalize(localNormal));
    vec2 uvDx = wrappedGradient(dFdx(uv));
    vec2 uvDy = wrappedGradient(dFdy(uv));
    vec4 surfaceSample = textureGrad(dayMap, uv, uvDx, uvDy);
    vec3 ground = surfaceSample.rgb;
    #ifdef MOON_GRAIN
      if (nearGround) {
        vec3 normal = normalize(localNormal);
        vec3 weights = normal * normal;
        vec3 tile = normal * (moonRadiusKm * 12.0);
        float grain = dot(weights, vec3(texture2D(closeDetail, tile.yz).g,
                                        texture2D(closeDetail, tile.zx).g,
                                        texture2D(closeDetail, tile.xy).g));
        float nearby = 1.0 - smoothstep(0.06, 0.9, length(toViewer));
        ground *= 1.0 + (grain - 0.5) * 0.8 * nearby;
      }
    #endif

    float aerialHaze = 1.0;
    float ocean = 0.0;
    if (hasAtmosphere) {
      #ifdef EARTH_DETAIL
        vec4 terrain = texture2D(earthTerrainMap, uv);
        terrain.b = mix(vertexWater, terrain.b, smoothstep(0.5, 3.0, length(toViewer)));
        float shoreWidth = clamp(fwidth(terrain.b), 0.00018, 0.12);
        ocean = smoothstep(0.5 - shoreWidth, 0.5 + shoreWidth, terrain.b);
        float deepWater = smoothstep(0.01, 0.26, terrain.a);
        vec3 sea = mix(vec3(0.028, 0.19, 0.20), vec3(0.006, 0.040, 0.094), deepWater);
        float nearSurface = 1.0 - smoothstep(0.06, 0.20, groundFocus);
        float coastalLand = smoothstep(0.02, 0.33, terrain.b);
        vec3 shore = mix(vec3(0.16, 0.17, 0.095), vec3(0.47, 0.38, 0.23),
                         smoothstep(0.40, 0.49, terrain.b));
        ground = mix(ground, shore, nearSurface * coastalLand);
        float shallows = 1.0 - smoothstep(0.5, 0.60, terrain.b);
        sea = mix(sea, vec3(0.065, 0.29, 0.29), shallows * nearSurface);
        ground = mix(ground, sea, ocean * mix(0.48, 1.0, nearSurface));
        if (groundFocus < 0.20) {
          float groundDistance = length(toViewer);
          float nearby = 1.0 - smoothstep(0.07, 1.3, groundDistance);
          aerialHaze = mix(1.0, smoothstep(0.08, 22.0, groundDistance), nearSurface);
          vec3 tilePosition = grainOrigin - toViewer * terrainBasis * 15.7;
          vec3 axis = abs(normalize(localNormal));
          vec2 tile = axis.y > max(axis.x, axis.z) ? tilePosition.xz
                    : axis.x > axis.z ? tilePosition.yz : tilePosition.xy;
          float ripple = textureGrad(closeDetail, tile + vec2(ripplePhase, 0.0),
                                     dFdx(tile), dFdy(tile)).r;
          float soil = textureGrad(closeDetail, tile * 4.0, dFdx(tile) * 4.0, dFdy(tile) * 4.0).g;
          vec3 terrainColor = ground * mix(0.55, 1.45, soil);
          ground = mix(ground, mix(terrainColor, sea * (0.72 + 0.56 * ripple), ocean), nearby * nearSurface);
        }
        float geometryLight = 1.0 - smoothstep(0.055, 0.20, groundFocus);
        if (geometryLight < 1.0) {
          float heightRatio = elevationKm(terrain) * landCoverage(terrain.b) / ${bodies.earth.radius.toFixed(1)};
          vec3 dx = dFdx(n), dy = dFdy(n);
          vec3 across = cross(dy, n), up = cross(n, dx);
          float area = dot(dx, across);
          vec3 slope = (across * dFdx(heightRatio) + up * dFdy(heightRatio))
                     * sign(area) / max(abs(area), 1e-14);
          surface = normalize(n - slope * (1.0 - ocean));
        }
        if (geometryLight > 0.0) {
          vec3 terrainNormal = cross(dFdx(toViewer), dFdy(toViewer));
          if (dot(terrainNormal, terrainNormal) > 0.0)
            surface = normalize(mix(surface, normalize(terrainNormal), geometryLight * (1.0 - ocean)));
        }
        float steepness = smoothstep(0.01, 0.16, 1.0 - dot(n, surface));
        float exposed = max(steepness, smoothstep(1.6, 3.8, elevationKm(terrain)) * 0.7);
        ground = mix(ground, vec3(0.24, 0.21, 0.18), exposed * nearSurface * (1.0 - ocean));
      #endif
    }
    #ifdef VOLCANIC
      float brightness = dot(ground, vec3(0.299, 0.587, 0.114));
      ground = max(vec3(0.0), mix(vec3(brightness), ground, 1.1));
    #endif
    float incidence = dot(surface, lightDirection);
    float day = smoothstep(-0.15, 0.19, incidence);
    vec3 color = ground * (0.03 + 1.10 * pow(max(incidence, 0.0), 0.66));
    if (hasAtmosphere) {
      float lowSun = 1.0 - smoothstep(0.0, 0.32, incidence);
      color *= mix(vec3(1.0), vec3(1.0, 0.62, 0.38), lowSun * day);
      vec3 night = textureGrad(nightMap, uv, uvDx, uvDy).rgb;
      vec3 lights = max(night - vec3(0.012, 0.018, 0.036), 0.0);
      color += lights * (1.0 - day) * vec3(1.0, 0.78, 0.51) * 2.1;
      vec3 halfway = normalize(lightDirection + v);
      float facing = max(dot(n, halfway), 0.0);
      float fresnel = 0.04 + 0.96 * pow(1.0 - max(dot(halfway, v), 0.0), 5.0);
      float glint = pow(facing, 260.0) * 1.1 + pow(facing, 45.0) * 0.22 + pow(facing, 10.0) * 0.035;
      color += vec3(1.0, 0.93, 0.80) * glint * (0.35 + fresnel) * ocean * smoothstep(0.0, 0.2, incidence);

      float sunlight = max(incidence, 0.0);
      float travel = sqrt(sunlight * sunlight + cloudRadiusRatio * cloudRadiusRatio - 1.0) - sunlight;
      vec2 shadowUV = globeUV(normalize(normalize(localNormal) + localSun * travel));
      shadowUV.x += round(uv.x - shadowUV.x);
      color *= 1.0 - cloudDensity(shadowUV) * 0.36 * smoothstep(0.0, 0.15, incidence);

      float slant = 1.0 - max(dot(n, v), 0.0);
      vec3 skylight = mix(vec3(0.55, 0.24, 0.10), vec3(0.06, 0.20, 0.62), smoothstep(-0.05, 0.35, incidence));
      float airLit = smoothstep(-0.18, 0.25, incidence) * aerialHaze;
      color = mix(color, skylight * airLit, pow(slant, 2.4) * 0.55 * airLit);
      color += skylight * airLit * (0.012 + 0.05 * pow(slant, 3.8));
    }
    #ifdef DISPLACED
      color *= contactShade(toViewer);
    #endif
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

const cloudFragment = `
  uniform vec3 lightDirection;
  varying vec2 mapUV;
  varying vec3 worldNormal;
  varying vec3 toViewer;
  #include <common>
  #include <logdepthbuf_pars_fragment>
  ${cloudSampling}

  void main() {
    #include <logdepthbuf_fragment>
    vec3 n = normalize(worldNormal);
    vec3 v = normalize(toViewer);
    float density = cloudDensity(mapUV);
    float viewAngle = max(dot(n, v), 0.27);
    float opacity = 1.0 - exp(-2.6 * density / viewAngle);
    float incidence = dot(n, lightDirection);
    float sunlit = smoothstep(-0.055, 0.14, incidence);
    float reflected = 0.24 + 0.73 * pow(max(incidence, 0.0), 0.56);
    float forwardScatter = pow(max(dot(v, -lightDirection), 0.0), 5.0);
    float twilight = smoothstep(-0.06, 0.04, incidence) * (1.0 - sunlit);
    vec3 color = vec3(0.004, 0.006, 0.012)
      + vec3(0.84, 0.91, 1.0) * sunlit * reflected * (0.75 + density * 0.25)
      + vec3(0.42, 0.22, 0.11) * twilight * (0.4 + forwardScatter * 0.6);
    gl_FragColor = vec4(color, opacity);
    #include <colorspace_fragment>
  }
`;

const atmosphereFragment = `
  uniform vec3 lightDirection;
  uniform vec3 dayGlow;
  uniform vec3 duskGlow;
  uniform float glowStrength;
  uniform float nightGlow;
  varying vec3 worldNormal;
  varying vec3 toViewer;
  #ifdef SURFACE_SKY
    uniform vec4 groundSky;
    uniform vec3 zenithColor;
    uniform vec3 horizonColor;
  #endif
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
    float dayWeight = nightGlow + 0.48 * lit;
    float duskWeight = dusk * (0.32 + 0.8 * backlight);
    float shell = 1.0 - smoothstep(0.03, 0.33, rim);
    vec3 glow = (dayGlow * dayWeight + duskGlow * duskWeight) / max(dayWeight + duskWeight, 1e-4);
    float opacity = min(1.0, (dayWeight + duskWeight) * shell * glowStrength);
    #ifdef SURFACE_SKY
      if (groundSky.w > 0.0) {
        float daylight = smoothstep(-0.15, 0.25, dot(groundSky.xyz, lightDirection));
        float horizon = 1.0 - smoothstep(0.0, 0.7, dot(-v, groundSky.xyz));
        #ifdef PLUTO_HAZE
          horizon = exp(-12.0 * max(0.0, dot(-v, groundSky.xyz)));
        #endif
        glow = mix(glow, mix(zenithColor, horizonColor, horizon), groundSky.w);
        opacity = mix(opacity, daylight * 0.72, groundSky.w);
      }
    #endif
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
  float granuleInterior(vec3 p, float phase) {
    vec3 cell = floor(p);
    vec3 inside = fract(p);
    float nearest = 8.0;
    float second = 8.0;
    for (int x = -1; x <= 1; x++) {
      for (int y = -1; y <= 1; y++) {
        for (int z = -1; z <= 1; z++) {
          vec3 offset = vec3(x, y, z);
          vec3 seed = randomVectorAt(cell + offset);
          vec3 center = offset + 0.5 + 0.36 * sin(phase + 6.2831853 * seed);
          float distance = length(center - inside);
          second = distance < nearest ? nearest : min(second, distance);
          nearest = min(nearest, distance);
        }
      }
    }
    return smoothstep(0.0, 0.42, second - nearest);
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
               + granuleInterior(cellPosition * 2.6 + 17.0, time * 0.37) * 0.3 - 0.55;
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
    vec3 limbDarkening = pow(vec3(0.05 + 0.95 * mu), vec3(0.38, 0.66, 1.1));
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
  ${parkedShipShade}
  uniform sampler2D dayMap;
  uniform vec3 lightDirection;
  uniform vec3 localSun;
  uniform vec3 haze;
  uniform float polarRatio;
  #ifdef ROCKY_DETAIL
    uniform sampler2D groundMap;
    uniform sampler2D localRelief;
    varying vec3 globalSlope;
    varying vec2 detailMix;
    uniform float radiusKm;
    uniform mat3 terrainBasis;
    uniform vec3 grainOrigin;
    uniform float groundFocus;
    uniform float altitudeKm;
    ${crossRotationShader}

    vec3 triplanarSlope(vec3 direction, float spanKm, float footprintKm) {
      vec3 tile = direction * (radiusKm / spanKm);
      float lod = log2(max(1.0, footprintKm * float(textureSize(localRelief, 0).x) / spanKm));
      vec3 w = direction * direction;
      w *= w;
      w *= w;
      w /= w.x + w.y + w.z;
      vec2 yz = textureLod(localRelief, tile.yz, lod).gb;
      vec2 zx = textureLod(localRelief, tile.zx, lod).gb;
      vec2 xy = textureLod(localRelief, tile.xy, lod).gb;
      return (w.x * vec3(0, yz) + w.y * vec3(zx.y, 0, zx.x) + w.z * vec3(xy, 0)) * (${glslNumber(detailSpanKm)} / spanKm);
    }
  #endif
  varying vec3 worldNormal;
  varying vec3 localNormal;
  varying vec3 toViewer;
  #include <common>
  #include <logdepthbuf_pars_fragment>
  ${globeMapping}
  #ifdef RINGED
    ${ringSampling}
  #endif
  #ifdef PLUTO_ICE
    vec3 frostSample(vec3 tile, vec3 weights) {
      return weights.x * texture2D(groundMap, tile.yz).rgb
           + weights.y * texture2D(groundMap, tile.zx).rgb
           + weights.z * texture2D(groundMap, tile.xy).rgb;
    }
  #endif

  void main() {
    #include <logdepthbuf_fragment>
    vec3 n = normalize(worldNormal);
    vec3 v = normalize(toViewer);
    vec3 local = normalize(localNormal);
    vec2 uv = globeUV(local);
    vec4 albedo = textureGrad(dayMap, uv, wrappedGradient(dFdx(uv)), wrappedGradient(dFdy(uv)));
    vec3 ground = albedo.rgb;
    vec3 surface = n;
    #ifdef ROCKY_DETAIL
      surface = normalize(n - terrainBasis * globalSlope);
    #endif
    #ifdef LUNAR_ELEVATION
      vec3 dx = dFdx(n), dy = dFdy(n);
      vec3 across = cross(dy, n), up = cross(n, dx);
      float area = dot(dx, across);
      vec3 slope = (across * dFdx(albedo.a) + up * dFdy(albedo.a))
                 * sign(area) / max(abs(area), 1e-12);
      float relief = 0.020 * smoothstep(.1, .4, groundFocus) * smoothstep(0.04, 0.40, dot(n, v));
      surface = normalize(mix(surface, n, smoothstep(.1, .4, groundFocus)) - slope * relief);
    #endif
    #ifdef ROCKY_DETAIL
      float footprintKm = length(fwidth(local)) * radiusKm;
      float detailLod = log2(max(1.0, footprintKm * float(textureSize(localRelief, 0).x) / ${glslNumber(detailSpanKm)}));
      float detailShade = 1.0 - smoothstep(3.0, 5.0, detailLod);
      if (detailShade > 0.0) {
        vec3 nearSlope = vec3(0.0);
        vec3 crossSlope = vec3(0.0);
        if (detailMix.x < 1.0) nearSlope = triplanarSlope(local, ${glslNumber(detailSpanKm)}, footprintKm);
        if (detailMix.x > 0.0) crossSlope = transpose(crossRotation) * triplanarSlope(crossRotation * local, ${glslNumber(crossSpanKm)}, footprintKm);
        vec3 slope = mix(nearSlope, crossSlope, detailMix.x) * detailMix.y;
        slope -= local * dot(local, slope);
        surface = normalize(surface - terrainBasis * slope * detailShade);
      }
      if (altitudeKm < 32.0) {
        float distanceKm = length(toViewer);
        if (distanceKm < 6.0) {
          vec3 tile = grainOrigin - toViewer * terrainBasis * 36.0;
          float close = 1.0 - smoothstep(.08, 6.0, distanceKm);
          #ifdef PLUTO_ICE
            vec3 weights = pow(abs(local), vec3(8.0));
            weights /= weights.x + weights.y + weights.z;
            vec3 plates = frostSample(tile / 16.0, weights);
            vec3 grains = frostSample(tile, weights);
            vec3 soil = plates * (.8 + .5 * grains);
            vec3 regionalColor = mix(ground * 1.65, vec3(.79, .84, .89),
                                     smoothstep(.19, .60, dot(ground, vec3(.299, .587, .114))));
            ground = mix(ground, regionalColor * (.25 + 1.45 * soil), close);
          #else
            vec3 axis = abs(local);
            vec2 coords = axis.y > max(axis.x, axis.z) ? tile.xz : axis.x > axis.z ? tile.yz : tile.xy;
            vec2 crossTile = vec2(-coords.y + coords.x, coords.x + coords.y);
            vec3 broad = textureLod(groundMap, crossTile / 32.0, 4.0).rgb;
            vec3 fine = texture2D(groundMap, coords + broad.rg * 3.0).rgb;
            vec3 soil = mix(fine, broad, smoothstep(.015, .30, distanceKm));
            #ifdef MAP_TINTED_GROUND
              vec3 soilMean = textureLod(groundMap, vec2(.5), 12.0).rgb;
              ground = mix(ground, ground * soil / max(soilMean, vec3(.02)), close);
            #else
              vec3 regionalTint = mix(vec3(1.0), ground / max(dot(ground, vec3(.299, .587, .114)), .035), .35);
              ground = mix(ground, soil * regionalTint * (.70 + .60 * dot(ground, vec3(.299, .587, .114))), close);
            #endif
          #endif
        }
      }
      #ifdef VENUS_SURFACE
        float beneathClouds = 1.0 - smoothstep(35.0, 70.0, altitudeKm);
        vec3 basalt = vec3(.25, .143, .075) * (.64 + .7 * dot(ground, vec3(.299, .587, .114)));
        ground = mix(ground, basalt, beneathClouds * smoothstep(.15, 3.0, length(toViewer)));
      #endif
    #endif
    float incidence = dot(surface, lightDirection);
    #ifdef VOLCANIC
      float brightness = dot(ground, vec3(0.299, 0.587, 0.114));
      ground = max(vec3(0.0), mix(vec3(brightness), ground, 1.1));
    #endif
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
    #ifdef VENUS_SURFACE
      float daylight = smoothstep(-.2, .4, dot(n, lightDirection));
      float mist = .48 * smoothstep(.4, 14.0, length(toViewer));
      color = mix(color, mix(color * .75 + ground * .25 * daylight, vec3(.38, .20, .075) * daylight, mist), beneathClouds);
    #endif
    #ifdef DISPLACED
      color *= contactShade(toViewer);
    #endif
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

const BLACK_HOLE_DISK_TILT = THREE.MathUtils.degToRad(50);
const MAX_CORONA_DISTANCE_KM = 2000 * ASTRONOMICAL_UNIT;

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
  renderer.setClearColor(0x03050b);

  const scene = new THREE.Scene();
  const sky = new THREE.Scene();
  const shipScene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(54, 1, .0005, 1e15);
  const skyCamera = new THREE.PerspectiveCamera(54, 1, 1, 2000);
  const compactGalaxy = Math.min(viewport.clientWidth, viewport.clientHeight) <= 600 || navigator.deviceMemory <= 4;
  const galaxy = createGalaxy(renderer, {
    center: bodies['sgr-a'], sun: bodies.sun, north: galacticNorth, rotation: galacticRotation, compact: compactGalaxy,
  });
  const worldCameras = [camera, skyCamera, galaxy.camera];
  const shipCamera = new THREE.PerspectiveCamera(42, 1, .012, 30);
  const reportLoad = (fraction, stage) => document.dispatchEvent(new CustomEvent('loadprogress', { detail: { fraction, stage } }));
  const yieldToBrowser = () => new Promise(resolve => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => resolve();
    channel.port2.postMessage(null);
  });
  const safariVersion = /Version\/(\d+).*Safari/.exec(navigator.userAgent)?.[1];
  const firefoxVersion = /Firefox\/(\d+)/.exec(navigator.userAgent)?.[1];
  const decodesOffThread = typeof createImageBitmap !== 'undefined' && !(safariVersion < 17) && !(firefoxVersion < 98);
  const textureLoader = decodesOffThread
    ? new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none' })
    : new THREE.TextureLoader();
  let texturesLoaded = 0;
  let texturesRequested = 0;
  const texture = async (name, colorSpace = THREE.SRGBColorSpace) => {
    let map;
    texturesRequested++;
    try {
      const loaded = await textureLoader.loadAsync(new URL('./assets/' + name, import.meta.url).href);
      if (decodesOffThread) {
        map = new THREE.Texture(loaded);
        map.flipY = false;
        map.needsUpdate = true;
      } else {
        map = loaded;
      }
    } catch (error) {
      throw new Error('Could not load scene texture ' + name, { cause: error });
    }
    texturesLoaded++;
    reportLoad(.05 + .35 * texturesLoaded / texturesRequested, 'Loading textures');
    map.colorSpace = colorSpace;
    map.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
    return map;
  };
  const texturedPlanetKeys = worldOrder.filter(key => key !== 'earth' && catalog[key].orbit && !catalog[key].lockedTo);
  const lockedKeys = worldOrder.filter(key => catalog[key].parent || catalog[key].lockedTo);
  const compactMaps = Math.min(viewport.clientWidth, viewport.clientHeight) <= 600
    || navigator.deviceMemory <= 4 || renderer.capabilities.maxTextureSize < 4096;
  const globeTexture = key => texture((!compactMaps && catalog[key].detailMap) || mapFile(key));
  let earthDay, earthNight, clouds, ringMap, planetMaps, lockedMaps, groundMaps;
  reportLoad(.05, 'Loading textures');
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
  reportLoad(.42, 'Building the scene');
  await yieldToBrowser();
  const stars = createStarPoints();
  const galacticCenter = new THREE.Vector3().subVectors(bodies['sgr-a'].position, bodies.sun.position).normalize();
  stars.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
    galacticCenter, galacticNorth, new THREE.Vector3().crossVectors(galacticCenter, galacticNorth)));
  const warpStars = createWarpStars();
  sky.add(stars, warpStars);

  for (const map of [clouds, earthDay, earthNight, ...planetMaps, ...lockedMaps]) map.wrapS = THREE.RepeatWrapping;
  const geometry = new THREE.SphereGeometry(1, 128, 96);
  const cloudRadiusRatio = (bodies.earth.radius + 12) / bodies.earth.radius;
  const cloudShift = { value: 0 };
  const earthSun = { value: bodies.sun.position.clone().normalize() };
  const localSun = { value: new THREE.Vector3() };
  const inverseEarthRotation = new THREE.Quaternion();
  const tileSize = 128;
  const detailPixels = new Uint8Array(tileSize * tileSize * 2);
  const soilNoise = new Uint8Array(tileSize * tileSize);
  let seed = 41;
  for (let i = 0; i < soilNoise.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    soilNoise[i] = seed >>> 24;
  }
  function soilAt(x, y, spacing) {
    const left = x - x % spacing;
    const top = y - y % spacing;
    const right = (left + spacing) % tileSize;
    const bottom = (top + spacing) % tileSize;
    const u = THREE.MathUtils.smoothstep(x - left, 0, spacing);
    const v = THREE.MathUtils.smoothstep(y - top, 0, spacing);
    const a = THREE.MathUtils.lerp(soilNoise[top * tileSize + left], soilNoise[top * tileSize + right], u);
    const b = THREE.MathUtils.lerp(soilNoise[bottom * tileSize + left], soilNoise[bottom * tileSize + right], u);
    return THREE.MathUtils.lerp(a, b, v);
  }
  for (let y = 0; y < tileSize; y++) {
    for (let x = 0; x < tileSize; x++) {
      const u = x * 2 * Math.PI / tileSize;
      const v = y * 2 * Math.PI / tileSize;
      const offset = (y * tileSize + x) * 2;
      detailPixels[offset] = 128 + 75 * Math.sin(4 * u + v + Math.sin(2 * v))
        + 50 * Math.sin(7 * u - 2 * v + Math.cos(u + v));
      detailPixels[offset + 1] = .45 * soilAt(x, y, 16) + .35 * soilAt(x, y, 4) + .2 * soilNoise[offset / 2];
    }
  }
  const closeDetail = new THREE.DataTexture(detailPixels, tileSize, tileSize, THREE.RGFormat);
  closeDetail.wrapS = closeDetail.wrapT = THREE.RepeatWrapping;
  closeDetail.magFilter = THREE.LinearFilter;
  closeDetail.minFilter = THREE.LinearMipmapLinearFilter;
  closeDetail.generateMipmaps = true;
  closeDetail.needsUpdate = true;
  function makeSurface(map, hasAtmosphere, extraDefines = {}) {
    return new THREE.ShaderMaterial({
      defines: { LANDABLE: 1, ...extraDefines },
      uniforms: {
        groundFocus: { value: 1 }, surfaceFrame: { value: new THREE.Matrix3() },
        dayMap: { value: map }, nightMap: { value: earthNight }, clouds: { value: clouds },
        cloudShift, hasAtmosphere: { value: hasAtmosphere },
        lightDirection: hasAtmosphere ? earthSun : { value: new THREE.Vector3() },
        localSun, cloudRadiusRatio: { value: cloudRadiusRatio },
      },
      vertexShader: surfaceVertex, fragmentShader: surfaceFragment,
    });
  }
  function makeTerrainMesh(body, terrain, material) {
    const surface = createSurfaceMesh(1 + terrain.minimumHeight / body.radius, 1 + terrain.maximumHeight / body.radius);
    const { uniforms } = material;
    uniforms.surfaceFooting = { value: new THREE.Vector3() };
    uniforms.footingDirection = { value: new THREE.Vector3() };
    uniforms.footingCube = { value: surface.footing };
    uniforms.terrainLod = { value: surface.lod };
    uniforms.terrainBasis = { value: new THREE.Matrix3() };
    uniforms.grainOrigin = { value: new THREE.Vector3() };
    const mesh = new THREE.Mesh(surface.geometry, material);
    mesh.userData.terrain = terrain;
    mesh.userData.surfaceMesh = surface;
    return mesh;
  }
  const earth = makeTerrainMesh(bodies.earth, earthTerrain, makeSurface(earthDay, true, { EARTH_DETAIL: 1, DISPLACED: 1 }));
  const parkedShip = { value: new THREE.Vector4(0, 0, 0, 0) };
  earth.material.uniforms.parkedShip = parkedShip;
  const earthTerrainMap = new THREE.DataTexture(earthTerrain.pixels, earthTerrainWidth, earthTerrainHeight);
  earthTerrainMap.wrapS = THREE.RepeatWrapping;
  earthTerrainMap.magFilter = earthTerrainMap.minFilter = THREE.LinearFilter;
  earthTerrainMap.needsUpdate = true;
  earth.material.uniforms.earthTerrainMap = { value: earthTerrainMap };
  earth.material.uniforms.closeDetail = { value: closeDetail };
  earth.material.uniforms.ripplePhase = { value: 0 };
  const cloudLayer = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: { clouds: { value: clouds }, cloudShift, lightDirection: earthSun },
    vertexShader: surfaceVertex, fragmentShader: cloudFragment,
    transparent: true, depthWrite: false,
  }));
  cloudLayer.scale.setScalar(bodies.earth.radius * cloudRadiusRatio);
  cloudLayer.renderOrder = 1;
  scene.add(cloudLayer);
  function makeMoonSurface(map, body, defines) {
    const material = makeSurface(map, false, { MOON_GRAIN: 1, ...defines });
    material.uniforms.closeDetail = { value: closeDetail };
    material.uniforms.moonRadiusKm = { value: body.radius };
    material.uniforms.nearGround = { value: false };
    return material;
  }
  const rockyMaps = [];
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
        pixels[index] = THREE.DataUtils.toHalfFloat(heights[row + x]);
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
    const terrain = terrains.get(body);
    const groundMap = groundMaps[rockyKeys.indexOf(key)];
    groundMap.wrapS = groundMap.wrapT = THREE.RepeatWrapping;
    return makeTerrainMesh(body, terrain, new THREE.ShaderMaterial({
      defines: { LANDABLE: 1, DISPLACED: 1, ROCKY_DETAIL: 1, ...(key === 'pluto' && { PLUTO_ICE: 1 }), ...(body.terrain.cloudDeck && { VENUS_SURFACE: 1 }), ...(body.terrain.elevationAlpha && { LUNAR_ELEVATION: 1 }), ...(body.volcanicSurface && { VOLCANIC: 1 }), ...(body.terrain.groundTint === 'map' && { MAP_TINTED_GROUND: 1 }) },
      uniforms: {
        groundFocus: { value: 1 },
        parkedShip, altitudeKm: { value: 0 }, radiusKm: { value: body.radius }, dayMap: { value: dayMap },
        elevationOffset: { value: terrain.globe.elevationOffset },
        reliefMap: { value: reliefTexture(terrain.globe, false, body.radius) },
        localRelief: { value: reliefTexture(terrain.detail, true) },
        groundMap: { value: groundMap }, lightDirection: { value: sunward },
        haze: { value: new THREE.Vector3(...(body.haze ?? [0, 0, 0])) },
      },
      vertexShader: surfaceVertex, fragmentShader: planetFragment,
    }));
  }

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
  const blackHoles = worldOrder.filter(key => catalog[key].blackHole)
    .map(key => {
      const towardSun = new THREE.Vector3().subVectors(bodies.sun.position, bodies[key].position).projectOnPlane(galacticNorth).normalize();
      const diskAxis = galacticNorth.clone().multiplyScalar(Math.cos(BLACK_HOLE_DISK_TILT)).addScaledVector(towardSun, Math.sin(BLACK_HOLE_DISK_TILT));
      return { key, lens: createBlackHole(bodies[key], diskAxis) };
    });
  const lowerAtmospheres = [];
  function makeAtmosphere(key, lightDirection) {
    const glow = catalog[key].atmosphere;
    const sky = glow.sky;
    const skyUniforms = sky ? {
      groundSky: { value: new THREE.Vector4(0, 0, 0, 0) },
      zenithColor: { value: new THREE.Vector3(...sky[0]) }, horizonColor: { value: new THREE.Vector3(...sky[1]) },
    } : {};
    if (sky) lowerAtmospheres.push({ key, groundSky: skyUniforms.groundSky.value, light: lightDirection.value, from: sky[2], to: sky[3] });
    return new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      defines: sky ? { SURFACE_SKY: 1, ...(key === 'pluto' && { PLUTO_HAZE: 1 }) } : {},
      uniforms: {
        ...skyUniforms, lightDirection, glowStrength: { value: glow.strength }, nightGlow: { value: glow.night ?? 0 },
        dayGlow: { value: new THREE.Vector3(...glow.day) }, duskGlow: { value: new THREE.Vector3(...glow.dusk) },
      },
      vertexShader: surfaceVertex, fragmentShader: atmosphereFragment,
      side: THREE.BackSide, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
  }
  const atmosphere = makeAtmosphere('earth', earthSun);
  const hazeShells = [];
  function addHazeShell(key, mesh, sunward) {
    if (!catalog[key].atmosphere) return;
    const shell = makeAtmosphere(key, { value: sunward });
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
    } else if (body.haze) {
      mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
        defines: { LANDABLE: 1 },
        uniforms: {
          groundFocus: { value: 1 }, surfaceFrame: { value: new THREE.Matrix3() }, dayMap: { value: lockedMaps[index] },
          lightDirection: { value: sunward }, localSun: { value: new THREE.Vector3() },
          haze: { value: new THREE.Vector3(...body.haze) }, polarRatio: { value: 1 },
        },
        vertexShader: surfaceVertex, fragmentShader: planetFragment,
      }));
    } else {
      mesh = new THREE.Mesh(geometry, body.parent
        ? makeMoonSurface(lockedMaps[index], body, body.volcanicSurface ? { VOLCANIC: 1 } : {})
        : makeSurface(lockedMaps[index], false));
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

  reportLoad(.5, 'Building the Pathfinder');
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
    galaxy.resize(width * pixelRatio, height * pixelRatio);
    for (const { lens } of blackHoles) lens.resize(Math.round(width * pixelRatio), Math.round(height * pixelRatio));
    warpStars.material.uniforms.resolution.value.set(Math.max(1, width * pixelRatio), Math.max(1, height * pixelRatio));
    stars.material.uniforms.resolution.value.copy(warpStars.material.uniforms.resolution.value);
    ship.model.scale.setScalar(mobile ? .47 : .57);
    camera.aspect = skyCamera.aspect = shipCamera.aspect = galaxy.camera.aspect = width / height;
    updateWorldProjection();
    shipCamera.setViewOffset(width, height, 0, -height * (mobile ? .12 : .193), width, height);
  }
  viewport.append(renderer.domElement);
  new ResizeObserver(resize).observe(viewport);
  resize();
  galaxy.bake();
  const uploads = [earthDay, earthNight, clouds, earthTerrainMap, closeDetail, ringMap, ...planetMaps, ...lockedMaps, ...groundMaps, ...rockyMaps, ...ship.textures, ...galaxy.textures];
  for (let i = 0; i < uploads.length; i++) {
    reportLoad(.58 + .3 * i / uploads.length, 'Uploading textures');
    await yieldToBrowser();
    renderer.initTexture(uploads[i]);
  }
  reportLoad(.9, 'Compiling shaders');
  await yieldToBrowser();
  const offscreenTargets = [galaxy.volumeTarget, ...blackHoles.flatMap(({ lens }) => [lens.screen, lens.background])];
  for (const target of offscreenTargets) renderer.setRenderTarget(target);
  const offscreenCompiles = [sky, galaxy.volumeScene, galaxy.scene, galaxy.compositeScene]
    .map(content => renderer.compileAsync(content, galaxy.camera));
  renderer.setRenderTarget(null);
  await Promise.all([
    ...offscreenCompiles,
    renderer.compileAsync(sky, skyCamera),
    renderer.compileAsync(galaxy.scene, galaxy.camera),
    renderer.compileAsync(galaxy.compositeScene, galaxy.camera),
    ...blackHoles.map(({ lens }) => renderer.compileAsync(lens.lensScene, camera)),
    renderer.compileAsync(scene, camera),
    renderer.compileAsync(shipScene, shipCamera),
  ]);
  galaxy.draw();
  for (const { lens } of blackHoles) {
    renderer.setRenderTarget(lens.screen);
    renderer.render(sky, skyCamera);
    galaxy.draw();
    renderer.setRenderTarget(null);
    renderer.render(lens.lensScene, camera);
  }
  renderer.clear();

  let sampledTime = 0;
  let sampledFrames = 0;
  let slowSamples = 0;
  function adjustResolution(dt) {
    if (dt <= 0 || dt >= .25) return;
    sampledTime += dt;
    sampledFrames++;
    if (sampledTime < 1) return;
    const framesPerSecond = sampledFrames / sampledTime;
    sampledTime = sampledFrames = 0;
    slowSamples = framesPerSecond < 50 ? slowSamples + 1 : 0;
    const pixelRatio = renderer.getPixelRatio();
    if (slowSamples < 2 || pixelRatio <= minPixelRatio) return;
    slowSamples = 0;
    renderer.setPixelRatio(Math.max(minPixelRatio, pixelRatio * .85));
    resize();
  }

  const surfaces = [earth, ...worlds.map(world => world.mesh), ...lockedWorlds.map(world => world.mesh)];
  const planetKeys = Object.keys(planets);
  const projected = new THREE.Vector3();
  const facing = new THREE.Vector3();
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
    for (const { key, groundSky, light, from, to } of lowerAtmospheres) {
      const offset = planets[key].position;
      const distance = offset.length();
      groundSky.w = 1 - THREE.MathUtils.smoothstep(distance - bodies[key].radius, from, to);
      if (groundSky.w === 0 || !distance) continue;
      groundSky.set(-offset.x / distance, -offset.y / distance, -offset.z / distance, groundSky.w);
      const sunHeight = groundSky.x * light.x + groundSky.y * light.y + groundSky.z * light.z;
      const glare = key === 'pluto' ? .3 : 2.2;
      daylightGlare = Math.max(daylightGlare, glare * groundSky.w * THREE.MathUtils.smoothstep(sunHeight, -.15, .25));
    }
    galaxy.update(observer, camera.quaternion);
    stars.visible = daylightGlare < 2.2 && galaxy.skyFade > 0;
    stars.material.uniforms.fade.value = galaxy.skyFade;
    stars.material.uniforms.glare.value = Math.max(daylightGlare,
      THREE.MathUtils.smoothstep(nearestSize, .02, .45), .85 * morphWarp);
    const elapsed = seconds - lastDrawSeconds;
    if (contactBody !== bodies.earth) earthSurfaceSeconds += Math.max(0, elapsed);
    lastDrawSeconds = seconds;
    earth.quaternion.copy(earthTerrain.rotation);
    earth.material.uniforms.ripplePhase.value = earthSurfaceSeconds * .06 % 1;
    updateWorlds(seconds);
    sunTime.value = seconds % 3600;
    const radiansPerPixel = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / (height * renderer.getPixelRatio());
    for (const { lens } of blackHoles) lens.update(seconds, camera, radiansPerPixel);
    updateBeacons();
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
        const earthSurface = surface === earth;
        const focusRange = earthSurface ? radius * .02 : Math.max(2, radius * .02);
        uniforms.groundFocus.value = .0012 + .9988 * THREE.MathUtils.smoothstep(groundAltitude, 0, focusRange);
        if (uniforms.altitudeKm) uniforms.altitudeKm.value = groundAltitude;
        uniforms.terrainBasis.value.setFromMatrix4(frameMatrix.makeRotationFromQuaternion(surface.quaternion));
        uniforms.surfaceFooting.value.copy(surface.position).setLength(altitude);
        facing.applyQuaternion(frameRotation);
        if (altitude < 150) {
          const scale = earthSurface ? 15.7 : 36;
          const period = earthSurface ? 1 : 32;
          uniforms.grainOrigin.value.set(facing.x * scale % period, facing.y * scale % period, facing.z * scale % period);
        }
        facing.normalize();
        uniforms.footingDirection.value.copy(facing);
        for (let index = 0; index < viewPlanes.length; index++) {
          const { normal, constant } = viewFrustum.planes[index];
          planeNormal.copy(normal).applyQuaternion(frameRotation);
          viewPlanes[index].set(planeNormal.x, planeNormal.y, planeNormal.z, (normal.dot(surface.position) + constant) / radius);
        }
        surfaceMesh.update(facing, groundAltitude, radius, viewPlanes);
        continue;
      }
      if (uniforms.nearGround) uniforms.nearGround.value = altitude < .9;
      uniforms.groundFocus.value = .04 + .96 * THREE.MathUtils.smoothstep(altitude / radius, 0, .02);
      facing.normalize().applyQuaternion(frameRotation);
      frameRotation.setFromUnitVectors(up, facing);
      uniforms.surfaceFrame.value.setFromMatrix4(frameMatrix.makeRotationFromQuaternion(frameRotation));
    }
    inverseEarthRotation.copy(earth.quaternion).invert();
    localSun.value.copy(earthSun.value).applyQuaternion(inverseEarthRotation);
    cloudShift.value = earthSurfaceSeconds / 140000;
    cloudLayer.position.copy(earth.position);
    cloudLayer.quaternion.copy(earth.quaternion);
    atmosphere.position.copy(earth.position);
    updateStation?.(observer, stationPosition);
    for (const ringField of ringFields) ringField.update(observer);
    cometEffects.update(seconds, dt, camera, height / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), renderer.getPixelRatio());
    for (const { lens } of blackHoles) lens.renderBackground(renderer, galaxy);
    renderer.clear();
    renderer.render(sky, skyCamera);
    const lensing = blackHoles.find(({ lens }) => lens.active)?.lens;
    if (lensing) {
      renderer.setRenderTarget(lensing.screen);
      renderer.clear();
      renderer.render(sky, skyCamera);
    }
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
    const halfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const halfAngle = Math.atan(.76 * halfHeight * Math.min(1, camera.aspect));
    const body = bodies[key];
    return (body.rings?.outer ?? body.accretionDisk?.outer ?? (key === 'halley' ? 11.5 : body.radius)) / Math.sin(halfAngle);
  }
  return { draw, loadStation, marker, pointMarker, dockingAim, viewingRadius };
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
  const scale = Math.max(Math.abs(dx) / (width / 2 - marginX), Math.abs(dy) / (height / 2 - 36));
  if (bearing.behind || scale > 1) {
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
