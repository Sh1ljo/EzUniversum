import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (milliseconds) => new Promise(resolvePromise => setTimeout(resolvePromise, milliseconds));
const worldKeys = Object.keys(JSON.parse(readFileSync(join(root, 'dist', 'worlds.json'), 'utf8')));
const galaxyKeys = ['milky-way', 'magellanic-cloud', 'sombrero-galaxy'];
const dryLandings = { earth: { latitude: 37.4, longitude: -122.1 }, 'kepler-186f': { latitude: 25, longitude: -25 } };
const { expeditions } = await import('../dist/expeditions.js');

function freePort() {
  return new Promise((resolvePromise, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(() => resolvePromise(port));
    });
  });
}

function playwrightChrome() {
  const found = [];
  const scan = (base) => {
    if (!base || !existsSync(base)) return;
    for (const entry of readdirSync(base, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const dir = join(base, entry.name);
      for (const name of [
        'chrome-headless-shell-win64/chrome-headless-shell.exe',
        'chrome-win64/chrome.exe',
        'chrome-headless-shell-linux64/chrome-headless-shell',
        'chrome-linux64/chrome',
        'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
        'chrome-mac/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
      ]) {
        const candidate = join(dir, name);
        if (existsSync(candidate)) found.push(candidate);
      }
    }
  };
  if (process.env.LOCALAPPDATA) scan(join(process.env.LOCALAPPDATA, 'ms-playwright'));
  if (process.env.HOME) scan(join(process.env.HOME, '.cache', 'ms-playwright'));
  if (process.env.USERPROFILE) scan(join(process.env.USERPROFILE, '.cache', 'ms-playwright'));
  return found.sort().reverse();
}

function findChrome(explicit) {
  const candidates = [
    explicit,
    process.env.EZ_CHROME,
    ...playwrightChrome(),
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  return candidates.find(candidate => existsSync(candidate)) ?? null;
}

class CdpClient {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 0;
    this.pending = new Map();
    this.handlers = new Map();
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolvePromise, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(message.error.message));
        else resolvePromise(message.result ?? {});
      } else if (message.method) {
        for (const handler of this.handlers.get(message.method) ?? []) handler(message.params ?? {});
      }
    });
  }

  on(method, handler) {
    this.handlers.set(method, [...(this.handlers.get(method) ?? []), handler]);
  }

  call(method, params = {}) {
    const id = ++this.nextId;
    return new Promise((resolvePromise, reject) => {
      this.pending.set(id, { resolvePromise, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    this.socket.close();
  }
}

async function connectCdp(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let lastError = '';
  while (Date.now() < deadline) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = targets.find(target => target.type === 'page' && target.webSocketDebuggerUrl);
      if (page) {
        const socket = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((resolvePromise, reject) => {
          socket.addEventListener('open', resolvePromise, { once: true });
          socket.addEventListener('error', reject, { once: true });
        });
        return new CdpClient(socket);
      }
    } catch (error) {
      lastError = error.message;
    }
    await sleep(400);
  }
  throw new Error('Could not connect to the browser debugging port. ' + lastError);
}

async function waitForHttp(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.status < 500) return;
    } catch (error) {
      void error;
    }
    await sleep(300);
  }
  throw new Error('Server did not respond at ' + url);
}

function parseArgs(argv) {
  const options = { scenarios: [] };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--eval') options.eval = argv[++index];
    else if (arg === '--outdir') options.outdir = argv[++index];
    else if (arg === '--chrome') options.chrome = argv[++index];
    else if (arg === '--base') options.base = argv[++index];
    else if (arg === '--start') options.start = argv[++index];
    else if (arg === '--body') options.body = argv[++index];
    else if (arg === '--shot') options.shot = argv[++index];
    else if (arg === '--timeout') options.timeout = Number(argv[++index]) * 1000;
    else if (arg === '--wait') options.wait = Number(argv[++index]) * 1000;
    else if (arg.startsWith('--')) throw new Error('Unknown option ' + arg);
    else options.scenarios.push(arg);
  }
  return options;
}

