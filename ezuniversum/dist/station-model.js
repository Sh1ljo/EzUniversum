import * as THREE from './vendor/three.module.min.js';
import { mergeGeometries } from './vendor/BufferGeometryUtils.js';
import { berthFootPad, berthFootPadHeightM, stationBerths } from './docking.js';
import { createEnvironment, gearMounts, paintSurface } from './ship.js';

const white = 0xf4f4f0;
const ceramic = 0xe2e3dd;
const blanket = 0xe9e0cb;
const alloy = 0xc3cad1;
const titanium = 0x737d88;
const dark = 0x2a3139;
const gold = 0xd6a347;
const vermilion = 0xe0532c;
const lampGreen = 0x3dff8a;
const lampRed = 0xff3b2e;
const lampWhite = 0xf2f8ff;
const up = new THREE.Vector3(0, 1, 0);
const forward = new THREE.Vector3(0, 0, 1);
const surfaceTexels = 512;
const surfaceTileM = 10 / 3;
const atlasTileWidth = 512;
const atlasTileHeight = 256;
const atlasTiles = 4;
const atlasInset = 6;
const solarFront = 0;
const solarBack = 1;
const rollOutSolar = 2;
const radiator = 3;
const faceA = new THREE.Vector3();
const faceB = new THREE.Vector3();
const faceC = new THREE.Vector3();
const faceEdge = new THREE.Vector3();
const faceNormal = new THREE.Vector3();

export function createStationModel(renderer) {
  const surface = paintSurface(surfaceTexels);
  surface.seams.dispose();
  const environment = createEnvironment(renderer);
  const atlas = paintArrays();
  const parts = { hull: [], metal: [], arrays: [], glass: [], lamps: [] };
  buildTruss(parts);
  buildModules(parts);
  buildCupola(parts);
  buildBerths(parts);
  buildPowerSystem(parts);
  buildLamps(parts);

  const hullMaterial = new THREE.MeshStandardMaterial({
    map: surface.albedo, normalMap: surface.normal, normalScale: new THREE.Vector2(.7, .7),
    roughnessMap: surface.finish, metalnessMap: surface.finish, roughness: 1, metalness: .3, vertexColors: true,
  });
  const metalMaterial = new THREE.MeshStandardMaterial({
    map: surface.albedo, normalMap: surface.normal, normalScale: new THREE.Vector2(.5, .5),
    roughnessMap: surface.finish, metalnessMap: surface.finish, roughness: .75, metalness: .45, vertexColors: true,
  });
  const arrayMaterial = new THREE.MeshStandardMaterial({
    map: atlas.color, roughnessMap: atlas.finish, metalnessMap: atlas.finish, roughness: 1, metalness: 1,
    envMap: environment, envMapIntensity: 1.2,
  });
  const glassMaterial = new THREE.MeshStandardMaterial({
    color: 0x0d1c27, roughness: .06, metalness: .9, emissive: 0x06202e,
    envMap: environment, envMapIntensity: 1.7,
  });
  const lampMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });

  const station = new THREE.Group();
  station.name = 'International Space Station';
  station.add(
    batch(parts.hull, hullMaterial, 'Modules and equipment'),
    batch(parts.metal, metalMaterial, 'Truss, masts and fittings'),
    batch(parts.arrays, arrayMaterial, 'Solar and radiator panels'),
    batch(parts.glass, glassMaterial, 'Windows'),
    batch(parts.lamps, lampMaterial, 'Lamps'),
  );
  return { station, textures: [surface.albedo, surface.normal, surface.finish, atlas.color, atlas.finish] };
}

function batch(pieces, material, name) {
  const geometry = mergeGeometries(pieces);
  if (!geometry) throw new Error(`Could not merge the ISS ${name.toLowerCase()}`);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  return mesh;
}

