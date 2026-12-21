# Black hole lensing

How a non-rotating black hole bends light, and how the game renders it in real time.

## Sources

| Source | Kind | What we take from it |
| --- | --- | --- |
| J.-P. Luminet, "Image of a spherical black hole with thin accretion disk", *A&A* 75, 228–235 (1979). [ADS](https://ui.adsabs.harvard.edu/abs/1979A&A....75..228L/abstract) · [Luminet's illustrated history, arXiv:1902.11196](https://arxiv.org/abs/1902.11196) | Paper | The appearance to reproduce: a primary disk image, the far side of the disk lifted over the top and bottom of the shadow, a thin secondary image hugging the shadow, and a strong left–right brightness asymmetry from disk rotation. |
| O. James, E. von Tunzelmann, P. Franklin, K. S. Thorne, "Gravitational lensing by spinning black holes in astrophysics, and in the movie *Interstellar*", *Class. Quantum Grav.* 32, 065001 (2015). [arXiv:1502.03808](https://arxiv.org/abs/1502.03808) | Paper | Camera close to the hole: the whole sky is lensed, not only a small region around the shadow; the star field shows a primary and a secondary Einstein ring; background must be sampled from a full-sphere map, because strongly bent rays come from behind the camera. |
| A. Riazuelo, "Seeing relativity I: ray tracing in a Schwarzschild metric", *Int. J. Mod. Phys. D* 28, 1950042 (2019). [arXiv:1511.06025](https://arxiv.org/abs/1511.06025) | Paper | Rays in Schwarzschild stay in the plane through the hole, the camera, and the initial direction, so a 3D trace reduces to a 2D orbit problem. Proper star rendering: lensing changes star brightness and color, not only position. |
| R. Narayan, M. Bartelmann, "Lectures on Gravitational Lensing" (1996 Jerusalem Winter School). [arXiv:astro-ph/9606001](https://arxiv.org/abs/astro-ph/9606001) | Lecture course | Weak-field deflection α = 4GM/(c²b) = 2r_s/b, the Einstein radius, and image magnification. |
| T. Hodson, "Rendering general relativity" (notebook building on R. Antonelli's *Starless* ray tracer). [Notebook](https://tomhodson.github.io/blog/rendering_general_relativity) · [Starless mirror](https://github.com/brandturner/starless) | Tutorial | Integrating the photon orbit as a Cartesian force law so a GPU can step it without trigonometry. |
| A. Müller, "Ray-tracing and interferometry in Schwarzschild geometry" (2010). [arXiv:1001.2177](https://arxiv.org/abs/1001.2177) | Paper | Independent derivation of the orbit equation with the −(3/2) r_s term, integrated with RK4; used to check our form. |

## Equations

Units: the Schwarzschild radius r_s = 2GM/c² is 1. For Sagittarius A* r_s = 12.69 million km.

**Photon orbit.** With u = 1/r and φ the angle in the orbital plane, a photon obeys the Binet equation

    d²u/dφ² + u = (3/2) u²

The right-hand side is the entire general-relativistic correction; without it the solution is a straight line.

**Cartesian form used on the GPU.** For any central acceleration f(r) and specific angular momentum h = |x × v|, the Binet equation is d²u/dφ² + u = f / (h² u²). Choosing

    a = −(3/2) h² x / |x|⁵

gives f/(h²u²) = (3/2)u², the photon equation above. So a straight-moving point with this extra acceleration traces the exact Schwarzschild light path. h is constant along the ray, so the shader computes it once per pixel. Only the spatial path is physical; the parameter along it is not the photon's proper affine parameter, which does not matter for imaging.

**Key radii.**

| Feature | Radius | Notes |
| --- | --- | --- |
| Event horizon | 1 r_s | Rays that reach it are captured: black. |
| Photon sphere | 1.5 r_s | Unstable circular light orbits. Rays that graze it wind around the hole and form the photon ring. |
| Shadow (critical impact parameter) | b_c = (3√3/2) r_s ≈ 2.598 r_s | Seen from far away the shadow's radius is b_c, not 1 r_s, so the dark disk looks 2.6 times larger than the horizon. |
| Innermost stable circular orbit | 3 r_s | Inner edge of a thin disk; see [dynamics](black-hole-dynamics.md). |

**Weak field.** Far from the hole a ray with impact parameter b is bent by α = 2/b toward the hole. The part of that bending gained between the point of closest approach and distance r along a straight line is (1/b)·√(1 − b²/r²). The game uses this to skip the ray march for rays that never come within the march sphere, and to add the bending still owed after a marched ray leaves it.

**Einstein radius.** For a source far behind the hole and an observer at distance D, the ring radius is θ_E ≈ √(2 r_s / D). It is one pixel (about 1/1000 rad) at D ≈ 2 million r_s, about 2.7 light-years for Sgr A*. Inside that distance the game switches on the lensing pass.

## Disk image and color

Each crossing of the marched ray with the disk plane between the inner and outer radius adds emission. The first crossing is the primary image; later crossings are the higher-order images Luminet describes, which pile up next to the shadow as the photon ring.

The observed frequency ratio for disk material on a circular orbit is

    g = 1 / [ u^t (1 − Ω L_z) ],   u^t = 1/√(1 − 3/(2r)),   Ω = √(1/(2r³))   (r_s = 1)

where L_z is the photon's angular momentum about the disk axis per unit energy. It is conserved along the ray, so the shader evaluates it at the camera. Observed bolometric intensity scales as g⁴ (Liouville: I/ν³ is invariant, integrated over frequency). The approaching side is blueshifted and much brighter, the receding side dimmer and redder, and all of the inner disk is gravitationally redshifted.

## What the game simplifies

- Sgr A* is treated as non-rotating (Schwarzschild). The EHT favors a spinning hole; spin would shift and flatten one side of the shadow by a few percent.
- The disk is a geometrically thin, optically thick disk, as in Luminet (1979), and is illustrative. The real accretion flow of Sgr A* is hot, thick, and optically thin.
- Escaped rays sample the background (stars and galaxy) as drawn on screen when they land inside the view, and a cube map captured around the camera otherwise. Background sources are not re-lensed by distance; at the scales involved every one is effectively at infinity. Sampling the on-screen image keeps the lensed and unlensed sky identical where deflection is small, so the edge of the lensed region does not show.
- Star brightness amplification by lensing is not modeled; positions are.
- The sky behind the hole is not blueshifted for a hovering observer, though the disk is.
