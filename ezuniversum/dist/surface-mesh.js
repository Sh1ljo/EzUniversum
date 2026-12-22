import * as THREE from './vendor/three.module.min.js';

export const terrainSegments = 16;
const tileLimit = 3072;
const cullingTolerance = 1e-6;
export const morphStart = 2.4;
export const morphEnd = 2.7;
const nearestFirst = [0, 1, 2, 3];
const axes = [
  [2, 1, 0, -1, 1, 1], [2, 1, 0, 1, 1, -1],
  [0, 2, 1, 1, -1, 1], [0, 2, 1, 1, 1, -1],
  [0, 1, 2, 1, 1, 1], [0, 1, 2, -1, 1, -1],
];

export const cubeFaceShader = `
  vec3 cubeFace(vec3 p, int face) {
    if (face == 0) return vec3(p.z, p.y, -p.x);
    if (face == 1) return vec3(-p.z, p.y, p.x);
    if (face == 2) return vec3(p.x, p.z, -p.y);
    if (face == 3) return vec3(p.x, -p.z, p.y);
    if (face == 4) return p;
    return vec3(-p.x, p.y, -p.z);
  }
`;

const grid = new THREE.PlaneGeometry(1, 1, terrainSegments, terrainSegments).translate(.5, .5, 0);