function buildBerths(parts) {
  const foot = new THREE.Vector3();
  for (const berth of stationBerths) {
    const { x, y, z, side } = berth;
    const base = [x, y - 1.65, z];
    module(parts, [x, -2.45, side * 1.2], base, 1.04, white);
    cylinder(parts.metal, base, [x, y - .28, z], 1.24, 1.05, alloy, 28);
    cylinder(parts.hull, [x, y - .28, z], [x, y + .43, z], 1.05, .61, white, 28);
    cylinder(parts.hull, [x, y - .26, z], [x, y - .08, z], 1.07, .955, vermilion, 28);
    cylinder(parts.metal, [x, y + .43, z], [x, y + .56, z], .61, .61, dark, 32);
    const seal = new THREE.TorusGeometry(.52, .065, 8, 32).rotateX(Math.PI / 2);
    colored(parts.metal, seal.translate(x, y + .56, z), alloy);
    for (let latch = 0; latch < 6; latch++) {
      const angle = latch * Math.PI / 3;
      const jaw = new THREE.BoxGeometry(.14, .14, .18).rotateY(angle);
      colored(parts.metal, jaw.translate(x + .72 * Math.sin(angle), y + .30, z + .72 * Math.cos(angle)), titanium);
    }
    for (const mount of gearMounts) {
      berthFootPad(berth, mount, foot);
      beam(parts.metal, base, [foot.x, y - .12, foot.z], .22, alloy);
      beam(parts.metal, [x, y - .36, z], [foot.x, y - .12, foot.z], .23, titanium);
      block(parts.metal, [.77, berthFootPadHeightM, .8], [foot.x, y + berthFootPadHeightM / 2, foot.z], dark);
      for (const edge of [-1, 1]) {
        block(parts.hull, [.62, .095, .1], [foot.x, y + .0475, foot.z + edge * .31], vermilion);
      }
      const outward = Math.hypot(foot.x - x, foot.z - z);
      const lampX = foot.x + (foot.x - x) / outward * .5;
      const lampZ = foot.z + (foot.z - z) / outward * .5;
      lamp(parts.lamps, [lampX, y + .02, lampZ], lampGreen, .07);
    }
  }
}

function buildTruss(parts) {
  const corners = [[-1.6, -.9], [1.6, -.9], [1.6, 2.2], [-1.6, 2.2]];
  const bays = 26;
  const ends = Array.from({ length: bays + 1 }, (_, bay) => -47 + bay * 94 / bays);
  for (const [x, y] of corners) cylinder(parts.metal, [x, y, -47], [x, y, 47], .15, .15, alloy, 8);
  for (let bay = 0; bay < ends.length; bay++) {
    const z = ends[bay];
    for (let face = 0; face < corners.length; face++) {
      const a = corners[face];
      const b = corners[(face + 1) % corners.length];
      beam(parts.metal, [...a, z], [...b, z], .16, alloy);
      if (bay === 0) continue;
      const [from, to] = (bay + face) % 2 ? [a, b] : [b, a];
      beam(parts.metal, [...from, ends[bay - 1]], [...to, z], .11, titanium);
    }
  }
  for (const z of [-32, -19, -9, 0, 9, 19, 32]) {
    block(parts.hull, [2.4, 1.8, 2.2], [0, .66, z], ceramic);
    block(parts.hull, [2.44, .6, 1.4], [0, 1.5, z], z === 0 ? blanket : titanium);
    beam(parts.metal, [-1.9, -.68, z], [1.9, -.68, z], .28, alloy);
  }
  for (let bay = 1; bay < ends.length; bay++) {
    const z = (ends[bay] + ends[bay - 1]) / 2;
    if (Math.abs(z + 7.5) < 2.6 || Math.abs(z) > 44 || Math.abs(Math.abs(z) - 29) < 2) continue;
    const pattern = (bay * 7) % 5;
    if (pattern < 3) {
      const height = .45 + pattern * .2;
      block(parts.hull, [1.5 + pattern * .5, height, 2.3], [-.4 + pattern * .4, 2.28 + height / 2, z], pattern === 1 ? blanket : white);
    }
    if (pattern > 1 && Math.abs(Math.abs(z) - 17) > 3) {
      block(parts.hull, [.7, 1.3, 2.4], [-1.98, .5, z], pattern === 4 ? blanket : ceramic);
    }
  }
  beam(parts.hull, [-1.85, 1.7, -39], [-1.85, 1.7, 39], .12, gold);
  beam(parts.metal, [1.86, 1.55, -43], [1.86, 1.55, 43], .09, alloy);
  beam(parts.metal, [1.9, -.28, -43], [1.9, -.28, 43], .11, dark);
  block(parts.hull, [3, 1.4, 3.2], [-3, -.65, 17], ceramic);
  block(parts.hull, [2.6, 1.9, 3.6], [3, .4, -15], white);
  for (const z of [-29, 29]) {
    cylinder(parts.hull, [0, .65, z - .7], [0, .65, z + .7], 2.55, 2.55, white, 32);
    for (const edge of [-.72, .72]) {
      colored(parts.metal, new THREE.TorusGeometry(2.55, .09, 6, 32).translate(0, .65, z + edge), titanium);
    }
  }
  for (const z of [-47, 47]) block(parts.hull, [3.4, 3.3, .5], [0, .65, z], ceramic);
}

