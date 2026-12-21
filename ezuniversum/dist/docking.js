import { MathUtils, Matrix4, Quaternion, Vector3 } from './vendor/three.module.min.js';
import { stationOrbitNormal } from './flight.js';
import { gearClearance, shipModelKmPerUnit } from './ship.js';

export const stationBerths = [
  { name: 'Port 1', x: -17, y: 5.2, z: 12, side: 1 },
  { name: 'Port 2', x: 10, y: 5.2, z: 12, side: 1 },
  { name: 'Starboard 1', x: -17, y: 5.2, z: -12, side: -1 },
  { name: 'Starboard 2', x: 10, y: 5.2, z: -12, side: -1 },
];
export const stationModelKmPerMeter = .001;
export { shipModelKmPerUnit };
export const berthFootPadHeightM = .06;
export const stationDestination = { name: 'ISS', type: 'International Space Station' };
const shipMetersPerUnit = shipModelKmPerUnit / stationModelKmPerMeter;
const hoverHeightM = .7;
const assistRangeM = 65;
const lateralToleranceM = 1.5;
const maximumRelativeSpeedMps = 5;
const captureSpeedMps = 4;
const alignmentSpeedMps = 6;
const alignmentHeightM = 18;
const approachDistanceM = 14;
const rendezvousDistanceM = 32;
const departureDistanceM = 17;
const releaseDelay = .65;
export const undockingSeconds = 12;
const settlingSeconds = 2.4;
const rotationTolerance = MathUtils.degToRad(14);
const localUp = new Vector3(0, 1, 0);

export function createStationFrame() {
  const radial = new Vector3();
  const tangent = new Vector3();
  const truss = new Vector3();
  const basis = new Matrix4();
  return (position, quaternion) => {
    radial.copy(position).normalize();
    tangent.crossVectors(radial, stationOrbitNormal).normalize();
    truss.crossVectors(tangent, radial);
    return quaternion.setFromRotationMatrix(basis.makeBasis(tangent, radial, truss));
  };
}

export function berthSeat(berth, vector) {
  return vector.set(berth.x, berth.y + berthFootPadHeightM + gearClearance * shipMetersPerUnit, berth.z);
}

export function berthFootPad(berth, mount, vector) {
  return vector.set(berth.x - mount.x * shipMetersPerUnit * berth.side,
    berth.y + berthFootPadHeightM, berth.z - mount.z * shipMetersPerUnit * berth.side);
}

function alignToBerth(berth, rotation) {
  return rotation.setFromAxisAngle(localUp, berth.side > 0 ? Math.PI : 0);
}

