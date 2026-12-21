function createDustShadow(count, minRadius, maxRadius, rgb, seed) {
  let state = seed;
  const random = () => (state = state * 16807 % 2147483647) / 2147483647;
  const dots = [];
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2;
    const radius = minRadius + random() * (maxRadius - minRadius);
    const x = (Math.cos(angle) * radius).toFixed(1);
    const y = (Math.sin(angle) * radius).toFixed(1);
    dots.push(`${x}px ${y}px 0 rgba(${rgb}, ${(.25 + random() * .6).toFixed(2)})`);
  }
  return dots.join(', ');
}

function createLoaderScreen(loader) {
  const swirl = loader.querySelector('.loader-swirl');
  const trail = loader.querySelector('.loader-trail');
  const ring = loader.querySelector('.loader-fill');
  const planet = loader.querySelector('.loader-planet');
  const stageLabel = loader.querySelector('.loader-stage');
  const percentLabel = loader.querySelector('.loader-percent');
  const [outerDust, middleDust, ringDust] = loader.querySelectorAll('.loader-dust');
  const orbitLength = ring.getTotalLength();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  outerDust.style.boxShadow = createDustShadow(60, 180, 250, '236, 230, 214', 7);
  middleDust.style.boxShadow = createDustShadow(45, 160, 205, '163, 158, 146', 11);
  ringDust.style.boxShadow = createDustShadow(70, 146, 154, '255, 181, 71', 3);
  let targetProgress = 0;
  let displayedProgress = 0;
  let displayedPercent = 0;
  let lastFrameTime = null;
  let animating = false;
  let resolveFinish;

  function renderProgress(now) {
    if (loader.isConnected) {
      const elapsed = lastFrameTime === null ? 1000 / 60 : Math.min(now - lastFrameTime, 32);
      const remaining = targetProgress - displayedProgress;
      if (reducedMotion.matches || remaining <= .0005) {
        displayedProgress = targetProgress;
      } else {
        const easedStep = remaining * -Math.expm1(-elapsed / 100);
        displayedProgress += Math.min(easedStep, elapsed / 850);
      }

      const distance = displayedProgress * orbitLength;
      const point = ring.getPointAtLength(distance);
      const planetScale = .4 + displayedProgress * .6;
      trail.setAttribute('stroke-dasharray', `${distance} ${orbitLength}`);
      planet.setAttribute('transform', `translate(${point.x} ${point.y}) scale(${planetScale})`);
      swirl.style.setProperty('--progress', displayedProgress);
      const percent = Math.floor(displayedProgress * 100);
      if (displayedPercent !== percent) {
        displayedPercent = percent;
        percentLabel.textContent = percent + '%';
      }

      if (displayedProgress < targetProgress) {
        lastFrameTime = now;
        requestAnimationFrame(renderProgress);
        return;
      }
    }

    lastFrameTime = null;
    animating = false;
    resolveFinish?.();
    resolveFinish = undefined;
  }

  function setProgress(fraction, stage) {
    if (!loader.isConnected) return;
    if (stage && stageLabel.textContent !== stage) stageLabel.textContent = stage;
    if (fraction <= targetProgress) return;
    targetProgress = Math.min(1, fraction);
    if (!animating) {
      animating = true;
      requestAnimationFrame(renderProgress);
    }
  }

  function finish() {
    setProgress(1, 'Ready');
    if (!animating) return Promise.resolve();
    return new Promise(resolve => { resolveFinish = resolve; });
  }

  return { setProgress, finish };
}