function buildModules(parts) {
  module(parts, [-5, -2.7, 0], [3, -2.7, 0], 2.3, white);
  module(parts, [-13, -2.7, 0], [-5, -2.7, 0], 2.1, ceramic);
  module(parts, [-20, -2.7, 0], [-13, -2.7, 0], 2.3, white);
  module(parts, [3, -2.7, 0], [12, -2.7, 0], 1.85, 0xd9d6c4);
  module(parts, [12, -2.7, 0], [24, -2.7, 0], 1.7, 0xb3bdb5);
  module(parts, [-16.5, -2.7, -1.7], [-16.5, -2.7, -12], 2.05, white);
  module(parts, [-16.5, -2.7, 1.7], [-16.5, -2.7, 8.6], 1.95, 0xeeede4);
  module(parts, [8, -2.7, .8], [8, -2.7, 8.3], 1.65, 0xe6dfd2);
  module(parts, [-2, -2.7, 1.5], [-2, -2.7, 5.9], 1.45, 0xe9ebe6);
  module(parts, [2.6, -2.7, -1.5], [2.6, -2.7, -5.3], 1.38, 0xe4e5de);
  module(parts, [7, -3.2, 0], [7, -9, 0], 1.25, 0xd3d7cb);
  module(parts, [-4.7, -3, 2.1], [-7.2, -6.1, 4.65], 1.49, white);
  block(parts.hull, [3.6, 1.15, 4.1], [-16.5, -2.9, -13.6], ceramic);
  for (const x of [-17.6, -15.2]) {
    block(parts.metal, [.8, .72, 1.25], [x, -2, -14.6], titanium);
    block(parts.hull, [.55, .4, .94], [x, -1.51, -14.6], blanket);
  }
  dock(parts, [-20, -2.7, 0], [-24.5, -2.7, 0], 1.36);
  dock(parts, [24, -2.7, 0], [27, -2.7, 0], 1.24);
  dock(parts, [-17, -1.4, 0], [-17, 1.8, 0], 1.08);
  dock(parts, [7, -8, 0], [7, -10.2, 0], .96);
  windowPort(parts, [5.5, -4.59, 0], [0, -1, 0], .3);
  windowPort(parts, [-9, -2.7, 2.14], [0, 0, 1], .2);
  windowPort(parts, [-10.4, -2.7, 2.14], [0, 0, 1], .2);
  windowPort(parts, [-17.8, -2.7, -2.34], [0, 0, -1], .22);
  windowPort(parts, [18, -1.04, 0], [0, 1, 0], .18);

  for (const x of [-18, -11, -7, .5, 6, 9, 15, 19, 22]) {
    const russian = x > 10;
    block(parts.hull, [1.3, .55, .82], [x, -.62, 1.1], russian ? titanium : ceramic);
    block(parts.metal, [.98, .07, .54], [x, -.31, 1.1], russian ? 0x647074 : alloy);
    beam(parts.hull, [x - .85, -1.06, 1.45], [x + .85, -1.06, 1.45], .11, gold);
    block(parts.metal, [.5, .26, .55], [x, -4.25, -.98], dark);
  }

  const arm = [[.2, 2.2, -7.5], [-3.4, 4.9, -8], [-7.6, 6.7, -5.4], [-13.1, 4, -1.6], [-14.7, 3.2, -.8]];
  for (let i = 1; i < arm.length; i++) {
    cylinder(parts.hull, arm[i - 1], arm[i], .3, .29, white, 14);
    cylinder(parts.metal, arm[i - 1], new THREE.Vector3(...arm[i - 1]).lerp(new THREE.Vector3(...arm[i]), .12).toArray(), .34, .34, titanium, 14);
    colored(parts.metal, new THREE.IcosahedronGeometry(.46, 1).translate(...arm[i]), titanium);
  }
  cylinder(parts.metal, [-14.7, 3.2, -.8], [-15.4, 2.95, -.45], .22, .2, alloy, 12);
  beam(parts.metal, [-14.6, 3.2, -.8], [-15.5, 2.9, -.25], .12, alloy);
  beam(parts.metal, [-14.6, 3.2, -.8], [-15.2, 3.1, -1.11], .12, alloy);
  cylinder(parts.metal, [12, -1, 0], [12, 1.6, .2], .16, .12, alloy, 8);
  cylinder(parts.hull, [12, 1.6, .2], [11.8, 2.05, .6], .95, .4, white, 20);
}