function usage() {
  return [
    'Usage: node scripts/browser-test.mjs [options] <scenario>...',
    '',
    'Scenarios:',
    '  smoke                 Load the game, check rendering state, ISS dock/undock/skip',
    '  goto:<body>[,<body>]  Guided arrival at each body (iss allowed)',
    '  land:<body>           Land, step out, walk, sprint, jump, board, lift off',
    '  expedition:<id>       Play an expedition through guidance, descent and walking',
    '',
    'Options:',
    '  --eval "<js>"         Run one expression against window.EZ or the page, print JSON',
    '  --start <key>         Start location for --eval (default earth)',
    '  --body <key>          Guided destination for --eval',
    '  --shot <file>         Screenshot path for --eval (relative to --outdir)',
    '  --wait <seconds>      Pause before --eval runs',
    '  --outdir <dir>        Output directory (default test-results/)',
    '  --chrome <path>       Browser executable (default: Playwright cache, then system Chrome/Edge)',
    '  --base <url>          Use an already running server instead of spawning serve.mjs',
    '  --timeout <seconds>   Page load timeout (default 90)',
    '',
    'Bodies: ' + [...worldKeys, 'iss', ...galaxyKeys].join(', '),
    'Expeditions: ' + expeditions.map(entry => entry.id).join(', '),
    'Starts: iss, ' + worldKeys.filter(key => JSON.parse(readFileSync(join(root, 'dist', 'worlds.json'), 'utf8'))[key].orbit).join(', '),
  ].join('\n');
}

class Context {
  constructor(client, base, outdir, readyTimeoutMs, checks, screenshots, consoleErrors, exceptions) {
    this.client = client;
    this.base = base;
    this.outdir = outdir;
    this.readyTimeoutMs = readyTimeoutMs;
    this.checks = checks;
    this.screenshots = screenshots;
    this.consoleErrors = consoleErrors;
    this.exceptions = exceptions;
  }

  check(name, pass, detail = '') {
    this.checks.push({ name, pass: !!pass, detail: String(detail) });
    console.log((pass ? '  ok   ' : '  FAIL ') + name + (detail ? ' — ' + detail : ''));
    return pass;
  }

  url(query) {
    return this.base + '/?test=1&' + query;
  }

  async evaluate(expression) {
    const result = await this.client.call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) {
      const thrown = result.exceptionDetails.exception?.description || result.exceptionDetails.text || 'Evaluation failed';
      throw new Error(String(thrown).split('\n')[0]);
    }
    return result.result?.value;
  }

  async navigate(query) {
    await this.client.call('Page.navigate', { url: this.url(query) });
    const deadline = Date.now() + this.readyTimeoutMs;
    let lastError = '';
    while (Date.now() < deadline) {
      try {
        if (await this.evaluate('!!(window.EZ && EZ.state().started)')) return;
      } catch (error) {
        lastError = error.message;
      }
      await sleep(500);
    }
    throw new Error('The game did not start within ' + Math.round(this.readyTimeoutMs / 1000) + 's. ' + lastError);
  }

  state() {
    return this.evaluate('EZ.state()');
  }

  async waitFor(predicate, timeoutMs, label) {
    const deadline = Date.now() + timeoutMs;
    let lastState = null;
    while (Date.now() < deadline) {
      lastState = await this.state();
      if (predicate(lastState)) return lastState;
      await sleep(400);
    }
    throw new Error('Timed out waiting for ' + label + '. Last state: ' + JSON.stringify(lastState));
  }

  async holdUntil(holdExpression, predicate, timeoutMs, label) {
    const deadline = Date.now() + timeoutMs;
    let lastState = null;
    while (Date.now() < deadline) {
      lastState = await this.evaluate(holdExpression);
      if (predicate(lastState)) return lastState;
    }
    throw new Error('Timed out waiting for ' + label + '. Last state: ' + JSON.stringify(lastState));
  }

  async shot(name) {
    const path = join(this.outdir, name);
    const { data } = await this.client.call('Page.captureScreenshot', { format: 'png' });
    writeFileSync(path, Buffer.from(data, 'base64'));
    this.screenshots.push(path);
    console.log('  shot ' + path);
    return path;
  }
}

async function scenarioSmoke(ctx) {
  await ctx.navigate('start=earth');
  let state = await ctx.state();
  ctx.check('flight started', state.started === true);
  ctx.check('Earth orbit start is nearest Earth', state.nearest.key === 'earth', state.nearest.key);
  ctx.check('3D canvas present', await ctx.evaluate(`!!document.querySelector('#viewport canvas')`));
  ctx.check('EZ lists every catalog body', await ctx.evaluate('EZ.bodies.length') === worldKeys.length, String(worldKeys.length));
  ctx.check('EZ lists expeditions', await ctx.evaluate('EZ.expeditions.length') === expeditions.length, String(expeditions.length));
  await sleep(2500);
  state = await ctx.state();
  ctx.check('render loop alive', state.fps > 0.5, 'fps=' + state.fps.toFixed(1) + ' (headless software rendering; not representative of GPU performance)');
  await ctx.shot('smoke-earth.png');
  state = await ctx.evaluate('EZ.start("iss")');
  ctx.check('ISS start begins docked', state.dockingPhase === 'docked', String(state.dockingPhase));
  await ctx.shot('smoke-iss.png');
  state = await ctx.evaluate('EZ.key("f")');
  ctx.check('F starts undocking', state.dockingPhase === 'undocking', String(state.dockingPhase));
  state = await ctx.evaluate('EZ.skipDocking()');
  ctx.check('skipDocking finishes undocking', !state.dockingPhase, String(state.dockingPhase));
  ctx.check('no page errors recorded by EZ', state.errors.length === 0, state.errors.join(' | '));
}

