// Every world-state path this module touches.
//
// Under `battle` rather than `environment`, following the user's own
// three-way split from the architecture review — environment, party, battle
// — where encounters sat with battle and treasure. It reads environmental
// things, but what it *is* is the front end of a fight.
//
// The roll deadline is not here: it lives at `schedule.encounter.roll`,
// owned by the engine's scheduler, which is what removed this module's
// hand-written deadline field, its clock-timeJumped repair handler and its
// restore branch all at once.
const ENCOUNTER = {
  threatLevel: 'battle.encounter.threatLevel',
  // { id, source, typeId, typeLabel, activation, label, revealed, gameTime }
  active: 'battle.encounter.active',
  // Monotonic, so an id is never reused by a later encounter even after
  // earlier ones are resolved away.
  nextLocalId: 'battle.encounter.nextLocalId'
};

const READS = [
  'environment.season.season',
  'environment.season.isDaytime',
  'environment.region.regionId'
];

const ROLL_KEY = 'encounter.roll';

module.exports = { ENCOUNTER, READS, ROLL_KEY };