function buildCupola(parts) {
  const flip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
  const mount = [2.9, -3.8, -4.1];
  const place = (geometry) => geometry.applyQuaternion(flip).translate(...mount);
  colored(parts.hull, place(new THREE.CylinderGeometry(1.26, 1.3, .9, 24).translate(0, .45, 0)), white);
  colored(parts.metal, place(new THREE.CylinderGeometry(.66, 1.18, .8, 6).translate(0, 1.3, 0)), titanium);
  colored(parts.glass, place(new THREE.CylinderGeometry(.755, 1.13, .56, 6, 1, true).translate(0, 1.3, 0)), white);
  for (let edge = 0; edge < 6; edge++) {
    const angle = edge * Math.PI / 3;
    const bottom = [Math.sin(angle) * 1.2, .9, Math.cos(angle) * 1.2];
    const top = [Math.sin(angle) * .68, 1.7, Math.cos(angle) * .68];
    const strut = [];
    beam(strut, bottom, top, .08, titanium);
    parts.metal.push(place(strut[0]));
  }
  colored(parts.metal, place(new THREE.TorusGeometry(.48, .06, 6, 24).rotateX(Math.PI / 2).translate(0, 1.72, 0)), titanium);
  colored(parts.glass, place(new THREE.CircleGeometry(.44, 24).rotateX(-Math.PI / 2).translate(0, 1.73, 0)), white);
}

