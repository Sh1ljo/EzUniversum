import { worlds, worldOrder } from './world-catalog.js';
import { gearClearance, shipModelKmPerUnit } from './ship.js';
import { CubicBezierCurve3, MathUtils, Quaternion, Vector3 } from './vendor/three.module.min.js';
import { surfaceHoldFraction } from './terrain-sampling.js';
import { ASTRONOMICAL_UNIT, centuriesSinceJ2000, eclipticPole, eclipticToWorld, heliocentricPosition, LIGHT_YEAR, plutoCharonOrbit, satelliteOrbit } from './ephemeris.js';

export const SPEED_OF_LIGHT = 299792.458 * 3600;
export const MAX_CRUISE_SPEED = 1e12 * SPEED_OF_LIGHT;
export const MAX_AUTO_CRUISE_SPEED = 250 * SPEED_OF_LIGHT;
export const AUTO_THROTTLE_SECONDS = 1;
export const MIN_AUTO_THROTTLE_SPEED = .15;
export const AUTO_CRUISE_GAP_SECONDS = 1.5;
export const MIN_AUTO_CRUISE_SPEED = 1000;
const AUTO_CRUISE_MAX_RAMP = 1;
const AUTO_CRUISE_RAMP_ACCELERATION = .6;
const AUTO_CRUISE_BRAKE_RATE = 4;
const AUTO_CRUISE_STEP = 1 / 30;
export const HOME = new Vector3(0, 0, 19800);
export const MAX_ARRIVAL_PHASE = 35 * Math.PI / 180;
export const MIN_TRIP_DURATION = 1.4;
export const MAX_TRIP_DURATION = 10;
const MAX_TIMED_DISTANCE = 40 * ASTRONOMICAL_UNIT;
const TIME_DISTANCE_SCALE = ASTRONOMICAL_UNIT / 100;
const MAX_GUIDED_SWING_STEP = 1 / 30;
export const MAX_GUIDED_TURN_RATE = 90 * Math.PI / 180;
export const QUINTIC_PEAK_RATE = 1.875;
const MIN_ALIGNMENT_SECONDS = .6;
const MAX_SWING_RATE = 45 * Math.PI / 180;
const MIN_SWING_SECONDS = 1.2;
const SWING_RAMP = .3;
export const MAX_ALIGNMENT_SECONDS = QUINTIC_PEAK_RATE * Math.PI / MAX_GUIDED_TURN_RATE;
export const MAX_SWING_SECONDS = (Math.PI - MAX_ARRIVAL_PHASE) / ((1 - SWING_RAMP) * MAX_SWING_RATE);
const MIN_APPROACH_RATIO = 2e-4;
const MAX_APPROACH_ZOOM_RATE = 8;
const LOG_APPROACH_PEAK = 140 / 64;
const DETOUR_TURN_PEAK = 1.5;
const MAX_MANEUVER_SHARE = .75;
const CRUISE_LOOK_BACK_START = .5;
export const RENDEZVOUS_TURN_START = .4;
export const RENDEZVOUS_TURN_SPAN = .52;
const MAX_DETOUR_STEP = 1 / 120;
const SWING_DISTANCE = 100;
const EARLY_SWING_CLEARANCE = 2;
const EARLY_SWING_START = .05;
const MAX_STATION_ARRIVAL_ANGLE = 60 * Math.PI / 180;
const STATION_APPROACH_SCALE = 6000;
const STATION_ROUTE_MARGIN_KM = 250;
const ARRIVAL_RING_STEPS = 12;
const DEPARTURE_REACH = 2;
const MIN_DETOUR_RADII = 1.35;
const DEPARTURE_CLIMB_REACH = 4;
const WIDER_DETOUR_RADII = [1.5, 2, 3];
const DEPARTURE_CLIMB_TILTS = [0, 35 * Math.PI / 180, -35 * Math.PI / 180];
const ROUTE_CHECK_STEP = 1 / 60;
const MIN_DEPARTURE_CLIMB_SLOPE = .15;
const MAX_MANUAL_SPEED = MAX_CRUISE_SPEED / 3600;
export const atmosphereScales = Object.fromEntries(worldOrder.filter(key => worlds[key].atmosphere)
  .map(key => [key, worlds[key].atmosphere.scale]));
const TERRAIN_THROTTLE_RADII = 1.1;
const MAX_ASSISTED_LANDING_SPEED_KM_S = 20;
const LANDING_LOOKAHEAD_SECONDS = .4;
const MAX_LANDING_LOOKAHEAD_KM = .4;
const MIN_POWERED_LANDING_DESCENT = Math.sin(20 * Math.PI / 180);
const ALTITUDE_HOLD_KM = 5;
const ALTITUDE_HOLD_RADIUS_FRACTION = .1;
const ALTITUDE_HOLD_RATE = 3;
const SURFACE_DRIFT_SETTLE_RATE = 3;
const SKIM_HEIGHT_KM = .005;
const LIFTOFF_HEIGHT_KM = .032;
const LIFTOFF_SECONDS = .9;
const LIFTOFF_THRUST_START = .45;

const centuries = centuriesSinceJ2000(new Date());
const earthOrbit = heliocentricPosition('earth', centuries);
const toWorld = eclipticToWorld(earthOrbit.clone().negate(), new Vector3(-.75, .32, .62));
const fromEarth = (heliocentric) => heliocentric.sub(earthOrbit).applyMatrix4(toWorld).multiplyScalar(ASTRONOMICAL_UNIT);
const orbitPosition = (key) => fromEarth(heliocentricPosition(key, centuries));
export const skyDirection = (rightAscension, declination) => eclipticPole(rightAscension, declination).applyMatrix4(toWorld);
const plutoBarycenter = orbitPosition('pluto');
const plutoOrbit = plutoCharonOrbit(centuries);
const charonOffset = plutoOrbit.offset.applyMatrix4(toWorld);
const plutoPole = plutoOrbit.normal.applyMatrix4(toWorld).normalize();
const charonMassFraction = worlds.charon.gravitationalParameter / (worlds.pluto.gravitationalParameter + worlds.charon.gravitationalParameter);
export const galacticNorth = skyDirection(192.85948, 27.12825);
export const galacticRotation = skyDirection(318.00436, 48.32964);

function hostedOrbit(definition, host, sun) {
  const towardSun = sun.position.clone().sub(host.position).normalize();
  const normal = new Vector3(0, 1, 0).projectOnPlane(towardSun).normalize();
  const ahead = new Vector3().crossVectors(normal, towardSun);
  const { distanceAU, longitudeDegrees, periodDays } = definition.orbit;
  const turns = (longitudeDegrees / 360 + centuries * 36525 / periodDays) % 1;
  const angle = turns * 2 * Math.PI;
  const offset = towardSun.multiplyScalar(Math.cos(angle)).addScaledVector(ahead, Math.sin(angle))
    .multiplyScalar(distanceAU * ASTRONOMICAL_UNIT);
  return { offset, normal };
}

export const bodies = {};
for (const key of worldOrder) {
  const definition = worlds[key];
  const body = { landable: true, clearance: gearClearance * shipModelKmPerUnit, albedo: .2, ...definition };
  if (key === 'sun') body.position = fromEarth(new Vector3());
  else if (key === 'earth') body.position = new Vector3();
  else if (definition.sky) {
    const { rightAscension, declination, distanceLy } = definition.sky;
    body.position = skyDirection(rightAscension, declination).multiplyScalar(distanceLy * LIGHT_YEAR).add(bodies.sun.position);
  } else if (definition.host) {
    const orbit = hostedOrbit(definition, bodies[definition.host], bodies.sun);
    body.position = orbit.offset.add(bodies[definition.host].position);
    body.pole = orbit.normal;
  }
  else if (key === 'moon') body.position = new Vector3(.375, .095, -.922).setLength(384400);
  else if (key === 'pluto' || key === 'charon') {
    const fraction = key === 'pluto' ? -charonMassFraction : 1 - charonMassFraction;
    body.position = plutoBarycenter.clone().addScaledVector(charonOffset, fraction);
    body.pole = plutoPole;
  } else if (body.parent) {
    const orbit = satelliteOrbit(key, centuries);
    body.position = orbit.offset.applyMatrix4(toWorld).add(bodies[body.parent].position);
    body.pole = orbit.normal.applyMatrix4(toWorld).normalize();
  } else {
    body.position = orbitPosition(key);
    body.pole = skyDirection(...definition.pole);
    if (key === 'halley') {
      const orbitStep = 1e-6;
      body.orbitalDirection = heliocentricPosition(key, centuries + orbitStep)
        .sub(heliocentricPosition(key, centuries - orbitStep))
        .applyMatrix4(toWorld).normalize();
    }
  }
  bodies[key] = body;
}

