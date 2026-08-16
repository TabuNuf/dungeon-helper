// Region profiles. Weather itself is no longer a per-region weighted table
// (see modules/weatherModule.js and Specification/regions-and-weather.md for
// the mean-reverting-axis model this replaced) — what a region now owns is
// where each axis's random walk is *pulled toward* (temperature, cloud
// cover, wind), how readily its cloud cover turns into precipitation
// (`precipitation`, the orographic-style knob), how storm-prone it is
// (`lightning`), which extra atmospheric phenomena it can produce
// (`phenomena` — fog, sandstorm), and how often its weather steps at all
// (`cadence`). Wildlife, food, theme, and `labels` (the region-flavored text
// for each synthesized weather id) are the only things NOT seasonal —
// everything else in this file lives entirely inside a `seasonal` block.
//
// Every seasonal category shares the same idea: a season's block holds
// every number that category needs, in full, with no separate global base
// value living outside it anywhere. temperature/cloud/wind are each a
// mean-reverting walk with its own {min, max, target, maxStep(C),
// reversionStrength} per season — `target` is what the walk is pulled
// toward, set explicitly rather than derived as (min+max)/2, so a GM can
// give a season a skewed "typical" value (e.g. temperature that can rarely
// plunge far below its usual range but not spike far above it -- min stays
// low, target stays near the top). min/max still bound the range (and, for
// temperature only, also loosely bound a sanity clamp), they just no longer
// dictate the target by construction. precipitation isn't a walk (it's
// derived from cloud cover every cycle), so its block is just
// {cloudThreshold, propensity}. lightning is the same {cloudThreshold,
// propensity} shape, also derived rather than walked directly. cadence is
// {minDurationHours, maxDurationHours} — how long this season's weather
// tends to hold before stepping again. phenomena is a per-season *array* —
// each season lists which phenomena can happen then, each with its own
// chancePerCycle and its own `requires` gate (a wind/precip threshold);
// a phenomenon absent from a season's list simply can't occur that season.
//
// Every number below is an illustrative starting value derived from the old
// table's shape, not researched climate data — meant to be retuned until it
// feels right at your table (the region editor, TODO.md item 7, is meant to
// make that retuning easy), not treated as authoritative.

