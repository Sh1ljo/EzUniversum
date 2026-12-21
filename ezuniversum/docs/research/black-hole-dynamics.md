# Black hole dynamics and accretion disks

How a ship should move near a black hole, and how a thin accretion disk glows.

## Sources

| Source | Kind | What we take from it |
| --- | --- | --- |
| B. Paczyński, P. J. Wiita, "Thick accretion disks and supercritical luminosities", *A&A* 88, 23–31 (1980). [ADS](https://ui.adsabs.harvard.edu/abs/1980A%26A....88...23P/abstract) | Paper | The pseudo-Newtonian potential Φ = −GM/(r − r_s). |
| M. A. Abramowicz, "The Paczyński–Wiita potential: a step-by-step derivation", *A&A* 500, 213 (2009). [arXiv:0904.0913](https://arxiv.org/abs/0904.0913) | Commentary | Why the potential works: it reproduces the innermost stable orbit and the marginally bound orbit of Schwarzschild exactly, and it has become a standard tool. |
| S. K. Chakrabarti, "Study of accretion processes on black holes: fifty years of developments" (2004). [arXiv:astro-ph/0402562](https://arxiv.org/abs/astro-ph/0402562) | Review | Context on pseudo-Newtonian potentials versus full GR. |
| N. I. Shakura, R. A. Sunyaev, *A&A* 24, 337 (1973); I. D. Novikov, K. S. Thorne, in *Black Holes (Les Houches)* (1973); D. N. Page, K. S. Thorne, *ApJ* 191, 499 (1974) | Papers | Thin-disk temperature profile used for disk color. |

## Paczyński–Wiita gravity

The game's Newtonian pull GM/r² is replaced near a black hole by

    a = GM / (r − r_s)²

directed toward the hole. Compared with Newton:

| Orbit | Newtonian | Schwarzschild (GR) | Paczyński–Wiita |
| --- | --- | --- | --- |
| Innermost stable circular orbit | none | 3 r_s | 3 r_s |
| Marginally bound orbit | none | 2 r_s | 2 r_s |
| Pull at 3 r_s relative to Newton | 1 | — | 2.25 |
| Pull at 1.5 r_s relative to Newton | 1 | — | 9 |

So below about 3 r_s no circular orbit is stable and the pull diverges at the horizon, as in GR, while far away it is indistinguishable from Newton (at 100 r_s the difference is 2%). It costs one subtraction per gravity sample. The potential does not capture time dilation, frame dragging, or the photon sphere; light bending is handled separately by the lensing renderer.

## Thin-disk emission

For a steady thin disk with inner edge at the innermost stable orbit r_in, the effective temperature is

    T(r) ∝ r^(−3/4) · (1 − √(r_in / r))^(1/4)

(Shakura–Sunyaev, with the zero-torque inner boundary of Novikov–Thorne and Page–Thorne in the Newtonian limit). Temperature peaks near 1.36 r_in and falls outward. The game maps this temperature to a blackbody color ramp from deep red through orange to white, multiplies by the relativistic shift g (see [lensing](black-hole-lensing.md)), and scales brightness by g⁴.

## What the game simplifies

- One central body at a time uses the Paczyński–Wiita form; others stay Newtonian.
- The disk does not orbit physically; its texture rotates at the Keplerian rate Ω ∝ r^(−3/2), so inner streaks lap outer ones.
- The ship has no proper time, so time dilation at low altitude is not shown.
