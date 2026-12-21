import { worlds } from './world-catalog.js';
import { Matrix4, Vector3 } from './vendor/three.module.min.js';

export const ASTRONOMICAL_UNIT = 149597870.7;
export const LIGHT_YEAR = 9460730472580.8;
export const PARSEC = 30856775814913.673;
const degree = Math.PI / 180;
const obliquity = 23.43928 * degree;
const xAxis = new Vector3(1, 0, 0);
const zAxis = new Vector3(0, 0, 1);

const SATELLITE_EPOCH = 2461378.5;

export function centuriesSinceJ2000(date) {
  const julianDate = date.getTime() / 86400000 + 2440587.5;
  return (julianDate - 2451545) / 36525;
}

export function heliocentricPosition(key, centuries) {
  const orbit = worlds[key].orbit;
  if (!Array.isArray(orbit)) {
    const motion = 360 * 100 / orbit.distanceAU ** 1.5;
    const longitude = (orbit.longitudeDegrees + motion * centuries) * degree;
    return new Vector3(Math.cos(longitude), Math.sin(longitude), 0).multiplyScalar(orbit.distanceAU);
  }
  const [base, rates] = orbit;
  const [semiMajorAxis, eccentricity, inclination, meanLongitude, perihelionLongitude, nodeLongitude] =
    base.map((value, i) => value + rates[i] * centuries);
  const meanAnomaly = ((((meanLongitude - perihelionLongitude) % 360) + 540) % 360 - 180) * degree;
  let eccentricAnomaly = meanAnomaly + eccentricity * Math.sin(meanAnomaly);
  for (let i = 0; i < 8; i++) {
    const error = eccentricAnomaly - eccentricity * Math.sin(eccentricAnomaly) - meanAnomaly;
    eccentricAnomaly -= error / (1 - eccentricity * Math.cos(eccentricAnomaly));
  }
  return new Vector3(
    semiMajorAxis * (Math.cos(eccentricAnomaly) - eccentricity),
    semiMajorAxis * Math.sqrt(1 - eccentricity ** 2) * Math.sin(eccentricAnomaly),
    0,
  )
    .applyAxisAngle(zAxis, (perihelionLongitude - nodeLongitude) * degree)
    .applyAxisAngle(xAxis, inclination * degree)
    .applyAxisAngle(zAxis, nodeLongitude * degree);
}

export function satelliteOrbit(key, centuries) {
  const [x, y, z, poleX, poleY, poleZ, period] = worlds[key].satelliteState;
  const days = centuries * 36525 + 2451545 - SATELLITE_EPOCH;
  const normal = new Vector3(poleX, poleY, poleZ).normalize();
  return {
    offset: new Vector3(x, y, z).applyAxisAngle(normal, 2 * Math.PI * (days / period % 1)),
    normal,
  };
}

export function plutoCharonOrbit(centuries) {
  const poleRightAscension = 132.993;
  const normal = eclipticPole(poleRightAscension, -6.163);
  const days = centuries * 36525;
  const meridian = ((302.695 + 56.3625225 * days) % 360) * degree;
  const offset = eclipticPole(poleRightAscension + 90, 0)
    .applyAxisAngle(normal, meridian).multiplyScalar(19600);
  return { offset, normal };
}

function frameAround(primary, up) {
  const first = primary.clone().normalize();
  const third = up.clone().addScaledVector(first, -up.dot(first)).normalize();
  const second = third.clone().cross(first);
  return new Matrix4().makeBasis(first, second, third);
}

export function eclipticToWorld(eclipticSunDirection, worldSunDirection) {
  const ecliptic = frameAround(eclipticSunDirection, zAxis);
  const world = frameAround(worldSunDirection, new Vector3(0, 1, 0));
  return world.multiply(ecliptic.transpose());
}

export function eclipticPole(rightAscension, declination) {
  const ra = rightAscension * degree;
  const dec = declination * degree;
  return new Vector3(Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec))
    .applyAxisAngle(xAxis, -obliquity);
}
