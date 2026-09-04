const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { CharacterModule } = require('../modules/characterModule');
const { BattleModule } = require('../modules/battleModule');

function buildEngine() {
  const engine = new GameEngine();
  engine.registerModule(new CharacterModule());
  engine.registerModule(new BattleModule());
  return engine;
}

test('adding a character also enrolls them as a present combatant with no initiative yet', () => {
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  engine.handleMessage({ type: 'characters.addCharacter', name: '  Aria  ' });

  assert.equal(battle.combatants.length, 1);
  assert.equal(battle.combatants[0].name, 'Aria');
  assert.equal(battle.combatants[0].source, 'pc');
  assert.equal(battle.combatants[0].initiative, null);
});

test("rolled initiative adds a character's initiativeBonus but leaves monsters at a flat d20", (t) => {
  t.mock.method(Math, 'random', () => 0); // floor(0*20)+1 == 1
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  engine.handleMessage({ type: 'characters.addCharacter', name: 'Aria' });
  const characterId = engine.getModule('characters').list[0].id;
  engine.handleMessage({
    type: 'characters.updateCharacterSheet',
    id: characterId,
    sheet: { initiativeBonus: 4 }
  });
  engine.handleMessage({ type: 'battle.addMonster', name: 'Goblin' });
  const [pc, monster] = battle.combatants;

  engine.handleMessage({ type: 'battle.startBattle' });

  assert.equal(pc.initiative, 5, 'forced roll of 1 plus a stored bonus of 4');
  assert.equal(monster.initiative, 1, 'monsters have no character link, so no bonus applies');
});

test('_initiativeBonusFor is 0 with no characters module registered, an unknown characterId, or no characterId at all', () => {
  const battle = new BattleModule();
  const noCharacters = { getModule: () => undefined };
  const unresolvedId = { getModule: (id) => (id === 'characters' ? { list: [] } : undefined) };

  assert.equal(battle._initiativeBonusFor({ characterId: 'char-1' }, noCharacters), 0);
  assert.equal(battle._initiativeBonusFor({ characterId: 'char-1' }, unresolvedId), 0);
  assert.equal(battle._initiativeBonusFor({ characterId: null }, unresolvedId), 0);
});

test('setCharacterPresent toggles a character in and out of the combatant list without touching CharacterModule', () => {
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  const characters = engine.getModule('characters');
  engine.handleMessage({ type: 'characters.addCharacter', name: 'Aria' });
  const id = characters.list[0].id;

  engine.handleMessage({ type: 'battle.setCharacterPresent', id, present: false });
  assert.equal(characters.list.length, 1);
  assert.equal(battle.combatants.length, 0);

  engine.handleMessage({ type: 'battle.setCharacterPresent', id, present: true });
  assert.equal(battle.combatants.length, 1);
  assert.equal(battle.combatants[0].characterId, id);
});

test('setCharacterPresent is a no-op for an unknown or deleted character id', () => {
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  engine.handleMessage({ type: 'battle.setCharacterPresent', id: 'nonsense', present: true });
  assert.equal(battle.combatants.length, 0);
});

test('addMonster appends a per-battle combatant with no character link', () => {
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  engine.handleMessage({ type: 'battle.addMonster', name: 'Goblin' });

  assert.equal(battle.combatants.length, 1);
  assert.equal(battle.combatants[0].source, 'monster');
  assert.equal(battle.combatants[0].characterId, null);

  engine.handleMessage({ type: 'battle.addMonster', name: '' });
  assert.equal(battle.combatants.length, 1, 'blank name should be a no-op');
});

test('removeCombatant removes exactly the matching combatant', () => {
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  engine.handleMessage({ type: 'battle.addMonster', name: 'Goblin' });
  engine.handleMessage({ type: 'battle.addMonster', name: 'Orc' });
  const [first, second] = battle.combatants;

  engine.handleMessage({ type: 'battle.removeCombatant', id: first.id });
  assert.equal(battle.combatants.length, 1);
  assert.equal(battle.combatants[0].id, second.id);
});

test('startBattle rolls initiative only for combatants that do not already have one', () => {
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  engine.handleMessage({ type: 'characters.addCharacter', name: 'Aria' });
  engine.handleMessage({ type: 'battle.addMonster', name: 'Goblin' });
  const [pc, monster] = battle.combatants;
  engine.handleMessage({ type: 'battle.setInitiative', id: pc.id, initiative: 17 });

  engine.handleMessage({ type: 'battle.startBattle' });

  assert.equal(battle.active, true);
  assert.equal(battle.round, 1);
  assert.equal(pc.initiative, 17, 'manually-entered initiative should survive startBattle untouched');
  assert.ok(Number.isInteger(monster.initiative) && monster.initiative >= 1 && monster.initiative <= 20);
  // Turn order itself (who's highest) is covered deterministically by the
  // advanceTurn test below with fixed values -- asserting it here too would
  // make this test flaky whenever the monster's random roll legitimately
  // beats 17.
});

