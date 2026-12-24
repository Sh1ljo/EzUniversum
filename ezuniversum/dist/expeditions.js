import { Vector3 } from './vendor/three.module.min.js';
import { bodies } from './flight.js';

const radians = Math.PI / 180;
const pleasantSunHeights = [25 * radians, 50 * radians];
const chosenSunHeight = 38 * radians;
const darkSunHeight = 10 * radians;
const unseenTurnRadii = 500;
const finalDescentKm = 10;

function clampToUnit(value) {
  return Math.max(-1, Math.min(1, value));
}

export const expeditions = [
  {
    id: 'apollo-11',
    name: 'Apollo 11',
    date: 'July 1969',
    summary: 'Neil Armstrong and Buzz Aldrin flew the lunar module Eagle to the Sea of Tranquility while Michael Collins orbited overhead in Columbia.',
    finale: 'Apollo 11 complete. Tranquility Base, July 20, 1969.',
    steps: [
      {
        kind: 'land', body: 'moon', site: 'Tranquility Base', latitude: .674, longitude: 23.473, rangeKm: 20,
        task: 'Land within 20 km of Tranquility Base in the Sea of Tranquility.',
        history: 'On July 20, 1969, Armstrong steered Eagle past a boulder field and set down several kilometers beyond the planned point.',
      },
      {
        kind: 'walk', body: 'moon', meters: 60,
        task: 'Step out, then walk 60 m.',
        history: 'Armstrong walked about 60 m east to Little West crater, the farthest anyone went from Eagle during the moonwalk.',
      },
    ],
  },
  {
    id: 'new-horizons',
    name: 'New Horizons',
    date: 'July 2015',
    summary: 'After nine and a half years in flight, New Horizons made the first close pass of Pluto and Charon and did not stop.',
    finale: 'New Horizons complete. Pluto and Charon, July 14, 2015.',
    steps: [
      {
        kind: 'flyby', body: 'pluto', site: 'Sputnik Planitia', latitude: 20, longitude: 180, rangeKm: 600, altitudeKm: 12500,
        task: 'Fly at 12,500 km altitude or lower within 600 km of Sputnik Planitia, the left lobe of Pluto’s heart.',
        history: 'New Horizons passed 12,500 km above Pluto on July 14, 2015, moving at about 50,000 km/h.',
      },
      {
        kind: 'flyby', body: 'charon', site: 'Mordor Macula', latitude: 90, longitude: 0, rangeKm: 400, altitudeKm: 28800,
        task: 'Fly within 28,800 km of the surface and within 400 km of Charon’s north pole.',
        history: 'About 14 minutes after Pluto, New Horizons passed roughly 28,800 km from Charon and imaged its red north polar cap, Mordor Macula.',
      },
    ],
  },
  {
    id: 'huygens',
    name: 'Huygens',
    date: 'January 2005',
    summary: 'The European Huygens probe rode to Saturn on NASA’s Cassini orbiter, then dropped through Titan’s haze to make the most distant landing ever.',
    finale: 'Huygens complete. Titan, January 14, 2005.',
    steps: [
      {
        kind: 'flyby', body: 'titan', site: 'Huygens entry point', latitude: -10.3, longitude: 167.7, rangeKm: 300, altitudeKm: 1270,
        task: 'Descend to 1,270 km altitude or lower within 300 km of the Huygens landing region.',
        history: 'Cassini released Huygens on December 25, 2004. Three weeks later the probe struck the upper atmosphere at about 6 km/s.',
      },
      {
        kind: 'land', body: 'titan', site: 'Huygens landing site', latitude: -10.3, longitude: 167.7, rangeKm: 30,
        task: 'Land within 30 km of the Huygens site, on the dark plain beside the bright Adiri region.',
        history: 'After 2 hours and 27 minutes under parachutes, Huygens landed and sent data from the surface for 72 minutes.',
      },
    ],
  },
  {
    id: 'curiosity',
    name: 'Curiosity',
    date: 'August 2012',
    summary: 'NASA’s Curiosity rover landed in Gale Crater to read the layered rocks of Mount Sharp for signs of ancient habitable environments.',
    finale: 'Curiosity complete. Gale Crater, August 6, 2012.',
    steps: [
      {
        kind: 'flyby', body: 'mars', site: 'Gale Crater', latitude: -4.59, longitude: 137.44, rangeKm: 300, altitudeKm: 125,
        task: 'Descend to 125 km altitude or lower within 300 km of Gale Crater.',
        history: 'Curiosity reached the top of the Martian atmosphere at nearly 6 km/s, starting the “seven minutes of terror”.',
      },
      {
        kind: 'land', body: 'mars', site: 'Bradbury Landing', latitude: -4.5895, longitude: 137.4417, rangeKm: 10,
        task: 'Land within 10 km of Bradbury Landing on the floor of Gale Crater.',
        history: 'A rocket-powered sky crane lowered the rover on cables. It touched down about 2.4 km from the center of its 20 by 7 km target.',
      },
      {
        kind: 'walk', body: 'mars', meters: 4.5,
        task: 'Step out, then move 4.5 m.',
        history: 'On August 22, 2012, Curiosity’s first drive took it 4.5 m forward before it turned and backed up.',
      },
    ],
  },
  {
    id: 'dawn',
    name: 'Dawn at Ceres',
    date: '2015–2018',
    summary: 'NASA’s Dawn spacecraft mapped Ceres from orbit. Continue its survey with a fictional landing on the floor of Occator Crater, just east of the bright Cerealia Facula salt deposit.',
    finale: 'Dawn at Ceres complete. Touchdown in Occator Crater.',
    steps: [
      {
        kind: 'land', body: 'ceres', site: 'Occator Crater', latitude: 19.5, longitude: 240.5, rangeKm: 8,
        task: 'Land on the crater floor within 8 km of the marker, just east of Cerealia Facula.',
        history: 'Dawn entered Ceres orbit in March 2015. Its later passes over Occator showed bright deposits left by salty water.',
      },
    ],
  },
  {
    id: 'venera-9',
    name: 'Venera 9',
    date: 'October 1975',
    summary: 'The Soviet Venera 9 orbiter was the first spacecraft to orbit Venus, and its lander returned the first photographs from another planet’s surface.',
    finale: 'Venera 9 complete. Venus, October 22, 1975.',
    steps: [
      {
        kind: 'flyby', body: 'venus', site: 'Venera 9 descent region', latitude: 31.01, longitude: 291.64, rangeKm: 300, altitudeKm: 50,
        task: 'Descend to 50 km altitude or lower within 300 km of the Venera 9 landing region.',
        history: 'Venera 9’s parachute slowed the capsule to 50 metres per second at 63 km. The parachute was released at 50 km, and the lander sank through the clouds for about 20 minutes.',
      },
      {
        kind: 'land', body: 'venus', site: 'Venera 9 landing site', latitude: 31.01, longitude: 291.64, rangeKm: 20,
        task: 'Land within 20 km of the Venera 9 landing site.',
        history: 'The dense air braked the lander to 7 metres per second at touchdown. Its cameras began working 2 minutes later and sent for 53 minutes, the first photographs from another planet’s surface.',
      },
    ],
  },
  {
    id: 'mars-pathfinder',
    name: 'Mars Pathfinder',
    date: 'July 1997',
    summary: 'NASA’s Mars Pathfinder bounced to a landing in Ares Vallis inside a cocoon of airbags, then deployed Sojourner, the first wheeled robot to drive on another planet.',
    finale: 'Mars Pathfinder complete. Ares Vallis, July 4, 1997.',
    steps: [
      {
        kind: 'flyby', body: 'mars', site: 'Ares Vallis', latitude: 19.13, longitude: 326.78, rangeKm: 300, altitudeKm: 125,
        task: 'Descend to 125 km altitude or lower within 300 km of Ares Vallis.',
        history: 'Pathfinder entered the atmosphere from a hyperbolic trajectory at about 7.3 km/s. A heat shield and supersonic parachute slowed it to 68 metres per second before the airbags inflated.',
      },
      {
        kind: 'land', body: 'mars', site: 'Pathfinder landing site', latitude: 19.13, longitude: 326.78, rangeKm: 10,
        task: 'Land within 10 km of the Pathfinder site in Ares Vallis, an ancient flood plain.',
        history: 'The airbag cocoon cushioned the impact, and the lander bounced and rolled to a stop in the flood-scoured rocks of Ares Vallis.',
      },
      {
        kind: 'walk', body: 'mars', meters: 8,
        task: 'Step out, then move 8 m.',
        history: 'Sojourner rolled off its ramp on July 5, 1997, the first wheeled vehicle to drive on another planet.',
      },
    ],
  },
  {
    id: 'cassini-enceladus',
    name: 'Cassini at Enceladus',
    date: 'October 2015',
    summary: 'NASA’s Cassini orbiter found a plume of water erupting from Enceladus’s south pole. Its deepest dive through the plume, in October 2015, sampled the ocean spray.',
    finale: 'Cassini complete. Enceladus plume dive, October 28, 2015.',
    steps: [
      {
        kind: 'flyby', body: 'enceladus', site: 'South polar terrain', latitude: -90, longitude: 0, rangeKm: 100, altitudeKm: 50,
        task: 'Fly within 50 km of the surface and within 100 km of Enceladus’s south pole.',
        history: 'On October 28, 2015, Cassini passed 49 km above the south polar terrain, flying through a plume venting from the south polar region.',
      },
    ],
  },
  {
    id: 'galileo-europa',
    name: 'Galileo at Europa',
    date: '1996–2003',
    summary: 'Galileo was the first spacecraft to orbit an outer planet. Its close flybys of Europa gathered evidence for a salty ocean hidden beneath the ice.',
    finale: 'Galileo complete. Europa, 1996–2003.',
    steps: [
      {
        kind: 'flyby', body: 'europa', site: 'Conamara Chaos', latitude: 9.7, longitude: 87.3, rangeKm: 250, altitudeKm: 300,
        task: 'Fly within 300 km of the surface and within 250 km of Conamara Chaos, Europa’s broken chaos terrain.',
        history: 'Galileo imaged Conamara Chaos on its E6 pass on February 20, 1997, at up to 54 metres per pixel. The images resolved polygonal blocks of ice jumbled like drift ice on a frozen sea.',
      },
      {
        kind: 'flyby', body: 'europa', site: 'Pwyll crater', latitude: -25.2, longitude: 88.6, rangeKm: 250, altitudeKm: 200,
        task: 'Fly within 200 km of the surface and within 250 km of Pwyll crater.',
        history: 'Galileo’s closest Europa passes skimmed about 200 km above the ice. Pwyll is a 45 km crater with a dark central region about 25 km across and a central peak rising about 600 metres.',
      },
    ],
  },
];