export const largeMagellanicCloud = {
  position: skyDirection(79.4, -69.03).multiplyScalar(161700 * LIGHT_YEAR).add(bodies.sun.position),
  north: skyDirection(290.1842, 48.6489),
};

export const sombreroGalaxy = {
  position: bodies['sombrero-core'].position.clone(),
  north: skyDirection(189.99763, 84.37691),
};

const celestialBodies = Object.values(bodies);
export const orbitStartKeys = worldOrder.filter(key => worlds[key].orbit && worlds[key].orbitStart !== false);

export function lightSource(body) {
  if (body.host) return bodies[body.host];
  return body === bodies.sun || body.sky ? null : bodies.sun;
}

const homePositions = new Map([...celestialBodies, largeMagellanicCloud, sombreroGalaxy].map(place => [place, place.position.clone()]));
const systemAnchors = celestialBodies.filter(body => body === bodies.sun || body.sky);
const homeOrigin = new Vector3();

function systemAnchorOf(body) {
  if (!body || body === bodies.sun || body.sky) return body ?? bodies.sun;
  return systemAnchorOf(bodies[body.parent] ?? bodies[body.host]);
}

const bodiesBySystem = new Map(systemAnchors.map(anchor => [anchor, celestialBodies.filter(body => systemAnchorOf(body) === anchor)]));
const frameOrigin = new Vector3();
const frameShift = new Vector3();

export function systemAt(position) {
  let anchor = bodies.sun;
  let nearest = Infinity;
  for (const body of systemAnchors) {
    const distanceSquared = position.distanceToSquared(body.position);
    if (distanceSquared < nearest) {
      nearest = distanceSquared;
      anchor = body;
    }
  }
  return anchor;
}

export function recenterOn(anchor) {
  const origin = anchor === bodies.sun ? homeOrigin : homePositions.get(anchor);
  if (origin.equals(frameOrigin)) return null;
  frameShift.subVectors(origin, frameOrigin);
  frameOrigin.copy(origin);
  for (const [place, homePosition] of homePositions) place.position.subVectors(homePosition, frameOrigin);
  return frameShift;
}

export const inHomeSystem = () => frameOrigin.equals(homeOrigin);
const stationRadial = bodies.sun.position.clone().normalize();
const stationTangent = new Vector3(0, 1, 0).cross(stationRadial).normalize();
export const stationOrbitNormal = new Vector3().crossVectors(stationTangent, stationRadial);
export const stationDepartureOffset = stationRadial.clone().multiplyScalar(.065)
  .addScaledVector(stationTangent, -.105).addScaledVector(stationOrbitNormal, .03);

const MIN_INFLUENCE_RADII = 6;
const MAX_GRAVITY_STEP_FRACTION = .25;
const SMALLEST_BODY_RADIUS = Math.min(...celestialBodies.map(body => body.radius));
const toCenter = new Vector3();
const frameFall = new Vector3();
const perpendicular = new Vector3();
const terrainRayStart = new Vector3();

export function approachSpeedLimit(position, direction, terrains = null) {
  let limit = Infinity;
  for (const body of celestialBodies) {
    toCenter.subVectors(body.position, position);
    const along = toCenter.dot(direction);
    if (along <= 0) continue;
    const distanceSquared = toCenter.lengthSq();
    let surfaceRadius = body.radius + body.clearance;
    const terrain = terrainFor(terrains, body);
    if (terrain && distanceSquared < (body.radius * TERRAIN_THROTTLE_RADII) ** 2) surfaceRadius += terrain.heightAt(toCenter.negate());
    const surfaceRadiusSquared = surfaceRadius ** 2;
    const missSquared = distanceSquared - along * along;
    if (missSquared >= surfaceRadiusSquared) continue;
    const pathToSurface = Math.max(0, along - Math.sqrt(surfaceRadiusSquared - missSquared));
    limit = Math.min(limit, pathToSurface / AUTO_THROTTLE_SECONDS);
  }
  return Math.max(MIN_AUTO_THROTTLE_SPEED, limit);
}

export function autoCruiseTarget(position) {
  let gap = Infinity;
  for (const body of celestialBodies) {
    gap = Math.min(gap, position.distanceTo(body.position) - body.radius - body.clearance);
  }
  const speed = Math.max(0, gap) * 3600 / AUTO_CRUISE_GAP_SECONDS;
  return Math.min(MAX_AUTO_CRUISE_SPEED, Math.max(MIN_AUTO_CRUISE_SPEED, speed));
}

export function stepAutoCruise(cruise, targetSpeed, seconds) {
  const targetLog = Math.log(targetSpeed);
  let speedLog = Math.log(cruise.speed);
  while (seconds > 0) {
    const step = Math.min(seconds, AUTO_CRUISE_STEP);
    seconds -= step;
    const remaining = targetLog - speedLog;
    if (remaining <= 0) {
      cruise.rampRate = 0;
      speedLog = targetLog - remaining * Math.exp(-AUTO_CRUISE_BRAKE_RATE * step);
      continue;
    }
    const easedRate = Math.min(AUTO_CRUISE_MAX_RAMP, Math.sqrt(2 * AUTO_CRUISE_RAMP_ACCELERATION * remaining));
    cruise.rampRate = Math.min(easedRate, cruise.rampRate + AUTO_CRUISE_RAMP_ACCELERATION * step);
    speedLog = Math.min(targetLog, speedLog + cruise.rampRate * step);
  }
  cruise.speed = Math.exp(speedLog);
}

const orbitingBodies = [];
for (const body of celestialBodies) {
  const host = bodies[body.parent] ?? bodies[body.host] ?? (body.orbit ? bodies.sun : null);
  if (!host) continue;
  const hostDistance = body.position.distanceTo(host.position);
  const influence = hostDistance * (body.gravitationalParameter / host.gravitationalParameter) ** .4;
  orbitingBodies.push({
    body, reachKm: Math.max(influence, MIN_INFLUENCE_RADII * body.radius),
    fall: pullOfOthers(body.position, body, new Vector3()),
  });
}

function pullOfOthers(position, excluded, acceleration) {
  acceleration.set(0, 0, 0);
  for (const body of celestialBodies) {
    if (body === excluded) continue;
    toCenter.subVectors(body.position, position);
    const distance = Math.max(toCenter.length(), body.radius);
    const potentialDistance = body.blackHole ? Math.max(distance - body.radius, .5 * body.radius) : distance;
    acceleration.addScaledVector(toCenter, body.gravitationalParameter / (distance * potentialDistance ** 2));
  }
  return acceleration;
}

export function gravityAt(position, acceleration) {
  pullOfOthers(position, null, acceleration);
  frameFall.set(0, 0, 0);
  for (const { body, reachKm, fall } of orbitingBodies) {
    const distance = position.distanceTo(body.position);
    if (distance < reachKm) frameFall.lerp(fall, 1 - MathUtils.smoothstep(distance, reachKm / 2, reachKm));
  }
  return acceleration.sub(frameFall);
}

const nearestOffset = new Vector3();

export function nearestBodyAt(position, terrains = null, contactBody = null, result = {}) {
  let nearest = celestialBodies[0];
  let surfaceDistanceKm = position.distanceTo(nearest.position) - nearest.radius;
  for (let index = 1; index < celestialBodies.length; index++) {
    const body = celestialBodies[index];
    const distanceKm = position.distanceTo(body.position) - body.radius;
    if (distanceKm < surfaceDistanceKm) {
      nearest = body;
      surfaceDistanceKm = distanceKm;
    }
  }
  let altitudeKm = surfaceDistanceKm;
  if (nearest.landable && nearest === contactBody) altitudeKm = 0;
  else if (nearest.landable) {
    nearestOffset.subVectors(position, nearest.position);
    altitudeKm -= nearest.clearance + (terrainFor(terrains, nearest)?.heightAt(nearestOffset) ?? 0);
  }
  result.body = nearest;
  result.surfaceDistanceKm = surfaceDistanceKm;
  result.altitudeKm = altitudeKm;
  return result;
}

function smoothStep7(t) {
  return t ** 4 * (35 + t * (-84 + t * (70 - 20 * t)));
}

function smoothRate7(t) {
  return 140 * t ** 3 * (1 - t) ** 3;
}

function smoothStep5(t) {
  return t ** 3 * (10 + t * (6 * t - 15));
}

