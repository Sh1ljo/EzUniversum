# EzUniversum

To add a playable planet, follow [Add a planet with terrain](docs/ADDING-WORLDS.md).

A Three.js flight simulator above Earth with the Sun, all eight planets, Ceres, Pluto, Halley's Comet, and 21 moons as reachable destinations. The bodies are placed in their orbits for the day you play.

Run `node serve.mjs` from this directory and open http://127.0.0.1:4173. The `dist` directory is the static site source. It includes the images and Three.js runtime and needs no install or build step.

AI agents can playtest the game headlessly: `node scripts/browser-test.mjs smoke` (plus `goto:`, `land:` and `expedition:` scenarios) drives the real game in Chromium, and loading with `?test=1` exposes a `window.EZ` test API. See [Agent testing](docs/AGENT-TESTING.md) for controls, body keys, expedition ids, and the full API.

Choose a **Start location** and press **Start flight**. By default the Pathfinder starts latched to an ISS docking adapter. Drag to orbit the docked ship. Press F or choose **Undock** to lift off and ease forward. To dock again, press F or choose **Auto-dock**. The ship lines itself up and docks. Press X or choose **Skip sequence** during docking or undocking to finish immediately. Press B to switch views near a berth. You can also start in a planetary orbit, at the overview of a galaxy, or orbiting a supermassive black hole. Hold W or S to fly forward or backward and A or D to move sideways. Click and drag to steer. Hold Q or E to roll using the wing thrusters. Scroll to adjust cruise speed. V switches between ship and cockpit views, and R returns the ship to its chosen start.

Choose **Go To** in the left navigation and select the Sun, a planet, Ceres, Pluto, a moon, or the International Space Station under Earth. Follow the arrow yourself or press the destination button at the bottom of the screen for guided travel. The bar tracks progress across trips of about 2 to 15 seconds, including the initial turn. The ship accelerates with warping stars, banks around intervening bodies, and slows as it reaches the destination. At the ISS, it matches the station’s orbit just outside Port 1 and offers **Auto-dock** on arrival. At planetary destinations, cruise speed resets to 1,000 km/h for manual approach. Fly down to land on Mercury, Venus, Earth, Mars, Ceres, Pluto, or any listed moon. Thrust holds your altitude within 5 km of the ground, so you can fly low. To land, point the nose at least 20° down and hold W, or release thrust. The ship slows automatically on final approach. The giant planets hold the ship above their clouds. After touchdown, release thrust, then hold W to rise clear and fly forward. **Encyclopedia** opens the field guide for the celestial body nearest the ship; **All bodies** lists every entry by star system with filters, folded moon lists, and search. It follows that body as the nearest one changes and shows live distance and light time; choosing another body pins the entry until you press **Follow nearest**, and each entry links to the expeditions that visit it.

Open **Expeditions** to land Apollo 11 at Tranquility Base, pass Pluto and Charon with New Horizons, bring Huygens down on Titan, or set Curiosity down in Gale Crater. Choose **Dawn at Ceres** for a fictional touchdown in Occator Crater based on Dawn’s orbital survey. Later additions include Venera 9’s landing on Venus, Pathfinder and Sojourner on Mars, Cassini’s dive through Enceladus’s plume, and Galileo’s low passes over Europa’s chaos terrain and Pwyll crater. Amber markers guide the manual sections. Completion appears in each destination’s Encyclopedia entry.

Fly down from Earth orbit to see hills, mountains, and shallow water along the coast. Explore volcanic highlands on Mars and Venus or cratered terrain on the Moon and Mercury. On Pluto, descend into Sputnik Planitia and explore the ice under a thin blue haze. Europa has ice ridges and Titan has dune fields. After landing on solid ground, press G to step out, WASD to walk, hold Shift to sprint, press Space to jump, and G again to board.

The simulation uses Newtonian gravity, with a pseudo-relativistic pull and ray-traced gravitational lensing at Sagittarius A*, and supports fictional cruise speeds up to 10¹²c, fast enough to leave the Milky Way, with automatic slowdown when the flight path leads into a body. See the [flight guide and data sources](docs/DOCUMENTATION.md) for units and model assumptions, and the [architecture guide](docs/ARCHITECTURE.md) for the code layout.

## Deployment

`dist` is a complete static site. Publish `ezuniversum/dist` with no build command and no install step. It needs no server code, environment variables, or database: expedition progress stays in the player's browser. All paths are relative, so it also works under a sub-path such as `/EzUniversum/`.

