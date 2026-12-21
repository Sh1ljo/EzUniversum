# Working on EzUniversum

Read [docs/GOALS.md](docs/GOALS.md) first. The game must look good and run smoothly for anyone, so treat performance as a requirement for every change.

Read [docs/CODING.md](docs/CODING.md) for the no-comments rule and readability conventions, [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) to locate the relevant modules, and [docs/DOCUMENTATION.md](docs/DOCUMENTATION.md) for controls, physical units, data sources, and verification.

Edit the browser application directly in `dist/`. When changing physics or controls, update the corresponding flight guide and in-game help. When moving a responsibility between modules, update the architecture guide.

To playtest the game (expeditions, planets, landing, walking, docking) without a human at the keyboard, follow [docs/AGENT-TESTING.md](docs/AGENT-TESTING.md): it documents the `?test=1` URL scenarios, the `window.EZ` browser test API, and the dependency-free runner (`node scripts/browser-test.mjs smoke|goto:<body>|land:<body>|expedition:<id>`). When changing controls, body keys, expedition ids, or the test API, update that guide in the same change.
