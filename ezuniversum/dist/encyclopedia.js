import { worlds, worldOrder } from './world-catalog.js';

export const ENCYCLOPEDIA_ORDER = worldOrder;

const articles = {
  sun: {
    name: 'Sun',
    type: 'Main-sequence star (G2V)',
    description: 'The star at the center of the solar system. Fusion in its core turns hydrogen into helium and releases the energy that lights Earth.',
    highlights: [
      ['Diameter', '1,391,400 km'],
      ['Gravity', '27.9 g'],
      ['Surface temp', '5,500 °C'],
      ['Mass', '333,000× Earth'],
    ],
    compare: 'A 70 kg person would weigh ~1,953 kg on the Sun’s surface.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '695,700 km'],
          ['Equatorial diameter', '1,391,400 km (109× Earth)'],
          ['Mass', '1.989 × 10³⁰ kg (333,000× Earth)'],
          ['Surface gravity', '274 m/s² (27.9 g)'],
          ['Escape velocity', '617.7 km/s'],
          ['Mean density', '1.408 g/cm³'],
          ['Axial tilt', '7.25° (to ecliptic)'],
          ['Photosphere temp', '5,500 °C (5,772 K)'],
          ['Core temp', '≈ 15,000,000 °C'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Earth', '149.6 million km (1.00 AU)'],
          ['Galactic orbit', '≈ 230 million years'],
          ['Galactic speed', '≈ 220 km/s'],
          ['Rotation (equator)', '25.05 Earth days'],
          ['Rotation (poles)', '34.4 Earth days'],
          ['Light travel to Earth', '8 min 19 sec'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Composition', '73.5% Hydrogen, 24.9% Helium, 1.6% heavier'],
          ['Solar system mass', '99.86% of total'],
          ['Orbiting planets', '8 planets, 5+ dwarf planets'],
          ['Name origin', 'Old English "sunne" (Latin: Sol)'],
        ],
      },
    ],
    funFacts: [
      'About 1.3 million Earths could fit inside the Sun by volume.',
      'The Sun holds 99.86% of all the mass in our entire solar system.',
      'Because the Sun is plasma rather than solid rock, its equator spins faster (25 days) than its poles (34 days).',
      'Every second, the Sun fuses about 600 million tons of hydrogen into helium in its core.',
    ],
    source: 'https://science.nasa.gov/sun/facts/',
  },
  mercury: {
    name: 'Mercury',
    type: 'Terrestrial planet',
    description: 'The smallest planet and the closest to the Sun. Its cratered surface swings from about 430 °C by day to −180 °C at night.',
    highlights: [
      ['Diameter', '4,879 km'],
      ['Gravity', '0.38 g'],
      ['Temp range', '−180 to 430 °C'],
      ['Year', '88 days'],
    ],
    compare: 'A 70 kg person would weigh 26.4 kg on Mercury.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '2,439.7 km'],
          ['Equatorial diameter', '4,879 km (0.38× Earth)'],
          ['Mass', '3.301 × 10²³ kg (0.055× Earth)'],
          ['Surface gravity', '3.70 m/s² (0.38 g)'],
          ['Escape velocity', '4.25 km/s'],
          ['Mean density', '5.427 g/cm³'],
          ['Axial tilt', '0.034°'],
          ['Surface temp', '−180 °C to 430 °C'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Sun', '57.9 million km (0.39 AU)'],
          ['Orbital period (year)', '88.0 Earth days'],
          ['Orbital speed', '47.36 km/s'],
          ['Sidereal rotation', '58.65 Earth days'],
          ['Solar day', '176 Earth days'],
          ['Light travel from Sun', '3 min 13 sec'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', 'Trace exosphere (O₂, Na, H₂, He, K)'],
          ['Moons', '0'],
          ['Rings', 'None'],
          ['Name origin', 'Roman messenger god (swift orbit)'],
        ],
      },
    ],
    funFacts: [
      'Mercury spins three times for every two orbits, so one sunrise to the next takes 176 Earth days — twice as long as its year.',
      'Despite being closest to the Sun, Mercury is not the hottest planet because it has almost no atmosphere to trap heat.',
      'Mercury has an oversized iron core that makes up about 85% of the planet’s radius.',
      'Water ice survives inside permanently shadowed craters near Mercury’s north and south poles.',
    ],
    source: 'https://science.nasa.gov/mercury/facts/',
  },
  venus: {
    name: 'Venus',
    type: 'Terrestrial planet',
    description: 'Earth’s nearest planetary neighbor hides beneath thick clouds of sulfuric acid. Its dense carbon dioxide atmosphere makes it the hottest planet.',
    highlights: [
      ['Diameter', '12,104 km'],
      ['Gravity', '0.90 g'],
      ['Mean temp', '464 °C'],
      ['Year', '224.7 days'],
    ],
    compare: 'A 70 kg person would weigh 63.3 kg on Venus.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '6,051.8 km'],
          ['Equatorial diameter', '12,104 km (0.95× Earth)'],
          ['Mass', '4.867 × 10²⁴ kg (0.815× Earth)'],
          ['Surface gravity', '8.87 m/s² (0.90 g)'],
          ['Escape velocity', '10.36 km/s'],
          ['Mean density', '5.243 g/cm³'],
          ['Axial tilt', '177.36° (retrograde)'],
          ['Mean surface temp', '464 °C (737 K)'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Sun', '108.2 million km (0.72 AU)'],
          ['Orbital period (year)', '224.7 Earth days'],
          ['Orbital speed', '35.02 km/s'],
          ['Sidereal rotation', '243.0 Earth days (backward)'],
          ['Solar day', '116.75 Earth days'],
          ['Light travel from Sun', '6 min 01 sec'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', '96.5% CO₂, 3.5% N₂ (92× Earth pressure)'],
          ['Moons', '0'],
          ['Rings', 'None'],
          ['Name origin', 'Roman goddess of love and beauty'],
        ],
      },
    ],
    funFacts: [
      'Venus spins backward compared to most planets, so the Sun rises in the west and sets in the east.',
      'One sidereal rotation takes 243 Earth days — longer than Venus’s 225-day year.',
      'Surface pressure on Venus is 92 times Earth’s, like being 900 meters underwater.',
      'Its runaway greenhouse effect keeps the surface hot enough to melt lead, day and night.',
    ],
    source: 'https://science.nasa.gov/venus/facts/',
  },
  earth: {
    name: 'Earth',
    type: 'Terrestrial planet',
    description: 'Our home planet. Liquid oceans cover about 71% of its surface, and a nitrogen-oxygen atmosphere protects the life below.',
    highlights: [
      ['Diameter', '12,756 km'],
      ['Gravity', '1.00 g'],
      ['Mean temp', '15 °C'],
      ['Day / Year', '24 h / 365.25 d'],
    ],
    compare: 'Baseline reference: 70 kg on Earth equals 70.0 kg.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '6,371.0 km'],
          ['Equatorial diameter', '12,756 km (1.00× Earth)'],
          ['Mass', '5.972 × 10²⁴ kg (1.00× Earth)'],
          ['Surface gravity', '9.81 m/s² (1.00 g)'],
          ['Escape velocity', '11.19 km/s'],
          ['Mean density', '5.514 g/cm³'],
          ['Axial tilt', '23.44°'],
          ['Surface temp', '15 °C mean (−89 to 56 °C)'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Sun', '149.6 million km (1.00 AU)'],
          ['Orbital period (year)', '365.25 days'],
          ['Orbital speed', '29.78 km/s'],
          ['Sidereal rotation', '23 h 56 min 4 sec'],
          ['Solar day', '24.0 hours'],
          ['Light travel from Sun', '8 min 19 sec'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', '78% N₂, 21% O₂, 1% Ar & trace gases'],
          ['Moons', '1 (The Moon)'],
          ['Rings', 'None'],
          ['Name origin', 'Old English "eorthe" (ground/soil)'],
        ],
      },
    ],
    funFacts: [
      'Earth is the densest planet in the solar system (5.51 g/cm³) and the only known world with liquid surface oceans.',
      'Sunlight takes about 8 minutes and 19 seconds to travel from the Sun to Earth.',
      'Earth’s magnetic field deflects the solar wind, protecting our atmosphere and life.',
      'Spinning causes Earth to bulge slightly: the equator is 43 km wider than pole-to-pole.',
    ],
    source: 'https://science.nasa.gov/earth/facts/',
  },
  moon: {
    name: 'Moon',
    type: 'Natural satellite',
    parent: 'earth',
    description: 'Earth’s only natural satellite. Its dark plains are ancient lava flows, while bright highlands are scarred by impact craters.',
    highlights: [
      ['Diameter', '3,475 km'],
      ['Gravity', '0.165 g'],
      ['Temp range', '−173 to 127 °C'],
      ['Orbit', '27.3 days'],
    ],
    compare: 'A 70 kg person would weigh 11.6 kg on the Moon.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '1,737.4 km'],
          ['Equatorial diameter', '3,474.8 km (0.27× Earth)'],
          ['Mass', '7.342 × 10²² kg (0.0123× Earth)'],
          ['Surface gravity', '1.62 m/s² (0.165 g)'],
          ['Escape velocity', '2.38 km/s'],
          ['Mean density', '3.344 g/cm³'],
          ['Axial tilt', '6.68° (to orbit)'],
          ['Surface temp', '−173 °C to 127 °C'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Earth', '384,400 km (average)'],
          ['Orbital period', '27.32 Earth days'],
          ['Orbital speed', '1.02 km/s'],
          ['Rotation period', '27.32 days (tidally locked)'],
          ['Light travel to Earth', '1.28 seconds'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', 'Trace exosphere (Ar, He, Ne, Na, K)'],
          ['Rings', 'None'],
          ['Name origin', 'Old English "mōna" (Latin: Luna)'],
        ],
      },
    ],
    funFacts: [
      'The Moon spins once per orbit, so roughly the same side always faces Earth.',
      'Light takes just 1.28 seconds to cross the gap between Earth and the Moon.',
      'The Moon is drifting away from Earth by about 3.8 cm every year — roughly as fast as fingernails grow.',
      'Apollo astronauts’ footprints can last millions of years because there is no wind or rain to erase them.',
    ],
    source: 'https://science.nasa.gov/moon/facts/',
  },
  mars: {
    name: 'Mars',
    type: 'Terrestrial planet',
    description: 'A cold desert world. Iron oxide dust gives it a rusty color, and it holds polar ice caps, giant volcanoes, and deep canyons.',
    highlights: [
      ['Diameter', '6,792 km'],
      ['Gravity', '0.38 g'],
      ['Mean temp', '−65 °C'],
      ['Year', '687 days'],
    ],
    compare: 'A 70 kg person would weigh 26.5 kg on Mars.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '3,389.5 km'],
          ['Equatorial diameter', '6,792 km (0.53× Earth)'],
          ['Mass', '6.417 × 10²³ kg (0.107× Earth)'],
          ['Surface gravity', '3.72 m/s² (0.38 g)'],
          ['Escape velocity', '5.03 km/s'],
          ['Mean density', '3.933 g/cm³'],
          ['Axial tilt', '25.19°'],
          ['Surface temp', '−65 °C mean (−140 to 20 °C)'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Sun', '227.9 million km (1.52 AU)'],
          ['Orbital period (year)', '687.0 Earth days'],
          ['Orbital speed', '24.07 km/s'],
          ['Rotation period', '24 h 37 min'],
          ['Solar day (sol)', '24 h 40 min'],
          ['Light travel from Sun', '12 min 40 sec'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', '95% CO₂, 2.8% N₂, 2% Ar (~1% Earth pressure)'],
          ['Moons', '2 (Phobos, Deimos)'],
          ['Rings', 'None'],
          ['Name origin', 'Roman god of war (reddish color)'],
        ],
      },
    ],
    funFacts: [
      'Olympus Mons is the largest volcano in the solar system — nearly three times as tall as Mount Everest.',
      'Valles Marineris is a canyon system over 4,000 km long, long enough to stretch across the continental United States.',
      'A Martian day ("sol") lasts about 24 hours and 40 minutes, and Mars has four distinct seasons.',
      'Sunsets on Mars look blue because fine iron-rich dust scatters red light away and lets blue light through.',
    ],
    source: 'https://science.nasa.gov/mars/facts/',
  },
  ceres: {
    name: 'Ceres',
    type: 'Dwarf planet',
    description: 'The largest object in the main asteroid belt, between Mars and Jupiter. Dawn found a cratered, ice-rich world whose bright salt deposits mark places where briny water reached the surface.',
    highlights: [
      ['Diameter', '939 km'],
      ['Gravity', '0.029 g'],
      ['Day', '9.07 hours'],
      ['Year', '4.6 years'],
    ],
    compare: 'A 70 kg person would weigh about 2.0 kg on Ceres.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '469.7 km'],
          ['Mean diameter', '939.4 km (0.07× Earth)'],
          ['Mass', '9.38 × 10²⁰ kg (0.00016× Earth)'],
          ['Surface gravity', '0.284 m/s² (0.029 g)'],
          ['Escape velocity', '0.516 km/s'],
          ['Mean density', '2.16 g/cm³'],
          ['Axial tilt', '4.0°'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Sun', '2.77 AU (414 million km)'],
          ['Orbital period (year)', '4.60 Earth years (1,682 days)'],
          ['Orbital speed', '17.9 km/s'],
          ['Sidereal rotation', '9.074 hours'],
          ['Orbit inclination', '10.6°'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', 'Trace water vapor (exosphere)'],
          ['Moons', '0'],
          ['Rings', 'None'],
          ['Discovered', 'Giuseppe Piazzi, 1801'],
          ['Visited by', 'Dawn, 2015–2018'],
        ],
      },
    ],
    funFacts: [
      'Ceres contains about a third of the mass of the entire asteroid belt.',
      'Occator Crater holds bright salt deposits called faculae, left behind by briny water that seeped up from below.',
      'Dawn found evidence that a pocket of briny liquid may still lie beneath Occator Crater.',
      'With gravity about 35 times weaker than Earth’s, a 70 kg astronaut would weigh only about 2 kg here.',
      'Ceres rotates once in about 9 hours, making its day one of the shortest in the solar system.',
    ],
    source: 'https://science.nasa.gov/mission/dawn/science/ceres/',
  },
  jupiter: {
    name: 'Jupiter',
    type: 'Gas giant',
    description: 'The largest planet, more than twice as massive as all the other planets combined. Its bands are clouds of ammonia and water.',
    highlights: [
      ['Diameter', '142,984 km'],
      ['Gravity', '2.53 g'],
      ['Cloud temp', '−110 °C'],
      ['Day / Year', '9.9 h / 11.9 yr'],
    ],
    compare: 'A 70 kg person would weigh 177 kg at Jupiter’s 1-bar cloud tops.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '69,911 km'],
          ['Equatorial diameter', '142,984 km (11.2× Earth)'],
          ['Mass', '1.898 × 10²⁷ kg (317.8× Earth)'],
          ['Gravity (1 bar)', '24.79 m/s² (2.53 g)'],
          ['Escape velocity', '59.5 km/s'],
          ['Mean density', '1.326 g/cm³'],
          ['Axial tilt', '3.13°'],
          ['Cloud-top temp', '−110 °C (163 K at 1 bar)'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Sun', '778.5 million km (5.20 AU)'],
          ['Orbital period (year)', '11.86 Earth years'],
          ['Orbital speed', '13.07 km/s'],
          ['Rotation period', '9 h 55 min'],
          ['Light travel from Sun', '43 min 16 sec'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', '90% H₂, 10% He, trace NH₃ & CH₄'],
          ['Moons', 'More than 100 confirmed (Io, Europa, Ganymede, Callisto)'],
          ['Rings', 'Faint dust ring system'],
          ['Name origin', 'King of the Roman gods'],
        ],
      },
    ],
    funFacts: [
      'Jupiter is more than twice as massive as all the other planets in the solar system combined.',
      'The Great Red Spot is a storm larger than Earth that has raged for at least 190 years. A similar spot seen in the 1600s may have been a different storm.',
      'Jupiter has the shortest day of any planet — it completes a full spin in under 10 hours.',
      'Its moon Ganymede is larger than Mercury, and Europa hides a global saltwater ocean beneath its ice crust.',
    ],
    source: 'https://science.nasa.gov/jupiter/facts/',
  },
  saturn: {
    name: 'Saturn',
    type: 'Gas giant',
    description: 'A gas giant made mostly of hydrogen and helium, circled by the brightest and broadest system of icy rings in the solar system.',
    highlights: [
      ['Diameter', '120,536 km'],
      ['Gravity', '1.07 g'],
      ['Cloud temp', '−140 °C'],
      ['Day / Year', '10.6 h / 29.5 yr'],
    ],
    compare: 'A 70 kg person would weigh 74.6 kg at Saturn’s 1-bar cloud tops.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '58,232 km'],
          ['Equatorial diameter', '120,536 km (9.45× Earth)'],
          ['Mass', '5.683 × 10²⁶ kg (95.2× Earth)'],
          ['Gravity (1 bar)', '10.44 m/s² (1.07 g)'],
          ['Escape velocity', '35.5 km/s'],
          ['Mean density', '0.687 g/cm³'],
          ['Axial tilt', '26.73°'],
          ['Cloud-top temp', '−140 °C (133 K at 1 bar)'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Sun', '1.43 billion km (9.58 AU)'],
          ['Orbital period (year)', '29.45 Earth years'],
          ['Orbital speed', '9.68 km/s'],
          ['Rotation period', '10 h 33 min'],
          ['Light travel from Sun', '1 h 19 min'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', '96% H₂, 3% He, trace CH₄ & NH₃'],
          ['Moons', 'More than 290 confirmed (Titan, Enceladus, Mimas, Rhea)'],
          ['Rings', 'Water-ice rings spanning 282,000 km'],
          ['Name origin', 'Roman god of agriculture and time'],
        ],
      },
    ],
    funFacts: [
      'Saturn’s rings extend up to 282,000 km from the planet, yet the main rings are typically only about 10 meters thick.',
      'Saturn’s mean density (0.687 g/cm³) is lower than liquid water — the lowest of any planet.',
      'A giant six-sided jet stream called the Saturn Hexagon swirls permanently around its north pole.',
      'Its largest moon Titan has a thick nitrogen atmosphere and liquid methane lakes, rivers, and rain.',
    ],
    source: 'https://science.nasa.gov/saturn/facts/',
  },
  uranus: {
    name: 'Uranus',
    type: 'Ice giant',
    description: 'An ice giant tipped on its side. Methane in its upper atmosphere absorbs red light and gives the planet its calm blue-green color.',
    highlights: [
      ['Diameter', '51,118 km'],
      ['Gravity', '0.89 g'],
      ['Cloud temp', '−195 °C'],
      ['Year', '84 years'],
    ],
    compare: 'A 70 kg person would weigh 62.0 kg at Uranus’s 1-bar cloud tops.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '25,362 km'],
          ['Equatorial diameter', '51,118 km (4.01× Earth)'],
          ['Mass', '8.681 × 10²⁵ kg (14.5× Earth)'],
          ['Gravity (1 bar)', '8.69 m/s² (0.89 g)'],
          ['Escape velocity', '21.3 km/s'],
          ['Mean density', '1.270 g/cm³'],
          ['Axial tilt', '97.77° (sideways)'],
          ['Cloud-top temp', '−195 °C (min −224 °C)'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Sun', '2.87 billion km (19.2 AU)'],
          ['Orbital period (year)', '84.0 Earth years'],
          ['Orbital speed', '6.80 km/s'],
          ['Rotation period', '17 h 14 min (retrograde)'],
          ['Light travel from Sun', '2 h 40 min'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', '83% H₂, 15% He, 2.3% CH₄'],
          ['Moons', '29 known (Titania, Oberon, Miranda, Ariel)'],
          ['Rings', '13 narrow dark rings'],
          ['Name origin', 'Greek god of the sky (found 1781)'],
        ],
      },
    ],
    funFacts: [
      'Uranus is tilted about 98° on its side, so each pole gets 42 years of continuous sunlight followed by 42 years of darkness.',
      'It was the first planet discovered with a telescope, spotted by William Herschel in 1781.',
      'Methane gas in its atmosphere absorbs red light and reflects cyan-blue light back into space.',
      'Uranus’s moons are named after characters from the works of William Shakespeare and Alexander Pope.',
    ],
    source: 'https://science.nasa.gov/uranus/facts/',
  },
  neptune: {
    name: 'Neptune',
    type: 'Ice giant',
    description: 'The most distant major planet, a dark and cold ice giant whipped by supersonic winds and circled by faint ring arcs.',
    highlights: [
      ['Diameter', '49,528 km'],
      ['Gravity', '1.14 g'],
      ['Cloud temp', '−200 °C'],
      ['Year', '164.8 years'],
    ],
    compare: 'A 70 kg person would weigh 79.6 kg at Neptune’s 1-bar cloud tops.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '24,622 km'],
          ['Equatorial diameter', '49,528 km (3.88× Earth)'],
          ['Mass', '1.024 × 10²⁶ kg (17.1× Earth)'],
          ['Gravity (1 bar)', '11.15 m/s² (1.14 g)'],
          ['Escape velocity', '23.5 km/s'],
          ['Mean density', '1.638 g/cm³'],
          ['Axial tilt', '28.32°'],
          ['Cloud-top temp', '−200 °C (73 K at 1 bar)'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Sun', '4.50 billion km (30.1 AU)'],
          ['Orbital period (year)', '164.8 Earth years'],
          ['Orbital speed', '5.43 km/s'],
          ['Rotation period', '16 h 6 min'],
          ['Light travel from Sun', '4 h 10 min'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', '80% H₂, 19% He, 1.5% CH₄'],
          ['Moons', '16 known (Triton, Proteus, Nereid)'],
          ['Rings', '5 faint rings + ring arcs'],
          ['Name origin', 'Roman god of the sea (predicted 1846)'],
        ],
      },
    ],
    funFacts: [
      'Neptune was the first planet found by mathematical prediction rather than sky surveys, in 1846.',
      'Its winds exceed 2,100 km/h — faster than the speed of sound and the fastest in the solar system.',
      'One Neptune year lasts 164.8 Earth years; it completed its first full orbit since discovery in 2011.',
      'Its largest moon Triton orbits backward and erupts geysers of nitrogen ice.',
    ],
    source: 'https://science.nasa.gov/neptune/facts/',
  },
  phobos: {
    name: 'Phobos',
    type: 'Moon of Mars',
    parent: 'mars',
    description: 'The larger of Mars’s two small, lumpy moons. This dark, dusty rock circles Mars closer than any other moon orbits its planet.',
    highlights: [
      ['Size', '27 × 22 × 18 km'],
      ['Gravity', '0.0006 g'],
      ['Surface temp', '−112 to −4 °C'],
      ['Orbit', '7.7 hours'],
    ],
    compare: 'A 70 kg person would weigh about 41 grams on Phobos.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '11.08 km'],
          ['Dimensions', '27 × 22 × 18 km'],
          ['Mass', '1.06 × 10¹⁶ kg'],
          ['Surface gravity', '0.0058 m/s² (average)'],
          ['Escape velocity', '11 m/s'],
          ['Mean density', '1.87 g/cm³'],
          ['Surface temp', '−112 °C to −4 °C'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Mars', '9,378 km (center to center)'],
          ['Orbital period', '7.65 hours (0.319 days)'],
          ['Rotation period', 'Synchronous (tidally locked)'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', 'None'],
          ['Surface', 'Dark rock similar to carbon-rich meteorites, covered in dust'],
          ['Discovered', 'Asaph Hall, 1877'],
          ['Name origin', 'Greek for “fear”, a son of Ares (Mars)'],
        ],
      },
    ],
    funFacts: [
      'Phobos is creeping toward Mars by about 1.8 meters every hundred years and should crash or break into a ring in about 50 million years.',
      'It circles Mars three times a day, faster than Mars itself rotates.',
      'Its largest crater, Stickney, is about 9 km wide and named after the discoverer’s wife, Chloe Angeline Stickney Hall.',
      'Sunlit ground can reach −4 °C while the night side a few kilometers away drops to −112 °C.',
    ],
    source: 'https://science.nasa.gov/mars/moons/phobos/',
  },
  deimos: {
    name: 'Deimos',
    type: 'Moon of Mars',
    parent: 'mars',
    description: 'Mars’s smaller, outer moon. A thick blanket of dust smooths its lumpy surface and partly fills its craters.',
    highlights: [
      ['Size', '15 × 12 × 11 km'],
      ['Gravity', '0.0003 g'],
      ['Discovered', '1877'],
      ['Orbit', '30.3 hours'],
    ],
    compare: 'A 70 kg person would weigh about 18 grams on Deimos.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '6.2 km'],
          ['Dimensions', '15 × 12 × 11 km'],
          ['Mass', '1.44 × 10¹⁵ kg'],
          ['Surface gravity', '0.0025 m/s² (average)'],
          ['Escape velocity', '5.6 m/s'],
          ['Mean density', '1.47 g/cm³'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Mars', '23,459 km (center to center)'],
          ['Orbital period', '30.3 hours (1.262 days)'],
          ['Rotation period', 'Synchronous (tidally locked)'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', 'None'],
          ['Surface', 'Dark carbon-rich rock under loose regolith'],
          ['Discovered', 'Asaph Hall, 1877'],
          ['Name origin', 'Greek for “dread”, brother of Phobos'],
        ],
      },
    ],
    funFacts: [
      'Deimos goes around Mars about every 30 hours, a little slower than Mars spins.',
      'Its largest crater is only about 2.3 km across.',
      'Its surface looks smoother than Phobos because loose dust has partly filled its craters.',
      'A layer of crushed rock up to about 100 meters deep may cover it.',
    ],
    source: 'https://science.nasa.gov/mars/moons/deimos/',
  },
  io: {
    name: 'Io',
    type: 'Moon of Jupiter',
    parent: 'jupiter',
    description: 'The innermost of Jupiter’s four large moons and the most volcanically active world in the solar system. Sulfur paints its surface yellow, orange, and red.',
    highlights: [
      ['Diameter', '3,643 km'],
      ['Gravity', '0.183 g'],
      ['Surface temp', '≈ −145 °C'],
      ['Orbit', '1.77 days'],
    ],
    compare: 'A 70 kg person would weigh 12.8 kg on Io.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '1,821.5 km'],
          ['Diameter', '3,643 km (1.05× the Moon)'],
          ['Mass', '8.93 × 10²² kg (1.22× the Moon)'],
          ['Surface gravity', '1.80 m/s² (0.183 g)'],
          ['Escape velocity', '2.56 km/s'],
          ['Mean density', '3.53 g/cm³'],
          ['Surface temp', '≈ −145 °C (away from volcanoes)'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Jupiter', '421,800 km'],
          ['Orbital period', '1.769 Earth days'],
          ['Rotation period', 'Synchronous (tidally locked)'],
          ['Resonance', '4:2:1 with Europa and Ganymede'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', 'Thin sulfur dioxide'],
          ['Interior', 'Silicate rock around an iron core'],
          ['Discovered', 'Galileo Galilei, 1610'],
          ['Name origin', 'Io, a mortal loved by Zeus in Greek myth'],
        ],
      },
    ],
    funFacts: [
      'Io has hundreds of active volcanoes, some throwing lava fountains dozens of kilometers high.',
      'Jupiter’s pull makes Io’s solid surface bulge up and down by as much as 100 meters.',
      'Io acts like an electric generator, driving about 400,000 volts and a 3-million-ampere current through Jupiter’s magnetic field.',
      'Jupiter’s magnetic field strips about a tonne of material from Io every second, forming a ring of charged gas called the plasma torus.',
    ],
    source: 'https://science.nasa.gov/jupiter/jupiter-moons/io/facts/',
  },
  europa: {
    name: 'Europa',
    type: 'Moon of Jupiter',
    parent: 'jupiter',
    description: 'A smooth, ice-covered moon laced with cracks. Beneath its shell lies a salty ocean that makes Europa one of the best places to look for life beyond Earth.',
    highlights: [
      ['Diameter', '3,122 km'],
      ['Gravity', '0.134 g'],
      ['Surface temp', '−220 to −140 °C'],
      ['Orbit', '3.55 days'],
    ],
    compare: 'A 70 kg person would weigh 9.4 kg on Europa.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '1,560.8 km'],
          ['Diameter', '3,122 km (0.90× the Moon)'],
          ['Mass', '4.80 × 10²² kg (0.65× the Moon)'],
          ['Surface gravity', '1.31 m/s² (0.134 g)'],
          ['Escape velocity', '2.03 km/s'],
          ['Mean density', '3.01 g/cm³'],
          ['Surface temp', '−220 °C (poles) to −140 °C (equator at midday)'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Jupiter', '671,100 km'],
          ['Orbital period', '3.551 Earth days'],
          ['Rotation period', 'Synchronous (tidally locked)'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', 'Very thin oxygen'],
          ['Interior', 'Ice shell 15–25 km thick over a salty ocean, rocky mantle, iron core'],
          ['Discovered', 'Galileo Galilei, 1610'],
          ['Name origin', 'Europa, a woman carried off by Zeus in Greek myth'],
        ],
      },
    ],
    funFacts: [
      'Europa’s hidden ocean may hold about twice as much water as all of Earth’s oceans.',
      'Its surface is only 40 to 90 million years old, very young for a moon.',
      'Its icy surface reflects about 5.5 times more sunlight than our Moon.',
      'Io orbits Jupiter four times and Europa twice for every single orbit of Ganymede.',
    ],
    source: 'https://science.nasa.gov/jupiter/jupiter-moons/europa/europa-facts/',
  },
  ganymede: {
    name: 'Ganymede',
    type: 'Moon of Jupiter',
    parent: 'jupiter',
    description: 'The largest moon in the solar system, bigger than the planet Mercury. Dark, ancient terrain alternates with younger grooved bands of ice.',
    highlights: [
      ['Diameter', '5,262 km'],
      ['Gravity', '0.146 g'],
      ['Surface temp', '−183 to −113 °C'],
      ['Orbit', '7.15 days'],
    ],
    compare: 'A 70 kg person would weigh 10.2 kg on Ganymede.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '2,631.2 km'],
          ['Diameter', '5,262 km (1.08× Mercury)'],
          ['Mass', '1.48 × 10²³ kg (2.02× the Moon)'],
          ['Surface gravity', '1.43 m/s² (0.146 g)'],
          ['Escape velocity', '2.74 km/s'],
          ['Mean density', '1.94 g/cm³'],
          ['Surface temp', '−183 °C to −113 °C (daytime)'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Jupiter', '1,070,400 km'],
          ['Orbital period', '7.155 Earth days'],
          ['Rotation period', 'Synchronous (tidally locked)'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', 'Very thin oxygen'],
          ['Interior', 'Iron core, rock mantle, ice shell over a saltwater ocean'],
          ['Magnetic field', 'Yes, the only moon known to make its own'],
          ['Discovered', 'Galileo Galilei, 1610'],
          ['Name origin', 'Ganymede, cupbearer of the Greek gods'],
        ],
      },
    ],
    funFacts: [
      'Ganymede is the largest moon in the solar system, larger than both Mercury and Pluto.',
      'It is the only moon known to have its own magnetic field, which lights up auroras around its poles.',
      'Its underground ocean may hold more water than all the water on Earth’s surface.',
      'Hubble scientists found that ocean by watching how Ganymede’s auroras rock back and forth.',
    ],
    source: 'https://science.nasa.gov/jupiter/jupiter-moons/ganymede/facts/',
  },
  callisto: {
    name: 'Callisto',
    type: 'Moon of Jupiter',
    parent: 'jupiter',
    description: 'A dark, ancient moon about the size of Mercury, covered in craters from end to end. Its surface has barely changed in about 4 billion years.',
    highlights: [
      ['Diameter', '4,821 km'],
      ['Gravity', '0.126 g'],
      ['Discovered', '1610'],
      ['Orbit', '16.7 days'],
    ],
    compare: 'A 70 kg person would weigh 8.8 kg on Callisto.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '2,410.3 km'],
          ['Diameter', '4,821 km (0.99× Mercury)'],
          ['Mass', '1.08 × 10²³ kg (1.47× the Moon)'],
          ['Surface gravity', '1.24 m/s² (0.126 g)'],
          ['Escape velocity', '2.44 km/s'],
          ['Mean density', '1.83 g/cm³'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Jupiter', '1,882,700 km'],
          ['Orbital period', '16.69 Earth days'],
          ['Rotation period', 'Synchronous (tidally locked)'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', 'Very thin carbon dioxide, with oxygen and hydrogen'],
          ['Interior', 'Mixed ice and rock, possibly with a deep ocean'],
          ['Discovered', 'Galileo Galilei, 1610'],
          ['Name origin', 'Callisto, turned into a bear by Zeus in Greek myth'],
        ],
      },
    ],
    funFacts: [
      'Callisto’s surface is the oldest and most heavily cratered in the solar system, about 4 billion years old.',
      'It is almost exactly the size of Mercury but has only about a third of Mercury’s mass.',
      'Galileo spacecraft data hint at a salty ocean far below the surface, though its depth is still debated.',
      'It is the only one of Jupiter’s four large moons outside the Io–Europa–Ganymede orbital rhythm.',
    ],
    source: 'https://science.nasa.gov/jupiter/jupiter-moons/callisto/facts/',
  },
  mimas: {
    name: 'Mimas',
    type: 'Moon of Saturn',
    parent: 'saturn',
    description: 'A small, icy moon of Saturn dominated by one enormous crater, Herschel, which gives it a striking resemblance to a famous movie space station.',
    highlights: [
      ['Diameter', '396 km'],
      ['Gravity', '0.0065 g'],
      ['Surface temp', '≈ −196 °C'],
      ['Orbit', '22.6 hours'],
    ],
    compare: 'A 70 kg person would weigh 0.46 kg on Mimas.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '198.2 km'],
          ['Dimensions', '416 × 394 × 382 km'],
          ['Mass', '3.75 × 10¹⁹ kg'],
          ['Surface gravity', '0.064 m/s² (0.0065 g)'],
          ['Escape velocity', '0.16 km/s'],
          ['Mean density', '1.15 g/cm³'],
          ['Surface temp', '≈ −196 °C (77 K)'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Saturn', '185,520 km'],
          ['Orbital period', '22.6 hours (0.942 days)'],
          ['Rotation period', 'Synchronous (tidally locked)'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', 'None'],
          ['Composition', 'Almost entirely water ice'],
          ['Discovered', 'William Herschel, 1789'],
          ['Name origin', 'Mimas, a giant of Greek myth'],
        ],
      },
    ],
    funFacts: [
      'Herschel Crater is 130 km wide, a third of the moon’s width.',
      'The crater’s central peak rises about 6 km, two-thirds the height of Mount Everest.',
      'A Cassini heat map of Mimas looks like the 1980s video game character Pac-Man.',
      'Mimas’s gravity clears the Cassini Division, the widest gap in Saturn’s rings.',
    ],
    source: 'https://science.nasa.gov/saturn/moons/mimas/',
  },
  enceladus: {
    name: 'Enceladus',
    type: 'Moon of Saturn',
    parent: 'saturn',
    description: 'A small, brilliant white moon with a global ocean under its ice. Jets of water vapor and ice burst from cracks near its south pole.',
    highlights: [
      ['Diameter', '504 km'],
      ['Gravity', '0.012 g'],
      ['Surface temp', '≈ −201 °C'],
      ['Orbit', '32.9 hours'],
    ],
    compare: 'A 70 kg person would weigh 0.81 kg on Enceladus.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '252.1 km'],
          ['Dimensions', '514 × 502 × 496 km'],
          ['Mass', '1.08 × 10²⁰ kg'],
          ['Surface gravity', '0.113 m/s² (0.012 g)'],
          ['Escape velocity', '0.24 km/s'],
          ['Mean density', '1.61 g/cm³'],
          ['Surface temp', '≈ −201 °C (72 K)'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Saturn', '238,020 km'],
          ['Orbital period', '32.9 hours (1.370 days)'],
          ['Rotation period', 'Synchronous (tidally locked)'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', 'Water vapor plume over the south pole'],
          ['Interior', 'Ice shell 20–25 km thick over a global salty ocean'],
          ['Discovered', 'William Herschel, 1789'],
          ['Name origin', 'Enceladus, a giant of Greek myth'],
        ],
      },
    ],
    funFacts: [
      'Enceladus reflects almost all the sunlight that hits it, making it the most reflective body in the solar system.',
      'Jets from its “tiger stripe” cracks spray ice and gas into space at about 400 meters per second.',
      'Those jets supply the ice that forms Saturn’s E ring.',
      'Tiny silica grains in the spray point to hot vents on the ocean floor, above 90 °C.',
    ],
    source: 'https://science.nasa.gov/saturn/moons/enceladus/',
  },
  tethys: {
    name: 'Tethys',
    type: 'Moon of Saturn',
    parent: 'saturn',
    description: 'A bright moon made almost entirely of water ice, marked by a giant impact crater and a canyon that runs most of the way around it.',
    highlights: [
      ['Diameter', '1,062 km'],
      ['Gravity', '0.015 g'],
      ['Surface temp', '≈ −187 °C'],
      ['Orbit', '1.89 days'],
    ],
    compare: 'A 70 kg person would weigh 1.0 kg on Tethys.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '531.1 km'],
          ['Dimensions', '1,076 × 1,056 × 1,052 km'],
          ['Mass', '6.18 × 10²⁰ kg'],
          ['Surface gravity', '0.146 m/s² (0.015 g)'],
          ['Escape velocity', '0.39 km/s'],
          ['Mean density', '0.98 g/cm³'],
          ['Surface temp', '≈ −187 °C (86 K)'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Saturn', '294,660 km'],
          ['Orbital period', '1.888 Earth days'],
          ['Rotation period', 'Synchronous (tidally locked)'],
          ['Co-orbital moons', 'Telesto and Calypso'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', 'None'],
          ['Composition', 'Almost pure water ice'],
          ['Discovered', 'Giovanni Domenico Cassini, 1684'],
          ['Name origin', 'Tethys, a Titan goddess of the sea'],
        ],
      },
    ],
    funFacts: [
      'Odysseus Crater is 400 km wide, nearly two-fifths of Tethys’s diameter.',
      'Ithaca Chasma, a canyon up to 100 km wide and 3 to 5 km deep, runs about 2,000 km from pole to pole.',
      'Two tiny moons, Telesto and Calypso, share its orbit, one 60° ahead and one 60° behind.',
      'Tethys is barely denser than water, so it is almost pure ice.',
    ],
    source: 'https://science.nasa.gov/saturn/moons/tethys/',
  },
  dione: {
    name: 'Dione',
    type: 'Moon of Saturn',
    parent: 'saturn',
    description: 'An icy, cratered moon whose trailing side is streaked with bright cliffs of fresh ice hundreds of meters tall.',
    highlights: [
      ['Diameter', '1,123 km'],
      ['Gravity', '0.024 g'],
      ['Surface temp', '≈ −186 °C'],
      ['Orbit', '2.74 days'],
    ],
    compare: 'A 70 kg person would weigh 1.7 kg on Dione.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '561.4 km'],
          ['Dimensions', '1,126 × 1,122 × 1,120 km'],
          ['Mass', '1.10 × 10²¹ kg'],
          ['Surface gravity', '0.232 m/s² (0.024 g)'],
          ['Escape velocity', '0.51 km/s'],
          ['Mean density', '1.48 g/cm³'],
          ['Surface temp', '≈ −186 °C (87 K)'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Saturn', '377,400 km'],
          ['Orbital period', '2.737 Earth days'],
          ['Rotation period', 'Synchronous (tidally locked)'],
          ['Co-orbital moons', 'Helene and Polydeuces'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', 'None to speak of'],
          ['Interior', 'Rocky core making up about a third of its mass, the rest ice'],
          ['Discovered', 'Giovanni Domenico Cassini, 1684'],
          ['Name origin', 'Dione, a Titan goddess in Greek myth'],
        ],
      },
    ],
    funFacts: [
      'Dione orbits Saturn at about the same distance as our Moon orbits Earth.',
      'Its “wispy” streaks turned out to be bright ice cliffs hundreds of meters tall.',
      'Two tiny moons, Helene and Polydeuces, share its orbit.',
      'Its back side is more cratered than its front, so an impact may once have spun Dione around.',
    ],
    source: 'https://science.nasa.gov/saturn/moons/dione/',
  },
  rhea: {
    name: 'Rhea',
    type: 'Moon of Saturn',
    parent: 'saturn',
    description: 'Saturn’s second-largest moon, a cold, cratered ball of ice and rock with a whisper-thin atmosphere of oxygen and carbon dioxide.',
    highlights: [
      ['Diameter', '1,527 km'],
      ['Gravity', '0.027 g'],
      ['Surface temp', '−220 to −174 °C'],
      ['Orbit', '4.52 days'],
    ],
    compare: 'A 70 kg person would weigh 1.9 kg on Rhea.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '763.5 km'],
          ['Dimensions', '1,530 × 1,526 × 1,524 km'],
          ['Mass', '2.31 × 10²¹ kg'],
          ['Surface gravity', '0.264 m/s² (0.027 g)'],
          ['Escape velocity', '0.64 km/s'],
          ['Mean density', '1.24 g/cm³'],
          ['Surface temp', '−220 °C (shade) to −174 °C (sunlit)'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Saturn', '527,040 km'],
          ['Orbital period', '4.518 Earth days'],
          ['Rotation period', 'Synchronous (tidally locked)'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', 'Very thin oxygen and carbon dioxide'],
          ['Composition', 'About three-quarters ice and one-quarter rock'],
          ['Discovered', 'Giovanni Domenico Cassini, 1672'],
          ['Name origin', 'Rhea, mother of the gods in Greek myth'],
        ],
      },
    ],
    funFacts: [
      'Rhea is Saturn’s second-largest moon after Titan.',
      'In 2010 Cassini sampled oxygen in Rhea’s thin atmosphere, the first time a spacecraft captured oxygen molecules at a world other than Earth.',
      'That oxygen forms when particles trapped in Saturn’s magnetic field strike Rhea’s icy surface.',
      'Its bright “wisps” are cliffs of fresh ice along canyon walls.',
    ],
    source: 'https://science.nasa.gov/saturn/moons/rhea/',
  },
  titan: {
    name: 'Titan',
    type: 'Moon of Saturn',
    parent: 'saturn',
    description: 'Saturn’s largest moon hides under a thick orange haze. It is the only moon with a dense atmosphere and has rivers, lakes, and seas of liquid methane.',
    highlights: [
      ['Diameter', '5,150 km'],
      ['Gravity', '0.138 g'],
      ['Surface temp', '−179 °C'],
      ['Orbit', '15.9 days'],
    ],
    compare: 'A 70 kg person would weigh 9.7 kg on Titan.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '2,574.8 km'],
          ['Diameter', '5,150 km (1.06× Mercury)'],
          ['Mass', '1.35 × 10²³ kg (1.83× the Moon)'],
          ['Surface gravity', '1.35 m/s² (0.138 g)'],
          ['Escape velocity', '2.64 km/s'],
          ['Mean density', '1.88 g/cm³'],
          ['Surface temp', '−179 °C (94 K)'],
          ['Surface pressure', '1.5 bar (about 45% above Earth)'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Saturn', '1,221,870 km'],
          ['Orbital period', '15.95 Earth days'],
          ['Rotation period', 'Synchronous (tidally locked)'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', 'About 95% nitrogen, 5% methane'],
          ['Interior', 'Water-ice crust over a salty ocean and a rocky core'],
          ['Discovered', 'Christiaan Huygens, 1655'],
          ['Name origin', 'The Titans of Greek myth'],
        ],
      },
    ],
    funFacts: [
      'Titan is the only moon with a thick atmosphere, which reaches about 600 km above the surface.',
      'It is the only world besides Earth known to have rivers, lakes, and seas on its surface, filled with liquid methane and ethane.',
      'The Huygens probe landed on Titan on January 14, 2005, the farthest landing ever made, and sent data for 72 minutes.',
      'The air pressure on Titan’s surface matches being about 5 meters underwater on Earth.',
    ],
    source: 'https://science.nasa.gov/saturn/moons/titan/facts/',
  },
  iapetus: {
    name: 'Iapetus',
    type: 'Moon of Saturn',
    parent: 'saturn',
    description: 'A two-faced moon: its leading side is as dark as coal and its trailing side bright as snow. A mountain ridge wraps around its equator.',
    highlights: [
      ['Diameter', '1,469 km'],
      ['Gravity', '0.023 g'],
      ['Surface temp', '−160 to −145 °C'],
      ['Orbit', '79.3 days'],
    ],
    compare: 'A 70 kg person would weigh 1.6 kg on Iapetus.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '734.3 km'],
          ['Dimensions', '1,492 × 1,492 × 1,424 km'],
          ['Mass', '1.81 × 10²¹ kg'],
          ['Surface gravity', '0.224 m/s² (0.023 g)'],
          ['Escape velocity', '0.57 km/s'],
          ['Mean density', '1.09 g/cm³'],
          ['Surface temp', '−160 °C (bright) to −145 °C (dark)'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Saturn', '3,560,850 km'],
          ['Orbital period', '79.33 Earth days'],
          ['Rotation period', 'Synchronous (tidally locked)'],
          ['Orbital tilt', 'About 15° to Saturn’s equator'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', 'None'],
          ['Composition', 'About three-quarters ice, one-quarter rock'],
          ['Discovered', 'Giovanni Domenico Cassini, 1671'],
          ['Name origin', 'Iapetus, a Titan, father of Atlas and Prometheus'],
        ],
      },
    ],
    funFacts: [
      'One half of Iapetus is as dark as coal and the other half is as bright as snow.',
      'Cassini noticed this in 1671 because he could only see Iapetus on one side of Saturn.',
      'A mountain ridge up to about 10 km high runs around its equator, making it look like a walnut.',
      'Its tilted, distant orbit makes it the only large moon with a good view of Saturn’s rings.',
    ],
    source: 'https://science.nasa.gov/saturn/moons/iapetus/',
  },
  miranda: {
    name: 'Miranda',
    type: 'Moon of Uranus',
    parent: 'uranus',
    description: 'The smallest and innermost of Uranus’s five large moons. Its jumbled surface of canyons, ridges, and cliffs looks pieced together.',
    highlights: [
      ['Diameter', '472 km'],
      ['Gravity', '0.008 g'],
      ['Discovered', '1948'],
      ['Orbit', '1.41 days'],
    ],
    compare: 'A 70 kg person would weigh 0.55 kg on Miranda.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '235.8 km'],
          ['Dimensions', '480 × 468 × 466 km'],
          ['Mass', '6.4 × 10¹⁹ kg'],
          ['Surface gravity', '0.077 m/s² (0.008 g)'],
          ['Escape velocity', '0.19 km/s'],
          ['Mean density', '1.18 g/cm³'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Uranus', '129,900 km'],
          ['Orbital period', '1.413 Earth days'],
          ['Rotation period', 'Synchronous (tidally locked)'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', 'None'],
          ['Composition', 'Roughly equal parts water ice and rock'],
          ['Discovered', 'Gerard Kuiper, 1948'],
          ['Name origin', 'Prospero’s daughter in Shakespeare’s The Tempest'],
        ],
      },
    ],
    funFacts: [
      'Miranda looks as if it were stitched together from mismatched pieces, like Frankenstein’s monster.',
      'Its canyons are up to 12 times as deep as the Grand Canyon.',
      'A rock dropped off its tallest cliff would fall for about 10 minutes before hitting the bottom.',
      'It was the last of Uranus’s moons found before Voyager 2 arrived in 1986.',
    ],
    source: 'https://science.nasa.gov/uranus/moons/miranda/',
  },
  ariel: {
    name: 'Ariel',
    type: 'Moon of Uranus',
    parent: 'uranus',
    description: 'The brightest of Uranus’s large moons, with a young-looking surface crossed by long fault valleys.',
    highlights: [
      ['Diameter', '1,158 km'],
      ['Gravity', '0.025 g'],
      ['Discovered', '1851'],
      ['Orbit', '2.52 days'],
    ],
    compare: 'A 70 kg person would weigh 1.8 kg on Ariel.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '578.9 km'],
          ['Dimensions', '1,162 × 1,156 × 1,155 km'],
          ['Mass', '1.25 × 10²¹ kg'],
          ['Surface gravity', '0.249 m/s² (0.025 g)'],
          ['Escape velocity', '0.54 km/s'],
          ['Mean density', '1.54 g/cm³'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Uranus', '190,900 km'],
          ['Orbital period', '2.520 Earth days'],
          ['Rotation period', 'Synchronous (tidally locked)'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', 'None'],
          ['Composition', 'Water ice and rock in about equal parts, with carbon dioxide ice'],
          ['Discovered', 'William Lassell, 1851'],
          ['Name origin', 'A spirit in Shakespeare’s The Tempest'],
        ],
      },
    ],
    funFacts: [
      'Ariel has the brightest surface of Uranus’s five large moons.',
      'It also has the youngest-looking surface among them, with few large craters.',
      'Long valleys called grabens, where the crust dropped between faults, cut across it.',
      'William Lassell found Ariel and Umbriel on the same night in 1851.',
    ],
    source: 'https://science.nasa.gov/uranus/moons/ariel/',
  },
  umbriel: {
    name: 'Umbriel',
    type: 'Moon of Uranus',
    parent: 'uranus',
    description: 'The darkest of Uranus’s large moons, an old, heavily cratered world with one mysterious bright ring.',
    highlights: [
      ['Diameter', '1,169 km'],
      ['Gravity', '0.025 g'],
      ['Discovered', '1851'],
      ['Orbit', '4.14 days'],
    ],
    compare: 'A 70 kg person would weigh 1.8 kg on Umbriel.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '584.7 km'],
          ['Diameter', '1,169 km'],
          ['Mass', '1.28 × 10²¹ kg'],
          ['Surface gravity', '0.249 m/s² (0.025 g)'],
          ['Escape velocity', '0.54 km/s'],
          ['Mean density', '1.52 g/cm³'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Uranus', '266,000 km'],
          ['Orbital period', '4.144 Earth days'],
          ['Rotation period', 'Synchronous (tidally locked)'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', 'None'],
          ['Composition', 'Water ice and rock'],
          ['Discovered', 'William Lassell, 1851'],
          ['Name origin', 'A gloomy spirit in Alexander Pope’s The Rape of the Lock'],
        ],
      },
    ],
    funFacts: [
      'Umbriel reflects only about 16% of the sunlight that hits it, the least of Uranus’s large moons.',
      'It was discovered on the same night as Ariel.',
      'Voyager 2 spotted a bright ring about 140 km wide on its otherwise dark surface.',
      'Nobody knows for sure what darkened its ancient, cratered surface.',
    ],
    source: 'https://science.nasa.gov/uranus/moons/umbriel/',
  },
  titania: {
    name: 'Titania',
    type: 'Moon of Uranus',
    parent: 'uranus',
    description: 'Uranus’s largest moon, a gray world of ice and rock split by fault valleys more than a thousand kilometers long.',
    highlights: [
      ['Diameter', '1,578 km'],
      ['Gravity', '0.037 g'],
      ['Discovered', '1787'],
      ['Orbit', '8.71 days'],
    ],
    compare: 'A 70 kg person would weigh 2.6 kg on Titania.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '788.9 km'],
          ['Diameter', '1,578 km'],
          ['Mass', '3.40 × 10²¹ kg'],
          ['Surface gravity', '0.365 m/s² (0.037 g)'],
          ['Escape velocity', '0.76 km/s'],
          ['Mean density', '1.65 g/cm³'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Uranus', '436,300 km'],
          ['Orbital period', '8.706 Earth days'],
          ['Rotation period', 'Synchronous (tidally locked)'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', 'None'],
          ['Composition', 'Water ice and rock, with a neutral gray surface'],
          ['Discovered', 'William Herschel, 1787'],
          ['Name origin', 'Queen of the fairies in Shakespeare’s A Midsummer Night’s Dream'],
        ],
      },
    ],
    funFacts: [
      'Titania is the largest of Uranus’s moons and the eighth-largest moon in the solar system.',
      'Its fault valleys stretch up to about 1,600 km.',
      'William Herschel discovered Titania and Oberon on the same night.',
      'Voyager 2 photographed it nearly 200 years after its discovery and found signs of past geologic activity.',
    ],
    source: 'https://science.nasa.gov/uranus/moons/titania/',
  },
  oberon: {
    name: 'Oberon',
    type: 'Moon of Uranus',
    parent: 'uranus',
    description: 'The outermost of Uranus’s large moons, an old, heavily cratered world of ice and rock.',
    highlights: [
      ['Diameter', '1,523 km'],
      ['Gravity', '0.036 g'],
      ['Discovered', '1787'],
      ['Orbit', '13.5 days'],
    ],
    compare: 'A 70 kg person would weigh 2.5 kg on Oberon.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '761.4 km'],
          ['Diameter', '1,523 km'],
          ['Mass', '3.08 × 10²¹ kg'],
          ['Surface gravity', '0.354 m/s² (0.036 g)'],
          ['Escape velocity', '0.73 km/s'],
          ['Mean density', '1.66 g/cm³'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Uranus', '583,500 km'],
          ['Orbital period', '13.46 Earth days'],
          ['Rotation period', 'Synchronous (tidally locked)'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', 'None'],
          ['Composition', 'About half water ice, half rock'],
          ['Discovered', 'William Herschel, 1787'],
          ['Name origin', 'King of the fairies in Shakespeare’s A Midsummer Night’s Dream'],
        ],
      },
    ],
    funFacts: [
      'Oberon is Uranus’s second-largest moon, only slightly smaller than Titania.',
      'It was discovered on the same night as Titania.',
      'Its heavily cratered surface has at least one mountain about 6 km tall.',
      'It orbits farther from Uranus than any of the other four large moons.',
    ],
    source: 'https://science.nasa.gov/uranus/moons/oberon/',
  },
  triton: {
    name: 'Triton',
    type: 'Moon of Neptune',
    parent: 'neptune',
    description: 'Neptune’s largest moon orbits backward and is probably a captured world from the Kuiper Belt. Its frozen nitrogen surface erupts with geysers.',
    highlights: [
      ['Diameter', '2,705 km'],
      ['Gravity', '0.080 g'],
      ['Surface temp', '−235 °C'],
      ['Orbit', '5.88 days'],
    ],
    compare: 'A 70 kg person would weigh 5.6 kg on Triton.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '1,352.6 km'],
          ['Diameter', '2,705 km (0.78× the Moon)'],
          ['Mass', '2.14 × 10²² kg (0.29× the Moon)'],
          ['Surface gravity', '0.78 m/s² (0.080 g)'],
          ['Escape velocity', '1.45 km/s'],
          ['Mean density', '2.06 g/cm³'],
          ['Surface temp', '−235 °C (38 K)'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Distance from Neptune', '354,760 km'],
          ['Orbital period', '5.877 Earth days'],
          ['Orbit direction', 'Retrograde (opposite Neptune’s spin)'],
          ['Rotation period', 'Synchronous (tidally locked)'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', 'Thin nitrogen with a little methane'],
          ['Interior', 'Nitrogen-frost crust over an icy mantle and a rock-metal core'],
          ['Discovered', 'William Lassell, 1846'],
          ['Name origin', 'Triton, son of Poseidon (Neptune)'],
        ],
      },
    ],
    funFacts: [
      'Triton is the only large moon that orbits in the opposite direction to its planet’s spin.',
      'It is probably a captured Kuiper Belt object, a cousin of Pluto.',
      'Voyager 2 saw geyser plumes rise about 8 km and drift 150 km downwind.',
      'At −235 °C it is one of the coldest places known in the solar system.',
    ],
    source: 'https://science.nasa.gov/neptune/moons/triton/',
  },
  pluto: {
    name: 'Pluto',
    type: 'Dwarf planet',
    description: 'An icy world in the Kuiper Belt, with dark equatorial terrain, water-ice mountains, and a bright heart. A nitrogen-ice glacier called Sputnik Planitia fills the western half of the heart.',
    highlights: [
      ['Diameter', '2,377 km'],
      ['Gravity', '0.063 g'],
      ['Rotation', '6.39 Earth days'],
      ['Year', '248 Earth years'],
    ],
    compare: 'A 70 kg person would weigh as much on Pluto as a 4.4 kg mass weighs on Earth.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '1,188.3 km'],
          ['Mass', '1.30 × 10²² kg'],
          ['Surface gravity', '0.62 m/s²'],
          ['Escape velocity', '1.21 km/s'],
          ['Mean density', '1.85 g/cm³'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Average distance to Sun', '39.48 AU'],
          ['Orbit eccentricity', '0.249'],
          ['Orbit inclination', '17.1°'],
          ['Rotation', 'Synchronous with Charon'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Atmosphere', 'Thin nitrogen, methane, and carbon monoxide'],
          ['Known moons', 'Charon, Styx, Nix, Kerberos, and Hydra'],
          ['Discovered', 'Clyde Tombaugh, 1930'],
          ['Visited by', 'New Horizons, 2015'],
        ],
      },
    ],
    funFacts: [
      'Sputnik Planitia is a basin filled with nitrogen ice that slowly flows and overturns.',
      'New Horizons saw layers of blue haze above the surface when it looked back after the flyby.',
      'Pluto and Charon orbit a shared center of mass outside Pluto itself.',
      'A year on Pluto lasts about 248 Earth years.',
    ],
    source: 'https://science.nasa.gov/dwarf-planets/pluto/facts/',
  },
  charon: {
    name: 'Charon',
    type: 'Moon of Pluto',
    parent: 'pluto',
    description: 'Pluto’s largest moon is a water-ice world cut by long canyons. Its reddish north polar region stands out against the gray plains and craters.',
    highlights: [
      ['Diameter', '1,212 km'],
      ['Gravity', '0.029 g'],
      ['Orbit', '6.39 Earth days'],
      ['Distance to Pluto', '19,600 km'],
    ],
    compare: 'A 70 kg person would weigh as much on Charon as a 2.1 kg mass weighs on Earth.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '606 km'],
          ['Mass', '1.59 × 10²¹ kg'],
          ['Surface gravity', '0.29 m/s²'],
          ['Escape velocity', '0.59 km/s'],
          ['Mean density', '1.70 g/cm³'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Average distance from Pluto', '19,600 km, center to center'],
          ['Orbital period', '6.387 Earth days'],
          ['Rotation', 'Synchronous with Pluto'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Surface', 'Mostly water ice'],
          ['Discovered', 'James Christy, 1978'],
          ['Visited by', 'New Horizons, 2015'],
        ],
      },
    ],
    funFacts: [
      'On Charon’s near side, Pluto stays at the same spot in the sky.',
      'Charon is about half Pluto’s diameter.',
      'New Horizons visited Charon and Pluto on the same flyby in 2015.',
      'Serenity Chasma is part of a belt of canyons and faults that stretches across the moon.',
    ],
    source: 'https://science.nasa.gov/dwarf-planets/pluto/moons/charon/',
  },
  halley: {
    name: 'Halley’s Comet',
    type: 'Periodic comet',
    description: 'A dark, peanut-shaped nucleus of ice and rock that returns to the inner solar system about every 76 years. Its dust feeds the Eta Aquarid and Orionid meteor showers.',
    highlights: [
      ['Diameter', '15 × 8 km'],
      ['Gravity', '≈ 0.00005 g'],
      ['Rotation', '2.2 Earth days'],
      ['Period', '76.1 years'],
    ],
    compare: 'A 70 kg person would weigh about 0.0035 kg at Halley’s surface.',
    data: [
      {
        title: 'Physical',
        rows: [
          ['Mean radius', '5.5 km'],
          ['Nucleus dimensions', '≈ 15 × 8 × 8 km'],
          ['Mass', '≈ 2.2 × 10¹⁴ kg'],
          ['Surface gravity', '≈ 0.0005 m/s² (0.00005 g)'],
          ['Escape velocity', '≈ 2.3 m/s'],
          ['Mean density', '≈ 0.6 g/cm³'],
          ['Albedo', '0.03 (reflects 3% of sunlight)'],
          ['Rotation period', '2.2 Earth days'],
        ],
      },
      {
        title: 'Orbit & Spin',
        rows: [
          ['Perihelion', '0.587 AU (9 February 1986)'],
          ['Aphelion', '≈ 35.1 AU (beyond Neptune)'],
          ['Orbital period', '76.1 years on average (74–79 years)'],
          ['Orbit inclination', '162.3° (retrograde)'],
          ['Orbital eccentricity', '0.967'],
          ['Speed at perihelion', '54.6 km/s'],
        ],
      },
      {
        title: 'Composition & System',
        rows: [
          ['Nucleus', 'Icy dust and rock, darker than coal'],
          ['Coma & tail', 'Dust and gas released as the Sun warms the nucleus'],
          ['Meteor showers', 'Eta Aquarids (May), Orionids (October)'],
          ['Named for', 'Edmond Halley, who predicted its 1758 return'],
          ['Visited by', 'Giotto, Vega 1 and 2, Suisei, Sakigake, ISEE-3, 1986'],
          ['Next perihelion', '28 July 2061'],
        ],
      },
    ],
    funFacts: [
      'Halley was the first comet recognized as periodic, after Edmond Halley predicted its return in 1758.',
      'Its orbit runs backward around the Sun and reaches beyond Neptune at aphelion.',
      'Each pass sheds an estimated 1 to 3 meters of material from the nucleus; it has been in its current orbit for at least 16,000 years.',
      'Debris from Halley creates two meteor showers each year: the Eta Aquarids in May and the Orionids in October.',
      'Giotto passed about 600 km from the nucleus in 1986 and returned the first close images of a comet’s core.',
    ],
    source: 'https://science.nasa.gov/solar-system/comets/1p-halley/',
  },
};

