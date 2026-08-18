const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { BattleModule } = require('../modules/battleModule');
const { TreasureModule } = require('../modules/treasureModule');

function buildEngine() {
  const engine = new GameEngine();
  engine.registerModule(new BattleModule());
  engine.registerModule(new TreasureModule());
  return engine;
}

test('setItems comma-splits and trims, dropping empty entries', () => {
  const engine = buildEngine();
  const treasure = engine.getModule('treasure');
  engine.handleMessage({ type: 'treasure.setItems', text: ' 50 gold ,, a dagger  , Ring of Warmth ,' });

  assert.deepEqual(treasure.items, ['50 gold', 'a dagger', 'Ring of Warmth']);
});

test('showTreasure is a no-op with an empty item list', () => {
  const engine = buildEngine();
  const treasure = engine.getModule('treasure');
  engine.handleMessage({ type: 'treasure.showTreasure' });
  assert.equal(treasure.visible, false);
});

test('showTreasure reveals once items are set; clearTreasure hides without dropping items', () => {
  const engine = buildEngine();
  const treasure = engine.getModule('treasure');
  engine.handleMessage({ type: 'treasure.setItems', text: 'a dagger' });

  engine.handleMessage({ type: 'treasure.showTreasure' });
  assert.equal(treasure.visible, true);

  engine.handleMessage({ type: 'treasure.clearTreasure' });
  assert.equal(treasure.visible, false);
  assert.deepEqual(treasure.items, ['a dagger'], 'clearing hides it, not the list itself');
});

test('shareOnBattleEnd reveals automatically when the battle stops', () => {
  const engine = buildEngine();
  const treasure = engine.getModule('treasure');
  engine.handleMessage({ type: 'treasure.setItems', text: 'a dagger' });
  engine.handleMessage({ type: 'treasure.setShareOnBattleEnd', shareOnBattleEnd: true });
  engine.handleMessage({ type: 'battle.addMonster', name: 'Goblin' });
  engine.handleMessage({ type: 'battle.startBattle' });

  engine.handleMessage({ type: 'battle.stopBattle' });

  assert.equal(treasure.visible, true, 'battle ending triggers the reveal when the checkbox is on');
});

test('battle stopping does nothing to treasure when shareOnBattleEnd is off', () => {
  const engine = buildEngine();
  const treasure = engine.getModule('treasure');
  engine.handleMessage({ type: 'treasure.setItems', text: 'a dagger' });
  engine.handleMessage({ type: 'battle.addMonster', name: 'Goblin' });
  engine.handleMessage({ type: 'battle.startBattle' });

  engine.handleMessage({ type: 'battle.stopBattle' });

  assert.equal(treasure.visible, false);
});

test('shareOnBattleEnd with no items set does not reveal an empty screen', () => {
  const engine = buildEngine();
  const treasure = engine.getModule('treasure');
  engine.handleMessage({ type: 'treasure.setShareOnBattleEnd', shareOnBattleEnd: true });
  engine.handleMessage({ type: 'battle.addMonster', name: 'Goblin' });
  engine.handleMessage({ type: 'battle.startBattle' });

  engine.handleMessage({ type: 'battle.stopBattle' });

  assert.equal(treasure.visible, false);
});
