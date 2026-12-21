import { DirectionalLight, Group, HemisphereLight } from './vendor/three.module.min.js';
import { bodies } from './flight.js';
import { createStationFrame, stationModelKmPerMeter } from './docking.js';
import { createStationModel } from './station-model.js';

const maxVisualDistanceKm = 30;

export async function loadStation(renderer, scene, camera) {
  const { station: model, textures } = createStationModel(renderer);
  model.scale.setScalar(stationModelKmPerMeter);
  model.updateMatrix();
  model.matrixAutoUpdate = false;

  const station = new Group();
  station.add(model);
  const sunlight = new DirectionalLight(0xfff3e5, 2.1);
  sunlight.position.subVectors(bodies.sun.position, bodies.earth.position).normalize();
  const earthlight = new HemisphereLight(0xe5edff, 0x7db5e9, .68);
  const anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
  for (const texture of textures) {
    texture.anisotropy = anisotropy;
    renderer.initTexture(texture);
  }
  const staging = new Group();
  staging.add(station, sunlight, earthlight);
  await renderer.compileAsync(staging, camera);
  station.visible = false;
  scene.add(station, sunlight, earthlight);

  const alignFrame = createStationFrame();

  return function updateStation(observer, position) {
    station.visible = !!position && observer.distanceToSquared(position) < maxVisualDistanceKm ** 2;
    if (!station.visible) return;
    station.position.subVectors(position, observer);
    alignFrame(position, station.quaternion);
  };
}
