const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { BattleModule } = require('../modules/battleModule');

function buildEngine() {
  const engine = new GameEngine();
  engine.registerModule(new BattleModule());
  return engine;
}

test('adding a roster member also enrolls them as a present combatant with no initiative yet', () => {
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  engine.handleMessage({ type: 'battle.addRosterMember', name: '  Aria  ' });

  assert.equal(battle.roster.length, 1);
  assert.equal(battle.roster[0].name, 'Aria');
  assert.equal(battle.combatants.length, 1);
  assert.equal(battle.combatants[0].source, 'pc');
  assert.equal(battle.combatants[0].initiative, null);

  engine.handleMessage({ type: 'battle.addRosterMember', name: '   ' });
  assert.equal(battle.roster.length, 1, 'blank name should be a no-op');
});

test('removing a roster member drops them from the roster and from the current combatant list', () => {
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  engine.handleMessage({ type: 'battle.addRosterMember', name: 'Aria' });
  const id = battle.roster[0].id;

  engine.handleMessage({ type: 'battle.removeRosterMember', id });
  assert.equal(battle.roster.length, 0);
  assert.equal(battle.combatants.length, 0);
});

test('setRosterPresent toggles a roster PC in and out of the current combatant list without touching the roster', () => {
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  engine.handleMessage({ type: 'battle.addRosterMember', name: 'Aria' });
  const id = battle.roster[0].id;

  engine.handleMessage({ type: 'battle.setRosterPresent', id, present: false });
  assert.equal(battle.roster.length, 1);
  assert.equal(battle.combatants.length, 0);

  engine.handleMessage({ type: 'battle.setRosterPresent', id, present: true });
  assert.equal(battle.combatants.length, 1);
  assert.equal(battle.combatants[0].rosterId, id);
});

test('addMonster appends a per-battle combatant with no roster link', () => {
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  engine.handleMessage({ type: 'battle.addMonster', name: 'Goblin' });

  assert.equal(battle.combatants.length, 1);
  assert.equal(battle.combatants[0].source, 'monster');
  assert.equal(battle.combatants[0].rosterId, null);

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
  engine.handleMessage({ type: 'battle.addRosterMember', name: 'Aria' });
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

test('setSecondAction mirrors the flag onto the roster entry so it survives stopBattle/startBattle', () => {
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  engine.handleMessage({ type: 'battle.addRosterMember', name: 'Aria' });
  const pc = battle.combatants[0];
  engine.handleMessage({ type: 'battle.setSecondAction', id: pc.id, hasSecondAction: true });
  assert.equal(battle.roster[0].hasSecondAction, true);

  engine.handleMessage({ type: 'battle.stopBattle' });
  assert.equal(battle.combatants[0].hasSecondAction, true, 'restored from the roster on stopBattle');
});

test('stopBattle drops monsters and clears initiative, but keeps the roster and present PCs', () => {
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  engine.handleMessage({ type: 'battle.addRosterMember', name: 'Aria' });
  engine.handleMessage({ type: 'battle.addMonster', name: 'Goblin' });
  engine.handleMessage({ type: 'battle.startBattle' });

  engine.handleMessage({ type: 'battle.stopBattle' });

  assert.equal(battle.active, false);
  assert.equal(battle.round, 1);
  assert.equal(battle.currentTurnId, null);
  assert.equal(battle.roster.length, 1, 'roster survives stopBattle');
  assert.equal(battle.combatants.length, 1, 'only the PC survives, the monster is dropped');
  assert.equal(battle.combatants[0].source, 'pc');
  assert.equal(battle.combatants[0].initiative, null, 'initiative resets for next prep');
});

test('setShowPlayerControls toggles the display-facing flag', () => {
  const engine = buildEngine();
  const battle = engine.getModule('battle');
  assert.equal(battle.showPlayerControls, false);
  engine.handleMessage({ type: 'battle.setShowPlayerControls', showPlayerControls: true });
  assert.equal(battle.showPlayerControls, true);
});
