import { Matrix4, Quaternion, Vector3 } from './vendor/three.module.min.js';
import { gearClearance, gearMounts, shipModelKmPerUnit } from './ship.js';

const eyeHeight = .0017;
const walkingSpeed = .0016;
const sprintSpeed = .0048;
const jumpSpeed = .003;
const parkingPasses = 6;

export function createSurfaceWalk(terrain, radius, center = new Vector3(), surfaceGravity = .00981) {
  const jumpGravity = Math.max(.0005, surfaceGravity);
  const shipLocal = new Vector3();
  const worldPosition = new Vector3();
  const position = new Vector3();
  const shipOrientation = new Quaternion();
  const boardingOrientation = new Quaternion();
  const parkedPosition = new Vector3();
  const up = new Vector3();
  const forward = new Vector3();
  const right = new Vector3();
  const candidate = new Vector3();
  const step = new Vector3();
  const velocity = new Vector3();
  const targetVelocity = new Vector3();
  const look = new Vector3();
  const origin = new Vector3();
  const frame = new Matrix4();
  let active = false;
  let verticalSpeed = null;

  function setEye(candidate, result) {
    result.copy(candidate).setLength(radius + terrain.heightAt(candidate) + eyeHeight);
  }

  function levelShip() {
    const feet = gearMounts.map(mount => new Vector3(mount.x, -gearClearance, mount.z)
      .multiplyScalar(shipModelKmPerUnit).applyQuaternion(shipOrientation).add(shipLocal));
    for (const foot of feet) foot.setLength(radius + terrain.heightAt(foot));
    const across = new Vector3().subVectors(feet[2], feet[1]);
    const groundNormal = new Vector3().subVectors(feet[1], feet[0]).cross(across).normalize();
    const shipUp = new Vector3(0, 1, 0).applyQuaternion(shipOrientation);
    shipOrientation.premultiply(new Quaternion().setFromUnitVectors(shipUp, groundNormal));
  }

  function parkShip() {
    for (let pass = 0; pass < parkingPasses; pass++) levelShip();
    let lift = -Infinity;
    for (const mount of gearMounts) {
      candidate.set(mount.x, -gearClearance, mount.z).multiplyScalar(shipModelKmPerUnit)
        .applyQuaternion(shipOrientation).add(shipLocal);
      lift = Math.max(lift, radius + terrain.heightAt(candidate) - candidate.length());
    }
    parkedPosition.copy(shipLocal).addScaledVector(up, lift).add(center);
  }

  function enter(shipPosition, orientation) {
    shipLocal.subVectors(shipPosition, center);
    if (terrain.isWater(shipLocal)) return false;
    boardingOrientation.copy(orientation);
    up.copy(shipLocal).normalize();
    position.copy(shipLocal);
    look.set(0, 0, -1).applyQuaternion(orientation);
    steer(orientation, 0, -Math.asin(Math.max(-1, Math.min(1, look.dot(up)))));
    shipOrientation.copy(orientation);
    parkShip();
    right.set(1, 0, 0).applyQuaternion(orientation);
    candidate.copy(shipLocal).addScaledVector(right, .025);
    if (terrain.isWater(candidate)) candidate.copy(shipLocal).addScaledVector(right, -.025);
    setEye(terrain.isWater(candidate) ? shipLocal : candidate, position);
    worldPosition.addVectors(center, position);
    velocity.set(0, 0, 0);
    steer(orientation, 0, 0);
    active = true;
    return true;
  }

  function leave(orientation) {
    if (!active) return;
    orientation.copy(boardingOrientation);
    active = false;
    verticalSpeed = null;
  }

  function jump() {
    if (!active || verticalSpeed !== null) return false;
    verticalSpeed = jumpSpeed;
    return true;
  }

  function steer(heading, yaw, pitch) {
    up.copy(position).normalize();
    look.set(0, 0, -1).applyQuaternion(heading);
    const vertical = Math.max(-1, Math.min(1, look.dot(up)));
    const elevation = Math.max(-1.48, Math.min(1.48, Math.asin(vertical) + pitch));
    look.projectOnPlane(up);
    if (look.lengthSq() < 1e-8) {
      right.set(1, 0, 0).applyQuaternion(heading);
      look.crossVectors(up, right);
    }
    look.normalize().applyAxisAngle(up, yaw);
    look.multiplyScalar(Math.cos(elevation)).addScaledVector(up, Math.sin(elevation));
    heading.setFromRotationMatrix(frame.lookAt(origin, look, up));
  }

  function advance(orientation, heading, ahead, sideways, seconds, sprinting = false) {
    if (!active || seconds <= 0 || (verticalSpeed === null && !ahead && !sideways && velocity.lengthSq() === 0)) return 0;
    up.copy(position).normalize();
    forward.set(0, 0, -1).applyQuaternion(orientation).projectOnPlane(up).normalize();
    right.crossVectors(forward, up);
    targetVelocity.copy(forward).multiplyScalar(ahead).addScaledVector(right, sideways)
      .setLength(sprinting ? sprintSpeed : walkingSpeed);
    const responseRate = ahead || sideways ? 6 : 9;
    const blend = -Math.expm1(-responseRate * seconds);
    velocity.projectOnPlane(up);
    step.copy(velocity).sub(targetVelocity).multiplyScalar(blend / responseRate)
      .addScaledVector(targetVelocity, seconds);
    velocity.lerp(targetVelocity, blend);
    if (velocity.lengthSq() < 1e-14) velocity.set(0, 0, 0);
    candidate.copy(position).add(step);
    if (terrain.isWater(candidate)) {
      velocity.set(0, 0, 0);
      if (verticalSpeed === null) return 0;
      candidate.copy(position);
    }
    let travelledKm = 0;
    if (verticalSpeed !== null) {
      travelledKm = candidate.distanceTo(position);
      setEye(candidate, candidate);
      const airborneRadius = position.length() + (verticalSpeed - .5 * jumpGravity * seconds) * seconds;
      verticalSpeed -= jumpGravity * seconds;
      if (airborneRadius > candidate.length()) candidate.setLength(airborneRadius);
      else verticalSpeed = null;
    } else {
      setEye(candidate, candidate);
      travelledKm = candidate.distanceTo(position);
      const stride = step.length();
      if (travelledKm > stride * 1.01) {
        candidate.copy(position).addScaledVector(step, stride / travelledKm);
        setEye(candidate, candidate);
        travelledKm = candidate.distanceTo(position);
      }
    }
    position.copy(candidate);
    worldPosition.addVectors(center, position);
    steer(heading, 0, 0);
    return travelledKm;
  }

  return { position: worldPosition, parkedPosition, shipOrientation, enter, leave, steer, advance, jump, get active() { return active; } };
}