async function scenarioGoto(ctx, key) {
  await ctx.navigate('start=earth&body=' + key);
  const state = await ctx.waitFor(
    candidate => candidate.viewingBody === key && !candidate.destination,
    120000,
    'guided arrival at ' + key,
  );
  ctx.check('arrival holds at ' + key, !state.destination, JSON.stringify({ destination: state.destination, viewingBody: state.viewingBody }));
  ctx.check('cruise speed reset on arrival', state.cruiseSpeedKmH === (key === 'iss' ? 7 : galaxyKeys.includes(key) ? 1e11 * 299792.458 * 3600 : 1000), String(state.cruiseSpeedKmH) + ' km/h');
  await ctx.shot('goto-' + key + '.png');
}

async function scenarioLand(ctx, key) {
  await ctx.navigate('start=earth');
  const landExpression = 'EZ.landAt(' + JSON.stringify(key) + ', ' + JSON.stringify(dryLandings[key] ?? {}) + ')';
  let state = await ctx.evaluate(landExpression);
  ctx.check('ship landed on ' + key, state.contactBody === key, String(state.contactBody));
  await ctx.shot('land-' + key + '.png');
  state = await ctx.evaluate(`EZ.key('g')`);
  ctx.check('G steps out on foot', state.onFoot === true);
  const walkTargetKm = 0.004;
  let walkedBefore = state.walkedKm;
  let walkedSeconds = 0;
  state = await ctx.holdUntil('EZ.hold(["w"], 2)', (candidate) => {
    walkedSeconds += 2;
    return candidate.walkedKm - walkedBefore >= walkTargetKm;
  }, 90000, 'walking ' + walkTargetKm + ' km');
  const walked = state.walkedKm - walkedBefore;
  ctx.check('W walks forward', walked >= walkTargetKm, walked.toFixed(4) + ' km in ' + walkedSeconds + ' s of holds');
  state = await ctx.evaluate(`EZ.key(' ')`);
  ctx.check('Space jump keeps the player on foot', state.onFoot === true);
  walkedBefore = state.walkedKm;
  let sprintSeconds = 0;
  state = await ctx.holdUntil('EZ.hold(["w"], 2, { sprint: true })', (candidate) => {
    sprintSeconds += 2;
    return candidate.walkedKm - walkedBefore >= walkTargetKm;
  }, 90000, 'sprinting ' + walkTargetKm + ' km');
  const sprinted = state.walkedKm - walkedBefore;
  ctx.check('Shift sprints faster than walking', sprinted / sprintSeconds > (walked / walkedSeconds) * 1.4,
    'walk ' + (walked / walkedSeconds * 1000).toFixed(2) + ' m/s-hold, sprint ' + (sprinted / sprintSeconds * 1000).toFixed(2) + ' m/s-hold');
  state = await ctx.evaluate(`EZ.key('g')`);
  ctx.check('G boards the parked ship', !state.onFoot && state.contactBody === key);
  const altitudeBefore = await ctx.evaluate('EZ.bodyInfo(' + JSON.stringify(key) + ').altitudeKm');
  state = await ctx.holdUntil(`EZ.hold(['w'], 3)`,
    candidate => !candidate.contactBody && !candidate.liftoffBody && candidate.nearest.key === key && candidate.nearest.altitudeKm > 0.02,
    90000, 'liftoff from ' + key);
  const altitudeAfter = await ctx.evaluate('EZ.bodyInfo(' + JSON.stringify(key) + ').altitudeKm');
  ctx.check('W lifts off after touchdown', altitudeAfter > altitudeBefore,
    altitudeBefore.toFixed(3) + ' km -> ' + altitudeAfter.toFixed(3) + ' km');
  await ctx.shot('land-' + key + '-liftoff.png');
}

