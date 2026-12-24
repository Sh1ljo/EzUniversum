import { worlds, mapFile } from './world-catalog.js';
import { Euler, Quaternion, Vector3 } from './vendor/three.module.min.js';
import { autoCruiseTarget, bodies, createFlight, galacticNorth, gravityAt, inHomeSystem, largeMagellanicCloud, lightSource, MAX_CRUISE_SPEED, MAX_GUIDED_TURN_RATE, nearestBodyAt, orbitStartKeys, QUINTIC_PEAK_RATE, recenterOn, RENDEZVOUS_TURN_SPAN, sombreroGalaxy, SPEED_OF_LIGHT, stepAutoCruise, systemAt } from './flight.js';
import { ASTRONOMICAL_UNIT, LIGHT_YEAR } from './ephemeris.js';
import { createDocking, stationDestination } from './docking.js';
import { encyclopedia, ENCYCLOPEDIA_ORDER, nameInSentence } from './encyclopedia.js';
import { bestNameMatch, normalizeSearchText } from './text-search.js';
import { createScene } from './scene.js';
import { rollHeading, steerByDrag } from './steering.js';
import { loadTerrains } from './rocky-terrain.js';
import { createSurfaceWalk } from './surface-walk.js';
import { createExpeditionTracker, expeditions } from './expeditions.js';
import { createInputMode, createTouchPad, gameKey } from './controls.js';
import { Matrix4 } from './vendor/three.module.min.js';

const byId = (id) => document.getElementById(id);
const viewport = byId('viewport');
const speedReadout = byId('speed-readout');
const speedValue = byId('speed-value');
const speedArcFill = byId('speed-arc-fill');
const telemetryAltitude = byId('telemetry-altitude');
const telemetryNearest = byId('telemetry-nearest');
const telemetryGravity = byId('telemetry-gravity');
const telemetryAcceleration = new Vector3();
const TELEMETRY_INTERVAL_MS = 100;
const SPEED_ARC_SCALE = Math.log(MAX_CRUISE_SPEED);
const targetTag = byId('target-tag');
const targetLabel = targetTag.querySelector('span');
const courseControls = byId('course-controls');
const courseButton = byId('course-button');
const courseProgress = byId('course-progress');
const flightStatus = byId('flight-status');
const reticle = byId('reticle');
const dockingHud = byId('docking-hud');
const dockingHint = byId('docking-hint');
const dockingSteps = byId('docking-steps').children;
const dockingReadouts = byId('docking-readouts');
const dockingTarget = byId('docking-target');
const dockingRange = byId('docking-range');
const dockingSpeed = byId('docking-speed');
const dockingActionLabel = byId('docking-action-label');
const dockingViewLabel = byId('docking-view-label');
const dockingAction = byId('docking-action');
const dockingSkip = byId('docking-skip');
const dockingView = byId('docking-view');
const dockingMarker = byId('docking-marker');
const dockingMarkerLabel = dockingMarker.querySelector('span');
const flightNav = byId('flight-nav');
const guide = byId('guide');
const infoToggle = byId('info-toggle');
const searchToggle = byId('search-toggle');
const searchPanel = byId('search-panel');
const searchQuery = byId('destination-query');
const expeditionToggle = byId('expedition-toggle');
const expeditionPanel = byId('expedition-panel');
const expeditionAction = byId('expedition-action');
const expeditionStop = byId('expedition-stop');
const expeditionStatus = byId('expedition-status');
const expeditionHud = byId('expedition-hud');
const expeditionHudHeading = byId('expedition-hud-heading');
const expeditionObjective = byId('expedition-objective');
const expeditionHint = byId('expedition-hint');
const expeditionHudAction = byId('expedition-hud-action');
const expeditionAim = byId('expedition-aim');
const expeditionWalkProgress = byId('expedition-walk-progress');
const expeditionWalkDistance = byId('expedition-walk-distance');
const expeditionWalkBar = byId('expedition-walk-bar');
const expeditionSiteProgress = byId('expedition-site-progress');
const expeditionSiteDistance = byId('expedition-site-distance');
const expeditionAltitude = byId('expedition-altitude');
const expeditionMarker = byId('expedition-marker');
const expeditionMarkerLabel = expeditionMarker.querySelector('span');
const encyclopediaQuery = byId('encyclopedia-query');
const guideBrowse = byId('guide-browse');
const catalogFilters = byId('catalog-filters');
const catalog = byId('catalog');
const guideBack = byId('guide-back');
const bodyFamily = byId('body-family');
const encyclopediaEmpty = byId('encyclopedia-empty');
const encyclopediaMatch = byId('encyclopedia-match');
const nearestName = byId('nearest-name');
const nearestRange = byId('nearest-range');
const followNearestButton = byId('follow-nearest');
const bodyDistance = byId('body-distance');
const bodyLightTime = byId('body-light-time');
const bodyMissions = byId('body-missions');
const bodyMissionList = byId('body-mission-list');
const guideBody = byId('guide-body');
const guideFly = byId('guide-fly');
const bodyName = byId('body-name');
const tabButtons = [...document.querySelectorAll('[data-tab]')];
const cameraToggle = byId('camera-toggle');
const dialog = byId('dialog');
const bottomHud = byId('bottom-hud');
const touchPad = byId('touch-pad');
const touchThrust = byId('touch-thrust');
const touchReverse = byId('touch-reverse');
const touchStepOut = byId('touch-step-out');
const touchBoard = byId('touch-board');
const touchSprint = byId('touch-sprint');
const touchJump = byId('touch-jump');
const touchFlightButtons = [...touchPad.querySelectorAll('[data-flight]')];
const markerPlates = [expeditionHud, dockingHud, bottomHud].map(element => ({ element, left: 0, right: 0, top: 0, bottom: 0 }));
const markerHalfWidths = new Map();
const markerInset = 8;
const markerPlateGap = 24;
const formatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const gravityFormatter = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 });
const rangeFormatter = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 });
const LIGHT_SPEED_KM_S = SPEED_OF_LIGHT / 3600;
const defaultCruiseSpeed = 28000;
const dockingCruiseSpeed = 7;
const arrivalCruiseSpeed = 1000;
const galaxyCruiseSpeed = 1e11 * SPEED_OF_LIGHT;
const galaxyDeparture = { duration: 14 };
const lightYearPerSecond = LIGHT_YEAR * 3600;
const wheelSpeedRate = .00024;
const superluminalWheelSpeedRate = .0006;
const touchSpeedStep = 100;
const initialClimbSlope = .22;
const climbTerrainSamples = 12;
const climbSampleSpacingKm = .025;
const climbTerrainAllowanceKm = .008;
const maximumClimbSlope = 1.5;
const milkyWayViewTilt = 35 * Math.PI / 180;
const magellanicViewTilt = 42 * Math.PI / 180;
const sombreroViewElevation = 8 * Math.PI / 180;
const galaxyDestinations = {
  'milky-way': {
    name: 'Milky Way', type: 'Galaxy overview', position: bodies['sgr-a'].position, north: galacticNorth, anchor: 'sgr-a',
    status: 'Viewing the Milky Way from 140,000 light-years', viewDistanceLy: 140000,
  },
  'magellanic-cloud': {
    name: 'Large Magellanic Cloud', type: 'Neighbor galaxy', position: largeMagellanicCloud.position, north: galacticNorth, anchor: 'r136a1',
    status: 'Viewing the Large Magellanic Cloud from 40,000 light-years', viewDistanceLy: 40000,
  },
  'sombrero-galaxy': {
    name: 'Sombrero Galaxy', type: 'Distant galaxy', position: sombreroGalaxy.position, north: sombreroGalaxy.north, anchor: 'sombrero-core',
    status: 'Viewing the Sombrero Galaxy from 72,000 light-years', viewDistanceLy: 72000,
  },
};
const galaxyViews = new Set(Object.values(galaxyDestinations));
const galaxyViewpoint = new Vector3();
const galaxyTowardSun = new Vector3();
const flightTargets = { ...bodies, iss: stationDestination, ...galaxyDestinations };

function bodyIconClass(key) {
  const world = worlds[key];
  if (key === 'sun' || !world) return '';
  return world.photosphere ? ' star' : world.blackHole ? ' black-hole' : '';
}

function setBodyIcon(icon, key) {
  const world = worlds[key];
  icon.className = key === 'iss' ? 'station-icon' : galaxyDestinations[key] ? 'planet-icon galaxy ' + key : 'planet-icon ' + key + bodyIconClass(key);
  if (world && !world.photosphere && !world.blackHole) {
    const url = new URL('./assets/' + mapFile(key), import.meta.url);
    icon.style.setProperty('--world-map', 'url("' + url.href + '")');
  } else icon.style.removeProperty('--world-map');
  if (world?.photosphere) icon.style.setProperty('--star-color', 'rgb(' + world.photosphere.map(channel => Math.round(channel * 255)).join(' ') + ')');
}

function galaxyViewpointPosition(key) {
  const { position: center, viewDistanceLy } = galaxyDestinations[key];
  galaxyTowardSun.subVectors(bodies.sun.position, center);
  if (key === 'milky-way') {
    galaxyTowardSun.projectOnPlane(galacticNorth).normalize();
    galaxyViewpoint.copy(galacticNorth).multiplyScalar(Math.cos(milkyWayViewTilt)).addScaledVector(galaxyTowardSun, Math.sin(milkyWayViewTilt));
  } else if (key === 'sombrero-galaxy') {
    galaxyTowardSun.projectOnPlane(sombreroGalaxy.north).normalize();
    galaxyViewpoint.copy(sombreroGalaxy.north).multiplyScalar(Math.sin(sombreroViewElevation)).addScaledVector(galaxyTowardSun, Math.cos(sombreroViewElevation));
  } else {
    const besideMilkyWay = viewDirection.crossVectors(galacticNorth, galaxyTowardSun).normalize();
    galaxyViewpoint.copy(galaxyTowardSun).normalize().multiplyScalar(-Math.cos(magellanicViewTilt)).addScaledVector(besideMilkyWay, Math.sin(magellanicViewTilt));
  }
  return galaxyViewpoint.multiplyScalar(viewDistanceLy * LIGHT_YEAR).add(center);
}

function recenterWorld(anchor = systemAt(flight.position)) {
  if (stationOrbit && inHomeSystem()) stationHomePosition.copy(stationOrbit.position);
  const shift = recenterOn(anchor);
  if (!shift) return;
  flight.shiftOrigin(shift);
  if (!stationOrbit) return;
  if (inHomeSystem()) stationOrbit.position.copy(stationHomePosition);
  else stationOrbit.position.sub(shift);
}

function destinationButton(key) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'destination' + (worlds[key]?.parent || worlds[key]?.host || key === 'iss' ? ' moon-destination' : '');
  button.dataset.body = key;
  button.setAttribute('aria-pressed', String(key === 'earth'));
  const icon = document.createElement('span');
  setBodyIcon(icon, key);
  icon.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  label.className = 'destination-title';
  label.textContent = key === 'iss' ? stationDestination.type : flightTargets[key].name;
  const subtitle = document.createElement('small');
  subtitle.textContent = key === 'earth' ? 'Orbital approach' : key === 'iss' ? 'ISS · Earth orbit' : flightTargets[key].type;
  label.append(subtitle);
  const dot = document.createElement('i');
  dot.className = 'select-dot';
  dot.setAttribute('aria-hidden', 'true');
  button.append(icon, label, dot);
  return button;
}

const destinations = [...ENCYCLOPEDIA_ORDER.flatMap(key => key === 'earth' ? [key, 'iss'] : [key]), ...Object.keys(galaxyDestinations)].map(destinationButton);
searchPanel.querySelector('.search-results').replaceChildren(...destinations);
const terrains = await loadTerrains();
const terrainEntries = Array.from(terrains);
const terrainPosition = new Vector3();
const flight = createFlight(terrains);
let walk = createSurfaceWalk(terrains.get(bodies.earth), bodies.earth.radius);
const docking = createDocking(flight);
const expeditionProgress = createExpeditionTracker(flight, terrains);
const expeditionStorageKey = 'ezuniversum.expeditions.completed';
const expeditionSite = new Vector3();
const finaleSeconds = 8;
const orientation = new Quaternion();
const goal = new Quaternion();
const requestedVelocity = new Vector3();
const viewDirection = new Vector3();
const worldUp = new Vector3(0, 1, 0);
const origin = new Vector3();
const viewMatrix = new Matrix4();
const localUp = new Vector3();
const levelHeading = new Vector3();
const steeringError = new Quaternion();
const steeringAngles = new Euler(0, 0, 0, 'YXZ');
const localSwing = new Vector3();
const departureStart = new Quaternion();
const guidedGoal = new Quaternion();
const automaticTurnAcceleration = 600 * Math.PI / 180;
const automaticTurnResponse = 10;
const galaxyShortHop = .25;
const turnVelocity = new Vector3();
const desiredTurn = new Vector3();
const remainingTurn = new Vector3();
let turningAutomatically = false;
const turnRoll = new Quaternion();
const turnPart = new Quaternion();
const goalDelta = new Quaternion();
let guidedGoalValid = false;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const response = { bank: 0, pitch: 0, roll: 0, liftThrust: 0, swingYaw: 0, drive: 0, strafe: 0, warp: 0, guided: 0, landed: 0, warpDirection: new Vector3(0, 0, -1) };
const wheelUnits = { [WheelEvent.DOM_DELTA_LINE]: 33, [WheelEvent.DOM_DELTA_PAGE]: 100 };
const heldThrustKeys = new Set();
let sprintHeld = false;
const heldRollKeys = new Set();
const thrustKeysAwaitingFlight = new Set();
const pressedKeyCodes = new Set();
let sprintToggled = false;
const inputMode = createInputMode(byId('sim'), () => {
  refreshExpedition();
  refreshCourse();
});
const touchPadHolds = createTouchPad(touchPad, { press: pressTouchHold, release: releaseTouchHold, tap: tapTouchButton });
const rollRate = 1.2;
const dockingAim = { x: 0, y: 0 };

let started = false;
let startingSite = 'earth';
let stationOrbit = null;
const stationHomePosition = new Vector3();
let target = 'earth';
let cruiseSpeed = defaultCruiseSpeed;
let autoCruiseEnabled = false;
const autoCruise = { speed: 0, rampRate: 0 };
let speedTimeout;
let lastTelemetryUpdate = -Infinity;
let shownDockingStep = null;
let trackHomeOrbit = true;
let shipView = true;
let rearView = false;
const dockedView = { yaw: .45, elevation: .45, blend: 1 };
let drag = null;
let openPanel = null;
let targetSelected = false;
let holdingAtStart = false;
let courseMessage = '';
let stationRequest = null;
let encyclopediaKey = 'earth';
let encyclopediaTab = 'overview';
let followNearest = true;
let nearestKey = 'earth';
let factIndex = 0;
const nearestInfo = { body: null, surfaceDistanceKm: 0, altitudeKm: 0 };
const bodyKeys = new Map(Object.entries(bodies).map(([key, body]) => [body, key]));
let chosenExpedition = expeditions[0];
let completedExpeditions = new Set();
let expeditionStorage = false;
let expeditionText = null;
let expeditionApproach = null;
let expeditionNightBody = null;
let nextExpeditionReadout = 0;
let finaleTimeout;
const testMode = new URLSearchParams(location.search).has('test');
let testWalkedKm = 0;
const testErrors = [];

try {
  const stored = JSON.parse(localStorage.getItem(expeditionStorageKey) ?? '[]');
  if (!Array.isArray(stored)) throw new Error('Expected a list of expedition ids');
  completedExpeditions = new Set(stored.filter(id => expeditions.some(entry => entry.id === id)));
  expeditionStorage = true;
} catch (error) {
  console.warn('Could not read the expedition record.', error);
}