const definiteNames = new Set(['sun', 'moon', 'sombrero-core']);
export const nameInSentence = key => (definiteNames.has(key) ? 'the ' : '') + worlds[key].name;

function largeNumber(value) {
  const scales = [[1e15, ' quadrillion'], [1e12, ' trillion'], [1e9, ' billion'], [1e6, ' million'], [1, '']];
  const [size, suffix] = scales.find(([threshold]) => value >= threshold) ?? [1, ''];
  return (value / size).toLocaleString('en-US', { maximumSignificantDigits: 3 }) + suffix;
}

function sizeComparison(key) {
  const world = worlds[key];
  const referenceKey = key === 'earth' ? 'moon' : key === 'moon' ? 'earth' : world.parent ? 'moon' : 'earth';
  const reference = worlds[referenceKey];
  const refName = nameInSentence(referenceKey);
  const bodyName = nameInSentence(key);
  const ratio = world.radius / reference.radius;
  const volume = ratio ** 3 * (world.polarRadius ?? world.radius) / world.radius;
  const diameter = Math.round(2 * world.radius).toLocaleString('en-US');
  const volumeText = volume >= 0.01 ? largeNumber(volume) + '× ' + refName : '1 / ' + largeNumber(1 / volume) + ' of ' + refName;
  const diameterLabel = world.polarRadius ? 'Equatorial diameter' : world.photosphere || world.blackHole || key === 'sun' ? 'Diameter' : 'Mean diameter';
  return {
    reference: referenceKey,
    rows: [
      [diameterLabel, diameter + ' km (' + largeNumber(ratio) + '× ' + refName + ')'],
      ['Volume', volumeText],
    ],
    caption: 'Shown at true relative scale — about ' + largeNumber(Math.max(volume, 1 / volume)) + ' copies of '
      + (ratio >= 1 ? refName : bodyName) + ' fit inside ' + (ratio >= 1 ? bodyName : refName) + '.',
  };
}