function buildPowerSystem(parts) {
  const arrayMounts = [
    { z: -50.1, turn: .68, upgraded: [1, -1] },
    { z: -37.5, turn: .38, upgraded: [1] },
    { z: 37.5, turn: .15, upgraded: [-1] },
    { z: 50.1, turn: .39, upgraded: [1, -1] },
  ];
  for (const { z, turn, upgraded } of arrayMounts) {
    const outward = Math.sign(z);
    beam(parts.metal, [0, .7, outward * 46.5], [0, .7, z], .9, titanium);
    cylinder(parts.hull, [-1.7, .7, z], [1.7, .7, z], .88, .88, white, 20);
    for (const end of [-1.72, 1.72]) {
      colored(parts.metal, new THREE.TorusGeometry(.9, .07, 6, 20).rotateY(Math.PI / 2).translate(end, .7, z), titanium);
    }
    const mount = new THREE.Matrix4().makeRotationX(turn).setPosition(0, .7, z);
    for (const side of [-1, 1]) {
      const wing = { hull: [], metal: [], arrays: [] };
      buildWing(wing, side, outward, upgraded.includes(side));
      for (const key of Object.keys(wing)) {
        for (const geometry of wing[key]) parts[key].push(geometry.applyMatrix4(mount));
      }
    }
  }
  for (const side of [-1, 1]) {
    for (let rack = 0; rack < 3; rack++) {
      const z = side * (12.6 + rack * 4.9);
      const turn = side * (rack - 1) * .15;
      beam(parts.metal, [1, .34, z], [16.4, .34, z], .16, titanium);
      const rackMount = new THREE.Matrix4().makeRotationX(turn).setPosition(0, .34, z);
      const panels = { hull: [], metal: [], arrays: [] };
      for (let section = 0; section < 4; section++) {
        panel(panels, 3.8 + section * 3.52, 0, 0, 3.37, 3.18, radiator, radiator, alloy);
      }
      for (const key of Object.keys(panels)) {
        for (const geometry of panels[key]) parts[key].push(geometry.applyMatrix4(rackMount));
      }
    }
    for (const x of [10.2, 20.9]) {
      beam(parts.metal, [x, -2.35, side], [x, -2.35, side * 7.4], .15, alloy);
      const arrayMount = new THREE.Matrix4().makeRotationX(side * .17).setPosition(x, -2.35, side * 4.5);
      const panels = { hull: [], metal: [], arrays: [] };
      panel(panels, 0, 0, 0, 2.06, 5.16, rollOutSolar, solarBack, titanium);
      for (const key of Object.keys(panels)) {
        for (const geometry of panels[key]) parts[key].push(geometry.applyMatrix4(arrayMount));
      }
    }
  }
}

function buildWing(wing, side, outward, upgraded) {
  const mastStart = 2.6;
  const mastEnd = 32.4;
  const battens = 20;
  const triangle = [[.32, 0], [-.16, .277], [-.16, -.277]];
  const stations = Array.from({ length: battens }, (_, index) => side * (mastStart + index * (mastEnd - mastStart) / (battens - 1)));
  for (const [y, z] of triangle) beam(wing.metal, [side * 1.4, y, z], [side * 33.1, y, z], .07, alloy);
  for (let index = 0; index < stations.length; index++) {
    const x = stations[index];
    for (let corner = 0; corner < triangle.length; corner++) {
      const a = triangle[corner];
      const b = triangle[(corner + 1) % triangle.length];
      beam(wing.metal, [x, ...a], [x, ...b], .05, alloy);
      if (index > 0) beam(wing.metal, [stations[index - 1], ...a], [x, ...b], .035, titanium);
    }
  }
  for (const x of [2.05, 32.95]) block(wing.hull, [.9, .42, 9.5], [side * x, 0, 0], ceramic);
  for (const edge of [-4.62, 4.62]) beam(wing.metal, [side * 2.5, 0, edge], [side * 32.5, 0, edge], .03, alloy);
  for (let section = 0; section < 5; section++) {
    const x = side * (2.6 + 2.925 + section * 5.98);
    for (const half of [-1, 1]) panel(wing, x, 0, half * 2.42, 5.85, 4.3, solarFront, solarBack, titanium);
  }
  if (!upgraded) return;
  const lift = .82;
  const shift = -.5 * outward;
  const tilt = new THREE.Matrix4().makeRotationX(.05).setPosition(0, lift, shift);
  const rollOut = { hull: [], metal: [], arrays: [] };
  for (let section = 0; section < 4; section++) {
    panel(rollOut, side * (6.1 + section * 4.9), 0, 0, 4.8, 4.1, rollOutSolar, solarBack, dark);
  }
  for (const edge of [-2.1, 2.1]) beam(rollOut.metal, [side * 3.5, 0, edge], [side * 23.9, 0, edge], .09, alloy);
  block(rollOut.hull, [.5, .26, 4.5], [side * 3.4, 0, 0], ceramic);
  for (const key of Object.keys(rollOut)) {
    for (const geometry of rollOut[key]) wing[key].push(geometry.applyMatrix4(tilt));
  }
  for (const x of [3.6, 22]) beam(wing.metal, [side * x, .3, 0], [side * x, lift, shift], .1, titanium);
}

