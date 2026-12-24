const slowFramesPerSecond = 50;
const reductionStep = .85;
const trialReductions = 3;
const worthwhileGain = 1.1;
const settledFraction = .85;

export function createResolutionGovernor(maxPixelRatio, minPixelRatio) {
  let pixelRatio = maxPixelRatio;
  let slowBelow = slowFramesPerSecond;
  let sampledSeconds = 0;
  let sampledFrames = 0;
  let slowSamples = 0;
  let slowRateSum = 0;
  let trial = null;

  function applyRatio(ratio) {
    pixelRatio = ratio;
    slowSamples = 0;
    slowRateSum = 0;
    return ratio;
  }

  return function sampleFrame(seconds) {
    if (seconds <= 0 || seconds >= .25) return null;
    sampledSeconds += seconds;
    sampledFrames++;
    if (sampledSeconds < 1) return null;
    const framesPerSecond = sampledFrames / sampledSeconds;
    sampledSeconds = sampledFrames = 0;
    if (framesPerSecond >= slowFramesPerSecond) slowBelow = slowFramesPerSecond;
    if (framesPerSecond >= slowBelow) {
      slowSamples = slowRateSum = 0;
      trial = null;
      return null;
    }
    slowSamples++;
    slowRateSum += framesPerSecond;
    if (slowSamples < 2) return null;
    const slowRate = slowRateSum / slowSamples;
    if (trial && slowRate > trial.framesPerSecond * worthwhileGain) trial = null;
    if (trial && (trial.reductions === trialReductions || pixelRatio <= minPixelRatio)) {
      slowBelow = slowRate * settledFraction;
      const { startRatio } = trial;
      trial = null;
      return applyRatio(startRatio);
    }
    if (pixelRatio <= minPixelRatio) return null;
    trial ??= { startRatio: pixelRatio, framesPerSecond: slowRate, reductions: 0 };
    trial.reductions++;
    return applyRatio(Math.max(minPixelRatio, pixelRatio * reductionStep));
  };
}
