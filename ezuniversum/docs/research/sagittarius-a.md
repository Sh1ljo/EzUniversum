# Sagittarius A*

## Sources

| Source | Kind | What we take from it |
| --- | --- | --- |
| Event Horizon Telescope Collaboration, "First Sagittarius A* Event Horizon Telescope Results. I. The Shadow of the Supermassive Black Hole in the Center of the Milky Way", *ApJL* 930, L12 (2022). [DOI 10.3847/2041-8213/ac6674](https://doi.org/10.3847/2041-8213/ac6674) · [arXiv:2311.08680](https://arxiv.org/abs/2311.08680) | Paper (CC BY 4.0) | Ring diameter 51.8 ± 2.3 μas at 1.3 mm, consistent with a Kerr hole of about 4 million Suns; low inclination (i < 50°) favored. |
| GRAVITY Collaboration, "Mass distribution in the Galactic Center based on interferometric astrometry of multiple stellar orbits", *A&A* 657, L12 (2022). [Table 1](https://www.aanda.org/articles/aa/full_html/2022/01/aa42465-21/T1.html) | Paper | M = 4.297 ± 0.012 million Suns, R₀ = 8277 ± 9 pc. |
| NASA, [Black holes](https://science.nasa.gov/universe/black-holes/) | Overview | Encyclopedia text. |

## Values in the game

| Quantity | Game | Measured |
| --- | --- | --- |
| Mass | 4.3 million Suns, GM = 5.7027 × 10¹⁷ km³/s² | 4.297 ± 0.012 million Suns |
| Schwarzschild radius | 12.69 million km | 12.69 million km for that mass |
| Distance from the Sun | 26,670 light-years (8.18 kpc) | 8.277 kpc (GRAVITY 2022). The game keeps the earlier 8.18 kpc so the established galaxy layout does not move. |
| Shadow diameter | 2 × 2.598 r_s = 65.9 million km | The EHT ring is the lensed emission around this shadow, about 10% larger. |

## Check: angular size from Earth

Shadow diameter 65.9 million km at 26,670 light-years subtends 65.9e6 / (26,670 × 9.4607e12) rad = 2.61 × 10⁻¹⁰ rad = 53.9 μas, matching the EHT ring of 51.8 ± 2.3 μas within its uncertainty. This confirms the radius and distance scales in `worlds.json` agree with observation.