const expeditionButtons = expeditions.map((entry) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'destination';
  const icon = document.createElement('span');
  setBodyIcon(icon, entry.steps[0].body);
  icon.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  label.className = 'destination-title';
  label.textContent = entry.name;
  label.append(document.createElement('small'));
  const dot = document.createElement('i');
  dot.className = 'select-dot';
  dot.setAttribute('aria-hidden', 'true');
  button.append(icon, label, dot);
  button.addEventListener('click', () => {
    chosenExpedition = entry;
    refreshExpedition();
    byId('expedition-brief').scrollIntoView({ block: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  });
  return button;
});
byId('expedition-list').replaceChildren(...expeditionButtons);

function missionSearchText(key) {
  return expeditions
    .filter(entry => entry.steps.some(step => step.body === key))
    .map(entry => [
      entry.name,
      entry.date,
      entry.summary,
      ...entry.steps.filter(step => step.body === key).flatMap(step => [step.site, step.task, step.history].filter(Boolean)),
    ].join(' '))
    .join(' ');
}

const catalogCategories = [
  ['all', 'All'],
  ['planet', 'Planets'],
  ['moon', 'Moons'],
  ['small', 'Small bodies'],
  ['star', 'Stars'],
  ['exoplanet', 'Exoplanets'],
  ['black-hole', 'Black holes'],
];

function categoryOf(key) {
  const world = worlds[key];
  if (world.blackHole) return 'black-hole';
  if (world.photosphere) return 'star';
  if (world.host) return 'exoplanet';
  if (world.parent) return 'moon';
  if (/dwarf planet|comet|asteroid/i.test(world.type)) return 'small';
  return 'planet';
}

const categoryKeywords = {
  planet: 'planets', moon: 'moons', small: 'small bodies', star: 'stars', exoplanet: 'exoplanets', 'black-hole': 'black holes',
};

function searchKeywords(key) {
  const world = worlds[key];
  if (!world) return '';
  return (world.parent ? worlds[world.parent].name + ' ' : '') + categoryKeywords[categoryOf(key)];
}

const searchFields = Object.fromEntries(
  ENCYCLOPEDIA_ORDER.map((key) => {
    const entry = encyclopedia[key];
    const fields = {
      header: [entry.name, entry.type, searchKeywords(key)],
      description: [entry.description],
      facts: [...entry.funFacts, entry.compare],
      data: entry.data.flatMap(group => group.rows.map(row => row.join(' '))),
      expeditions: [missionSearchText(key)],
    };
    return [key, Object.fromEntries(Object.entries(fields).map(([field, texts]) => [field, texts.map(normalizeSearchText).join('\n')]))];
  }),
);
const searchIndex = Object.fromEntries(ENCYCLOPEDIA_ORDER.map(key => [key, Object.values(searchFields[key]).join('\n')]));

function matchField(key, query) {
  return Object.keys(searchFields[key]).find(field => searchFields[key][field].includes(query));
}

const destinationSearchText = new Map(destinations.map((button) => {
  const { name, type } = flightTargets[button.dataset.body];
  return [button, normalizeSearchText(name + ' ' + type + ' ' + searchKeywords(button.dataset.body))];
}));

function familyRootOf(key) {
  return worlds[key].parent ?? worlds[key].host ?? key;
}

function systemOf(key) {
  const world = worlds[key];
  return world.sky ? key : world.host ?? 'sun';
}

function systemHeading(systemKey) {
  if (systemKey === 'sun') return ['Solar System', ''];
  const world = worlds[systemKey];
  const distance = formatter.format(world.sky.distanceLy) + ' ly';
  return [world.blackHole ? world.sky.galaxy ? 'Center of the ' + world.sky.galaxy : 'Galactic center' : world.sky.galaxy ? world.name + ' · ' + world.sky.galaxy : world.name + ' system', distance];
}

function moonCountLabel(count) {
  return count + (count === 1 ? ' moon' : ' moons');
}

const bodyCategory = Object.fromEntries(ENCYCLOPEDIA_ORDER.map(key => [key, categoryOf(key)]));
const familyMembers = new Map();
for (const key of ENCYCLOPEDIA_ORDER) {
  const root = familyRootOf(key);
  if (!familyMembers.has(root)) familyMembers.set(root, []);
  familyMembers.get(root).push(key);
}

const catalogRows = new Map();
const catalogDetails = new Map();
const catalogBadges = new Map();
const catalogItems = new Map();
const moonGroups = new Map();
const catalogSections = [];
const expandedFamilies = new Set();
let catalogFilter = 'all';
let browsing = false;
let badgedKey = null;

function createCatalogItem(key) {
  const item = document.createElement('li');
  item.className = 'catalog-item';
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'catalog-row';
  row.dataset.body = key;
  const icon = document.createElement('span');
  setBodyIcon(icon, key);
  icon.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  label.className = 'catalog-name';
  label.textContent = encyclopedia[key].name;
  const detail = document.createElement('small');
  detail.textContent = encyclopedia[key].type;
  label.append(detail);
  const badge = document.createElement('span');
  badge.className = 'catalog-badge';
  badge.textContent = 'Nearest';
  badge.hidden = true;
  row.append(icon, label, badge);
  item.append(row);
  catalogRows.set(key, row);
  catalogDetails.set(key, detail);
  catalogBadges.set(key, badge);
  catalogItems.set(key, item);
  return item;
}

for (const key of ENCYCLOPEDIA_ORDER) {
  if (worlds[key].parent) continue;
  const systemKey = systemOf(key);
  let section = catalogSections.find(entry => entry.key === systemKey);
  if (!section) {
    const element = document.createElement('section');
    element.className = 'catalog-system';
    const heading = document.createElement('h3');
    heading.className = 'catalog-heading';
    const [title, distance] = systemHeading(systemKey);
    heading.textContent = title;
    if (distance) {
      const range = document.createElement('small');
      range.textContent = distance;
      heading.append(range);
    }
    const list = document.createElement('ul');
    list.className = 'catalog-list';
    element.append(heading, list);
    section = { key: systemKey, element, list, keys: [] };
    catalogSections.push(section);
  }
  const item = createCatalogItem(key);
  section.list.append(item);
  section.keys.push(key);
  const moons = ENCYCLOPEDIA_ORDER.filter(member => worlds[member].parent === key);
  if (!moons.length) continue;
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'moon-toggle';
  toggle.dataset.body = key;
  toggle.textContent = moonCountLabel(moons.length);
  toggle.setAttribute('aria-label', moonCountLabel(moons.length) + ' of ' + worlds[key].name);
  toggle.setAttribute('aria-controls', 'catalog-moons-' + key);
  toggle.setAttribute('aria-expanded', 'false');
  const list = document.createElement('ul');
  list.className = 'catalog-moons';
  list.id = 'catalog-moons-' + key;
  list.hidden = true;
  list.append(...moons.map(createCatalogItem));
  item.append(toggle, list);
  section.keys.push(...moons);
  moonGroups.set(key, { toggle, list, moons });
}
catalog.replaceChildren(...catalogSections.map(section => section.element));

const filterButtons = catalogCategories
  .filter(([category]) => category === 'all' || ENCYCLOPEDIA_ORDER.some(key => bodyCategory[key] === category))
  .map(([category, label]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'filter-chip';
    button.dataset.category = category;
    button.setAttribute('aria-pressed', String(category === catalogFilter));
    const name = document.createElement('span');
    name.textContent = label;
    const count = document.createElement('span');
    count.className = 'filter-count';
    button.append(name, count);
    return button;
  });
catalogFilters.replaceChildren(...filterButtons);
byId('guide-count').textContent = ENCYCLOPEDIA_ORDER.length;

function searchText() {
  return normalizeSearchText(encyclopediaQuery.value);
}

function matchesEntry(key, query) {
  return (catalogFilter === 'all' || bodyCategory[key] === catalogFilter) && (!query || searchIndex[key].includes(query));
}

function visibleKeys() {
  const query = searchText();
  return ENCYCLOPEDIA_ORDER.filter(key => matchesEntry(key, query));
}

function matchPlace(key, query) {
  const field = matchField(key, query);
  return !field || field === 'header' ? '' : field === 'facts' ? 'fun facts' : field;
}

function renderCatalog() {
  const query = searchText();
  const openAll = !!query || catalogFilter === 'moon';
  const matched = new Set(visibleKeys());
  for (const [key, detail] of catalogDetails) {
    const place = query && matched.has(key) ? matchPlace(key, query) : '';
    detail.textContent = encyclopedia[key].type + (place ? ' · found in ' + place : '');
  }
  for (const [key, item] of catalogItems) {
    const moons = moonGroups.get(key);
    const moonMatched = !!moons?.moons.some(moon => matched.has(moon));
    item.hidden = !matched.has(key) && !moonMatched;
    catalogRows.get(key).classList.toggle('context', !matched.has(key) && moonMatched);
    if (!moons) continue;
    const expanded = openAll ? moonMatched : expandedFamilies.has(key);
    moons.list.hidden = !expanded;
    moons.toggle.hidden = openAll;
    moons.toggle.setAttribute('aria-expanded', String(expanded));
  }
  for (const section of catalogSections) {
    section.element.hidden = !section.keys.some(key => !catalogItems.get(key).hidden);
  }
  const counts = new Map();
  for (const key of ENCYCLOPEDIA_ORDER) {
    if (query && !searchIndex[key].includes(query)) continue;
    counts.set('all', (counts.get('all') ?? 0) + 1);
    counts.set(bodyCategory[key], (counts.get(bodyCategory[key]) ?? 0) + 1);
  }
  for (const button of filterButtons) {
    const count = counts.get(button.dataset.category) ?? 0;
    button.querySelector('.filter-count').textContent = count;
    button.dataset.empty = String(count === 0);
    button.setAttribute('aria-pressed', String(button.dataset.category === catalogFilter));
  }
  encyclopediaEmpty.hidden = matched.size > 0;
}

function markCatalog() {
  for (const [key, row] of catalogRows) {
    if (key === encyclopediaKey) row.setAttribute('aria-current', 'true');
    else row.removeAttribute('aria-current');
  }
}

function markNearestRow() {
  if (badgedKey === nearestKey) return;
  if (badgedKey) catalogBadges.get(badgedKey).hidden = true;
  catalogBadges.get(nearestKey).hidden = false;
  badgedKey = nearestKey;
}

function visibleRows() {
  return [...catalog.querySelectorAll('.catalog-row')].filter(row => row.offsetParent !== null);
}

function setFamilyExpanded(key, expanded) {
  if (expanded) expandedFamilies.add(key);
  else expandedFamilies.delete(key);
  renderCatalog();
}

function showBrowse(focusCurrent = false) {
  browsing = true;
  guideBody.hidden = true;
  guideBrowse.hidden = false;
  const family = worlds[encyclopediaKey].parent ?? encyclopediaKey;
  if (moonGroups.has(family)) expandedFamilies.add(family);
  renderCatalog();
  markCatalog();
  updateNearestDisplay();
  const row = catalogRows.get(encyclopediaKey);
  if (row?.offsetParent) {
    row.scrollIntoView({ block: 'center' });
    if (focusCurrent) row.focus({ preventScroll: true });
  } else guideBrowse.scrollTop = 0;
}

function showEntry(key, follow = false) {
  followNearest = follow;
  browsing = false;
  guideBrowse.hidden = true;
  guideBody.hidden = false;
  renderEncyclopedia(key);
  guideBody.scrollTop = 0;
}

function renderFamily(key) {
  const root = familyRootOf(key);
  const members = familyMembers.get(root);
  bodyFamily.hidden = members.length < 2;
  if (bodyFamily.hidden) return;
  byId('family-label').textContent = worlds[root].name + ' system';
  byId('family-chips').replaceChildren(...members.map((member) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'family-chip';
    chip.dataset.body = member;
    if (member === key) chip.setAttribute('aria-current', 'true');
    const icon = document.createElement('span');
    setBodyIcon(icon, member);
    icon.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.textContent = encyclopedia[member].name;
    chip.append(icon, label);
    return chip;
  }));
}

function updateGuideFly() {
  const label = docking.phase === 'docked' ? 'Undock to fly here'
    : docking.phase ? 'Finish docking to fly here'
    : walk.active ? 'Board the ship to fly here'
    : 'Fly to ' + encyclopedia[encyclopediaKey].name;
  setText(guideFly, label);
  guideFly.disabled = !!docking.phase || walk.active;
}

function refreshCourse() {
  const destination = flightTargets[target];
  const guiding = !!flight.destination;
  updateExpeditionPanelAction();
  updateGuideFly();
  cameraToggle.disabled = !!docking.phase || walk.active;
  const undockFirst = docking.phase === 'docked';
  courseButton.hidden = !!(docking.phase && (!undockFirst || target === 'iss')) || walk.active || !!openPanel || (!targetSelected && !guiding);
  byId('flight-legend').hidden = walk.active;
  byId('walk-legend').hidden = !walk.active;
  courseProgress.hidden = !!openPanel || (!guiding && (!flight.viewingBody || targetSelected || holdingAtStart));
  courseControls.hidden = courseButton.hidden && courseProgress.hidden;
  courseButton.textContent = undockFirst ? 'Undock to fly to ' + destination.name
    : guiding || stationRequest ? 'Cancel flight' : 'Go To ' + destination.name;
  courseButton.classList.toggle('engaged', guiding || !!stationRequest);
  refreshTouchPad();
  updateFlightStatus();
  updateCourseProgress();
}

function refreshTouchPad() {
  const body = flight.contactBody;
  const onFoot = walk.active;
  const onGround = !!body && !onFoot;
  touchPad.hidden = !inputMode.touch || !!openPanel || !!docking.phase;
  for (const button of touchFlightButtons) button.hidden = onFoot || onGround;
  touchStepOut.hidden = !onGround || !terrains.has(body) || terrains.get(body).isWater(terrainPosition.subVectors(flight.position, body.position));
  touchBoard.hidden = touchSprint.hidden = touchJump.hidden = !onFoot;
  touchReverse.hidden = onGround;
  setText(touchThrust.lastElementChild, onFoot ? 'Walk' : onGround ? 'Lift off' : 'Thrust');
  setText(touchReverse.lastElementChild, onFoot ? 'Back' : 'Reverse');
  if (!onFoot) sprintToggled = false;
  touchSprint.setAttribute('aria-pressed', String(sprintToggled));
  if (touchPad.hidden) touchPadHolds.releaseAll();
  else touchPadHolds.releaseHidden();
}

function updateFlightStatus() {
  const { destination, avoidingBody, viewingBody, landingBody, liftoffBody, contactBody: body } = flight;
  const departureHint = inputMode.say(heldThrustKeys.size ? 'releaseThenLiftOff' : 'liftOff');
  let status = courseMessage;
  if (!status) {
    if (stationRequest) status = 'Loading the ISS model…';
    else if (destination && isDeparting()) status = 'Setting course for ' + destination.name;
    else if (destination && avoidingBody) status = 'Steering around ' + avoidingBody.name;
    else if (destination) status = 'Flying to ' + destination.name;
    else if (galaxyViews.has(viewingBody)) status = viewingBody.status;
    else if (viewingBody) status = 'Holding near ' + viewingBody.name;
    else if (landingBody) status = 'Landing on ' + landingBody.name;
    else if (liftoffBody) status = 'Lifting off from ' + liftoffBody.name;
    else if (body === bodies.sun) status = 'Holding above the Sun · ' + departureHint;
    else if (body?.photosphere) status = 'Holding above ' + body.name + ' · ' + departureHint;
    else if (body?.blackHole) status = 'Holding at the edge of ' + body.name + ' · ' + departureHint;
    else if (body && !body.landable) status = 'Holding above ' + body.name + '’s clouds · ' + departureHint;
    else if (walk.active) status = inputMode.say('onFoot');
    else if (terrains.get(body)?.isWater(terrainPosition.subVectors(flight.position, body.position))) status = 'At sea' + (body === bodies.earth ? '' : ' on ' + body.name) + ' · ' + departureHint;
    else if (terrains.has(body)) status = 'Landed on ' + body.name + ' · ' + inputMode.say('stepOut') + ' · ' + departureHint;
    else if (body) status = 'Landed on ' + body.name + ' · ' + departureHint;
  }
  if (flightStatus.textContent !== status) flightStatus.textContent = status;
}