function scientificNumber(value) {
  const [mantissa, exponent] = value.toExponential(3).split('e+');
  return Number(mantissa) + ' × 10' + [...exponent].map(digit => '⁰¹²³⁴⁵⁶⁷⁸⁹'[digit]).join('');
}

const headlineFacts = ['Mass', 'Minimum mass', 'Year', 'Surface temperature', 'Dayside temperature', 'Equilibrium temperature', 'Distance from the Sun', 'Class'];

function headlineStats(world, facts, gravity, fallback) {
  const factValues = new Map(facts);
  const withoutNote = value => value.replace(/ \(.*\)$/, '');
  const size = world.blackHole && factValues.has('Event horizon diameter')
    ? ['Event horizon', factValues.get('Event horizon diameter')]
    : ['Diameter', Math.round(2 * world.radius).toLocaleString('en-US') + ' km'];
  const chosen = headlineFacts.filter(label => factValues.has(label)).map(label => [label, withoutNote(factValues.get(label))]);
  return [size, ['Gravity', (gravity / 9.80665).toLocaleString('en-US', { maximumSignificantDigits: 3 }) + ' g'], ...chosen, ...fallback].slice(0, 4);
}

function catalogArticle(world) {
  const gravity = 1000 * world.gravitationalParameter / world.radius ** 2;
  const escape = Math.sqrt(2 * world.gravitationalParameter / world.radius);
  const number = value => (value >= 1e12 ? scientificNumber(value) : value.toLocaleString('en-US', { maximumSignificantDigits: 4 }));
  const physical = [
    ['Mean radius', number(world.radius) + ' km'],
    ['Surface gravity', number(gravity) + ' m/s²'],
    ['Escape velocity', number(escape) + ' km/s'],
    ['Gravitational parameter', number(world.gravitationalParameter) + ' km³/s²'],
  ];
  const terrain = world.terrain;
  const openWater = terrain?.ocean === 'water' && !terrain.heightmap;
  const surface = openWater ? 'Landing on water' : terrain ? 'Landing and walking' : world.blackHole ? 'None — event horizon' : world.landable === false ? 'Altitude hold' : 'Landing';
  const orbit = world.host ? number(world.orbit.distanceAU) + ' AU from ' + worlds[world.host].name
    : world.sky ? number(world.sky.distanceLy) + ' light-years from the Sun'
    : world.orbit ? number(world.orbit.distanceAU ?? world.orbit[0][0]) + ' AU from the Sun (semimajor axis)'
    : 'Satellite of ' + worlds[world.parent].name;
  const catalogFacts = world.facts ?? [];
  const distanceKnown = catalogFacts.some(([label]) => label === 'Distance from the Sun' || label === 'Distance from its star');
  return {
    name: world.name, type: world.type, parent: world.parent ?? world.host,
    description: world.description ?? (world.name + ' is a destination in the simulator.'),
    highlights: headlineStats(world, catalogFacts, gravity, [physical[2], physical[0]]),
    data: [
      { title: 'Physical', rows: physical },
      ...(catalogFacts.length ? [{ title: 'Key facts', rows: catalogFacts }] : []),
      { title: 'Flight', rows: [...(distanceKnown ? [] : [[world.sky ? 'Location' : 'Orbit', orbit]]), ['Surface access', surface]] },
    ],
    compare: 'Surface gravity is ' + number(gravity / 9.80665) + ' times Earth gravity.',
    funFacts: [world.insight ?? ('The escape speed at the surface is ' + number(escape) + ' km/s.')],
    source: world.source,
  };
}

export const encyclopedia = Object.fromEntries(worldOrder.map(key => {
  const world = worlds[key];
  const entry = articles[key] ? { ...articles[key], name: world.name, parent: world.parent } : catalogArticle(world);
  return [key, { ...entry, size: sizeComparison(key) }];
}));
export const hasEditorialArticle = key => Object.hasOwn(articles, key);