async function scenarioExpedition(ctx, id) {
  await ctx.navigate('start=earth');
  let state = await ctx.evaluate('EZ.startExpedition(' + JSON.stringify(id) + ')');
  ctx.check('expedition started', state.expedition?.id === id, state.expedition?.name ?? 'none');
  await ctx.shot('expedition-' + id + '-start.png');
  for (let guard = 0; guard < 16; guard++) {
    state = await ctx.state();
    if (!state.expedition || state.expedition.complete) break;
    const step = state.expedition.step;
    if (!step) break;
    const stepIndex = state.expedition.stepIndex;
    const advanced = candidate => !!candidate.expedition
      && (candidate.expedition.stepIndex !== stepIndex || candidate.expedition.complete);
    if (state.destination !== step.body && state.viewingBody !== step.body && state.contactBody !== step.body) {
      await ctx.evaluate('EZ.flyToStep()');
      await ctx.waitFor(candidate => candidate.viewingBody === step.body && !candidate.destination, 120000, 'guidance to ' + step.body);
    }
    if (step.kind === 'walk') {
      state = await ctx.evaluate(`EZ.key('g')`);
      ctx.check('step ' + (stepIndex + 1) + ' steps out to walk', state.onFoot === true);
      state = await ctx.holdUntil(`EZ.hold(['w'], 2, { sprint: true })`, advanced, 90000, 'walk step ' + (stepIndex + 1));
    } else {
      await ctx.evaluate('EZ.teleportToSite()');
      await ctx.evaluate('EZ.aimAtSite()');
      await ctx.evaluate('EZ.setCruise(' + (step.kind === 'flyby' ? 72000 : 36000) + ')');
      state = await ctx.holdUntil(`EZ.hold(['w'], 2)`, advanced, 120000, step.kind + ' step ' + (stepIndex + 1));
    }
    ctx.check('step ' + (stepIndex + 1) + ' completes (' + step.kind + ' at ' + step.body + ')',
      advanced(state), JSON.stringify(state.expedition?.step ?? null));
  }
  state = await ctx.state();
  ctx.check('expedition complete', state.expedition?.complete === true, state.expedition?.name ?? 'cleared');
  await ctx.shot('expedition-' + id + '-final.png');
}

function planScenarios(specs) {
  const planned = [];
  for (const spec of specs) {
    const separator = spec.indexOf(':');
    const kind = separator < 0 ? spec : spec.slice(0, separator);
    const value = separator < 0 ? '' : spec.slice(separator + 1);
    if (kind === 'smoke' && !value) planned.push({ name: 'smoke', run: ctx => scenarioSmoke(ctx) });
    else if (kind === 'goto' && value) {
      for (const key of value.split(',')) {
        if (!worldKeys.includes(key) && key !== 'iss' && !galaxyKeys.includes(key)) throw new Error('Unknown goto body "' + key + '". Bodies: ' + [...worldKeys, 'iss', ...galaxyKeys].join(', '));
        planned.push({ name: 'goto:' + key, run: ctx => scenarioGoto(ctx, key) });
      }
    } else if (kind === 'land' && value) {
      if (!worldKeys.includes(value)) throw new Error('Unknown land body "' + value + '". Bodies: ' + worldKeys.join(', '));
      planned.push({ name: 'land:' + value, run: ctx => scenarioLand(ctx, value) });
    } else if (kind === 'expedition' && value) {
      if (!expeditions.some(entry => entry.id === value)) throw new Error('Unknown expedition "' + value + '". Expeditions: ' + expeditions.map(entry => entry.id).join(', '));
      planned.push({ name: 'expedition:' + value, run: ctx => scenarioExpedition(ctx, value) });
    } else throw new Error('Unknown scenario "' + spec + '". Run with --help for the list.');
  }
  return planned;
}

