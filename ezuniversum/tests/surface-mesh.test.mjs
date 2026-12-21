import assert from 'node:assert/strict';
import test from 'node:test';
import { createSurfaceMesh, terrainSegments } from '../dist/surface-mesh.js';
import { Vector3, Vector4 } from '../dist/vendor/three.module.min.js';

const everywhere = Array.from({ length: 4 }, () => new Vector4(0, 0, 0, 1));

function tilesOf({ geometry }) {
  const tiles = geometry.getAttribute('surfaceTile');
  const seams = geometry.getAttribute('surfaceSeams');
  return Array.from({ length: geometry.instanceCount }, (_, tile) => ({
    x: tiles.getX(tile), y: tiles.getY(tile), size: tiles.getZ(tile), face: tiles.getW(tile),
    left: seams.getX(tile), right: seams.getY(tile),
  }));
}

test('flying forward and backward keeps nearby terrain on the same planet grid', () => {
  const mesh = createSurfaceMesh(.98, 1.02);
  const radiusKm = 1737.4;
  const x = .2623, y = .1173;
  function tileBeneath(travelKm) {
    const facing = new Vector3(x + travelKm / radiusKm, y, 1).normalize();
    mesh.update(facing, 2, radiusKm, everywhere);
    return tilesOf(mesh).find(tile => tile.face === 4 && tile.x <= x && tile.y <= y
      && tile.x + tile.size > x && tile.y + tile.size > y);
  }
  const initial = tileBeneath(0);
  assert.ok(initial && initial.size < .01);
  for (const travelKm of [.05, .1, -.05, -.1, 0]) {
    assert.deepEqual(tileBeneath(travelKm), initial);
  }
});

test('fine terrain follows the coarser edge across a cube face boundary', () => {
  const mesh = createSurfaceMesh(.98, 1.02);
  for (const z of [.998, 1.003]) {
    mesh.update(new Vector3(1, .17, z).normalize(), 2, 1737.4, everywhere);
    const tiles = tilesOf(mesh);
    const positiveX = tiles.filter(tile => tile.face === 0 && tile.x === -1);
    const positiveZ = tiles.filter(tile => tile.face === 4 && tile.x + tile.size === 1);
    let stitchedEdges = 0;
    for (const [fineSide, oppositeSide, seam] of [[positiveX, positiveZ, 'left'], [positiveZ, positiveX, 'right']]) {
      for (const tile of fineSide) {
        const midpoint = tile.y + tile.size / 2;
        const neighbor = oppositeSide.find(other => other.y <= midpoint && other.y + other.size > midpoint);
        assert.ok(neighbor);
        const expected = neighbor.size > tile.size ? neighbor.size / terrainSegments : 0;
        assert.equal(tile[seam], expected);
        if (expected) stitchedEdges++;
      }
    }
    assert.ok(stitchedEdges > 0);
  }
});

test('tiles outside the view are not drawn and the ground ahead stays', () => {
  const mesh = createSurfaceMesh(.999, 1.001);
  const radiusKm = 1737.4;
  const altitudeKm = 2;
  const facing = new Vector3(0, 0, 1);
  const eye = 1 + altitudeKm / radiusKm;
  const halfWidth = Math.tan(Math.PI / 8);
  const lookingUp = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => {
    const normal = new Vector3(-x, -y, halfWidth).normalize();
    return new Vector4(normal.x, normal.y, normal.z, -normal.z * eye);
  });
  const lookingDown = lookingUp.map(plane => new Vector4(plane.x, plane.y, -plane.z, plane.z * eye));
  mesh.update(facing, altitudeKm, radiusKm, everywhere);
  const all = tilesOf(mesh);
  mesh.update(facing, altitudeKm, radiusKm, lookingDown);
  const below = tilesOf(mesh);
  assert.ok(below.length < all.length / 2);
  assert.ok(below.some(tile => tile.face === 4 && tile.x <= 0 && tile.y <= 0 && tile.x + tile.size > 0 && tile.y + tile.size > 0));
  for (const tile of below) assert.ok(all.some(other => ['x', 'y', 'size', 'face', 'left', 'right'].every(key => other[key] === tile[key])));
  mesh.update(facing, altitudeKm, radiusKm, lookingUp);
  assert.ok(tilesOf(mesh).length < all.length / 20);
});
