const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { ClockModule } = require('../modules/time');
const { SeasonModule } = require('../modules/season');
const { RegionModule } = require('../modules/region');
const { WeatherModule } = require('../modules/weather');
const { CharacterModule } = require('../modules/characters');
const { BattleModule } = require('../modules/battle');
const { tempDocumentDirs } = require('./helpers/documents');

// Battle declares reads on environment.season.isDaytime and
// environment.weather.currentWeather (it guesses darkness and difficult
// terrain at the start of a fight), so the engine it is tested in has to
// provide them. That is the declared-reads rule working as intended: this
// module was never really testable in isolation, it was testable in
// isolation *because* the old guard convention hid the dependency.
function buildEngine() {
  const engine = new GameEngine({ documentDirs: tempDocumentDirs() });
  engine.registerModule(new ClockModule());
  engine.registerModule(new SeasonModule());
  engine.registerModule(new RegionModule());
  engine.registerModule(new WeatherModule());
  engine.registerModule(new CharacterModule());
  engine.registerModule(new BattleModule());
  engine.verifyDeclarations();
  return engine;
}

const b = (engine, key) => engine.world.get(`battle.${key}`);

test('adding a character also enrolls them as a present combatant with no initiative yet', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'characters.addCharacter', name: '  Aria  ' });

  assert.equal(b(engine, 'combatants').length, 1);
  assert.equal(b(engine, 'combatants')[0].name, 'Aria');
  assert.equal(b(engine, 'combatants')[0].source, 'pc');
  assert.equal(b(engine, 'combatants')[0].initiative, null);
});

test("rolled initiative adds a character's initiativeBonus but leaves monsters at a flat d20", () => {
  const engine = buildEngine();
  // The engine's seeded source, pinned so the d20 always comes up 1. Rolls
  // go through ctx.random now rather than Math.random -- see
  // engine/random.js.
  engine.random.int = () => 1;
  engine.handleMessage({ type: 'characters.addCharacter', name: 'Aria' });
  const characterId = engine.getModule('characters').list[0].id;
  engine.handleMessage({
    type: 'characters.updateCharacterSheet',
    id: characterId,
    sheet: { initiativeBonus: 4 }
  });
  engine.handleMessage({ type: 'battle.addMonster', name: 'Goblin' });

  engine.handleMessage({ type: 'battle.startBattle' });

  const [pc, monster] = b(engine, 'combatants');
  assert.equal(pc.initiative, 5, 'forced roll of 1 plus a stored bonus of 4');
  assert.equal(monster.initiative, 1, 'monsters have no character link, so no bonus applies');
});

test('an unknown characterId or no characterId at all contributes no initiative bonus', () => {
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  const ctx = engine._buildContext(0, 'battle');

  assert.equal(battle._initiativeBonusFor({ characterId: 'char-nope' }, ctx), 0);
  assert.equal(battle._initiativeBonusFor({ characterId: null }, ctx), 0);
  assert.equal(battle._initiativeBonusFor(null, ctx), 0);
});

test('setCharacterPresent toggles a character in and out of the combatant list without touching CharacterModule', () => {
  const engine = buildEngine();
  const characters = engine.getModule('characters');
  engine.handleMessage({ type: 'characters.addCharacter', name: 'Aria' });
  const id = characters.list[0].id;

  engine.handleMessage({ type: 'battle.setCharacterPresent', id, present: false });
  assert.equal(characters.list.length, 1);
  assert.equal(b(engine, 'combatants').length, 0);

  engine.handleMessage({ type: 'battle.setCharacterPresent', id, present: true });
  assert.equal(b(engine, 'combatants').length, 1);
  assert.equal(b(engine, 'combatants')[0].characterId, id);
});

test('setCharacterPresent is a no-op for an unknown or deleted character id', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'battle.setCharacterPresent', id: 'nonsense', present: true });
  assert.equal(b(engine, 'combatants').length, 0);
});