let options;
try {
  options = parseArgs(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exit(2);
}

if (options.help || (!options.eval && options.scenarios.length === 0)) {
  console.log(usage());
  process.exit(options.help ? 0 : 2);
}

let planned = [];
try {
  planned = options.eval ? [{ name: 'eval', run: async (ctx) => {
    await ctx.navigate('start=' + (options.start ?? 'earth') + (options.body ? '&body=' + options.body : ''));
    if (options.wait) await sleep(options.wait);
    const result = await ctx.evaluate(options.eval);
    console.log(JSON.stringify(result, null, 2));
    const state = await ctx.state().catch(() => null);
    ctx.check('eval completed', true);
    ctx.check('no page errors recorded by EZ', !state || state.errors.length === 0, state?.errors.join(' | ') ?? '');
    if (options.shot) await ctx.shot(basename(options.shot));
  } }] : planScenarios(options.scenarios);
} catch (error) {
  console.error(error.message);
  process.exit(2);
}

const outdir = resolve(options.outdir ?? join(root, 'test-results'));
mkdirSync(outdir, { recursive: true });
const readyTimeoutMs = options.timeout ?? 90000;

let serverChild = null;
let chromeChild = null;
let userDataDir = null;
const report = { startedAt: new Date().toISOString(), scenarios: [] };
let allPass = true;

try {
  let base = options.base?.replace(/\/$/, '');
  if (!base) {
    const port = await freePort();
    base = 'http://127.0.0.1:' + port;
    serverChild = spawn(process.execPath, [join(root, 'serve.mjs')], {
      env: { ...process.env, EZUNIVERSUM_PORT: String(port) },
      stdio: 'ignore',
    });
    await waitForHttp(base + '/', 30000);
  }
  report.baseUrl = base;

  const chrome = findChrome(options.chrome);
  if (!chrome) throw new Error('No Chrome or Chromium executable found. Install Playwright Chromium or pass --chrome <path> (or set EZ_CHROME).');
  report.chrome = chrome;
  const debugPort = await freePort();
  userDataDir = mkdtempSync(join(tmpdir(), 'ez-browser-test-'));
  const headlessFlag = basename(chrome).toLowerCase().includes('headless') ? [] : ['--headless=new'];
  chromeChild = spawn(chrome, [
    ...headlessFlag,
    '--remote-debugging-port=' + debugPort,
    '--user-data-dir=' + userDataDir,
    '--window-size=1280,800',
    '--no-first-run',
    '--no-default-browser-check',
    '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage',
    'about:blank',
  ], { stdio: 'ignore' });
  const client = await connectCdp(debugPort, 30000);
  report.viewport = { width: 1280, height: 800 };

  const consoleErrors = [];
  const exceptions = [];
  client.on('Runtime.consoleAPICalled', (params) => {
    if (params.type === 'error') {
      consoleErrors.push((params.args ?? []).map(arg => arg.value ?? arg.description ?? '').join(' '));
    }
  });
  client.on('Runtime.exceptionThrown', (params) => {
    const detail = params.exceptionDetails;
    exceptions.push(detail?.exception?.description || detail?.text || 'Unknown page exception');
  });

  await client.call('Page.enable');
  await client.call('Runtime.enable');
  await client.call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

  for (const scenario of planned) {
    const checks = [];
    const screenshots = [];
    const consoleBefore = consoleErrors.length;
    const exceptionsBefore = exceptions.length;
    const ctx = new Context(client, base, outdir, readyTimeoutMs, checks, screenshots, consoleErrors, exceptions);
    const startedAt = Date.now();
    let failure = '';
    console.log(scenario.name);
    try {
      await scenario.run(ctx);
    } catch (error) {
      failure = error.message;
      console.log('  FAIL ' + failure.split('\n')[0]);
      await ctx.shot('failure-' + scenario.name.replace(/[^a-z0-9-]+/gi, '-') + '.png').catch(() => null);
    }
    const scenarioExceptions = exceptions.slice(exceptionsBefore);
    if (scenarioExceptions.length) failure = (failure ? failure + '; ' : '') + scenarioExceptions.length + ' page exception(s)';
    const pass = !failure && checks.every(check => check.pass);
    if (!pass) allPass = false;
    report.scenarios.push({
      name: scenario.name,
      pass,
      failure: failure || null,
      checks,
      screenshots,
      consoleErrors: consoleErrors.slice(consoleBefore),
      exceptions: scenarioExceptions,
      durationMs: Date.now() - startedAt,
    });
    console.log((pass ? 'PASS ' : 'FAIL ') + scenario.name + ' (' + ((Date.now() - startedAt) / 1000).toFixed(1) + ' s)');
  }
  client.close();
} catch (error) {
  allPass = false;
  report.setupFailure = error.message;
  console.error('Setup failed: ' + error.message);
} finally {
  if (chromeChild) chromeChild.kill();
  if (serverChild) serverChild.kill();
  if (userDataDir) {
    await sleep(400);
    try {
      rmSync(userDataDir, { recursive: true, force: true });
    } catch (error) {
      void error;
    }
  }
}

report.pass = allPass;
writeFileSync(join(outdir, 'report.json'), JSON.stringify(report, null, 2));
console.log('Report: ' + join(outdir, 'report.json'));
process.exit(allPass ? 0 : 1);