function updateCourseProgress() {
  const percent = Math.floor(flight.courseProgress * 100);
  if (courseProgress.value !== percent) courseProgress.value = percent;
}

function holdHeading() {
  goal.copy(orientation);
  turningAutomatically = false;
  turnVelocity.set(0, 0, 0);
}

function turnAutomatically() {
  turningAutomatically = true;
  guidedGoalValid = false;
}

function rotationVector(rotation, result) {
  const sine = Math.hypot(rotation.x, rotation.y, rotation.z);
  const angle = 2 * Math.atan2(sine, Math.abs(rotation.w));
  return result.set(rotation.x, rotation.y, rotation.z).multiplyScalar(sine > 1e-12 ? Math.sign(rotation.w || 1) * angle / sine : 0);
}

function easeTowardGoal(seconds) {
  if (guidedGoalValid) rotationVector(goalDelta.copy(guidedGoal).invert().premultiply(goal), desiredTurn).divideScalar(seconds);
  else desiredTurn.set(0, 0, 0);
  desiredTurn.clampLength(0, MAX_GUIDED_TURN_RATE);
  rotationVector(goalDelta.copy(orientation).invert().premultiply(goal), remainingTurn);
  const angle = remainingTurn.length();
  if (angle > 1e-9) {
    const closingRate = Math.min(angle * -Math.expm1(-automaticTurnResponse * seconds) / seconds, Math.sqrt(automaticTurnAcceleration * angle));
    desiredTurn.addScaledVector(remainingTurn, closingRate / angle);
  }
  desiredTurn.clampLength(0, MAX_GUIDED_TURN_RATE).sub(turnVelocity).clampLength(0, automaticTurnAcceleration * seconds);
  turnVelocity.add(desiredTurn);
  const step = turnVelocity.length() * seconds;
  if (step > 0) orientation.premultiply(turnPart.setFromAxisAngle(desiredTurn.copy(turnVelocity).normalize(), step)).normalize();
  if (!flight.destination && angle < 1e-4 && step < 1e-4) {
    orientation.copy(goal);
    holdHeading();
  }
}

function isDeparting() {
  return !!flight.destination && flight.alignmentProgress < 1;
}

async function beginCourse(key, expeditionStep = null) {
  if (docking.phase || walk.active) return;
  courseMessage = '';
  if (key === 'iss') {
    const request = {};
    stationRequest = request;
    refreshCourse();
    try {
      await scene.loadStation();
    } catch (error) {
      if (stationRequest !== request) return;
      stationRequest = null;
      courseMessage = 'The ISS model could not load. Select Go To ISS to retry.';
      console.error(error);
      refreshCourse();
      return;
    }
    if (stationRequest !== request) return;
    stationRequest = null;
    if (docking.phase || target !== key) {
      refreshCourse();
      return;
    }
  }
  rearView = false;
  trackHomeOrbit = false;
  touchPadHolds.releaseAll();
  heldThrustKeys.clear();
  const body = flightTargets[key];
  const rendezvous = key === 'iss' ? docking.rendezvous : null;
  const courseUp = galaxyViews.has(body) ? body.north : worldUp;
  if (flight.viewingBody === body && !expeditionStep && (rendezvous || galaxyDestinations[key])) {
    if (rendezvous) goal.copy(rendezvous.orientation);
    else {
      viewMatrix.lookAt(origin, viewDirection.subVectors(body.position, flight.position), courseUp);
      goal.setFromRotationMatrix(viewMatrix);
    }
    turnAutomatically();
    targetSelected = false;
    refreshCourse();
    return;
  }
  if (expeditionProgress.siteStep?.body === key) {
    expeditionProgress.turnSiteIntoDaylight(expeditionProgress.siteStep, flight.position);
    refreshExpeditionNight();
  }
  const approach = expeditionStep ? expeditionProgress.approachPosition(expeditionStep, expeditionSite)
    : galaxyDestinations[key] ? galaxyViewpointPosition(key) : null;
  viewDirection.subVectors(rendezvous?.position ?? approach ?? body.position, flight.position).normalize();
  if (!viewDirection.lengthSq()) viewDirection.set(0, 0, -1).applyQuaternion(orientation);
  viewMatrix.lookAt(origin, viewDirection, courseUp);
  goal.setFromRotationMatrix(viewMatrix);
  departureStart.copy(orientation);
  guidedGoalValid = false;
  const berthTurn = rendezvous ? QUINTIC_PEAK_RATE * goal.angleTo(rendezvous.orientation) / MAX_GUIDED_TURN_RATE / RENDEZVOUS_TURN_SPAN : 0;
  const turnTo = heading => {
    viewMatrix.lookAt(origin, heading, courseUp);
    return orientation.angleTo(goal.setFromRotationMatrix(viewMatrix));
  };
  const leavesView = galaxyViews.has(body) && approach.distanceTo(flight.position) > galaxyShortHop * approach.distanceTo(body.position);
  const arrival = rendezvous ? { homeCenter: stationHomePosition }
    : expeditionStep ? { siteOffset: expeditionProgress.approachOffset(expeditionStep, new Vector3()) } : {};
  try {
    flight.startCourse(body, rendezvous || approach ? 0 : scene.viewingRadius(key), turnTo, rendezvous, approach,
      leavesView ? galaxyDeparture : null, berthTurn, arrival);
    turningAutomatically = true;
    holdingAtStart = false;
    turnVelocity.set(0, 0, 0);
    expeditionApproach = expeditionStep;
  } catch (error) {
    console.error(error);
    courseMessage = 'No clear route to ' + body.name + ' from here. Fly farther out and try again.';
    goal.copy(orientation);
  }
  refreshCourse();
}

function showCruiseSpeed() {
  if (autoCruiseEnabled) {
    speedValue.textContent = 'Auto';
    speedArcFill.style.strokeDashoffset = 0;
  } else {
    speedValue.textContent = cruiseSpeed >= lightYearPerSecond ? rangeFormatter.format(cruiseSpeed / lightYearPerSecond) + ' ly/s'
      : cruiseSpeed >= SPEED_OF_LIGHT ? rangeFormatter.format(cruiseSpeed / SPEED_OF_LIGHT) + 'c' : rangeFormatter.format(cruiseSpeed) + ' km/h';
    speedArcFill.style.strokeDashoffset = 100 - 100 * Math.log(cruiseSpeed) / SPEED_ARC_SCALE;
  }
  speedReadout.classList.add('visible');
  clearTimeout(speedTimeout);
  speedTimeout = setTimeout(hideCruiseSpeed, 1500);
}

function setManualCruiseSpeed(speed) {
  autoCruiseEnabled = false;
  cruiseSpeed = speed;
}

function enableAutoCruise() {
  autoCruiseEnabled = true;
  autoCruise.rampRate = 0;
  cruiseSpeed = Math.min(cruiseSpeed, autoCruiseTarget(flight.position));
}

function updateAutoCruise(seconds) {
  if (!autoCruiseEnabled || flight.destination) return;
  autoCruise.speed = cruiseSpeed;
  stepAutoCruise(autoCruise, autoCruiseTarget(flight.position), seconds);
  cruiseSpeed = autoCruise.speed;
}

function hideCruiseSpeed() {
  speedReadout.classList.remove('visible');
}

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

function formatAltitude(altitudeKm) {
  if (altitudeKm >= LIGHT_YEAR / 10) return formatter.format(altitudeKm / LIGHT_YEAR) + ' ly';
  if (altitudeKm < 1) return formatter.format(Math.round(altitudeKm * 1000)) + ' m';
  if (altitudeKm < 100) return formatter.format(altitudeKm) + ' km';
  if (altitudeKm < ASTRONOMICAL_UNIT / 10) return formatter.format(Math.round(altitudeKm)) + ' km';
  return formatter.format(altitudeKm / ASTRONOMICAL_UNIT) + ' AU';
}

function formatDistance(distanceKm) {
  if (distanceKm >= LIGHT_YEAR / 10) return rangeFormatter.format(distanceKm / LIGHT_YEAR) + ' ly';
  if (distanceKm < 1) return formatter.format(Math.round(distanceKm * 1000)) + ' m';
  if (distanceKm < 100) return formatter.format(distanceKm) + ' km';
  if (distanceKm < ASTRONOMICAL_UNIT / 10) return formatter.format(Math.round(distanceKm)) + ' km';
  return rangeFormatter.format(distanceKm / ASTRONOMICAL_UNIT) + ' AU';
}

function formatLightTime(seconds) {
  if (seconds < 1e-3) return formatter.format(Math.round(seconds * 1e6)) + ' µs';
  if (seconds < 1) return formatter.format(seconds * 1e3) + ' ms';
  if (seconds < 59.95) return seconds.toFixed(1) + ' s';
  const totalSeconds = Math.round(seconds);
  const totalMinutes = Math.floor(totalSeconds / 60);
  if (totalMinutes < 60) return totalMinutes + ' min ' + (totalSeconds % 60) + ' s';
  const totalHours = Math.floor(totalMinutes / 60);
  if (totalHours < 24) return totalHours + ' h ' + (totalMinutes % 60) + ' min';
  if (totalHours >= 24 * 365.25) return rangeFormatter.format(seconds / (365.25 * 86400)) + ' years';
  return formatter.format(Math.floor(totalHours / 24)) + ' d ' + (totalHours % 24) + ' h';
}

function refreshNearestBody() {
  nearestBodyAt(flight.position, terrains, flight.contactBody, nearestInfo);
  nearestKey = bodyKeys.get(nearestInfo.body);
}

function updateNearestDisplay() {
  const entry = encyclopedia[nearestKey];
  setText(nearestName, entry.name);
  setText(nearestRange, formatDistance(Math.max(0, nearestInfo.altitudeKm)));
  followNearestButton.hidden = followNearest && !browsing;
  markNearestRow();
}

function updateBodyLive() {
  const body = bodies[encyclopediaKey];
  const rawDistanceKm = flight.position.distanceTo(body.position) - body.radius;
  const distanceKm = Math.max(0, encyclopediaKey === nearestKey ? nearestInfo.altitudeKm : rawDistanceKm);
  setText(bodyDistance, formatDistance(distanceKm));
  setText(bodyLightTime, formatLightTime(distanceKm / LIGHT_SPEED_KM_S));
}

function updateEncyclopediaLive() {
  updateNearestDisplay();
  if (browsing) return;
  if (followNearest && encyclopediaKey !== nearestKey) {
    renderEncyclopedia(nearestKey);
    return;
  }
  updateBodyLive();
}

function updateTelemetry(now) {
  if (now - lastTelemetryUpdate < TELEMETRY_INTERVAL_MS) return;
  lastTelemetryUpdate = now;
  refreshNearestBody();
  const gravityMetersPerSecondSquared = gravityAt(flight.position, telemetryAcceleration).length() * 1000;
  setText(telemetryAltitude, formatAltitude(Math.max(0, nearestInfo.altitudeKm)));
  setText(telemetryNearest, nearestInfo.body.name);
  if (telemetryNearest.title !== nearestInfo.body.name) telemetryNearest.title = nearestInfo.body.name;
  setText(telemetryGravity, gravityMetersPerSecondSquared < 1e-6 ? '≈ 0 m/s²' : gravityFormatter.format(gravityMetersPerSecondSquared) + ' m/s²');
  if (openPanel === guide) updateEncyclopediaLive();
}

function cancelCourse() {
  if (flight.destination || stationRequest) {
    stationRequest = null;
    flight.cancelCourse();
    expeditionApproach = null;
    targetSelected = false;
    holdHeading();
    refreshCourse();
  }
}

function togglePanel(panel, restoreFocus = true) {
  const previous = openPanel;
  openPanel = panel;
  if (panel) releaseHeldControls();
  refreshCourse();
  searchPanel.hidden = panel !== searchPanel;
  guide.hidden = panel !== guide;
  expeditionPanel.hidden = panel !== expeditionPanel;
  searchToggle.setAttribute('aria-expanded', String(panel === searchPanel));
  infoToggle.setAttribute('aria-expanded', String(panel === guide));
  expeditionToggle.setAttribute('aria-expanded', String(panel === expeditionPanel));
  if (panel === searchPanel) {
    searchQuery.value = '';
    filterDestinations();
    searchQuery.focus();
  } else if (panel === guide) {
    encyclopediaQuery.value = '';
    catalogFilter = 'all';
    refreshNearestBody();
    showEntry(nearestKey, true);
    encyclopediaQuery.focus();
  } else if (panel === expeditionPanel) {
    if (expeditionProgress.expedition) chosenExpedition = expeditionProgress.expedition;
    refreshExpedition();
    byId('expedition-heading').focus();
  } else if (previous && restoreFocus) {
    const previousToggle = previous === searchPanel ? searchToggle : previous === guide ? infoToggle : expeditionToggle;
    (walk.active ? viewport : previousToggle).focus();
  }
}

function filterDestinations() {
  const query = normalizeSearchText(searchQuery.value);
  for (const button of destinations) button.hidden = !destinationSearchText.get(button).includes(query);
  byId('search-empty').hidden = destinations.some(button => !button.hidden);
}

function createFactRow(name, value) {
  const row = document.createElement('div');
  const term = document.createElement('dt');
  const detail = document.createElement('dd');
  term.textContent = name;
  detail.textContent = value;
  row.append(term, detail);
  return row;
}

function setEncyclopediaTab(tabName) {
  encyclopediaTab = tabName;
  for (const button of tabButtons) {
    button.setAttribute('aria-selected', String(button.dataset.tab === tabName));
    button.tabIndex = button.dataset.tab === tabName ? 0 : -1;
  }
  byId('tab-overview').hidden = tabName !== 'overview';
  byId('tab-compare').hidden = tabName !== 'compare';
  byId('tab-data').hidden = tabName !== 'data';
  byId('tab-facts').hidden = tabName !== 'facts';
}

function updateFactSpotlight(entry) {
  byId('body-insight').textContent = entry.funFacts[factIndex];
  byId('fact-counter').textContent = (factIndex + 1) + ' / ' + entry.funFacts.length;
  byId('fact-counter').hidden = byId('next-fact').hidden = entry.funFacts.length < 2;
}

const compareOrbMaxPx = 200;
const compareOrbMinPx = 3;

function createCompareFigure(key, pxPerKm, notes) {
  const world = worlds[key];
  const trueWidth = 2 * world.radius * pxPerKm;
  const width = Math.max(compareOrbMinPx, trueWidth);
  const height = width * (world.polarRadius ?? world.radius) / world.radius;
  const figure = document.createElement('div');
  figure.className = 'compare-figure';
  const orb = document.createElement('div');
  orb.className = 'compare-orb' + (key === 'sun' ? ' sun' : key === 'saturn' ? ' saturn' : bodyIconClass(key));
  orb.style.width = width + 'px';
  orb.style.height = height + 'px';
  orb.style.boxShadow = 'inset ' + Math.round(-width * 0.16) + 'px ' + Math.round(-height * 0.16) + 'px ' + Math.round(width * 0.28) + 'px #000b';
  if (world.photosphere) {
    orb.style.setProperty('--star-color', 'rgb(' + world.photosphere.map(channel => Math.round(channel * 255)).join(' ') + ')');
  } else if (!world.blackHole) {
    const url = new URL('./assets/' + mapFile(key), import.meta.url);
    orb.style.setProperty('--world-map', 'url("' + url.href + '")');
  }
  const label = document.createElement('div');
  label.className = 'compare-label';
  const name = document.createElement('strong');
  name.textContent = world.name;
  const sizeText = document.createElement('span');
  sizeText.textContent = Math.round(2 * world.radius).toLocaleString('en-US') + ' km';
  label.append(name, sizeText);
  figure.append(orb, label);
  if (trueWidth < compareOrbMinPx) {
    const name = nameInSentence(key);
    const apparentWidth = trueWidth < .1 ? 'far smaller than a pixel' : 'only ' + trueWidth.toFixed(1) + ' px wide';
    notes.push(name[0].toUpperCase() + name.slice(1) + ' would be ' + apparentWidth + ' at this scale, so its dot is shown enlarged.');
  }
  return figure;
}