test('startBattle is a no-op with an empty combatant list', () => {
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  engine.handleMessage({ type: 'battle.startBattle' });
  assert.equal(battle.active, false);
});

test('rerollInitiative with an id rerolls just that combatant; with no id, rerolls everyone', () => {
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  engine.handleMessage({ type: 'battle.addMonster', name: 'Goblin' });
  engine.handleMessage({ type: 'battle.addMonster', name: 'Orc' });
  const [first, second] = battle.combatants;
  engine.handleMessage({ type: 'battle.setInitiative', id: first.id, initiative: 5 });
  engine.handleMessage({ type: 'battle.setInitiative', id: second.id, initiative: 5 });

  engine.handleMessage({ type: 'battle.rerollInitiative', id: first.id });
  assert.equal(second.initiative, 5, 'untouched combatant should keep its value');
  assert.ok(Number.isInteger(first.initiative) && first.initiative >= 1 && first.initiative <= 20);

  engine.handleMessage({ type: 'battle.rerollInitiative' });
  assert.ok(Number.isInteger(second.initiative) && second.initiative >= 1 && second.initiative <= 20);
});

test('advanceTurn walks the initiative order highest-to-lowest and increments the round on wraparound', () => {
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  engine.handleMessage({ type: 'battle.addMonster', name: 'Low' });
  engine.handleMessage({ type: 'battle.addMonster', name: 'High' });
  const [low, high] = battle.combatants;
  engine.handleMessage({ type: 'battle.setInitiative', id: low.id, initiative: 3 });
  engine.handleMessage({ type: 'battle.setInitiative', id: high.id, initiative: 18 });

  engine.handleMessage({ type: 'battle.startBattle' });
  assert.equal(battle.currentTurnId, high.id);

  engine.handleMessage({ type: 'battle.advanceTurn' });
  assert.equal(battle.currentTurnId, low.id);
  assert.equal(battle.round, 1);

  engine.handleMessage({ type: 'battle.advanceTurn' });
  assert.equal(battle.currentTurnId, high.id, 'wraps back to the top of the order');
  assert.equal(battle.round, 2);
});

test('a combatant with a second action gets an extra pass appended after the main round, before the round increments', () => {
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  engine.handleMessage({ type: 'battle.addMonster', name: 'Slow' });
  engine.handleMessage({ type: 'battle.addMonster', name: 'Fast' });
  const [slow, fast] = battle.combatants;
  engine.handleMessage({ type: 'battle.setInitiative', id: slow.id, initiative: 5 });
  engine.handleMessage({ type: 'battle.setInitiative', id: fast.id, initiative: 15 });
  engine.handleMessage({ type: 'battle.setSecondAction', id: fast.id, hasSecondAction: true });

  engine.handleMessage({ type: 'battle.startBattle' });
  assert.equal(battle.currentTurnId, fast.id);

  engine.handleMessage({ type: 'battle.advanceTurn' });
  assert.equal(battle.currentTurnId, slow.id);
  assert.equal(battle.round, 1);

  engine.handleMessage({ type: 'battle.advanceTurn' });
  assert.equal(battle.currentTurnId, fast.id, 'Fast gets a second action appended before the round ends');
  assert.equal(battle.round, 1);

  engine.handleMessage({ type: 'battle.advanceTurn' });
  assert.equal(battle.currentTurnId, fast.id, 'new round starts back at the top of the order');
  assert.equal(battle.round, 2);
});

test('setSecondAction mirrors the flag into secondActionByCharacterId so it survives stopBattle/startBattle', () => {
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  engine.handleMessage({ type: 'characters.addCharacter', name: 'Aria' });
  const characterId = engine.getModule('characters').list[0].id;
  const pc = battle.combatants[0];
  engine.handleMessage({ type: 'battle.setSecondAction', id: pc.id, hasSecondAction: true });
  assert.equal(battle.secondActionByCharacterId[characterId], true);

  engine.handleMessage({ type: 'battle.stopBattle' });
  assert.equal(battle.combatants[0].hasSecondAction, true, 'restored from secondActionByCharacterId on stopBattle');
});

