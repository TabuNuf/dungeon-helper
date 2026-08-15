// Region profiles. Weather itself is no longer a per-region weighted table
// (see modules/weatherModule.js and Specification/regions-and-weather.md for
// the mean-reverting-axis model this replaced) — what a region now owns is
// where each axis's random walk is *pulled toward* (temperature, cloud
// cover, wind), how readily its cloud cover turns into precipitation
// (`precipitation`, the orographic-style knob), how storm-prone it is
// (`lightning`), which extra atmospheric phenomena it can produce
// (`phenomena` — fog, sandstorm), and the region-flavored label text for
// each synthesized weather id (`labels`). Wildlife, food, and theme are
// unchanged from before. Every number below is an illustrative starting
// value derived from the old table's shape, not researched climate data —
// meant to be retuned until it feels right at your table (the deferred
// region-editor page, TODO.md item 7, is meant to make that retuning easy),
// not treated as authoritative.

const regions = {
  northern: {
    id: 'northern',
    name: 'The Northern Reach',
    themeId: 'northern-pine',

    minDurationHours: 4,
    maxDurationHours: 20,

    temperature: {
      seasonal: {
        Winter: { min: -14, max: -2 },
        Spring: { min: -1, max: 11 },
        Summer: { min: 9, max: 22 },
        Autumn: { min: -2, max: 10 }
      },
      maxStepC: 2.5,
      reversionStrength: 0.15
    },

    cloud: {
      target: 0.45,
      seasonBias: { Winter: 0.8, Spring: 1.1, Summer: 1.0, Autumn: 1.2 },
      maxStep: 0.12,
      reversionStrength: 0.15
    },

    precipitation: {
      cloudThreshold: 0.35,
      propensity: 1.1
    },

    wind: {
      target: 0.42,
      maxStep: 0.15,
      reversionStrength: 0.15
    },

    lightning: {
      cloudThreshold: 0.85,
      propensity: 0.05
    },

    phenomena: [
      { id: 'fog', label: 'Freezing fog', icon: 'fog', chancePerCycle: 0.06, requires: { maxPrecipIntensity: 0.2 } }
    ],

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

    minDurationHours: 6,
    maxDurationHours: 28,

    temperature: {
      seasonal: {
        Winter: { min: -3, max: 10 },
        Spring: { min: 6, max: 22 },
        Summer: { min: 18, max: 38 },
        Autumn: { min: 4, max: 20 }
      },
      maxStepC: 3,
      reversionStrength: 0.12
    },

    cloud: {
      target: 0.15,
      seasonBias: { Winter: 1.2, Spring: 1.4, Summer: 0.3, Autumn: 1.3 },
      maxStep: 0.12,
      reversionStrength: 0.15
    },

    precipitation: {
      cloudThreshold: 0.55,
      propensity: 0.6
    },

    wind: {
      target: 0.52,
      maxStep: 0.18,
      reversionStrength: 0.15
    },

    lightning: {
      cloudThreshold: 0.6,
      propensity: 0.35
    },

    phenomena: [
      { id: 'sandstorm', label: 'Sandstorm', icon: 'sandstorm', chancePerCycle: 0.15, requires: { windAtLeast: 'gale', maxPrecipIntensity: 0.1 } }
    ],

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

    minDurationHours: 4,
    maxDurationHours: 20,

    temperature: {
      seasonal: {
        Winter: { min: 6, max: 15 },
        Spring: { min: 12, max: 21 },
        Summer: { min: 20, max: 33 },
        Autumn: { min: 14, max: 24 }
      },
      maxStepC: 1.5,
      reversionStrength: 0.18
    },

    cloud: {
      target: 0.35,
      seasonBias: { Winter: 1.4, Spring: 0.9, Summer: 0.2, Autumn: 1.3 },
      maxStep: 0.12,
      reversionStrength: 0.15
    },

    precipitation: {
      cloudThreshold: 0.3,
      propensity: 1.2
    },

    wind: {
      target: 0.42,
      maxStep: 0.15,
      reversionStrength: 0.15
    },

    lightning: {
      cloudThreshold: 0.72,
      propensity: 0.45
    },

    phenomena: [
      { id: 'fog', label: 'Sea fog', icon: 'fog', chancePerCycle: 0.07, requires: { maxPrecipIntensity: 0.2 } }
    ],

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

    minDurationHours: 3,
    maxDurationHours: 18,

    temperature: {
      seasonal: {
        Winter: { min: -1, max: 8 },
        Spring: { min: 6, max: 16 },
        Summer: { min: 14, max: 28 },
        Autumn: { min: 5, max: 15 }
      },
      maxStepC: 2,
      reversionStrength: 0.15
    },

    cloud: {
      target: 0.4,
      seasonBias: { Winter: 1.0, Spring: 1.0, Summer: 1.0, Autumn: 1.0 },
      maxStep: 0.12,
      reversionStrength: 0.15
    },

    precipitation: {
      cloudThreshold: 0.35,
      propensity: 1.0
    },

    wind: {
      target: 0.42,
      maxStep: 0.15,
      reversionStrength: 0.15
    },

    lightning: {
      cloudThreshold: 0.75,
      propensity: 0.4
    },

    phenomena: [
      { id: 'fog', label: 'Fog', icon: 'fog', chancePerCycle: 0.06, requires: { maxPrecipIntensity: 0.2 } }
    ],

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

    minDurationHours: 3,
    maxDurationHours: 14,

    temperature: {
      seasonal: {
        Winter: { min: 18, max: 27 },
        Spring: { min: 21, max: 30 },
        Summer: { min: 24, max: 34 },
        Autumn: { min: 20, max: 29 }
      },
      maxStepC: 1.5,
      reversionStrength: 0.18
    },

    cloud: {
      target: 0.6,
      seasonBias: { Winter: 0.7, Spring: 1.0, Summer: 1.3, Autumn: 1.1 },
      maxStep: 0.12,
      reversionStrength: 0.15
    },

    precipitation: {
      cloudThreshold: 0.25,
      propensity: 1.3
    },

    wind: {
      target: 0.35,
      maxStep: 0.12,
      reversionStrength: 0.15
    },

    lightning: {
      cloudThreshold: 0.65,
      propensity: 0.7
    },

    phenomena: [
      { id: 'fog', label: 'Morning mist', icon: 'fog', chancePerCycle: 0.1, requires: { maxPrecipIntensity: 0.2 } }
    ],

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