export function createDocking(flight) {
  const stationFrame = createStationFrame();
  const frame = new Quaternion();
  const inverse = new Quaternion();
  const berthRotation = new Quaternion();
  const localRotation = new Quaternion();
  const captureRotation = new Quaternion();
  const localPosition = new Vector3();
  const seat = new Vector3();
  const offset = new Vector3();
  const captureStart = new Vector3();
  const captureEntry = new Vector3();
  const raisedStart = new Vector3();
  const raisedEntry = new Vector3();
  const worldPosition = new Vector3();
  const relativeVelocity = new Vector3();
  const approachOffset = new Vector3();
  const stationRotation = new Vector3();
  const rendezvous = { position: new Vector3(), velocity: new Vector3(), orientation: new Quaternion() };
  const prompt = { berth: null, stage: '', speed: 0, range: 0, atCollar: false, point: new Vector3() };
  let riseSeconds = 0;
  let traverseSeconds = 0;
  let alignmentSeconds = 0;
  let approachSeconds = 0;
  let initialClosingMps = 0;
  let phase = '';
  let elapsed = 0;
  let attachedBerth = null;

  function toWorld(station, localMeters, point) {
    return point.copy(localMeters).multiplyScalar(stationModelKmPerMeter).applyQuaternion(frame).add(station.position);
  }

  function updateRendezvous(station) {
    const berth = stationBerths[0];
    stationFrame(station.position, frame);
    berthSeat(berth, seat);
    seat.y += hoverHeightM;
    seat.z += rendezvousDistanceM * berth.side;
    toWorld(station, seat, rendezvous.position);
    approachOffset.subVectors(rendezvous.position, station.position);
    stationRotation.crossVectors(station.position, station.driftVelocity).divideScalar(station.position.lengthSq());
    rendezvous.velocity.crossVectors(stationRotation, approachOffset).add(station.driftVelocity);
    rendezvous.orientation.multiplyQuaternions(frame, alignToBerth(berth, berthRotation));
  }

  function inspect(station, orientation) {
    prompt.berth = null;
    if (!station || phase || flight.destination || flight.contactBody || flight.position.distanceToSquared(station.position) > .14 ** 2) return prompt;
    stationFrame(station.position, frame);
    inverse.copy(frame).invert();
    localPosition.subVectors(flight.position, station.position).applyQuaternion(inverse).multiplyScalar(1 / stationModelKmPerMeter);
    localRotation.copy(inverse).multiply(orientation);
    let bestDistance = Infinity;
    for (const berth of stationBerths) {
      berthSeat(berth, seat);
      const distance = localPosition.distanceToSquared(seat);
      if (distance >= bestDistance) continue;
      prompt.berth = berth;
      bestDistance = distance;
    }

    const berth = prompt.berth;
    berthSeat(berth, seat);
    offset.subVectors(localPosition, seat);
    const depth = offset.z * berth.side;
    const lateral = Math.hypot(offset.x, offset.y - hoverHeightM);
    alignToBerth(berth, berthRotation);
    prompt.range = Math.sqrt(bestDistance);
    prompt.atCollar = depth >= -.06 && lateral <= lateralToleranceM && localRotation.angleTo(berthRotation) <= rotationTolerance;
    prompt.speed = relativeVelocity.copy(flight.driftVelocity).add(flight.driveVelocity).sub(station.driftVelocity).length() * 1000;
    if (prompt.range > assistRangeM || offset.y < .15) prompt.stage = 'approach';
    else if (prompt.speed > maximumRelativeSpeedMps) prompt.stage = 'slow';
    else prompt.stage = 'ready';
    if (!prompt.atCollar || prompt.stage === 'approach') seat.z += approachDistanceM * berth.side;
    seat.y += hoverHeightM;
    toWorld(station, seat, prompt.point);
    return prompt;
  }

  function reset(station, orientation) {
    attachedBerth = station ? stationBerths[0] : null;
    phase = station ? 'docked' : '';
    elapsed = 0;
    prompt.berth = null;
    if (station) advance(station, orientation, 0);
  }

  function planCapture() {
    captureStart.copy(localPosition);
    captureRotation.copy(localRotation);
    captureEntry.copy(captureStart);
    alignmentSeconds = 0;
    initialClosingMps = 0;
    berthSeat(attachedBerth, seat);
    seat.y += hoverHeightM;
    if (!prompt.atCollar) {
      captureEntry.copy(seat);
      captureEntry.z += approachDistanceM * attachedBerth.side;
      const clearance = Math.max(captureStart.y, alignmentHeightM);
      raisedStart.copy(captureStart).setY(clearance);
      raisedEntry.copy(captureEntry).setY(clearance);
      riseSeconds = 1.5 * raisedStart.distanceTo(captureStart) / alignmentSpeedMps;
      traverseSeconds = Math.max(1.2, 1.5 * raisedStart.distanceTo(raisedEntry) / alignmentSpeedMps);
      alignmentSeconds = riseSeconds + traverseSeconds + 1.5 * raisedEntry.distanceTo(captureEntry) / alignmentSpeedMps;
    }
    approachSeconds = Math.max(2, 1.5 * captureEntry.distanceTo(seat) / captureSpeedMps);
    if (prompt.atCollar) {
      const closingMps = -relativeVelocity.applyQuaternion(inverse).z * attachedBerth.side * 1000;
      const depthM = Math.max(0, offset.z * attachedBerth.side);
      initialClosingMps = MathUtils.clamp(closingMps, 0, 2 * depthM / approachSeconds);
    }
  }

  function act(station, orientation) {
    if (phase === 'docked') {
      phase = 'undocking';
    } else {
      inspect(station, orientation);
      if (!prompt.berth || prompt.stage !== 'ready') return false;
      attachedBerth = prompt.berth;
      planCapture();
      flight.releaseViewingHold();
      phase = 'capturing';
    }
    elapsed = 0;
    return true;
  }

  function alignForCapture() {
    if (elapsed < riseSeconds) {
      seat.lerpVectors(captureStart, raisedStart, MathUtils.smoothstep(elapsed, 0, riseSeconds));
      berthRotation.copy(captureRotation);
    } else if (elapsed < riseSeconds + traverseSeconds) {
      const blend = MathUtils.smoothstep(elapsed - riseSeconds, 0, traverseSeconds);
      seat.lerpVectors(raisedStart, raisedEntry, blend);
      berthRotation.copy(localRotation.copy(captureRotation).slerp(berthRotation, blend));
    } else {
      seat.lerpVectors(raisedEntry, captureEntry, MathUtils.smoothstep(elapsed, riseSeconds + traverseSeconds, alignmentSeconds));
    }
  }

  function advance(station, orientation, seconds) {
    if (!phase) return;
    elapsed += seconds;
    stationFrame(station.position, frame);
    berthSeat(attachedBerth, seat);
    alignToBerth(attachedBerth, berthRotation);
    if (phase === 'capturing' && elapsed < alignmentSeconds) {
      alignForCapture();
    } else if (phase === 'capturing') {
      const approachElapsed = elapsed - alignmentSeconds;
      const progress = Math.min(1, approachElapsed / approachSeconds);
      const blend = MathUtils.smoothstep(progress, 0, 1);
      seat.y += hoverHeightM;
      seat.lerpVectors(captureEntry, seat, blend);
      seat.z -= attachedBerth.side * initialClosingMps * approachSeconds * progress * (1 - progress) ** 2;
      seat.y -= hoverHeightM * MathUtils.smoothstep(approachElapsed - approachSeconds, 0, settlingSeconds);
      if (!alignmentSeconds) berthRotation.copy(localRotation.copy(captureRotation).slerp(berthRotation, blend));
      if (elapsed >= alignmentSeconds + approachSeconds + settlingSeconds) phase = 'docked';
    } else if (phase === 'undocking') {
      seat.y += hoverHeightM * MathUtils.smoothstep(elapsed, releaseDelay, 1.5);
      seat.z += departureDistanceM * attachedBerth.side * MathUtils.smoothstep(elapsed, 1.4, undockingSeconds);
      if (elapsed >= undockingSeconds) phase = '';
    }
    orientation.multiplyQuaternions(frame, berthRotation);
    flight.matchMotion(toWorld(station, seat, worldPosition), station.driftVelocity);
  }

  function skip(station, orientation) {
    if (phase !== 'capturing' && phase !== 'undocking') return false;
    elapsed = phase === 'capturing' ? alignmentSeconds + approachSeconds + settlingSeconds : undockingSeconds;
    advance(station, orientation, 0);
    return true;
  }

  return {
    inspect, reset, act, advance, skip, rendezvous, updateRendezvous,
    get phase() { return phase; },
    get berth() { return attachedBerth; },
    get orbitBlend() {
      if (phase === 'docked') return 1;
      if (phase === 'capturing') return MathUtils.smoothstep(elapsed, 0, alignmentSeconds + approachSeconds + settlingSeconds);
      if (phase === 'undocking') return 1 - MathUtils.smoothstep(elapsed, releaseDelay, 5);
      return 0;
    },
    get liftThrust() {
      if (phase === 'undocking') return MathUtils.smoothstep(elapsed, releaseDelay, .95) * (1 - MathUtils.smoothstep(elapsed, 1.15, 1.5));
      if (phase === 'capturing') {
        const settling = (elapsed - alignmentSeconds - approachSeconds) / settlingSeconds;
        return .7 * MathUtils.smoothstep(settling, 0, .55) * (1 - MathUtils.smoothstep(settling, .75, 1));
      }
      return 0;
    },
    get mainThrust() {
      if (phase === 'undocking') return MathUtils.smoothstep(elapsed, 1.4, 2.4) * (1 - MathUtils.smoothstep(elapsed, 3.5, 6.7));
      if (phase === 'capturing') {
        const progress = (elapsed - alignmentSeconds) / approachSeconds;
        return .6 * MathUtils.smoothstep(progress, .5, .75) * (1 - MathUtils.smoothstep(progress, .85, 1));
      }
      return 0;
    },
    get liningUp() { return phase === 'capturing' && elapsed < alignmentSeconds; },
    get settling() { return phase === 'capturing' && elapsed >= alignmentSeconds + approachSeconds; },
    get releasingLocks() { return elapsed < releaseDelay; },
    get gear() {
      if (phase === 'docked') return 1;
      if (phase === 'capturing') return MathUtils.smoothstep(elapsed - alignmentSeconds, approachSeconds - 1.2, approachSeconds);
      if (phase === 'undocking') return 1 - MathUtils.smoothstep(elapsed, 1.45, 2.4);
      return 0;
    },
  };
}