function buildLamps(parts) {
  for (const [x, y] of [[-1.6, 2.2], [1.6, 2.2]]) {
    lamp(parts.lamps, [x, y + .12, 47.3], lampRed, .1);
    lamp(parts.lamps, [x, y + .12, -47.3], lampGreen, .1);
  }
  lamp(parts.lamps, [-24.2, -1.58, 0], lampWhite, .09);
  lamp(parts.lamps, [26.7, -1.69, 0], lampWhite, .09);
  lamp(parts.lamps, [-16.12, 1.5, 0], lampWhite, .08);
  lamp(parts.lamps, [7.8, -9.9, 0], lampWhite, .08);
}

function module(parts, a, b, radius, shade) {
  const start = new THREE.Vector3(...a);
  const axis = new THREE.Vector3(...b).sub(start);
  const length = axis.length();
  const turn = new THREE.Quaternion().setFromUnitVectors(up, axis.normalize());
  const place = (geometry) => geometry.applyQuaternion(turn).translate(start.x, start.y, start.z);
  const taper = Math.min(radius * .45, length * .18);
  const profile = [
    [0, 0], [.6, 0], [.82, taper * .35], [.96, taper * .75], [1, taper],
    [1, length - taper], [.96, length - taper * .75], [.82, length - taper * .35], [.6, length], [0, length],
  ].map(([width, along]) => new THREE.Vector2(width * radius, along));
  const body = new THREE.LatheGeometry(profile, 28);
  wrapAround(body, radius);
  colored(parts.hull, place(body), shade, false);
  for (const along of [.3, .7]) {
    const rib = new THREE.CylinderGeometry(radius * 1.012, radius * 1.012, .14, 28, 1, true).translate(0, along * length, 0);
    colored(parts.metal, place(rib), alloy);
  }
  for (const along of [.04, length - .04]) {
    const ring = new THREE.TorusGeometry(radius * .6, .08, 6, 24).rotateX(Math.PI / 2).translate(0, along, 0);
    colored(parts.metal, place(ring), titanium);
  }
  const railLength = 1.3;
  for (let line = 0; line < 4; line++) {
    const angle = Math.PI / 4 + line * Math.PI / 2;
    const offset = radius + .13;
    for (let along = taper + .4; along + railLength < length - taper; along += 1.9) {
      const rail = new THREE.BoxGeometry(.05, railLength, .05)
        .translate(Math.sin(angle) * offset, along + railLength / 2, Math.cos(angle) * offset);
      colored(parts.metal, place(rail), gold);
      for (const end of [.1, railLength - .1]) {
        const standoff = new THREE.BoxGeometry(.03, .03, .14).rotateY(angle)
          .translate(Math.sin(angle) * (radius + .06), along + end, Math.cos(angle) * (radius + .06));
        colored(parts.metal, place(standoff), gold);
      }
    }
  }
}

function dock(parts, a, b, radius) {
  const start = new THREE.Vector3(...a);
  const end = new THREE.Vector3(...b);
  const collar = start.clone().lerp(end, .75);
  cylinder(parts.hull, a, collar.toArray(), radius, radius * .7, white, 20);
  cylinder(parts.metal, collar.toArray(), b, radius * .76, radius * .76, alloy, 20);
  const face = end.clone().addScaledVector(end.clone().sub(start).normalize(), .06);
  cylinder(parts.metal, b, face.toArray(), radius * .51, radius * .51, dark, 20);
}

function windowPort(parts, center, facing, radius) {
  const turn = new THREE.Quaternion().setFromUnitVectors(forward, new THREE.Vector3(...facing).normalize());
  colored(parts.glass, new THREE.CircleGeometry(radius, 20).applyQuaternion(turn).translate(...center), white);
  colored(parts.metal, new THREE.TorusGeometry(radius + .04, .05, 6, 20).applyQuaternion(turn).translate(...center), titanium);
}

function lamp(target, position, hex, size) {
  colored(target, new THREE.IcosahedronGeometry(size, 1).translate(...position), hex);
}

function panel(parts, x, y, z, length, width, front, back, rim) {
  colored(parts.metal, new THREE.BoxGeometry(length + .04, .05, width + .04).translate(x, y, z), rim);
  for (const face of [-1, 1]) {
    const geometry = new THREE.PlaneGeometry(length, width).rotateX(face * -Math.PI / 2).translate(x, y + face * .027, z);
    fitAtlas(geometry, face === 1 ? front : back);
    parts.arrays.push(geometry);
  }
}