function plateauFraction(t, ramp) {
  const area = 1 - ramp;
  if (t < ramp) return ramp * (t / ramp) ** 4 * (2.5 + (t / ramp) * (-3 + t / ramp)) / area;
  if (t > 1 - ramp) return 1 - plateauFraction(1 - t, ramp);
  return (ramp / 2 + t - ramp) / area;
}

function plateauRate(t, ramp) {
  if (t < ramp) return smoothStep5(t / ramp) / (1 - ramp);
  if (t > 1 - ramp) return smoothStep5((1 - t) / ramp) / (1 - ramp);
  return 1 / (1 - ramp);
}

function approachTimeAt(distanceStep) {
  let low = 0;
  let high = 1;
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2;
    if (smoothStep7(middle) < distanceStep) low = middle;
    else high = middle;
  }
  return low;
}

function legRemaining(t, approachRatio) {
  const s = smoothStep7(t);
  if (approachRatio >= 1 - 1e-4) return 1 - s;
  return (approachRatio ** s - approachRatio) / (1 - approachRatio);
}

function legFraction(t, approachRatio) {
  const s = smoothStep7(t);
  if (approachRatio >= 1 - 1e-4) return s;
  return -Math.expm1(s * Math.log(approachRatio)) / (1 - approachRatio);
}

function legFractionRate(t, approachRatio) {
  const rate = smoothRate7(t);
  if (approachRatio >= 1 - 1e-4) return rate;
  const s = smoothStep7(t);
  return (-Math.log(approachRatio) * (approachRatio ** s) / (1 - approachRatio)) * rate;
}

const legMotion = { remaining: 1, fraction: 0, fractionRate: 0 };

function legProgress(leg, t) {
  if (leg.cruise) {
    legMotion.fraction = cruiseFraction(t);
    legMotion.remaining = 1 - legMotion.fraction;
    legMotion.fractionRate = cruiseRate(t);
    return legMotion;
  }
  const entryRate = leg.entryRate ?? 0;
  const carried = entryRate * t * (1 - t) ** 6;
  const carriedRate = entryRate * (1 - t) ** 5 * (1 - 7 * t);
  const remaining = legRemaining(t, leg.approachRatio);
  legMotion.remaining = remaining * (1 - carried);
  legMotion.fraction = legFraction(t, leg.approachRatio) + remaining * carried;
  legMotion.fractionRate = legFractionRate(t, leg.approachRatio) * (1 - carried) + remaining * carriedRate;
  return legMotion;
}

const CRUISE_ACCELERATION_FRACTION = .08;
const CRUISE_DECELERATION_START = .85;
const CRUISE_DISTANCE = CRUISE_ACCELERATION_FRACTION / 2
  + (CRUISE_DECELERATION_START - CRUISE_ACCELERATION_FRACTION)
  + (1 - CRUISE_DECELERATION_START) / 2;

function cruiseRate(t) {
  if (t < CRUISE_ACCELERATION_FRACTION) return smoothStep5(t / CRUISE_ACCELERATION_FRACTION) / CRUISE_DISTANCE;
  if (t > CRUISE_DECELERATION_START) return (1 - smoothStep5((t - CRUISE_DECELERATION_START) / (1 - CRUISE_DECELERATION_START))) / CRUISE_DISTANCE;
  return 1 / CRUISE_DISTANCE;
}

function cruiseFraction(t) {
  const accelerationDistance = CRUISE_ACCELERATION_FRACTION / 2;
  const cruiseDistance = CRUISE_DECELERATION_START - CRUISE_ACCELERATION_FRACTION;
  let distance;
  if (t < CRUISE_ACCELERATION_FRACTION) {
    const u = t / CRUISE_ACCELERATION_FRACTION;
    distance = CRUISE_ACCELERATION_FRACTION * u ** 4 * (2.5 + u * (-3 + u));
  } else if (t < CRUISE_DECELERATION_START) distance = accelerationDistance + t - CRUISE_ACCELERATION_FRACTION;
  else {
    const span = 1 - CRUISE_DECELERATION_START;
    const u = (t - CRUISE_DECELERATION_START) / span;
    distance = accelerationDistance + cruiseDistance + span * (u - u ** 4 * (2.5 + u * (-3 + u)));
  }
  return distance / CRUISE_DISTANCE;
}

function terrainFor(terrains, body) {
  if (terrains?.heightAt) return body === bodies.earth ? terrains : null;
  return terrains?.get(body);
}

function liftoffThrust(progress) {
  const ramp = Math.max(0, (progress - LIFTOFF_THRUST_START) / (1 - LIFTOFF_THRUST_START));
  return smoothStep5(ramp);
}