function renderSizeComparison(key) {
  const size = encyclopedia[key].size;
  const referenceKey = size.reference;
  const pxPerKm = compareOrbMaxPx / (2 * Math.max(worlds[key].radius, worlds[referenceKey].radius));
  const notes = [];
  byId('compare-stage').replaceChildren(
    createCompareFigure(key, pxPerKm, notes),
    createCompareFigure(referenceKey, pxPerKm, notes),
  );
  byId('compare-note').textContent = size.caption + (notes.length ? ' ' + notes.join(' ') : '');
  byId('compare-rows').replaceChildren(...size.rows.map(([label, value]) => createFactRow(label, value)));
}

function renderEncyclopedia(key, resetFact = true) {
  encyclopediaKey = key;
  const entry = encyclopedia[key];
  if (resetFact) factIndex = 0;
  markCatalog();
  renderFamily(key);
  setBodyIcon(byId('body-icon'), key);
  byId('body-type').textContent = entry.type;
  bodyName.textContent = entry.name;
  updateGuideFly();
  byId('body-description').textContent = entry.description;
  byId('body-highlights').replaceChildren(...entry.highlights.map(([label, value]) => createFactRow(label, value)));
  updateFactSpotlight(entry);
  const groups = entry.data.map((group) => {
    const section = document.createElement('div');
    section.className = 'data-group';
    const heading = document.createElement('h3');
    heading.textContent = group.title;
    const list = document.createElement('dl');
    list.className = 'facts';
    list.replaceChildren(...group.rows.map(([label, value]) => createFactRow(label, value)));
    section.append(heading, list);
    return section;
  });
  byId('body-data').replaceChildren(...groups);
  byId('body-compare').textContent = entry.compare;
  renderSizeComparison(key);
  const funItems = entry.funFacts.map((fact) => {
    const item = document.createElement('li');
    item.textContent = fact;
    return item;
  });
  byId('body-fun-facts').replaceChildren(...funItems);
  const source = byId('body-source');
  source.hidden = !entry.source;
  if (entry.source) {
    source.href = entry.source;
    source.textContent = new URL(entry.source).hostname === 'science.nasa.gov' ? 'NASA facts' : 'Source';
    source.setAttribute('aria-label', entry.name + ' source, opens in a new tab');
  } else source.removeAttribute('href');
  updateNearestDisplay();
  updateBodyLive();
  updateBodyMissions();
  updateMatchNote();
}

function updateMatchNote() {
  const query = searchText();
  if (!query || guideBody.hidden) {
    encyclopediaMatch.hidden = true;
    return;
  }
  const entry = encyclopedia[encyclopediaKey];
  const field = matchField(encyclopediaKey, query);
  if (field === 'facts') {
    encyclopediaMatch.textContent = 'Matched in Fun Facts for ' + entry.name;
    encyclopediaMatch.hidden = false;
    setEncyclopediaTab('facts');
  } else if (field === 'data') {
    encyclopediaMatch.textContent = 'Matched in All Data for ' + entry.name;
    encyclopediaMatch.hidden = false;
    setEncyclopediaTab('data');
  } else if (field === 'expeditions') {
    encyclopediaMatch.textContent = 'Matched in Expeditions for ' + entry.name;
    encyclopediaMatch.hidden = false;
    setEncyclopediaTab('overview');
  } else {
    encyclopediaMatch.hidden = true;
  }
}

function filterEncyclopedia() {
  if (!browsing) showBrowse();
  else renderCatalog();
  guideBrowse.scrollTop = 0;
}

function stepEncyclopedia(direction) {
  const matching = visibleKeys();
  const list = matching.includes(encyclopediaKey) ? matching : ENCYCLOPEDIA_ORDER;
  const index = list.indexOf(encyclopediaKey);
  showEntry(list[(index + direction + list.length) % list.length]);
}

function selectTarget(key) {
  target = key;
  scene.expectWorld(key);
  courseMessage = '';
  for (const button of destinations) button.setAttribute('aria-pressed', String(button.dataset.body === key));
  if (encyclopedia[key]) renderEncyclopedia(key);
}

function setView(thirdPerson) {
  shipView = thirdPerson;
  cameraToggle.textContent = thirdPerson ? 'Ship view' : 'Cockpit';
  cameraToggle.setAttribute('aria-label', thirdPerson ? 'Switch to cockpit view' : 'Switch to ship view');
}

function cycleView() {
  if (docking.phase || walk.active) return;
  if (rearView) rearView = false;
  else setView(!shipView);
}

function toggleWalk() {
  const body = flight.contactBody;
  if (!terrains.has(body)) return;
  if (walk.active) walk.leave(orientation);
  else {
    walk = createSurfaceWalk(terrains.get(body), body.radius, body.position, body.gravitationalParameter / body.radius ** 2);
    if (!walk.enter(flight.position, orientation)) return;
    if (!openPanel) viewport.focus({ preventScroll: true });
  }
  cancelCourse();
  courseMessage = '';
  touchPadHolds.releaseAll();
  heldThrustKeys.clear();
  heldRollKeys.clear();
  rearView = false;
  holdHeading();
  if (walk.active) walk.steer(goal, 0, 0);
  orientation.copy(goal);
  refreshCourse();
}

function resetFlight() {
  stationRequest = null;
  resetDockedView();
  dockedView.blend = 1;
  const atStation = startingSite === 'iss';
  const atGalaxy = galaxyDestinations[startingSite];
  const startBody = atStation ? 'earth' : atGalaxy ? atGalaxy.anchor : startingSite;
  const startTarget = atGalaxy ?? bodies[startBody];
  walk.leave(orientation);
  recenterWorld(bodies.sun);
  stationOrbit ??= createFlight();
  stationOrbit.reset('iss');
  docking.updateRendezvous(stationOrbit);
  for (const [, terrain] of terrainEntries) terrain.resetRotation();
  recenterWorld(systemAt(bodies[startBody].position));
  if (atGalaxy) flight.holdAt(galaxyViewpointPosition(startingSite), atGalaxy);
  else flight.reset(startingSite);
  holdingAtStart = !!atGalaxy;
  expeditionProgress.stop();
  expeditionApproach = null;
  clearTimeout(finaleTimeout);
  refreshExpedition();
  targetSelected = false;
  trackHomeOrbit = startingSite === 'earth';
  heldThrustKeys.clear();
  heldRollKeys.clear();
  setManualCruiseSpeed(atStation ? dockingCruiseSpeed : atGalaxy ? galaxyCruiseSpeed : defaultCruiseSpeed);
  clearTimeout(speedTimeout);
  hideCruiseSpeed();
  rearView = false;
  setView(true);
  selectTarget(atGalaxy ? startingSite : startBody);
  viewDirection.subVectors(startTarget.position, flight.position).normalize();
  viewMatrix.lookAt(origin, viewDirection, atGalaxy ? atGalaxy.north : worldUp);
  goal.setFromRotationMatrix(viewMatrix);
  orientation.copy(goal);
  docking.reset(atStation ? stationOrbit : null, orientation);
  response.docking = !!docking.phase;
  response.dockGear = docking.gear;
  response.roll = response.liftThrust = 0;
  holdHeading();
  refreshCourse();
  drag = null;
  response.bank = response.pitch = response.swingYaw = response.drive = response.strafe = response.warp = response.guided = response.landed = 0;
  response.warpDirection.set(0, 0, -1);
}

const dockingInstructions = {
  approach: 'Fly to the approach marker or use Go To ISS.',
  slow: 'Release thrust to slow down for auto-dock.',
};

function updateDockingHud(prompt = docking.inspect(stationOrbit, orientation)) {
  const phase = docking.phase;
  reticle.hidden = !!phase;
  if (rearView && prompt.berth && !openPanel) {
    scene.dockingAim(flight.position, orientation, prompt.point, dockingAim);
    reticle.style.left = dockingAim.x + 'px';
    reticle.style.top = dockingAim.y + 'px';
  } else if (reticle.style.top) {
    reticle.style.left = reticle.style.top = '';
  }
  const visible = started && !openPanel && (!!phase || !!prompt.berth);
  dockingHud.hidden = !visible;
  if (!visible || phase) dockingMarker.hidden = true;
  if (!visible) return;
  let message;
  if (phase === 'docked') message = 'Docked at ' + docking.berth.name + ' · Drag to orbit';
  else if (phase === 'undocking') message = docking.releasingLocks ? 'Releasing docking latches…' : 'Moving clear…';
  else if (docking.settling) message = 'Mating collars · securing latches…';
  else if (docking.liningUp) message = 'Lining up with ' + docking.berth.name + '…';
  else if (phase === 'capturing') message = 'Approaching ' + docking.berth.name + '…';
  else if (prompt.stage === 'ready') message = 'Ready to dock at ' + prompt.berth.name;
  else message = dockingInstructions[prompt.stage];
  if (dockingHint.textContent !== message) dockingHint.textContent = message;
  showDockingStep(dockingStepIndex(phase));
  dockingReadouts.hidden = !!phase;
  if (!phase) {
    const marker = scene.pointMarker(prompt.point);
    const showCollar = prompt.atCollar && prompt.stage !== 'approach';
    const location = showCollar ? ' collar' : ' approach';
    const name = prompt.berth.name + location + (marker.behind ? ' · behind you' : '');
    const collarAft = marker.behind && showCollar;
    setText(dockingTarget, collarAft ? prompt.berth.name + ' aft' : prompt.berth.name + location);
    setText(dockingRange, Math.round(prompt.range) + ' m');
    setText(dockingSpeed, prompt.speed.toFixed(1) + ' m/s');
    dockingMarker.hidden = collarAft;
    if (!collarAft) placeMarker(dockingMarker, dockingMarkerLabel, marker, name);
  }
  dockingAction.hidden = phase !== 'docked' && (!!phase || prompt.stage !== 'ready');
  dockingSkip.hidden = phase !== 'capturing' && phase !== 'undocking';
  setText(dockingActionLabel, phase === 'docked' ? 'Undock' : 'Auto-dock');
  dockingView.hidden = !!phase;
  setText(dockingViewLabel, rearView ? 'Forward view' : 'Rear view');
}

function dockingStepIndex(phase) {
  if (phase === 'docked') return 4;
  if (phase === 'undocking') return -1;
  if (docking.settling) return 3;
  if (docking.liningUp) return 1;
  if (phase === 'capturing') return 2;
  return 0;
}

function showDockingStep(index) {
  if (index === shownDockingStep) return;
  shownDockingStep = index;
  dockingSteps[0].parentElement.hidden = index < 0;
  for (let step = 0; step < dockingSteps.length; step++) {
    const item = dockingSteps[step];
    item.classList.toggle('done', step < index);
    if (step === index) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
  }
}

function toggleRearView() {
  if (!started || openPanel || dialog.open || !docking.inspect(stationOrbit, orientation).berth) return;
  rearView = !rearView;
  drag = null;
  viewport.focus();
}

function resetDockedView() {
  dockedView.yaw = reducedMotion.matches ? 0 : .45;
  dockedView.elevation = reducedMotion.matches ? .22 : .45;
}

function useDocking() {
  if (!started || openPanel || dialog.open || !docking.act(stationOrbit, orientation)) return;
  heldThrustKeys.clear();
  heldRollKeys.clear();
  trackHomeOrbit = false;
  drag = null;
  rearView = false;
  if (docking.phase === 'capturing') resetDockedView();
  response.roll = 0;
  response.bank = response.pitch = response.swingYaw = response.drive = response.strafe = 0;
  hideCruiseSpeed();
  refreshCourse();
  viewport.focus();
  updateDockingHud();
}

function syncDockingPose() {
  holdHeading();
  response.drive = docking.mainThrust;
  response.liftThrust = docking.liftThrust;
  if (!docking.phase) {
    for (const key of thrustKeysAwaitingFlight) heldThrustKeys.add(key);
    thrustKeysAwaitingFlight.clear();
    setManualCruiseSpeed(dockingCruiseSpeed);
    showCruiseSpeed();
    refreshCourse();
  }
}

function skipDocking() {
  if (!started || openPanel || dialog.open || !docking.skip(stationOrbit, orientation)) return;
  syncDockingPose();
  updateDockingHud();
  viewport.focus();
}

function updateMarker() {
  targetTag.hidden = !targetSelected || !!openPanel;
  if (targetTag.hidden) return;
  const marker = target === 'iss' ? scene.pointMarker(stationOrbit.position, true)
    : galaxyDestinations[target] ? scene.pointMarker(galaxyDestinations[target].position) : scene.marker(target);
  let label = flightTargets[target].name;
  if (marker.blocker) label += ' · behind ' + marker.blocker.name;
  else if (marker.behind) label += ' · behind you';
  placeMarker(targetTag, targetLabel, marker, label);
}

function placeMarker(element, labelElement, marker, label) {
  if (labelElement.textContent !== label || !markerHalfWidths.has(element)) {
    labelElement.textContent = label;
    markerHalfWidths.set(element, element.offsetWidth / 2);
  }
  const halfWidth = markerHalfWidths.get(element);
  const x = Math.max(halfWidth + markerInset, Math.min(viewportWidth - halfWidth - markerInset, marker.x));
  let y = marker.y;
  if (marker.atEdge) {
    for (const plate of markerPlates) {
      if (x + halfWidth < plate.left || x - halfWidth > plate.right || y + markerPlateGap < plate.top || y - markerPlateGap > plate.bottom) continue;
      y = plate.top + plate.bottom < viewportHeight ? plate.bottom + markerPlateGap : plate.top - markerPlateGap;
    }
  }
  element.style.setProperty('--bearing', marker.angle + 'rad');
  element.style.left = x + 'px';
  element.style.top = y + 'px';
}

let viewportWidth = 0;
let viewportHeight = 0;

function measureMarkerPlates() {
  const frame = viewport.getBoundingClientRect();
  viewportWidth = frame.width;
  viewportHeight = frame.height;
  markerHalfWidths.clear();
  for (const plate of markerPlates) {
    const { left, right, top, bottom } = plate.element.getBoundingClientRect();
    plate.left = left - frame.left;
    plate.right = right - frame.left;
    plate.top = top - frame.top;
    plate.bottom = bottom - frame.top;
    if (plate.element.hidden) plate.left = plate.right = plate.top = plate.bottom = -Infinity;
  }
  byId('sim').style.setProperty('--bottom-hud-height', bottomHud.offsetHeight + 'px');
}

const markerPlateObserver = new ResizeObserver(measureMarkerPlates);
for (const element of [viewport, expeditionHud, dockingHud, bottomHud]) markerPlateObserver.observe(element);

function updateBodyMissions() {
  const related = expeditions.filter(entry => entry.steps.some(step => step.body === encyclopediaKey));
  bodyMissions.hidden = !related.length;
  if (!related.length) {
    bodyMissionList.replaceChildren();
    return;
  }
  const active = expeditionProgress.expedition;
  const activeStep = expeditionProgress.step;
  bodyMissionList.replaceChildren(...related.map(entry => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mission';
    const state = entry === active && activeStep ? 'active' : completedExpeditions.has(entry.id) ? 'completed' : 'available';
    button.dataset.state = state;
    const name = document.createElement('span');
    name.className = 'mission-name';
    name.textContent = entry.name;
    const meta = document.createElement('span');
    meta.className = 'mission-meta';
    meta.textContent = entry.date + ' · ' + (state === 'active' ? 'In progress' : state === 'completed' ? 'Completed' : 'Available');
    button.append(name, meta);
    button.addEventListener('click', () => {
      chosenExpedition = entry;
      refreshExpedition();
      togglePanel(expeditionPanel);
    });
    return button;
  }));
}

