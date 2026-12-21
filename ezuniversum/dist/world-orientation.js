import { Matrix4, Quaternion, Vector3 } from './vendor/three.module.min.js';

export function surfaceOrientation(key, bodies) {
  const body = bodies[key];
  const up = new Vector3(0, 1, 0);
  const tilt = new Quaternion();
  if (key === 'moon') return tilt.setFromAxisAngle(up, Math.atan2(body.position.z, -body.position.x));
  const companion = bodies[body.lockedTo ?? body.parent];
  if (!companion) return tilt.setFromUnitVectors(up, body.pole);
  const front = new Vector3().subVectors(companion.position, body.position).projectOnPlane(body.pole).normalize();
  const along = new Vector3().crossVectors(front, body.pole);
  return tilt.setFromRotationMatrix(new Matrix4().makeBasis(front, body.pole, along));
}