test('addMonster appends a per-battle combatant with no character link', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'battle.addMonster', name: 'Goblin' });

  assert.equal(b(engine, 'combatants').length, 1);
  assert.equal(b(engine, 'combatants')[0].source, 'monster');
  assert.equal(b(engine, 'combatants')[0].characterId, null);

  engine.handleMessage({ type: 'battle.addMonster', name: '' });
  assert.equal(b(engine, 'combatants').length, 1, 'blank name should be a no-op');
});

test('removeCombatant removes exactly the matching combatant', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'battle.addMonster', name: 'Goblin' });
  engine.handleMessage({ type: 'battle.addMonster', name: 'Orc' });
  const [first, second] = b(engine, 'combatants');

  engine.handleMessage({ type: 'battle.removeCombatant', id: first.id });
  assert.equal(b(engine, 'combatants').length, 1);
  assert.equal(b(engine, 'combatants')[0].id, second.id);
});

test('startBattle rolls initiative only for combatants that do not already have one', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'characters.addCharacter', name: 'Aria' });
  engine.handleMessage({ type: 'battle.addMonster', name: 'Goblin' });
  const [pcBefore] = b(engine, 'combatants');
  engine.handleMessage({ type: 'battle.setInitiative', id: pcBefore.id, initiative: 17 });

  engine.handleMessage({ type: 'battle.startBattle' });

  assert.equal(b(engine, 'active'), true);
  assert.equal(b(engine, 'round'), 1);
  const [pc, monster] = b(engine, 'combatants');
  assert.equal(pc.initiative, 17, 'manually-entered initiative should survive startBattle untouched');
  assert.ok(Number.isInteger(monster.initiative) && monster.initiative >= 1 && monster.initiative <= 20);
  // Turn order itself (who's highest) is covered deterministically by the
  // advanceTurn test below with fixed values -- asserting it here too would
  // make this test flaky whenever the monster's random roll legitimately
  // beats 17.
});

test('startBattle is a no-op with an empty combatant list', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'battle.startBattle' });
  assert.equal(b(engine, 'active'), false);
});

test('rerollInitiative with an id rerolls just that combatant; with no id, rerolls everyone', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'battle.addMonster', name: 'Goblin' });
  engine.handleMessage({ type: 'battle.addMonster', name: 'Orc' });
  const [first, second] = b(engine, 'combatants');
  engine.handleMessage({ type: 'battle.setInitiative', id: first.id, initiative: 5 });
  engine.handleMessage({ type: 'battle.setInitiative', id: second.id, initiative: 5 });

  engine.handleMessage({ type: 'battle.rerollInitiative', id: first.id });
  // Re-read: combatants are replaced rather than mutated in place, so the
  // objects destructured above are the previous generation.
  const [rolled, untouched] = b(engine, 'combatants');
  assert.equal(untouched.initiative, 5, 'untouched combatant should keep its value');
  assert.ok(Number.isInteger(rolled.initiative) && rolled.initiative >= 1 && rolled.initiative <= 20);

  engine.handleMessage({ type: 'battle.rerollInitiative' });
  b(engine, 'combatants').forEach((c) => {
    assert.ok(Number.isInteger(c.initiative) && c.initiative >= 1 && c.initiative <= 20);
  });
});

test('advanceTurn walks the initiative order highest-to-lowest and increments the round on wraparound', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'battle.addMonster', name: 'Low' });
  engine.handleMessage({ type: 'battle.addMonster', name: 'High' });
  const [low, high] = b(engine, 'combatants');
  engine.handleMessage({ type: 'battle.setInitiative', id: low.id, initiative: 3 });
  engine.handleMessage({ type: 'battle.setInitiative', id: high.id, initiative: 18 });

  engine.handleMessage({ type: 'battle.startBattle' });
  assert.equal(b(engine, 'currentTurnId'), high.id);

  engine.handleMessage({ type: 'battle.advanceTurn' });
  assert.equal(b(engine, 'currentTurnId'), low.id);
  assert.equal(b(engine, 'round'), 1);

  engine.handleMessage({ type: 'battle.advanceTurn' });
  assert.equal(b(engine, 'currentTurnId'), high.id, 'wraps back to the top of the order');
  assert.equal(b(engine, 'round'), 2);
});