function describeStep(step, previous) {
  const destination = step.body === 'moon' ? 'the Moon' : bodies[step.body].name;
  const landing = step.kind !== 'flyby';
  return {
    fly: 'Fly to ' + destination,
    guided: 'Guided transfer to ' + destination + ' in progress.',
    approaching: 'Guiding you over ' + (step.site ?? previous?.site) + '.',
    holdThrust: inputMode.say(landing ? 'descendAndLand' : 'descendForFlyby'),
    guide: landing ? 'Guide to landing site' : 'Guide to site',
    landingHandoff: step.kind === 'land' && previous?.kind === 'flyby' && previous.body === step.body
      ? 'Flyby complete. Line up for the landing.' : '',
    returnToWalk: 'Land on ' + destination + ' to do your walk.',
    objective: step.kind === 'walk' ? 'Walk ' + step.meters + ' m on ' + destination
      : (step.kind === 'land' ? 'Land near ' : 'Fly over ') + step.site,
    distanceTarget: step.rangeKm ? ' / ' + formatter.format(step.rangeKm) + ' km max' : '',
    altitudeTarget: step.altitudeKm ? ' / ' + formatter.format(step.altitudeKm) + ' km max' : '',
    beyond: step.site + ' · beyond the horizon',
  };
}

function expeditionNeedsTransfer(step) {
  const body = bodies[step.body];
  if (flight.destination) return flight.destination !== body;
  if (flight.contactBody) return flight.contactBody !== body;
  const approachRadius = target === step.body ? 2 * body.radius + (step.altitudeKm ?? 0) : 0;
  const nearbyRadius = Math.max(12 * body.radius, approachRadius);
  return flight.viewingBody !== body && flight.position.distanceToSquared(body.position) > nearbyRadius ** 2;
}

function updateExpeditionPanelAction() {
  const step = expeditionProgress.step;
  const running = !!step && chosenExpedition === expeditionProgress.expedition;
  const transfer = !running || expeditionNeedsTransfer(step);
  const label = running ? (transfer ? expeditionText.fly : 'Resume expedition')
    : completedExpeditions.has(chosenExpedition.id) ? 'Fly again' : 'Start expedition';
  if (expeditionAction.textContent !== label) expeditionAction.textContent = label;
  expeditionAction.disabled = transfer && (walk.active || (!!docking.phase && docking.phase !== 'docked'));
  setText(expeditionStatus, describeExpeditionStatus(running));
}

function describeExpeditionStatus(inProgress) {
  if (expeditionAction.disabled) {
    return walk.active ? inputMode.say('boardBeforeStarting') : 'Wait for the docking maneuver to finish.';
  }
  if (inProgress) {
    return 'Step ' + (expeditionProgress.stepIndex + 1) + ' of ' + chosenExpedition.steps.length + ' in progress';
  }
  if (expeditionProgress.step) return 'Starting ends the ' + expeditionProgress.expedition.name + ' expedition.';
  if (!completedExpeditions.has(chosenExpedition.id)) return '';
  return expeditionStorage
    ? 'Completed and logged in the Encyclopedia.'
    : 'Completed for this session. Browser storage is unavailable.';
}

function refreshExpeditionNight() {
  const site = expeditionProgress.siteStep;
  expeditionNightBody = site && expeditionProgress.isDark(site) ? site.body : null;
}

function refreshExpedition() {
  const active = expeditionProgress.expedition;
  const step = expeditionProgress.step;
  expeditionText = step && describeStep(step, active.steps[expeditionProgress.stepIndex - 1]);
  nextExpeditionReadout = 0;
  refreshExpeditionNight();
  expeditions.forEach((entry, index) => {
    const button = expeditionButtons[index];
    button.setAttribute('aria-pressed', String(entry === chosenExpedition));
    const state = entry === active && step ? 'In progress' : completedExpeditions.has(entry.id) ? 'Completed' : '';
    button.querySelector('small').textContent = [bodies[entry.steps[0].body].name, entry.date, state].filter(Boolean).join(' · ');
  });

  const running = chosenExpedition === active;
  byId('expedition-title').textContent = chosenExpedition.name + ' · ' + chosenExpedition.date;
  byId('expedition-summary').textContent = chosenExpedition.summary;
  byId('expedition-steps').replaceChildren(...chosenExpedition.steps.map((entry, index) => {
    const item = document.createElement('li');
    const done = running && index < expeditionProgress.stepIndex;
    item.textContent = (done ? '✓ ' : '') + entry.task;
    if (done) item.className = 'done';
    if (running && index === expeditionProgress.stepIndex) item.setAttribute('aria-current', 'step');
    const history = document.createElement('small');
    history.textContent = entry.history;
    item.append(history);
    return item;
  }));

  const inProgress = running && !!step;
  updateExpeditionPanelAction();
  expeditionStop.hidden = !inProgress;

  expeditionHudHeading.textContent = step
    ? active.name + ' · Step ' + (expeditionProgress.stepIndex + 1) + ' of ' + active.steps.length
    : active?.name ?? '';
  expeditionObjective.textContent = expeditionProgress.complete ? active.finale : expeditionText?.objective ?? '';
  if (!active) expeditionHud.hidden = true;
  updateBodyMissions();
}

function finishExpedition() {
  const finished = expeditionProgress.expedition;
  completedExpeditions.add(finished.id);
  try {
    localStorage.setItem(expeditionStorageKey, JSON.stringify([...completedExpeditions]));
    expeditionStorage = true;
  } catch (error) {
    expeditionStorage = false;
    console.warn('Could not save the expedition record.', error);
  }
  clearTimeout(finaleTimeout);
  finaleTimeout = setTimeout(() => {
    if (expeditionProgress.expedition !== finished || !expeditionProgress.complete) return;
    expeditionProgress.stop();
    refreshExpedition();
  }, finaleSeconds * 1000);
}

function setExpeditionHint(hint, action = '', label = '', aim = '') {
  if (expeditionHint.textContent !== hint) expeditionHint.textContent = hint;
  if (expeditionHudAction.hidden === !!action) expeditionHudAction.hidden = !action;
  if (expeditionHudAction.dataset.action !== action) expeditionHudAction.dataset.action = action;
  if (expeditionHudAction.textContent !== label) expeditionHudAction.textContent = label;
  if (expeditionAim.hidden === !!aim) expeditionAim.hidden = !aim;
  if (expeditionAim.dataset.action !== aim) expeditionAim.dataset.action = aim;
  const aimLabel = aim === 'turn' ? 'Aim along horizon' : aim ? 'Aim at site' : '';
  if (expeditionAim.textContent !== aimLabel) expeditionAim.textContent = aimLabel;
}

function showExpeditionGuidance(step, transfer, marker) {
  const body = bodies[step.body];
  const approaching = expeditionApproach !== null && expeditionApproach === expeditionProgress.siteStep;
  if (flight.destination === body) setExpeditionHint(approaching ? expeditionText.approaching : expeditionText.guided);
  else if (transfer) {
    if (docking.phase === 'docked') setExpeditionHint('Undock from the ISS to begin the approach.', 'undock', inputMode.say('undockButton'));
    else if (docking.phase) setExpeditionHint('Wait for the docking maneuver to finish.');
    else if (walk.active) setExpeditionHint(inputMode.say('board'));
    else setExpeditionHint('', 'fly', expeditionText.fly);
  } else if (step.kind === 'walk' && flight.contactBody === body) {
    if (walk.active) setExpeditionHint(inputMode.say('walk'));
    else setExpeditionHint(inputMode.say('walkOnceOutside'), 'walk', inputMode.say('stepOutButton'));
  } else if (flight.contactBody === body) {
    const hint = step.kind === 'land' ? 'Touchdown is outside the landing zone.' : 'The flyby needs an airborne pass.';
    setExpeditionHint(hint, 'fly', expeditionText.guide);
  } else if (flight.landingBody === body) setExpeditionHint('Touchdown in progress.');
  else if (flight.liftoffBody === body) setExpeditionHint('Lifting off. Then line up another approach.');
  else if (approaching && flight.viewingBody === body) setExpeditionHint(expeditionText.holdThrust);
  else if (step.kind === 'walk') setExpeditionHint(expeditionText.returnToWalk, 'fly', expeditionText.guide);
  else if (!approaching && expeditionProgress.aboveLandingZone(step)) {
    setExpeditionHint(inputMode.say('insideLandingZone'), 'fly', expeditionText.guide);
  } else if (marker?.blocker) {
    setExpeditionHint(inputMode.say('beyondHorizon'), 'fly', expeditionText.guide, 'turn');
  } else {
    const hint = approaching ? expeditionText.holdThrust
      : expeditionText.landingHandoff || inputMode.say('approach');
    setExpeditionHint(hint, 'fly', expeditionText.guide, 'aim');
  }
}

function updateLimitReadout(element, valueKm, limitKm, target) {
  const text = formatter.format(Math.max(0, Math.ceil(valueKm))) + target;
  if (element.textContent !== text) element.textContent = text;
  element.toggleAttribute('data-within', valueKm <= limitKm);
}

function updateExpeditionReadouts(step, now, showSite) {
  const walkStep = step?.kind === 'walk' ? step : null;
  const newlyVisible = (showSite && expeditionSiteProgress.hidden) || (walkStep && expeditionWalkProgress.hidden);
  if (expeditionSiteProgress.hidden === showSite) expeditionSiteProgress.hidden = !showSite;
  if (expeditionWalkProgress.hidden === !!walkStep) expeditionWalkProgress.hidden = !walkStep;
  if (!newlyVisible && now < nextExpeditionReadout) return;
  nextExpeditionReadout = now + 125;
  if (walkStep) {
    const walked = Math.floor(expeditionProgress.walkedMeters * 10) / 10;
    const text = formatter.format(walked) + ' / ' + formatter.format(walkStep.meters) + ' m walked';
    if (expeditionWalkDistance.textContent !== text) expeditionWalkDistance.textContent = text;
    if (expeditionWalkBar.max !== walkStep.meters) expeditionWalkBar.max = walkStep.meters;
    if (expeditionWalkBar.value !== walked) expeditionWalkBar.value = walked;
  }
  if (showSite) {
    const { distanceKm, altitudeKm } = expeditionProgress.measureSite(step);
    updateLimitReadout(expeditionSiteDistance, distanceKm, step.rangeKm, expeditionText.distanceTarget);
    if (step.kind === 'flyby') {
      updateLimitReadout(expeditionAltitude, altitudeKm, step.altitudeKm, expeditionText.altitudeTarget);
    } else {
      const altitude = Math.max(0, altitudeKm);
      const text = altitude < 1 ? formatter.format(Math.ceil(altitude * 1000)) + ' m' : formatter.format(altitude) + ' km';
      if (expeditionAltitude.textContent !== text) expeditionAltitude.textContent = text;
      expeditionAltitude.removeAttribute('data-within');
    }
  }
}

function updateExpedition(now, walkedKm) {
  if (expeditionProgress.update(walkedKm)) {
    if (expeditionProgress.complete) finishExpedition();
    refreshExpedition();
  }
  scene.fillNight(expeditionNightBody);
  const step = expeditionProgress.step;
  const showHud = !openPanel && !!expeditionProgress.expedition;
  if (expeditionHud.hidden === showHud) expeditionHud.hidden = !showHud;
  if (openPanel === expeditionPanel) updateExpeditionPanelAction();
  const transfer = !!step && expeditionNeedsTransfer(step);
  const showSite = !openPanel && !!step && step.kind !== 'walk' && !flight.destination && !transfer && !docking.phase;
  if (expeditionMarker.hidden === showSite) expeditionMarker.hidden = !showSite;
  if (!showHud) return;
  if (!step) {
    setExpeditionHint('');
    updateExpeditionReadouts(expeditionProgress.expedition.steps.at(-1), now, false);
    return;
  }
  const marker = showSite ? scene.marker(step.body, expeditionProgress.siteDirection(step, expeditionSite)) : null;
  if (marker) placeMarker(expeditionMarker, expeditionMarkerLabel, marker, marker.blocker ? expeditionText.beyond : step.site);
  showExpeditionGuidance(step, transfer, marker);
  updateExpeditionReadouts(step, now, showSite);
}

function flyToExpeditionStep(step) {
  cancelCourse();
  selectTarget(step.body);
  targetSelected = true;
  beginCourse(step.body, expeditionProgress.siteStep);
}

function aimAtExpeditionSite(step, alongHorizon) {
  const body = bodies[step.body];
  const terrain = terrains.get(body);
  expeditionProgress.siteDirection(step, expeditionSite);
  localUp.subVectors(flight.position, body.position).normalize();
  if (alongHorizon) {
    viewDirection.copy(expeditionSite).projectOnPlane(localUp);
    if (viewDirection.lengthSq() < 1e-8) {
      viewDirection.set(1, 0, 0).applyQuaternion(orientation).projectOnPlane(localUp);
      if (viewDirection.lengthSq() < 1e-8) viewDirection.set(0, 1, 0).applyQuaternion(orientation);
    }
    viewDirection.normalize().addScaledVector(localUp, .15);
  } else {
    viewDirection.copy(body.position).addScaledVector(expeditionSite, body.radius + terrain.heightAt(expeditionSite))
      .sub(flight.position);
  }
  rearView = false;
  expeditionApproach = null;
  trackHomeOrbit = false;
  viewMatrix.lookAt(origin, viewDirection, worldUp);
  goal.setFromRotationMatrix(viewMatrix);
  turnAutomatically();
}

function departurePitch(body, forward) {
  const terrain = terrains.get(body);
  if (!forward || !terrain) return forward * initialClimbSlope;
  const radius = flight.position.distanceTo(body.position);
  const elevation = terrain.heightAt(localUp);
  let slope = initialClimbSlope;
  for (let sample = 1; sample <= climbTerrainSamples; sample++) {
    const distance = sample * climbSampleSpacingKm;
    terrainPosition.copy(localUp).multiplyScalar(radius).addScaledVector(levelHeading, forward * distance);
    const rise = terrain.heightAt(terrainPosition) - elevation;
    slope = Math.max(slope, (rise - climbTerrainAllowanceKm) / distance + initialClimbSlope);
  }
  return forward * Math.min(slope, maximumClimbSlope);
}

function setSurfaceHeading(body, forward = 0) {
  localUp.subVectors(flight.position, body.position).normalize();
  if ((body.photosphere || body.blackHole) && !forward) {
    viewDirection.copy(localUp).negate();
    viewMatrix.lookAt(origin, viewDirection, worldUp);
  } else {
    levelHeading.set(0, 0, -1).applyQuaternion(orientation).projectOnPlane(localUp);
    if (levelHeading.lengthSq() < 1e-8) {
      levelHeading.set(1, 0, 0).applyQuaternion(orientation);
      levelHeading.crossVectors(localUp, levelHeading);
    }
    levelHeading.normalize();
    viewDirection.copy(levelHeading).addScaledVector(localUp, departurePitch(body, forward));
    viewMatrix.lookAt(origin, viewDirection, localUp);
  }
  goal.setFromRotationMatrix(viewMatrix);
  turnAutomatically();
}

