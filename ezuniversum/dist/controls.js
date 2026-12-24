export function gameKey(event) {
  const key = event.key ?? '';
  const typesPlainCharacter = key.length === 1 && key.charCodeAt(0) < 128;
  if (!typesPlainCharacter && event.code?.startsWith('Key')) return event.code[3].toLowerCase();
  return key.toLowerCase();
}

const wording = {
  keys: {
    liftOff: 'W to lift off',
    releaseThenLiftOff: 'Release thrust, then press W',
    stepOut: 'G to walk',
    stepOutButton: 'Step out (G)',
    onFoot: 'On foot · WASD to walk · Shift to sprint · Space to jump · G to board',
    walk: 'Use WASD to move. Hold Shift to sprint or press Space to jump.',
    walkOnceOutside: 'Use WASD once you’re outside.',
    board: 'Press G to board your ship.',
    boardBeforeStarting: 'Press G to board your ship before starting.',
    undockButton: 'Undock (F)',
    descendAndLand: 'Hold W to descend and land.',
    insideLandingZone: 'Inside the landing zone. Point the nose down and hold W to land.',
    descendForFlyby: 'Hold W to descend and complete the flyby.',
    beyondHorizon: 'The site is beyond the horizon. You can fly around the body with W after lining up.',
    approach: 'Use W to approach after lining up. Scroll to adjust cruise speed.',
  },
  touch: {
    liftOff: 'Hold Lift off to leave',
    releaseThenLiftOff: 'Let go, then hold Lift off',
    stepOut: 'Step out to walk',
    stepOutButton: 'Step out',
    onFoot: 'On foot · Hold Walk to move · Drag to look',
    walk: 'Hold Walk to move and drag to look around.',
    walkOnceOutside: 'Hold Walk once you’re outside.',
    board: 'Tap Board to return to your ship.',
    boardBeforeStarting: 'Tap Board to return to your ship before starting.',
    undockButton: 'Undock',
    descendAndLand: 'Hold Thrust to descend and land.',
    insideLandingZone: 'Inside the landing zone. Point the nose down and hold Thrust to land.',
    descendForFlyby: 'Hold Thrust to descend and complete the flyby.',
    beyondHorizon: 'The site is beyond the horizon. You can fly around the body with Thrust after lining up.',
    approach: 'Hold Thrust to approach after lining up. Slower and Faster set cruise speed.',
  },
};

export function createInputMode(root, onChange) {
  const coarsePointer = matchMedia('(pointer: coarse)');
  let touch = coarsePointer.matches;
  root.classList.toggle('touch-input', touch);
  document.addEventListener('pointerdown', (event) => {
    const usesTouch = event.pointerType !== 'mouse' || coarsePointer.matches;
    if (usesTouch === touch || event.target.closest('.touch-pad')) return;
    touch = usesTouch;
    root.classList.toggle('touch-input', touch);
    onChange();
  }, true);
  return {
    get touch() { return touch; },
    say: name => wording[touch ? 'touch' : 'keys'][name],
  };
}

const repeatDelay = 350;
const repeatInterval = 110;

export function createTouchPad(container, { press, release, tap }) {
  const holds = new Map();

  function letGo(button) {
    const hold = holds.get(button);
    if (!hold) return;
    holds.delete(button);
    clearTimeout(hold.timer);
    button.removeAttribute('data-held');
    if (button.dataset.hold) release(button.dataset.hold);
  }

  function repeat(button, hold) {
    tap(button.dataset.repeat);
    hold.timer = setTimeout(repeat, repeatInterval, button, hold);
  }

  container.addEventListener('pointerdown', (event) => {
    const button = event.target.closest('button');
    if (!button || event.button !== 0 || holds.has(button)) return;
    button.setPointerCapture(event.pointerId);
    const hold = { pointerId: event.pointerId, timer: 0 };
    holds.set(button, hold);
    button.setAttribute('data-held', '');
    if (button.dataset.hold) press(button.dataset.hold);
    else tap(button.dataset.repeat ?? button.dataset.tap);
    if (button.dataset.repeat && holds.has(button)) hold.timer = setTimeout(repeat, repeatDelay, button, hold);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    container.addEventListener(type, (event) => {
      const button = event.target.closest('button');
      if (holds.get(button)?.pointerId === event.pointerId) letGo(button);
    });
  }
  container.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (button && event.detail === 0 && !button.dataset.hold) tap(button.dataset.repeat ?? button.dataset.tap);
  });
  container.addEventListener('touchend', (event) => {
    if (event.cancelable) event.preventDefault();
  }, { passive: false });
  container.addEventListener('contextmenu', event => event.preventDefault());

  return {
    releaseAll() {
      for (const button of [...holds.keys()]) letGo(button);
    },
    releaseHidden() {
      for (const button of [...holds.keys()]) if (button.hidden) letGo(button);
    },
  };
}
