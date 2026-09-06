const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { ClockModule } = require('../modules/time');
const { SeasonModule } = require('../modules/season');
const { RegionModule } = require('../modules/region');
const { WeatherModule } = require('../modules/weather');
const { BattleModule } = require('../modules/battle');
const { TreasureModule } = require('../modules/treasure');
const { tempDocumentDirs } = require('./helpers/documents');

// Treasure itself reads nothing at all -- it is the cleanest leaf module in
// the app. The environment modules are here only because BattleModule, whose
// 'battle-stopped' event is what treasure reacts to, declares reads on
// season and weather to guess a fight's starting conditions.
function buildEngine() {
  const engine = new GameEngine({ documentDirs: tempDocumentDirs() });
  engine.registerModule(new ClockModule());
  engine.registerModule(new SeasonModule());
  engine.registerModule(new RegionModule());
  engine.registerModule(new WeatherModule());
  engine.registerModule(new BattleModule());
  engine.registerModule(new TreasureModule());
  engine.verifyDeclarations();
  return engine;
}

const t = (engine, key) => engine.world.get(`battle.treasure.${key}`);

test('setItems comma-splits and trims, dropping empty entries', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'treasure.setItems', text: ' 50 gold ,, a dagger  , Ring of Warmth ,' });

  assert.deepEqual(t(engine, 'items'), ['50 gold', 'a dagger', 'Ring of Warmth']);
});

test('showTreasure is a no-op with an empty item list', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'treasure.showTreasure' });
  assert.equal(t(engine, 'visible'), false);
});

test('showTreasure reveals once items are set; clearTreasure hides without dropping items', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'treasure.setItems', text: 'a dagger' });

  engine.handleMessage({ type: 'treasure.showTreasure' });
  assert.equal(t(engine, 'visible'), true);

  engine.handleMessage({ type: 'treasure.clearTreasure' });
  assert.equal(t(engine, 'visible'), false);
  assert.deepEqual(t(engine, 'items'), ['a dagger'], 'clearing hides it, not the list itself');
});

test('shareOnBattleEnd reveals automatically when the battle stops', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'treasure.setItems', text: 'a dagger' });
  engine.handleMessage({ type: 'treasure.setShareOnBattleEnd', shareOnBattleEnd: true });
  engine.handleMessage({ type: 'battle.addMonster', name: 'Goblin' });
  engine.handleMessage({ type: 'battle.startBattle' });

  engine.handleMessage({ type: 'battle.stopBattle' });

  assert.equal(t(engine, 'visible'), true, 'battle ending triggers the reveal when the checkbox is on');
});

test('battle stopping does nothing to treasure when shareOnBattleEnd is off', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'treasure.setItems', text: 'a dagger' });
  engine.handleMessage({ type: 'battle.addMonster', name: 'Goblin' });
  engine.handleMessage({ type: 'battle.startBattle' });

  engine.handleMessage({ type: 'battle.stopBattle' });

  assert.equal(t(engine, 'visible'), false);
});

test('shareOnBattleEnd with no items set does not reveal an empty screen', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'treasure.setShareOnBattleEnd', shareOnBattleEnd: true });
  engine.handleMessage({ type: 'battle.addMonster', name: 'Goblin' });
  engine.handleMessage({ type: 'battle.startBattle' });

  engine.handleMessage({ type: 'battle.stopBattle' });

  assert.equal(t(engine, 'visible'), false);
});
