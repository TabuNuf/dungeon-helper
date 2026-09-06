const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { ClockModule } = require('../modules/time');
const { SeasonModule } = require('../modules/season');
const { RegionModule } = require('../modules/region');
const { WeatherModule } = require('../modules/weather');
const { EncounterModule } = require('../modules/encounter');
const { BattleModule } = require('../modules/battle');
const { tempDocumentDirs } = require('./helpers/documents');

function buildEngine() {
  const engine = new GameEngine({ documentDirs: tempDocumentDirs() });
  engine.registerModule(new ClockModule());
  engine.registerModule(new SeasonModule());
  engine.registerModule(new RegionModule());
  engine.registerModule(new WeatherModule());
  engine.registerModule(new EncounterModule());
  engine.registerModule(new BattleModule());
  return engine;
}

const active = (engine) => engine.world.get('battle.encounter.active');
const b = (engine, key) => engine.world.get(`battle.${key}`);

test('activateEncounter removes the encounter and starts a battle with it as one combatant', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'encounter.addEncounter', label: '2 wolves' });
  const id = active(engine)[0].id;

  engine.handleMessage({ type: 'encounter.activateEncounter', id });

  assert.equal(active(engine).length, 0, 'encounter is removed from the list');
  assert.equal(b(engine, 'active'), true, 'a battle is started outright');
  assert.equal(b(engine, 'combatants').length, 1, '"2 wolves" is one combatant, not two');
  assert.equal(b(engine, 'combatants')[0].name, '2 wolves');
  assert.equal(b(engine, 'combatants')[0].source, 'monster');
  assert.ok(Number.isInteger(b(engine, 'combatants')[0].initiative));
});

test('activateEncounter with an unknown id is a no-op', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'encounter.activateEncounter', id: 'enc-nonexistent' });

  assert.equal(active(engine).length, 0);
  assert.equal(b(engine, 'active'), false);
  assert.equal(b(engine, 'combatants').length, 0);
});

test('activating a second encounter mid-battle adds a combatant without resetting the round', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'encounter.addEncounter', label: 'Goblin' });
  engine.handleMessage({ type: 'encounter.activateEncounter', id: active(engine)[0].id });
  engine.handleMessage({ type: 'battle.advanceTurn' });
  const roundBeforeReinforcements = b(engine, 'round');

  engine.handleMessage({ type: 'encounter.addEncounter', label: 'Orc reinforcements' });
  engine.handleMessage({ type: 'encounter.activateEncounter', id: active(engine)[0].id });

  assert.equal(b(engine, 'round'), roundBeforeReinforcements, 'round in progress is untouched');
  assert.equal(b(engine, 'combatants').length, 2);
  const orcs = b(engine, 'combatants').find((c) => c.name === 'Orc reinforcements');
  assert.ok(orcs);
  assert.ok(Number.isInteger(orcs.initiative), 'the new arrival still gets an initiative roll');
});

test('a fresh encounter survives a tick with no real-time timeout to speak of', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'encounter.addEncounter', label: 'A distant howl' });

  engine.tick();

  assert.equal(active(engine).length, 1, 'no auto-resolve any more -- see encounterModule.test.js for the replace-on-next-roll lifecycle');
});
