// Every world-state path this module touches.
//
// foodUnits is the design's own worked example of why add() is open to
// anyone while set() is owned: three different things change it -- a daily
// decrement, a GM adding rations, a forage roll -- and all three are
// relative, so none of them can lose another's write. The floor lives on the
// field as { min: 0 } rather than being re-checked by each of them, which
// is also what lets a future module spend food without importing the rule.
const FOOD = {
  foodUnits: 'party.foodUnits',
  consumptionPerGameDay: 'party.consumptionPerGameDay',
  daysRemaining: 'party.daysRemaining',
  // Surfaced so a forage roll reads as a roll -- there was a result --
  // rather than as a silent change to the counter.
  lastForageYield: 'party.lastForageYield'
};

const READS = ['environment.season.season', 'environment.region.regionId'];

module.exports = { FOOD, READS };
