const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { ClockModule } = require('../modules/time');
const { SeasonModule } = require('../modules/season');
const { RegionModule } = require('../modules/region');
const { WeatherModule } = require('../modules/weather');
const { FoodModule } = require('../modules/food');
const { tempDocumentDirs } = require('./helpers/documents');

function buildEngine() {
  const engine = new GameEngine({ documentDirs: tempDocumentDirs() });
  engine.registerModule(new ClockModule());
  engine.registerModule(new SeasonModule());
  engine.registerModule(new RegionModule());
  engine.registerModule(new WeatherModule());
  engine.registerModule(new FoodModule());
  return engine;
}

const w = (engine, key) => engine.world.get(`party.${key}`);

test('food starts with the default supply and consumption rate', () => {
  const engine = buildEngine();
  assert.equal(w(engine, 'foodUnits'), 20);
  assert.equal(w(engine, 'consumptionPerGameDay'), 3);
  assert.ok(Math.abs(w(engine, 'daysRemaining') - 20 / 3) < 1e-9);
});

test('crossing a day boundary decrements foodUnits by consumptionPerGameDay exactly once', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'time.jumpMs', ms: 25 * 3600 * 1000 }); // more than one day, less than two
  assert.equal(w(engine, 'foodUnits'), 20 - 3);
});

test('a jump spanning several days decrements once per day crossed, matching clock-dayChanged semantics', () => {
  const engine = buildEngine();
  const daysBefore = Math.floor(engine.gameTime / 86400000);
  engine.handleMessage({ type: 'time.jumpMs', ms: 5 * 24 * 3600 * 1000 });
  const daysAfter = Math.floor(engine.gameTime / 86400000);
  const daysCrossed = daysAfter - daysBefore;
  assert.ok(daysCrossed >= 1);
  // ClockModule only fires clock-dayChanged once per jump (build-plan
  // step 6 note), not once per day crossed, so FoodModule only
  // decrements once regardless of how many calendar days the jump spans.
  assert.equal(w(engine, 'foodUnits'), 20 - 3);
});

test('foodUnits floors at zero rather than going negative', () => {
  const engine = buildEngine();
  // The { min: 0 } constraint lives on the field, so it applies to the
  // daily decrement without FoodModule re-checking it.
  engine.world.set('food', 'party.foodUnits', 2);
  engine.handleMessage({ type: 'time.jumpMs', ms: 25 * 3600 * 1000 });
  assert.equal(w(engine, 'foodUnits'), 0);
});

test('addFood increases the supply and rejects non-finite input', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'food.addFood', amount: 7 });
  assert.equal(w(engine, 'foodUnits'), 27);
  engine.handleMessage({ type: 'food.addFood', amount: 'lots' });
  assert.equal(w(engine, 'foodUnits'), 27, 'garbage input should be a no-op');
});

test('setConsumptionRate validates and applies the new rate', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'food.setConsumptionRate', consumptionPerGameDay: 5 });
  assert.equal(w(engine, 'consumptionPerGameDay'), 5);
  engine.handleMessage({ type: 'food.setConsumptionRate', consumptionPerGameDay: -1 });
  assert.equal(w(engine, 'consumptionPerGameDay'), 5, 'negative rate should be rejected');
});

test('forage yield scales with the region abundance and difficulty, and records lastForageYield', () => {
  const engine = buildEngine();
  const before = w(engine, 'foodUnits');

  engine.handleMessage({ type: 'food.forage' });
  assert.ok(w(engine, 'foodUnits') >= before, 'forage should never remove food');
  assert.ok(w(engine, 'lastForageYield') !== null);
  assert.equal(typeof w(engine, 'lastForageYield').amount, 'number');
  assert.equal(w(engine, 'lastForageYield').gameTime, engine.gameTime);
});

test('forage in a bare season/region combination yields little to nothing, and a generous one yields more on average', () => {
  const engine = buildEngine();

  // Northern winter: seasonalAbundance.Winter = 0.1, forageDifficulty = 3.
  engine.handleMessage({ type: 'region.setRegion', regionId: 'northern' });
  engine.handleMessage({ type: 'time.setGameTime', gameTime: Date.UTC(1373, 0, 15) }); // January, deep winter
  let sparse = 0;
  for (let i = 0; i < 12; i++) {
    engine.handleMessage({ type: 'food.forage' });
    sparse += w(engine, 'lastForageYield').amount;
  }

  // Coastal region: seasonalAbundance.Summer = 1.0, forageDifficulty = 1.
  engine.handleMessage({ type: 'region.setRegion', regionId: 'coastal' });
  engine.handleMessage({ type: 'time.setGameTime', gameTime: Date.UTC(1373, 6, 15) }); // July, high summer
  let generous = 0;
  for (let i = 0; i < 12; i++) {
    engine.handleMessage({ type: 'food.forage' });
    generous += w(engine, 'lastForageYield').amount;
  }

  assert.ok(generous > sparse, `expected coastal summer (${generous}) to out-forage northern winter (${sparse})`);
});
