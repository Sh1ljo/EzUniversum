import * as THREE from './vendor/three.module.min.js';

const SURFACE_TEXELS = 512;
const PANEL_REPEATS_PER_UNIT = .6;
const WHITE = new THREE.Color(1, 1, 1);
const CERAMIC = new THREE.Color(0xffffff);
const HEAT_TILE = new THREE.Color(0x4a4f57);
const VERMILION = new THREE.Color(0xe0532c);
const ENGINE_BLUE = new THREE.Color(0x6cdcff);
const PORT_LAMP = new THREE.Color(0xff3b2e);
const STARBOARD_LAMP = new THREE.Color(0x3dff8a);
const POD_OFFSET = new THREE.Vector3(1.6, .05, .4);
const FLAP_OFFSET = new THREE.Vector3(.99, .06, .745);
const ROLL_PORT_X = 1.24;
const ROLL_PORT_Z = .3;
const WING_CENTER_Y = .05;
const ROLL_PORT_HEIGHT = .075;
export const gearMounts = [new THREE.Vector3(0, -.03, -1), new THREE.Vector3(-.4, -.03, .5), new THREE.Vector3(.4, -.03, .5)];
const gearFootY = -.36;
const gearFootHeight = .025;
export const gearClearance = -gearMounts[0].y - gearFootY + gearFootHeight / 2;
export const shipModelKmPerUnit = .002;
const VANE_COUNT = 4;
const VANE_HINGE_RADIUS = .16;
const DRIVE_CENTER = new THREE.Vector3(0, .1, 1.12);
const NOZZLE_EXIT = new THREE.Vector3(0, 0, .72);

