import { Euler, Quaternion, Vector3 } from './vendor/three.module.min.js';

const dragAngles = new Euler(0, 0, 0, 'YXZ');
const rotation = new Quaternion();
const viewAxis = new Vector3(0, 0, 1);

export function steerByDrag(heading, dx, dy, radiansPerPixel) {
  dragAngles.set(-dy * radiansPerPixel, -dx * radiansPerPixel, 0);
  heading.multiply(rotation.setFromEuler(dragAngles)).normalize();
}

export function rollHeading(heading, radiansCounterclockwise) {
  heading.multiply(rotation.setFromAxisAngle(viewAxis, radiansCounterclockwise)).normalize();
}

