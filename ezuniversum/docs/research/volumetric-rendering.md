# Volumetric rendering

How to draw a galaxy as a glowing, dusty volume instead of a flat picture, cheaply enough for integrated graphics.

## Sources

| Source | Kind | What we take from it |
| --- | --- | --- |
| S. Hillaire, "Physically Based Sky, Atmosphere and Cloud Rendering in Frostbite", SIGGRAPH 2016 course *Physically Based Shading in Theory and Practice*. [Course notes PDF](https://media.contentapi.ea.com/content/dam/eacom/frostbite/files/s2016_pbs_frostbite_sky_clouds.pdf) · [EA page](https://www.ea.com/frostbite/news/physically-based-sky-atmosphere-and-cloud-rendering) | Talk and course notes | Emission–absorption integration per step in closed form, so brightness does not depend on step length; low-resolution ray marching with temporal or spatial jitter. |
| S. Hillaire, "Physically Based and Unified Volumetric Rendering in Frostbite", SIGGRAPH 2015 *Advances in Real-Time Rendering*. [Slides](https://www.slideshare.net/DICEStudio/physically-based-and-unified-volumetric-rendering-in-frostbite) | Talk | Rendering participating media at reduced resolution and compositing over the full-resolution frame. |
| F. Häggström, "Real-time rendering of volumetric clouds", Chalmers master's thesis (2018). [PDF](https://publications.lib.chalmers.se/records/fulltext/241770/241770.pdf) | Thesis | Practical step counts and noise-texture reuse for a game engine. |

## Integration

Along a ray, with emission ε(x) (light per unit length) and extinction κ(x) (per unit length), the observed light and remaining transmittance are

    L = ∫ ε(t) T(t) dt,   T(t) = exp(−∫₀ᵗ κ dt′)

For one step of length Δt with constant ε and κ, the exact contribution is

    ΔL = T · ε · (1 − e^(−κΔt)) / κ,   T ← T · e^(−κΔt)

which tends to T·ε·Δt when κ → 0. Using this instead of ε·Δt keeps dense dust lanes from turning black or glowing depending on step size (Hillaire 2016).

The pass outputs premultiplied color L and alpha 1 − T, so the background stars and sky band show through in proportion to transmittance.

## Step placement

A galaxy spans 120,000 light-years but the ship can be inside it, close to structures a few light-years across. Uniform steps cannot cover both. The game uses:

- **Inside the volume:** exponentially spaced steps out to where the ray leaves the galaxy, so each step is a fixed fraction of its distance. Nearby structure is sampled finely and parallax works at every scale. The first step is 2% of the distance to the galactic center, held between 1 and 60 light-years, because the finest structures (nuclear cluster, molecular ring) exist only near the center. The number of steps falls with the range to cover, so the growth per step stays the same: 32 near the center and 21 in the outer disk.
- **Outside the volume:** the ray is clipped to the galaxy's bounding slab and stepped uniformly between entry and exit.
- **Jitter:** each pixel offsets its steps by a hashed fraction of a step, trading banding for fine noise.

## Detail

The disk's spiral pattern is baked once into a 2D texture (emission and dust optical depth). The vertical structure is analytic, and a small tiling 3D noise texture adds clumps to dust and emission at up to three scales (2,400, 310 and 23 light-years), so close-up views show structure finer than the baked texel. Finer octaves are skipped when a step is longer than their period. The bulge, bar, nuclear disk, molecular ring, and nuclear cluster are analytic 3D profiles and cost no texture fetch.

## Cost control

The volume is ray marched with 40 steps from outside, or at most 32 from inside, into a render target at 40% of the screen resolution, capped at 960 × 540 pixels so high-density displays do not pay more for light that is smooth anyway. It is upscaled with bilinear filtering, and the sharp stars come from point sprites drawn at full resolution. The sprites go into their own single-sample target, and the composite adds them to the volume: blending tens of thousands of overlapping sprites into the multisampled screen cost up to 6 ms inside a spiral arm, against 0.5 ms this way. The renderer's existing adaptive pixel ratio reduces this target with the rest of the frame on slow GPUs.

Measured on Intel UHD Graphics (Direct3D 11 through ANGLE), 844 × 889 drawing buffer:

| Change | Galaxy pass |
| --- | --- |
| First version: 56 steps, three unfiltered 3D noise fetches, sech² and pow per step | 22 ms at 50% resolution |
| Cheaper vertical profile, core components only inside 16,000 light-years, 40 steps | 26 ms at 40% resolution, overview |
| Mipmapped noise volume sampled with an explicit level from each sample's footprint | 6–8 ms at 40% resolution, all views |

Without mipmaps, neighboring pixels fetched noise texels far apart in the volume and every fetch missed the texture cache; one 3D fetch per step cost 12 ms on its own. The footprint is the largest of the pixel's width at the sample's distance, a quarter of the step length and, while the ship moves at light-years per second, the travel blur left at that distance. Blurred samples blend two mipmap levels so the blur changes without steps; other samples read one level.

Measured on the same GPU at 1920 × 1080, volume and star sprites together:

| View | 40 steps from 0.5 light-years, trilinear mipmaps, sprites on the multisampled screen | Current |
| --- | --- | --- |
| Whole galaxy | 5.7 ms | 1.6 ms |
| Inside the bulge | 13.9 ms | 3.5–4.6 ms |
| Inside a spiral arm | 14.3 ms | 2.9 ms |

Both the baked map and the noise volume use the nearest mipmap level instead of blending two, which halves the texels read per fetch. In a frame from a flight toward the center, the current version is closer to a 400-step reference (mean difference 1.7 of 255) than the earlier one was (5.1).