export function createShip(renderer) {
  const surface = paintSurface(SURFACE_TEXELS);
  const decalMap = paintDecals();
  const haloMap = paintHalo();
  const plumeMap = paintPlume();
  const environment = createEnvironment(renderer);
  const anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
  for (const map of [surface.albedo, surface.normal, surface.finish, surface.seams, decalMap]) {
    map.anisotropy = anisotropy;
  }

  const shellMaterial = new THREE.MeshStandardMaterial({
    map: surface.albedo, normalMap: surface.normal, normalScale: new THREE.Vector2(.7, .7),
    roughnessMap: surface.finish, metalnessMap: surface.finish, roughness: 1, metalness: .3,
    envMap: environment, envMapIntensity: .75, vertexColors: true,
  });
  const frameMaterial = new THREE.MeshStandardMaterial({
    color: 0x3a414a, map: surface.albedo, normalMap: surface.normal, normalScale: new THREE.Vector2(.7, .7),
    roughnessMap: surface.finish, metalnessMap: surface.finish, roughness: .8, metalness: 1,
    envMap: environment, envMapIntensity: 1,
  });
  const vaneMaterial = frameMaterial.clone();
  vaneMaterial.side = THREE.DoubleSide;
  vaneMaterial.emissive.copy(ENGINE_BLUE);
  vaneMaterial.emissiveMap = surface.seams;
  vaneMaterial.emissiveIntensity = 0;
  const glassMaterial = new THREE.MeshStandardMaterial({
    color: 0x0d1c27, roughness: .06, metalness: .9, emissive: 0x06202e,
    envMap: environment, envMapIntensity: 1.7,
  });
  const decalMaterial = new THREE.MeshStandardMaterial({
    map: decalMap, alphaTest: .45, roughness: .6, metalness: .1, envMap: environment, envMapIntensity: .6,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const lampMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
  const engineMaterial = new THREE.MeshBasicMaterial({ color: ENGINE_BLUE });
  const plumeMaterial = new THREE.MeshBasicMaterial({
    map: plumeMap, color: ENGINE_BLUE, transparent: true, opacity: .3,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });

  const shell = [];
  const frame = [];
  const glass = [];
  const lamps = [];
  const decals = [];
  buildHull(shell, frame, glass, lamps);
  frame.push(new THREE.CylinderGeometry(.28, .26, .12, 24).translate(0, -.047, 0));
  frame.push(new THREE.TorusGeometry(.26, .016, 8, 24).rotateX(Math.PI / 2).translate(0, -.104, 0));
  buildWings(shell, frame, lamps, decals);
  buildTail(shell, frame, lamps, decals);
  buildDrive(frame, lamps);

  const model = new THREE.Group();
  model.add(
    new THREE.Mesh(merge(shell, true), shellMaterial),
    new THREE.Mesh(merge(frame), frameMaterial),
    new THREE.Mesh(merge(glass), glassMaterial),
    new THREE.Mesh(merge(lamps, true), lampMaterial),
    new THREE.Mesh(merge(decals, false, false), decalMaterial),
  );

  const pod = buildPod();
  const podFrame = instanced(merge(pod.frame), frameMaterial, 2);
  const podShell = instanced(merge(pod.shell, true), shellMaterial, 2);
  const podEngine = instanced(merge(pod.engine), engineMaterial, 2);
  const plumes = instanced(merge([plumeGeometry()], false, false), plumeMaterial, 2);
  const jetMaterial = plumeMaterial.clone();
  const maneuverJets = instanced(plumes.geometry, jetMaterial, 2);
  const flaps = instanced(merge([flapGeometry()], true), shellMaterial, 2);
  const vanes = instanced(merge([vaneGeometry()]), vaneMaterial, VANE_COUNT);
  const gear = instanced(merge(gearLeg()), frameMaterial, gearMounts.length);
  model.add(podFrame, podShell, podEngine, plumes, maneuverJets, flaps, vanes, gear);

  const exhausts = [0, 1].map(() => glowSprite(haloMap, 0x4ab7ff, .6));
  const core = glowSprite(haloMap, 0x7fd8ff, .5);
  core.position.set(DRIVE_CENTER.x, DRIVE_CENTER.y, DRIVE_CENTER.z + .08);
  const beacon = glowSprite(haloMap, 0xff6a3d, 0);
  beacon.position.set(0, .335, .3);
  beacon.scale.setScalar(.22);
  model.add(...exhausts, core, beacon);

  const vaneTurns = Array.from({ length: VANE_COUNT }, (_, index) =>
    new THREE.Matrix4().makeRotationZ(Math.PI / 4 + index * Math.PI * 2 / VANE_COUNT)
      .setPosition(DRIVE_CENTER));
  const steeredParts = [podFrame, podShell, podEngine, plumes, flaps];
  const podMatrix = new THREE.Matrix4();
  const partMatrix = new THREE.Matrix4();
  const hingeMatrix = new THREE.Matrix4();
  const nozzleExit = new THREE.Vector3();
  let gearExtension = -1;

  function placeGear(extension) {
    gear.visible = extension > .01;
    if (Math.abs(extension - gearExtension) < 1e-4) return;
    gearExtension = extension;
    const fold = -(1 - extension) * Math.PI / 2;
    for (let index = 0; index < gearMounts.length; index++) {
      gear.setMatrixAt(index, partMatrix.makeRotationX(fold).setPosition(gearMounts[index]));
    }
    gear.instanceMatrix.needsUpdate = true;
  }
  placeGear(1);

  function fireManeuverJets(roll, lift) {
    const power = Math.max(Math.abs(roll), lift);
    maneuverJets.visible = power > .015;
    if (!maneuverJets.visible) return;
    jetMaterial.opacity = .85 * power;
    for (let side = 0; side < 2; side++) {
      const wing = side ? 1 : -1;
      const exhaustY = lift > 0 ? -1 : -wing * Math.sign(roll);
      hingeMatrix.makeRotationX(-exhaustY * Math.PI / 2)
        .setPosition(wing * ROLL_PORT_X, WING_CENTER_Y + exhaustY * ROLL_PORT_HEIGHT, ROLL_PORT_Z);
      partMatrix.makeScale(.65, .65, .95 * power).premultiply(hingeMatrix);
      maneuverJets.setMatrixAt(side, partMatrix);
    }
    maneuverJets.instanceMatrix.needsUpdate = true;
  }

  return {
    model,
    textures: [surface.albedo, surface.normal, surface.finish, surface.seams, decalMap, haloMap, plumeMap],
    update({ bank, pitch, drive, strafe, roll = 0, liftThrust = 0, swingYaw = 0, warp = 0, landed = 0, docking = false, dockGear = 0 }, seconds) {
      const flying = docking ? 0 : 1 - landed;
      const thrust = Math.max(0, drive);
      const reverse = Math.max(0, -drive);
      model.rotation.set(pitch * flying, (swingYaw - bank * .19) * flying, -bank * .42 * flying, 'YXZ');
      model.position.set(strafe * .13 * flying, (Math.sin(seconds * 1.3) * .012 + pitch * .14) * flying, -drive * .22 * flying);

      const plumeLength = .2 + thrust * .95 + warp * .7;
      const plumeWidth = .85 + thrust * .3;
      for (let side = 0; side < 2; side++) {
        const sign = side ? 1 : -1;
        const tilt = landed * .55 + (pitch * 1.3 + sign * bank * .22 - reverse * .25) * flying;
        podMatrix.makeRotationX(tilt).setPosition(sign * POD_OFFSET.x, POD_OFFSET.y, POD_OFFSET.z);
        podFrame.setMatrixAt(side, podMatrix);
        podShell.setMatrixAt(side, podMatrix);
        podEngine.setMatrixAt(side, podMatrix);
        partMatrix.makeScale(plumeWidth, plumeWidth, plumeLength).setPosition(0, 0, .6).premultiply(podMatrix);
        plumes.setMatrixAt(side, partMatrix);
        nozzleExit.copy(NOZZLE_EXIT).applyMatrix4(podMatrix);
        exhausts[side].position.copy(nozzleExit);
        const glowSize = .5 + thrust * .55 + warp * .3 + .022 * Math.sin(seconds * 13 + sign);
        exhausts[side].scale.set(glowSize, glowSize, 1);
        flaps.setMatrixAt(side, partMatrix.makeRotationX((-pitch * 1.6 + sign * bank * .5) * flying)
          .setPosition(sign * FLAP_OFFSET.x, FLAP_OFFSET.y, FLAP_OFFSET.z));
      }
      for (const mesh of steeredParts) mesh.instanceMatrix.needsUpdate = true;
      for (const glow of exhausts) glow.material.opacity = .5 + thrust * .4;
      plumeMaterial.opacity = .12 + thrust * .5 + warp * .3;
      fireManeuverJets(roll * flying, liftThrust);
      engineMaterial.color.copy(ENGINE_BLUE).multiplyScalar(.6 + thrust * .5 + warp * .4);

      const spread = .3 - thrust * .22 - warp * 1.05;
      hingeMatrix.makeRotationX(spread).setPosition(0, VANE_HINGE_RADIUS, 0);
      for (let index = 0; index < VANE_COUNT; index++) {
        vanes.setMatrixAt(index, partMatrix.multiplyMatrices(vaneTurns[index], hingeMatrix));
      }
      vanes.instanceMatrix.needsUpdate = true;
      vaneMaterial.emissiveIntensity = thrust * .35 + warp * 2.4;
      const coreSize = .42 + thrust * .2 + warp * .9;
      core.scale.set(coreSize, coreSize, 1);
      core.material.opacity = .35 + thrust * .2 + warp * .5;

      placeGear(Math.max(dockGear, THREE.MathUtils.smoothstep(landed, .15, 1)));
      beacon.material.opacity = seconds % 1.6 < .09 ? .95 : 0;
    },
  };
}

function buildHull(shell, frame, glass, lamps) {
  const topTint = CERAMIC;
  const profile = [
    [-1, 0, HEAT_TILE], [-.82, -.32, HEAT_TILE], [-.5, -.55, HEAT_TILE], [-.18, -.62, HEAT_TILE],
    [.18, -.62, HEAT_TILE], [.5, -.55, HEAT_TILE], [.82, -.32, HEAT_TILE], [1, 0, HEAT_TILE],
    [1, 0, topTint], [.86, .3, topTint], [.62, .62, topTint], [.32, .88, topTint], [0, .96, topTint],
    [-.32, .88, topTint], [-.62, .62, topTint], [-.86, .3, topTint], [-1, 0, topTint],
  ];
  shell.push(...loft([
    [-1.86, .03, .02, .03], [-1.6, .16, .07, .04], [-1.2, .32, .13, .05], [-.6, .5, .19, .07],
    [.1, .62, .22, .08], [.7, .64, .2, .07], [1, .56, .17, .06], [1.12, .5, .14, .06],
  ], profile));

  const dome = [[-1, 0], [-.92, .4], [-.7, .74], [-.38, .95], [0, 1], [.38, .95], [.7, .74], [.92, .4], [1, 0], [.6, -.4], [-.6, -.4]]
    .map(([x, y]) => [x, y, WHITE]).reverse();
  glass.push(...loft([
    [-.98, .04, .02, .25], [-.74, .16, .09, .31], [-.32, .21, .145, .355], [.04, .17, .1, .33], [.2, .06, .03, .29],
  ], dome));
  const hoop = new THREE.TorusGeometry(.18, .014, 6, 20, Math.PI);
  hoop.scale(1, .6, 1);
  frame.push(place(hoop, pose(0, .33, .02)));

  const spine = [[-1, -1], [1, -1], [.7, 1], [-.7, 1]].map(([x, y]) => [x, y, WHITE]);
  frame.push(...loft([[.1, .03, .02, .26], [.3, .08, .05, .27], [.95, .09, .05, .25], [1.06, .05, .03, .24]], spine));
  frame.push(place(new THREE.CylinderGeometry(.006, .009, .16, 6), pose(0, .39, .72)));
  lamps.push(tint(place(new THREE.IcosahedronGeometry(.014, 1), pose(0, .47, .72)), ENGINE_BLUE));
  lamps.push(tint(place(new THREE.IcosahedronGeometry(.02, 1), pose(0, .325, .3)), PORT_LAMP));

  for (const sign of [-1, 1]) {
    frame.push(place(new THREE.BoxGeometry(.08, .07, .34), pose(sign * .5, .02, -.1, 0, sign * .06, sign * .2)));
    frame.push(place(new THREE.BoxGeometry(.05, .05, .07), pose(sign * .3, .05, -1.15)));
    frame.push(place(new THREE.BoxGeometry(.06, .05, .08), pose(sign * .58, .06, .98)));
    frame.push(place(new THREE.BoxGeometry(.13, .03, .2), pose(sign * .3, .225, .82, 0, 0, sign * -.25)));
  }
  frame.push(place(new THREE.SphereGeometry(.06, 12, 8), pose(0, -.04, -1.25, 0, 0, 0, 1, .6, 1.4)));
  lamps.push(tint(place(new THREE.CircleGeometry(.025, 12), pose(0, -.079, -1.25, Math.PI / 2)), ENGINE_BLUE));
}

function buildWings(shell, frame, lamps, decals) {
  for (const sign of [-1, 1]) {
    const outline = new THREE.Shape();
    outline.moveTo(sign * .45, -.5);
    outline.lineTo(sign * 1.36, .22);
    outline.lineTo(sign * 1.4, .74);
    outline.lineTo(sign * .55, .74);
    outline.closePath();
    const wing = new THREE.ExtrudeGeometry(outline, {
      depth: .035, bevelEnabled: true, bevelSize: .02, bevelThickness: .015, bevelSegments: 2,
    });
    shell.push(place(wing, pose(0, .065, 0, Math.PI / 2)));
    for (const direction of [-1, 1]) {
      const nozzle = new THREE.LatheGeometry([
        new THREE.Vector2(.055, 0), new THREE.Vector2(.087, .035),
        new THREE.Vector2(.084, ROLL_PORT_HEIGHT), new THREE.Vector2(.065, ROLL_PORT_HEIGHT),
        new THREE.Vector2(.048, .03),
      ], 12);
      frame.push(place(nozzle, pose(sign * ROLL_PORT_X, WING_CENTER_Y, ROLL_PORT_Z, direction < 0 ? Math.PI : 0)));
    }
    shell.push(tint(place(new THREE.CylinderGeometry(.065, .065, .1, 16), pose(sign * 1.39, .05, .4, 0, 0, Math.PI / 2)), VERMILION));
    frame.push(place(new THREE.BoxGeometry(.04, .03, .6), pose(sign * 1.37, .06, .45, 0, sign * .04, 0)));
    lamps.push(tint(place(new THREE.IcosahedronGeometry(.022, 1), pose(sign * 1.36, .06, .2)), sign > 0 ? STARBOARD_LAMP : PORT_LAMP));
    decals.push(decal('chevrons', .26, .26, pose(sign * 1.07, .083, .46, -Math.PI / 2)));
    decals.push(decal('emblem', .2, .2, pose(sign * .82, .083, .2, -Math.PI / 2)));
  }
}

function buildTail(shell, frame, lamps, decals) {
  const outline = new THREE.Shape();
  outline.moveTo(.5, 0);
  outline.lineTo(.86, .42);
  outline.lineTo(1.0, .44);
  outline.lineTo(1.05, 0);
  outline.closePath();
  const thickness = .035;
  for (const sign of [-1, 1]) {
    const fin = new THREE.ExtrudeGeometry(outline, {
      depth: thickness, bevelEnabled: true, bevelSize: .01, bevelThickness: .008, bevelSegments: 1,
    });
    fin.translate(0, 0, -thickness / 2);
    fin.rotateY(-Math.PI / 2);
    const mount = pose(sign * .07, .27, 0, 0, 0, -sign * .5);
    shell.push(place(fin, mount));
    shell.push(tint(place(new THREE.BoxGeometry(.05, .03, .15), mount.clone().multiply(pose(0, .44, .93))), VERMILION));
    lamps.push(place(new THREE.IcosahedronGeometry(.016, 1), mount.clone().multiply(pose(0, .465, 1.0))));
    const face = sign * (thickness / 2 + .012);
    decals.push(decal('callsign', .3, .075, mount.clone().multiply(pose(face, .2, .87, 0, sign * Math.PI / 2))));
    decals.push(decal('name', .26, .065, mount.clone().multiply(pose(face, .1, .86, 0, sign * Math.PI / 2))));
  }
}

function buildDrive(frame, lamps) {
  const collar = new THREE.LatheGeometry([
    [.15, -.24], [.21, -.15], [.22, .02], [.195, .03], [.17, 0], [.135, 0],
  ].map(([radius, along]) => new THREE.Vector2(radius, along)), 24);
  frame.push(place(collar, pose(DRIVE_CENTER.x, DRIVE_CENTER.y, DRIVE_CENTER.z, Math.PI / 2)));
  frame.push(place(new THREE.TorusGeometry(.075, .016, 6, 20), pose(DRIVE_CENTER.x, DRIVE_CENTER.y, DRIVE_CENTER.z + .015)));
  lamps.push(tint(place(new THREE.CircleGeometry(.136, 24), pose(DRIVE_CENTER.x, DRIVE_CENTER.y, DRIVE_CENTER.z + .005)), new THREE.Color(0xdff7ff)));
}

function buildPod() {
  const frame = [];
  const shell = [];
  const engine = [];
  const body = new THREE.LatheGeometry([
    [.06, -.5], [.11, -.62], [.155, -.6], [.172, -.52], [.176, -.3], [.176, .3], [.166, .43], [.14, .5],
  ].map(([radius, along]) => new THREE.Vector2(radius, along)), 20);
  frame.push(place(body, pose(0, 0, 0, Math.PI / 2)));
  const nozzle = new THREE.LatheGeometry([
    [.13, .46], [.15, .5], [.168, .7], [.156, .72], [.128, .62], [.12, .5],
  ].map(([radius, along]) => new THREE.Vector2(radius, along)), 20);
  frame.push(place(nozzle, pose(0, 0, 0, Math.PI / 2)));
  frame.push(place(new THREE.CylinderGeometry(.05, .05, .42, 14), pose(0, 0, 0, 0, 0, Math.PI / 2)));
  frame.push(place(new THREE.ConeGeometry(.055, .1, 12), pose(0, 0, -.54, -Math.PI / 2)));
  frame.push(place(new THREE.CircleGeometry(.075, 16), pose(0, 0, -.5, 0, Math.PI)));
  for (let fin = 0; fin < 4; fin++) {
    const angle = Math.PI / 4 + fin * Math.PI / 2;
    frame.push(place(new THREE.BoxGeometry(.012, .06, .3), pose(Math.cos(angle) * .19, Math.sin(angle) * .19, .22, 0, 0, angle - Math.PI / 2)));
  }
  const band = new THREE.LatheGeometry([
    [.175, -.29], [.184, -.27], [.184, -.07], [.175, -.05],
  ].map(([radius, along]) => new THREE.Vector2(radius, along)), 20);
  shell.push(place(band, pose(0, 0, 0, Math.PI / 2)));
  const stripe = new THREE.LatheGeometry([
    [.175, -.02], [.18, -.01], [.18, .03], [.175, .04],
  ].map(([radius, along]) => new THREE.Vector2(radius, along)), 20);
  shell.push(tint(place(stripe, pose(0, 0, 0, Math.PI / 2)), VERMILION));
  engine.push(place(new THREE.CircleGeometry(.122, 20), pose(0, 0, .56)));
  engine.push(place(new THREE.TorusGeometry(.13, .007, 4, 20), pose(0, 0, .64)));
  return { frame, shell, engine };
}

function plumeGeometry() {
  const cone = new THREE.CylinderGeometry(.025, .115, 1, 16, 1, true);
  cone.translate(0, .5, 0);
  cone.rotateX(Math.PI / 2);
  return cone;
}

function flapGeometry() {
  const flap = new THREE.BoxGeometry(.62, .026, .15);
  flap.translate(0, 0, .075);
  return flap;
}

function vaneGeometry() {
  const arc = Math.PI * .42;
  const vane = new THREE.CylinderGeometry(VANE_HINGE_RADIUS, VANE_HINGE_RADIUS, .34, 8, 1, true, -arc / 2, arc);
  vane.translate(0, .17, 0);
  vane.rotateX(Math.PI / 2);
  vane.rotateZ(Math.PI);
  vane.translate(0, -VANE_HINGE_RADIUS, 0);
  return vane;
}

function gearLeg() {
  return [
    place(new THREE.CylinderGeometry(.035, .035, .09, 10), pose(0, 0, 0, 0, 0, Math.PI / 2)),
    place(new THREE.CylinderGeometry(.03, .03, .17, 10), pose(0, -.085, 0)),
    place(new THREE.CylinderGeometry(.018, .018, .2, 8), pose(0, -.25, 0)),
    place(new THREE.BoxGeometry(.012, .12, .05), pose(0, -.13, .045, -.25)),
    place(new THREE.CylinderGeometry(.075, .085, gearFootHeight, 16), pose(0, gearFootY, 0)),
  ];
}

function loft(sections, profile) {
  const ring = profile.length;
  const position = [];
  const color = [];
  for (const [z, halfWidth, halfHeight, centerY] of sections) {
    for (const [x, y, shade] of profile) {
      position.push(x * halfWidth, centerY + y * halfHeight, z);
      color.push(shade.r, shade.g, shade.b);
    }
  }
  const index = [];
  for (let start = 0; start < (sections.length - 1) * ring; start += ring) {
    for (let side = 0; side < ring; side++) {
      const current = start + side;
      const next = start + (side + 1) % ring;
      index.push(current, next, next + ring, current, next + ring, current + ring);
    }
  }
  const sides = new THREE.BufferGeometry();
  sides.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  sides.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  sides.setIndex(index);
  sides.computeVertexNormals();
  return [sides, cap(sections[0], profile, -1), cap(sections[sections.length - 1], profile, 1)];
}

function cap([z, halfWidth, halfHeight, centerY], profile, facing) {
  const position = [];
  const color = [];
  const normal = [];
  for (const [x, y, shade] of profile) {
    position.push(x * halfWidth, centerY + y * halfHeight, z);
    color.push(shade.r, shade.g, shade.b);
    normal.push(0, 0, facing);
  }
  const index = [];
  for (let i = 1; i < profile.length - 1; i++) {
    if (facing < 0) index.push(0, i + 1, i);
    else index.push(0, i, i + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setIndex(index);
  return geometry;
}

const decalCells = {
  callsign: [0, .5, .5, .5],
  name: [0, 0, .5, .5],
  emblem: [.5, 0, .25, 1],
  chevrons: [.75, 0, .25, 1],
};

function decal(cell, width, height, matrix) {
  const [u, v, spanU, spanV] = decalCells[cell];
  const plane = new THREE.PlaneGeometry(width, height);
  const uv = plane.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u + uv.getX(i) * spanU, v + uv.getY(i) * spanV);
  return place(plane, matrix);
}

function pose(x, y, z, turnX = 0, turnY = 0, turnZ = 0, scaleX = 1, scaleY = 1, scaleZ = 1) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(turnX, turnY, turnZ)),
    new THREE.Vector3(scaleX, scaleY, scaleZ),
  );
}