export function createExpeditionTracker(flight, terrains) {
  const offset = new Vector3();
  const site = new Vector3();
  const sunward = new Vector3();
  const pole = new Vector3();
  const siteAcrossPole = new Vector3();
  const sunAcrossPole = new Vector3();
  const siteProgress = { distanceKm: 0, altitudeKm: 0 };
  let expedition = null;
  let stepIndex = 0;
  let walkedMeters = 0;

  function siteDirection(step, result) {
    const latitude = step.latitude * radians;
    const longitude = step.longitude * radians;
    return result.set(Math.cos(latitude) * Math.cos(longitude), Math.sin(latitude), -Math.cos(latitude) * Math.sin(longitude))
      .applyQuaternion(terrains.get(bodies[step.body]).rotation);
  }

  function siteStep() {
    if (!expedition) return null;
    for (let index = Math.min(stepIndex, expedition.steps.length - 1); index >= 0; index--) {
      if (expedition.steps[index].kind !== 'walk') return expedition.steps[index];
    }
    return null;
  }

  function sunHeight(step) {
    sunward.subVectors(bodies.sun.position, bodies[step.body].position).normalize();
    return Math.asin(clampToUnit(siteDirection(step, site).dot(sunward)));
  }

  function isDark(step) {
    return sunHeight(step) < darkSunHeight;
  }

  function turnSiteIntoDaylight(step, viewer) {
    const body = bodies[step.body];
    const terrain = terrains.get(body);
    if (!terrain.spins || viewer.distanceTo(body.position) < unseenTurnRadii * body.radius) return false;
    const height = sunHeight(step);
    if (height >= pleasantSunHeights[0] && height <= pleasantSunHeights[1]) return false;
    pole.set(0, 1, 0).applyQuaternion(terrain.rotation);
    siteAcrossPole.copy(site).projectOnPlane(pole);
    sunAcrossPole.copy(sunward).projectOnPlane(pole);
    const daySwing = siteAcrossPole.length() * sunAcrossPole.length();
    if (daySwing < 1e-6) return false;
    const steadyHeight = site.dot(pole) * sunward.dot(pole);
    const hourAngle = Math.acos(clampToUnit((Math.sin(chosenSunHeight) - steadyHeight) / daySwing));
    const towardNoon = Math.atan2(siteAcrossPole.cross(sunAcrossPole).dot(pole), site.dot(sunward) - steadyHeight);
    terrain.rotateAboutPole(towardNoon - (towardNoon < 0 ? -hourAngle : hourAngle));
    return true;
  }

  function approachPosition(step, result) {
    return approachOffset(step, result).add(bodies[step.body].position);
  }

  function approachOffset(step, result) {
    const body = bodies[step.body];
    siteDirection(step, result);
    const altitudeKm = step.kind === 'flyby' ? step.altitudeKm + 1 : 1.2;
    const elevationKm = terrains.get(body).heightAt(result);
    return result.multiplyScalar(body.radius + elevationKm + altitudeKm);
  }

  function surfaceDistance(step, position) {
    const body = bodies[step.body];
    offset.subVectors(position, body.position);
    return offset.angleTo(siteDirection(step, site)) * body.radius;
  }

  function measureSite(step) {
    const body = bodies[step.body];
    siteProgress.distanceKm = surfaceDistance(step, flight.position);
    siteProgress.altitudeKm = altitudeAboveTerrain(body);
    return siteProgress;
  }

  function aboveLandingZone(step) {
    if (step.kind !== 'land') return false;
    const { distanceKm, altitudeKm } = measureSite(step);
    return distanceKm <= step.rangeKm && altitudeKm <= finalDescentKm;
  }

  function altitudeAboveTerrain(body) {
    return offset.length() - body.radius - terrains.get(body).heightAt(offset);
  }

  function reachedWalk(step, walkedKm) {
    if (flight.contactBody !== bodies[step.body]) return false;
    walkedMeters = Math.min(step.meters, walkedMeters + walkedKm * 1000);
    return walkedMeters >= step.meters;
  }

  function reachedSite(step) {
    const body = bodies[step.body];
    if (step.kind === 'land' && flight.contactBody !== body) return false;
    if (step.kind === 'flyby' && (flight.contactBody || flight.viewingBody)) return false;
    if (surfaceDistance(step, flight.position) > step.rangeKm) return false;
    if (step.kind === 'land') return true;
    return altitudeAboveTerrain(body) <= step.altitudeKm;
  }

  function update(walkedKm = 0) {
    const step = expedition?.steps[stepIndex];
    if (!step || flight.destination) return false;
    const reached = step.kind === 'walk' ? reachedWalk(step, walkedKm) : reachedSite(step);
    if (!reached) return false;
    stepIndex++;
    if (expedition.steps[stepIndex]?.kind === 'walk') walkedMeters = 0;
    return true;
  }

  function start(id) {
    expedition = expeditions.find(entry => entry.id === id) ?? null;
    if (!expedition) throw new Error('Unknown expedition ' + id);
    stepIndex = 0;
    walkedMeters = 0;
  }

  function stop() {
    expedition = null;
    stepIndex = 0;
    walkedMeters = 0;
  }

  return {
    get expedition() { return expedition; },
    get stepIndex() { return stepIndex; },
    get step() { return expedition?.steps[stepIndex] ?? null; },
    get siteStep() { return siteStep(); },
    get complete() { return !!expedition && stepIndex === expedition.steps.length; },
    get walkedMeters() { return walkedMeters; },
    start, stop, update, sunHeight, isDark, turnSiteIntoDaylight, siteDirection, approachPosition, approachOffset, surfaceDistance, measureSite, aboveLandingZone,
  };
}