function updateFlight(seconds) {
  const wasGuided = !!flight.destination;
  const previousBody = flight.contactBody;
  const previousLanding = flight.landingBody;
  const previousLiftoff = flight.liftoffBody;
  const previousView = flight.viewingBody;
  const forward = wasGuided ? 1 : Number(heldThrustKeys.has('w')) - Number(heldThrustKeys.has('s'));
  const sideways = (Number(heldThrustKeys.has('d')) - Number(heldThrustKeys.has('a'))) * (rearView ? -1 : 1);
  updateAutoCruise(seconds);
  requestedVelocity.set(sideways, 0, -forward).normalize().applyQuaternion(orientation)
    .multiplyScalar(cruiseSpeed / 3600);
  const departing = isDeparting();
  flight.advance(requestedVelocity, seconds);
  const touchedDown = flight.contactBody && previousBody !== flight.contactBody;
  const startedLanding = flight.landingBody && !previousLanding;
  const startedLiftoff = flight.liftoffBody && !previousLiftoff;
  const arrived = wasGuided && flight.viewingBody !== null;
  const arrivedAtStation = arrived && flight.viewingBody === stationDestination;
  if (touchedDown || arrived) {
    if (arrivedAtStation) setManualCruiseSpeed(dockingCruiseSpeed);
    else cruiseSpeed = galaxyViews.has(flight.viewingBody) ? galaxyCruiseSpeed : arrivalCruiseSpeed;
    if (autoCruiseEnabled) enableAutoCruise();
    showCruiseSpeed();
  }
  if (wasGuided && !flight.contactBody) {
    const heading = flight.destination ?? flight.viewingBody;
    const up = galaxyViews.has(heading) ? heading.north : worldUp;
    if (flight.destination && flight.viewTurn) setTurningGoal(flight.viewTurn, up);
    else {
      viewMatrix.lookAt(origin, flight.heading, up);
      goal.setFromRotationMatrix(viewMatrix);
    }
    if (arrivedAtStation) {
      goal.copy(docking.rendezvous.orientation);
      rearView = false;
    } else if (flight.destination === stationDestination) {
      goal.slerp(docking.rendezvous.orientation, flight.rendezvousAlignment);
    }
  } else if (startedLanding) setSurfaceHeading(flight.landingBody);
  else if (touchedDown && !previousLanding) setSurfaceHeading(flight.contactBody);
  else if (startedLiftoff) setSurfaceHeading(flight.liftoffBody, forward);
  if (flight.destination) updateFlightStatus();
  if (previousBody !== flight.contactBody || previousView !== flight.viewingBody || wasGuided !== !!flight.destination
    || previousLanding !== flight.landingBody || previousLiftoff !== flight.liftoffBody) {
    if (flight.contactBody || flight.viewingBody) targetSelected = false;
    refreshCourse();
  }

  const settle = -Math.expm1(-7 * seconds);
  const speed = flight.driveVelocity.length();
  const manualWarp = speed > 5000 ? Math.min(1, Math.log10(1 + (speed - 5000) / 10000) / 3.2) : 0;
  const targetWarp = !flight.destination ? manualWarp : flight.courseWarp;
  const surfaceProgress = flight.surfaceProgress;
  const thrustScale = flight.liftoffBody ? flight.liftoffThrust : Number(!flight.contactBody && !flight.landingBody);
  const driveLevel = departing ? .25 : wasGuided ? Math.min(1, targetWarp * 1.15) : forward * thrustScale;
  if (flight.driveVelocity.lengthSq() > 1e-12) {
    response.warpDirection.copy(flight.driveVelocity).normalize();
  } else {
    response.warpDirection.set(0, 0, -1).applyQuaternion(orientation);
  }
  response.warp += (targetWarp - response.warp) * settle;
  response.guided += (Number(!!flight.destination) - response.guided) * settle;
  steeringError.copy(orientation).invert();
  localSwing.copy(flight.swingAngularVelocity).applyQuaternion(steeringError)
    .multiplyScalar(reducedMotion.matches ? .3 : 1);
  steeringError.multiply(goal);
  steeringAngles.setFromQuaternion(steeringError, 'YXZ');
  const lean = Math.max(-1, Math.min(1, sideways * .65 - steeringAngles.y * 2.4 - localSwing.y * 1.1));
  const pitch = steeringAngles.x * .8 + driveLevel * .065 + localSwing.x * .5;
  const swingYaw = Math.max(-.28, Math.min(.28, localSwing.y * .38));
  response.bank += (lean - response.bank) * settle;
  response.pitch += (Math.max(-.28, Math.min(.28, pitch)) - response.pitch) * settle;
  response.swingYaw += (swingYaw - response.swingYaw) * settle;
  response.strafe += (sideways * thrustScale - response.strafe) * settle;
  response.drive += (driveLevel - response.drive) * settle;
  if (flight.contactBody) response.landed = 1;
  else if (flight.landingBody) response.landed = surfaceProgress * (2 - surfaceProgress);
  else if (flight.liftoffBody) response.landed = 1 - surfaceProgress ** 2 * (3 - 2 * surfaceProgress);
  else response.landed *= Math.exp(-2.5 * seconds);
  response.liftThrust = flight.liftoffBody ? Math.sin(Math.PI * surfaceProgress) : 0;
  const destinationPlace = flight.destination === stationDestination ? bodies.earth : flight.destination;
  if (!destinationPlace || systemAt(flight.position) === systemAt(destinationPlace.position)) recenterWorld();
}

function setTurningGoal({ base, turn, progress }, up) {
  viewMatrix.lookAt(origin, base, up);
  goal.setFromRotationMatrix(viewMatrix);
  viewDirection.copy(base).applyQuaternion(turn);
  viewMatrix.lookAt(origin, viewDirection, up);
  turnRoll.setFromRotationMatrix(viewMatrix).premultiply(turnPart.copy(goal).premultiply(turn).invert());
  goal.premultiply(turnPart.identity().slerp(turn, progress))
    .multiply(turnPart.identity().slerp(turnRoll, progress));
}

function advanceShip(elapsed, dt) {
  const departing = isDeparting();
  updateFlight(flight.destination ? elapsed : dt);
  if (departing) {
    const turn = flight.alignmentProgress;
    orientation.slerpQuaternions(departureStart, goal, turn ** 3 * (10 + turn * (6 * turn - 15)));
    if (!isDeparting()) refreshCourse();
  } else if (turningAutomatically) {
    if (dt > 0) easeTowardGoal(dt);
  } else {
    const turnRate = orientation.angleTo(goal) > .5 ? 2.5 : 10;
    orientation.slerp(goal, -Math.expm1(-dt * turnRate));
  }
  guidedGoalValid = !!flight.destination;
  guidedGoal.copy(goal);
}

for (const button of destinations) {
  button.addEventListener('click', () => {
    cancelCourse();
    targetSelected = true;
    selectTarget(button.dataset.body);
    togglePanel(null, false);
    (courseButton.hidden ? viewport : courseButton).focus();
  });
}
searchToggle.addEventListener('click', () => togglePanel(openPanel === searchPanel ? null : searchPanel));
courseButton.addEventListener('click', () => {
  if (docking.phase) useDocking();
  else if (flight.destination || stationRequest) cancelCourse();
  else beginCourse(target);
  viewport.focus();
});
infoToggle.addEventListener('click', () => togglePanel(openPanel === guide ? null : guide));
expeditionToggle.addEventListener('click', () => togglePanel(openPanel === expeditionPanel ? null : expeditionPanel));
expeditionAction.addEventListener('click', () => {
  if (expeditionAction.disabled) return;
  const starting = expeditionProgress.expedition !== chosenExpedition || !expeditionProgress.step;
  if (starting) {
    clearTimeout(finaleTimeout);
    expeditionProgress.start(chosenExpedition.id);
    refreshExpedition();
  }
  togglePanel(null, false);
  const step = expeditionProgress.step;
  if (!docking.phase && (starting || expeditionNeedsTransfer(step))) flyToExpeditionStep(step);
  viewport.focus();
});
expeditionHudAction.addEventListener('click', () => {
  const step = expeditionProgress.step;
  if (!step || openPanel) return;
  const action = expeditionHudAction.dataset.action;
  if (action === 'undock') useDocking();
  else if (!docking.phase && action === 'walk') toggleWalk();
  else if (!docking.phase && action === 'fly') flyToExpeditionStep(step);
  viewport.focus();
});
expeditionAim.addEventListener('click', () => {
  const step = expeditionProgress.step;
  if (!step || docking.phase || openPanel) return;
  aimAtExpeditionSite(step, expeditionAim.dataset.action === 'turn');
  viewport.focus();
});
expeditionStop.addEventListener('click', () => {
  expeditionProgress.stop();
  refreshExpedition();
  expeditionAction.focus();
});
byId('guide-close').addEventListener('click', () => togglePanel(null));
encyclopediaQuery.addEventListener('input', filterEncyclopedia);
encyclopediaQuery.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    const rows = browsing ? visibleRows().filter(row => !row.classList.contains('context')) : [];
    const best = bestNameMatch(rows, row => encyclopedia[row.dataset.body].name, searchText());
    if (!best) return;
    showEntry(best.dataset.body);
    bodyName.focus({ preventScroll: true });
  } else if (event.key === 'ArrowDown') {
    event.preventDefault();
    if (!browsing) showBrowse();
    visibleRows()[0]?.focus();
  }
});
catalogFilters.addEventListener('click', (event) => {
  const button = event.target.closest('.filter-chip');
  if (!button) return;
  catalogFilter = button.dataset.category;
  renderCatalog();
  guideBrowse.scrollTop = 0;
});
catalog.addEventListener('click', (event) => {
  const toggle = event.target.closest('.moon-toggle');
  if (toggle) {
    setFamilyExpanded(toggle.dataset.body, toggle.getAttribute('aria-expanded') !== 'true');
    return;
  }
  const row = event.target.closest('.catalog-row');
  if (!row) return;
  showEntry(row.dataset.body);
  bodyName.focus({ preventScroll: true });
});
catalog.addEventListener('keydown', (event) => {
  const row = event.target.closest('.catalog-row');
  if (!row) return;
  const key = row.dataset.body;
  const rows = visibleRows();
  const index = rows.indexOf(row);
  let next = null;
  if (event.key === 'ArrowDown') next = rows[index + 1];
  else if (event.key === 'ArrowUp') next = index > 0 ? rows[index - 1] : encyclopediaQuery;
  else if (event.key === 'Home') next = rows[0];
  else if (event.key === 'End') next = rows.at(-1);
  else if (event.key === 'ArrowRight' && moonGroups.has(key)) setFamilyExpanded(key, true);
  else if (event.key === 'ArrowLeft' && expandedFamilies.has(key)) setFamilyExpanded(key, false);
  else if (event.key === 'ArrowLeft' && worlds[key].parent) next = catalogRows.get(worlds[key].parent);
  else return;
  event.preventDefault();
  next?.focus();
});
guideBack.addEventListener('click', () => showBrowse(true));
byId('family-chips').addEventListener('click', (event) => {
  const chip = event.target.closest('.family-chip');
  if (!chip || chip.dataset.body === encyclopediaKey) return;
  showEntry(chip.dataset.body);
  bodyName.focus({ preventScroll: true });
});
followNearestButton.addEventListener('click', () => {
  refreshNearestBody();
  showEntry(nearestKey, true);
  bodyName.focus({ preventScroll: true });
});
for (const button of tabButtons) {
  button.addEventListener('click', () => setEncyclopediaTab(button.dataset.tab));
  button.addEventListener('keydown', (event) => {
    const last = tabButtons.length - 1;
    const index = tabButtons.indexOf(button);
    const steps = { ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index === 0 ? last : index - 1, Home: 0, End: last };
    if (!Object.hasOwn(steps, event.key)) return;
    event.preventDefault();
    const next = tabButtons[steps[event.key]];
    setEncyclopediaTab(next.dataset.tab);
    next.focus();
  });
}
setEncyclopediaTab(encyclopediaTab);
byId('next-fact').addEventListener('click', () => {
  const entry = encyclopedia[encyclopediaKey];
  factIndex = (factIndex + 1) % entry.funFacts.length;
  updateFactSpotlight(entry);
});
byId('prev-body').addEventListener('click', () => stepEncyclopedia(-1));
byId('next-body').addEventListener('click', () => stepEncyclopedia(1));
guideFly.addEventListener('click', () => {
  if (docking.phase) return;
  cancelCourse();
  selectTarget(encyclopediaKey);
  targetSelected = false;
  togglePanel(null, false);
  beginCourse(encyclopediaKey);
  viewport.focus();
});
cameraToggle.addEventListener('click', cycleView);
dockingAction.addEventListener('click', useDocking);
dockingSkip.addEventListener('click', skipDocking);
dockingView.addEventListener('click', toggleRearView);
searchQuery.addEventListener('input', filterDestinations);
searchPanel.addEventListener('submit', (event) => {
  event.preventDefault();
  const visible = destinations.filter(button => !button.hidden);
  bestNameMatch(visible, button => flightTargets[button.dataset.body].name, normalizeSearchText(searchQuery.value))?.click();
});
searchPanel.addEventListener('keydown', (event) => {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  const visible = destinations.filter(button => !button.hidden);
  if (!visible.length) return;
  event.preventDefault();
  const index = visible.indexOf(document.activeElement);
  const step = event.key === 'ArrowDown' ? 1 : -1;
  const next = index === -1 && step === -1 ? visible.length - 1 : (index + step + visible.length) % visible.length;
  visible[next].focus();
});
document.addEventListener('pointerdown', (event) => {
  if (openPanel && !flightNav.contains(event.target)) togglePanel(null, false);
});