export function createFlight(terrains = null) {
  const position = new Vector3();
  const driftVelocity = new Vector3();
  const driveVelocity = new Vector3();
  const acceleration = new Vector3();
  const displacement = new Vector3();
  const normal = new Vector3();
  const acrossSurface = new Vector3();
  const heading = new Vector3();
  const swingAngularVelocity = new Vector3();
  const courseTangent = new Vector3();
  const curveAcceleration = new Vector3();
  const partialTurn = new Quaternion();
  const viewTurn = { active: false, base: new Vector3(), turn: new Quaternion(), progress: 0 };
  const arcDirection = new Vector3();
  const surfaceStart = new Vector3();
  const surfaceTravel = new Vector3();
  const assistedVelocity = new Vector3();
  const throttledVelocity = new Vector3();
  let contactBody = null;
  let landingBody = null;
  let liftoffBody = null;
  let climbingFrom = null;
  let departingFrom = null;
  let surfaceElapsed = 0;
  let landingDuration = 0;
  let departureArmed = false;
  let viewingBody = null;
  let destination = null;
  let route = [];
  let courseWarp = 0;
  let courseDuration = 0;
  let courseElapsed = 0;
  let alignmentDuration = 0;
  let rendezvous = null;
  let heldRendezvous = null;
  let rendezvousAlignment = 0;

  function reset(start = 'earth', offset = null) {
    cancelCourse();
    contactBody = viewingBody = null;
    landingBody = liftoffBody = climbingFrom = null;
    departureArmed = false;
    heldRendezvous = null;
    const body = bodies[start === 'iss' ? 'earth' : start];
    if (start === 'earth') {
      position.copy(HOME).add(body.position);
      driftVelocity.set(1, 0, 0);
    } else {
      normal.subVectors((lightSource(body) ?? bodies.sun).position, body.position).normalize();
      driftVelocity.set(0, 1, 0).cross(normal).normalize();
      const radius = start === 'iss' ? body.radius + 400 : Math.max(body.radius * 3.1, (body.rings?.outer ?? body.accretionDisk?.outer ?? 0) * 2);
      position.copy(body.position).addScaledVector(normal, radius);
    }
    const radius = position.distanceTo(body.position);
    driftVelocity.multiplyScalar(Math.sqrt(body.gravitationalParameter / radius));
    if (offset) position.add(offset);
    driveVelocity.set(0, 0, 0);
  }

  function shiftOrigin(shift) {
    position.sub(shift);
    const routePoints = route.flatMap(({ start, end, curve, approachStart }) => [start, end, curve?.v1, curve?.v2, approachStart]);
    for (const point of new Set(routePoints)) point?.sub(shift);
  }

  function holdAt(point, body) {
    cancelCourse();
    contactBody = landingBody = liftoffBody = climbingFrom = null;
    departureArmed = false;
    heldRendezvous = null;
    position.copy(point);
    driftVelocity.set(0, 0, 0);
    driveVelocity.set(0, 0, 0);
    viewingBody = body;
  }

  function matchMotion(nextPosition, velocity) {
    position.copy(nextPosition);
    driftVelocity.copy(velocity);
    driveVelocity.set(0, 0, 0);
  }

  function releaseViewingHold() {
    viewingBody = null;
    heldRendezvous = null;
  }

  function move(direction, distance, seconds = 0, thrusting = false) {
    const speed = seconds > 0 ? distance / seconds : Infinity;
    const assist = speed <= MAX_ASSISTED_LANDING_SPEED_KM_S;
    const lookahead = assist ? Math.max(distance, Math.min(MAX_LANDING_LOOKAHEAD_KM, speed * LANDING_LOOKAHEAD_SECONDS)) : distance;
    const contact = firstContact(position, direction, lookahead, departingFrom, false, terrains);
    const landing = contact && (!thrusting || descentSine(direction, contact.body) >= MIN_POWERED_LANDING_DESCENT);
    if (assist && landing && contact.body.landable && contact.distance > 0) {
      landingBody = contact.body;
      surfaceStart.copy(position);
      surfaceTravel.copy(position).addScaledVector(direction, contact.distance);
      placeAtSurface(surfaceTravel, landingBody);
      surfaceTravel.sub(surfaceStart);
      surfaceElapsed = 0;
      landingDuration = 2 * contact.distance / speed;
      advanceLanding(seconds, thrusting);
      return;
    }
    if (!contact || contact.distance > distance || (!landing && contact.body.landable)) {
      position.addScaledVector(direction, distance);
      if (departingFrom) clearDeparture();
      if (thrusting) {
        const body = nearestSurface();
        if (body) liftAboveSurface(body);
      }
      return;
    }
    position.addScaledVector(direction, contact.distance);
    settle(contact.body, thrusting);
  }

  function clearDeparture() {
    if (surfaceGap(departingFrom) < 0) placeAtSurface(position, departingFrom);
    if (route[0]?.final && !nearSurface(position, departingFrom)) departingFrom = null;
  }

  function nearSurface(point, body) {
    const highest = body.radius + body.clearance + (terrainFor(terrains, body)?.maximumHeight ?? 0);
    return point.distanceTo(body.position) < MIN_DETOUR_RADII * highest;
  }

  function descentSine(direction, body) {
    normal.subVectors(position, body.position).normalize();
    return -direction.dot(normal);
  }

  function surfaceGap(body) {
    normal.subVectors(position, body.position);
    const elevation = terrainFor(terrains, body)?.heightAt(normal) ?? 0;
    return normal.length() - body.radius - body.clearance - elevation;
  }

  function liftAboveSurface(body) {
    const gap = surfaceGap(body);
    if (gap < SKIM_HEIGHT_KM) position.addScaledVector(normal.normalize(), SKIM_HEIGHT_KM - gap);
  }

  function nearestSurface() {
    let nearest = null;
    let nearestGap = ALTITUDE_HOLD_KM;
    for (const body of celestialBodies) {
      const highest = body.radius + (terrainFor(terrains, body)?.maximumHeight ?? 0);
      if (!body.landable || position.distanceTo(body.position) - highest > nearestGap) continue;
      const gap = surfaceGap(body);
      if (gap < nearestGap && gap < body.radius * ALTITUDE_HOLD_RADIUS_FRACTION) {
        nearest = body;
        nearestGap = gap;
      }
    }
    return nearest;
  }

  function nearestHoldShell() {
    for (const body of celestialBodies) {
      if (body.landable) continue;
      const gap = position.distanceTo(body.position) - body.radius - body.clearance;
      if (gap < body.clearance) return body;
    }
    return null;
  }

  function altitudeHoldBody(requestedVelocity) {
    const body = nearestSurface() ?? nearestHoldShell();
    if (!body) return null;
    const speed = requestedVelocity.length();
    return descentSine(requestedVelocity, body) < MIN_POWERED_LANDING_DESCENT * speed ? body : null;
  }

  function applyGravity(seconds, holdBody) {
    gravityAt(position, acceleration);
    if (holdBody) {
      normal.subVectors(position, holdBody.position).normalize();
      const pull = acceleration.dot(normal);
      if (pull < 0) acceleration.addScaledVector(normal, -pull);
      const radialSpeed = driftVelocity.dot(normal);
      if (radialSpeed < 0) driftVelocity.addScaledVector(normal, radialSpeed * Math.expm1(-ALTITUDE_HOLD_RATE * seconds));
    }
    driftVelocity.addScaledVector(acceleration, seconds);
  }

  function settleSurfaceDrift(seconds) {
    for (const body of celestialBodies) {
      if (!body.landable) continue;
      const holdAltitude = body.radius * surfaceHoldFraction;
      const highest = body.radius + (terrainFor(terrains, body)?.maximumHeight ?? 0);
      if (position.distanceTo(body.position) - highest > holdAltitude) continue;
      const gap = surfaceGap(body);
      if (gap >= holdAltitude) continue;
      normal.normalize();
      acrossSurface.copy(driftVelocity).addScaledVector(normal, -driftVelocity.dot(normal));
      const strength = 1 - Math.max(0, gap) / holdAltitude;
      driftVelocity.addScaledVector(acrossSurface, Math.expm1(-SURFACE_DRIFT_SETTLE_RATE * strength * seconds));
      return;
    }
  }

  function placeAtSurface(point, body) {
    normal.subVectors(point, body.position);
    const elevation = terrainFor(terrains, body)?.heightAt(normal) ?? 0;
    normal.setLength(body.radius + body.clearance + elevation + .000001);
    point.copy(body.position).add(normal);
  }

  function settle(body, thrusting) {
    placeAtSurface(position, body);
    contactBody = body;
    climbingFrom = null;
    departureArmed = !thrusting;
    driveVelocity.set(0, 0, 0);
    driftVelocity.set(0, 0, 0);
    cancelCourse();
  }

  function advanceLanding(seconds, thrusting) {
    surfaceElapsed = Math.min(landingDuration, surfaceElapsed + seconds);
    const progress = surfaceElapsed / landingDuration;
    const fraction = progress * (2 + progress ** 2 * (progress - 2));
    position.copy(surfaceStart).addScaledVector(surfaceTravel, fraction);
    driveVelocity.copy(surfaceTravel).multiplyScalar(2 * (1 - progress) ** 2 * (1 + 2 * progress) / landingDuration);
    driftVelocity.set(0, 0, 0);
    if (surfaceElapsed === landingDuration) {
      settle(landingBody, thrusting);
      landingBody = null;
    }
  }

  function beginLiftoff() {
    liftoffBody = climbingFrom = contactBody;
    contactBody = null;
    surfaceTravel.subVectors(position, liftoffBody.position).setLength(LIFTOFF_HEIGHT_KM);
    surfaceElapsed = 0;
  }

  function releaseThrust() {
    if (contactBody) departureArmed = true;
  }

  function advanceLiftoff(requestedVelocity, seconds, responseRate, thrusting) {
    const step = Math.min(seconds, LIFTOFF_SECONDS - surfaceElapsed);
    const previous = surfaceElapsed / LIFTOFF_SECONDS;
    surfaceElapsed += step;
    const progress = surfaceElapsed / LIFTOFF_SECONDS;
    assistedVelocity.copy(requestedVelocity).multiplyScalar(liftoffThrust((previous + progress) / 2));
    if (climbingFrom) levelClimbOut(assistedVelocity);
    integrateDrive(assistedVelocity, step, responseRate);
    const rise = progress ** 3 * (2 - progress) - previous ** 3 * (2 - previous);
    displacement.addScaledVector(surfaceTravel, rise);
    driftVelocity.copy(surfaceTravel).multiplyScalar(2 * progress ** 2 * (3 - 2 * progress) / LIFTOFF_SECONDS);
    const distance = displacement.length();
    if (distance > 0) {
      displacement.divideScalar(distance);
      const contact = firstContact(position, displacement, distance, null, false, terrains);
      position.addScaledVector(displacement, contact ? contact.distance : distance);
      if (contact) {
        settle(contact.body, thrusting);
        liftoffBody = null;
        return 0;
      }
    }
    if (surfaceElapsed >= LIFTOFF_SECONDS) liftoffBody = null;
    return seconds - step;
  }

  function cancelCourse() {
    destination = departingFrom = null;
    viewTurn.active = false;
    route = [];
    courseWarp = 0;
    courseDuration = courseElapsed = alignmentDuration = 0;
    rendezvous = null;
    rendezvousAlignment = 0;
    swingAngularVelocity.set(0, 0, 0);
    driveVelocity.clampLength(0, MAX_MANUAL_SPEED);
  }

  function abandonCourse() {
    if (destination && driveVelocity.lengthSq()) {
      courseTangent.copy(driveVelocity).normalize();
      const targetGap = position.distanceTo(rendezvous?.position ?? destination.position) - (destination.radius ?? 0) - (destination.clearance ?? 0);
      const targetLimit = Math.max(MIN_AUTO_THROTTLE_SPEED, targetGap / AUTO_THROTTLE_SECONDS);
      driveVelocity.clampLength(0, Math.min(targetLimit, approachSpeedLimit(position, courseTangent, terrains)));
    }
    cancelCourse();
  }

  function planLeg(start, targetBody, viewingRadius, approachScale = viewingRadius, reach = Infinity, stationBound = false, detourRadii = MIN_DETOUR_RADII) {
    const inward = targetBody.position.clone().sub(start).normalize();
    if (!inward.lengthSq()) inward.set(0, 0, 1);
    const startDistance = start.distanceTo(targetBody.position);
    const travel = startDistance - viewingRadius;
    const end = start.clone().addScaledVector(inward, travel);
    if (travel < 0) inward.negate();
    const obstacle = firstContact(start, inward, Math.min(Math.abs(travel), reach), targetBody, false, terrains, stationBound ? STATION_ROUTE_MARGIN_KM : 0);
    if (obstacle) {
      const body = obstacle.body;
      const orbitRadius = detourRadii * (body.radius + body.clearance);
      normal.subVectors(start, body.position);
      const radius = normal.length();
      normal.normalize();
      if (radius >= orbitRadius - .001) {
        const tangent = end.clone().sub(body.position);
        const angle = Math.min(Math.PI / 3, tangent.angleTo(normal));
        tangent.addScaledVector(normal, -tangent.dot(normal));
        if (tangent.lengthSq() < 1e-10) {
          tangent.set(Math.abs(normal.y) < .9 ? 0 : 1, Math.abs(normal.y) < .9 ? 1 : 0, 0);
          tangent.addScaledVector(normal, -tangent.dot(normal));
        }
        normal.multiplyScalar(Math.cos(angle)).addScaledVector(tangent.normalize(), Math.sin(angle));
      }
      end.copy(body.position).addScaledVector(normal, orbitRadius);
    }
    const length = end.distanceTo(start);
    const approachRatio = !obstacle && approachScale < startDistance
      ? approachScale > 0 ? approachScale / startDistance : MIN_APPROACH_RATIO : 1;
    return { start, end, length, elapsed: 0, final: !obstacle, obstacle: obstacle?.body, approachRatio };
  }

  function curveClearsBodies(curve) {
    const previous = curve.v0.clone();
    const point = new Vector3();
    const direction = new Vector3();
    for (let i = 1; i <= 64; i++) {
      curve.getPoint(i / 64, point);
      direction.subVectors(point, previous);
      const length = direction.length();
      if (length && firstContact(previous, direction.divideScalar(length), length, null, false, terrains)) return false;
      previous.copy(point);
    }
    return true;
  }

  function shapeDetours(legs) {
    const directions = legs.map(leg => {
      const end = leg.turn ? leg.from.clone().multiplyScalar(leg.endRadius).add(leg.center) : leg.end.clone();
      return end.sub(leg.start).normalize();
    });
    const junctions = legs.slice(0, -1).map((leg, index) => {
      const next = legs[index + 1];
      const tangent = directions[index + 1].clone();
      if (!next.final) tangent.add(directions[index]).normalize();
      const speed = .55 * Math.min(leg.length / leg.duration, next.length / next.duration);
      return tangent.multiplyScalar(speed);
    });

    for (let attempt = 0; attempt < 8; attempt++) {
      let clear = true;
      for (let i = 0; i < junctions.length; i++) {
        const leg = legs[i];
        const initial = junctions[i - 1];
        const outgoing = junctions[i];
        const firstControl = initial
          ? leg.start.clone().addScaledVector(initial, leg.duration / 3)
          : leg.rise ? leg.start.clone().addScaledVector(leg.rise, .3 * leg.length)
            : leg.start.clone().lerp(leg.end, .3);
        const lastControl = leg.end.clone().addScaledVector(outgoing, -leg.duration / 3);
        leg.curve = new CubicBezierCurve3(leg.start, firstControl, lastControl, leg.end);
        if (curveClearsBodies(leg.curve)) continue;
        if (initial) initial.multiplyScalar(.5);
        outgoing.multiplyScalar(.5);
        clear = false;
      }
      if (clear) {
        const final = legs.at(-1);
        final.entryRate = final.length > 0 ? junctions.at(-1).length() * final.duration / final.length : 0;
        return true;
      }
    }
    return false;
  }

  function planClimb(body, radii, tilt, target) {
    const rise = position.clone().sub(body.position);
    const radius = radii * Math.max(rise.length(), body.radius + body.clearance);
    rise.normalize();
    const side = target.position.clone().sub(position).normalize().cross(rise);
    if (side.lengthSq() < 1e-6) side.set(Math.abs(rise.y) < .9 ? 0 : 1, Math.abs(rise.y) < .9 ? 1 : 0, 0).cross(rise);
    const start = position.clone();
    const end = rise.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(side.normalize(), Math.sin(tilt))
      .multiplyScalar(radius).add(body.position);
    return { start, end, length: end.distanceTo(start), elapsed: 0, final: false, obstacle: body, approachRatio: 1, rise };
  }

  function swingBlocker(leg, reach) {
    const start = leg.start;
    const departed = leg.startsTrip ? celestialBodies.find(body => nearSurface(start, body)) : null;
    const departedRadius = departed ? start.distanceTo(departed.position) : 0;
    const previous = start.clone();
    const point = new Vector3();
    const direction = new Vector3();
    const steps = Math.ceil(leg.duration / ROUTE_CHECK_STEP);
    for (let i = 1; i <= steps; i++) {
      const elapsed = leg.duration * i / steps;
      const progress = legProgress(leg, Math.min(1, elapsed / leg.approachDuration));
      swingPoint(leg, swingFractionAt(leg, elapsed), progress, point);
      const travelled = point.distanceTo(start);
      if (travelled > reach) return null;
      if (departed) {
        const radius = point.distanceTo(departed.position);
        const climbed = radius - departedRadius;
        if (radius < MIN_DETOUR_RADII * departedRadius && climbed < MIN_DEPARTURE_CLIMB_SLOPE * travelled) return departed;
      }
      const length = direction.subVectors(point, previous).length();
      const contact = length ? firstContact(previous, direction.divideScalar(length), length, null, false, terrains) : null;
      if (contact) return contact.body;
      previous.copy(point);
    }
    return null;
  }

  function addSunlitSwing(leg, body) {
    const star = lightSource(body);
    if (!star) return;
    const endRadius = leg.end.distanceTo(body.position);
    const from = leg.start.clone().sub(body.position).normalize();
    const sunward = star.position.clone().sub(body.position).normalize();
    const axis = new Vector3().crossVectors(from, sunward);
    const phase = Math.atan2(axis.length(), from.dot(sunward));
    if (phase <= MAX_ARRIVAL_PHASE) return;
    if (axis.lengthSq() < 1e-20) {
      if (Math.abs(from.y) < .9) axis.set(0, 1, 0).cross(from);
      else axis.set(1, 0, 0).cross(from);
    }
    leg.axis = axis.normalize();
    leg.angle = phase - MAX_ARRIVAL_PHASE;
    leg.turn = new Quaternion().setFromAxisAngle(leg.axis, leg.angle);
    leg.from = from;
    leg.center = body.position;
    leg.startRadius = leg.start.distanceTo(body.position);
    leg.endRadius = endRadius;
    leg.end = from.clone().applyQuaternion(leg.turn).multiplyScalar(endRadius).add(body.position);
    let swingRadius = SWING_DISTANCE * endRadius;
    for (const neighbor of celestialBodies) {
      if (neighbor === body || bodies[neighbor.parent] === body) continue;
      const gap = neighbor.position.distanceTo(body.position) - neighbor.radius - neighbor.clearance;
      swingRadius = Math.min(swingRadius, gap / 2);
    }
    const swingDistanceStep = leg.approachRatio < 1 ? Math.log(swingRadius / leg.startRadius) / Math.log(leg.approachRatio) : 0;
    leg.swingStartFraction = approachTimeAt(Math.max(0, swingDistanceStep));
  }

  function planSystemArrival(leg, body, viewingRadius, movingApproach, arrival) {
    const site = arrival.siteOffset;
    const placeAt = place => homePositions.get(place) ?? homeOrigin;
    const homeCenter = movingApproach ? arrival.homeCenter : placeAt(body);
    const neighbors = bodiesBySystem.get(systemAnchorOf(movingApproach ? bodies.earth : body));
    const obstacles = neighbors.filter(neighbor => neighbor !== body)
      .map(neighbor => ({ neighbor, offset: placeAt(neighbor).clone().sub(homeCenter) }));
    leg.center = (movingApproach ?? body).position;
    leg.endRadius = site ? site.length() : viewingRadius;
    leg.startRadius = leg.start.distanceTo(leg.center);
    leg.from = leg.start.clone().sub(leg.center).normalize();
    leg.approachRatio = Math.max(leg.endRadius, body.radius ?? STATION_APPROACH_SCALE) / leg.startRadius;

    const clear = direction => obstacles.every(({ neighbor, offset }) => {
      const along = Math.max(leg.endRadius, offset.dot(direction));
      const margin = movingApproach ? STATION_ROUTE_MARGIN_KM : .05 * neighbor.radius;
      return normal.copy(direction).multiplyScalar(along).distanceTo(offset) > neighbor.radius + neighbor.clearance + margin;
    });
    const star = lightSource(body);
    let facing = leg.from;
    if (movingApproach) facing = homeCenter.clone().sub(placeAt(bodies.earth)).normalize();
    else if (star) facing = placeAt(star).clone().sub(homeCenter).normalize();
    const widest = movingApproach ? MAX_STATION_ARRIVAL_ANGLE : MAX_ARRIVAL_PHASE;
    const directions = [];
    if (site) directions.push(site.clone().normalize());
    else {
      const offFacing = facing.angleTo(leg.from);
      directions.push(offFacing <= widest ? leg.from.clone()
        : facing.clone().applyQuaternion(partialTurn.identity().slerp(new Quaternion().setFromUnitVectors(facing, leg.from), widest / offFacing)));
      const side = new Vector3(Math.abs(facing.y) < .9 ? 0 : 1, Math.abs(facing.y) < .9 ? 1 : 0, 0).cross(facing).normalize();
      for (const angle of [widest, widest / 2]) {
        for (let step = 0; step < ARRIVAL_RING_STEPS; step++) {
          const ringAxis = side.clone().applyAxisAngle(facing, step * 2 * Math.PI / ARRIVAL_RING_STEPS);
          directions.push(facing.clone().applyAxisAngle(ringAxis, angle));
        }
      }
      directions.push(facing.clone());
    }
    const direction = site ? directions[0] : directions.find(clear);
    if (!direction) throw new Error('Could not find a clear route to ' + body.name);
    leg.end = leg.center.clone().addScaledVector(direction, leg.endRadius);
    leg.length = leg.end.distanceTo(leg.start);
    leg.polar = true;
    leg.angle = leg.from.angleTo(direction);
    leg.axis = new Vector3().crossVectors(leg.from, direction);
    if (leg.axis.lengthSq() < 1e-20) leg.axis.set(Math.abs(leg.from.y) < .9 ? 0 : 1, Math.abs(leg.from.y) < .9 ? 1 : 0, 0).cross(leg.from);
    leg.axis.normalize();
    leg.turn = new Quaternion().setFromAxisAngle(leg.axis, leg.angle);
    const distanceStep = radius => Math.max(0, Math.log(radius / leg.startRadius) / Math.log(leg.approachRatio));
    if (!site && !movingApproach && clear(leg.from)) {
      let swingRadius = SWING_DISTANCE * leg.endRadius;
      for (const { neighbor, offset } of obstacles) {
        if (bodies[neighbor.parent] !== body) swingRadius = Math.min(swingRadius, (offset.length() - neighbor.radius - neighbor.clearance) / 2);
      }
      leg.swingStartFraction = approachTimeAt(distanceStep(swingRadius));
    } else {
      const systemRadius = obstacles.reduce((widestOffset, { offset }) => Math.max(widestOffset, offset.length()), leg.endRadius);
      leg.swingEndFraction = approachTimeAt(distanceStep(EARLY_SWING_CLEARANCE * systemRadius));
    }
  }

  function scheduleSwing(leg) {
    leg.approachDuration = leg.duration;
    leg.swingSpan = Math.max(MIN_SWING_SECONDS, leg.angle / ((1 - SWING_RAMP) * MAX_SWING_RATE));
    if (leg.swingEndFraction !== undefined) {
      leg.approachDuration = Math.max(leg.duration, leg.swingSpan / (leg.swingEndFraction - EARLY_SWING_START));
      leg.duration = leg.approachDuration;
      leg.swingFrom = leg.swingEndFraction * leg.approachDuration - leg.swingSpan;
      return;
    }
    leg.swingFrom = leg.swingStartFraction * leg.duration;
    if (leg.angle > 1e-9) leg.duration = Math.max(leg.duration, leg.swingFrom + leg.swingSpan);
    leg.swingSpan = Math.max(leg.swingSpan, leg.duration - leg.swingFrom);
  }

  function planRoute({ body, target, viewingRadius, movingApproach, sitePosition, departure, minimumTravel, arrival, crossesSystems, reach }, detourRadii = MIN_DETOUR_RADII, climb = null) {
    const legs = [];
    let start = position.clone();
    let weight = 0;
    let routeLength = 0;
    const addLeg = leg => {
      leg.startsTrip = !legs.length;
      leg.duration = Math.max(1, Math.cbrt(leg.length));
      weight += leg.duration;
      routeLength += leg.length;
      legs.push(leg);
      start = leg.end;
    };
    if (climb) addLeg(climb);
    while (legs.length < 32 && !legs.at(-1)?.final) {
      addLeg(planLeg(start, target, viewingRadius, Math.max(viewingRadius, body.radius ?? 0), reach, !!movingApproach, detourRadii));
    }
    const finalLeg = legs.at(-1);
    if (!finalLeg.final) return { blocker: finalLeg.obstacle };
    if (crossesSystems) planSystemArrival(finalLeg, body, viewingRadius, movingApproach, arrival);
    else if (movingApproach) finalLeg.approachStart = movingApproach.position.clone();
    else if (!sitePosition) addSunlitSwing(finalLeg, body);
    const distanceFraction = Math.min(1, Math.log1p(routeLength / TIME_DISTANCE_SCALE)
      / Math.log1p(MAX_TIMED_DISTANCE / TIME_DISTANCE_SCALE));
    if (departure) {
      finalLeg.cruise = true;
      finalLeg.direction = finalLeg.end.clone().sub(finalLeg.start).normalize();
    }
    let approachDuration = Math.max(minimumTravel,
      departure?.duration ?? MIN_TRIP_DURATION + (MAX_TRIP_DURATION - MIN_TRIP_DURATION) * distanceFraction);
    let maneuverTime = 0;
    if (legs.length > 1) {
      let detourTurn = 0;
      for (let i = 1; i < legs.length; i++) {
        detourTurn += normal.subVectors(legs[i - 1].end, legs[i - 1].start)
          .angleTo(courseTangent.subVectors(legs[i].end, legs[i].start));
      }
      const turningTime = DETOUR_TURN_PEAK * detourTurn / MAX_GUIDED_TURN_RATE;
      approachDuration = Math.max(approachDuration, turningTime / MAX_MANEUVER_SHARE);
      maneuverTime = Math.max(turningTime, Math.min(2.2, approachDuration * .55)) / (legs.length - 1);
    }
    for (const leg of legs) {
      leg.duration = leg.duration * (approachDuration - maneuverTime * (legs.length - 1)) / weight;
      if (!leg.final) leg.duration += maneuverTime;
    }
    if (!finalLeg.cruise && finalLeg.approachRatio < 1) {
      finalLeg.duration = Math.max(finalLeg.duration, LOG_APPROACH_PEAK * -Math.log(finalLeg.approachRatio) / MAX_APPROACH_ZOOM_RATE);
    }
    if (legs.length > 1 && !shapeDetours(legs)) return { blocker: legs[0].obstacle };
    for (const leg of legs) {
      let peakRate = 0;
      for (let i = 1; i < 64; i++) {
        peakRate = Math.max(peakRate, leg.cruise ? cruiseRate(i / 64) : legFractionRate(i / 64, leg.approachRatio));
      }
      leg.peakSpeed = leg.length * peakRate / leg.duration;
    }
    if (finalLeg.turn) {
      scheduleSwing(finalLeg);
      const blocker = swingBlocker(finalLeg, reach);
      if (blocker) return { blocker };
    }
    return { legs };
  }

  function chooseRoute(trip) {
    const direct = planRoute(trip);
    if (direct.legs) return direct.legs;
    const { blocker } = direct;
    const climbsFrom = [celestialBodies.find(body => nearSurface(position, body))];
    if (blocker !== climbsFrom[0] && position.distanceTo(blocker.position) < DEPARTURE_CLIMB_REACH * (blocker.radius + blocker.clearance)) climbsFrom.push(blocker);
    for (const body of climbsFrom) {
      if (!body) continue;
      for (const radii of WIDER_DETOUR_RADII) {
        for (const tilt of DEPARTURE_CLIMB_TILTS) {
          const { legs } = planRoute(trip, radii, planClimb(body, radii, tilt, trip.target));
          if (legs) return legs;
        }
      }
    }
    for (const radii of WIDER_DETOUR_RADII) {
      const { legs } = planRoute(trip, radii);
      if (legs) return legs;
    }
    throw new Error('No clear route to ' + trip.body.name);
  }

  function startCourse(body, viewingRadius = body.radius * 2.8, alignmentAngle = 0, movingApproach = null, sitePosition = null, departure = null, minimumTravel = 0, arrival = {}) {
    const target = sitePosition ? { position: sitePosition } : movingApproach ?? body;
    const departureSystem = systemAt(position);
    const crossesSystems = !departure && (movingApproach || celestialBodies.includes(body)) && departureSystem !== systemAnchorOf(movingApproach ? bodies.earth : body);
    const departureExtent = bodiesBySystem.get(departureSystem)
      .reduce((farthest, neighbor) => Math.max(farthest, position.distanceTo(neighbor.position)), 0);
    const reach = crossesSystems ? Math.min(DEPARTURE_REACH * departureExtent, position.distanceTo(target.position) / 2) : Infinity;
    if (crossesSystems && sitePosition) arrival = { siteOffset: arrival.siteOffset ?? sitePosition.clone().sub(body.position) };
    const legs = chooseRoute({ body, target, viewingRadius, movingApproach, sitePosition, departure, minimumTravel, arrival, crossesSystems, reach });
    const finalLeg = legs.at(-1);
    if (legs[0].curve) heading.subVectors(legs[0].curve.v1, position).normalize();
    else if (finalLeg.cruise) heading.copy(finalLeg.direction);
    else {
      courseTangent.subVectors((movingApproach ?? body).position, position);
      heading.copy(courseTangent.lengthSq() > 1e-12 ? courseTangent.normalize() : finalLeg.end.clone().sub(position).normalize());
    }
    const turnAngle = typeof alignmentAngle === 'function' ? alignmentAngle(heading) : alignmentAngle;
    courseElapsed = 0;
    alignmentDuration = turnAngle < .05 ? 0
      : Math.max(MIN_ALIGNMENT_SECONDS, QUINTIC_PEAK_RATE * Math.min(turnAngle, Math.PI) / MAX_GUIDED_TURN_RATE);
    courseDuration = alignmentDuration + legs.reduce((total, leg) => total + leg.duration, 0);
    route = legs;
    destination = body;
    departingFrom = celestialBodies.find(place => nearSurface(position, place)) ?? null;
    viewTurn.active = false;
    rendezvous = movingApproach;
    heldRendezvous = null;
    rendezvousAlignment = 0;
    contactBody = viewingBody = null;
    landingBody = liftoffBody = climbingFrom = null;
    departureArmed = false;
    courseWarp = 0;
    swingAngularVelocity.set(0, 0, 0);
    driveVelocity.set(0, 0, 0);
    driftVelocity.set(0, 0, 0);
  }

  function swingFractionAt(leg, elapsed) {
    return Math.min(1, Math.max(0, elapsed - leg.swingFrom) / leg.swingSpan);
  }

  function swingPoint(leg, swing, { remaining, fraction }, result) {
    const radius = leg.endRadius + (leg.startRadius - leg.endRadius) * remaining;
    arcDirection.copy(leg.from).applyQuaternion(partialTurn.identity().slerp(leg.turn, plateauFraction(swing, SWING_RAMP)));
    if (leg.polar && fraction < .5) {
      return result.subVectors(arcDirection, leg.from).multiplyScalar(radius)
        .addScaledVector(leg.from, (leg.endRadius - leg.startRadius) * fraction).add(leg.start);
    }
    return result.copy(arcDirection).multiplyScalar(radius).add(leg.center);
  }

  function followSwing(leg, progress, approachDuration) {
    const { remaining, fractionRate } = progress;
    const swing = swingFractionAt(leg, leg.elapsed);
    const angularSpeed = leg.angle * plateauRate(swing, SWING_RAMP) / leg.swingSpan;
    const radius = leg.endRadius + (leg.startRadius - leg.endRadius) * remaining;
    viewTurn.progress = plateauFraction(swing, SWING_RAMP);
    viewTurn.base.copy(leg.from).negate();
    viewTurn.turn.copy(leg.turn);
    viewTurn.active = true;
    swingPoint(leg, swing, progress, displacement).sub(position);
    swingAngularVelocity.copy(leg.axis).multiplyScalar(angularSpeed);
    driveVelocity.crossVectors(leg.axis, arcDirection).multiplyScalar(radius * angularSpeed)
      .addScaledVector(arcDirection, (leg.endRadius - leg.startRadius) * fractionRate / approachDuration);
  }

  function followDetour(leg, t, approachDuration) {
    const entryRate = leg.startsTrip ? 0 : 1;
    const u = smoothStep7(t) + entryRate * t * (1 - t) ** 6 - (1 - t) * t ** 6;
    const rate = smoothRate7(t) + entryRate * (1 - t) ** 5 * (1 - 7 * t) + t ** 5 * (7 * t - 6);
    const { v0, v1, v2, v3 } = leg.curve;
    const remaining = 1 - u;
    leg.curve.getPoint(u, displacement).sub(position);
    courseTangent.copy(v1).sub(v0).multiplyScalar(3 * remaining ** 2)
      .addScaledVector(normal.copy(v2).sub(v1), 6 * remaining * u)
      .addScaledVector(normal.copy(v3).sub(v2), 3 * u ** 2);
    curveAcceleration.copy(v2).addScaledVector(v1, -2).add(v0).multiplyScalar(6 * remaining)
      .addScaledVector(normal.copy(v3).addScaledVector(v2, -2).add(v1), 6 * u);
    const progressRate = rate / approachDuration;
    driveVelocity.copy(courseTangent).multiplyScalar(progressRate);
    swingAngularVelocity.crossVectors(courseTangent, curveAcceleration)
      .multiplyScalar(progressRate / Math.max(1e-12, courseTangent.lengthSq()));
    heading.copy(courseTangent).normalize();
    if (route[1]?.final) {
      const towardTarget = smoothStep5(t);
      if (route[1].cruise) normal.copy(route[1].direction);
      else normal.subVectors(rendezvous?.position ?? destination.position, position).normalize();
      heading.multiplyScalar(1 - towardTarget).addScaledVector(normal, towardTarget).normalize();
    }
  }

  function advanceCourse(seconds) {
    const remainingAlignment = Math.max(0, alignmentDuration - courseElapsed);
    courseElapsed = Math.min(courseDuration, courseElapsed + seconds);
    seconds -= remainingAlignment;
    while (seconds > 0 && route.length) {
      const leg = route[0];
      const step = Math.min(seconds, leg.duration - leg.elapsed,
        leg.curve ? MAX_DETOUR_STEP : leg.turn ? MAX_GUIDED_SWING_STEP : Infinity);
      leg.elapsed += step;
      seconds -= step;
      viewTurn.active = false;
      if (leg.duration - leg.elapsed < 1e-9) leg.elapsed = leg.duration;
      const approachDuration = leg.approachDuration ?? leg.duration;
      const t = Math.min(1, leg.elapsed / approachDuration);
      const { remaining, fraction, fractionRate } = legProgress(leg, t);
      if (leg.curve) {
        followDetour(leg, t, approachDuration);
      } else if (leg.turn) {
        followSwing(leg, legMotion, approachDuration);
      } else {
        if (fraction < .5) displacement.subVectors(leg.end, leg.start).multiplyScalar(fraction).add(leg.start).sub(position);
        else displacement.subVectors(leg.start, leg.end).multiplyScalar(remaining).add(leg.end).sub(position);
        driveVelocity.subVectors(leg.end, leg.start).multiplyScalar(fractionRate / approachDuration);
        if (rendezvous) {
          normal.subVectors(rendezvous.position, leg.approachStart);
          displacement.addScaledVector(normal, fraction);
          driveVelocity.addScaledVector(normal, fractionRate / approachDuration);
        }
      }
      if (rendezvous && !leg.curve) rendezvousAlignment = smoothStep5(Math.max(0, Math.min(1, (t - RENDEZVOUS_TURN_START) / RENDEZVOUS_TURN_SPAN)));
      if (!leg.curve && !leg.turn) swingAngularVelocity.set(0, 0, 0);
      const speed = driveVelocity.length();
      const relativeSpeed = leg.peakSpeed > 0 ? Math.min(1, speed / leg.peakSpeed) : 0;
      const envelope = 64 * t ** 3 * (1 - t) ** 3;
      const distanceScale = Math.min(1.2, Math.max(0, Math.log10(1 + leg.peakSpeed / 3000) / 4));
      courseWarp = (.5 * relativeSpeed ** .35 + .5 * envelope) * distanceScale;
      const distance = displacement.length();
      if (distance > 0) move(displacement.divideScalar(distance), distance);
      if (!destination) return;
      if (!leg.curve) {
        if (leg.cruise) {
          normal.subVectors(destination.position, position).normalize();
          viewTurn.progress = smoothStep5(Math.max(0, Math.min(1, (t - CRUISE_LOOK_BACK_START) / (1 - CRUISE_LOOK_BACK_START))));
          viewTurn.base.copy(leg.direction);
          viewTurn.turn.setFromUnitVectors(leg.direction, normal);
          viewTurn.active = true;
          heading.copy(leg.direction).applyQuaternion(partialTurn.identity().slerp(viewTurn.turn, viewTurn.progress));
        } else {
          heading.subVectors(rendezvous?.position ?? destination.position, position);
          if (heading.lengthSq() > 1e-12) heading.normalize();
          else heading.copy(courseTangent);
        }
      }
      if (leg.elapsed === leg.duration) {
        route.shift();
        if (leg.final) {
          viewingBody = destination;
          heldRendezvous = rendezvous;
          if (heldRendezvous) matchMotion(heldRendezvous.position, heldRendezvous.velocity);
          driveVelocity.set(0, 0, 0);
          cancelCourse();
        }
      }
    }
  }

  function advance(requestedVelocity, seconds) {
    if (seconds <= 0) return;
    if (destination) {
      advanceCourse(seconds);
      return;
    }
    const requestedSpeedSquared = requestedVelocity.lengthSq();
    const thrusting = requestedSpeedSquared > 0;
    if (landingBody) {
      advanceLanding(seconds, thrusting);
      return;
    }
    if (viewingBody) {
      if (!thrusting) {
        if (heldRendezvous) matchMotion(heldRendezvous.position, heldRendezvous.velocity);
        return;
      }
      releaseViewingHold();
    }
    if (contactBody) {
      if (!thrusting) releaseThrust();
      if (!thrusting || !departureArmed) return;
      beginLiftoff();
    }
    const responseRate = thrusting ? 4.8 : 7.5;
    if (!thrusting && !liftoffBody) climbingFrom = null;
    if (liftoffBody) seconds = advanceLiftoff(requestedVelocity, seconds, responseRate, thrusting);
    const requestedSpeed = Math.sqrt(requestedSpeedSquared);
    while (seconds > 0) {
      throttledVelocity.copy(requestedVelocity);
      if (thrusting) {
        throttledVelocity.divideScalar(requestedSpeed);
        throttledVelocity.multiplyScalar(Math.min(requestedSpeed, approachSpeedLimit(position, throttledVelocity, terrains)));
      }
      const speedBound = Math.min(MAX_MANUAL_SPEED,
        Math.sqrt(Math.max(throttledVelocity.lengthSq(), driveVelocity.lengthSq())) + driftVelocity.length());
      let step = seconds;
      if (speedBound * seconds > SMALLEST_BODY_RADIUS * MAX_GRAVITY_STEP_FRACTION) {
        let closestDistanceSquared = Infinity;
        for (const body of celestialBodies) {
          closestDistanceSquared = Math.min(closestDistanceSquared, position.distanceToSquared(body.position));
        }
        const reach = Math.max(SMALLEST_BODY_RADIUS, Math.sqrt(closestDistanceSquared)) * MAX_GRAVITY_STEP_FRACTION;
        const speedNow = Math.min(MAX_MANUAL_SPEED, driveVelocity.length() + driftVelocity.length());
        const speedGain = Math.min(MAX_MANUAL_SPEED, throttledVelocity.distanceTo(driveVelocity)) * responseRate;
        step = Math.min(seconds, 2 * reach / (speedNow + Math.sqrt(speedNow * speedNow + 2 * speedGain * reach)));
      }
      advanceManual(throttledVelocity, step, responseRate, thrusting);
      if (contactBody || landingBody) return;
      seconds -= step;
    }
  }

  function integrateDrive(requestedVelocity, seconds, responseRate) {
    const velocityBlend = -Math.expm1(-responseRate * seconds);
    displacement.copy(driveVelocity).sub(requestedVelocity).multiplyScalar(velocityBlend / responseRate)
      .addScaledVector(requestedVelocity, seconds);
    driveVelocity.lerp(requestedVelocity, velocityBlend);
  }

  function levelClimbOut(requestedVelocity) {
    const holdBody = climbingFrom;
    const sinkSpeed = descentSine(requestedVelocity, holdBody);
    if (sinkSpeed < MIN_POWERED_LANDING_DESCENT * requestedVelocity.length()) climbingFrom = null;
    if (sinkSpeed > 0) requestedVelocity.addScaledVector(normal, sinkSpeed);
    const climbSpeed = driveVelocity.dot(normal);
    if (climbSpeed < 0) driveVelocity.addScaledVector(normal, -climbSpeed);
    return holdBody;
  }

  function advanceManual(requestedVelocity, seconds, responseRate, thrusting) {
    const climbBody = climbingFrom ? levelClimbOut(requestedVelocity) : null;
    integrateDrive(requestedVelocity, seconds, responseRate);
    const holdBody = thrusting ? climbBody ?? altitudeHoldBody(requestedVelocity) : null;
    applyGravity(seconds / 2, holdBody);
    settleSurfaceDrift(seconds);
    displacement.addScaledVector(driftVelocity, seconds);
    const distance = displacement.length();
    if (distance > 0) {
      displacement.divideScalar(distance);
      const travel = Math.min(distance, MAX_MANUAL_SPEED * seconds);
      move(displacement, travel, seconds, thrusting);
      if (contactBody || landingBody) return;
    }
    applyGravity(seconds / 2, holdBody);
  }

  reset();
  return {
    position, advance, reset, shiftOrigin, holdAt, matchMotion, releaseViewingHold, startCourse, cancelCourse: abandonCourse, releaseThrust, heading, driveVelocity, driftVelocity, swingAngularVelocity,
    get destination() { return destination; },
    get viewingBody() { return viewingBody; },
    get contactBody() { return contactBody; },
    get landingBody() { return landingBody; },
    get liftoffBody() { return liftoffBody; },
    get surfaceProgress() {
      if (landingBody) return surfaceElapsed / landingDuration;
      return liftoffBody ? surfaceElapsed / LIFTOFF_SECONDS : 0;
    },
    get liftoffThrust() { return liftoffBody ? liftoffThrust(surfaceElapsed / LIFTOFF_SECONDS) : 0; },
    get courseWarp() { return courseWarp; },
    get viewTurn() { return viewTurn.active ? viewTurn : null; },
    get courseDuration() { return courseDuration; },
    get courseProgress() { return destination ? courseElapsed / courseDuration : Number(!!viewingBody); },
    get alignmentProgress() { return alignmentDuration ? Math.min(1, courseElapsed / alignmentDuration) : 1; },
    get avoidingBody() { return route[0]?.obstacle; },
    get rendezvousAlignment() { return rendezvousAlignment; },
  };
}

