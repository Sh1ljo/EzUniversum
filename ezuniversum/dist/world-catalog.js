const url = new URL('./worlds.json', import.meta.url);

async function readCatalog() {
  if (url.protocol === 'file:' && typeof process !== 'undefined' && process.versions?.node) {
    const { readFile } = await import('node:fs/promises');
    return JSON.parse(await readFile(url, 'utf8'));
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error('World catalog could not load (HTTP ' + response.status + ')');
  return response.json();
}

const profiles = ['ridges', 'craters', 'volcanic', 'scarps', 'ice-ridges', 'dunes', 'frost'];
const vector = (values, size) => Array.isArray(values) && values.length === size && values.every(Number.isFinite);

export function catalogOrder(definitions) {
  const keys = Object.keys(definitions);
  for (const key of keys) {
    const world = definitions[key];
    const fail = field => { throw new Error('Invalid world ' + key + ': ' + field); };
    if (!/^[a-z][a-z0-9-]*$/.test(key) || ['iss', 'constructor', 'prototype'].includes(key)) fail('reserved or invalid key');
    if (!world?.name || !world.type) fail('name and type are required');
    if (![world.radius, world.gravitationalParameter].every(value => Number.isFinite(value) && value > 0)) fail('radius and gravitationalParameter must be positive numbers');
    if (world.parent && !Object.hasOwn(definitions, world.parent)) fail('unknown parent ' + world.parent);
    if (world.lockedTo && !Object.hasOwn(definitions, world.lockedTo)) fail('unknown rotation companion');
    if (world.parent && world.orbit) fail('satellites use parent-relative orbits');
    if (world.sky && (world.parent || world.orbit || world.host)) fail('a body placed by sky position has no orbit, parent or host');
    if (world.sky && ![world.sky.rightAscension, world.sky.declination].every(Number.isFinite)) fail('sky needs rightAscension and declination');
    if (world.sky && !(world.sky.distanceLy > 0)) fail('sky needs a positive distanceLy');
    if (world.sky?.galaxy !== undefined && (typeof world.sky.galaxy !== 'string' || !world.sky.galaxy)) fail('sky galaxy must be a name');
    if (world.host && (!definitions[world.host]?.sky || world.parent)) fail('host must name a body placed by sky position');
    if (world.host && (Array.isArray(world.orbit) || !(world.orbit?.periodDays > 0))) fail('a hosted planet needs a circular orbit with periodDays');
    if (world.host && world.lockedTo !== world.host) fail('a hosted planet must be locked to its host');
    if (world.absoluteMagnitude !== undefined && (!Number.isFinite(world.absoluteMagnitude) || !vector(world.photosphere, 3))) fail('a star needs absoluteMagnitude and photosphere');
    if (world.blackHole && !(world.accretionDisk?.inner > world.radius && world.accretionDisk.outer > world.accretionDisk.inner)) fail('a black hole needs an accretionDisk outside its radius');
    if (Array.isArray(world.orbit)) {
      if (world.orbit.length !== 2 || !world.orbit.every(row => vector(row, 6))) fail('orbit requires two rows of six elements');
      const [axis, eccentricity] = world.orbit[0];
      if (axis <= 0 || eccentricity < 0 || eccentricity >= 1) fail('orbit must be elliptical');
    } else if (world.orbit) {
      if (!Number.isFinite(world.orbit.distanceAU) || world.orbit.distanceAU <= 0 || !Number.isFinite(world.orbit.longitudeDegrees)) fail('a circular orbit needs distanceAU and longitudeDegrees');
    } else if (!world.parent && !world.sky && key !== 'sun') fail('missing orbit');
    if (world.parent && !['moon', 'charon'].includes(key) && !vector(world.satelliteState, 7)) fail('missing satelliteState');
    if (world.orbit && !world.host && !['earth', 'pluto'].includes(key) && (!Number.isFinite(world.rotationPeriod) || !world.rotationPeriod || !vector(world.pole, 2))) fail('invalid rotationPeriod or pole');
    if (world.terrain && (!profiles.includes(world.terrain.profile) || !Number.isSafeInteger(world.terrain.seed) || world.terrain.seed < 0)) fail('invalid terrain profile or seed');
    const color = world.terrain?.groundColor;
    if (color !== undefined && (!vector(color, 3) || !color.every(channel => Number.isInteger(channel) && channel >= 0 && channel <= 255))) fail('invalid terrain groundColor');
    const elevationOffset = world.terrain?.elevationOffset;
    if (elevationOffset !== undefined && (!Number.isInteger(elevationOffset) || elevationOffset < 0 || elevationOffset > 65535)) fail('invalid terrain elevationOffset');
    if (world.terrain?.groundTint !== undefined && world.terrain.groundTint !== 'map') fail('terrain groundTint must be "map"');
    if (world.terrain?.heightmap !== undefined && (typeof world.terrain.heightmap !== 'string' || world.terrain.grid !== undefined)) fail('terrain heightmap must be a filename and cannot be combined with grid');
    if (world.activity !== undefined && (!Number.isFinite(world.activity) || world.activity < 0 || world.activity > 1 || world.absoluteMagnitude === undefined)) fail('activity must be a number from 0 to 1 on a star');
    if (world.terrain && (key === 'earth' || key === 'sun')) fail('this body uses a dedicated surface renderer');
    if (world.terrain && (world.landable === false || (world.polarRadius && world.polarRadius !== world.radius))) fail('rocky terrain requires a spherical, landable body');
    if (world.atmosphere && (!(world.atmosphere.scale > 1) || !vector(world.atmosphere.day, 3) || !vector(world.atmosphere.dusk, 3))) fail('invalid atmosphere');
    if (world.atmosphere && (world.terrain || key === 'earth') && (!(world.atmosphere.depth > 0) || !vector(world.atmosphere.horizon, 3))) fail('atmosphere over terrain needs depth and horizon');
    if (world.atmosphere && !world.terrain && key !== 'earth' && !Number.isFinite(world.atmosphere.strength)) fail('atmosphere without terrain needs strength');
    if (world.terrain?.ocean !== undefined && !['water', 'magma'].includes(world.terrain.ocean)) fail('terrain ocean must be "water" or "magma"');
    if ((world.terrain?.ocean === 'water' || key === 'earth') !== (world.waterTint !== undefined)) fail('waterTint belongs to worlds with a water ocean');
    if (world.waterTint !== undefined && !vector(world.waterTint, 3)) fail('invalid waterTint');
    if (world.orbitStart !== undefined && typeof world.orbitStart !== 'boolean') fail('invalid orbitStart');
    if (world.source && !/^https?:\/\//i.test(world.source)) fail('source must be an HTTP or HTTPS URL');
  }
  const order = [];
  function addFamily(key) {
    order.push(key);
    for (const child of keys) if ((definitions[child].parent ?? definitions[child].host) === key) addFamily(child);
  }
  for (const key of keys) if (!definitions[key].parent && !definitions[key].host) addFamily(key);
  if (order.length !== keys.length) throw new Error('World catalog contains a parent cycle');
  return order;
}

export const worlds = await readCatalog();
export const worldOrder = catalogOrder(worlds);
export const rockyKeys = worldOrder.filter(key => worlds[key].terrain);
export const worldAsset = (key, file) => 'worlds/' + key + '/' + file;
export const mapFile = key => worlds[key].map ?? worldAsset(key, 'surface.jpg');