function place(geometry, matrix) {
  return geometry.applyMatrix4(matrix);
}

function tint(geometry, shade) {
  geometry.userData.tint = shade;
  return geometry;
}

function merge(pieces, withColor = false, projectPanels = true) {
  const flat = pieces.map((piece) => {
    const shade = piece.userData.tint;
    const geometry = piece.index ? piece.toNonIndexed() : piece;
    geometry.userData.tint = shade;
    return geometry;
  });
  const count = flat.reduce((total, geometry) => total + geometry.getAttribute('position').count, 0);
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const color = withColor ? new Float32Array(count * 3) : null;
  let offset = 0;
  for (const geometry of flat) {
    const vertices = geometry.getAttribute('position').count;
    position.set(geometry.getAttribute('position').array, offset * 3);
    normal.set(geometry.getAttribute('normal').array, offset * 3);
    if (!projectPanels) uv.set(geometry.getAttribute('uv').array, offset * 2);
    if (withColor) {
      const ownColor = geometry.getAttribute('color');
      const shade = geometry.userData.tint ?? WHITE;
      for (let i = 0; i < vertices; i++) {
        if (ownColor) color.set([ownColor.getX(i), ownColor.getY(i), ownColor.getZ(i)], (offset + i) * 3);
        else color.set([shade.r, shade.g, shade.b], (offset + i) * 3);
      }
    }
    offset += vertices;
  }
  if (projectPanels) projectPanelUVs(position, uv);
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(position, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (withColor) merged.setAttribute('color', new THREE.BufferAttribute(color, 3));
  merged.computeBoundingSphere();
  return merged;
}

function projectPanelUVs(position, uv) {
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const edge = new THREE.Vector3();
  const faceNormal = new THREE.Vector3();
  for (let first = 0; first < position.length / 3; first += 3) {
    a.fromArray(position, first * 3);
    b.fromArray(position, first * 3 + 3);
    c.fromArray(position, first * 3 + 6);
    faceNormal.subVectors(c, b).cross(edge.subVectors(b, a));
    const x = Math.abs(faceNormal.x);
    const y = Math.abs(faceNormal.y);
    const z = Math.abs(faceNormal.z);
    for (let corner = 0; corner < 3; corner++) {
      const vertex = first + corner;
      const px = position[vertex * 3] * PANEL_REPEATS_PER_UNIT;
      const py = position[vertex * 3 + 1] * PANEL_REPEATS_PER_UNIT;
      const pz = position[vertex * 3 + 2] * PANEL_REPEATS_PER_UNIT;
      if (y >= x && y >= z) uv.set([px, pz], vertex * 2);
      else if (x >= z) uv.set([pz, py], vertex * 2);
      else uv.set([px, py], vertex * 2);
    }
  }
}

function instanced(geometry, material, count) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  return mesh;
}

