// Every world-state path this module touches.
//
// `secondActionByCharacterId` is worth a note, because it used to be the
// clearest example of a workaround masquerading as state. A PC's "fast,
// gets a second action" trait belongs to the character, but `ctx.getModule()`
// was read-only, so this module could not write it onto a character record
// and kept its own map keyed by characterId instead. The architecture review
// called that out as scratch that had eroded into state.
//
// It is still that map, and it is now simply correct. Battle owns a
// battle-shaped fact about a character, declared in the open, persisted by
// the engine like everything else. Nothing is working around anything: this
// is what a module owning a value looks like. It survives stopBattle on
// purpose, so re-fighting next week does not mean re-ticking every box.
const BATTLE = {
  // { id, name, source: 'pc'|'monster', characterId, initiative, hasSecondAction }
  combatants: 'battle.combatants',
  secondActionByCharacterId: 'battle.secondActionByCharacterId',
  conditions: 'battle.conditions',
  active: 'battle.active',
  round: 'battle.round',
  currentTurnId: 'battle.currentTurnId',
  showPlayerControls: 'battle.showPlayerControls',
  // Position in the turn queue. See advanceTurn for why this is an index
  // rather than a lookup of currentTurnId.
  turnIndex: 'battle.turnIndex',
  nextCombatantId: 'battle.nextCombatantId'
};

const READS = ['environment.season.isDaytime', 'environment.weather.currentWeather'];

module.exports = { BATTLE, READS };