- **Cloudflare Workers:** connect the repository and keep the default deploy command, `npx wrangler deploy`. `wrangler.jsonc` in the repository root points to `ezuniversum/dist`; its `name` must match the Worker's name in the dashboard.
- **Netlify and Cloudflare Pages:** set the publish directory to `ezuniversum/dist`. `dist/_headers` sets the cache headers.
- **Vercel:** set the root directory to `ezuniversum`. `vercel.json` points to `dist`.
- **Other hosts:** serve HTML, JavaScript, CSS, and JSON with `Cache-Control: max-age=0, must-revalidate`. File names carry no version, so a longer lifetime can mix old and new modules after an update.
- **Compression:** let the host compress HTML, JavaScript, CSS, JSON, and SVG. Terrain files are already packed and must be served as they are, without a `Content-Encoding` header.
- **Changing the domain:** the live address is https://ezuniversum.gabyshiljo.workers.dev/. Social networks need absolute addresses, so update `og:url` and `og:image` in `dist/index.html` when it changes. The button in `dist/404.html` leads to `/`; adjust it when hosting under a sub-path.

The first visit downloads about 43 MB. Browsers need WebGL 2 and `DecompressionStream`: Chrome or Edge 80, Firefox 113, Safari 16.4, or newer.

## Credits

- [NASA Blue Marble with Topography](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography/) and [NASA Black Marble](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/)
- Earth terrain from [GMT's SRTM15+ relief grid](https://www.generic-mapping-tools.org/remote-datasets/earth-relief.html) and [Natural Earth ocean polygons](https://www.naturalearthdata.com/downloads/10m-physical-vectors/)
- [NASA SVS CGI Moon Kit](https://svs.gsfc.nasa.gov/4720/) LROC natural-color imagery and LOLA elevation, and [NASA SVS Deep Star Maps 2020](https://svs.gsfc.nasa.gov/4851/)
- New Horizons maps from NASA, Johns Hopkins University Applied Physics Laboratory, and Southwest Research Institute. Pluto uses the [NASA color mosaic](https://science.nasa.gov/resource/pluto-global-color-map/). Charon uses the [USGS LORRI and MVIC mosaic](https://astrogeology.usgs.gov/search/map/charon_new_horizons_lorri_mvic_global_mosaic_300m) with an approximate red polar tint. Each map reconstructs unobserved terrain using samples from its own resolved hemisphere.
- Ceres uses the Dawn Framing Camera [clear-filter mosaic](https://dawngis.dlr.de/data/Ceres/mosaic_ceres.php) and [stereo terrain model](https://dawngis.dlr.de/data/Ceres/dtm_ceres.php) from NASA/JPL-Caltech/UCLA/MPS/DLR/IDA.
- [JPL approximate positions of the planets](https://ssd.jpl.nasa.gov/planets/approx_pos.html) and [NASA planet facts](https://science.nasa.gov/solar-system/planets/)
- Mars and Jupiter satellite imagery from NASA, JPL-Caltech and USGS Astrogeology. The Galilean moons include Galileo and Voyager observations, with USGS mosaics on Io and Ganymede. [Mars satellite mosaics](https://maps.jpl.nasa.gov/tmaps/mars.html) · [USGS Jupiter satellite inventory](https://fdp.astrogeology.usgs.gov/fdp/jupiter/) · [NASA 3D Resources](https://github.com/nasa/NASA-3D-Resources)
- Cassini maps of Saturn’s icy moons by Paul Schenk, Lunar and Planetary Institute, from NASA/JPL/Space Science Institute observations (PIA18434–PIA18439). Titan uses the calibrated near-infrared Cassini ISS mosaic (PIA22770). [Icy satellite maps](https://www.lpi.usra.edu/icy_moons/saturn/saturn_tour/) · [Titan mosaic and credits](https://science.nasa.gov/resource/titan-mosaic-the-surface-under-the-haze/)
- Voyager 2 imagery of the Uranian satellites and Triton from NASA/JPL-Caltech, USGS, and the Lunar and Planetary Institute. Unobserved regions blend into approximate terrain. [JPL Uranian satellite maps](https://space.jpl.nasa.gov/tmaps/uranus.html) · [Triton PIA18668](https://science.nasa.gov/resource/map-of-triton/)
- [JPL Horizons](https://ssd.jpl.nasa.gov/horizons/) moon state vectors and [JPL satellite physical parameters](https://ssd.jpl.nasa.gov/sats/phys_par/)
- [Three.js r180](https://github.com/mrdoob/three.js/tree/r180)
- The ISS model uses [NASA/JSC's exterior model](https://science.nasa.gov/3d-resources/international-space-station-iss-d-igoal/) and the [NASA station gallery](https://www.nasa.gov/international-space-station/space-station-gallery/) as visual references.
- [Solar System Scope](https://www.solarsystemscope.com/textures/) planet, Saturn ring, and cloud imagery under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The clouds are packed in the [Three.js Earth example](https://github.com/mrdoob/three.js/blob/r180/examples/textures/planets/earth_bump_roughness_clouds_4096.jpg) and used as a cloud-density map