function openDialog(isControls) {
  releaseHeldControls();
  drag = null;
  togglePanel(null, false);
  byId('dialog-title').textContent = isControls ? 'Flight controls' : 'Simulation & credits';
  byId('controls-content').hidden = !isControls;
  byId('about-content').hidden = isControls;
  if (!dialog.open) dialog.showModal();
  else dialog.querySelector('.close-button').focus();
}
dialog.addEventListener('close', () => {
  if (walk.active) viewport.focus({ preventScroll: true });
});
byId('restart-flight').addEventListener('click', () => {
  dialog.close();
  resetFlight();
});
byId('help').addEventListener('click', () => openDialog(true));
byId('about').addEventListener('click', () => openDialog(false));
byId('back-to-controls').addEventListener('click', () => openDialog(true));
const fullscreen = byId('fullscreen');
fullscreen.hidden = !document.fullscreenEnabled;
fullscreen.addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await byId('sim').requestFullscreen();
  } catch (error) {
    console.error('Fullscreen could not be changed.', error);
    courseMessage = 'Fullscreen is unavailable in this browser.';
    updateFlightStatus();
  }
});
document.addEventListener('fullscreenchange', () => {
  fullscreen.setAttribute('aria-label', document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen');
  fullscreen.textContent = document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen';
});

viewport.addEventListener('wheel', (event) => {
  if (!started || event.ctrlKey) return;
  const { deltaMode, deltaY } = event;
  if (!deltaY) return;

  event.preventDefault();
  adjustCruiseSpeed(deltaY * (wheelUnits[deltaMode] ?? 1));
}, { passive: false });

function adjustCruiseSpeed(scroll) {
  if (flight.contactBody || flight.liftoffBody || docking.phase) return;
  if (autoCruiseEnabled) {
    if (scroll <= 0) return;
    setManualCruiseSpeed(cruiseSpeed);
    showCruiseSpeed();
    return;
  }
  if (scroll < 0 && cruiseSpeed === MAX_CRUISE_SPEED) {
    enableAutoCruise();
    showCruiseSpeed();
    return;
  }
  const rate = cruiseSpeed >= SPEED_OF_LIGHT ? superluminalWheelSpeedRate : wheelSpeedRate;
  const next = Math.min(MAX_CRUISE_SPEED, Math.max(1, cruiseSpeed * SPEED_OF_LIGHT ** (-scroll * rate)));
  if (next === cruiseSpeed) return;
  cruiseSpeed = next;
  showCruiseSpeed();
}

function holdThrust(key) {
  cancelCourse();
  trackHomeOrbit = false;
  heldThrustKeys.add(key);
}

function releaseThrustKey(key) {
  if (heldThrustKeys.delete(key) && !heldThrustKeys.size) {
    flight.releaseThrust();
    if (flight.contactBody) updateFlightStatus();
  }
}

function holdRoll(key) {
  cancelCourse();
  trackHomeOrbit = false;
  if (!heldRollKeys.size) holdHeading();
  heldRollKeys.add(key);
}

function releaseHeldControls() {
  sprintHeld = false;
  touchPadHolds.releaseAll();
  thrustKeysAwaitingFlight.clear();
  for (const key of [...heldThrustKeys]) releaseThrustKey(key);
  heldRollKeys.clear();
}

function pressTouchHold(key) {
  if (!started || dialog.open || docking.phase) return;
  if (key === 'q' || key === 'e') holdRoll(key);
  else holdThrust(key);
}

function releaseTouchHold(key) {
  releaseThrustKey(key);
  heldRollKeys.delete(key);
}

function tapTouchButton(action) {
  if (!started || dialog.open) return;
  if (action === 'faster') adjustCruiseSpeed(-touchSpeedStep);
  else if (action === 'slower') adjustCruiseSpeed(touchSpeedStep);
  else if (action === 'walk') toggleWalk();
  else if (action === 'jump') walk.jump();
  else if (action === 'sprint') {
    sprintToggled = !sprintToggled;
    refreshTouchPad();
  }
}

viewport.addEventListener('pointerdown', (event) => {
  if (!started || (docking.phase && docking.phase !== 'docked') || drag || event.button !== 0) return;
  viewport.setPointerCapture(event.pointerId);
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
});
viewport.addEventListener('pointermove', (event) => {
  if (drag?.id !== event.pointerId) return;
  const x = event.clientX - drag.x;
  const y = event.clientY - drag.y;
  drag.x = event.clientX;
  drag.y = event.clientY;
  if (!x && !y) return;
  if (docking.phase === 'docked') {
    const sensitivity = Math.PI / Math.max(360, viewport.clientHeight);
    const yaw = dockedView.yaw - x * sensitivity;
    dockedView.yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    dockedView.elevation = Math.max(.22, Math.min(1.35, dockedView.elevation + y * sensitivity));
    return;
  }
  cancelCourse();
  expeditionApproach = null;
  trackHomeOrbit = false;
  if (!drag.moved) holdHeading();
  drag.moved = true;

  const sensitivity = Math.PI / Math.max(480, viewport.clientHeight);
  if (walk.active) walk.steer(goal, -x * sensitivity, -y * sensitivity);
  else steerByDrag(goal, x, rearView ? -y : y, sensitivity);
});
viewport.addEventListener('lostpointercapture', (event) => {
  if (drag?.id === event.pointerId) drag = null;
});
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && openPanel) {
    event.preventDefault();
    togglePanel(null);
    return;
  }
  if (!started || dialog.open || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.target.closest?.('input, textarea, select, [contenteditable]')) {
    if (event.repeat && pressedKeyCodes.has(event.code)) event.preventDefault();
    return;
  }
  const key = gameKey(event);
  if (event.target instanceof Node && openPanel?.contains(event.target) && key !== 'i') return;
  if (event.code) pressedKeyCodes.add(event.code);
  sprintHeld = event.shiftKey;
  if (event.code === 'Space' && walk.active && !openPanel && !event.target.closest?.('button, a')) {
    event.preventDefault();
    if (!event.repeat) walk.jump();
    return;
  }
  if (event.repeat) return;

  if (key === 'g') {
    if (terrains.has(flight.contactBody)) event.preventDefault();
    toggleWalk();
    return;
  }
  if (walk.active && ['b', 'f', 'q', 'e'].includes(key)) {
    event.preventDefault();
    return;
  }
  if (key === 'f') {
    event.preventDefault();
    useDocking();
    return;
  }
  if (key === 'b') {
    toggleRearView();
    return;
  }
  if (key === 'x' && (docking.phase === 'capturing' || docking.phase === 'undocking')) {
    event.preventDefault();
    skipDocking();
    return;
  }
  if (docking.phase && 'wasdqe'.includes(key) && key.length === 1) {
    event.preventDefault();
    if (docking.phase === 'undocking' && 'wasd'.includes(key)) thrustKeysAwaitingFlight.add(key);
    return;
  }
  if ('wasd'.includes(key) && key.length === 1) {
    event.preventDefault();
    holdThrust(key);
  } else if (key === 'q' || key === 'e') {
    event.preventDefault();
    holdRoll(key);
  } else if (key === 'r') {
    resetFlight();
  } else if (key === 'v') {
    cycleView();
  } else if (key === 'i') {
    event.preventDefault();
    togglePanel(openPanel === guide ? null : guide);
  }
});
window.addEventListener('keyup', (event) => {
  sprintHeld = event.shiftKey;
  pressedKeyCodes.delete(event.code);
  const key = gameKey(event);
  thrustKeysAwaitingFlight.delete(key);
  releaseThrustKey(key);
  heldRollKeys.delete(key);
});
window.addEventListener('blur', () => {
  releaseHeldControls();
  pressedKeyCodes.clear();
  drag = null;
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    releaseHeldControls();
    pressedKeyCodes.clear();
  }
});

refreshNearestBody();
renderEncyclopedia(nearestKey);
refreshExpedition();

const scene = await createScene(viewport, terrains);
scene.draw(flight.position, orientation, true, response, 0);

export const launchSites = [
  { key: 'iss', label: 'International Space Station', group: 'Near Earth' },
  { key: 'earth', label: 'Earth orbit', group: 'Near Earth' },
  ...orbitStartKeys.filter(key => key !== 'earth').map(key => ({
    key,
    label: bodies[key].name + ' orbit',
    group: bodies[key].host ? 'Other stars' : 'Solar System',
  })),
  { key: 'milky-way', label: 'Milky Way overview', group: 'Deep space' },
  { key: 'magellanic-cloud', label: 'Large Magellanic Cloud overview', group: 'Deep space' },
  { key: 'sombrero-galaxy', label: 'Sombrero Galaxy overview', group: 'Deep space' },
  { key: 'sgr-a', label: 'Sagittarius A* · black hole', group: 'Deep space' },
  { key: 'sombrero-core', label: 'Sombrero Galaxy · black hole', group: 'Deep space' },
];
export { setBodyIcon };
export const prepareStation = scene.loadStation;

export function previewStart(site) {
  startingSite = site;
  resetFlight();
  scene.draw(flight.position, orientation, true, response, 0, 0, flight.contactBody, stationOrbit?.position, false, docking.phase ? dockedView : null);
}

const showcaseKeys = ['earth', 'saturn', 'mars', 'jupiter', 'neptune', 'venus', 'uranus', 'pluto'].filter(key => orbitStartKeys.includes(key));
export const showcaseBodies = showcaseKeys.map(key => ({ key, name: bodies[key].name, type: encyclopedia[key].type }));
const showcaseArc = .35;
const showcasePushIn = .08;
const showcaseFraming = .15;
const showcaseFramingMinWidth = 900;
const showcaseCloseness = 1.02;
const showcasePhaseAngle = -1.15;
const showcaseElevation = .18;
const showcaseOffset = new Vector3();
let showcaseBody = null;

export function showShowcase(key) {
  startingSite = key;
  resetFlight();
  scene.expectWorld(showcaseKeys[(showcaseKeys.indexOf(key) + 1) % showcaseKeys.length]);
  showcaseBody = bodies[key];
  showcaseOffset.subVectors(bodies.sun.position, showcaseBody.position).setY(0).normalize()
    .applyAxisAngle(worldUp, showcasePhaseAngle);
  showcaseOffset.y = Math.tan(showcaseElevation);
  showcaseOffset.setLength(scene.viewingRadius(key) * showcaseCloseness);
}

export function drawShowcase(progress, seconds, dt) {
  flight.position.copy(showcaseOffset)
    .applyAxisAngle(worldUp, (progress - .5) * showcaseArc)
    .multiplyScalar(1 + showcasePushIn * (1 - progress))
    .add(showcaseBody.position);
  viewDirection.subVectors(showcaseBody.position, flight.position).normalize();
  if (innerWidth > showcaseFramingMinWidth) viewDirection.applyAxisAngle(worldUp, showcaseFraming);
  viewMatrix.lookAt(origin, viewDirection, worldUp);
  orientation.setFromRotationMatrix(viewMatrix);
  scene.draw(flight.position, orientation, true, response, seconds, dt, null, null, false, null, null, true);
}