test('a combatant with a second action gets an extra pass appended after the main round, before the round increments', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'battle.addMonster', name: 'Slow' });
  engine.handleMessage({ type: 'battle.addMonster', name: 'Fast' });
  const [slow, fast] = b(engine, 'combatants');
  engine.handleMessage({ type: 'battle.setInitiative', id: slow.id, initiative: 5 });
  engine.handleMessage({ type: 'battle.setInitiative', id: fast.id, initiative: 15 });
  engine.handleMessage({ type: 'battle.setSecondAction', id: fast.id, hasSecondAction: true });

  engine.handleMessage({ type: 'battle.startBattle' });
  assert.equal(b(engine, 'currentTurnId'), fast.id);

  engine.handleMessage({ type: 'battle.advanceTurn' });
  assert.equal(b(engine, 'currentTurnId'), slow.id);
  assert.equal(b(engine, 'round'), 1);

  engine.handleMessage({ type: 'battle.advanceTurn' });
  assert.equal(b(engine, 'currentTurnId'), fast.id, 'Fast gets a second action appended before the round ends');
  assert.equal(b(engine, 'round'), 1);

  engine.handleMessage({ type: 'battle.advanceTurn' });
  assert.equal(b(engine, 'currentTurnId'), fast.id, 'new round starts back at the top of the order');
  assert.equal(b(engine, 'round'), 2);
});

test('setSecondAction mirrors the flag into secondActionByCharacterId so it survives stopBattle/startBattle', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'characters.addCharacter', name: 'Aria' });
  const characterId = engine.getModule('characters').list[0].id;
  const pc = b(engine, 'combatants')[0];
  engine.handleMessage({ type: 'battle.setSecondAction', id: pc.id, hasSecondAction: true });
  assert.equal(b(engine, 'secondActionByCharacterId')[characterId], true);

  engine.handleMessage({ type: 'battle.stopBattle' });
  assert.equal(b(engine, 'combatants')[0].hasSecondAction, true, 'restored from secondActionByCharacterId on stopBattle');
});

test('stopBattle drops monsters and clears initiative, but keeps present characters', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'characters.addCharacter', name: 'Aria' });
  engine.handleMessage({ type: 'battle.addMonster', name: 'Goblin' });
  engine.handleMessage({ type: 'battle.startBattle' });

  engine.handleMessage({ type: 'battle.stopBattle' });

  assert.equal(b(engine, 'active'), false);
  assert.equal(b(engine, 'round'), 1);
  assert.equal(b(engine, 'currentTurnId'), null);
  assert.equal(b(engine, 'combatants').length, 1, 'only the PC survives, the monster is dropped');
  assert.equal(b(engine, 'combatants')[0].source, 'pc');
  assert.equal(b(engine, 'combatants')[0].initiative, null, 'initiative resets for next prep');
});

test('battle reacts to character-removed by dropping the matching combatant and forgetting its second-action flag', () => {
  const engine = buildEngine();
  const characters = engine.getModule('characters');
  engine.handleMessage({ type: 'characters.addCharacter', name: 'Aria' });
  const id = characters.list[0].id;
  const pc = b(engine, 'combatants')[0];
  engine.handleMessage({ type: 'battle.setSecondAction', id: pc.id, hasSecondAction: true });

  engine.handleMessage({ type: 'characters.removeCharacter', id });

  assert.equal(b(engine, 'combatants').length, 0);
  assert.equal(b(engine, 'secondActionByCharacterId')[id], undefined);
});

