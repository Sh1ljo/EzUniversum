const startButton = document.getElementById('start');
const launchSite = document.getElementById('launch-site');
const loadStatus = document.getElementById('loading');
const loader = document.getElementById('loader');
const loaderHelp = document.getElementById('loader-help');
const loaderScreen = createLoaderScreen(loader);
const sim = document.getElementById('sim');
const testParams = new URLSearchParams(location.search);
const testMode = testParams.has('test');
const slideMilliseconds = 9000;
const fadeMilliseconds = 800;
const stallMilliseconds = 60000;
let stallTimer = 0;

loaderHelp.style.animationDelay = '0s';
document.addEventListener('loadprogress', ({ detail }) => {
  if (!loader.isConnected) return;
  watchForStall();
  loaderScreen.setProgress(detail.fraction, detail.stage);
});

function stopStallWatch() {
  clearTimeout(stallTimer);
  loaderHelp.hidden = true;
}

function watchForStall() {
  stopStallWatch();
  stallTimer = setTimeout(() => { loaderHelp.hidden = false; }, stallMilliseconds);
}

function hideLoader() {
  stopStallWatch();
  sim.classList.add('menu-ready');
  loader.classList.add('done');
  setTimeout(() => loader.remove(), 800);
}

function showLoadFailure(message, error) {
  if (error) console.error(error);
  hideLoader();
  sim.classList.add('load-failed');
  loadStatus.textContent = message;
  startButton.querySelector('span').textContent = 'Reload';
  startButton.disabled = false;
  startButton.onclick = () => window.location.reload();
}

const webglHelp = 'WebGL 2 is unavailable in this browser. Check hardware acceleration or try another browser, then reload.';

class UnsupportedBrowser extends Error {}

async function loadApp() {
  const context = document.createElement('canvas').getContext('webgl2');
  if (!context) throw new UnsupportedBrowser(webglHelp);
  context.getExtension('WEBGL_lose_context')?.loseContext();
  if (typeof DecompressionStream === 'undefined') throw new UnsupportedBrowser('This browser is too old to run EzUniversum. Update it or try another browser.');
  watchForStall();
  return import('./app.js');
}

function twoDigits(number) {
  return String(number).padStart(2, '0');
}

function createShowcase(slides, showSlide, drawSlide) {
  const nameLabel = document.getElementById('showcase-name');
  const typeLabel = document.getElementById('showcase-type');
  const indexLabel = document.getElementById('showcase-index');
  const progress = document.getElementById('showcase-progress');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const bars = slides.map(() => progress.appendChild(document.createElement('i')));
  document.getElementById('showcase-total').textContent = twoDigits(slides.length);
  progress.style.setProperty('--slide-duration', slideMilliseconds + 'ms');
  let index = -1;
  let slideStart = 0;
  let lastFrame = 0;
  let dark = false;
  let frameRequest = 0;

  function advance(now) {
    bars[index]?.removeAttribute('data-active');
    index = (index + 1) % slides.length;
    const slide = slides[index];
    showSlide(slide.key);
    nameLabel.textContent = slide.name;
    typeLabel.textContent = slide.type;
    indexLabel.textContent = twoDigits(index + 1);
    bars[index].setAttribute('data-active', '');
    slideStart = now;
  }

  function frame(now) {
    if (index < 0 || now - slideStart >= slideMilliseconds) advance(now);
    const elapsed = now - slideStart;
    const fading = elapsed > slideMilliseconds - fadeMilliseconds;
    if (fading !== dark) {
      dark = fading;
      sim.classList.toggle('showcase-dark', dark);
    }
    const dt = lastFrame ? (now - lastFrame) / 1000 : 0;
    lastFrame = now;
    drawSlide(reducedMotion.matches ? .5 : elapsed / slideMilliseconds, now / 1000, dt);
    frameRequest = requestAnimationFrame(frame);
  }

  return {
    start() { frameRequest = requestAnimationFrame(frame); },
    stop() {
      cancelAnimationFrame(frameRequest);
      sim.classList.remove('showcase-dark');
    },
  };
}