export function startFlight() {
  if (started) return;
  started = true;
  togglePanel(null, false);
  byId('launch').hidden = true;
  byId('sim').classList.remove('preparing');
  viewport.focus({ preventScroll: true });
  updateDockingHud();
  let lastFrame = 0;
  const start = performance.now();

  function frame(now) {
    const elapsed = lastFrame ? (now - lastFrame) / 1000 : 0;
    const dt = Math.min(elapsed, .25);
    lastFrame = now;
    if (trackHomeOrbit) {
      const orbitAzimuth = Math.atan2(flight.position.x, flight.position.z);
      goal.setFromAxisAngle(worldUp, orbitAzimuth);
    }

    const roll = (Number(heldRollKeys.has('q')) - Number(heldRollKeys.has('e'))) * (rearView ? -1 : 1);
    if (roll) rollHeading(goal, roll * rollRate * dt);
    response.roll += (roll - response.roll) * -Math.expm1(-18 * dt);

    if (inHomeSystem()) stationOrbit.advance(origin, dt);
    docking.updateRendezvous(stationOrbit);
    for (const [body, terrain] of terrainEntries) {
      terrainPosition.subVectors(flight.position, body.position);
      terrain.advanceRotation(terrainPosition, body.radius, dt);
    }
    let walkedKm = 0;
    if (docking.phase) {
      docking.advance(stationOrbit, orientation, dt);
      syncDockingPose();
    } else if (walk.active) {
      const ahead = Number(heldThrustKeys.has('w')) - Number(heldThrustKeys.has('s'));
      const sideways = Number(heldThrustKeys.has('d')) - Number(heldThrustKeys.has('a'));
      walkedKm = walk.advance(orientation, goal, ahead, sideways, dt, sprintHeld || sprintToggled);
      orientation.slerp(goal, -Math.expm1(-dt * 10));
    } else advanceShip(elapsed, dt);
    if (flight.destination && !courseProgress.hidden) updateCourseProgress();
    const prompt = docking.inspect(stationOrbit, orientation);
    if (!prompt.berth) rearView = false;
    response.docking = !!docking.phase;
    response.dockGear = docking.gear;
    dockedView.blend = docking.orbitBlend;
    scene.draw(flight.position, orientation, shipView, response, (now - start) / 1000, dt,
      flight.contactBody, stationOrbit?.position, rearView,
      response.docking ? dockedView : null, walk.active ? walk : null);
    updateMarker();
    updateExpedition(now, walkedKm);
    testWalkedKm += walkedKm;
    updateDockingHud(prompt);
    updateTelemetry(now);
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

const testDirection = new Vector3();
const testPoint = new Vector3();
const testVelocity = new Vector3();
const testIdle = new Vector3();
const testStarts = launchSites.map(site => site.key);
const testFrameTimes = [];

function testFpsTick(now) {
  testFrameTimes.push(now);
  while (testFrameTimes.length && now - testFrameTimes[0] > 2000) testFrameTimes.shift();
  requestAnimationFrame(testFpsTick);
}

function testKeyOf(body) {
  if (!body) return null;
  return body === stationDestination ? 'iss' : bodyKeys.get(body) ?? Object.keys(galaxyDestinations).find(key => galaxyDestinations[key] === body) ?? null;
}

function testBody(key) {
  const body = bodies[key];
  if (!body) throw new Error('Unknown body "' + key + '". Known bodies: ' + Object.keys(bodies).join(', '));
  return body;
}

function testRecordError(message) {
  testErrors.push(message);
  if (testErrors.length > 50) testErrors.shift();
}

function testState() {
  refreshNearestBody();
  const step = expeditionProgress.step;
  const active = expeditionProgress.expedition;
  const site = step && step.kind !== 'walk' ? expeditionProgress.measureSite(step) : null;
  testVelocity.copy(flight.driveVelocity).add(flight.driftVelocity);
  while (testFrameTimes.length && performance.now() - testFrameTimes[0] > 2000) testFrameTimes.shift();
  return {
    ready: true,
    testMode: true,
    started,
    start: startingSite,
    positionKm: flight.position.toArray(),
    velocityKmS: testVelocity.toArray(),
    speedKmH: testVelocity.length() * 3600,
    cruiseSpeedKmH: cruiseSpeed,
    autoCruise: autoCruiseEnabled,
    orientation: orientation.toArray(),
    courseProgress: flight.courseProgress,
    nearest: { key: bodyKeys.get(nearestInfo.body), name: nearestInfo.body.name, altitudeKm: nearestInfo.altitudeKm },
    destination: testKeyOf(flight.destination),
    viewingBody: testKeyOf(flight.viewingBody),
    contactBody: testKeyOf(flight.contactBody),
    landingBody: testKeyOf(flight.landingBody),
    liftoffBody: testKeyOf(flight.liftoffBody),
    onFoot: walk.active,
    walkedKm: testWalkedKm,
    shipView,
    rearView,
    dockingPhase: docking.phase,
    target,
    expedition: active ? {
      id: active.id,
      name: active.name,
      stepIndex: expeditionProgress.stepIndex,
      steps: active.steps.length,
      complete: expeditionProgress.complete,
      walkedMeters: expeditionProgress.walkedMeters,
      step: step ? {
        kind: step.kind, body: step.body, site: step.site ?? null, task: step.task,
        rangeKm: step.rangeKm ?? null, altitudeKm: step.altitudeKm ?? null, meters: step.meters ?? null,
      } : null,
      site: site ? { distanceKm: site.distanceKm, altitudeKm: site.altitudeKm } : null,
    } : null,
    hud: { status: flightStatus.textContent, objective: expeditionObjective.textContent, hint: expeditionHint.textContent },
    fps: testFrameTimes.length / 2,
    errors: [...testErrors],
  };
}

function testBodyInfo(key) {
  const body = testBody(key);
  const terrain = terrains.get(body) ?? null;
  testDirection.subVectors(flight.position, body.position);
  const centerDistanceKm = testDirection.length();
  return {
    key,
    name: body.name,
    type: body.type ?? null,
    parent: body.parent ?? body.host ?? null,
    radiusKm: body.radius,
    clearanceKm: body.clearance,
    landable: !!body.landable,
    surface: !!terrain,
    distanceKm: centerDistanceKm - body.radius,
    altitudeKm: centerDistanceKm - body.radius - (terrain?.heightAt(testDirection) ?? 0),
    positionKm: body.position.toArray(),
  };
}

function testLookAt(point) {
  viewDirection.subVectors(point, flight.position);
  if (!viewDirection.lengthSq()) return;
  viewDirection.normalize();
  viewMatrix.lookAt(origin, viewDirection, worldUp);
  goal.setFromRotationMatrix(viewMatrix);
  orientation.copy(goal);
  holdHeading();
}

function testSteer(yaw, pitch = 0) {
  if (!Number.isFinite(yaw) || !Number.isFinite(pitch)) throw new Error('steer(yaw, pitch) expects radians');
  cancelCourse();
  expeditionApproach = null;
  trackHomeOrbit = false;
  turningAutomatically = false;
  turnVelocity.set(0, 0, 0);
  if (walk.active) walk.steer(goal, -yaw, pitch);
  else {
    const sensitivity = Math.PI / Math.max(480, viewport.clientHeight);
    steerByDrag(goal, yaw / sensitivity, -pitch / sensitivity, sensitivity);
  }
  orientation.copy(goal);
  return testState();
}

async function testStart(site) {
  if (site !== undefined && !testStarts.includes(site)) throw new Error('Unknown start "' + site + '". Starts: ' + testStarts.join(', '));
  if (site !== undefined) startingSite = site;
  if (startingSite === 'iss') await scene.loadStation();
  if (!started) {
    previewStart(startingSite);
    startFlight();
  } else if (site !== undefined) resetFlight();
  testWalkedKm = 0;
  return testState();
}

async function testGoTo(key) {
  if (!flightTargets[key]) throw new Error('Unknown destination "' + key + '". Destinations: ' + Object.keys(flightTargets).join(', '));
  cancelCourse();
  selectTarget(key);
  targetSelected = true;
  await beginCourse(key);
  return testState();
}

function testSetCruise(speed) {
  if (speed === 'auto') enableAutoCruise();
  else {
    const value = Number(speed);
    if (!Number.isFinite(value) || value <= 0) throw new Error('setCruise() expects a positive km/h speed or "auto"');
    setManualCruiseSpeed(Math.min(MAX_CRUISE_SPEED, Math.max(1, value)));
  }
  showCruiseSpeed();
  return testState();
}

function testSleep(milliseconds) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

async function testHold(keys, seconds, options = {}) {
  if (docking.phase) throw new Error('hold() is unavailable during ISS docking. Use undock(), autoDock() or skipDocking().');
  const list = [...keys].map(key => String(key).toLowerCase());
  for (const key of list) if (!'wasd'.includes(key) || key.length !== 1) throw new Error('hold() keys must be w, a, s or d, got "' + key + '"');
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('hold() seconds must be positive');
  cancelCourse();
  trackHomeOrbit = false;
  for (const key of list) heldThrustKeys.add(key);
  sprintHeld = !!options.sprint;
  await testSleep(seconds * 1000);
  for (const key of list) heldThrustKeys.delete(key);
  if (!heldThrustKeys.size) flight.releaseThrust();
  sprintHeld = false;
  return testState();
}

function testReleaseAll() {
  heldThrustKeys.clear();
  heldRollKeys.clear();
  sprintHeld = false;
  flight.releaseThrust();
  return testState();
}

function testKey(keyName) {
  const key = String(keyName);
  const lower = key.toLowerCase();
  const init = {
    key: key === ' ' ? ' ' : key,
    code: key === ' ' ? 'Space' : lower.length === 1 ? 'Key' + lower.toUpperCase() : key,
    bubbles: true,
    cancelable: true,
  };
  window.dispatchEvent(new KeyboardEvent('keydown', init));
  window.dispatchEvent(new KeyboardEvent('keyup', init));
  return testState();
}

async function testWaitFor(predicate, timeoutSeconds = 30) {
  const baselineStep = expeditionProgress.stepIndex;
  const named = {
    arrived: state => !!state.viewingBody,
    landed: state => !!state.contactBody,
    onFoot: state => state.onFoot,
    guided: state => !!state.destination,
    stepAdvanced: state => !!state.expedition && (state.expedition.stepIndex !== baselineStep || state.expedition.complete),
    expeditionComplete: state => !!state.expedition?.complete,
  };
  const check = typeof predicate === 'function' ? predicate : named[predicate];
  if (!check) throw new Error('waitFor() needs a function or one of: ' + Object.keys(named).join(', '));
  const deadline = performance.now() + timeoutSeconds * 1000;
  let last = testState();
  while (performance.now() <= deadline) {
    last = testState();
    if (check(last)) return last;
    await testSleep(100);
  }
  throw new Error('waitFor() timed out after ' + timeoutSeconds + 's. Last state: ' + JSON.stringify(last));
}

function testStep(seconds) {
  if (docking.phase) throw new Error('step() is unavailable during ISS docking. Use hold() or skipDocking().');
  if (walk.active) throw new Error('step() is unavailable on foot. Use hold(keys, seconds) to walk.');
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('step() seconds must be positive');
  const steps = Math.round(seconds * 60);
  for (let index = 0; index < steps; index++) updateFlight(1 / 60);
  updateExpedition(performance.now(), 0);
  return testState();
}

async function testTraceCourse(key, options = {}) {
  if (docking.phase) throw new Error('traceCourse() is unavailable during ISS docking.');
  if (walk.active) throw new Error('traceCourse() is unavailable on foot.');
  const fps = options.fps ?? 60;
  const settleSeconds = options.settleSeconds ?? 1.5;
  const dt = 1 / fps;
  await testGoTo(key);
  if (!flight.destination && flight.viewingBody !== flightTargets[key]) throw new Error('No guided course to ' + key + ': ' + courseMessage);
  const target = key === 'iss' ? docking.rendezvous : flightTargets[key];
  const radius = target.radius ?? 0;
  const previous = new Quaternion().copy(orientation);
  const forward = new Vector3();
  const frames = [];
  let time = 0;
  let settle = settleSeconds;
  while (settle > 0 && time < 120) {
    if (inHomeSystem()) stationOrbit.advance(origin, dt);
    docking.updateRendezvous(stationOrbit);
    const phase = isDeparting() ? 'align' : flight.destination ? 'travel' : 'hold';
    advanceShip(dt, dt);
    time += dt;
    if (!flight.destination) settle -= dt;
    forward.set(0, 0, -1).applyQuaternion(orientation);
    testDirection.subVectors(target.position, flight.position);
    const distanceKm = testDirection.length();
    frames.push({
      t: time,
      turnDegS: previous.angleTo(orientation) / dt * 180 / Math.PI,
      offTargetDeg: forward.angleTo(testDirection) * 180 / Math.PI,
      sizeDeg: radius ? 2 * Math.asin(Math.min(1, radius / distanceKm)) * 180 / Math.PI : null,
      distanceKm,
      phase,
      guided: !!flight.destination,
    });
    previous.copy(orientation);
  }
  let zoomRate = 0;
  for (let index = 1; index < frames.length; index++) {
    const [before, after] = [frames[index - 1], frames[index]];
    if (after.sizeDeg > .05) zoomRate = Math.max(zoomRate, Math.log(after.sizeDeg / before.sizeDeg) / dt);
  }
  const arrival = frames.find(frame => !frame.guided)?.t ?? time;
  return {
    key,
    arrivalSeconds: arrival,
    maxTurnDegS: Math.max(...frames.map(frame => frame.turnDegS)),
    maxTurnDegSByPhase: Object.fromEntries(['align', 'travel', 'hold'].map(phase => [phase,
      Math.max(0, ...frames.filter(frame => frame.phase === phase).map(frame => frame.turnDegS))])),
    maxZoomPerSecond: zoomRate,
    maxOffTargetDegLate: Math.max(...frames.filter(frame => frame.t > arrival * .5).map(frame => frame.offTargetDeg)),
    viewingBody: testKeyOf(flight.viewingBody),
    frames,
  };
}

function testPark() {
  walk.leave(orientation);
  cancelCourse();
  flight.releaseViewingHold();
  flight.holdAt(flight.position, null);
  holdHeading();
  expeditionApproach = null;
  trackHomeOrbit = false;
}

function testTeleportToBody(key, altitudeKm) {
  const body = testBody(key);
  const aboveKm = altitudeKm === undefined ? body.radius : Number(altitudeKm);
  if (!Number.isFinite(aboveKm) || aboveKm < 0) throw new Error('teleportToBody() altitudeKm must be zero or positive');
  testPark();
  recenterWorld(systemAt(body.position));
  targetSelected = false;
  testDirection.subVectors((lightSource(body) ?? bodies.sun).position, body.position);
  if (!testDirection.lengthSq()) testDirection.set(1, 0, 0);
  testDirection.normalize();
  flight.position.copy(body.position)
    .addScaledVector(testDirection, body.radius + (terrains.get(body)?.maximumHeight ?? 0) + aboveKm);
  testLookAt(body.position);
  selectTarget(key);
  return testState();
}

function testHover(key, options = {}) {
  const body = testBody(key);
  const { altitudeKm = 1, pitchDegrees = -10, bearingDegrees = 0, sunDegrees = 45, latitude, longitude } = options;
  testPark();
  recenterWorld(systemAt(body.position));
  const terrain = terrains.get(body);
  if (latitude === undefined || longitude === undefined) {
    testDirection.subVectors((lightSource(body) ?? bodies.sun).position, body.position).normalize();
    viewDirection.copy(worldUp).cross(testDirection).normalize();
    testDirection.applyAxisAngle(viewDirection, sunDegrees * Math.PI / 180);
  } else {
    const north = latitude * Math.PI / 180;
    const east = longitude * Math.PI / 180;
    testDirection.set(Math.cos(north) * Math.cos(east), Math.sin(north), -Math.cos(north) * Math.sin(east));
    if (terrain?.rotation) testDirection.applyQuaternion(terrain.rotation);
  }
  testPoint.copy(testDirection)
    .multiplyScalar(body.radius + (terrain?.heightAt(testDirection) ?? 0) + altitudeKm).add(body.position);
  flight.holdAt(testPoint, body);
  viewDirection.copy(worldUp).projectOnPlane(testDirection).normalize()
    .applyAxisAngle(testDirection, -bearingDegrees * Math.PI / 180);
  const pitch = pitchDegrees * Math.PI / 180;
  viewDirection.multiplyScalar(Math.cos(pitch)).addScaledVector(testDirection, Math.sin(pitch));
  viewMatrix.lookAt(origin, viewDirection, testDirection);
  goal.setFromRotationMatrix(viewMatrix);
  orientation.copy(goal);
  selectTarget(key);
  return testState();
}

function testTeleportToSite() {
  const step = expeditionProgress.step;
  if (!step || step.kind === 'walk') throw new Error('teleportToSite() needs an active expedition step with a site');
  const body = bodies[step.body];
  const terrain = terrains.get(body) ?? null;
  testPark();
  flight.position.copy(expeditionProgress.approachPosition(step, expeditionSite));
  expeditionProgress.siteDirection(step, testDirection);
  testPoint.copy(body.position)
    .addScaledVector(testDirection, body.radius + (terrain?.heightAt(testDirection) ?? 0));
  testLookAt(testPoint);
  return testState();
}

function testLandAt(key, options = {}) {
  const step = expeditionProgress.step;
  const bodyKey = key ?? step?.body ?? testState().nearest.key;
  const body = testBody(bodyKey);
  const terrain = terrains.get(body);
  if (!terrain) {
    const landable = [...terrains.keys()].map(entry => bodyKeys.get(entry)).join(', ');
    throw new Error(body.name + ' has no landable terrain. Landable bodies: ' + landable);
  }
  const useStepSite = !key && options.latitude === undefined && options.longitude === undefined && step && step.kind !== 'walk' && step.body === bodyKey;
  const latitude = (options.latitude ?? (useStepSite ? step.latitude : 0)) * Math.PI / 180;
  const longitude = (options.longitude ?? (useStepSite ? step.longitude : 0)) * Math.PI / 180;
  testPark();
  recenterWorld(systemAt(body.position));
  expeditionApproach = null;
  testDirection.set(Math.cos(latitude) * Math.cos(longitude), Math.sin(latitude), -Math.cos(latitude) * Math.sin(longitude));
  if (terrain.rotation) testDirection.applyQuaternion(terrain.rotation);
  testDirection.normalize();
  flight.position.copy(body.position)
    .addScaledVector(testDirection, body.radius + terrain.heightAt(testDirection) + body.clearance + .0005);
  for (let index = 0; index < 7200 && !flight.contactBody; index++) flight.advance(testIdle, 1 / 60);
  if (flight.contactBody !== body) {
    throw new Error('landAt() did not settle on ' + body.name + '. Contact body: ' + (testKeyOf(flight.contactBody) ?? 'none'));
  }
  setSurfaceHeading(body);
  autoCruiseEnabled = false;
  cruiseSpeed = arrivalCruiseSpeed;
  orientation.copy(goal);
  updateExpedition(performance.now(), 0);
  refreshCourse();
  return testState();
}

function testAimAtBody(key) {
  const body = testBody(key);
  trackHomeOrbit = false;
  testLookAt(body.position);
  return testState();
}

function testAimAtSite(alongHorizon = false) {
  const step = expeditionProgress.step;
  if (!step || step.kind === 'walk') throw new Error('aimAtSite() needs an active expedition step with a site');
  trackHomeOrbit = false;
  aimAtExpeditionSite(step, alongHorizon);
  orientation.copy(goal);
  return testState();
}

function testStartExpedition(id) {
  const entry = expeditions.find(candidate => candidate.id === id);
  if (!entry) throw new Error('Unknown expedition "' + id + '". Expeditions: ' + expeditions.map(candidate => candidate.id).join(', '));
  if (walk.active) toggleWalk();
  clearTimeout(finaleTimeout);
  expeditionProgress.start(id);
  chosenExpedition = entry;
  refreshExpedition();
  togglePanel(null, false);
  const step = expeditionProgress.step;
  if (!docking.phase && step && expeditionNeedsTransfer(step)) flyToExpeditionStep(step);
  return testState();
}

function testFlyToStep() {
  const step = expeditionProgress.step;
  if (!step) throw new Error('flyToStep() needs an active expedition step');
  if (docking.phase) throw new Error('Cannot fly to the step during ISS docking phase "' + docking.phase + '". Undock or skip the sequence first.');
  flyToExpeditionStep(step);
  return testState();
}

function testToggleWalk() {
  toggleWalk();
  return testState();
}

function testJump() {
  if (!walk.active) throw new Error('jump() needs the player on foot. Land and step out first.');
  walk.jump();
  return testState();
}

function testView(thirdPerson) {
  if (typeof thirdPerson === 'boolean') setView(thirdPerson);
  else cycleView();
  return testState();
}

export async function applyTestScenario(scenario = {}) {
  if (!testMode) return null;
  try {
    if (scenario.expedition) testStartExpedition(scenario.expedition);
    else if (scenario.body) await testGoTo(scenario.body);
  } catch (error) {
    testRecordError(String(error?.message || error));
    console.error(error);
  }
  return testState();
}

if (testMode) {
  window.addEventListener('error', event => testRecordError(String(event.message || event.error || 'Unknown error')));
  window.addEventListener('unhandledrejection', event => testRecordError(String(event.reason?.message || event.reason)));
  requestAnimationFrame(testFpsTick);
  window.EZ = {
    ready: true,
    apiVersion: 1,
    state: testState,
    bodyInfo: testBodyInfo,
    bodies: Object.keys(bodies),
    starts: testStarts,
    destinations: Object.keys(flightTargets),
    expeditions: expeditions.map(entry => ({
      id: entry.id,
      name: entry.name,
      steps: entry.steps.map(step => ({
        kind: step.kind, body: step.body, site: step.site ?? null,
        rangeKm: step.rangeKm ?? null, altitudeKm: step.altitudeKm ?? null, meters: step.meters ?? null,
      })),
    })),
    start: testStart,
    reset: () => { resetFlight(); testWalkedKm = 0; return testState(); },
    goTo: testGoTo,
    cancel: () => { cancelCourse(); return testState(); },
    setCruise: testSetCruise,
    hold: testHold,
    releaseAll: testReleaseAll,
    key: testKey,
    steer: testSteer,
    aimAtBody: testAimAtBody,
    aimAtSite: testAimAtSite,
    teleportToBody: testTeleportToBody,
    teleportToSite: testTeleportToSite,
    hover: testHover,
    landAt: testLandAt,
    toggleWalk: testToggleWalk,
    jump: testJump,
    view: testView,
    rearView: () => { toggleRearView(); return testState(); },
    undock: () => { useDocking(); return testState(); },
    autoDock: () => { useDocking(); return testState(); },
    skipDocking: () => { skipDocking(); return testState(); },
    startExpedition: testStartExpedition,
    stopExpedition: () => { expeditionProgress.stop(); refreshExpedition(); return testState(); },
    flyToStep: testFlyToStep,
    step: testStep,
    traceCourse: testTraceCourse,
    waitFor: testWaitFor,
    errors: testErrors,
  };
}