function glowSprite(map, color, opacity) {
  return new THREE.Sprite(new THREE.SpriteMaterial({
    map, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
}

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function layoutPanels(size, random) {
  const panels = [];
  const grid = 16;
  function split(x, y, width, height) {
    const small = width <= 96 && height <= 96;
    const settled = width <= 192 && height <= 192 && random() < .35;
    if (small || settled) {
      panels.push({ x, y, width, height, shade: random(), detail: random(), level: random() });
      return;
    }
    const across = width === height ? random() < .5 : width > height;
    const length = across ? width : height;
    const cut = Math.round((length * (.3 + random() * .4)) / grid) * grid;
    if (across) {
      split(x, y, cut, height);
      split(x + cut, y, width - cut, height);
    } else {
      split(x, y, width, cut);
      split(x, y + cut, width, height - cut);
    }
  }
  split(0, 0, size, size);
  return panels;
}

export function paintSurface(size) {
  const random = seededRandom(1977);
  const panels = layoutPanels(size, random);
  const albedo = canvas2d(size, size);
  const height = canvas2d(size, size);
  const finish = canvas2d(size, size);
  const seams = canvas2d(size, size);

  albedo.fillStyle = '#e9ebe8';
  albedo.fillRect(0, 0, size, size);
  height.fillStyle = 'rgb(128,128,128)';
  height.fillRect(0, 0, size, size);
  seams.fillStyle = '#000';
  seams.fillRect(0, 0, size, size);

  for (const panel of panels) {
    const { x, y, width, height: tall, shade, detail, level } = panel;
    const tone = shade < .08 ? 196 + shade * 100 : 228 + shade * 8;
    albedo.fillStyle = `rgb(${tone},${tone + 1},${tone - 2})`;
    albedo.fillRect(x + 1, y + 1, width - 2, tall - 2);
    const lift = Math.round(120 + level * 18);
    height.fillStyle = `rgb(${lift},${lift},${lift})`;
    height.fillRect(x + 2, y + 2, width - 4, tall - 4);
    const rough = Math.round(130 + shade * 70);
    const metal = Math.round(110 + level * 70);
    finish.fillStyle = `rgb(0,${rough},${metal})`;
    finish.fillRect(x, y, width, tall);

    for (const layer of [albedo, height, seams]) {
      layer.lineWidth = layer === height ? 3 : 1.5;
      layer.strokeStyle = layer === albedo ? 'rgba(84,90,96,.7)' : layer === height ? 'rgb(36,36,36)' : '#fff';
      layer.strokeRect(x + .5, y + .5, width - 1, tall - 1);
    }
    finish.fillStyle = 'rgb(0,235,40)';
    finish.fillRect(x, y, width, 2);
    finish.fillRect(x, y, 2, tall);

    if (detail < .38) {
      for (let along = x + 8; along < x + width - 4; along += 10) {
        for (const edge of [y + 6, y + tall - 6]) {
          dot(height, along, edge, 1.4, 'rgb(190,190,190)');
          dot(albedo, along, edge, 1, 'rgba(90,96,100,.55)');
        }
      }
    } else if (detail < .52 && width >= 48 && tall >= 48) {
      for (let slot = y + 12; slot < y + tall - 10; slot += 8) {
        for (const layer of [albedo, height, seams]) {
          layer.fillStyle = layer === albedo ? '#4c5258' : layer === height ? 'rgb(52,52,52)' : '#fff';
          layer.fillRect(x + 10, slot, width - 20, 3);
        }
      }
    } else if (detail < .6 && width >= 64) {
      albedo.fillStyle = 'rgba(48,54,60,.6)';
      albedo.font = '600 9px monospace';
      albedo.fillText(['NO STEP', 'A-12', 'SVC 4', 'RCS', 'LOCK', 'H2O'][Math.floor(level * 6)], x + 8, y + 16);
    }
  }

  for (let smudge = 0; smudge < 260; smudge++) {
    const cx = random() * size;
    const cy = random() * size;
    const radius = 12 + random() * 60;
    for (const dx of [-size, 0, size]) {
      for (const dy of [-size, 0, size]) {
        if (cx + dx + radius < 0 || cx + dx - radius > size || cy + dy + radius < 0 || cy + dy - radius > size) continue;
        const grime = albedo.createRadialGradient(cx + dx, cy + dy, 0, cx + dx, cy + dy, radius);
        grime.addColorStop(0, 'rgba(58,52,46,.05)');
        grime.addColorStop(1, 'rgba(58,52,46,0)');
        albedo.fillStyle = grime;
        albedo.fillRect(cx + dx - radius, cy + dy - radius, radius * 2, radius * 2);
      }
    }
  }

  return {
    albedo: texture(albedo.canvas, THREE.SRGBColorSpace, true),
    normal: texture(normalFromHeight(height, size), THREE.NoColorSpace, true),
    finish: texture(finish.canvas, THREE.NoColorSpace, true),
    seams: texture(seams.canvas, THREE.SRGBColorSpace, true),
  };
}

function normalFromHeight(height, size) {
  const source = height.getImageData(0, 0, size, size).data;
  const target = canvas2d(size, size);
  const image = target.createImageData(size, size);
  const strength = 1 / 42;
  const sample = (x, y) => source[(((y + size) % size) * size + ((x + size) % size)) * 4];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const slopeX = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const slopeY = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const length = Math.hypot(slopeX, slopeY, 1);
      const pixel = (y * size + x) * 4;
      image.data[pixel] = (-slopeX / length * .5 + .5) * 255;
      image.data[pixel + 1] = (slopeY / length * .5 + .5) * 255;
      image.data[pixel + 2] = (1 / length * .5 + .5) * 255;
      image.data[pixel + 3] = 255;
    }
  }
  target.putImageData(image, 0, 0);
  return target.canvas;
}

function paintDecals() {
  const paint = canvas2d(1024, 256);
  const ink = '#1f252b';
  const red = '#e24d24';
  paint.textBaseline = 'middle';
  paint.fillStyle = red;
  paint.fillRect(18, 30, 14, 68);
  paint.fillStyle = ink;
  paint.font = '800 92px system-ui, sans-serif';
  paint.fillText('EZ-01', 48, 68);
  paint.font = '700 50px system-ui, sans-serif';
  paint.fillText('PATHFINDER', 20, 196);
  paint.fillRect(20, 232, 300, 6);

  paint.lineWidth = 12;
  paint.strokeStyle = ink;
  paint.beginPath();
  paint.arc(640, 128, 104, 0, Math.PI * 2);
  paint.stroke();
  dot(paint, 640, 128, 78, red);
  paint.lineWidth = 10;
  paint.strokeStyle = '#f4f2ee';
  paint.beginPath();
  paint.arc(640, 128, 52, Math.PI * .85, Math.PI * 2.05);
  paint.stroke();
  dot(paint, 690, 112, 11, '#f4f2ee');

  paint.fillStyle = red;
  for (let chevron = 0; chevron < 3; chevron++) {
    const top = 22 + chevron * 72;
    paint.beginPath();
    paint.moveTo(896, top);
    paint.lineTo(1010, top + 64);
    paint.lineTo(1010, top + 100);
    paint.lineTo(896, top + 36);
    paint.lineTo(782, top + 100);
    paint.lineTo(782, top + 64);
    paint.closePath();
    paint.fill();
  }
  return texture(paint.canvas, THREE.SRGBColorSpace, false);
}

function paintHalo() {
  const paint = canvas2d(64, 64);
  const gradient = paint.createRadialGradient(32, 32, 1, 32, 32, 32);
  gradient.addColorStop(0, '#fff');
  gradient.addColorStop(.24, '#fff8');
  gradient.addColorStop(.55, '#fff3');
  gradient.addColorStop(1, '#fff0');
  paint.fillStyle = gradient;
  paint.fillRect(0, 0, 64, 64);
  return texture(paint.canvas, THREE.SRGBColorSpace, false);
}

function paintPlume() {
  const paint = canvas2d(4, 128);
  const gradient = paint.createLinearGradient(0, 128, 0, 0);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(.15, 'rgba(255,255,255,.65)');
  gradient.addColorStop(.5, 'rgba(255,255,255,.18)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  paint.fillStyle = gradient;
  paint.fillRect(0, 0, 4, 128);
  return texture(paint.canvas, THREE.SRGBColorSpace, false);
}

export function createEnvironment(renderer) {
  const width = 256;
  const height = 128;
  const paint = canvas2d(width, height);
  const sky = paint.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, '#05070d');
  sky.addColorStop(.46, '#121a2a');
  sky.addColorStop(.54, '#1b2a44');
  sky.addColorStop(1, '#0d1f3a');
  paint.fillStyle = sky;
  paint.fillRect(0, 0, width, height);
  paint.fillStyle = 'rgba(190,215,255,.2)';
  paint.fillRect(0, 49, width, 3);
  glowSpot(paint, 228, 33, 30, 'rgba(255,240,215,1)');
  glowSpot(paint, 109, 58, 46, 'rgba(90,170,255,.55)');
  glowSpot(paint, 30, 112, 70, 'rgba(60,120,200,.35)');
  const equirect = texture(paint.canvas, THREE.SRGBColorSpace, false);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  const generator = new THREE.PMREMGenerator(renderer);
  const target = generator.fromEquirectangular(equirect);
  generator.dispose();
  equirect.dispose();
  return target.texture;
}

function glowSpot(paint, x, y, radius, color) {
  const gradient = paint.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
  paint.fillStyle = gradient;
  paint.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function dot(paint, x, y, radius, color) {
  paint.fillStyle = color;
  paint.beginPath();
  paint.arc(x, y, radius, 0, Math.PI * 2);
  paint.fill();
}

function canvas2d(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d', { willReadFrequently: false });
}

function texture(canvas, colorSpace, repeat) {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = colorSpace;
  if (repeat) map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}
