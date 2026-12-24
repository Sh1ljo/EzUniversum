# Agent testing guide

Everything an AI agent needs to playtest EzUniversum without a human at the keyboard. Two layers exist:

1. **Browser layer (this guide)** — the real game in a real browser: launch screen, keyboard/mouse controls, rendering, HUD, docking, expeditions, walking. Driven either by the bundled CDP runner script (no dependencies, works from a plain shell) or by any browser-control tool (Playwright, Puppeteer, built-in browser) through the `window.EZ` test API.
2. **Node layer** — `node --test tests/*.test.mjs` covers flight physics, terrain contact, walking and liftoff simulation, and a full physics-level playthrough of every expedition. It cannot see rendering, the launch screen, or key handling. Run both layers for a serious test report.

Rule of thumb: if the question is "does the math/state work", use Node tests. If the question is "can a player actually do this in the game", use the browser layer.

## Quick start

From the project directory (`ezuniversum/`):

```sh
node scripts/browser-test.mjs smoke
node scripts/browser-test.mjs goto:moon,mars,titan
node scripts/browser-test.mjs land:mars
node scripts/browser-test.mjs expedition:apollo-11 expedition:cassini-enceladus
node scripts/browser-test.mjs --eval "EZ.state()"
```

The runner spawns `serve.mjs` on a free loopback port, launches headless Chromium (Playwright cache first, then system Chrome/Edge/Chromium; override with `--chrome <path>` or `EZ_CHROME`), and drives the page over the Chrome DevTools Protocol. No `npm install` is needed; Node >= 22 is required (global `WebSocket` and `fetch`).

It writes screenshots and `report.json` into `test-results/` and exits `0` only when every check in every scenario passes. Page exceptions fail the scenario; console errors are recorded in the report. Running with no arguments (or `--help`) prints the scenario list.