const regions = {
  northern: {
    id: 'northern',
    name: 'The Northern Reach',
    themeId: 'northern-pine',

    cadence: {
      seasonal: {
        Winter: { minDurationHours: 4, maxDurationHours: 20 },
        Spring: { minDurationHours: 4, maxDurationHours: 20 },
        Summer: { minDurationHours: 4, maxDurationHours: 20 },
        Autumn: { minDurationHours: 4, maxDurationHours: 20 }
      }
    },

    temperature: {
      seasonal: {
        // Winter is deliberately skewed rather than centered: -14°C cold
        // snaps happen, but a typical Winter day sits much closer to the
        // mild end of the range -- the kind of asymmetric distribution
        // (min+max)/2 can't express, which is exactly why `target` is its
        // own field instead of being derived from the range.
        Winter: { min: -14, max: -2, target: -4, maxStepC: 2.5, reversionStrength: 0.15 },
        Spring: { min: -1, max: 11, target: 5, maxStepC: 2.5, reversionStrength: 0.15 },
        Summer: { min: 9, max: 22, target: 15.5, maxStepC: 2.5, reversionStrength: 0.15 },
        Autumn: { min: -2, max: 10, target: 4, maxStepC: 2.5, reversionStrength: 0.15 }
      }
    },

    cloud: {
      seasonal: {
        Winter: { min: 0.24, max: 0.48, target: 0.36, maxStep: 0.12, reversionStrength: 0.15 },
        Spring: { min: 0.38, max: 0.62, target: 0.5, maxStep: 0.12, reversionStrength: 0.15 },
        Summer: { min: 0.33, max: 0.57, target: 0.45, maxStep: 0.12, reversionStrength: 0.15 },
        Autumn: { min: 0.42, max: 0.66, target: 0.54, maxStep: 0.12, reversionStrength: 0.15 }
      }
    },

    precipitation: {
      seasonal: {
        Winter: { cloudThreshold: 0.35, propensity: 1.21 },
        Spring: { cloudThreshold: 0.35, propensity: 1.1 },
        Summer: { cloudThreshold: 0.35, propensity: 0.77 },
        Autumn: { cloudThreshold: 0.35, propensity: 1.21 }
      }
    },

    wind: {
      seasonal: {
        Winter: { min: 0.35, max: 0.65, target: 0.5, maxStep: 0.15, reversionStrength: 0.15 },
        Spring: { min: 0.27, max: 0.57, target: 0.42, maxStep: 0.15, reversionStrength: 0.15 },
        Summer: { min: 0.19, max: 0.49, target: 0.34, maxStep: 0.15, reversionStrength: 0.15 },
        Autumn: { min: 0.31, max: 0.61, target: 0.46, maxStep: 0.15, reversionStrength: 0.15 }
      }
    },

    lightning: {
      seasonal: {
        Winter: { cloudThreshold: 0.85, propensity: 0.05 },
        Spring: { cloudThreshold: 0.85, propensity: 0.05 },
        Summer: { cloudThreshold: 0.85, propensity: 0.05 },
        Autumn: { cloudThreshold: 0.85, propensity: 0.05 }
      }
    },

    phenomena: {
      seasonal: {
        Winter: [{ id: 'fog', label: 'Freezing fog', icon: 'fog', chancePerCycle: 0.08, requires: { maxPrecipIntensity: 0.2 } }],
        Spring: [{ id: 'fog', label: 'Freezing fog', icon: 'fog', chancePerCycle: 0.05, requires: { maxPrecipIntensity: 0.2 } }],
        Summer: [{ id: 'fog', label: 'Freezing fog', icon: 'fog', chancePerCycle: 0.02, requires: { maxPrecipIntensity: 0.2 } }],
        Autumn: [{ id: 'fog', label: 'Freezing fog', icon: 'fog', chancePerCycle: 0.08, requires: { maxPrecipIntensity: 0.2 } }]
      }
    },

    labels: {
      clear: 'Clear and cold',
      'partly-cloudy': 'Partly cloudy',
      overcast: 'Grey overcast',
      rain: 'Cold rain',
      snow: 'Snow',
      mixed: 'Sleet',
      storm: 'Thunderstorm',
      blizzard: 'Blizzard'
    },

    wildlife: [
      { id: 'wolves', label: 'Wolf pack', weight: 5, seasons: ['Autumn', 'Winter'], timeOfDay: 'night' },
      { id: 'elk', label: 'Elk', weight: 8, seasons: ['Spring', 'Summer', 'Autumn'], timeOfDay: 'any' },
      { id: 'bear', label: 'Bear', weight: 3, seasons: ['Spring', 'Summer', 'Autumn'], timeOfDay: 'day' },
      { id: 'frost-troll', label: 'Frost troll', weight: 1, seasons: ['Winter'], timeOfDay: 'night' }
    ],
    food: {
      forageDifficulty: 3,
      staples: ['fish', 'game', 'root vegetables'],
      seasonalAbundance: { Winter: 0.1, Spring: 0.5, Summer: 1.0, Autumn: 0.8 }
    }
  },

  'arid-highland': {
    id: 'arid-highland',
    name: 'The Arid Highlands',
    themeId: 'arid-highland',

    cadence: {
      seasonal: {
        Winter: { minDurationHours: 6, maxDurationHours: 28 },
        Spring: { minDurationHours: 6, maxDurationHours: 28 },
        Summer: { minDurationHours: 6, maxDurationHours: 28 },
        Autumn: { minDurationHours: 6, maxDurationHours: 28 }
      }
    },

    temperature: {
      seasonal: {
        Winter: { min: -3, max: 10, target: 3.5, maxStepC: 3, reversionStrength: 0.12 },
        Spring: { min: 6, max: 22, target: 14, maxStepC: 3, reversionStrength: 0.12 },
        Summer: { min: 18, max: 38, target: 28, maxStepC: 3, reversionStrength: 0.12 },
        Autumn: { min: 4, max: 20, target: 12, maxStepC: 3, reversionStrength: 0.12 }
      }
    },

    cloud: {
      seasonal: {
        Winter: { min: 0.06, max: 0.3, target: 0.18, maxStep: 0.12, reversionStrength: 0.15 },
        Spring: { min: 0.09, max: 0.33, target: 0.21, maxStep: 0.12, reversionStrength: 0.15 },
        Summer: { min: 0, max: 0.17, target: 0.085, maxStep: 0.12, reversionStrength: 0.15 },
        Autumn: { min: 0.08, max: 0.32, target: 0.2, maxStep: 0.12, reversionStrength: 0.15 }
      }
    },

    precipitation: {
      seasonal: {
        Winter: { cloudThreshold: 0.55, propensity: 0.48 },
        Spring: { cloudThreshold: 0.55, propensity: 0.78 },
        Summer: { cloudThreshold: 0.55, propensity: 0.18 },
        Autumn: { cloudThreshold: 0.55, propensity: 0.54 }
      }
    },

    wind: {
      seasonal: {
        Winter: { min: 0.24, max: 0.6, target: 0.42, maxStep: 0.18, reversionStrength: 0.15 },
        Spring: { min: 0.34, max: 0.7, target: 0.52, maxStep: 0.18, reversionStrength: 0.15 },
        Summer: { min: 0.5, max: 0.86, target: 0.68, maxStep: 0.18, reversionStrength: 0.15 },
        Autumn: { min: 0.34, max: 0.7, target: 0.52, maxStep: 0.18, reversionStrength: 0.15 }
      }
    },

    lightning: {
      seasonal: {
        Winter: { cloudThreshold: 0.6, propensity: 0.35 },
        Spring: { cloudThreshold: 0.6, propensity: 0.35 },
        Summer: { cloudThreshold: 0.6, propensity: 0.35 },
        Autumn: { cloudThreshold: 0.6, propensity: 0.35 }
      }
    },

    phenomena: {
      seasonal: {
        Winter: [{ id: 'sandstorm', label: 'Sandstorm', icon: 'sandstorm', chancePerCycle: 0.08, requires: { windAtLeast: 'gale', maxPrecipIntensity: 0.1 } }],
        Spring: [{ id: 'sandstorm', label: 'Sandstorm', icon: 'sandstorm', chancePerCycle: 0.12, requires: { windAtLeast: 'gale', maxPrecipIntensity: 0.1 } }],
        Summer: [{ id: 'sandstorm', label: 'Sandstorm', icon: 'sandstorm', chancePerCycle: 0.22, requires: { windAtLeast: 'gale', maxPrecipIntensity: 0.1 } }],
        Autumn: [{ id: 'sandstorm', label: 'Sandstorm', icon: 'sandstorm', chancePerCycle: 0.12, requires: { windAtLeast: 'gale', maxPrecipIntensity: 0.1 } }]
      }
    },

    labels: {
      clear: 'Scorching clear skies',
      'partly-cloudy': 'Hazy sun',
      overcast: 'Overcast',
      rain: 'Rare rain',
      snow: 'Rare snow',
      mixed: 'Rare sleet',
      storm: 'Desert thunderstorm',
      blizzard: 'Freak blizzard'
    },

    wildlife: [
      { id: 'jackals', label: 'Jackal pack', weight: 5, seasons: ['Summer', 'Autumn'], timeOfDay: 'night' },
      { id: 'wild-goats', label: 'Wild goats', weight: 8, seasons: ['Spring', 'Summer', 'Autumn', 'Winter'], timeOfDay: 'day' },
      { id: 'raptors', label: 'Circling raptors', weight: 4, seasons: ['Spring', 'Summer'], timeOfDay: 'day' }
    ],
    food: {
      forageDifficulty: 4,
      staples: ['dates', 'goat milk', 'wild grain'],
      seasonalAbundance: { Winter: 0.3, Spring: 0.9, Summer: 0.05, Autumn: 0.4 }
    }
  },

  coastal: {
    id: 'coastal',
    name: 'The Coastal Reaches',
    themeId: 'coastal-mediterranean',

    cadence: {
      seasonal: {
        Winter: { minDurationHours: 4, maxDurationHours: 20 },
        Spring: { minDurationHours: 4, maxDurationHours: 20 },
        Summer: { minDurationHours: 4, maxDurationHours: 20 },
        Autumn: { minDurationHours: 4, maxDurationHours: 20 }
      }
    },

    temperature: {
      seasonal: {
        Winter: { min: 6, max: 15, target: 10.5, maxStepC: 1.5, reversionStrength: 0.18 },
        Spring: { min: 12, max: 21, target: 16.5, maxStepC: 1.5, reversionStrength: 0.18 },
        Summer: { min: 20, max: 33, target: 26.5, maxStepC: 1.5, reversionStrength: 0.18 },
        Autumn: { min: 14, max: 24, target: 19, maxStepC: 1.5, reversionStrength: 0.18 }
      }
    },

    cloud: {
      seasonal: {
        Winter: { min: 0.37, max: 0.61, target: 0.49, maxStep: 0.12, reversionStrength: 0.15 },
        Spring: { min: 0.2, max: 0.44, target: 0.32, maxStep: 0.12, reversionStrength: 0.15 },
        Summer: { min: 0, max: 0.19, target: 0.095, maxStep: 0.12, reversionStrength: 0.15 },
        Autumn: { min: 0.34, max: 0.58, target: 0.46, maxStep: 0.12, reversionStrength: 0.15 }
      }
    },

    precipitation: {
      seasonal: {
        Winter: { cloudThreshold: 0.3, propensity: 1.56 },
        Spring: { cloudThreshold: 0.3, propensity: 1.08 },
        Summer: { cloudThreshold: 0.3, propensity: 0.36 },
        Autumn: { cloudThreshold: 0.3, propensity: 1.32 }
      }
    },

    wind: {
      seasonal: {
        Winter: { min: 0.35, max: 0.65, target: 0.5, maxStep: 0.15, reversionStrength: 0.15 },
        Spring: { min: 0.27, max: 0.57, target: 0.42, maxStep: 0.15, reversionStrength: 0.15 },
        Summer: { min: 0.14, max: 0.44, target: 0.29, maxStep: 0.15, reversionStrength: 0.15 },
        Autumn: { min: 0.31, max: 0.61, target: 0.46, maxStep: 0.15, reversionStrength: 0.15 }
      }
    },

    lightning: {
      seasonal: {
        Winter: { cloudThreshold: 0.72, propensity: 0.45 },
        Spring: { cloudThreshold: 0.72, propensity: 0.45 },
        Summer: { cloudThreshold: 0.72, propensity: 0.45 },
        Autumn: { cloudThreshold: 0.72, propensity: 0.45 }
      }
    },

    phenomena: {
      seasonal: {
        Winter: [{ id: 'fog', label: 'Sea fog', icon: 'fog', chancePerCycle: 0.1, requires: { maxPrecipIntensity: 0.2 } }],
        Spring: [{ id: 'fog', label: 'Sea fog', icon: 'fog', chancePerCycle: 0.08, requires: { maxPrecipIntensity: 0.2 } }],
        Summer: [{ id: 'fog', label: 'Sea fog', icon: 'fog', chancePerCycle: 0.03, requires: { maxPrecipIntensity: 0.2 } }],
        Autumn: [{ id: 'fog', label: 'Sea fog', icon: 'fog', chancePerCycle: 0.09, requires: { maxPrecipIntensity: 0.2 } }]
      }
    },

    labels: {
      clear: 'Clear and bright',
      'partly-cloudy': 'Partly cloudy',
      overcast: 'Overcast',
      rain: 'Rain off the water',
      snow: 'Coastal snow',
      mixed: 'Sleet off the water',
      storm: 'Coastal storm',
      blizzard: 'Coastal blizzard'
    },

    wildlife: [
      { id: 'boar', label: 'Wild boar', weight: 6, seasons: ['Spring', 'Summer', 'Autumn', 'Winter'], timeOfDay: 'any' },
      { id: 'seabirds', label: 'Flock of seabirds', weight: 10, seasons: ['Spring', 'Summer', 'Autumn', 'Winter'], timeOfDay: 'day' },
      { id: 'dolphins', label: 'Dolphin pod offshore', weight: 4, seasons: ['Spring', 'Summer'], timeOfDay: 'day' }
    ],
    food: {
      forageDifficulty: 1,
      staples: ['fish', 'olives', 'citrus'],
      seasonalAbundance: { Winter: 0.6, Spring: 0.9, Summer: 1.0, Autumn: 0.9 }
    }
  },

  'temperate-inland': {
    id: 'temperate-inland',
    name: 'The Temperate Interior',
    themeId: 'temperate-inland',

    cadence: {
      seasonal: {
        Winter: { minDurationHours: 3, maxDurationHours: 18 },
        Spring: { minDurationHours: 3, maxDurationHours: 18 },
        Summer: { minDurationHours: 3, maxDurationHours: 18 },
        Autumn: { minDurationHours: 3, maxDurationHours: 18 }
      }
    },

    temperature: {
      seasonal: {
        Winter: { min: -1, max: 8, target: 3.5, maxStepC: 2, reversionStrength: 0.15 },
        Spring: { min: 6, max: 16, target: 11, maxStepC: 2, reversionStrength: 0.15 },
        Summer: { min: 14, max: 28, target: 21, maxStepC: 2, reversionStrength: 0.15 },
        Autumn: { min: 5, max: 15, target: 10, maxStepC: 2, reversionStrength: 0.15 }
      }
    },

    cloud: {
      seasonal: {
        Winter: { min: 0.28, max: 0.52, target: 0.4, maxStep: 0.12, reversionStrength: 0.15 },
        Spring: { min: 0.28, max: 0.52, target: 0.4, maxStep: 0.12, reversionStrength: 0.15 },
        Summer: { min: 0.28, max: 0.52, target: 0.4, maxStep: 0.12, reversionStrength: 0.15 },
        Autumn: { min: 0.28, max: 0.52, target: 0.4, maxStep: 0.12, reversionStrength: 0.15 }
      }
    },

    precipitation: {
      seasonal: {
        Winter: { cloudThreshold: 0.35, propensity: 1.0 },
        Spring: { cloudThreshold: 0.35, propensity: 1.0 },
        Summer: { cloudThreshold: 0.35, propensity: 1.0 },
        Autumn: { cloudThreshold: 0.35, propensity: 1.0 }
      }
    },

    wind: {
      seasonal: {
        Winter: { min: 0.27, max: 0.57, target: 0.42, maxStep: 0.15, reversionStrength: 0.15 },
        Spring: { min: 0.27, max: 0.57, target: 0.42, maxStep: 0.15, reversionStrength: 0.15 },
        Summer: { min: 0.27, max: 0.57, target: 0.42, maxStep: 0.15, reversionStrength: 0.15 },
        Autumn: { min: 0.27, max: 0.57, target: 0.42, maxStep: 0.15, reversionStrength: 0.15 }
      }
    },

    lightning: {
      seasonal: {
        Winter: { cloudThreshold: 0.75, propensity: 0.4 },
        Spring: { cloudThreshold: 0.75, propensity: 0.4 },
        Summer: { cloudThreshold: 0.75, propensity: 0.4 },
        Autumn: { cloudThreshold: 0.75, propensity: 0.4 }
      }
    },

    phenomena: {
      seasonal: {
        Winter: [{ id: 'fog', label: 'Fog', icon: 'fog', chancePerCycle: 0.07, requires: { maxPrecipIntensity: 0.2 } }],
        Spring: [{ id: 'fog', label: 'Fog', icon: 'fog', chancePerCycle: 0.06, requires: { maxPrecipIntensity: 0.2 } }],
        Summer: [{ id: 'fog', label: 'Fog', icon: 'fog', chancePerCycle: 0.05, requires: { maxPrecipIntensity: 0.2 } }],
        Autumn: [{ id: 'fog', label: 'Fog', icon: 'fog', chancePerCycle: 0.06, requires: { maxPrecipIntensity: 0.2 } }]
      }
    },

    labels: {
      clear: 'Clear skies',
      'partly-cloudy': 'Partly cloudy',
      overcast: 'Overcast',
      rain: 'Rain',
      snow: 'Snow',
      mixed: 'Sleet',
      storm: 'Thunderstorm',
      blizzard: 'Blizzard'
    },

    wildlife: [
      { id: 'deer', label: 'Deer', weight: 8, seasons: ['Spring', 'Summer', 'Autumn', 'Winter'], timeOfDay: 'any' },
      { id: 'foxes', label: 'Fox', weight: 5, seasons: ['Autumn', 'Winter'], timeOfDay: 'night' },
      { id: 'wild-boar', label: 'Wild boar', weight: 4, seasons: ['Spring', 'Summer', 'Autumn'], timeOfDay: 'night' }
    ],
    food: {
      forageDifficulty: 1,
      staples: ['grain', 'vegetables', 'game'],
      seasonalAbundance: { Winter: 0.4, Spring: 0.9, Summer: 1.0, Autumn: 0.9 }
    }
  },

  'tropical-basin': {
    id: 'tropical-basin',
    name: 'The Tropical Basin',
    themeId: 'tropical-jungle',

    cadence: {
      seasonal: {
        Winter: { minDurationHours: 3, maxDurationHours: 14 },
        Spring: { minDurationHours: 3, maxDurationHours: 14 },
        Summer: { minDurationHours: 3, maxDurationHours: 14 },
        Autumn: { minDurationHours: 3, maxDurationHours: 14 }
      }
    },

    temperature: {
      seasonal: {
        Winter: { min: 18, max: 27, target: 22.5, maxStepC: 1.5, reversionStrength: 0.18 },
        Spring: { min: 21, max: 30, target: 25.5, maxStepC: 1.5, reversionStrength: 0.18 },
        Summer: { min: 24, max: 34, target: 29, maxStepC: 1.5, reversionStrength: 0.18 },
        Autumn: { min: 20, max: 29, target: 24.5, maxStepC: 1.5, reversionStrength: 0.18 }
      }
    },

    cloud: {
      seasonal: {
        Winter: { min: 0.3, max: 0.54, target: 0.42, maxStep: 0.12, reversionStrength: 0.15 },
        Spring: { min: 0.48, max: 0.72, target: 0.6, maxStep: 0.12, reversionStrength: 0.15 },
        Summer: { min: 0.66, max: 0.9, target: 0.78, maxStep: 0.12, reversionStrength: 0.15 },
        Autumn: { min: 0.54, max: 0.78, target: 0.66, maxStep: 0.12, reversionStrength: 0.15 }
      }
    },

    precipitation: {
      seasonal: {
        Winter: { cloudThreshold: 0.25, propensity: 0.78 },
        Spring: { cloudThreshold: 0.25, propensity: 1.3 },
        Summer: { cloudThreshold: 0.25, propensity: 1.82 },
        Autumn: { cloudThreshold: 0.25, propensity: 1.43 }
      }
    },

    wind: {
      seasonal: {
        Winter: { min: 0.16, max: 0.4, target: 0.28, maxStep: 0.12, reversionStrength: 0.15 },
        Spring: { min: 0.23, max: 0.47, target: 0.35, maxStep: 0.12, reversionStrength: 0.15 },
        Summer: { min: 0.27, max: 0.51, target: 0.39, maxStep: 0.12, reversionStrength: 0.15 },
        Autumn: { min: 0.23, max: 0.47, target: 0.35, maxStep: 0.12, reversionStrength: 0.15 }
      }
    },

    lightning: {
      seasonal: {
        Winter: { cloudThreshold: 0.65, propensity: 0.7 },
        Spring: { cloudThreshold: 0.65, propensity: 0.7 },
        Summer: { cloudThreshold: 0.65, propensity: 0.7 },
        Autumn: { cloudThreshold: 0.65, propensity: 0.7 }
      }
    },

    phenomena: {
      seasonal: {
        Winter: [{ id: 'fog', label: 'Morning mist', icon: 'fog', chancePerCycle: 0.08, requires: { maxPrecipIntensity: 0.2 } }],
        Spring: [{ id: 'fog', label: 'Morning mist', icon: 'fog', chancePerCycle: 0.1, requires: { maxPrecipIntensity: 0.2 } }],
        Summer: [{ id: 'fog', label: 'Morning mist', icon: 'fog', chancePerCycle: 0.12, requires: { maxPrecipIntensity: 0.2 } }],
        Autumn: [{ id: 'fog', label: 'Morning mist', icon: 'fog', chancePerCycle: 0.1, requires: { maxPrecipIntensity: 0.2 } }]
      }
    },

    labels: {
      clear: 'Clear and humid',
      'partly-cloudy': 'Partly cloudy',
      overcast: 'Overcast',
      rain: 'Monsoon rain',
      snow: 'Freak snow',
      mixed: 'Freak sleet',
      storm: 'Tropical storm',
      blizzard: 'Freak blizzard'
    },

    wildlife: [
      { id: 'jaguar', label: 'Jaguar', weight: 2, seasons: ['Spring', 'Summer', 'Autumn', 'Winter'], timeOfDay: 'night' },
      { id: 'parrots', label: 'Flock of parrots', weight: 9, seasons: ['Spring', 'Summer', 'Autumn', 'Winter'], timeOfDay: 'day' },
      { id: 'snakes', label: 'Snake in the undergrowth', weight: 5, seasons: ['Spring', 'Summer', 'Autumn'], timeOfDay: 'any' },
      { id: 'monkeys', label: 'Troop of monkeys', weight: 7, seasons: ['Spring', 'Summer', 'Autumn', 'Winter'], timeOfDay: 'day' }
    ],
    food: {
      forageDifficulty: 2,
      staples: ['fruit', 'fish', 'yams'],
      seasonalAbundance: { Winter: 0.6, Spring: 0.9, Summer: 0.7, Autumn: 0.8 }
    }
  }
};

module.exports = { regions };
