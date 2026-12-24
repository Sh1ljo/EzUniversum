import { Quaternion, Vector3 } from './vendor/three.module.min.js';

const turn = Math.PI * 2;
export const surfaceHoldFraction = .02;

export function surfaceRotation(baseRotation, period, freezeAltitude) {
  const rotation = new Quaternion();
  const inverseRotation = new Quaternion();
  const spinAxis = new Vector3(0, 1, 0);
  const turnAroundPole = new Quaternion();
  resetRotation();

  function resetRotation() {
    rotation.copy(baseRotation);
    inverseRotation.copy(rotation).invert();
  }

  function advanceRotation(position, radius, seconds) {
    const altitude = position.length() - radius;
    const holdAltitude = Math.max(freezeAltitude, radius * surfaceHoldFraction);
    const spin = Math.max(0, Math.min(1, (altitude - holdAltitude) / (radius * surfaceHoldFraction)));
    if (!period || !spin || !seconds) return;
    rotateAboutPole(seconds * spin * spin * (3 - 2 * spin) * turn / period);
  }

  function rotateAboutPole(angle) {
    rotation.multiply(turnAroundPole.setFromAxisAngle(spinAxis, angle)).normalize();
    inverseRotation.copy(rotation).invert();
  }

  return { rotation, inverseRotation, resetRotation, advanceRotation, rotateAboutPole, spins: !!period };
}

export function surfaceContact(heightAt) {
  const point = new Vector3();
  return function contactDistance(relative, direction, radius, from, to) {
    point.copy(relative).addScaledVector(direction, from);
    if (point.length() <= radius + heightAt(point)) return from;
    let previous = from;
    while (previous < to) {
      const stepKm = previous < 20 ? .25 : Math.max(3, previous * Number.EPSILON);
      const distance = Math.min(previous + stepKm, to);
      point.copy(relative).addScaledVector(direction, distance);
      if (point.length() > radius + heightAt(point)) {
        previous = distance;
        continue;
      }
      let low = previous;
      let high = distance;
      for (let step = 0; step < 16; step++) {
        const middle = (low + high) / 2;
        point.copy(relative).addScaledVector(direction, middle);
        if (point.length() > radius + heightAt(point)) low = middle;
        else high = middle;
      }
      return high;
    }
    return Infinity;
  };
}