function createDropdown(select, container) {
  const button = container.querySelector('.dropdown-button');
  const list = container.querySelector('.dropdown-list');
  let items = [];
  let activeIndex = -1;
  let paintIcon = null;

  function createIcon(value) {
    const icon = document.createElement('i');
    if (paintIcon) paintIcon(icon, value);
    else icon.className = value === 'iss' ? 'station-icon' : 'planet-icon ' + value;
    icon.setAttribute('aria-hidden', 'true');
    return icon;
  }

  function groupId(label) {
    return list.id + '-group-' + label.toLowerCase().replace(/\W+/g, '-');
  }

  function groupHeading(label) {
    const heading = document.createElement('li');
    heading.className = 'dropdown-group';
    heading.id = groupId(label);
    heading.setAttribute('role', 'presentation');
    heading.textContent = label;
    return heading;
  }

  function showSelection() {
    const option = select.options[select.selectedIndex];
    const label = document.createElement('span');
    label.textContent = option.text;
    button.replaceChildren(createIcon(option.value), label);
    items.forEach((item, index) => item.setAttribute('aria-selected', String(index === select.selectedIndex)));
  }

  function render(iconPainter = paintIcon) {
    paintIcon = iconPainter;
    const rows = [];
    let group = null;
    items = [...select.options].map((option, index) => {
      const optionGroup = option.parentElement.tagName === 'OPTGROUP' ? option.parentElement : null;
      if (optionGroup && optionGroup !== group) rows.push(groupHeading(optionGroup.label));
      group = optionGroup;
      const item = document.createElement('li');
      const label = document.createElement('span');
      label.textContent = option.text;
      item.id = list.id + '-' + option.value;
      item.className = 'dropdown-option';
      item.setAttribute('role', 'option');
      if (optionGroup) item.setAttribute('aria-describedby', groupId(optionGroup.label));
      item.dataset.index = index;
      item.append(createIcon(option.value), label);
      rows.push(item);
      return item;
    });
    list.replaceChildren(...rows);
    showSelection();
  }

  function setActive(index) {
    items[activeIndex]?.removeAttribute('data-active');
    activeIndex = Math.max(0, Math.min(items.length - 1, index));
    const item = items[activeIndex];
    item.setAttribute('data-active', '');
    list.setAttribute('aria-activedescendant', item.id);
    item.scrollIntoView({ block: 'nearest' });
  }

  function open() {
    if (button.disabled || !list.hidden) return;
    const spaceBelow = innerHeight - button.getBoundingClientRect().bottom;
    container.classList.toggle('opens-up', spaceBelow < Math.min(330, innerHeight * .46) + 12);
    list.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    setActive(select.selectedIndex);
    list.focus({ preventScroll: true });
  }

  function close(returnFocus) {
    if (list.hidden) return;
    list.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    list.removeAttribute('aria-activedescendant');
    if (returnFocus) button.focus();
  }

  function choose(index) {
    close(true);
    if (index === select.selectedIndex) return;
    select.selectedIndex = index;
    showSelection();
    select.dispatchEvent(new Event('change'));
  }

  button.addEventListener('click', () => (list.hidden ? open() : close(true)));
  button.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    open();
  });
  list.addEventListener('keydown', (event) => {
    const steps = { ArrowDown: activeIndex + 1, ArrowUp: activeIndex - 1, Home: 0, End: items.length - 1, PageDown: activeIndex + 5, PageUp: activeIndex - 5 };
    if (event.key in steps) setActive(steps[event.key]);
    else if (event.key === 'Enter' || event.key === ' ') choose(activeIndex);
    else if (event.key === 'Escape') close(true);
    else if (event.key === 'Tab') {
      close(false);
      return;
    } else return;
    event.preventDefault();
  });
  list.addEventListener('click', (event) => {
    const item = event.target.closest('.dropdown-option');
    if (item) choose(Number(item.dataset.index));
  });
  list.addEventListener('pointermove', (event) => {
    const item = event.target.closest('.dropdown-option');
    if (item && Number(item.dataset.index) !== activeIndex) setActive(Number(item.dataset.index));
  });
  list.addEventListener('focusout', (event) => {
    if (!container.contains(event.relatedTarget)) close(false);
  });
  document.addEventListener('pointerdown', (event) => {
    if (!container.contains(event.target)) close(false);
  });

  render();
  return {
    render,
    setDisabled(disabled) {
      select.disabled = button.disabled = disabled;
      if (disabled) close(false);
    },
  };
}

const launchSiteDropdown = createDropdown(launchSite, document.getElementById('launch-site-dropdown'));

loadApp().then(async ({ launchSites, setBodyIcon, prepareStation, previewStart, showcaseBodies, showShowcase, drawShowcase, startFlight, applyTestScenario }) => {
  const startLabel = startButton.querySelector('span');
  const groups = new Map();
  launchSite.replaceChildren();
  for (const { key, label, group } of launchSites) {
    if (!groups.has(group)) {
      const optionGroup = document.createElement('optgroup');
      optionGroup.label = group;
      groups.set(group, optionGroup);
      launchSite.append(optionGroup);
    }
    groups.get(group).append(new Option(label, key));
  }
  launchSite.value = 'iss';
  launchSiteDropdown.render(setBodyIcon);
  const showcase = createShowcase(showcaseBodies, showShowcase, drawShowcase);
  let selection = 0;

  function launch() {
    showcase.stop();
    previewStart(launchSite.value);
    startFlight();
  }

  async function prepareLaunch() {
    const request = ++selection;
    const site = launchSite.value;
    startLabel.textContent = 'Start flight';
    startButton.classList.remove('retrying');
    startButton.disabled = true;
    startButton.onclick = launch;
    loadStatus.hidden = site !== 'iss';
    if (site === 'iss') loadStatus.textContent = 'Loading the ISS model…';
    try {
      if (site === 'iss') await prepareStation();
      if (request !== selection) return;
      loadStatus.hidden = true;
    } catch (error) {
      if (request !== selection) return;
      console.error(error);
      loadStatus.textContent = 'The ISS model could not load. Retry or select a planetary orbit.';
      loadStatus.hidden = false;
      startLabel.textContent = 'Retry';
      startButton.classList.add('retrying');
      startButton.onclick = prepareLaunch;
    }
    startButton.disabled = false;
  }

  loadStatus.hidden = true;
  await loaderScreen.finish();
  if (testMode) {
    const start = testParams.get('start');
    if (start && [...launchSite.options].some(option => option.value === start)) launchSite.value = start;
    hideLoader();
    launchSiteDropdown.setDisabled(false);
    await prepareLaunch();
    previewStart(launchSite.value);
    startFlight();
    await applyTestScenario({ body: testParams.get('body'), expedition: testParams.get('expedition') });
    return;
  }
  showcase.start();
  hideLoader();
  launchSiteDropdown.setDisabled(false);
  launchSite.addEventListener('change', prepareLaunch);
  await prepareLaunch();
}).catch((error) => {
  showLoadFailure(error instanceof UnsupportedBrowser ? error.message
    : error?.message === 'WebGL 2 unavailable' ? webglHelp
    : 'The 3D view could not load. Reload to try again. The browser console has the error details.', error);
});