function block(target, size, position, shade) {
  colored(target, new THREE.BoxGeometry(...size).translate(...position), shade);
}

function beam(target, a, b, thickness, shade) {
  const start = new THREE.Vector3(...a);
  const end = new THREE.Vector3(...b);
  const direction = end.clone().sub(start);
  const geometry = new THREE.BoxGeometry(thickness, direction.length(), thickness);
  const turn = new THREE.Quaternion().setFromUnitVectors(up, direction.normalize());
  geometry.applyQuaternion(turn).translate(...start.lerp(end, .5).toArray());
  colored(target, geometry, shade);
}

function cylinder(target, a, b, startRadius, endRadius, shade, segments) {
  const start = new THREE.Vector3(...a);
  const end = new THREE.Vector3(...b);
  const direction = end.clone().sub(start);
  const geometry = new THREE.CylinderGeometry(endRadius, startRadius, direction.length(), segments);
  const turn = new THREE.Quaternion().setFromUnitVectors(up, direction.normalize());
  geometry.applyQuaternion(turn).translate(...start.lerp(end, .5).toArray());
  colored(target, geometry, shade);
}

function colored(target, geometry, hex, projectUVs = true) {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const color = new THREE.Color(hex);
  const values = new Uint8Array(flat.getAttribute('position').count * 3);
  const r = Math.round(color.r * 255);
  const g = Math.round(color.g * 255);
  const b = Math.round(color.b * 255);
  for (let vertex = 0; vertex < values.length; vertex += 3) {
    values[vertex] = r;
    values[vertex + 1] = g;
    values[vertex + 2] = b;
  }
  flat.setAttribute('color', new THREE.BufferAttribute(values, 3, true));
  if (projectUVs) projectSurfaceUVs(flat);
  target.push(flat);
}

function wrapAround(geometry, radius) {
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  const tilesAround = Math.max(1, Math.round(Math.PI * 2 * radius / surfaceTileM));
  for (let vertex = 0; vertex < uv.count; vertex++) {
    uv.setXY(vertex, uv.getX(vertex) * tilesAround, position.getY(vertex) / surfaceTileM);
  }
}

function projectSurfaceUVs(geometry) {
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  for (let first = 0; first < position.count; first += 3) {
    faceA.fromBufferAttribute(position, first);
    faceB.fromBufferAttribute(position, first + 1);
    faceC.fromBufferAttribute(position, first + 2);
    faceNormal.subVectors(faceC, faceB).cross(faceEdge.subVectors(faceA, faceB));
    const x = Math.abs(faceNormal.x);
    const y = Math.abs(faceNormal.y);
    const z = Math.abs(faceNormal.z);
    for (let vertex = first; vertex < first + 3; vertex++) {
      const px = position.getX(vertex) / surfaceTileM;
      const py = position.getY(vertex) / surfaceTileM;
      const pz = position.getZ(vertex) / surfaceTileM;
      if (y >= x && y >= z) uv.setXY(vertex, px, pz);
      else if (x >= z) uv.setXY(vertex, pz, py);
      else uv.setXY(vertex, px, py);
    }
  }
}

function fitAtlas(geometry, tile) {
  const uv = geometry.getAttribute('uv');
  const width = atlasTileWidth * atlasTiles;
  for (let vertex = 0; vertex < uv.count; vertex++) {
    const u = tile * atlasTileWidth + atlasInset + uv.getX(vertex) * (atlasTileWidth - atlasInset * 2);
    const v = atlasInset + uv.getY(vertex) * (atlasTileHeight - atlasInset * 2);
    uv.setXY(vertex, u / width, v / atlasTileHeight);
  }
}

