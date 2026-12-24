# Research library

Notes on the papers, lecture courses, and talks behind EzUniversum's relativity and galaxy models. Each note summarizes the source, the equations the game takes from it, and the simplifications the game makes. The full texts are linked rather than copied; most are open access on arXiv.

| Note | Topic | Used by |
| --- | --- | --- |
| [Black hole lensing](black-hole-lensing.md) | Null geodesics in the Schwarzschild metric, the shadow and photon ring, weak-field deflection, imaging a thin disk, Doppler and gravitational shifts | `dist/black-hole.js` lensing pass |
| [Black hole dynamics and disks](black-hole-dynamics.md) | Paczyński–Wiita pseudo-Newtonian gravity, innermost stable orbit, thin-disk temperature profile | `dist/flight.js` gravity, accretion-disk emission |
| [Sagittarius A*](sagittarius-a.md) | Mass, distance, and the Event Horizon Telescope image | `dist/worlds.json` entry for `sgr-a` |
| [Milky Way structure](milky-way-structure.md) | Disk scale lengths and heights, bar, bulge, nuclear star cluster, nuclear disk, Central Molecular Zone | `dist/galaxy.js` volume model |
| [Large Magellanic Cloud](large-magellanic-cloud.md) | Distance, tilt, off-center bar, star-forming regions, and why it has no planets | `dist/magellanic-cloud.js` layout |
| [Sombrero Galaxy](sombrero-galaxy.md) | Distance, tilt, bulge, dust ring and central black hole, and why it has no planets | `dist/sombrero-galaxy.js`, `dist/worlds.json` entry for `sombrero-core` |
| [Volumetric rendering](volumetric-rendering.md) | Emission–absorption ray marching, step placement, jitter, low-resolution compositing | `dist/galaxy.js` volume pass |

## How the notes are used

The game is a real-time browser simulator that must hold 60 frames per second on integrated graphics (see [GOALS.md](../GOALS.md)). The notes therefore record, for each source, both what is physically correct and which cheaper approximation the game ships. When the approximation changes, update the matching note and [DOCUMENTATION.md](../DOCUMENTATION.md) together.