test('setShowPlayerControls toggles the display-facing flag', () => {
  const engine = buildEngine();
  assert.equal(b(engine, 'showPlayerControls'), false);
  engine.handleMessage({ type: 'battle.setShowPlayerControls', showPlayerControls: true });
  assert.equal(b(engine, 'showPlayerControls'), true);
});

test('conditions start as a fixed checklist, all unchecked', () => {
  const engine = buildEngine();
  const ids = b(engine, 'conditions').map((c) => c.id);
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
  assert.ok(b(engine, 'conditions').every((c) => c.checked === false));
  assert.ok(b(engine, 'conditions').every((c) => typeof c.label === 'string' && typeof c.rule === 'string'));
});

test('setConditionChecked toggles exactly the matching condition and ignores an unknown id', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'battle.setConditionChecked', id: 'prone', checked: true });
  assert.equal(b(engine, 'conditions').find((c) => c.id === 'prone').checked, true);
  assert.equal(b(engine, 'conditions').find((c) => c.id === 'darkness').checked, false);

  engine.handleMessage({ type: 'battle.setConditionChecked', id: 'nonsense', checked: true });
  assert.ok(b(engine, 'conditions').every((c) => c.id === 'nonsense' || typeof c.checked === 'boolean'));
});

test('startBattle resets every condition, including ones with no signal to guess from', () => {
  const engine = buildEngine();
  // Daytime and clear, so neither guessable condition fires either.
  engine.world.set('season', 'environment.season.isDaytime', true);
  engine.world.set('weather', 'environment.weather.currentWeather', { id: 'clear', label: 'Clear', icon: 'sun' });
  engine.handleMessage({ type: 'battle.addMonster', name: 'Goblin' });
  engine.handleMessage({ type: 'battle.setConditionChecked', id: 'prone', checked: true });

  engine.handleMessage({ type: 'battle.startBattle' });

  assert.ok(
    b(engine, 'conditions').every((c) => c.checked === false),
    'a fight must not inherit toggles left checked from the last one'
  );
});

test('starting a battle guesses darkness from isDaytime and difficult terrain from wet weather', () => {
  const engine = buildEngine();
  const checked = (id) => b(engine, 'conditions').find((c) => c.id === id).checked;
  engine.handleMessage({ type: 'battle.addMonster', name: 'Goblin' });

  // Night, and raining hard enough to synthesize as rain.
  engine.world.set('season', 'environment.season.isDaytime', false);
  engine.world.set('weather', 'environment.weather.currentWeather', { id: 'rain', label: 'Rain', icon: 'rain' });
  engine.handleMessage({ type: 'battle.startBattle' });

  assert.equal(checked('darkness'), true);
  assert.equal(checked('difficultTerrain'), true);
  assert.equal(checked('dimLight'), false, 'no signal to guess this one from');
  assert.equal(checked('halfCover'), false);

  // Day, and clear.
  engine.handleMessage({ type: 'battle.stopBattle' });
  engine.world.set('season', 'environment.season.isDaytime', true);
  engine.world.set('weather', 'environment.weather.currentWeather', { id: 'clear', label: 'Clear', icon: 'sun' });
  engine.handleMessage({ type: 'battle.addMonster', name: 'Goblin' });
  engine.handleMessage({ type: 'battle.startBattle' });

  assert.equal(checked('darkness'), false);
  assert.equal(checked('difficultTerrain'), false);
});

test('conditions survive a restart', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'battle.setConditionChecked', id: 'totalCover', checked: true });

  const restored = new GameEngine({ documentDirs: tempDocumentDirs() });
  restored.loadSnapshot(engine.persistable());
  [ClockModule, SeasonModule, RegionModule, WeatherModule, CharacterModule, BattleModule].forEach((M) => {
    restored.registerModule(new M());
  });

  assert.equal(b(restored, 'conditions').find((c) => c.id === 'totalCover').checked, true);
});