export function firstContact(position, direction, maxDistance, ignore = null, visual = false, terrains = null, earthMargin = 0) {
  let contact = null;
  for (const body of celestialBodies) {
    if (body === ignore) continue;
    const radius = body.radius + (visual ? 0 : body.clearance) + (body === bodies.earth ? earthMargin : 0);
    const terrain = terrainFor(terrains, body);
    toCenter.subVectors(body.position, position);
    const alongRay = toCenter.dot(direction);
    if (alongRay <= 0 && !terrain) continue;

    perpendicular.copy(toCenter).addScaledVector(direction, -alongRay);
    const missSquared = perpendicular.lengthSq();
    const outerRadius = radius + (terrain?.maximumHeight ?? 0);
    const depthSquared = outerRadius ** 2 - missSquared;
    if (depthSquared < 0) continue;

    const halfChord = Math.sqrt(depthSquared);
    let entry = Math.max(0, alongRay - halfChord);
    if (terrain) {
      let end = Math.min(maxDistance, alongRay + halfChord, contact?.distance ?? Infinity);
      const innerDepthSquared = (radius + terrain.minimumHeight) ** 2 - missSquared;
      if (innerDepthSquared >= 0) {
        const innerEntry = alongRay - Math.sqrt(innerDepthSquared);
        if (innerEntry >= entry) end = Math.min(end, innerEntry);
      }
      if (entry > end) continue;
      terrainRayStart.copy(toCenter).negate();
      entry = terrain.contactDistance(terrainRayStart, direction, radius, entry, end);
    }
    if (entry <= maxDistance && (!contact || entry < contact.distance)) {
      contact = { body, distance: entry };
    }
  }
  return contact;
}
