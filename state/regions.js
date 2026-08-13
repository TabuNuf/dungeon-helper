// Region profiles. Replaces state/climates.js: everything that varies by
// "where the players are" hangs off a region — the weighted weather
// table (identical shape to the old climates.js), seasonal temperature
// and wind for step 8's weather axes, the wildlife table for step 12's
// encounters, the food/forage profile for step 11, and a theme id for
// step 14. Adding a fifth region is adding an entry here; nothing else
// needs to change. Every number below is an illustrative starting value,
// not researched climate data — meant to be retuned until it feels right
// at your table, not treated as authoritative.

const regions = {
  northern: {
    id: 'northern',
    name: 'The Northern Reach',
    themeId: 'northern-pine',

    minDurationHours: 4,
    maxDurationHours: 20,

    seasonalTemperature: {
      Winter: { min: -14, max: -2 },
      Spring: { min: -1, max: 11 },
      Summer: { min: 9, max: 22 },
      Autumn: { min: -2, max: 10 }
    },

    windProfile: { calm: 3, breezy: 5, strong: 3, gale: 1 },

    rainfall: {
      baseChance: 0.45,
      seasonBias: { Winter: 0.8, Spring: 1.1, Summer: 1.0, Autumn: 1.2 }
    },

    weatherStates: [
      { id: 'clear', label: 'Clear and cold', icon: 'sun', weight: 22 },
      { id: 'partly-cloudy', label: 'Partly cloudy', icon: 'partly-cloudy', weight: 20 },
      { id: 'overcast', label: 'Grey overcast', icon: 'cloud', weight: 20 },
      { id: 'rain', label: 'Cold rain', icon: 'rain', weight: 12 },
      { id: 'snow', label: 'Snow', icon: 'snow', weight: 18 },
      { id: 'blizzard', label: 'Blizzard', icon: 'blizzard', weight: 5 },
      { id: 'fog', label: 'Freezing fog', icon: 'fog', weight: 3 }
    ],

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

    // Sharp seasonal swing, hot dry summers, cold nights.
    seasonalTemperature: {
      Winter: { min: -3, max: 10 },
      Spring: { min: 6, max: 22 },
      Summer: { min: 18, max: 38 },
      Autumn: { min: 4, max: 20 }
    },

    windProfile: { calm: 2, breezy: 4, strong: 6, gale: 2 },

    // Rain is scarce overall, what there is bunched into spring/autumn.
    rainfall: {
      baseChance: 0.15,
      seasonBias: { Winter: 1.2, Spring: 1.4, Summer: 0.3, Autumn: 1.3 }
    },

    weatherStates: [
      { id: 'clear', label: 'Scorching clear skies', icon: 'sun', weight: 45 },
      { id: 'partly-cloudy', label: 'Hazy sun', icon: 'partly-cloudy', weight: 20 },
      { id: 'sandstorm', label: 'Sandstorm', icon: 'sandstorm', weight: 12 },
      { id: 'overcast', label: 'Overcast', icon: 'cloud', weight: 10 },
      { id: 'rain', label: 'Rare rain', icon: 'rain', weight: 9 },
      { id: 'storm', label: 'Thunderstorm', icon: 'storm', weight: 4 }
    ],

    wildlife: [
      { id: 'jackals', label: 'Jackal pack', weight: 5, seasons: ['Summer', 'Autumn'], timeOfDay: 'night' },
      { id: 'wild-goats', label: 'Wild goats', weight: 8, seasons: ['Spring', 'Summer', 'Autumn', 'Winter'], timeOfDay: 'day' },
      { id: 'raptors', label: 'Circling raptors', weight: 4, seasons: ['Spring', 'Summer'], timeOfDay: 'day' }
    ],

    // Decent forage in spring, close to nothing at the height of summer.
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

    // Narrow annual range: mild wet winters, hot dry summers.
    seasonalTemperature: {
      Winter: { min: 6, max: 15 },
      Spring: { min: 12, max: 21 },
      Summer: { min: 20, max: 33 },
      Autumn: { min: 14, max: 24 }
    },

    windProfile: { calm: 2, breezy: 6, strong: 2, gale: 1 },

    // Rainfall inverted from the inland regions: wet season is winter/autumn.
    rainfall: {
      baseChance: 0.35,
      seasonBias: { Winter: 1.4, Spring: 0.9, Summer: 0.2, Autumn: 1.3 }
    },

    // No snow state at all.
    weatherStates: [
      { id: 'clear', label: 'Clear and bright', icon: 'sun', weight: 35 },
      { id: 'partly-cloudy', label: 'Partly cloudy', icon: 'partly-cloudy', weight: 25 },
      { id: 'overcast', label: 'Overcast', icon: 'cloud', weight: 15 },
      { id: 'rain', label: 'Rain off the water', icon: 'rain', weight: 14 },
      { id: 'storm', label: 'Coastal storm', icon: 'storm', weight: 6 },
      { id: 'fog', label: 'Sea fog', icon: 'fog', weight: 5 }
    ],

    wildlife: [
      { id: 'boar', label: 'Wild boar', weight: 6, seasons: ['Spring', 'Summer', 'Autumn', 'Winter'], timeOfDay: 'any' },
      { id: 'seabirds', label: 'Flock of seabirds', weight: 10, seasons: ['Spring', 'Summer', 'Autumn', 'Winter'], timeOfDay: 'day' },
      { id: 'dolphins', label: 'Dolphin pod offshore', weight: 4, seasons: ['Spring', 'Summer'], timeOfDay: 'day' }
    ],

    // Generous forage nearly year-round.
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

    // Closest to the old default "temperate" climate; the sensible
    // starting region for a group that hasn't gone anywhere in
    // particular yet.
    minDurationHours: 3,
    maxDurationHours: 18,

    seasonalTemperature: {
      Winter: { min: -1, max: 8 },
      Spring: { min: 6, max: 16 },
      Summer: { min: 14, max: 28 },
      Autumn: { min: 5, max: 15 }
    },

    windProfile: { calm: 3, breezy: 5, strong: 3, gale: 1 },

    rainfall: {
      baseChance: 0.4,
      seasonBias: { Winter: 1.0, Spring: 1.0, Summer: 1.0, Autumn: 1.0 }
    },

    // The full table, including an uncommon snow — identical to the old
    // default "temperate" climate.
    weatherStates: [
      { id: 'clear', label: 'Clear skies', icon: 'sun', weight: 30 },
      { id: 'partly-cloudy', label: 'Partly cloudy', icon: 'partly-cloudy', weight: 25 },
      { id: 'overcast', label: 'Overcast', icon: 'cloud', weight: 15 },
      { id: 'rain', label: 'Rain', icon: 'rain', weight: 15 },
      { id: 'storm', label: 'Thunderstorm', icon: 'storm', weight: 5 },
      { id: 'fog', label: 'Fog', icon: 'fog', weight: 5 },
      { id: 'snow', label: 'Snow', icon: 'snow', weight: 5 }
    ],

    wildlife: [
      { id: 'deer', label: 'Deer', weight: 8, seasons: ['Spring', 'Summer', 'Autumn', 'Winter'], timeOfDay: 'any' },
      { id: 'foxes', label: 'Fox', weight: 5, seasons: ['Autumn', 'Winter'], timeOfDay: 'night' },
      { id: 'wild-boar', label: 'Wild boar', weight: 4, seasons: ['Spring', 'Summer', 'Autumn'], timeOfDay: 'night' }
    ],

    // The most forgiving forage profile of the four.
    food: {
      forageDifficulty: 1,
      staples: ['grain', 'vegetables', 'game'],
      seasonalAbundance: { Winter: 0.4, Spring: 0.9, Summer: 1.0, Autumn: 0.9 }
    }
  },

  // Fifth region, added as the Phase 6 audit in build-plan.md: confirm
  // adding one requires editing no file other than this one. Warm
  // year-round with a wet-season swing rather than a temperature swing
  // (the monsoon bias below), no snow at all, and the wettest region of
  // the five.
  'tropical-basin': {
    id: 'tropical-basin',
    name: 'The Tropical Basin',
    themeId: 'tropical-jungle',

    minDurationHours: 3,
    maxDurationHours: 14,

    // Little seasonal temperature swing -- always warm, never cold.
    seasonalTemperature: {
      Winter: { min: 18, max: 27 },
      Spring: { min: 21, max: 30 },
      Summer: { min: 24, max: 34 },
      Autumn: { min: 20, max: 29 }
    },

    windProfile: { calm: 5, breezy: 4, strong: 2, gale: 1 },

    // The monsoon: rain is likely year-round, and much more likely in
    // Summer than the other three regions ever see.
    rainfall: {
      baseChance: 0.6,
      seasonBias: { Winter: 0.7, Spring: 1.0, Summer: 1.3, Autumn: 1.1 }
    },

    // No snow, no sandstorm -- rain and storm dominate instead.
    weatherStates: [
      { id: 'clear', label: 'Clear and humid', icon: 'sun', weight: 20 },
      { id: 'partly-cloudy', label: 'Partly cloudy', icon: 'partly-cloudy', weight: 20 },
      { id: 'overcast', label: 'Overcast', icon: 'cloud', weight: 15 },
      { id: 'rain', label: 'Monsoon rain', icon: 'rain', weight: 25 },
      { id: 'storm', label: 'Tropical storm', icon: 'storm', weight: 12 },
      { id: 'fog', label: 'Morning mist', icon: 'fog', weight: 8 }
    ],

    wildlife: [
      { id: 'jaguar', label: 'Jaguar', weight: 2, seasons: ['Spring', 'Summer', 'Autumn', 'Winter'], timeOfDay: 'night' },
      { id: 'parrots', label: 'Flock of parrots', weight: 9, seasons: ['Spring', 'Summer', 'Autumn', 'Winter'], timeOfDay: 'day' },
      { id: 'snakes', label: 'Snake in the undergrowth', weight: 5, seasons: ['Spring', 'Summer', 'Autumn'], timeOfDay: 'any' },
      { id: 'monkeys', label: 'Troop of monkeys', weight: 7, seasons: ['Spring', 'Summer', 'Autumn', 'Winter'], timeOfDay: 'day' }
    ],

    // Generous most of the year; foraging gets harder at the wet
    // season's peak, when the storms that make Summer the wettest
    // season also make it the hardest to be out in.
    food: {
      forageDifficulty: 2,
      staples: ['fruit', 'fish', 'yams'],
      seasonalAbundance: { Winter: 0.6, Spring: 0.9, Summer: 0.7, Autumn: 0.8 }
    }
  }
};

module.exports = { regions };