test('stopBattle drops monsters and clears initiative, but keeps present characters', () => {
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  engine.handleMessage({ type: 'characters.addCharacter', name: 'Aria' });
  engine.handleMessage({ type: 'battle.addMonster', name: 'Goblin' });
  engine.handleMessage({ type: 'battle.startBattle' });

  engine.handleMessage({ type: 'battle.stopBattle' });

  assert.equal(battle.active, false);
  assert.equal(battle.round, 1);
  assert.equal(battle.currentTurnId, null);
  assert.equal(battle.combatants.length, 1, 'only the PC survives, the monster is dropped');
  assert.equal(battle.combatants[0].source, 'pc');
  assert.equal(battle.combatants[0].initiative, null, 'initiative resets for next prep');
});

test('battle reacts to character-removed by dropping the matching combatant and forgetting its second-action flag', () => {
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  const characters = engine.getModule('characters');
  engine.handleMessage({ type: 'characters.addCharacter', name: 'Aria' });
  const id = characters.list[0].id;
  const pc = battle.combatants[0];
  engine.handleMessage({ type: 'battle.setSecondAction', id: pc.id, hasSecondAction: true });

  engine.handleMessage({ type: 'characters.removeCharacter', id });

  assert.equal(battle.combatants.length, 0);
  assert.equal(battle.secondActionByCharacterId[id], undefined);
});

test('setShowPlayerControls toggles the display-facing flag', () => {
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  assert.equal(battle.showPlayerControls, false);
  engine.handleMessage({ type: 'battle.setShowPlayerControls', showPlayerControls: true });
  assert.equal(battle.showPlayerControls, true);
});

test('conditions start as a fixed checklist, all unchecked', () => {
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  const ids = battle.conditions.map((c) => c.id);
  assert.deepEqual(ids, [
    'darkness',
    'dimLight',
    'difficultTerrain',
    'halfCover',
    'threeQuartersCover',
    'totalCover',
    'underwater',
    'falling',
    'prone'
  ]);
  assert.ok(battle.conditions.every((c) => c.checked === false));
  assert.ok(battle.conditions.every((c) => typeof c.label === 'string' && typeof c.rule === 'string'));
});

test('setConditionChecked toggles exactly the matching condition and ignores an unknown id', () => {
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  engine.handleMessage({ type: 'battle.setConditionChecked', id: 'prone', checked: true });
  assert.equal(battle.conditions.find((c) => c.id === 'prone').checked, true);
  assert.equal(battle.conditions.find((c) => c.id === 'darkness').checked, false);

  engine.handleMessage({ type: 'battle.setConditionChecked', id: 'nonsense', checked: true });
  assert.ok(battle.conditions.every((c) => c.id === 'nonsense' || typeof c.checked === 'boolean'));
});

test('startBattle resets every condition, with no weather/season modules registered to guess from', () => {
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  engine.handleMessage({ type: 'battle.addMonster', name: 'Goblin' });
  engine.handleMessage({ type: 'battle.setConditionChecked', id: 'prone', checked: true });

  engine.handleMessage({ type: 'battle.startBattle' });

  assert.ok(battle.conditions.every((c) => c.checked === false), 'no signal available, so every guess is false');
});

test('_guessConditions sets darkness from season.isDaytime and difficultTerrain from wet/snowy synthesized weather', () => {
  const battle = new BattleModule();
  const nightAndRaining = {
    getModule: (id) => {
      if (id === 'season') return { isDaytime: false };
      if (id === 'weather') return { currentWeather: { id: 'rain' } };
      return undefined;
    }
  };
  battle._guessConditions(nightAndRaining);
  assert.equal(battle.conditions.find((c) => c.id === 'darkness').checked, true);
  assert.equal(battle.conditions.find((c) => c.id === 'difficultTerrain').checked, true);
  assert.equal(battle.conditions.find((c) => c.id === 'dimLight').checked, false, 'no signal to guess this one from');
  assert.equal(battle.conditions.find((c) => c.id === 'halfCover').checked, false);

  const dayAndClear = {
    getModule: (id) => {
      if (id === 'season') return { isDaytime: true };
      if (id === 'weather') return { currentWeather: { id: 'clear' } };
      return undefined;
    }
  };
  battle._guessConditions(dayAndClear);
  assert.equal(battle.conditions.find((c) => c.id === 'darkness').checked, false);
  assert.equal(battle.conditions.find((c) => c.id === 'difficultTerrain').checked, false);
});

test('conditions round-trip through serialize/deserialize', () => {
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  engine.handleMessage({ type: 'battle.setConditionChecked', id: 'totalCover', checked: true });

  const saved = battle.serialize();
  const restored = new BattleModule();
  restored.deserialize(saved);

  assert.equal(restored.conditions.find((c) => c.id === 'totalCover').checked, true);
});
