---
name: ez-game-test
description: Playtest the EzUniversum space game (expeditions, planets, landing, walking, ISS docking, controls) in a real browser. Use whenever asked to test, playtest, verify, or check gameplay in this project — e.g. "test the expeditions", "check landing on Mars", "does Go To Titan work", "test movement".
---

# EzUniversum browser playtesting

Read `ezuniversum/docs/AGENT-TESTING.md` first. It is the canonical guide: test-mode URL parameters, the full controls table, every body key and expedition id, the complete `window.EZ` API reference, runner scenarios, recipes, caveats, and the report format. Do not rely on memory for keys or API details — the doc and `EZ.state()` are the source of truth.

Fastest path from a shell (project directory `ezuniversum/`):

```sh
node scripts/browser-test.mjs smoke
node scripts/browser-test.mjs goto:moon,mars
node scripts/browser-test.mjs land:europa
node scripts/browser-test.mjs expedition:apollo-11
node scripts/browser-test.mjs --eval "EZ.state()"
```

Physics/logic-only checks run headless in Node: `node --test tests/*.test.mjs`.

Rules that prevent false results:

- Always load the game with `?test=1`; `window.EZ` exists only then. Wait for `EZ.state().started === true` before acting.
- Poll `EZ.state()` / `EZ.waitFor(...)` for outcomes. Never sleep a guessed duration and assume arrival, touchdown, or liftoff happened.
- Headless software rendering is slow (~1–5 fps) and simulation time lags wall clock: use repeated short `EZ.hold(...)` increments with state polls, and never report headless fps as GPU performance.
- Use a fresh browser profile per run; completed expeditions persist in localStorage.
- Bodies move with the load date (ephemeris). Key every assertion off live `EZ.state()` / `EZ.bodyInfo(key)`, never hard-coded positions.
- Report per check with values (body, step, altitude, walked meters), screenshot paths, page errors, and the exact URL parameters used. Follow the report template in the guide.
