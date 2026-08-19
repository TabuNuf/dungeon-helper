const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { ClockModule } = require('../modules/clockModule');
const { SeasonModule } = require('../modules/seasonModule');
const { RegionModule } = require('../modules/regionModule');
const { WeatherModule } = require('../modules/weatherModule');
const { EncounterModule } = require('../modules/encounterModule');
const { BattleModule } = require('../modules/battleModule');

function buildEngine() {
  const engine = new GameEngine();
  engine.registerModule(new ClockModule());
  engine.registerModule(new SeasonModule());
  engine.registerModule(new RegionModule());
  engine.registerModule(new WeatherModule());
  engine.registerModule(new EncounterModule());
  engine.registerModule(new BattleModule());
  return engine;
}

test('activateEncounter removes the encounter and starts a battle with it as one combatant', () => {
  const engine = buildEngine();
  const encounter = engine.getModule('encounter');
  const battle = engine.getModule('battle');
  engine.handleMessage({ type: 'encounter.addEncounter', label: '2 wolves' });
  const id = encounter.activeEncounters[0].id;

  engine.handleMessage({ type: 'encounter.activateEncounter', id });

  assert.equal(encounter.activeEncounters.length, 0, 'encounter is removed from the list');
  assert.equal(battle.active, true, 'a battle is started outright');
  assert.equal(battle.combatants.length, 1, '"2 wolves" is one combatant, not two');
  assert.equal(battle.combatants[0].name, '2 wolves');
  assert.equal(battle.combatants[0].source, 'monster');
  assert.ok(Number.isInteger(battle.combatants[0].initiative));
});

test('activateEncounter with an unknown id is a no-op', () => {
  const engine = buildEngine();
  const encounter = engine.getModule('encounter');
  const battle = engine.getModule('battle');
  engine.handleMessage({ type: 'encounter.activateEncounter', id: 'enc-nonexistent' });

  assert.equal(encounter.activeEncounters.length, 0);
  assert.equal(battle.active, false);
  assert.equal(battle.combatants.length, 0);
});

test('activating a second encounter mid-battle adds a combatant without resetting the round', () => {
  const engine = buildEngine();
  const encounter = engine.getModule('encounter');
  const battle = engine.getModule('battle');
  engine.handleMessage({ type: 'encounter.addEncounter', label: 'Goblin' });
  engine.handleMessage({ type: 'encounter.activateEncounter', id: encounter.activeEncounters[0].id });
  engine.handleMessage({ type: 'battle.advanceTurn' });
  const roundBeforeReinforcements = battle.round;

  engine.handleMessage({ type: 'encounter.addEncounter', label: 'Orc reinforcements' });
  engine.handleMessage({ type: 'encounter.activateEncounter', id: encounter.activeEncounters[0].id });

  assert.equal(battle.round, roundBeforeReinforcements, 'round in progress is untouched');
  assert.equal(battle.combatants.length, 2);
  const orcs = battle.combatants.find((c) => c.name === 'Orc reinforcements');
  assert.ok(orcs);
  assert.ok(Number.isInteger(orcs.initiative), 'the new arrival still gets an initiative roll');
});

test('a fresh encounter survives a tick with no real-time timeout to speak of', () => {
  const engine = buildEngine();
  const encounter = engine.getModule('encounter');
  engine.handleMessage({ type: 'encounter.addEncounter', label: 'A distant howl' });

  engine.tick();

  assert.equal(encounter.activeEncounters.length, 1, 'no auto-resolve any more -- see encounterModule.test.js for the replace-on-next-roll lifecycle');
});
