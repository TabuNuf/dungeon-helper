// Climate profiles. Each defines the weather states that can occur in that
// region, a relative weight for how common each one is, and how long (in
// game hours) a weather state tends to last before the engine rolls a new
// one. Adding a new climate is just adding a new entry here.

const climates = {
  temperate: {
    id: 'temperate',
    name: 'Temperate',
    minDurationHours: 3,
    maxDurationHours: 18,
    weatherStates: [
      { id: 'clear', label: 'Clear skies', icon: 'sun', weight: 30 },
      { id: 'partly-cloudy', label: 'Partly cloudy', icon: 'partly-cloudy', weight: 25 },
      { id: 'overcast', label: 'Overcast', icon: 'cloud', weight: 15 },
      { id: 'rain', label: 'Rain', icon: 'rain', weight: 15 },
      { id: 'storm', label: 'Thunderstorm', icon: 'storm', weight: 5 },
      { id: 'fog', label: 'Fog', icon: 'fog', weight: 5 },
      { id: 'snow', label: 'Snow', icon: 'snow', weight: 5 }
    ]
  },
  desert: {
    id: 'desert',
    name: 'Desert',
    minDurationHours: 6,
    maxDurationHours: 30,
    weatherStates: [
      { id: 'clear', label: 'Scorching clear skies', icon: 'sun', weight: 55 },
      { id: 'partly-cloudy', label: 'Hazy sun', icon: 'partly-cloudy', weight: 20 },
      { id: 'sandstorm', label: 'Sandstorm', icon: 'sandstorm', weight: 10 },
      { id: 'overcast', label: 'Overcast', icon: 'cloud', weight: 8 },
      { id: 'rain', label: 'Rare rain', icon: 'rain', weight: 5 },
      { id: 'storm', label: 'Thunderstorm', icon: 'storm', weight: 2 }
    ]
  },
  tropical: {
    id: 'tropical',
    name: 'Tropical / Jungle',
    minDurationHours: 2,
    maxDurationHours: 10,
    weatherStates: [
      { id: 'clear', label: 'Clear and humid', icon: 'sun', weight: 25 },
      { id: 'partly-cloudy', label: 'Partly cloudy', icon: 'partly-cloudy', weight: 20 },
      { id: 'overcast', label: 'Overcast, heavy air', icon: 'cloud', weight: 15 },
      { id: 'rain', label: 'Rain', icon: 'rain', weight: 25 },
      { id: 'storm', label: 'Tropical storm', icon: 'storm', weight: 15 }
    ]
  },
  arctic: {
    id: 'arctic',
    name: 'Arctic / Tundra',
    minDurationHours: 6,
    maxDurationHours: 24,
    weatherStates: [
      { id: 'clear', label: 'Clear and bitter cold', icon: 'sun', weight: 25 },
      { id: 'partly-cloudy', label: 'Partly cloudy', icon: 'partly-cloudy', weight: 20 },
      { id: 'overcast', label: 'Overcast', icon: 'cloud', weight: 20 },
      { id: 'snow', label: 'Snow', icon: 'snow', weight: 25 },
      { id: 'blizzard', label: 'Blizzard', icon: 'blizzard', weight: 8 },
      { id: 'fog', label: 'Freezing fog', icon: 'fog', weight: 2 }
    ]
  }
};

module.exports = { climates };
