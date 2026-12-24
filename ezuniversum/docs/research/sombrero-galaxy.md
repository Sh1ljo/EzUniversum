# Sombrero Galaxy

## Sources

| Source | Kind | What we take from it |
| --- | --- | --- |
| McQuinn et al., "The Distance to M104" (2016). [arXiv:1610.03857](https://arxiv.org/abs/1610.03857) | Paper | Distance 9.55 ± 0.13 ± 0.31 Mpc, 31.1 million light-years. |
| NASA, [Sombrero Galaxy](https://science.nasa.gov/asset/hubble/sombrero-galaxy) | Overview | Nearly edge-on view, dust ring, nearly 2,000 globular clusters, a black hole of about a billion Suns. |
| [Sombrero Galaxy](https://en.wikipedia.org/wiki/Sombrero_Galaxy), citing NED and Kormendy et al. (1996) | Overview | Position, diameter of about 95,000 light-years, black hole mass of about 10⁹ Suns, and a 2016 estimate of 6.4 × 10⁸ Suns. |

## Values in the game

| Quantity | Game |
| --- | --- |
| Center | Right ascension 189.9976°, declination −11.6231°, where the black hole also sits |
| Disk north pole | Right ascension 189.998°, declination 84.377°, for a disk tilted 6° from edge-on with its long axis east–west and its near side to the south |
| Bulge | Three nested spheroids with scale radii 1,100, 4,800 and 13,000 light-years, flattened to 0.8 |
| Dust ring | Centered 21,000 light-years from the core, with fainter strands out to 35,000 |
| Star and dust layers | 480 and 170 light-years scale height |
| Black hole | 10⁹ Suns; Schwarzschild radius 2.95 billion km |

## Rendering

Each spheroid has density (1 + r²/a²)^(−5/2). With c² = a² + b² for a ray passing at distance b, and v the distance along the ray divided by c, its light up to a point is proportional to (a/c)⁴ · v (1 + ⅔v²) / (1 + v²)^(3/2). The march takes differences of that expression, so the smooth bulge needs no sampling. The layers use the same vertical profile as the other galaxies, 1 / (1 + q²)², whose integral (q / (1 + q²) + atan q) / 2 is also exact. Where a step crosses the plane, bulge light in front of the dust stays clear and light behind it is dimmed and reddened.

## Simplifications

- The 6° tilt is the commonly quoted value. The ring radius, layer heights, bulge profile and dust depth are chosen to match photographs, not fitted to measurements.
- Dust strands, young stars and all star points are generated.
- The black hole has the same thin, bright, non-rotating disk as Sagittarius A* in the game. The real nucleus is a faint, low-luminosity one.
- The galaxy has no planets in the game. No planet has been confirmed outside the Milky Way, and the game does not invent worlds.