function paintArrays() {
  const color = canvas2d(atlasTileWidth * atlasTiles, atlasTileHeight);
  const finish = canvas2d(atlasTileWidth * atlasTiles, atlasTileHeight);
  solarTile(color, finish, solarFront, {
    frame: '#8a6139', cells: ['#4b3b4f', '#56414a', '#3f3652', '#4f3d44'], leads: '#9a7f78',
    cellFinish: [90, 120], frameFinish: [140, 190],
  });
  solarTile(color, finish, solarBack, {
    frame: '#7a5232', cells: ['#9a6638', '#a06c3c', '#a97541', '#9c6a3b'], leads: '#c99862',
    cellFinish: [125, 190], frameFinish: [150, 170],
  });
  solarTile(color, finish, rollOutSolar, {
    frame: '#2f3c48', cells: ['#182b45', '#1f3350', '#243a58', '#1c3049'], leads: '#5f6e80',
    cellFinish: [65, 140], frameFinish: [140, 150],
  });
  radiatorTile(color, finish, radiator);
  return {
    color: arrayTexture(color.canvas, THREE.SRGBColorSpace),
    finish: arrayTexture(finish.canvas, THREE.NoColorSpace),
  };
}

function solarTile(paint, finish, tile, { frame, cells, leads, cellFinish, frameFinish }) {
  const left = tile * atlasTileWidth;
  const columns = 28;
  const rows = 12;
  const margin = 10;
  const cellWidth = (atlasTileWidth - margin * 2) / columns;
  const cellHeight = (atlasTileHeight - margin * 2) / rows;
  paint.fillStyle = frame;
  paint.fillRect(left, 0, atlasTileWidth, atlasTileHeight);
  finish.fillStyle = `rgb(0,${frameFinish[0]},${frameFinish[1]})`;
  finish.fillRect(left, 0, atlasTileWidth, atlasTileHeight);
  finish.fillStyle = `rgb(0,${cellFinish[0]},${cellFinish[1]})`;
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const x = left + margin + column * cellWidth;
      const y = margin + row * cellHeight;
      paint.fillStyle = cells[(row * 7 + column * 11 + (row >> 2) * 3) % cells.length];
      paint.fillRect(x + .7, y + .7, cellWidth - 1.4, cellHeight - 1.4);
      paint.fillStyle = leads;
      paint.fillRect(x + 2, y + cellHeight * .33, cellWidth - 4, .7);
      paint.fillRect(x + 2, y + cellHeight * .66, cellWidth - 4, .7);
      finish.fillRect(x + .7, y + .7, cellWidth - 1.4, cellHeight - 1.4);
    }
  }
  paint.fillStyle = leads;
  for (const column of [7, 14, 21]) paint.fillRect(left + margin + column * cellWidth - 1, margin, 2, atlasTileHeight - margin * 2);
  paint.fillRect(left + margin, margin + rows / 2 * cellHeight - 1, atlasTileWidth - margin * 2, 2);
}

function radiatorTile(paint, finish, tile) {
  const left = tile * atlasTileWidth;
  paint.fillStyle = '#b9bebf';
  paint.fillRect(left, 0, atlasTileWidth, atlasTileHeight);
  finish.fillStyle = 'rgb(0,205,25)';
  finish.fillRect(left, 0, atlasTileWidth, atlasTileHeight);
  const slats = 14;
  const slatWidth = (atlasTileWidth - 20) / slats;
  for (let slat = 0; slat < slats; slat++) {
    const x = left + 10 + slat * slatWidth;
    paint.fillStyle = slat % 2 ? '#e4e7e6' : '#d8dcdb';
    paint.fillRect(x + 1, 10, slatWidth - 2, atlasTileHeight - 20);
    paint.fillStyle = '#c6cbca';
    for (let rib = 1; rib < 6; rib++) paint.fillRect(x + rib * slatWidth / 6, 12, 1, atlasTileHeight - 24);
  }
  paint.fillStyle = '#9ea4a7';
  paint.fillRect(left + 10, atlasTileHeight / 2 - 2, atlasTileWidth - 20, 4);
}

function canvas2d(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d');
}

function arrayTexture(canvas, colorSpace) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.name = 'Solar cell and radiator panel atlas';
  texture.colorSpace = colorSpace;
  return texture;
}
