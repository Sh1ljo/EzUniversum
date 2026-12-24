# Add a planet with terrain

A planet is one entry in [dist/worlds.json](../dist/worlds.json). The simulator uses its key for physics, rendering, the launch picker, Go To, search, and the Encyclopedia. The same key selects the terrain to build.

## Try a rocky world

Add the following member inside the catalog's outer braces, separated from its neighbors by a comma. Aster is a fictional example.

```json
"aster": {
  "name": "Aster",
  "type": "Terrestrial planet",
  "radius": 2650,
  "gravitationalParameter": 28000,
  "orbit": { "distanceAU": 2.8, "longitudeDegrees": 110 },
  "pole": [270, 66.56],
  "rotationPeriod": 90000,
  "terrain": { "profile": "craters", "seed": 42 },
  "description": "A rocky world with pale crater rims and dark impact basins."
}
```

From the project directory, generate the assets with Python, NumPy, and Pillow installed.

```sh
python scripts/make-rocky-terrain.py --world aster
```

The command creates `surface.jpg`, `ground.jpg`, and `terrain.bin` in `dist/assets/worlds/aster/`. The seed makes the terrain reproducible. Run `node serve.mjs`, refresh the simulator, and select **Aster orbit** or search **Go To** for **Aster**. Fly down to land, then press **G** to walk.

## Choose a surface

| Terrain profile | Local features |
| --- | --- |
| `ridges` | Mountain ridges and rust-colored, rippled ground |
| `craters` | Impact bowls and raised rims in gray regolith |
| `volcanic` | Fractured plateaus and warm basalt |
| `scarps` | Escarpments and craters in weathered rock |
| `ice-ridges` | Paired ridges along sinuous fractures |
| `dunes` | Parallel, asymmetric dune crests |
| `frost` | Gently rolling plains with shallow troughs |

Set `terrain.groundColor` to an optional RGB triplet of integers from 0 to 255 to tint the generated surface textures. Set `terrain.groundTint` to `"map"` when the world has several kinds of ground, such as rock and ice. The close-range ground texture then keeps only its light-and-dark detail and takes its color from the globe map; use a neutral gray `groundColor` with it.

Set `terrain.ocean` to `"water"` or `"magma"` to flood every elevation at exactly 0 m. Water cannot be walked on and needs a `waterTint`, the linear RGB color of deep water. Magma glows and can be walked on.

An optional `atmosphere` draws the sky. A world with terrain uses these fields:

| Field | Meaning |
| --- | --- |
| `scale` | Outer radius of the shell divided by the body's radius |
| `depth` | Optical depth looking straight up; Earth uses 0.17 and Pluto 0.003 |
| `day` | Linear RGB color of the overhead daylight sky |
| `horizon` | Linear RGB color where the line of sight crosses the most air |
| `dusk` | Linear RGB color near sunrise and sunset |

A world without terrain uses `strength` for its limb glow instead of `depth` and `horizon`.

To give a spherical moon custom terrain, add or edit the `terrain` object in its catalog entry and run the same command with the moon's key. Its existing orbital map and tidally locked orientation carry over. Earth has a dedicated elevation and ocean format.

For measured topography, set `terrain.grid` to a raster filename and pass its directory after the command. The reader also needs Rasterio. It expects a complete 1440 × 720 pixel-registered grid covering −180° to 180° longitude and −90° to 90° latitude, with elevations in meters after applying the raster scale and offset. For example, `python scripts/make-rocky-terrain.py --world mars path/to/grids` rebuilds Mars from its cataloged elevation grid.

For your own globe imagery, save the equirectangular map as `dist/assets/worlds/<key>/surface.<ext>` and set `map` to its path relative to `dist/assets/`. Keep any higher-resolution `detailMap` in the same folder as `detail.<ext>`. With `map` present the generator produces the height grid and close-up ground texture. For a smooth planet, supply `map` and omit `terrain`. A catalog entry can also supply `description`, `facts` rows, `insight`, and an optional `source` URL for its generated Encyclopedia entry.

To pair painted imagery with matching relief, set `terrain.heightmap` to a 1,440 × 720 16-bit grayscale PNG, relative to the directory passed after the command. Rows run north to south and columns follow the globe map's longitude. Each sample stores meters plus the elevation offset. Rasterio is not needed for this format.

The global elevation grid packs meters into unsigned 16-bit samples with a default bias of 12,000 m. Set `terrain.elevationOffset` if a measured grid needs a different range, then rebuild the terrain binary. Ceres uses 30,000 m to retain its polar radii.

`terrain.bin` ships packed without loss, at about 40% of the raw size, and the browser unpacks it while loading. The generators write this format. To convert a raw big-endian grid from another tool, laid out as the globe grid followed by the local relief tile, run `node scripts/pack-terrain.mjs <raw grid> dist/assets/worlds/<key>/terrain.bin`. `scripts/terrain_codec.py` offers `pack_terrain` and `unpack_terrain` for Python tools.

## Physical units and placement

