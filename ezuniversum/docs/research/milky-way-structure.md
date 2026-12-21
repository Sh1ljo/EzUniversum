# Milky Way structure

The numbers that give the galaxy model its thickness and its nested structure toward the center.

## Sources

| Source | Kind | What we take from it |
| --- | --- | --- |
| J. Bland-Hawthorn, O. Gerhard, "The Galaxy in Context: Structural, Kinematic, and Integrated Properties", *ARA&A* 54, 529–596 (2016). [arXiv:1602.07702](https://arxiv.org/abs/1602.07702) · [DOI 10.1146/annurev-astro-081915-023441](https://doi.org/10.1146/annurev-astro-081915-023441) | Review | A barred spiral with a box/peanut bulge, a dominant disk, and a diffuse halo. Thin-disk scale height about 300 pc and scale length about 2.6 kpc; thick disk about 900 pc high; bar half-length about 5 kpc at about 27° to the Sun–center line. |
| N. Neumayer, A. Seth, T. Böker, "Nuclear star clusters", *A&ARv* 28, 4 (2020). [DOI 10.1007/s00159-020-00125-0](https://doi.org/10.1007/s00159-020-00125-0) | Review | The Milky Way's nuclear star cluster is the nearest and best studied: a few × 10⁷ Suns within an effective radius of about 4 pc (13 light-years). |
| R. Schödel et al., "Surface brightness profile of the Milky Way's nuclear star cluster", *A&A* 566, A47 (2014). [arXiv:1403.6657](https://arxiv.org/abs/1403.6657) | Paper | Effective radius 4.2 ± 0.4 pc, mass 2.5 × 10⁷ Suns, slightly flattened. |
| R. Launhardt, R. Zylka, P. G. Mezger, "The nuclear bulge of the Galaxy", *A&A* 384, 112 (2002). [arXiv:astro-ph/0201294](https://arxiv.org/abs/astro-ph/0201294) | Paper | Nuclear stellar disk about 230 pc in radius and about 45 pc in scale height. |
| J. D. Henshaw et al., "Star Formation in the Central Molecular Zone of the Milky Way", *Protostars and Planets VII* (2023). [arXiv:2203.11223](https://arxiv.org/abs/2203.11223) · E. A. C. Mills, review (2017) [arXiv:1705.05332](https://arxiv.org/abs/1705.05332) · S. Molinari et al., *ApJL* 735, L33 (2011) | Reviews, paper | The Central Molecular Zone: about 5 × 10⁷ Suns of dense molecular gas within ±200 pc, most clouds on a twisted ring about 100 pc in radius. In visible light it is a dark, dusty ring around the nucleus. |

## Values in the game

| Component | Game model | Measured |
| --- | --- | --- |
| Disk radius, scale length | 60,000 ly, 11,500 ly exponential | Disk scale length about 2.6 kpc (8,500 ly); the larger game value keeps the outer arms bright. |
| Star disk thickness | vertical profile 1/(1 + (z/h)²)², h = 1,000 ly | Thin disk about 300 pc (980 ly). The profile has the same unit integral and a similar core to sech² but needs no exponential. |
| Dust and young stars | same profile, h = 300 ly for dust and 350 ly for young stars | Dust and OB stars lie in a layer about 100 pc thick. |
| Bar | 12,500 ly × 3,200 ly × 1,800 ly Gaussian at 27° | Half-length about 5 kpc, box/peanut vertical extent about 0.5 kpc. |
| Bulge | exponential, 2,300 ly in the plane, flattened to 0.6 | Box/peanut bulge. |
| Nuclear stellar disk | exponential, 500 ly scale length (fading by 750 ly), 150 ly thick | 230 pc (750 ly) radius, 45 pc (150 ly) scale height. |
| Central Molecular Zone | dusty ring at 330 ly with a Gaussian half-width of 130 ly, 60 ly thick | Twisted ring about 100 pc in radius within ±200 pc. |
| Nuclear star cluster | Plummer profile, core 13 ly, plus 4,500 point stars drawn from the same profile | Effective radius 4.2 pc (13.7 ly). |

These nested scales are what make the approach feel continuous: from outside the galaxy the disk and bar dominate; inside a few thousand light-years the bulge surrounds the ship; inside a thousand light-years the dark CMZ ring and the nuclear disk appear; inside tens of light-years the nuclear star cluster brightens around the ship; within a few light-years of the center the black hole lenses the sky (see [lensing](black-hole-lensing.md)).