With a browser-control tool instead: start the server (`node serve.mjs`, default http://127.0.0.1:4173, `EZUNIVERSUM_PORT` overrides), open the URL with `?test=1`, wait for `window.EZ && EZ.state().started`, then call the API below. Screenshots come from the browser tool.

## Test mode: URL parameters

The game behaves normally unless the URL carries `?test=1` (any value works). In test mode:

- The launch screen is skipped: the flight starts automatically at the chosen start location (no showcase rotation, no "Start flight" click).
- `window.EZ` (see API below) is installed. Without `?test`, `EZ` does not exist.
- Uncaught errors and unhandled rejections are collected into `EZ.state().errors`.

Parameters (all optional, combinable):

| Parameter | Values | Effect |
| --- | --- | --- |
| `test` | any | Enables test mode |
| `start` | a start-location key (below) | Where the ship begins. Default: `iss` |
| `body` | a body key or `iss` | Immediately start guided travel there on load |
| `expedition` | an expedition id (below) | Start that expedition on load and fly to its first step (unless docked at the ISS; then undock first with `EZ.undock()` and call `EZ.flyToStep()`) |

Examples:

- `http://127.0.0.1:4173/?test=1&start=earth&body=moon` — Earth orbit, guided trip to the Moon begins at once.
- `http://127.0.0.1:4173/?test=1&start=mars` — Mars orbit start.
- `http://127.0.0.1:4173/?test=1&start=earth&expedition=curiosity` — Curiosity expedition guidance begins.

## Controls (player-facing)

The same controls real players use. In test mode prefer `EZ.hold()` / `EZ.key()` (they run the same handlers/state), but browser tools can also send real key events; both paths are exercised.

| Input | Action |
| --- | --- |
| Hold W / S | Forward / reverse thrust |
| Hold A / D | Lateral thrust left / right |
| Click and drag | Steer (pitch/yaw); orbit the ship while docked |
| Hold Q / E | Roll left / right |
| Mouse wheel | Cruise speed up/down; one step past 10¹²c selects Auto |
| V | Ship view / cockpit view |
| F | Undock, or auto-dock when the docking prompt shows |
| X | Finish the active docking/undocking sequence immediately |
| B | Rear/forward docking view near an ISS berth |
| G | Step out on foot after landing (needs terrain), or board again |
| WASD on foot, hold Shift | Walk; Shift sprints |
| Space on foot | Jump |
| R | Reset to the chosen start |
| I | Encyclopedia panel |
| On-screen Go To / Expeditions / Controls buttons | Destination picker, expedition panel, help dialog |

Touch devices get on-screen buttons instead (`#touch-thrust`, `#touch-reverse`, `#touch-roll-left`, `#touch-roll-right`, `#touch-slower`, `#touch-faster`, `#touch-step-out`, `#touch-board`, `#touch-sprint`, `#touch-jump`). To test them, emulate a mobile device with touch before loading the page and send real touch events. HUD hints then name the buttons rather than the keys, so match on state, not on hint text.

Flight notes that matter for tests: thrust holds altitude within 5 km of the ground on landable bodies; to land, point the nose at least 20° down and hold W, or release thrust and let gravity take you down. After touchdown, release thrust, then hold W to lift off. Guided trips take 1.4–10 s of simulation travel time plus up to about 3.8 s for the initial turn and up to about 4.6 s for a sunlit swing (Go To Milky Way and Go To Large Magellanic Cloud travel for 14 s), and reset cruise speed to 1,000 km/h on arrival (7 km/h at the ISS). Full details: [Flight guide](DOCUMENTATION.md).

## Start locations

`iss` (docked at the ISS, default), plus one orbit start per `orbit` body in the catalog: `mercury`, `venus`, `earth`, `mars`, `ceres`, `jupiter`, `saturn`, `uranus`, `neptune`, `pluto`, `halley`, `proxima-b`, `trappist-1b`, `trappist-1e`, `trappist-1f`, `hd-189733b`, `lhs-1140b`, `k2-18b`, `barnard-b`, `toi-700d`, `kepler-186f`, `pegasi-51b`, `gj-1214b`, `gliese-12b`, `l-98-59b`, and five deep-space starts: `milky-way` (held at rest at the galaxy overview viewpoint, 140,000 light-years from the center, as after Go To Milky Way), `magellanic-cloud` (held at rest 40,000 light-years beyond the Large Magellanic Cloud, with the Milky Way behind it), `sombrero-galaxy` (held at rest 72,000 light-years from the Sombrero Galaxy, 8° above its disk), `sombrero-core` (a tangential orbit around its black hole at twice the disk's outer radius, about 590 AU from the center) and `sgr-a` (a tangential orbit around Sagittarius A* at twice the accretion disk's outer radius, about 2.5 AU). Planetary starts are tangential circular orbits at 3.1 radii on the side facing their star (Saturn: outside the rings). `EZ.starts` lists them live, in the launch picker's order. `k2-141b`, `cancri-55e`, `wasp-76b`, `gj-367b`, `wasp-39b`, `tres-2b`, `ltt-9779b` and `kelt-9b` are the orbiting bodies with no orbit start (`orbitStart: false`): at 3.1 radii their star's pull overwhelms the planet's, so no stable start orbit exists there — reach them with Go To instead.

## Bodies

Keys are the catalog keys in `dist/worlds.json`. Terrain bodies can be landed on and walked on; stars, giant planets and the black holes only hold the ship above their surface, clouds or event horizon. `EZ.bodies` lists keys, `EZ.destinations` adds `iss`, `milky-way`, `magellanic-cloud` and `sombrero-galaxy` (galaxy overview viewpoints, not bodies), and `EZ.bodyInfo(key)` returns live radius, distance, altitude, and surface flags for any body. Exoplanets list their host star in the Parent column.

`positionKm` and `bodyInfo().positionKm` are relative to the current world origin: Earth while in the solar system, otherwise the host star (or Sagittarius A*) of the system the ship is in. The origin moves when the ship stops in another system, or on a guided trip once the destination's star is the nearest one, so compare positions only within one system.

| Key | Name | Parent | Surface | Landable |
| --- | --- | --- | --- | --- |
| sun | Sun | - | - | no (surface hold) |
| mercury | Mercury | - | terrain, walkable | yes |
| venus | Venus | - | terrain, walkable | yes |
| earth | Earth | - | terrain, walkable | yes |
| moon | Moon | earth | terrain, walkable | yes |
| mars | Mars | - | terrain, walkable | yes |
| phobos | Phobos | mars | terrain, walkable | yes |
| deimos | Deimos | mars | terrain, walkable | yes |
| ceres | Ceres | - | terrain, walkable | yes |
| jupiter | Jupiter | - | - | no (cloud hold) |
| io | Io | jupiter | terrain, walkable | yes |
| europa | Europa | jupiter | terrain, walkable | yes |
| ganymede | Ganymede | jupiter | terrain, walkable | yes |
| callisto | Callisto | jupiter | terrain, walkable | yes |
| saturn | Saturn | - | - | no (cloud hold) |
| mimas | Mimas | saturn | terrain, walkable | yes |
| enceladus | Enceladus | saturn | terrain, walkable | yes |
| tethys | Tethys | saturn | terrain, walkable | yes |
| dione | Dione | saturn | terrain, walkable | yes |
| rhea | Rhea | saturn | terrain, walkable | yes |
| titan | Titan | saturn | terrain, walkable | yes |
| iapetus | Iapetus | saturn | terrain, walkable | yes |
| uranus | Uranus | - | - | no (cloud hold) |
| miranda | Miranda | uranus | terrain, walkable | yes |
| ariel | Ariel | uranus | terrain, walkable | yes |
| umbriel | Umbriel | uranus | terrain, walkable | yes |
| titania | Titania | uranus | terrain, walkable | yes |
| oberon | Oberon | uranus | terrain, walkable | yes |
| neptune | Neptune | - | - | no (cloud hold) |
| triton | Triton | neptune | terrain, walkable | yes |
| pluto | Pluto | - | terrain, walkable | yes |
| charon | Charon | pluto | terrain, walkable | yes |
| halley | Halley’s Comet | - | terrain, walkable | yes |
| proxima | Proxima Centauri | - | - | no (surface hold) |
| proxima-b | Proxima Centauri b | proxima | terrain, walkable | yes |
| trappist-1 | TRAPPIST-1 | - | - | no (surface hold) |
| trappist-1b | TRAPPIST-1 b | trappist-1 | terrain, walkable | yes |
| trappist-1e | TRAPPIST-1 e | trappist-1 | terrain, walkable | yes |
| trappist-1f | TRAPPIST-1 f | trappist-1 | terrain, walkable | yes |
| hd-189733 | HD 189733 | - | - | no (surface hold) |
| hd-189733b | HD 189733 b | hd-189733 | - | no (cloud hold) |
| k2-141 | K2-141 | - | - | no (surface hold) |
| k2-141b | K2-141 b | k2-141 | terrain, walkable | yes |
| lhs-1140 | LHS 1140 | - | - | no (surface hold) |
| lhs-1140b | LHS 1140 b | lhs-1140 | terrain, walkable | yes |
| k2-18 | K2-18 | - | - | no (surface hold) |
| k2-18b | K2-18 b | k2-18 | open water, not walkable | yes |
| cancri-55 | 55 Cancri | - | - | no (surface hold) |
| cancri-55e | 55 Cancri e | cancri-55 | terrain, walkable | yes |
| wasp-76 | WASP-76 | - | - | no (surface hold) |
| wasp-76b | WASP-76 b | wasp-76 | - | no (cloud hold) |
| barnard | Barnard's Star | - | - | no (surface hold) |
| barnard-b | Barnard's Star b | barnard | terrain, walkable | yes |
| gj-367 | GJ 367 | - | - | no (surface hold) |
| gj-367b | GJ 367 b | gj-367 | terrain, walkable | yes |
| toi-700 | TOI-700 | - | - | no (surface hold) |
| toi-700d | TOI-700 d | toi-700 | terrain, walkable | yes |
| kepler-186 | Kepler-186 | - | - | no (surface hold) |
| kepler-186f | Kepler-186 f | kepler-186 | terrain, walkable | yes |
| pegasi-51 | 51 Pegasi | - | - | no (surface hold) |
| pegasi-51b | 51 Pegasi b | pegasi-51 | - | no (cloud hold) |
| gj-1214 | GJ 1214 | - | - | no (surface hold) |
| gj-1214b | GJ 1214 b | gj-1214 | - | no (cloud hold) |
| wasp-39 | WASP-39 | - | - | no (surface hold) |
| wasp-39b | WASP-39 b | wasp-39 | - | no (cloud hold) |
| tres-2 | TrES-2 | - | - | no (surface hold) |
| tres-2b | TrES-2 b | tres-2 | - | no (cloud hold) |
| gliese-12 | Gliese 12 | - | - | no (surface hold) |
| gliese-12b | Gliese 12 b | gliese-12 | terrain, walkable | yes |
| l-98-59 | L 98-59 | - | - | no (surface hold) |
| l-98-59b | L 98-59 b | l-98-59 | terrain, walkable | yes |
| ltt-9779 | LTT 9779 | - | - | no (surface hold) |
| ltt-9779b | LTT 9779 b | ltt-9779 | - | no (cloud hold) |
| kelt-9 | KELT-9 | - | - | no (surface hold) |
| kelt-9b | KELT-9 b | kelt-9 | - | no (cloud hold) |
| r136a1 | R136a1 | - | - | no (surface hold) |
| woh-g64 | WOH G64 | - | - | no (surface hold) |
| sgr-a | Sagittarius A* | - | - | no (event horizon hold) |
| sombrero-core | Sombrero Black Hole | - | - | no (event horizon hold) |

The ISS is destination `iss` only (not a body): `EZ.goTo('iss')` rendezvouses and holds 32 m outside Port 1, then `EZ.autoDock()` docks.

## Expeditions

IDs and step shapes (`EZ.expeditions` lists them live with per-step kind/body/site/limits). Full site coordinates and mission text: [Expeditions in the flight guide](DOCUMENTATION.md#expeditions).

| ID | Steps |
| --- | --- |
| `apollo-11` | land within 20 km of Tranquility Base (Moon), then walk 60 m |
| `new-horizons` | flyby Pluto within 12,500 km altitude / 600 km of Sputnik Planitia, then Charon within 28,800 km / 400 km of north pole |
| `huygens` | descend below 1,270 km within 300 km of site (Titan), then land within 30 km |
| `curiosity` | descend below 125 km within 300 km of Gale Crater (Mars), land within 10 km of Bradbury Landing, walk 4.5 m |
| `dawn` | land within 8 km of Occator Crater marker (Ceres) |
| `venera-9` | descend below 50 km within 300 km (Venus), land within 20 km |
| `mars-pathfinder` | descend below 125 km within 300 km (Mars), land within 10 km, walk 8 m |
| `cassini-enceladus` | flyby within 50 km altitude / 100 km of south pole (Enceladus) |
| `galileo-europa` | flyby Europa within 300 km / 250 km of Conamara Chaos, then within 200 km / 250 km of Pwyll crater |

## The EZ test API

Installed only in test mode. All functions return `EZ.state()` (or a promise of it) unless noted. Unknown body/expedition/start keys throw an error listing the valid keys.

### Inspection

- `EZ.state()` — full snapshot: `started`, `start`, `positionKm`, `velocityKmS`, `speedKmH`, `cruiseSpeedKmH`, `autoCruise`, `orientation` (camera quaternion `[x,y,z,w]`, forward is −Z), `courseProgress` (0–1 during guided travel, 1 while holding at a destination), `nearest {key,name,altitudeKm}`, `destination` / `viewingBody` / `contactBody` / `landingBody` / `liftoffBody` (body keys or `iss`/null), `onFoot`, `walkedKm` (cumulative this flight), `shipView`, `rearView`, `dockingPhase` (`docked`/`undocking`/`capturing`/null), `target`, `expedition {id,name,stepIndex,steps,complete,walkedMeters,step{kind,body,site,task,rangeKm,altitudeKm,meters},site{distanceKm,altitudeKm}}`, `hud {status,objective,hint}` (the visible text lines), `fps` (frames in the last 2 s / 2), `errors` (collected page errors).
- `EZ.bodyInfo(key)` — `{key,name,type,parent,radiusKm,clearanceKm,landable,surface,distanceKm,altitudeKm,positionKm}` for one body, live.
- `EZ.bodies`, `EZ.starts`, `EZ.destinations`, `EZ.expeditions` — key/id lists (expeditions include step shapes).
- `EZ.errors` — the live error array.

### Flow control

- `await EZ.start(site?)` — start the flight, or restart at `site` when already started. Async because the ISS start loads the station model.
- `EZ.reset()` — R-key equivalent: back to the start location; also ends any expedition (completion records are kept).
- `await EZ.goTo(key)` — select a destination and begin guided travel (`iss` allowed). Arrival: `state.viewingBody === key` and `state.destination === null`.
- `EZ.cancel()` — cancel guided travel (any thrust key does the same in the real game).
- `await EZ.waitFor(predicate, timeoutSeconds = 30)` — poll `EZ.state()` until `predicate(state)` is true. `predicate` may also be one of `'arrived'`, `'landed'`, `'onFoot'`, `'guided'`, `'stepAdvanced'`, `'expeditionComplete'`. Throws with the last state JSON on timeout. Prefer this over fixed sleeps.
- `await EZ.traceCourse(key, {fps = 60, settleSeconds = 1.5})` — start guided travel to `key` (as `goTo`) and run the frame loop's flight and camera update synchronously at a fixed frame rate, without rendering, until arrival plus `settleSeconds`. Returns `{key, arrivalSeconds, maxTurnDegS, maxTurnDegSByPhase {align,travel,hold}, maxZoomPerSecond, maxOffTargetDegLate, viewingBody, frames[]}`; each frame holds `t`, `turnDegS` (camera rotation rate), `offTargetDeg` (angle between the view and the destination), `sizeDeg` (destination's apparent diameter), `distanceKm`, `phase` and `guided`. `maxZoomPerSecond` is the fastest growth of the apparent size in e-folds per second once the destination is over 0.05° across. Use it to check that guided travel is smooth independent of the page's frame rate: on current builds every Go To stays at or below 90°/s turning and about 8 e-folds/s zoom.
- `EZ.step(seconds)` — synchronously advance flight physics (same update function as the frame loop, 60 steps/s, no rendering). Unavailable while docking or on foot; timescaled flight below still applies to guided trips. Useful to fast-forward a guided trip or a gravity descent without waiting for frames.

### Input

- `await EZ.hold(keys, seconds, {sprint})` — hold thrust/walk keys (`'w'|'a'|'s'|'d'`, array) for a duration, then release (release also arms liftoff after touchdown, like lifting the finger in the real game). Cancels guidance, like a real key press. Throws during ISS docking phases. Waits wall-clock seconds while the simulation advances per rendered frame — under slow headless rendering the sim lags, so poll state in increments instead of one long hold when the outcome matters.
- `EZ.key(name)` — dispatch a real `keydown`+`keyup` pair through the game's keyboard handler (use for toggles: `'g'`, `'f'`, `'x'`, `'b'`, `'v'`, `'r'`, `'i'`, `' '`). Thrust happens on keydown only while held, so a tap of `'w'` does almost nothing by design; use `hold()` for thrust and walking.
- `EZ.steer(yawRadians, pitchRadians)` — yaw right / pitch up, relative to the current goal heading; cancels guidance like a drag. On foot it steers the walking view.
- `EZ.releaseAll()` — clear all held keys and roll keys, arm liftoff.
- `EZ.setCruise(kmh | 'auto')` — set manual cruise speed (clamped 1 km/h to 10¹²c) or Auto cruise (capped at 250c).

### Placement (test shortcuts)

- `EZ.teleportToBody(key, altitudeKm?)` — place the ship on the sunlit side of a body at radius + terrain max + altitude (default: one radius above the surface), zero velocity, nose on the body. Cancels guidance and any viewing hold.
- `EZ.hover(key, {altitudeKm, pitchDegrees, bearingDegrees, sunDegrees, latitude, longitude}?)` — hold the ship still above the local ground for screenshots (defaults: 1 km up, nose 10° below the horizon, facing north, Sun 45° from overhead). Give both `latitude` and `longitude` to choose the site; `sunDegrees` is then ignored. Thrust releases the hold.
- `EZ.aimAtBody(key)` — point the nose at a body's center.
- `EZ.landAt(key?, {latitude, longitude}?)` — place the ship just above the terrain (expedition site direction when an expedition step with a site is active, else the given coordinates, default 0°N 0°E), zero velocity, then let gravity settle it onto the surface. Throws if the body has no terrain or the ship settles elsewhere. For Earth pick dry-ground coordinates (walking is refused over ocean; the ship settles at sea level).
- `EZ.teleportToSite()` — place the ship at the current expedition step's guidance approach point (site overhead), zero velocity, nose on the site.
- `EZ.aimAtSite(alongHorizon?)` — point at the current expedition site (or along the horizon toward it, for beyond-horizon sites).

### Docking, walking, view, expeditions

- `EZ.undock()` / `EZ.autoDock()` — the F action (context-dependent).
- `EZ.skipDocking()` — the X action.
- `EZ.rearView()` — the B action.
- `EZ.toggleWalk()` — the G action (step out / board; no-op off terrain and on water).
- `EZ.jump()` — Space on foot.
- `EZ.view(bool?)` — set ship/cockpit view, or toggle with no argument.
- `EZ.startExpedition(id)` — start an expedition and fly to its first step (from the ISS it starts but waits; undock, then `EZ.flyToStep()`).
- `EZ.flyToStep()` — guidance to the current step's body/site ("Fly to" / "Guide to landing site" buttons).
- `EZ.stopExpedition()` — end the active expedition.

## Runner scenarios

`node scripts/browser-test.mjs <scenario>...` runs scenarios sequentially in one browser session, reloading the page per scenario:

| Scenario | What it proves |
| --- | --- |
| `smoke` | Game loads and starts, canvas renders, Earth-orbit and ISS starts, F undock, X skip, no EZ-recorded errors. Saves `smoke-earth.png`, `smoke-iss.png`. |
| `goto:<key>[,<key>...]` | Guided arrival at each body (or `iss`, `milky-way`, `magellanic-cloud`, `sombrero-galaxy`): arrival hold reached, cruise reset (1,000 km/h, 7 km/h for `iss`, 10¹¹c for the galaxies). Saves `goto-<key>.png` per body. |
| `land:<key>` | Settle on the surface, step out with G, walk with W, sprint beats walking pace, jump, board with G, lift off with W. Earth uses dry-ground coordinates (37.4N, 122.1W). Saves `land-<key>.png`, `land-<key>-liftoff.png`. |
| `expedition:<id>` | Full browser playthrough: start, guidance to each step's approach, manual descent/flyby with W, step-out and sprint-walk where required, completion flag. Saves start/final screenshots. |

Options: `--eval "<js>"` with `--start`, `--body`, `--wait <s>`, `--shot <file>` for ad-hoc probing; `--outdir`, `--chrome`, `--base <url>` (reuse a running server), `--timeout <s>` (page-load timeout, default 90).

Exit codes: `0` all scenarios pass, `1` a scenario failed or setup failed, `2` usage error. Per-check lines print as they run; `test-results/report.json` holds the machine-readable result (checks, screenshots, console errors, page exceptions, durations).

## Recipes

Guided arrival at a planet in a browser tool:

```js
await EZ.goTo('mars');
await EZ.waitFor(s => s.viewingBody === 'mars' && !s.destination, 60);
```

Land anywhere and walk:

```js
EZ.landAt('europa');
EZ.key('g');
await EZ.hold(['w'], 5, { sprint: true });
EZ.key('g');            // board
EZ.hold(['w'], 3);      // liftoff (poll airborne state on slow rendering)
```

Play an expedition step by hand after guidance:

```js
EZ.startExpedition('curiosity');
await EZ.waitFor(s => s.viewingBody === 'mars' && !s.destination, 60);
EZ.teleportToSite();
EZ.aimAtSite();
EZ.setCruise(36000);
await EZ.hold(['w'], 2);   // repeat while polling EZ.state().expedition.stepIndex
```

Test ISS docking manually: start at Earth orbit, `EZ.goTo('iss')`, wait for `viewingBody === 'iss'`, then `EZ.autoDock()`, wait for `dockingPhase === 'docked'`, `EZ.undock()`, `EZ.skipDocking()`.

Ad-hoc shell probing without writing a scenario:

```sh
node scripts/browser-test.mjs --start mars --body titan --wait 2 --shot probe.png --eval "EZ.bodyInfo('titan')"
```

## Caveats

- **Headless rendering is slow.** Software WebGL (SwiftShader) typically renders this scene at ~1–5 fps at 1280×800, and the frame loop clamps simulation dt to 0.25 s, so simulation time runs slower than wall clock. Fixed-duration holds may end mid-maneuver: poll `EZ.state()`/`EZ.waitFor()` in increments. `state.fps` under headless rendering says nothing about real GPU performance; measure frame times on real hardware per [the performance goals](GOALS.md).
- **Keep the page visible.** Browsers pause `requestAnimationFrame` in hidden tabs; a hidden test page will appear frozen while `EZ.step()` still works.
- **Body positions depend on the load date** (JPL ephemeris for the day you play). Tests must key off `EZ.state()`/`EZ.bodyInfo()`, never hard-coded positions.
- **Each run should use a fresh browser profile.** Completed expeditions persist in `localStorage`. The bundled runner always uses a fresh temporary profile; browser-tool sessions should clear site data or use a fresh context when completion state matters.
- **Earth walking needs dry ground.** `landAt('earth', {latitude, longitude})` over ocean settles the ship at sea level but refuses step-out. Use land coordinates. The substellar seas of `kepler-186f` and `lhs-1140b` cover 0°N 0°E and behave the same way.
- **Guided trips are timed simulation-travel** (1.4–10 s of travel plus the initial turn and any sunlit swing), not distance-constant: poll for arrival instead of sleeping a guessed duration.
- Loading takes a few seconds on real hardware, longer headless; wait for `EZ.state().started` rather than a fixed sleep after navigation.

## Reporting results

Report per scenario or check, never just "tested it":

```text
Result: PASS/FAIL — <one line per scenario>
Checks:
- <name>: ok/FAIL — <detail: values, step, body>
Evidence:
- Screenshots: test-results/<files>
- Report: test-results/report.json
- Page errors: <count and messages, or none>
Environment:
- Browser: <name/version or headless Chromium>, viewport 1280x800
- Mode: headless software rendering (fps ~N, not GPU-representative) or real GPU
- URL params used: ?test=1&start=...&body=... / expedition:...
State excerpt (on failure): <EZ.state() JSON, trimmed to relevant fields>
```

For visual judgments (lighting, terrain look, HUD legibility), attach the screenshot and say what is wrong in frame terms (which body, which side, which panel). For performance claims, attach measured frame times from real hardware; headless numbers are not evidence.

## Related

- [Flight guide](DOCUMENTATION.md) — controls, physics, expeditions, data sources.
- [Architecture](ARCHITECTURE.md) — module map, including where the test API and runner live.
- `node --test tests/*.test.mjs` — physics/logic layer.