| Field | Meaning |
| --- | --- |
| `radius` | Spherical radius in kilometers |
| `gravitationalParameter` | GM in km³/s² |
| `orbit.distanceAU` | Radius of a circular orbit in the ecliptic plane, in astronomical units |
| `orbit.longitudeDegrees` | Heliocentric longitude at J2000, in degrees. The simulator advances it to the load date. |
| `pole` | North-pole right ascension and declination in degrees |
| `rotationPeriod` | Sidereal rotation in seconds. A negative value gives retrograde rotation. |

For a measured planetary orbit, copy the two-row `orbit` format from Mars. The first row contains the J2000 semimajor axis in AU, eccentricity, inclination, mean longitude, longitude of perihelion, and ascending-node longitude. Angles are in degrees. The second row gives their rates per Julian century. Standard satellites use `parent` and the seven-value `satelliteState` format used by Phobos. It contains the parent-relative ecliptic offset in kilometers at JD 2461378.5, the orbit normal, and the orbital period in Earth days.

## Add a star system outside the solar system

A star is placed by its sky position instead of an orbit, and its planets orbit it with `host`:

```json
"proxima": {
  "name": "Proxima Centauri",
  "type": "Red dwarf star",
  "radius": 107280,
  "gravitationalParameter": 16204000000,
  "landable": false,
  "clearance": 1500,
  "absoluteMagnitude": 15.53,
  "photosphere": [1, 0.52, 0.28],
  "sky": { "rightAscension": 217.42896, "declination": -62.67949, "distanceLy": 4.2465 }
},
"proxima-b": {
  "name": "Proxima Centauri b",
  "type": "Rocky exoplanet",
  "radius": 6490,
  "gravitationalParameter": 426500,
  "host": "proxima",
  "lockedTo": "proxima",
  "orbit": { "distanceAU": 0.04856, "periodDays": 11.1868, "longitudeDegrees": 210 },
  "map": "worlds/proxima-b/surface.png",
  "terrain": { "profile": "volcanic", "seed": 2016 }
}
```

| Field | Meaning |
| --- | --- |
| `sky` | J2000 right ascension and declination in degrees, and distance from the Sun in light-years. An optional `galaxy` name, for a star outside the Milky Way, appears beside the star's name in the location readout |
| `absoluteMagnitude` | Absolute visual magnitude; sets the star's point brightness and the light its planets reflect |
| `photosphere` | Linear RGB tint of the star's surface and corona; derive it from the effective temperature as described in the flight guide |
| `activity` | Optional magnetic activity from 0 (Sun-like) to 1 (flare-prone red dwarf); spreads and enlarges starspots and adds flares |
| `host` | The star a planet orbits. The planet must also be `lockedTo` its host. |
| `orbit.periodDays` | Orbital period in Earth days, required with `host` |

A body with `"landable": false` needs a `clearance` of at least 1,000 km, the distance above its radius where the ship holds. The planet's orbit is circular and edge-on as seen from the Sun. `longitudeDegrees` is its phase at J2000, measured from the point between the star and the Sun. To paint the globe, add a painter to `scripts/make-exoplanet-maps.mjs`. It receives a unit direction with +x toward the star and returns red, green and blue from 0 to 255 plus the elevation in meters. Point `map` and `detailMap` at `worlds/<key>/surface.webp` and `detail.webp`. For a landable planet, add `"heightmap": "<key>/heightmap.png"` and `"groundTint": "map"` to its `terrain`. Then run `node scripts/make-exoplanet-maps.mjs <key>` and `python scripts/finish-exoplanet-maps.py <key>`. You can also supply your own `map` and run `make-rocky-terrain.py --world <key>` for generated terrain. Each star with a `sky` position becomes an anchor for the floating world origin, so its planets can be landed on and walked on at full precision. The Encyclopedia lists the planets in the row under their star.

## Where a new body appears in the Encyclopedia

A new catalog key joins the Encyclopedia on its own. The **All bodies** catalog is generated from `worldOrder`: a Sun-orbiting body joins the Solar System group, a planet with `host` joins its star's system group, a moon folds under its planet behind the "*n* moons" toggle, and the category filters (planets, moons, small bodies, stars, exoplanets, black holes) come from the catalog fields (`parent`, `host`, `photosphere`, `blackHole`, and a `type` naming a dwarf planet, comet, or asteroid). Each entry's System chips list its planet and moons, or its star and planets. Nothing in `index.html`, `app.js` or `style.css` needs per-body entries: `mapFile` supplies the icon image, and a world without an article gets a generated entry.

Keep the catalog on that one pattern as it grows:

- Every row is a labeled list item with the name and type, never an icon-only chip. Groups and filters keep the list short; do not reintroduce a sideways-scrolling rail.
- A filter chip appears only when at least one body belongs to its category, so a new category needs a rule in `categoryOf` and a label in `catalogCategories`, not per-body markup.
- Do not hand-write catalog markup for one body. Anything added for a single world is wrong for the next one.

Catalog order sets menu order. Moons appear under their parent. Run `node --test tests/*.test.mjs` to check the catalog, flight, and terrain after making a change.