export function createSurfaceMesh(minimumRadiusRatio, maximumRadiusRatio) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(grid.index);
  geometry.setAttribute('position', grid.getAttribute('position'));
  geometry.setAttribute('normal', grid.getAttribute('normal'));
  geometry.setAttribute('uv', grid.getAttribute('uv'));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), maximumRadiusRatio);
  const tiles = new THREE.InstancedBufferAttribute(new Float32Array(tileLimit * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const seams = new THREE.InstancedBufferAttribute(new Float32Array(tileLimit * 4), 4).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('surfaceTile', tiles);
  geometry.setAttribute('surfaceSeams', seams);
  const children = new Int32Array(tileLimit * 2);
  const pending = new Float32Array(tileLimit * 4);
  const selected = new Float32Array(tileLimit * 4);
  const selectedSeams = new Float32Array(tileLimit * 4);
  const visible = new Float32Array(tileLimit * 4);
  const visibleSeams = new Float32Array(tileLimit * 4);
  const direction = new Float64Array(3);
  const tileCenter = new Float64Array(3);
  const acrossEdge = new Float64Array(3);
  const footing = Array.from({ length: 6 }, () => new THREE.Vector4());
  const lod = new THREE.Vector2();
  let nodeCount;
  let tileCount;
  let selectedCount = 0;
  let relativeAltitudeSquared;
  let minimumSize;
  let maximumSize;

  function selectTile(node, face, x, y, size, viewX, viewY, viewZ) {
    const half = size / 2;
    const centerX = x + half, centerY = y + half;
    let refine = size > maximumSize;
    if (!refine && size > minimumSize) {
      const norm = 1 / Math.sqrt(centerX * centerX + centerY * centerY + 1);
      const dx = viewX - centerX * norm, dy = viewY - centerY * norm, dz = viewZ - norm;
      const nearestX = Math.max(0, Math.abs(centerX) - half);
      const nearestY = Math.max(0, Math.abs(centerY) - half);
      const distanceSquared = relativeAltitudeSquared + dx * dx + dy * dy + dz * dz;
      refine = distanceSquared * (1 + nearestX * nearestX + nearestY * nearestY)
        < ((morphEnd / 2 + Math.SQRT1_2) * size) ** 2;
    }
    if (refine && nodeCount * .75 + 5 < tileLimit) {
      const start = nodeCount;
      children[node] = start;
      nodeCount += 4;
      const nearest = Number(viewX > centerX * viewZ) + 2 * Number(viewY > centerY * viewZ);
      for (const step of nearestFirst) {
        const child = nearest ^ step;
        selectTile(start + child, face, x + (child & 1) * half, y + (child >> 1) * half, half, viewX, viewY, viewZ);
      }
      return;
    }
    children[node] = -1 - tileCount;
    const offset = tileCount++ * 4;
    pending[offset] = x;
    pending[offset + 1] = y;
    pending[offset + 2] = size;
    pending[offset + 3] = face;
  }

  function edgeStep(face, x, y, size) {
    if (Math.max(Math.abs(x), Math.abs(y)) > 1) {
      const [u, v, w, signU, signV, signW] = axes[face];
      acrossEdge[u] = x * signU;
      acrossEdge[v] = y * signV;
      acrossEdge[w] = signW;
      const major = Math.abs(x) > 1 ? u : v;
      face = 2 * major + Number(acrossEdge[major] < 0);
      const [nextU, nextV, , nextSignU, nextSignV] = axes[face];
      const normal = Math.abs(acrossEdge[major]);
      x = acrossEdge[nextU] * nextSignU / normal;
      y = acrossEdge[nextV] * nextSignV / normal;
    }
    let node = face;
    let left = -1, bottom = -1, width = 2;
    while (children[node] >= 0) {
      width *= .5;
      const right = x >= left + width;
      const top = y >= bottom + width;
      node = children[node] + Number(right) + 2 * Number(top);
      if (right) left += width;
      if (top) bottom += width;
    }
    return width > size ? width / terrainSegments : 0;
  }

  function tileVisible(offset, viewPlanes) {
    const x = selected[offset], y = selected[offset + 1], size = selected[offset + 2], face = selected[offset + 3];
    const stitchReach = Math.max(size / 4, selectedSeams[offset], selectedSeams[offset + 1],
      selectedSeams[offset + 2], selectedSeams[offset + 3]);
    const angularRadius = size * Math.SQRT1_2 + stitchReach;
    if (angularRadius >= Math.SQRT2) return true;
    const [u, v, w, signU, signV, signW] = axes[face];
    const centerX = x + size / 2, centerY = y + size / 2;
    const length = Math.sqrt(centerX * centerX + centerY * centerY + 1);
    tileCenter[u] = centerX * signU / length;
    tileCenter[v] = centerY * signV / length;
    tileCenter[w] = signW / length;
    const cosineReach = 1 - angularRadius * angularRadius / 2;
    const sineReach = Math.sqrt(1 - cosineReach * cosineReach);
    const lowestRadius = minimumRadiusRatio * (1 - stitchReach * stitchReach / 2);
    for (const plane of viewPlanes) {
      const cosineToPlane = plane.x * tileCenter[0] + plane.y * tileCenter[1] + plane.z * tileCenter[2];
      const nearest = cosineToPlane >= cosineReach ? 1
        : cosineToPlane * cosineReach + Math.sqrt(Math.max(0, 1 - cosineToPlane * cosineToPlane)) * sineReach;
      const reach = nearest > 0 ? maximumRadiusRatio * nearest : lowestRadius * nearest;
      if (plane.w + reach < -cullingTolerance) return false;
    }
    return true;
  }

  function selectTiles(facing, altitudeKm, radiusKm) {
    direction[0] = facing.x;
    direction[1] = facing.y;
    direction[2] = facing.z;
    relativeAltitudeSquared = (Math.max(altitudeKm, 0) / radiusKm) ** 2;
    minimumSize = terrainSegments * .001 / radiusKm;
    maximumSize = relativeAltitudeSquared < 36 ? .5 : relativeAltitudeSquared < 900 ? 1 : 2;
    lod.set(relativeAltitudeSquared, maximumSize);
    nodeCount = 6;
    tileCount = 0;
    for (let face = 0; face < 6; face++) {
      const [u, v, w, signU, signV, signW] = axes[face];
      const x = direction[u] * signU, y = direction[v] * signV, z = direction[w] * signW;
      if (z > .25) {
        const cubeX = x / z, cubeY = y / z;
        const highX = Math.fround(cubeX), highY = Math.fround(cubeY);
        footing[face].set(highX, highY, cubeX - highX, cubeY - highY);
      }
      selectTile(face, face, -1, -1, 2, x, y, z);
    }
    const count = tileCount * 4;
    if (tileCount === selectedCount) {
      let firstChanged = 0;
      while (firstChanged < count && pending[firstChanged] === selected[firstChanged]) firstChanged++;
      if (firstChanged === count) return false;
    }
    for (let offset = 0; offset < count; offset += 4) {
      const x = pending[offset], y = pending[offset + 1], size = pending[offset + 2], face = pending[offset + 3];
      const half = size / 2, outside = size / 1024;
      selectedSeams[offset] = edgeStep(face, x - outside, y + half, size);
      selectedSeams[offset + 1] = edgeStep(face, x + size + outside, y + half, size);
      selectedSeams[offset + 2] = edgeStep(face, x + half, y - outside, size);
      selectedSeams[offset + 3] = edgeStep(face, x + half, y + size + outside, size);
    }
    selected.set(pending.subarray(0, count));
    selectedCount = tileCount;
    return true;
  }

  function update(facing, altitudeKm, radiusKm, viewPlanes) {
    const selectionChanged = selectTiles(facing, altitudeKm, radiusKm);
    let visibleCount = 0;
    for (let offset = 0; offset < selectedCount * 4; offset += 4) {
      if (!tileVisible(offset, viewPlanes)) continue;
      const target = visibleCount++ * 4;
      for (let component = 0; component < 4; component++) {
        visible[target + component] = selected[offset + component];
        visibleSeams[target + component] = selectedSeams[offset + component];
      }
    }
    const count = visibleCount * 4;
    if (!selectionChanged && visibleCount === geometry.instanceCount) {
      let firstChanged = 0;
      while (firstChanged < count && visible[firstChanged] === tiles.array[firstChanged]) firstChanged++;
      if (firstChanged === count) return;
    }
    tiles.array.set(visible.subarray(0, count));
    seams.array.set(visibleSeams.subarray(0, count));
    tiles.clearUpdateRanges();
    tiles.addUpdateRange(0, count);
    tiles.needsUpdate = true;
    seams.clearUpdateRanges();
    seams.addUpdateRange(0, count);
    seams.needsUpdate = true;
    geometry.instanceCount = visibleCount;
  }

  return { geometry, footing, lod, update };
}
